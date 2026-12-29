// Metadata-only editorial review response. Never an asset assignment,
// changed plan, approved image, or production/render authorization.
import type { VisualTreatmentDecision } from "../../../scripts/lib/sl02e-visual-treatment";

export interface AuthoredSlideVisualAdvice {
  version:1;
  method:"metadata-only";
  draftFingerprint:string;
  /** Advisory display lifetime; a refresh always revalidates the signed draft. */
  validForMs:60000;
  rows:({sceneRef:string}&VisualTreatmentDecision)[];
}
