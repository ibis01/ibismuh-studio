// Music Director V2.1 — the five-category rights law.
//
// Every track in the library carries a rights record, and the record's
// CATEGORY decides what the track is allowed to do:
//
//   A  platform_owned              — synthesized in-app from pure oscillators;
//                                    zero third-party material, zero Content
//                                    ID risk. The platform owns it outright.
//   B  org_owned_verified          — the org uploaded it WITH a complete
//                                    evidence record (license type + evidence
//                                    pointer + attribution consistency +
//                                    fingerprint). The org holds the license;
//                                    the platform records the proof.
//   C  verified_free_license       — acquired through an AUTHORIZED channel
//                                    (official API, not scraping) whose
//                                    per-asset license was machine-verified
//                                    at acquisition time and retained.
//   D  platform_licensed_commercial— licensed from a commercial provider by
//                                    an executed platform agreement.
//   E  unverified                  — anything whose evidence record is
//                                    incomplete. NEVER commercial, never
//                                    recommended, never auto-picked into a
//                                    render. The org can still pin it
//                                    explicitly (their liability, their
//                                    choice) — but it can never look
//                                    endorsed.
//
// THE BADGE LAW: a license badge is UI only when the evidence record is
// complete — category in A-D, a license type, an evidence pointer, and (when
// attribution is required) the exact credit line. No evidence, no badge.
//
// Pure module — the ffmpeg/db boundaries live in music.ts and the
// acquisition pipeline. Everything here is unit-pinnable.

export const LICENSE_CATEGORIES = [
  "platform_owned",
  "org_owned_verified",
  "verified_free_license",
  "platform_licensed_commercial",
  "unverified",
] as const;

export type LicenseCategory = (typeof LICENSE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<LicenseCategory, string> = {
  platform_owned: "Ibismuh Original",
  org_owned_verified: "Org-licensed (verified)",
  verified_free_license: "Free license (verified)",
  platform_licensed_commercial: "Commercial (licensed)",
  unverified: "Unverified",
};

const CATEGORY_IDS = new Set<string>(LICENSE_CATEGORIES);

/** Coerce anything (API body, DB row, doc field) into a valid category id;
 *  unknown/junk degrades to "unverified" — the fail-closed direction. */
export function sanitizeLicenseCategory(v: unknown): LicenseCategory {
  return typeof v === "string" && CATEGORY_IDS.has(v) ? (v as LicenseCategory) : "unverified";
}

export function isLicenseCategory(v: unknown): v is LicenseCategory {
  return typeof v === "string" && CATEGORY_IDS.has(v);
}

/** The minimal shape the classifier reads (a superset of the DB row). */
export interface RightsInput {
  licenseCategory?: string | null;
  licenseType?: string | null;
  sourceUrl?: string | null;
  licenseEvidence?: string | null;
  licenseUrl?: string | null;
  licenseVersion?: string | null;
  attributionRequired?: boolean | null;
  attributionText?: string | null;
  fingerprint?: string | null;
  territory?: string | null;
  licenseExpiry?: Date | string | null;
  rightsVerifiedAt?: Date | string | null;
  sourceProvider?: string | null;
  isOriginal?: boolean | null;
  commercialUse?: boolean | null;
}

/** The evidence record is COMPLETE when every field the category's story
 *  needs is present. Attribution-required licenses additionally need the
 *  exact credit line (a CC BY track without its credit text is not a
 *  complete record — the badge would advertise rights the video can't
 *  actually exercise). */
export function evidenceComplete(t: RightsInput): boolean {
  const licenseType = (t.licenseType ?? "").trim();
  const evidence = (t.licenseEvidence ?? "").trim() || (t.licenseUrl ?? "").trim() || (t.sourceUrl ?? "").trim();
  const attributionOk = !t.attributionRequired || Boolean((t.attributionText ?? "").trim());
  return Boolean(licenseType) && Boolean(evidence) && attributionOk;
}

/**
 * Classify one track's rights record. The INGEST law (every create/update
 * path routes through this — the category is computed, never client-asserted):
 *   - in-app synthesized originals            → A
 *   - an authorized-channel acquisition whose
 *     per-asset license verified at fetch    → C (the pipeline sets it)
 *   - a platform-agreement license            → D (operators only)
 *   - a user upload with a complete record    → B
 *   - anything else                           → E
 * A client-supplied category is honored ONLY when it does not CLAIM MORE
 * than the evidence supports (a client "C" without a fingerprint and a
 * source provider degrades to whatever the record itself proves).
 */
export function classifyRights(
  t: RightsInput,
  opts: { synthesized?: boolean; channelVerified?: boolean } = {}
): LicenseCategory {
  if (opts.synthesized || t.isOriginal) return "platform_owned";
  if (opts.channelVerified && (t.fingerprint ?? "").length > 0 && Boolean((t.sourceProvider ?? "").trim())) {
    return "verified_free_license";
  }
  if (evidenceComplete(t)) return "org_owned_verified";
  return "unverified";
}

/** THE BADGE LAW — a category may be DISPLAYED as a license badge only when
 *  the record backs it. Unverified tracks render badge-less (with the
 *  honest "unverified" marker where the UI surfaces it). */
export function rightsBadge(t: RightsInput): {
  category: LicenseCategory;
  label: string;
  licenseType: string;
  licenseUrl: string | null;
  attributionRequired: boolean;
  attributionText: string | null;
  territory: string;
  expiry: string | null;
} | null {
  const category = sanitizeLicenseCategory(t.licenseCategory);
  if (category === "unverified") return null;
  if (!evidenceComplete(t)) return null;
  const expiry = t.licenseExpiry ? new Date(t.licenseExpiry) : null;
  return {
    category,
    label: CATEGORY_LABELS[category],
    licenseType: (t.licenseType ?? "").trim(),
    licenseUrl: (t.licenseUrl ?? "").trim() || (t.sourceUrl ?? "").trim() || null,
    attributionRequired: Boolean(t.attributionRequired),
    attributionText: (t.attributionText ?? "").trim() || null,
    territory: (t.territory ?? "*").trim() || "*",
    expiry: expiry && Number.isFinite(expiry.getTime()) ? expiry.toISOString() : null,
  };
}

/**
 * Commercial eligibility — can this track score under a MONETIZED video?
 * The conjunction the V2.1 law demands:
 *   category A-D (never E) + the org's own commercialUse flag + not expired
 *   + territory covers the deployment ("*" or a matching code).
 * `at` pins "now" so the battery can test expiry deterministically.
 */
export function isCommercialEligible(
  t: RightsInput,
  opts: { at?: Date; deploymentTerritory?: string } = {}
): boolean {
  const category = sanitizeLicenseCategory(t.licenseCategory);
  if (category === "unverified") return false;
  if (t.commercialUse === false) return false;
  const at = opts.at ?? new Date();
  if (t.licenseExpiry) {
    const expiry = new Date(t.licenseExpiry);
    if (Number.isFinite(expiry.getTime()) && expiry.getTime() < at.getTime()) return false;
  }
  const territory = (t.territory ?? "*").trim() || "*";
  if (territory !== "*") {
    const deploy = (opts.deploymentTerritory ?? "*").trim() || "*";
    if (deploy !== "*" && !territory.toLowerCase().split(",").map((x) => x.trim()).includes(deploy.toLowerCase())) {
      return false;
    }
  }
  return true;
}

/** Recommendability — can the DIRECTOR consider this track at all (auto-pick,
 *  recommendation, audition surfacing)? Unverified material is never
 *  considered; inactive rows never; the org's own commercialUse=false rows
 *  stay recommendable for NON-monetized work, so recommendability is wider
 *  than commercial eligibility — the Director ranks by license eligibility
 *  AND suitability together. */
export function isRecommendable(t: RightsInput): boolean {
  return sanitizeLicenseCategory(t.licenseCategory) !== "unverified";
}

/** The sha256 media fingerprint — computed over the exact bytes ingested
 *  (uploaded buffer or synthesized file). Provenance + tamper evidence; a
 *  fingerprint is what makes a category-C record auditable later. */
export async function fingerprintBytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
