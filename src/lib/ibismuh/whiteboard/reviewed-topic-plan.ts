// Shared reviewed topic receipt -> native Whiteboard scene draft. No model,
// factual inference, changed narration, or separate evidence authority.
import type { Scene } from "../types";
import { canonicalStringify, sha256Hex } from "../canonical";
import { normalizeEvidenceText, parseReviewedEvidenceShape, type ReviewedTopicEvidence } from "../topic-evidence-contract";
import { verifyReviewedTopicEvidence, TopicEvidenceError } from "../topic-evidence";
import { ASSETS } from "./assets";
import { prepareSourceSceneVisuals } from "./source-scaffold";
import { WB_BUDGETS } from "./storyboard";

export function reviewedWhiteboardPlan(raw: unknown, topic: string) {
  let receipt: ReviewedTopicEvidence;
  try { receipt = parseReviewedEvidenceShape(raw); }
  catch { throw new TopicEvidenceError("Invalid reviewed evidence receipt"); }
  const review = verifyReviewedTopicEvidence(receipt, topic, receipt.script);
  const scenes: Scene[] = review.claims.map((claim, i) => ({
    index: i + 1, title: "Reviewed claim " + (i + 1), narration: claim.text,
    visual: claim.text, camera: "zoom-in", mood: "clear", caption: "",
    hostInScene: false, rehook: false, sfx: "none",
  }));
  if (scenes.length > WB_BUDGETS.scenesPerProject || normalizeEvidenceText(scenes.map(s => s.narration).join(" ")) !== review.script)
    throw new TopicEvidenceError("Reviewed claims differ from the Whiteboard scene draft", 409);
  return { review, scenes };
}

/** Preview the exact existing visual gate, without persisting any asset or
 * hiding unsupported text. A source claim is never shortened or rewritten. */
export function reviewedWhiteboardVisualReadiness(scenes: Scene[], claims?:readonly {id:string;text:string}[]) {
  return scenes.map(scene => {
    try {
      const claim=claims?.[scene.index-1];
      if(claim&&claim.text!==scene.narration)throw Error("Reviewed visual claim differs");
      const prepared = prepareSourceSceneVisuals({ videoId: "review-preview", scenes: [{...scene,...(claim?{claimId:claim.id}:{})}], catalog: ASSETS });
      return { index: scene.index, treatment: prepared.visuals.get(scene.index)?.kind ?? null, reason: null };
    } catch (e) {
      return { index: scene.index, treatment: null, reason: e instanceof Error ? e.message : "Unsupported drawable claim" };
    }
  });
}

export function reviewedWhiteboardBinding(review: ReviewedTopicEvidence, scenes: readonly Scene[], heads: readonly {sceneId: string; version: number}[]) {
  if (scenes.length !== review.claims.length || heads.length !== scenes.length) throw new TopicEvidenceError("Reviewed scene genesis differs", 409);
  const sceneClaims = scenes.map((scene, i) => {
    const head = heads.find(h => h.sceneId === scene.id);
    if (!scene.id || !head || scene.index !== i + 1 || scene.narration !== review.claims[i].text)
      throw new TopicEvidenceError("Reviewed claim or scene genesis changed", 409);
    return { sceneId: scene.id, index: scene.index, version: head.version, claimId: review.claims[i].id, narrationHash: sha256Hex(scene.narration) };
  });
  return { reviewedReceipt: JSON.stringify(review), reviewedSceneClaims: canonicalStringify(sceneClaims),
    reviewedBindingHash: sha256Hex(canonicalStringify({ review: review.signature, topic: review.snapshot.topic, script: review.script, sceneClaims })) };
}
