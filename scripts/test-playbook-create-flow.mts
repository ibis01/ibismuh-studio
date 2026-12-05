#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase Two — the create-flow "Choose a production direction"
 * step battery (design freeze docs/design/wb-playbooks-phase-zero.md
 * §10.1/§10.2), as a PURE SOURCE SCAN of
 * src/components/ibismuh/views/create-view.tsx plus behavioral checks of
 * the registry and the pure scaffold-body builder the flow rides.
 *
 *   npm run test:playbook-create-flow
 *   node --import tsx scripts/test-playbook-create-flow.mts
 *
 * The pins (the §10.1/§10.2 create-flow contract):
 *   1. WHITEBOARD-ONLY GATE — the direction section renders ONLY when the
 *      chosen render mode is "whiteboard"; the degraded note is gated the
 *      same way; the section component has exactly one render site.
 *   2. EXACT REGISTRY DIRECTIONS — the cards render from the catalogue
 *      rows (no local direction list, no direction-name literals in the
 *      file); "Editorial Sketch" and "Bold Social Motion" appear NOWHERE
 *      in the file; the registry itself carries exactly the three
 *      truth-mapped directions, whiteboard-lane only, honestly
 *      sample-unavailable.
 *   3. SKIP IS THE DEFAULT — the selection state initializes to null, the
 *      explicit skip choice exists and is clearly labeled, and selecting a
 *      card is the ONLY path that can put a playbookId on the wire.
 *   4. BYTE-IDENTICAL BODY — the scaffold body builder spreads
 *      playbookId/playbookVersion conditionally; no direction ⇒ "{}"
 *      (byte-identical to the pre-playbook body); the graphics lane never
 *      carries the keys.
 *   5. VERSION ALWAYS RIDES — playbookVersion is pinned from the
 *      catalogue's currentVersions at the scaffold call site; a
 *      playbookId without a version never goes on the wire; every
 *      registry current version is a non-empty string.
 *   6. CATALOGUE FAILURE DEGRADES — the catalogue fetch's catch hides the
 *      section (null catalogue + unavailable flag + selection reset); the
 *      unavailable flag is set ONLY there; creation is never blocked.
 *   7. A11Y + HONESTY — a labeled radiogroup, aria-pressed on every
 *      choice, real buttons with visible focus rings, ≥44px touch
 *      targets, the 1-col/3-col responsive grid, best-for top 3 /
 *      avoid-when top 2, the "Whiteboard lane · supported" status and the
 *      honest sample-unavailable note; no imagery anywhere in the cards.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  PLAYBOOK_CURRENT_VERSION,
  playbookCatalogRows,
} from "../src/lib/ibismuh/playbooks/registry";

let pass = 0;
let fail = 0;
const fails: string[] = [];

function check(name: string, fn: () => void): void {
  try {
    fn();
    pass++;
    console.log(`  PASS ${name}`);
  } catch (e) {
    fail++;
    const msg = e instanceof Error ? e.message : String(e);
    fails.push(`${name}: ${msg.split("\n")[0].slice(0, 220)}`);
    console.log(`  FAIL ${name} — ${msg.split("\n")[0].slice(0, 220)}`);
  }
}

/**
 * Replace comments with whitespace, keeping string/template literals
 * verbatim (same minimal scanner as scripts/test-route-guards.mts — line +
 * block comments, ' " ` strings with backslash escapes; regex literals are
 * not tracked, the failure mode is a LOUD false positive, never a silent
 * miss).
 */
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const next = i + 1 < n ? src[i + 1] : "";
    if (c === "/" && next === "/") {
      while (i < n && src[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }
    if (c === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n && !(src[i] === "*" && i + 1 < n && src[i + 1] === "/")) {
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      out += "  ";
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      out += c;
      i++;
      while (i < n && src[i] !== quote) {
        if (src[i] === "\\" && i + 1 < n) {
          out += src[i] + src[i + 1];
          i += 2;
          continue;
        }
        out += src[i];
        i++;
      }
      out += quote;
      i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Extract a whole top-level function source by brace-matching its body
 *  (runs on comment-stripped source; the scanned functions carry no brace
 *  inside a string literal — a lone brace would desync the match LOUDLY,
 *  by producing code the Function constructor cannot parse). */
function extractFunction(stripped: string, signature: string): string {
  const idx = stripped.indexOf(signature);
  assert.ok(idx >= 0, `source contains \`${signature}\``);
  // Walk the parameter list first (destructuring braces and type
  // annotations live in there — they must not be mistaken for the body),
  // then brace-match the BODY brace that follows.
  const openParen = stripped.indexOf("(", idx);
  let pdepth = 0;
  let closeParen = -1;
  for (let i = openParen; i < stripped.length; i++) {
    if (stripped[i] === "(") pdepth++;
    else if (stripped[i] === ")") {
      pdepth--;
      if (pdepth === 0) {
        closeParen = i;
        break;
      }
    }
  }
  assert.ok(closeParen > openParen, `parameter list closes for \`${signature}\``);
  const open = stripped.indexOf("{", closeParen);
  let depth = 0;
  for (let i = open; i < stripped.length; i++) {
    if (stripped[i] === "{") depth++;
    else if (stripped[i] === "}") {
      depth--;
      if (depth === 0) return stripped.slice(idx, i + 1);
    }
  }
  assert.fail(`unbalanced braces while extracting \`${signature}\``);
}

const root = path.resolve(import.meta.dirname, "..");
const createViewPath = path.join(root, "src/components/ibismuh/views/create-view.tsx");
const raw = fs.readFileSync(createViewPath, "utf8");
const src = stripComments(raw);

// The pure pieces under behavioral test (extracted, transpiled by hand, and
// invoked — the same bytes that ship run in these checks).
const builderSrc = extractFunction(src, "function buildWhiteboardScaffoldBody(");
// De-Type-Script the extracted source for the Function constructor — the two
// annotations are pinned by the checks below, so the strips cannot hide a
// drift (the signature regexes fail first).
assert.match(builderSrc, /\?: DirectionChoice \| null/, "builder signature annotation");
assert.match(builderSrc, /\): string \{/, "builder return annotation");
const builderJs = builderSrc
  .replace(/\?: DirectionChoice \| null/, "")
  .replace(/\): string \{/, ") {");
const buildBody = new Function(`${builderJs}; return buildWhiteboardScaffoldBody;`)() as (
  playbook?: { id: string; version: string } | null,
) => string;

const sectionSrc = extractFunction(src, "function ProductionDirectionSection(");

// ===========================================================================
console.log("\n== 1. WHITEBOARD-ONLY GATE — the section exists only for the whiteboard lane ==");
// ===========================================================================

check("pin 1a — the direction section render is gated on renderMode === \"whiteboard\"", () => {
  assert.match(
    src,
    /renderMode === "whiteboard" && directionCatalog && \(\s*<ProductionDirectionSection/,
    "the section JSX must sit behind the whiteboard gate",
  );
});

check("pin 1b — the degraded note is gated on the whiteboard mode too", () => {
  assert.match(
    src,
    /renderMode === "whiteboard" && directionCatalogUnavailable && \(\s*<p/,
    "the (direction catalogue unavailable) note must sit behind the same gate",
  );
});

check("pin 1c — the section has exactly ONE render site in the file", () => {
  const uses = src.match(/<ProductionDirectionSection/g) ?? [];
  assert.equal(uses.length, 1, "exactly one <ProductionDirectionSection usage");
});

check("pin 1d — the section is rendered inside the create wizard (create-view step flow)", () => {
  // The render site sits inside the guided brief's step-2 fragment (the step
  // that picks RENDER_MODES), i.e. AFTER the render-mode picker's step block.
  const gateIdx = src.indexOf('renderMode === "whiteboard" && directionCatalog && (');
  const step2Idx = src.indexOf("{step === 2 && (");
  const step3Idx = src.indexOf("{step === 3 && (");
  assert.ok(step2Idx >= 0 && step3Idx >= 0, "the wizard steps exist");
  assert.ok(gateIdx > step2Idx && gateIdx < step3Idx, "the section lives in the step-2 fragment");
});

// ===========================================================================
console.log("\n== 2. EXACT REGISTRY DIRECTIONS — no invented direction, no banned strings ==");
// ===========================================================================

check("pin 2a — \"Editorial Sketch\" appears NOWHERE in the file (raw bytes)", () => {
  assert.doesNotMatch(raw, /editorial sketch/i);
});

check("pin 2b — \"Bold Social Motion\" appears NOWHERE in the file (raw bytes)", () => {
  assert.doesNotMatch(raw, /bold social motion/i);
});

check("pin 2c — no direction NAME literals in the file (the catalogue is the only authority)", () => {
  for (const name of ["Classic Ink", "Warm Storyboard", "Technical Clarity"]) {
    assert.ok(!raw.includes(name), `no hardcoded "${name}" literal — cards must render catalogue rows`);
  }
});

check("pin 2d — the cards render from the catalogue rows, keyed per row", () => {
  assert.match(sectionSrc, /rows\.map\(\(row\) =>/, "the cards map over the catalogue rows");
  assert.match(sectionSrc, /key=\{row\.id\}/, "each card is keyed by its catalogue row id");
  assert.match(src, /rows=\{directionCatalog\.rows\}/, "the usage feeds directionCatalog.rows verbatim");
});

check("pin 2e — the registry carries EXACTLY the nine truth-mapped directions (5a added the graphics2d seat; Phase Six added the row-lane seats)", () => {
  const rows = playbookCatalogRows();
  assert.equal(rows.length, 9, "exactly nine catalogue rows");
  assert.deepEqual(
    rows.map((r) => r.id).sort(),
    [
      "bold-social",
      "calm-narration",
      "cinematic-doc",
      "clarity-motion",
      "classic-ink",
      "keynote-mono",
      "spotlight-ad",
      "technical-clarity",
      "warm-storyboard",
    ],
    "the catalogue ids are the truth-mapped set",
  );
});

check("pin 2f — every registry direction is honestly sample-unavailable and lane-declared", () => {
  // Phase Six: the registry grew to nine directions (the five row-lane
  // records joined the four doc-lane records); the lane pins stay EXACT.
  const EXPECTED_LANES: Record<string, string[]> = {
    "classic-ink": ["whiteboard"],
    "warm-storyboard": ["whiteboard"],
    "technical-clarity": ["whiteboard"],
    "clarity-motion": ["graphics2d"],
    "cinematic-doc": ["story", "classic"],
    "bold-social": ["story", "classic", "character"],
    "spotlight-ad": ["story", "classic"],
    "calm-narration": ["classic"],
    "keynote-mono": ["slides"],
  };
  for (const row of playbookCatalogRows()) {
    assert.deepEqual(row.lanes, EXPECTED_LANES[row.id], `${row.id} declares exactly its supported lanes`);
    assert.equal(row.sample.kind, "unavailable", `${row.id} honestly reports no canonical sample`);
    assert.ok(row.sample.note.length > 0, `${row.id} carries a readable sample note`);
  }
});

// ===========================================================================
console.log("\n== 3. SKIP IS THE DEFAULT — null selection until a card is chosen ==");
// ===========================================================================

check("pin 3a — the selection state initializes to null", () => {
  assert.match(
    src,
    /const \[selectedDirection, setSelectedDirection\] = useState<string \| null>\(null\);/,
    "the direction selection starts null (skip is the default)",
  );
});

check("pin 3b — the explicit skip choice exists, clearly labeled", () => {
  assert.ok(src.includes("Skip — use the house default look"), "the skip label is present");
  assert.match(sectionSrc, /aria-pressed=\{selected === null\}/, "skip participates in the group state");
});

check("pin 3c — skip resets to null; selecting is the only path that can add playbookId", () => {
  assert.match(sectionSrc, /onClick=\{\(\) => onSelect\(null\)\}/, "the skip button selects null");
  assert.match(src, /onSelect=\{setSelectedDirection\}/, "the section's selections land in the selection state");
  // The ONLY place a scaffold body can gain playbookId is the builder fed by
  // the selection-derived choice (pinned further in 4/5).
  const bodySites = src.match(/buildWhiteboardScaffoldBody\(/g) ?? [];
  assert.equal(bodySites.length, 2, "the builder is defined once and used once (startEngineDoc)");
  assert.match(src, /body: buildWhiteboardScaffoldBody\(mode === "whiteboard" \? direction : null\)/);
});

// ===========================================================================
console.log("\n== 4. BYTE-IDENTICAL BODY — conditional spread, \"{}\" when no direction ==");
// ===========================================================================

check("pin 4a — the builder spreads playbookId/playbookVersion conditionally", () => {
  assert.match(builderSrc, /\.\.\.\(playbook\?\.id && playbook\?\.version/, "the conditional spread");
  assert.match(
    builderSrc,
    /\{ playbookId: playbook\.id, playbookVersion: playbook\.version \}/,
    "the exact two keys, together",
  );
  assert.match(builderSrc, /: \{\}/, "the else branch is the empty object");
});

check("pin 4b — BEHAVIORAL: no direction ⇒ the body is \"{}\" (byte-identical to the pre-playbook body)", () => {
  assert.equal(buildBody(), "{}");
  assert.equal(buildBody(null), "{}");
  assert.equal(buildBody(undefined), "{}");
});

check("pin 4c — BEHAVIORAL: a chosen direction adds exactly the two keys", () => {
  const version = PLAYBOOK_CURRENT_VERSION["classic-ink"];
  assert.equal(
    buildBody({ id: "classic-ink", version }),
    JSON.stringify({ playbookId: "classic-ink", playbookVersion: version }),
  );
  const parsed = JSON.parse(buildBody({ id: "warm-storyboard", version: PLAYBOOK_CURRENT_VERSION["warm-storyboard"] }));
  assert.deepEqual(Object.keys(parsed).sort(), ["playbookId", "playbookVersion"], "no third key rides");
});

check("pin 4d — the graphics lane never carries the keys (the body guard is mode-gated)", () => {
  assert.match(
    src,
    /body: buildWhiteboardScaffoldBody\(mode === "whiteboard" \? direction : null\)/,
    "non-whiteboard modes pass null — the body cannot gain playbookId",
  );
});

// ===========================================================================
console.log("\n== 5. VERSION ALWAYS RIDES — pinned from currentVersions, never undefined ==");
// ===========================================================================

check("pin 5a — BEHAVIORAL: a playbookId WITHOUT a version never goes on the wire", () => {
  assert.equal(buildBody({ id: "classic-ink" }), "{}", "versionless id ⇒ \"{}\" (the route would refuse it)");
  assert.equal(buildBody({ id: "technical-clarity", version: "" }), "{}", "empty version ⇒ \"{}\"");
  assert.equal(buildBody({ id: "", version: "1.0.0" }), "{}", "empty id ⇒ \"{}\"");
});

check("pin 5b — the scaffold call site pins the version from the catalogue's currentVersions", () => {
  assert.match(
    src,
    /version: directionCatalog\.currentVersions\[selectedDirection\]/,
    "the version is looked up from currentVersions, not invented",
  );
  assert.match(
    src,
    /renderMode === "whiteboard" && selectedDirection && directionCatalog/,
    "the choice exists only when a card is selected AND the catalogue is loaded",
  );
});

check("pin 5c — every registry current version is a non-empty string (the lookup can never yield undefined)", () => {
  for (const row of playbookCatalogRows()) {
    const v = PLAYBOOK_CURRENT_VERSION[row.id];
    assert.equal(typeof v, "string", `${row.id} has a current version`);
    assert.ok(v.length > 0, `${row.id} current version is non-empty`);
    assert.equal(v, row.version, `${row.id} current version matches the catalogue row`);
  }
});

// ===========================================================================
console.log("\n== 6. CATALOGUE FAILURE DEGRADES — hide the section, never block creation ==");
// ===========================================================================

check("pin 6a — the create flow fetches the auth-guarded catalogue route", () => {
  assert.match(
    src,
    /api<DirectionCatalog>\("\/api\/playbooks\/catalog"/,
    "the catalogue fetch rides GET /api/playbooks/catalog",
  );
});

check("pin 6b — the fetch catch hides the section AND clears any choice", () => {
  const fetchIdx = src.indexOf('api<DirectionCatalog>("/api/playbooks/catalog"');
  const slice = src.slice(fetchIdx, fetchIdx + 3000);
  assert.ok(slice.includes(".catch("), "the fetch chain has a catch");
  assert.ok(slice.includes("setDirectionCatalog(null)"), "the catalogue is nulled (section hidden)");
  assert.ok(slice.includes("setDirectionCatalogUnavailable(true)"), "the unavailable flag flips");
  assert.ok(slice.includes("setSelectedDirection(null)"), "a hidden section must not ride a stale choice");
});

check("pin 6c — the unavailable flag is set ONLY in the catch (a success can never hide the section)", () => {
  const flips = src.match(/setDirectionCatalogUnavailable\(true\)/g) ?? [];
  assert.equal(flips.length, 1, "exactly one setDirectionCatalogUnavailable(true) site");
  const flipIdx = src.indexOf("setDirectionCatalogUnavailable(true)");
  const catchIdx = src.indexOf(".catch(", fetchIdxOfCatalog(src));
  assert.ok(catchIdx >= 0 && flipIdx > catchIdx, "the flip lives in the fetch's catch");
});

check("pin 6d — the degraded note renders the honest unavailable label", () => {
  assert.ok(src.includes("(direction catalogue unavailable)"), "the small degraded note text");
});

// ===========================================================================
console.log("\n== 7. A11Y + HONESTY — labeled group, aria-pressed, focus, 44px, no imagery ==");
// ===========================================================================

check("pin 7a — the choices form a labeled radiogroup named \"Production direction\"", () => {
  assert.match(sectionSrc, /role="radiogroup"/);
  assert.match(sectionSrc, /aria-label="Production direction"/);
});

check("pin 7b — every choice is a real <button> carrying aria-pressed", () => {
  const buttons = sectionSrc.match(/<button/g) ?? [];
  assert.ok(buttons.length >= 2, "the card template + the skip choice are real buttons");
  const pressed = sectionSrc.match(/aria-pressed=\{/g) ?? [];
  assert.ok(pressed.length >= 2, "aria-pressed on the cards AND the skip choice");
});

check("pin 7c — visible focus rings and >=44px touch targets on every choice", () => {
  const rings = sectionSrc.match(/focus-visible:ring-2/g) ?? [];
  assert.ok(rings.length >= 2, "focus-visible rings on the card template and the skip choice");
  const targets = sectionSrc.match(/min-h-\[44px\]/g) ?? [];
  assert.ok(targets.length >= 2, "min-h-[44px] on the card template and the skip choice");
});

check("pin 7d — responsive: cards stack on mobile, at most three columns on sm+", () => {
  assert.match(sectionSrc, /grid grid-cols-1 gap-2 sm:grid-cols-3/, "grid-cols-1 → sm:grid-cols-3");
});

check("pin 7e — each card shows best-for (top 3) and avoid-when (top 2)", () => {
  assert.match(sectionSrc, /row\.bestFor\.slice\(0, 3\)/, "best-for top 3");
  assert.match(sectionSrc, /row\.avoidWhen\.slice\(0, 2\)/, "avoid-when top 2");
  assert.match(sectionSrc, /\{row\.name\}/, "the card names the direction");
  assert.match(sectionSrc, /\{row\.promise\}/, "the card shows the one-sentence promise");
});

check("pin 7f — the support status line is the honest lane declaration", () => {
  assert.ok(sectionSrc.includes("Whiteboard lane · supported"), "the support status string");
  assert.match(sectionSrc, /row\.lanes\.includes\("whiteboard"\)/, "the status derives from the row's lanes");
});

check("pin 7g — the honest sample-unavailable note renders from the row", () => {
  assert.match(sectionSrc, /row\.sample\.kind === "unavailable"/, "the note is gated on the honest sample state");
  assert.match(sectionSrc, /\{row\.sample\.note\}/, "the note text comes from the catalogue row");
});

check("pin 7h — no stock imagery, no fake thumbnails, in the section", () => {
  assert.doesNotMatch(sectionSrc, /<img/i, "no <img> anywhere in the section");
  assert.doesNotMatch(sectionSrc, /\bsrc=/i, "no image src anywhere in the section");
  assert.doesNotMatch(sectionSrc, /Image/, "no Image component anywhere in the section");
});

// ---------------------------------------------------------------------------

function fetchIdxOfCatalog(source: string): number {
  const idx = source.indexOf('api<DirectionCatalog>("/api/playbooks/catalog"');
  assert.ok(idx >= 0, "the catalogue fetch exists");
  return idx;
}

console.log("");
if (fail === 0) {
  console.log(`✓ WB-PLAYBOOKS Phase Two create-flow battery green — ${pass} pins`);
  console.log("ALL CHECKS PASS");
} else {
  for (const f of fails) console.error(`  ✗ ${f}`);
  console.error(`\n${fail} FAILURE(S) (${pass} passed)`);
  process.exitCode = 1;
}
