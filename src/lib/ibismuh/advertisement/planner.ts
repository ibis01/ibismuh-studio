// advertisement/planner.ts — THE ADVERTISEMENT ENGINE (multi-engine S4).
//
// The first Gate-H engine: a REAL lane (LANE_CONTRACTS.advertisement) whose
// creative thinking lives entirely in THIS package. The spotlight-ad
// grammar (playbooks/registry.ts SPOTLIGHT_AD_1_0_0 — hook front-loaded,
// one claim per shot, the CTA lands on the closing shot) compiles the
// creator's brief into:
//
//   1. an AdPlan            — the engine's own creative doc (the shots);
//   2. GraphicsDoc          — the EXECUTION doc, compiled through the
//                             graphics native defaults so every render,
//                             draft, QC and delivery path rides the
//                             graphics lane's machinery UNTOUCHED (the
//                             shared-execution law — the kenburns
//                             precedent: character rides the compositor,
//                             advertisement rides the graphics engine);
//   3. LaneScene[]          — the universal seam for planLane;
//   4. Scene[]              — the /videos row narrations.
//
// THE HONESTY LAWS (batteries pin every one):
//   - NO INVENTED CLAIMS: every narration is the creator's own brief words
//     plus minimal connective tissue (Meet / Made for / the dash). The
//     engine never authors a statistic — a number only renders when the
//     BRIEF itself carries one (real numbers cite "creator brief"; a
//     numberless brief renders no counter — the graphics2d pseudo-stat law
//     deliberately does NOT apply to advertising, where an invented figure
//     is a compliance problem, not a placeholder).
//   - THE CTA LANDS: the closing shot is always the call to action (the
//     playbook's cta-present check, engine-enforced at compile time).
//   - PACING IS DECLARED: every shot's estimate rides the ONE house clock
//     (estimateNarrationMs); violations land in the QC receipt, never
//     silent.
//   - DETERMINISTIC WITHOUT PROVIDER: same brief → byte-identical plan
//     (engineCapabilities.deterministicWithoutProvider = true — the battery
//     pins the purity and the byte-stability).
//
// Pure leaf: imports the graphics grammar/defaults (pure), the house
// timing model (pure) and the opening-intelligence cliché detector (pure).
// Zero provider/llm/db imports — a planner that calls out is a metered
// side effect, and this lane declares none.

import { detectOpeningCliches } from "../opening-intelligence";
import { estimateNarrationMs } from "../whiteboard/timing";
import { splitSentences } from "../whiteboard/beat-plan";
import type { Placement } from "../whiteboard/svg";
import {
  DEFAULT_PLACEMENT_169,
  capLine,
  nativeCameraFor,
  nativeEnterFor,
  nativeExitFor,
  NATIVE_PALETTE,
  remapPlacement,
  textPayload,
} from "../graphics/native-defaults";
import { GRAPHICS_ICON_LIBRARY } from "../graphics/icons";
import { iconForScene } from "../graphics/planner";
import {
  GRAPHICS_BUDGETS,
  GRAPHICS_SURFACES,
  GRAPHICS_VERSION,
  type GraphicsDoc,
  type GraphicsElement,
  type GraphicsElementKind,
  type GraphicsScene,
} from "../graphics/types";
import type { GraphicComponent, LaneScene, PlannerBeatRow, PlannerOutput } from "../planner-types";
import { captionFor, sceneShell, truncate, type PlannerInput } from "../planners/index";

// ---------------------------------------------------------------------------
// The brief + the plan
// ---------------------------------------------------------------------------

/** The creator's ad brief — the four fields the Ad Studio collects. */
export interface AdBrief {
  /** The product/offer the spotlight pushes through. REQUIRED. */
  product: string;
  /** Who the ad speaks to (the relevance clause). */
  audience?: string;
  /** The value proposition, in the creator's own words. */
  objective?: string;
  /** The closing call to action (derived from the product when absent). */
  cta?: string;
}

/** The spotlight shot — one beat of the push-through grammar. */
export type AdShotRole = "hook" | "value" | "proof" | "cta";

export interface AdShot {
  id: string;
  role: AdShotRole;
  title: string;
  narration: string;
  /** The visual intent the doc compiles from (and the /videos row carries). */
  visual: string;
}

export interface AdPlan {
  brief: AdBrief;
  shots: AdShot[];
}

/** The compile-time validation error — a named refusal, never a silent
 *  thinning of the ONE required field. */
export class AdBriefError extends Error {}

const BRIEF_FIELD_MAX = 200;

function briefField(raw: unknown, name: string, required: boolean): string | undefined {
  if (raw === undefined || raw === null) {
    if (required) throw new AdBriefError(`the ad brief needs "${name}" — the spotlight grammar compiles from the creator's own words`);
    return undefined;
  }
  if (typeof raw !== "string") throw new AdBriefError(`"${name}" must be a string`);
  const v = raw.replace(/\s+/g, " ").trim();
  if (v.length === 0) {
    if (required) throw new AdBriefError(`the ad brief needs "${name}" — the spotlight grammar compiles from the creator's own words`);
    return undefined;
  }
  if (v.length > BRIEF_FIELD_MAX) throw new AdBriefError(`"${name}" exceeds the ${BRIEF_FIELD_MAX}-char brief wall — tighten the line`);
  return v;
}

/** Fail-closed brief parse: product is the one REQUIRED field (a spotlight
 *  without a product is not an ad); audience/objective/cta are optional and
 *  their absence is DECLARED in the QC receipt, never silently papered over. */
export function parseAdBrief(raw: unknown): AdBrief {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new AdBriefError("the ad brief must be an object { product, audience?, objective?, cta? }");
  }
  const rec = raw as Record<string, unknown>;
  const product = briefField(rec.product, "product", true) as string;
  return {
    product,
    ...(briefField(rec.audience, "audience", false) !== undefined ? { audience: briefField(rec.audience, "audience", false) } : {}),
    ...(briefField(rec.objective, "objective", false) !== undefined ? { objective: briefField(rec.objective, "objective", false) } : {}),
    ...(briefField(rec.cta, "cta", false) !== undefined ? { cta: briefField(rec.cta, "cta", false) } : {}),
  };
}

// ---------------------------------------------------------------------------
// The spotlight compile — hook → value → proof → cta
// ---------------------------------------------------------------------------

/** The derived CTA: the creator's own product word carries the imperative. */
export function deriveCta(brief: AdBrief): string {
  return brief.cta ?? `Try ${brief.product}`;
}

/** The hook line — the brief's own words, connective tissue only. */
export function hookLine(brief: AdBrief): string {
  return brief.audience ? `Meet ${brief.product}. Made for ${brief.audience}.` : `Meet ${brief.product}.`;
}

/** Compile the brief into the AdPlan. PURE and DETERMINISTIC: same brief →
 *  the same plan, byte for byte. Throws AdBriefError only on a missing
 *  product (the named refusal). */
export function compileAdPlan(brief: AdBrief): AdPlan {
  const cta = deriveCta(brief);
  const objective = brief.objective;
  const shots: AdShot[] = [
    {
      id: "shot-1",
      role: "hook",
      title: capLine(brief.product, 80),
      narration: hookLine(brief),
      visual: `spotlight hook — the product name lands first${brief.audience ? `, framed for ${brief.audience}` : ""} (zoom push)`,
    },
    {
      id: "shot-2",
      role: "value",
      title: capLine(objective ?? brief.product, 80),
      narration: objective ?? `${brief.product}.`,
      visual: `value shot — the creator's objective reads before the narration says it${objective ? "" : " (thinned: no objective in the brief — the shot carries the product name)"}`,
    },
    {
      id: "shot-3",
      role: "proof",
      title: capLine(objective ? `${brief.product} — ${objective}` : brief.product, 80),
      narration: objective ? `${brief.product} — ${objective}` : `${brief.product}.`,
      visual: `proof shot — the claim restated with the product attached (the creator's own words; the engine invents nothing)`,
    },
    {
      id: "shot-4",
      role: "cta",
      title: capLine(cta, 80),
      narration: `${cta}.`,
      visual: `closing shot — the call to action lands (the playbook's cta-present law, engine-enforced)`,
    },
  ];
  return { brief, shots };
}

// ---------------------------------------------------------------------------
// The deterministic QC receipt (the engine's own quality gate)
// ---------------------------------------------------------------------------

/** The ad pacing band (spotlight grammar: short, pushy shots). Violations
 *  are DECLARED in the receipt — the compile never silently stretches. */
export const AD_SHOT_MS_MAX = 12_000;
export const AD_TOTAL_MS_MAX = 90_000;

export interface AdQualityReceipt {
  hook: {
    /** 0..100 — the deterministic hook score (the scoring law below). */
    score: number;
    /** The banned-default-opener hits (opening-intelligence's detector). */
    cliches: string[];
    /** The scoring reasons, citable. */
    reasons: string[];
  };
  cta: {
    present: boolean;
    sceneId: string;
    text: string;
  };
  pacing: {
    shotMs: number[];
    totalMs: number;
    violations: string[];
  };
  /** The honest-degradation flags (absent brief fields, visible). */
  declared: string[];
  /** Real numbers the doc renders, each cited (never an invented one). */
  citedNumbers: string[];
}

/** The deterministic hook score. 0..100, reasons citable:
 *   +40 base (a hook exists — the grammar always opens one)
 *   +20 the product is named (specificity)
 *   +15 the audience is addressed (relevance)
 *   +15 a brief-carried number (concreteness)
 *   +10 cliché-free (the banned-openers detector)
 * An invented-superlatives check is out of scope by construction: the
 * engine writes no superlatives — it carries the brief. */
export function adHookScore(hook: string, brief: AdBrief): AdQualityReceipt["hook"] {
  const cliches = detectOpeningCliches(hook).map((c) => c.label);
  const reasons: string[] = [];
  let score = 0;
  score += 40;
  reasons.push("+40 the spotlight grammar always opens on a hook shot");
  if (hook.includes(brief.product)) {
    score += 20;
    reasons.push("+20 the product is named in the hook (specificity)");
  }
  if (brief.audience !== undefined && hook.includes(brief.audience)) {
    score += 15;
    reasons.push("+15 the audience is addressed (relevance)");
  }
  if (/\d/.test(hook) || (brief.objective !== undefined && /\d/.test(brief.objective))) {
    score += 15;
    reasons.push("+15 the brief carries a number (concreteness)");
  }
  if (cliches.length === 0) {
    score += 10;
    reasons.push("+10 cliché-free (the banned-openers detector)");
  } else {
    reasons.push(`cliché hit: ${cliches.join(", ")} — the score withholds its 10`);
  }
  return { score: Math.max(0, Math.min(100, score)), cliches, reasons };
}

/** Numbers the BRIEF itself carries (the only numbers the doc may render). */
function briefNumbers(brief: AdBrief): { raw: string; value: number }[] {
  const source = [brief.objective ?? "", brief.product].join(" ");
  const out: { raw: string; value: number }[] = [];
  for (const m of source.matchAll(/(\d+(?:\.\d+)?)/g)) {
    const value = Number(m[1]);
    if (Number.isFinite(value) && value > 0) out.push({ raw: m[1], value });
  }
  return out.slice(0, 1); // ONE number per spotlight — the claim stays single
}

/** The full QC receipt. PURE — the route, the studio panel and the battery
 *  all read the SAME measurement (one truth, three readers). */
export function adQualityReceipt(plan: AdPlan): AdQualityReceipt {
  const hookShot = plan.shots.find((s) => s.role === "hook");
  const ctaShot = plan.shots.find((s) => s.role === "cta");
  const shotMs = plan.shots.map((s) => estimateNarrationMs(s.narration));
  const totalMs = shotMs.reduce((a, b) => a + b, 0);
  const violations: string[] = [];
  plan.shots.forEach((s, i) => {
    const ms = shotMs[i];
    if (ms !== undefined && ms > AD_SHOT_MS_MAX) {
      violations.push(`${s.id} (${s.role}) estimates ${ms}ms — over the ${AD_SHOT_MS_MAX}ms spotlight band`);
    }
  });
  if (totalMs > AD_TOTAL_MS_MAX) {
    violations.push(`the spotlight estimates ${totalMs}ms total — over the ${AD_TOTAL_MS_MAX}ms ad wall`);
  }
  const declared: string[] = [];
  if (!plan.brief.audience) declared.push("no audience in the brief — the hook carries the product alone");
  if (!plan.brief.objective) declared.push("no objective in the brief — the value/proof shots carry the product name only (thinned, visible)");
  if (!plan.brief.cta) declared.push("no CTA in the brief — derived from the product (Try <product>)");
  const numbers = briefNumbers(plan.brief);
  const ctaSceneId = ctaShot?.id ?? "shot-4";
  return {
    hook: hookShot ? adHookScore(hookShot.narration, plan.brief) : { score: 0, cliches: [], reasons: ["no hook shot — a compile bug"] },
    cta: {
      present: ctaShot !== undefined && plan.shots[plan.shots.length - 1]?.role === "cta",
      sceneId: ctaSceneId,
      text: ctaShot?.narration ?? "",
    },
    pacing: { shotMs, totalMs, violations },
    declared,
    citedNumbers: numbers.map((n) => n.raw),
  };
}

// ---------------------------------------------------------------------------
// The Scene[] emission (the /videos row narrations)
// ---------------------------------------------------------------------------

/** The minimal Scene rows the voiceover + compositor stages speak. Camera
 *  pins the spotlight's zoom-only grammar (playbook appliedDefaults
 *  motion.mode=zoom); the first shot rides the rehook sting (the attention
 *  reset the playbook's pacing asks for). */
export function adVideoScenes(plan: AdPlan): Array<{
  index: number;
  title: string;
  narration: string;
  visual: string;
  camera: string;
  mood: string;
  caption: string;
  hostInScene: boolean;
  rehook: boolean;
  sfx: string;
}> {
  return plan.shots.map((s, i) => ({
    index: i + 1,
    title: s.title,
    narration: s.narration,
    visual: s.visual,
    camera: "zoom-in",
    mood: "uplifting",
    caption: captionFor(s.title),
    hostInScene: false,
    rehook: i === 0,
    sfx: i === 0 ? "sting" : "none",
  }));
}

// ---------------------------------------------------------------------------
// The GraphicsDoc compile (the EXECUTION doc — rides the graphics engine)
// ---------------------------------------------------------------------------

function adElement(
  id: string,
  kind: GraphicsElementKind,
  at: Placement,
  order: number,
  extra: Partial<GraphicsElement>,
): GraphicsElement {
  return { id, kind, at, enter: nativeEnterFor(kind, order), ...extra };
}

function surfaceFor(aspect: string): readonly [number, number] {
  if (aspect === "9:16") return GRAPHICS_SURFACES[1] as readonly [number, number];
  if (aspect === "1:1") return GRAPHICS_SURFACES[2] as readonly [number, number];
  return GRAPHICS_SURFACES[0] as readonly [number, number];
}

/** Compile the AdPlan into a VALIDATED GraphicsDoc. PURE, deterministic,
 *  budget-honoring (the same walls the graphics scaffold honors), and the
 *  exit/camera pass mirrors the graphics scaffold exactly (nativeExitFor +
 *  nativeCameraFor — ONE choreography vocabulary). */
export function adGraphicsDoc(plan: AdPlan, aspect: "16:9" | "9:16" | "1:1"): GraphicsDoc {
  const [width, height] = surfaceFor(aspect);
  const brief = plan.brief;
  const numbers = briefNumbers(brief);
  const objective = brief.objective;
  const sentences = objective ? splitSentences(objective).filter((s) => s.trim() !== "") : [];

  const draft: GraphicsScene[] = plan.shots.map((shot, i) => {
    const elements: GraphicsElement[] = [];
    if (shot.role === "hook") {
      elements.push(
        adElement("title", "headline", remapPlacement({ x: 960, y: 460, scale: 1, rotateDeg: 0 }, width, height), 0, {
          text: { ...textPayload("headline", capLine(brief.product, 80)), sizePx: 76, color: NATIVE_PALETTE.headline },
        }),
      );
      if (brief.audience) {
        elements.push(
          adElement("kicker", "subhead", remapPlacement({ x: 960, y: 620, scale: 1, rotateDeg: 0 }, width, height), 0, {
            text: { ...textPayload("subhead", capLine(`Made for ${brief.audience}`, 120)), color: NATIVE_PALETTE.kicker },
          }),
        );
      }
      const iconId = iconForScene(`${brief.product} ${brief.audience ?? ""}`, 0);
      const icon = GRAPHICS_ICON_LIBRARY[iconId];
      if (icon !== undefined) {
        elements.push(
          adElement("accent", "icon", remapPlacement(DEFAULT_PLACEMENT_169.icon, width, height), 0, {
            icon: { paths: [...icon.paths], color: NATIVE_PALETTE.icon },
          }),
        );
      }
    } else if (shot.role === "value") {
      // The ONE real number → a counter counting UP to it (the v1 count-up
      // law). No brief number → NO counter — the engine never invents a
      // statistic (the advertising honesty law; the graphics2d pseudo-stat
      // rule deliberately does not apply here).
      const n = numbers[0];
      if (n !== undefined && objective !== undefined) {
        elements.push(
          adElement("stat", "counter", remapPlacement(DEFAULT_PLACEMENT_169.counter, width, height), 0, {
            counter: { from: 0, to: n.value },
          }),
        );
        elements.push(
          adElement("context", "subhead", remapPlacement(DEFAULT_PLACEMENT_169.subhead, width, height), 0, {
            text: { ...textPayload("subhead", capLine(objective, 120)), color: NATIVE_PALETTE.subhead },
          }),
        );
      } else {
        elements.push(
          adElement("headline", "headline", remapPlacement({ x: 960, y: 400, scale: 1, rotateDeg: 0 }, width, height), 0, {
            text: { ...textPayload("headline", capLine(objective ?? brief.product, 80)), sizePx: 64, color: NATIVE_PALETTE.headline },
          }),
        );
        elements.push(
          adElement("sub", "subhead", remapPlacement({ x: 960, y: 600, scale: 1, rotateDeg: 0 }, width, height), 0, {
            text: { ...textPayload("subhead", capLine(brief.product, 120)), color: NATIVE_PALETTE.subhead },
          }),
        );
      }
    } else if (shot.role === "proof") {
      // The claim restated: headline + up to two bullets from the
      // objective's own sentences (the list archetype, the creator's words).
      elements.push(
        adElement("headline", "headline", remapPlacement({ x: 960, y: 230, scale: 1, rotateDeg: 0 }, width, height), 0, {
          text: { ...textPayload("headline", capLine(brief.product, 80)), sizePx: 64, color: NATIVE_PALETTE.headline },
        }),
      );
      sentences.slice(0, 2).forEach((s, bi) => {
        elements.push(
          adElement(`bullet-${bi + 1}`, "bullet", remapPlacement({ x: 960, y: 590 + 150 * bi, scale: 1, rotateDeg: 0 }, width, height), bi, {
            text: { ...textPayload("bullet", capLine(s)), color: NATIVE_PALETTE.bullet },
          }),
        );
      });
    } else {
      // cta — the closer: the call to action BIG (the playbook's
      // "the value proposition reads before the narration says it").
      elements.push(
        adElement("cta", "headline", remapPlacement({ x: 960, y: 460, scale: 1, rotateDeg: 0 }, width, height), 0, {
          text: { ...textPayload("headline", capLine(deriveCta(brief), 80)), sizePx: 72, color: NATIVE_PALETTE.kicker },
        }),
      );
      elements.push(
        adElement("brand", "subhead", remapPlacement({ x: 960, y: 620, scale: 1, rotateDeg: 0 }, width, height), 0, {
          text: { ...textPayload("subhead", capLine(brief.product, 120)), color: NATIVE_PALETTE.subhead },
        }),
      );
    }
    return { id: `scene-${i + 1}`, narration: shot.narration, background: "#ffffff", elements };
  });

  // The staged exit + camera breathe — the graphics scaffold's pass,
  // mirrored (ONE choreography vocabulary, never a second).
  const staged: GraphicsScene[] = draft.map((scene) => {
    const sceneMs = estimateNarrationMs(scene.narration);
    const counts = new Map<string, number>();
    for (const el of scene.elements) counts.set(el.kind, (counts.get(el.kind) ?? 0) + 1);
    const seen = new Map<string, number>();
    const elements = scene.elements.map((el) => {
      const order = seen.get(el.kind) ?? 0;
      seen.set(el.kind, order + 1);
      const count = counts.get(el.kind) ?? 1;
      return { ...el, exit: nativeExitFor(el.kind, order, sceneMs, count) };
    });
    return { ...scene, elements, camera: nativeCameraFor(sceneMs) };
  });

  return {
    version: GRAPHICS_VERSION,
    title: `Advertisement — ${capLine(brief.product, 100)}`.slice(0, 120),
    width,
    height,
    fps: 30,
    scenes: staged,
  };
}

// ---------------------------------------------------------------------------
// The universal seam — planLane's advertisement planner
// ---------------------------------------------------------------------------

/** The component layout rects (stacked, never overlapping — the graphics2d
 *  planner's law, mirrored). */
const HEADLINE_LAYOUT = { x: 0.08, y: 0.08, w: 0.84, h: 0.18 };
const MAIN_LAYOUT = { x: 0.08, y: 0.3, w: 0.84, h: 0.52 };
const CITATION_LAYOUT = { x: 0.08, y: 0.86, w: 0.84, h: 0.07 };

/** The shot's universal main component: a REAL brief number → statistic
 *  (cited); otherwise the role's honest kind (no invented data — the
 *  pseudo-stat law does NOT cross into advertising). */
function mainComponentFor(shot: AdShot, brief: AdBrief): GraphicComponent {
  const number = briefNumbers(brief)[0];
  if (shot.role === "value" && number !== undefined) {
    return {
      id: `${shot.id}-main`,
      kind: "statistic",
      props: { value: number.raw, label: truncate(brief.objective ?? brief.product, 40) },
      layout: MAIN_LAYOUT,
    };
  }
  if (shot.role === "cta") {
    return { id: `${shot.id}-main`, kind: "cta", props: { text: truncate(deriveCta(brief), 80) }, layout: MAIN_LAYOUT };
  }
  // hook / proof (and a numberless value): the pull-quote of the shot's
  // own narration — the creator's words, never a synthesized claim.
  return {
    id: `${shot.id}-main`,
    kind: "quote",
    props: { text: truncate(shot.narration, 120), attribution: "creator brief" },
    layout: MAIN_LAYOUT,
  };
}

/** The planLane seam (planners/index dispatch). Same AdPlan, the universal
 *  LaneScene emission. The LLM pass is "skipped" BY DECLARATION — this
 *  lane's deterministicWithoutProvider truth is real. The pipeline's
 *  StudioBrief maps onto the structured brief: topic = product, script =
 *  objective (the rich path is the Ad Studio's own brief). */
export function planAdvertisement(input: PlannerInput): PlannerOutput {
  const structured: AdBrief = {
    product: input.brief.topic,
    ...(input.brief.script ? { objective: input.brief.script } : {}),
  };
  const plan = compileAdPlan(structured);
  const receipt = adQualityReceipt(plan);

  const scenes: LaneScene[] = plan.shots.map((shot, i) => {
    const comps: GraphicComponent[] = [
      { id: `${shot.id}-headline`, kind: "headline", props: { text: shot.title }, layout: HEADLINE_LAYOUT },
      mainComponentFor(shot, structured),
    ];
    // The citation rides ONLY when a real brief number is rendered (the
    // data-provenance law — a cited claim is the creator's own).
    const number = briefNumbers(structured)[0];
    if (shot.role === "value" && number !== undefined) {
      comps.push({
        id: `${shot.id}-citation`,
        kind: "lower-third",
        props: { source: "creator brief" },
        layout: CITATION_LAYOUT,
        citation: "creator brief",
      });
    }
    return {
      ...sceneShell(i, shot.narration, shot.visual),
      components: comps,
    };
  });

  const beats: PlannerBeatRow[] = plan.shots.map((shot, i) => ({
    sceneId: `s${i + 1}`,
    concept: shot.role,
    visualIntent: shot.visual,
    candidateIds: ["hook", "value", "proof", "cta"],
    selectedIds: [shot.role],
    order: plan.shots.map((s) => s.role),
    confidence: receipt.hook.cliches.length === 0 ? 0.9 : 0.5,
    timingSource: "estimateNarrationMs (the house clock)",
    ...(receipt.pacing.violations.length > 0 ? { fallback: receipt.pacing.violations.join("; ") } : {}),
    reason: `spotlight grammar: shot ${i + 1} of 4 is the ${shot.role} — ${shot.role === "cta" ? "the playbook's cta-present law pins it last" : "the push-through order is fixed"}`,
  }));

  return {
    lane: "advertisement",
    scenes,
    fallback: {
      mode: "kinetic-doc",
      reason: "the ad doc is a GraphicsDoc on the shared graphics execution — image-free, no assets or camera generation involved",
    },
    plannerMeta: {
      planner: "advertisement-engine (spotlight grammar)",
      llmPass: "skipped",
      note: `deterministic spotlight compile — hook ${receipt.hook.score}/100, cta ${receipt.cta.present ? "lands" : "MISSING"}, pacing ${receipt.pacing.violations.length === 0 ? "inside the band" : receipt.pacing.violations.join("; ")}${receipt.declared.length > 0 ? `; declared: ${receipt.declared.join("; ")}` : ""}`,
      beats,
    },
  };
}

// ---------------------------------------------------------------------------
// Budget guard (the preflight walls the graphics engine enforces anyway —
// the compile refuses BEFORE the validator does, with the ad grammar's own
// wording)
// ---------------------------------------------------------------------------

export function assertAdPlanBudget(plan: AdPlan): void {
  if (plan.shots.length > GRAPHICS_BUDGETS.scenesPerProject) {
    throw new AdBriefError(`the spotlight compiles ${plan.shots.length} shots — over the ${GRAPHICS_BUDGETS.scenesPerProject}-scene project budget`);
  }
}
