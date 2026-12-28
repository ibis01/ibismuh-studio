// classic.ts — the classic-lane planner (script → 3-7 kenburns beats).
//
// The full narration is split into beats: an LLM pass drafts them, with a
// deterministic sentence split as the declared fallback. Every beat gets
// an image-prompt visual intent, an alternating Ken Burns camera, the
// shared estimate timing, and a caption from its first sentence.

import type { LaneScene, PlannerOutput } from "../planner-types";
import { isNativeClassicLocal } from "../studio-catalogs";
import { classicLocalSentences, classicLocalScript } from "../native-classic-contract";
import { LANE_REGISTRY } from "../studio-lanes";
import { chatJson } from "../providers/llm";
import {
  asRecordArray,
  asString,
  captionFor,
  collapse,
  firstWords,
  groupEven,
  kenburnsPose,
  sceneShell,
  splitSentences,
  truncate,
  type PlannerInput,
} from "./index";
import { chapterize, isDocumentaryTone } from "./documentary";

const LANE = LANE_REGISTRY.classic;
const MIN_BEATS = 3;
const MAX_BEATS = 7;

interface BeatDraft {
  narration: string;
  visualIntent: string;
  caption: string;
}

export async function planClassic(input: PlannerInput): Promise<PlannerOutput> {
  const script = isNativeClassicLocal("classic",input.voice) ? classicLocalScript(input.brief) : collapse(input.brief.script ?? input.brief.topic ?? "");
  let llmPass: "full" | "skipped" = "skipped";
  let note = "llm pass unavailable — deterministic sentence split (declared)";
  let beats: BeatDraft[] | null = null;

  if(isNativeClassicLocal("classic",input.voice)){
    const authored=script;
    if(input.brief.scenes?.length)beats=input.brief.scenes.map(s=>({narration:collapse(s.narration),visualIntent:collapse(s.visualIntent??""),caption:captionFor(s.narration)}));
    else {
      const sentences=classicLocalSentences(authored);
      const groups=sentences.length>MAX_BEATS?groupEven(sentences,MAX_BEATS):sentences;
      beats=groups.map(narration=>({narration,visualIntent:`editorial illustration: ${firstWords(narration,12)}`,caption:captionFor(narration)}));
    }
    note="creator-authored Classic narration · deterministic local sentence planning (no provider)";
  } else if (script.length > 0) {
    const system = [
      `You are the classic-lane beat planner for Ibismuh Studio.`,
      `Split the narration into ${MIN_BEATS}-${MAX_BEATS} spoken beats.`,
      `Reply with ONLY a JSON array (no prose, no markdown fences):`,
      `[{"narration":"...","visualIntent":"...","caption":"..."}]`,
      `narration: 1-3 sentences of the script, in order, covering it completely;`,
      `visualIntent: image prompt (subject, setting, mood, lighting);`,
      `caption: max 80 chars.`,
    ].join(" ");
    const user = [
      input.brief.topic ? `Topic: ${input.brief.topic}` : "",
      input.tone ? `Tone: ${input.tone}` : "",
      `Script: ${script}`,
    ]
      .filter(Boolean)
      .join("\n");
    const raw = await chatJson<unknown>(system, user, { maxItems: MAX_BEATS });
    beats = validateBeats(raw);
    if (beats !== null) {
      llmPass = "full";
      note = `llm beat plan accepted (${beats.length} beats)`;
    }
  } else {
    note = "empty brief script — single declared placeholder beat";
  }

  const finalBeats = beats ?? deterministicBeats(script);
  const scenes: LaneScene[] = finalBeats.map((b, i) => {
    const shell = sceneShell(i, b.narration, b.visualIntent || `editorial illustration: ${firstWords(b.narration, 12)}`);
    return {
      ...shell,
      caption: b.caption.length > 0 ? b.caption : shell.caption,
      camera: kenburnsPose(i, `${b.visualIntent} ${b.narration}`, input.aspect),
    };
  });

  // S8 — THE DOCUMENTARY DISCIPLINE (roadmap Phase 5): when the creator's
  // tone asks for documentary, the beats ride the chapter/evidence pass —
  // the beats GROUP into chapters and every chapter GRADES its evidence
  // (the honesty law: no invented citation; a factual chapter without a
  // carried source is a DECLARED gap). The receipt rides plannerMeta (the
  // additive planning artifact — the scene grammar is untouched); a
  // non-documentary plan compiles EXACTLY as before (the battery pins it).
  let metaNote = note;
  if (isDocumentaryTone(input.tone) && script.length > 0) {
    const receipt = chapterize(
      script,
      3,
      // The pipeline's brief does not carry sources yet (the research
      // sources ride the Video row) — the grading runs with NONE, so every
      // factual chapter is honestly a declared gap. The research-source
      // composition is the named follow-up (the S8 receipt records it).
      [],
    );
    metaNote = `${note}; documentary pass: ${receipt.chapters.length} chapters, ${receipt.cited} cited, ${receipt.declaredUncited} declared-uncited — ${receipt.law}`;
  }

  return {
    lane: "classic",
    scenes,
    fallback: {
      mode: "kenburns",
      reason:
        "plan-time default — provider art availability is decided later in the pipeline; Smart Motion kenburns is the lane's declared render mode",
    },
    plannerMeta: { planner: LANE.planner, llmPass, note: metaNote },
  };
}

function validateBeats(raw: unknown): BeatDraft[] | null {
  const rows = asRecordArray(raw, MAX_BEATS);
  if (rows.length < MIN_BEATS) return null;
  const beats: BeatDraft[] = [];
  for (const row of rows) {
    const narration = asString(row.narration);
    if (narration === null) return null;
    beats.push({
      narration: collapse(narration),
      visualIntent: collapse(asString(row.visualIntent) ?? ""),
      caption: truncate(asString(row.caption) ?? "", 80),
    });
  }
  return beats;
}

function deterministicBeats(script: string): BeatDraft[] {
  let chunks = splitSentences(script);
  if (chunks.length === 0) chunks = script.trim().length > 0 ? [script.trim()] : [];
  // A very short script cannot honestly yield MIN_BEATS — split clauses, else keep fewer beats.
  if (chunks.length < MIN_BEATS) {
    chunks = chunks
      .flatMap((s) => s.split(/[,;:]\s*/))
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  if (chunks.length === 0) {
    return [{ narration: "", visualIntent: "editorial illustration: topic placeholder", caption: "" }];
  }
  const grouped = chunks.length > MAX_BEATS ? groupEven(chunks, MAX_BEATS) : chunks;
  return grouped.map((narration) => ({
    narration,
    visualIntent: `editorial illustration: ${firstWords(narration, 12)}`,
    caption: captionFor(narration),
  }));
}
