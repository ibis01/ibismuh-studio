// WB-PLAYBOOKS Phase Six — the row-lane receipt parser.
//
// The compositor/slides lanes carry no doc envelope, so the applied
// direction's receipt (playbook identity + field provenance) rides the
// Video.playbookReceipt JSON column (the verifyReport/commentsKit house
// pattern). This module is the tolerant-parse seam: a corrupt or foreign
// payload NEVER makes the row unreadable — it reads as null and every
// consumer falls back to the conservative legacy law.
//
// The persisted shape is the provenance.ts WhiteboardDocMeta block
// verbatim ({playbook?, provenance?}) — the SAME validator runs, so the
// doc lanes and the row lanes speak one receipt language.

import { parseWhiteboardDocMeta, type WhiteboardDocMeta } from "./provenance";

/** Tolerant parse of the Video.playbookReceipt column (null = legacy row
 *  / no direction). Junk reads null; a partly readable payload keeps its
 *  readable parts (the provenance.ts validator's own law). */
export function parsePlaybookReceipt(raw: string | null | undefined): WhiteboardDocMeta | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parseWhiteboardDocMeta(parsed);
  } catch {
    return null;
  }
}

/** Serialize the receipt meta for the column write (the PATCH playbookApply
 *  path is the ONLY writer — the appliedAt stamp lands here, at apply time). */
export function serializePlaybookReceipt(meta: WhiteboardDocMeta): string {
  return JSON.stringify(meta);
}
