// canonical.ts — THE CANONICAL SERIALIZATION CONTRACT (platform-wide).
//
// One deterministic serializer for every versioned document the studio
// emits: plan envelopes, drawable IRs, audio receipts, manifests. THE LAW:
// object keys sort, numbers go through the fixed-precision formatter,
// arrays keep their declared order (order is CONTRACT, not implementation
// detail), and non-finite numbers throw instead of poisoning a document
// with a NaN that would JSON.stringify to null.
//
// Every contract module (plan-envelope.ts, whiteboard/drawable-ir.ts,
// audio-receipt.ts) serializes through THIS module so two documents can
// never disagree about what "the same bytes" means.

import { createHash } from "node:crypto";

export { canonicalNumber, canonicalStringify } from "./canonical-json";

/** sha256 hex over a string — the fingerprint primitive every document uses. */
export function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** sha256 hex over bytes — the content-hash primitive for asset provenance (sandbox studio). */
export function sha256HexBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
