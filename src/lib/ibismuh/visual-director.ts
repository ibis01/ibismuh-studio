// KB-02 Stage 1 — deterministic Visual Director.
//
// This module turns the already-approved KB-01 scene narration into shot
// briefs. It is deliberately pure and offline: no provider call, asset
// download, renderer mutation, or invented narration. Later KB-02 stages can
// feed these briefs into retrieval and human approval.

import type { LaneScene } from "./planner-types";

export interface VisualDirectorContext {
  topic?: string;
  tone?: string;
  characterName?: string;
  characterDescription?: string;
  style?: string;
  palette?: string[];
}

export interface VisualShotBrief {
  sceneIndex: number;
  sceneId: string;
  narration: string;
  subject: string;
  action: string;
  setting: string;
  mood: string;
  composition: string;
  continuity: {
    characters: string[];
    locations: string[];
    props: string[];
    timeOfDay?: string;
    colorPalette?: string[];
  };
  assetNeeds: {
    preferredType: "existing" | "generated" | "hybrid";
    searchTerms: string[];
    requiredTags: string[];
    fallbackAllowed: boolean;
  };
  reason: string;
}

export interface VisualDirectorOutput {
  shots: VisualShotBrief[];
  sourceSceneCount: number;
  narrationCoveredExactly: boolean;
  mode: "deterministic-offline";
}

const WORDS = /[a-z][a-z'-]*/gi;
const STOP = new Set("a an and are as at by for from in into is it of on or the their this to was were with".split(" "));
const SETTING_WORDS = new Set("home house school classroom office market city village road street coast sea ocean mountain valley desert forest river room studio hospital court farm station".split(" "));
const ACTIONS: Array<[RegExp, string]> = [
  [/\b(build|make|create|construct|assemble|install|repair)\b/i, "building or making"],
  [/\b(walk|travel|move|cross(?:es|ing)?|enter|leave|arrive|journey|ride)\b/i, "moving through the scene"],
  [/\b(show|see|look|watch|observe|notice|discover|find)\b/i, "revealing or examining"],
  [/\b(measure|count|calculate|compare|record|map|study|learn)\b/i, "examining evidence or information"],
  [/\b(grow|rise|fall|change|turn|flow|heat|cool)\b/i, "showing a visible change"],
];
const MOODS: Array<[RegExp, string]> = [
  [/\b(danger|risk|storm|conflict|crisis|fail|loss)\b/i, "tense and cautionary"],
  [/\b(hope|success|solve|safe|bright|future|progress)\b/i, "hopeful and forward-looking"],
  [/\b(old|ancient|history|memory|past)\b/i, "reflective and historical"],
  [/\b(quiet|calm|slow|rest|peace)\b/i, "calm and contemplative"],
];

function words(text: string): string[] {
  return (text.match(WORDS) ?? []).map((w) => w.toLowerCase()).filter((w) => !STOP.has(w));
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function findSetting(narration: string, previous?: string): string {
  const found = words(narration).find((word) => SETTING_WORDS.has(word));
  return found ? `a ${found}` : previous ?? "an appropriate documentary setting";
}

function findAction(narration: string): string {
  return ACTIONS.find(([pattern]) => pattern.test(narration))?.[1] ?? "holding on the central idea";
}

function findMood(narration: string, tone?: string): string {
  return MOODS.find(([pattern]) => pattern.test(narration))?.[1] ?? tone ?? "clear and purposeful";
}

function subjectFor(narration: string, topic?: string): string {
  const text = `${topic ?? ""} ${narration}`.toLowerCase();
  if (/tea|kettle|leaf|cup|aroma|pour|boil|flavou?r/.test(text)) return "tea kettle tea leaves warm cup";
  if (/bridge|span|steel|concrete|tension|compression|engineer|foundation|load/.test(text)) return "bridge span steel concrete supports";
  if (/merchant|caravan|trade|route|market|desert|oasis|map|ship|journey/.test(text)) return "merchant caravan trade route map";
  const nouns = words(narration).filter((word) => !["editorial", "illustration", "documentary", "holding", "central"].includes(word)).slice(0, 4);
  return nouns.length > 0 ? nouns.join(" ") : topic ?? "the documentary idea";
}

function concreteTerms(narration: string, topic: string | undefined): string[] {
  const text = `${topic ?? ""} ${narration}`.toLowerCase();
  if (/tea|kettle|leaf|cup|aroma|pour|boil|flavou?r/.test(text)) return ["kettle", "boiling water", "tea leaves", "pouring tea", "warm cup"];
  if (/bridge|span|steel|concrete|tension|compression|engineer|foundation|load/.test(text)) return ["bridge", "span", "steel", "concrete", "load", "inspection"];
  if (/merchant|caravan|trade|route|market|desert|oasis|map|ship|journey/.test(text)) return ["merchant", "caravan", "desert route", "map", "market", "trade"];
  return [];
}

function compositionFor(index: number, action: string): string {
  if (action.startsWith("moving")) return index % 2 ? "wide establishing shot with directional movement" : "medium tracking shot with a clear subject silhouette";
  if (action.startsWith("examining")) return "medium close-up with evidence or labels in the foreground";
  if (action.startsWith("revealing")) return "wide reveal that establishes subject and context";
  if (action.startsWith("showing")) return "clear before-and-after or process composition";
  return "balanced medium shot with one dominant visual idea";
}

/** Build deterministic shot briefs from KB-01 scenes. Narration is copied,
 * never rewritten; continuity inherits the prior scene's setting when the
 * next scene does not declare one. */
export function directVisualStory(
  scenes: readonly Pick<LaneScene, "id" | "index" | "narration" | "visualIntent">[],
  context: VisualDirectorContext = {},
): VisualDirectorOutput {
  let previousLocation: string | undefined;
  const shots = scenes.map((scene, position) => {
    const narration = scene.narration;
    const subject = scene.visualIntent.trim() || subjectFor(narration, context.topic);
    const action = concreteTerms(narration, context.topic)[0] ? `${findAction(narration)} involving ${concreteTerms(narration, context.topic)[0]}` : findAction(narration);
    const setting = findSetting(narration, previousLocation);
    const mood = findMood(narration, context.tone);
    previousLocation = setting;
    const props = unique(words(narration).filter((word) => !SETTING_WORDS.has(word)).slice(0, 4));
    const searchTerms = unique([...concreteTerms(narration, context.topic), subject, action, setting, mood, context.style ?? ""].flatMap((value) => words(value))).slice(0, 16);
    return {
      sceneIndex: scene.index,
      sceneId: scene.id,
      narration,
      subject,
      action,
      setting,
      mood,
      composition: compositionFor(position, action),
      continuity: {
        characters: context.characterName ? [context.characterName] : [],
        locations: [setting],
        props,
        ...(context.palette ? { colorPalette: [...context.palette] } : {}),
      },
      assetNeeds: {
        preferredType: "existing" as const,
        searchTerms,
        requiredTags: unique([mood, setting, context.style ?? ""]),
        fallbackAllowed: true,
      },
      reason: "deterministic offline brief from source narration; retrieval and generation are separate approved stages",
    };
  });
  return {
    shots,
    sourceSceneCount: scenes.length,
    narrationCoveredExactly: shots.every((shot, i) => shot.narration === scenes[i]?.narration),
    mode: "deterministic-offline",
  };
}
