// Shared serializer for ResearchSession rows (used by API routes) + the
// durable research-scan job body (Stage 3, T-3.5).

import { db } from "./tenant-db";
import { writeEntityState } from "./render-failure-state";
import { assertCtx } from "./tenant";
import { generateTopicResearch } from "./ai";
import { applyPerformanceBoost } from "./analytics";
import { errorText } from "./redact";
import { aiCall } from "./budget";
import { llmWebSearch } from "./llm";
import { isMusicMoodId, moodTags, NICHE_MOODS } from "./music";
import { rankCandidates } from "./music-director";
import type { ResearchIdea, ResearchMusicSuggestion, ResearchSessionDTO, ResearchSource } from "./types";

interface StoredPayload {
  ideas?: ResearchIdea[];
  nicheSummary?: string;
  // Persisted by the jobbed research scan (Stage 1, T-1.10) when generation
  // fails — survives restarts, unlike the job registry's in-memory error.
  error?: string;
}

export function serializeSession(row: {
  id: string;
  niche: string;
  query: string;
  ideas: string;
  createdAt: Date;
}): ResearchSessionDTO {
  let ideas: ResearchIdea[] = [];
  let nicheSummary = "";
  let error: string | null = null;
  try {
    const parsed = JSON.parse(row.ideas) as StoredPayload;
    ideas = Array.isArray(parsed.ideas) ? parsed.ideas : [];
    nicheSummary = parsed.nicheSummary ?? "";
    error = typeof parsed.error === "string" ? parsed.error : null;
  } catch {
    // legacy/corrupt rows degrade to empty ideas
  }
  return {
    id: row.id,
    niche: row.niche,
    query: row.query,
    nicheSummary,
    ideas,
    error,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Stage 5 (module A) — attach REAL web sources to the LLM-synthesized ideas.
 *
 * One web search per scan (the niche + query the user asked about); results
 * are matched to ideas by keyword overlap — a source is relevant to an idea
 * when the idea's keywords appear in the source's title/snippet. Pure +
 * unit-tested: the scan is the only caller, but the matching policy (what
 * earns a citation) deserves a pin.
 */
export function matchSourcesToIdeas(
  ideas: ResearchIdea[],
  results: { url: string; name: string; snippet: string; host: string }[],
  maxPerIdea = 3
): Map<string, ResearchSource[]> {
  const byIdea = new Map<string, ResearchSource[]>();
  if (results.length === 0) return byIdea;

  // Tokenize a source's text once: lowercase words ≥3 chars.
  const tokenize = (text: string): Set<string> =>
    new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
    );

  const tokenized = results.map((r) => ({
    result: r,
    tokens: tokenize(`${r.name} ${r.snippet} ${r.host}`),
  }));

  for (const idea of ideas) {
    const scored = tokenized
      .map(({ result, tokens }) => {
        const hits = idea.keywords.filter((k) =>
          k
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(Boolean)
            .some((w) => tokens.has(w))
        ).length;
        return { result, score: hits };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxPerIdea)
      .map((x) => ({
        url: x.result.url,
        name: x.result.name,
        host: x.result.host,
      }));
    if (scored.length > 0) byIdea.set(idea.id, scored);
  }
  return byIdea;
}

/**
 * Music Director at TOPIC time — attach a library-backed bed suggestion to
 * every idea the scan produced. Mood context: the strategist's per-topic
 * preset when it survived closed-set validation, else the niche → tag
 * mapping (NICHE_MOODS); the ranking is the Director's ONE ranking law
 * (rankCandidates) over the REAL recommendable pool. Fail-open by contract:
 * an empty library or a library error must never fail a research scan —
 * ideas without a suggestion ship exactly as before. The suggestion is a
 * PROPOSAL snapshot (like the web-source grounding): it never touches the
 * video row silently — a greenlit idea carries the MOOD onto the video, and
 * an applied bed still goes through the Director's approve → apply gate
 * with rights re-verified at approval time.
 */
async function attachMusicSuggestions(
  ideas: ResearchIdea[],
  niche: string
): Promise<ResearchIdea[]> {
  try {
    const tracks = await db.musicTrack.findMany();
    if (tracks.length === 0) return ideas;
    return ideas.map((idea) => {
      const wanted =
        idea.musicMood && idea.musicMood !== "auto" && isMusicMoodId(idea.musicMood)
          ? moodTags(idea.musicMood)
          : (NICHE_MOODS[niche] ?? []);
      const [top] = rankCandidates(tracks, {
        moodId: null,
        niche,
        audioDurationSec: null,
        monetized: false,
        extraMoodTags: wanted,
      });
      if (!top) return idea;
      const src = tracks.find((t) => t.id === top.trackId);
      const suggestion: ResearchMusicSuggestion = {
        trackId: top.trackId,
        name: top.name,
        moodTags: top.moodTags,
        durationSec: top.durationSec,
        category: top.category,
        isOriginal: src?.isOriginal ?? top.category === "platform_owned",
        score: top.score,
        reasons: top.reasons.slice(0, 3),
      };
      return { ...idea, musicSuggestion: suggestion };
    });
  } catch {
    return ideas;
  }
}

/**
 * The research-scan job body — extracted from the POST /api/research closure
 * (Stage 3, T-3.5) so the SAME code runs from the request path and from the
 * durable queue (boot re-enqueue / standalone worker). Everything derives
 * from the session row (niche, query), so a restart resumes the scan.
 * Must run inside a tenant ctx (the queue restores it from the Job row).
 */
export async function runResearchScan(sessionId: string): Promise<void> {
  const ctx = assertCtx("runResearchScan");
  const session = await db.researchSession.findUnique({ where: { id: sessionId } });
  if (!session) return; // deleted while queued — end quietly

  try {
    const result = await generateTopicResearch({ niche: session.niche, query: session.query });
    const boosted = await applyPerformanceBoost(result.ideas);
    let ideas = boosted.ideas;

    // Stage 5 (module A) — ground the scan with one real web search. Fail-open
    // by contract (llmWebSearch returns [] on any failure): ideas without
    // sources are still shipped, exactly as before.
    const searchQuery =
      `${session.niche}${session.query && session.query !== "—" ? ` ${session.query}` : ""}`.trim();
    const results = await aiCall("search", "research web grounding", () =>
      llmWebSearch(searchQuery, 10)
    ).catch(() => []);
    if (results.length > 0) {
      const sources = matchSourcesToIdeas(ideas, results);
      ideas = ideas.map((idea) =>
        sources.has(idea.id) ? { ...idea, sources: sources.get(idea.id) } : idea
      );
    }

    const finalResult = { ...result, ideas: await attachMusicSuggestions(ideas, session.niche) };

    // Phase 2 (master plan after 941a6ee) — the guarded state write: the
    // async research job can outlive its session row (an E2E teardown or a
    // real deletion). updateMany matches zero rows instead of printing a
    // P2025; the Activity row lands only when the session update did.
    await writeEntityState({
      entityLabel: "research session",
      update: () =>
        db.researchSession.updateMany({
          where: { id: sessionId },
          data: { ideas: JSON.stringify(finalResult) },
        }),
      onLanded: () =>
        db.activity.create({
          data: {
            organizationId: ctx.organizationId,
            userId: ctx.userId,
            stage: "research",
            message: `Topic Radar scanned "${session.niche}"${session.query && session.query !== "—" ? ` for "${session.query}"` : ""} — ${ideas.length} ideas found${boosted.boosted > 0 ? ` (${boosted.boosted} performance-boosted)` : ""}${results.length > 0 ? ` · ${ideas.filter((i) => i.sources?.length).length} source-grounded` : ""}${ideas.some((i) => i.musicSuggestion) ? ` · ${ideas.filter((i) => i.musicSuggestion).length} music-matched` : ""}`,
          },
        }),
    });
  } catch (err) {
    const message = errorText(err, "Research failed");
    // Persist the failure on the session itself — the job registry's
    // in-memory lastJobError is lost on restart, the row is not. The write
    // is the guarded variant (Phase 2): a deleted session matches zero rows
    // instead of printing a P2025, and the Activity row is count-gated.
    await writeEntityState({
      entityLabel: "research session",
      update: () =>
        db.researchSession.updateMany({
          where: { id: sessionId },
          data: { ideas: JSON.stringify({ ideas: [], nicheSummary: "", error: message }) },
        }),
      onLanded: () =>
        db.activity.create({
          data: {
            organizationId: ctx.organizationId,
            userId: ctx.userId,
            stage: "research",
            level: "error",
            message: `Topic Radar failed: ${message}`,
          },
        }),
    });
    throw err;
  }
}
