// Unlimited-SVG reconstruction lane — RAW OUTPUT EXTRACTION + CENSUS
// (master prompt §6 extract.ts).
//
// THE CENSUS-BEFORE-SANITIZE LAW: the repo's pipeline NEUTRALIZES rather
// than punishes (upload.ts's documented design — blocked subtrees are
// stripped silently). That is the right behavior for uploads, but a
// reconstruction candidate must ACCOUNT for what the model emitted
// (master prompt §7.1: "Do not silently permit an unsupported feature").
// The census therefore runs on the RAW model output BEFORE any
// sanitization: every blocked/unsupported feature is counted on the
// receipt, and nothing survives sanitization that the receipt did not
// name first.
//
// This module is PURE string work — the authoritative security judgment
// stays in the existing wall (sanitizeSvg + validateUploadedSvg); the
// census is evidence, not enforcement.
export interface UnsupportedFeatureCensus {
  /** Counted on the RAW output, pre-sanitization. */
  features: { feature: string; count: number; klass: "blocked" | "unsupported" }[];
  total: number;
}

export interface StructureCensus {
  elements: number;
  paths: number;
  groups: number;
  texts: number;
  defs: number;
  gradients: number;
  images: number;
  filters: number;
  clipPaths: number;
  masks: number;
  patterns: number;
  uses: number;
}

/** The features the census knows. `blocked` = the sanitizer's list (they are
 *  neutralized downstream); `unsupported` = not hostile, but not representable
 *  by the stroke grammar (they pass the sanitizer and MUST be classified). */
const CENSUS_TAGS: { tag: string; klass: "blocked" | "unsupported" }[] = [
  { tag: "script", klass: "blocked" },
  { tag: "foreignObject", klass: "blocked" },
  { tag: "iframe", klass: "blocked" },
  { tag: "embed", klass: "blocked" },
  { tag: "object", klass: "blocked" },
  { tag: "image", klass: "blocked" },
  { tag: "use", klass: "blocked" },
  { tag: "animate", klass: "blocked" },
  { tag: "animateTransform", klass: "blocked" },
  { tag: "animateMotion", klass: "blocked" },
  { tag: "set", klass: "blocked" },
  { tag: "filter", klass: "unsupported" },
  { tag: "clipPath", klass: "unsupported" },
  { tag: "mask", klass: "unsupported" },
  { tag: "pattern", klass: "unsupported" },
  { tag: "linearGradient", klass: "unsupported" },
  { tag: "radialGradient", klass: "unsupported" },
];

/** Extract the SVG span from a raw model output stream (the upstream
 *  decoding law: regex-extract `<svg>…</svg>`, then validate as XML — the
 *  authoritative validation happens in the wall; here completeness only).
 *  Returns null with a readable reason when the stream carries no usable
 *  single root. */
export function extractSvgSpan(raw: string): { svg: string } | { error: string } {
  const matches = raw.match(/<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi);
  if (!matches || matches.length === 0) {
    // Distinguish the two honest failure shapes: no SVG at all vs a
    // truncated stream (the model hit its token ceiling mid-document).
    if (/<svg\b[^>]*>/i.test(raw)) {
      return { error: "the model stream opened an <svg> document but never closed it (truncated output — likely the token ceiling)" };
    }
    return { error: "the model stream carried no <svg> document" };
  }
  if (matches.length > 1) {
    return { error: `the model stream carried ${matches.length} <svg> documents — exactly one root is required` };
  }
  return { svg: matches[0] };
}

function countTag(svg: string, tag: string): number {
  // Both shapes: <tag …> (paired or self-closing). The census counts
  // occurrences, not subtrees — evidence, not parsing.
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>`, "gi");
  return svg.match(re)?.length ?? 0;
}

/** The unsupported/blocked-feature census on the RAW output (§7.1). */
export function censusUnsupportedFeatures(raw: string): UnsupportedFeatureCensus {
  const features: UnsupportedFeatureCensus["features"] = [];
  for (const { tag, klass } of CENSUS_TAGS) {
    const count = countTag(raw, tag);
    if (count > 0) features.push({ feature: tag, count, klass });
  }
  // Event handlers + unsafe URL schemes — attribute-level classes.
  const handlers = raw.match(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi)?.length ?? 0;
  if (handlers > 0) features.push({ feature: "event-handler-attributes", count: handlers, klass: "blocked" });
  const unsafeUrls = raw.match(/(?:javascript|vbscript|data)\s*:/gi)?.length ?? 0;
  if (unsafeUrls > 0) features.push({ feature: "unsafe-url-schemes", count: unsafeUrls, klass: "blocked" });
  // External references (href/url() leaving the document).
  const external = raw.match(/(?:xlink:href|href)\s*=\s*["']https?:\/\//gi)?.length ?? 0;
  if (external > 0) features.push({ feature: "external-references", count: external, klass: "blocked" });
  return { features, total: features.reduce((n, f) => n + f.count, 0) };
}

/** The structural census the §5.2 receipt requires (element/path/group/text
 *  counts — measured on whatever document the caller hands it; the pipeline
 *  measures BOTH the raw output and the admitted fragment). */
export function structureCensus(svg: string): StructureCensus {
  const elements = svg.match(/<[a-zA-Z][\w:-]*(?:\s[^>]*)?>/g)?.length ?? 0;
  const census: StructureCensus = {
    elements,
    paths: countTag(svg, "path"),
    groups: countTag(svg, "g"),
    texts: countTag(svg, "text"),
    defs: countTag(svg, "defs"),
    gradients: countTag(svg, "linearGradient") + countTag(svg, "radialGradient"),
    images: countTag(svg, "image"),
    filters: countTag(svg, "filter"),
    clipPaths: countTag(svg, "clipPath"),
    masks: countTag(svg, "mask"),
    patterns: countTag(svg, "pattern"),
    uses: countTag(svg, "use"),
  };
  return census;
}
