// test-whiteboard-wb04a-centerline-handwriting.mts — the WB-04a acceptance
// battery (44 pins): genuine centerline handwriting on the registered
// Hershey Roman Simplex dataset.
//
// What is pinned, in groups:
//
//   DATASET   the committed corpus chunks + charmap reproduce byte-exact
//             against the registered provenance SHAs (registry-before-merge,
//             M0 rule 6); the generated table's content hash; the 95-glyph
//             sequential charset law; per-glyph structural sanity; the
//             measured baseline/cap/em metrics; an INDEPENDENT corpus
//             re-parse cross-checking authored stroke order.
//   LAYOUT    textToHandStrokes: authored stroke order, the cap-height /
//             baseline / descender laws, letterSpacing, determinism, and
//             the two typed refusals (GLYPH_MISSING, UNSUPPORTED_SCRIPT)
//             with their no-fallback messages.
//   EMIT      applyHandTextMode: <text> → fill="none" pen strokes with
//             sequential single-subpath ids, the pen-width law, anchor
//             shifts, the D3 underline parity, HAND_TEXT_MALFORMED on
//             markup the contract cannot honor, W3-validator cleanliness,
//             determinism.
//   ENGINE    registration through loadLibrary (anchors re-registered,
//             loud refusals at load, no wipe fallback), draw_path events
//             riding REAL path lengths through the schedule, the typed
//             §6 capacity conflict on a tight clock, the D6 genuineness
//             receipt counting handwriting in BOTH numbers, readability
//             law continuity, and legacy outline/marker byte-identity.
//   RENDER    two REAL renders through renderWhiteboard: the handwriting
//             scene (MP4 exists, non-blank ink, progressiveShare 1.0,
//             handwriting in both numbers) and the 30-glyph sentence
//             (every glyph draws; the clock plane intact).
//
// Run: node --import tsx scripts/test-whiteboard-wb04a-centerline-handwriting.mts
// (the render group needs ffmpeg + chromium, like the smoke battery)
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  HERSHEY_BASELINE_Y,
  HERSHEY_CAP_HEIGHT,
  HERSHEY_UPEM,
  HERSHEY_FONT_ID,
  hersheyCovers,
  HersheyGlyphMissingError,
  HersheyUnsupportedScriptError,
} from "../src/lib/ibismuh/whiteboard/hershey";
import {
  HERSHEY_TABLE,
  HERSHEY_TABLE_SHA256,
} from "../src/lib/ibismuh/whiteboard/glyphs-hershey";
import {
  textToHandStrokes,
  measureHandWidth,
  applyHandTextMode,
  applyGlyphTextMode,
  checkReadability,
} from "../src/lib/ibismuh/whiteboard/text-draw";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, scheduleScene, drawingGenuineness } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEventsWithReport } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const CORPUS_PARTS_DIR = path.join(ROOT, "public", "fonts", "hershey");
const MAP_PATH = path.join(CORPUS_PARTS_DIR, "romans.hmp");
const PROVENANCE_PATH = path.join(ROOT, "docs", "wb-sprint-01b", "WB-04A-HERSHEY-PROVENANCE.md");
const REGISTERED_CORPUS_SHA256 = "f64628825b4bc40461cc8c7cd3868b9a765969c738fea7a541ccc17fb7f77ef9";
const REGISTERED_MAP_SHA256 = "3f0be16ce53aa073e51933dae0b6338336103457b308fbb5f1ee5297c8c87c79";

/** The registered corpus = the lexical-order concatenation of the committed
 *  byte-exact chunks (the corpus is larger than one contents-API delivery
 *  can carry safely — WB-SPRINT-01B-R4 recorded the transport reality). */
function corpusBytes(): Buffer {
  const list = fs.readdirSync(CORPUS_PARTS_DIR)
    .filter((f) => /^hershey-corpus\.part\d+\.txt$/.test(f))
    .sort()
    .map((f) => path.join(CORPUS_PARTS_DIR, f));
  if (list.length === 0) throw new Error("no corpus chunks found under public/fonts/hershey/");
  return Buffer.concat(list.map((p) => fs.readFileSync(p)));
}

let passed = 0;
let failed = 0;
const tests: { name: string; fn: () => void | Promise<void> }[] = [];
function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn });
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}
function eq(a: unknown, b: unknown, what: string): void {
  if (a !== b) throw new Error(`${what} — expected ${String(b)}, got ${String(a)}`);
}
function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}
function throwCode(fn: () => unknown, code: string, what: string): string {
  try {
    fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes(code)) throw new Error(`${what} — threw without the ${code} code: ${msg}`);
    return msg;
  }
  throw new Error(`${what} — expected a throw carrying ${code}, got none`);
}

// ===========================================================================
// DATASET — integrity, provenance, structure (A1–A8)
// ===========================================================================

test("A1 corpus provenance: the committed chunks concatenate to the registered sha256", () => {
  const got = sha256(corpusBytes());
  eq(got, REGISTERED_CORPUS_SHA256, "the corpus sha256 (lexical-order chunk concatenation)");
  eq(HERSHEY_TABLE.corpusSha256, REGISTERED_CORPUS_SHA256, "the table's recorded corpus sha");
});

test("A2 charmap provenance: committed bytes reproduce the registered sha256", () => {
  const got = sha256(fs.readFileSync(MAP_PATH));
  eq(got, REGISTERED_MAP_SHA256, "the charmap sha256");
  eq(HERSHEY_TABLE.mapSha256, REGISTERED_MAP_SHA256, "the table's recorded charmap sha");
});

test("A3 charset law: exactly the 95 printable ASCII characters, sequential, plus the authored-ext educational symbols", () => {
  const chars = [...HERSHEY_TABLE.glyphs.keys()];
  eq(chars.length, 99, "the glyph count (95 corpus + 4 authored-ext)");
  for (let i = 0; i < 95; i++) {
    eq(chars[i], String.fromCharCode(32 + i), `sequential ASCII slot ${32 + i}`);
  }
  // WB-SPRINT-01B-R6 WP-G — the authored-ext educational symbols trail the
  // ASCII block in registered order (the mission's × requirement).
  eq(chars.slice(95).join(""), "\u00d7\u00f7\u00b1\u00b0", "the authored-ext order: × ÷ ± °");
});

test("A4 per-glyph structural sanity: strokes non-empty, points >= 2, cell-bounded, positive advances", () => {
  for (const [ch, row] of HERSHEY_TABLE.glyphs) {
    if (ch === " ") {
      eq(row.strokes.length, 0, "the space glyph is legitimately blank");
      ok(row.advance > 0, "the space advance is positive");
      continue;
    }
    ok(row.strokes.length >= 1, `glyph ${JSON.stringify(ch)} carries strokes`);
    for (const s of row.strokes) {
      ok(s.length >= 2, `glyph ${JSON.stringify(ch)} stroke has >= 2 points`);
      for (const [x, y] of s) {
        ok(x >= -16 && x <= 16 && y >= -16 && y <= 16, `glyph ${JSON.stringify(ch)} coordinate (${x},${y}) inside the Hershey cell`);
      }
    }
    ok(row.advance >= 1, `glyph ${JSON.stringify(ch)} advance positive`);
  }
});

test("A5 content hash: the committed table's canonical JSON re-hashes to the pinned sha256", () => {
  // The generator's canonicalization: compact JSON, ALL object keys sorted
  // (Python json.dumps sort_keys, ensure_ascii=TRUE default) — replicate it
  // exactly, including the \uXXXX escapes for the authored-ext symbols.
  const pyEscape = (s: string): string =>
    JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => {
      const hex = c.charCodeAt(0).toString(16).padStart(4, "0");
      return "\\u" + hex;
    });
  const rows = [...HERSHEY_TABLE.glyphs.values()].map((r) => ({ advance: r.advance, char: r.char, strokes: r.strokes }));
  const rowsJson = "[" + rows.map((r) => `{"advance":${r.advance},"char":${pyEscape(r.char)},"strokes":${JSON.stringify(r.strokes)}}`).join(",") + "]";
  const canonical = `{"baselineY":${HERSHEY_TABLE.baselineY},"capHeight":${HERSHEY_TABLE.capHeight},"glyphs":${rowsJson},"upem":${HERSHEY_TABLE.upem}}`;
  eq(sha256(canonical), HERSHEY_TABLE_SHA256, "the recomputed content hash");
  eq(HERSHEY_TABLE_SHA256, "3230a772d8ce8200ff5913c7bdea6a7eb7e057279c30f61b5cdf37a86da42d0c", "the recorded generation-time hash (WB-SPRINT-01B-R6: 95 corpus glyphs + 4 authored-ext educational symbols)");
});

test("A6 authored stroke order: an independent corpus re-parse matches the table", () => {
  // The battery parses the corpus ITSELF (its own minimal reader) for three
  // glyphs and compares stroke counts and first-stroke geometry — the table
  // is corpus-faithful, in authored order.
  const lines = corpusBytes().toString("latin1").split("\n");
  const want: Record<string, number> = { A: 501, p: 616, H: 508 };
  const found: Record<string, { strokes: [number, number][][]; left: number; right: number }> = {};
  let buf = "";
  let rec: { num: number; count: number; left: number; right: number } | null = null;
  const flush = (): void => {
    if (!rec) return;
    const pairs: string[] = [];
    for (let i = 0; i + 1 < buf.length + 1 && pairs.length < rec.count - 1; i += 2) pairs.push(buf.slice(i, i + 2));
    const strokes: [number, number][][] = [];
    let cur: [number, number][] = [];
    for (const p of pairs) {
      if (p[0] === " ") {
        if (cur.length > 0) strokes.push(cur);
        cur = [];
      } else {
        cur.push([p.charCodeAt(0) - 82, p.charCodeAt(1) - 82]);
      }
    }
    if (cur.length > 0) strokes.push(cur);
    found[String(rec.num)] = { strokes, left: rec.left, right: rec.right };
    rec = null;
    buf = "";
  };
  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (rec && buf.length / 2 < rec.count - 1) {
      buf += line;
      if (buf.length / 2 >= rec.count - 1) flush();
      continue;
    }
    const m = /^\s*(\d+)\s+(\d{1,2})(.)(.)/.exec(line);
    if (!m) continue;
    rec = { num: Number(m[1]), count: Number(m[2]), left: m[3].charCodeAt(0) - 82, right: m[4].charCodeAt(0) - 82 };
    buf = line.slice(m[0].length);
    if (buf.length / 2 >= rec.count - 1) flush();
  }
  flush();
  for (const [ch, num] of Object.entries(want)) {
    const g = found[String(num)];
    ok(g !== undefined, `glyph ${num} (${ch}) located by the independent parser`);
    const row = HERSHEY_TABLE.glyphs.get(ch);
    ok(row !== undefined, `table carries ${JSON.stringify(ch)}`);
    eq(row.strokes.length, g.strokes.length, `${ch}: the stroke count matches the corpus`);
    eq(row.advance, g.right - g.left, `${ch}: the advance matches the corpus extents`);
    eq(JSON.stringify(row.strokes[0]), JSON.stringify(g.strokes[0]), `${ch}: the FIRST stroke is the corpus's authored first stroke`);
    eq(JSON.stringify(row.strokes[row.strokes.length - 1]), JSON.stringify(g.strokes[g.strokes.length - 1]), `${ch}: the LAST stroke is the corpus's authored last stroke`);
  }
});

test("A7 measured metrics: baseline 9, cap height 21, em 30 — and the caps measure to them", () => {
  eq(HERSHEY_BASELINE_Y, 9, "the measured baseline (y-down cell)");
  eq(HERSHEY_CAP_HEIGHT, 21, "the measured cap height");
  eq(HERSHEY_UPEM, 30, "the recorded em (cap / 0.70)");
  eq(HERSHEY_FONT_ID, "hershey-roman-simplex", "the font id");
  // The flat-bottom caps' bottoms sit at the baseline (relative: y = 0
  // after the baseline subtraction) and their tops at −capHeight.
  for (const ch of ["E", "F", "H", "I", "T", "Z"]) {
    const row = HERSHEY_TABLE.glyphs.get(ch);
    ok(row !== undefined, `cap ${ch} present`);
    const ys = row.strokes.flat(2).filter((_, i) => i % 2 === 1) as number[];
    eq(Math.max(...ys) - HERSHEY_BASELINE_Y, 0, `${ch} sits ON the baseline`);
    eq(Math.min(...ys) - HERSHEY_BASELINE_Y, -HERSHEY_CAP_HEIGHT, `${ch} tops at −capHeight`);
  }
});

test("A8 provenance record: the doc registers both SHAs, the license, the generator, and the chunk law", () => {
  const doc = fs.readFileSync(PROVENANCE_PATH, "utf-8");
  ok(doc.includes(REGISTERED_CORPUS_SHA256), "the doc registers the corpus sha256");
  ok(doc.includes(REGISTERED_MAP_SHA256), "the doc registers the charmap sha256");
  ok(/public domain/i.test(doc), "the doc states the public-domain license");
  ok(doc.includes("scripts/w4-generate-hershey-table.py"), "the doc names the generator");
  ok(doc.includes("paulbourke.net/dataformats/hershey"), "the doc names the registered source");
  ok(doc.includes("hershey-corpus.part"), "the doc records the byte-exact chunk law");
});

// ===========================================================================
// LAYOUT — textToHandStrokes and the typed refusals (B1–B10)
// ===========================================================================

test("B1 layout: 'Hi' produces exactly the glyphs' authored polylines with measured advances", () => {
  const layout = textToHandStrokes("Hi", { x: 0, y: 60, size: 30 });
  const h = HERSHEY_TABLE.glyphs.get("H");
  const i = HERSHEY_TABLE.glyphs.get("i");
  eq(layout.strokes.length, h.strokes.length + i.strokes.length, "the stroke count is the glyphs' polyline total");
  const expectWidth = Math.round((h.advance + i.advance) * (30 / HERSHEY_UPEM) * 100) / 100;
  eq(layout.width, expectWidth, "the width is the measured advances at size scale");
  eq(layout.strokes[0].char, "H", "H's strokes come first (reading order)");
  eq(layout.strokes[layout.strokes.length - 1].char, "i", "i's strokes come last");
});

test("B2 cap-height law at layout scale: 'H' spans exactly capHeight × s", () => {
  const size = 48;
  const s = size / HERSHEY_UPEM;
  const layout = textToHandStrokes("H", { x: 10, y: 80, size });
  const ys = layout.strokes.flatMap((st) => [...st.d.matchAll(/L? ([\d.-]+) ([\d.-]+)/g)].map((m) => Number(m[2])));
  eq(Math.max(...ys) - Math.min(...ys), Math.round(HERSHEY_CAP_HEIGHT * s * 100) / 100, "the H's pixel height is capHeight × s");
  eq(Math.max(...ys), 80, "the H's bottom rides the requested baseline");
});

test("B3 descender law: 'p' reaches 7 units below the baseline in glyph units", () => {
  const row = HERSHEY_TABLE.glyphs.get("p");
  const ys = row.strokes.flat(2).filter((_, i) => i % 2 === 1) as number[];
  eq(Math.max(...ys) - HERSHEY_BASELINE_Y, 7, "the p's descender depth below the baseline");
  const size = 30;
  const s = size / HERSHEY_UPEM;
  const layout = textToHandStrokes("p", { x: 0, y: 40, size });
  const pys = layout.strokes.flatMap((st) => [...st.d.matchAll(/L? ([\d.-]+) ([\d.-]+)/g)].map((m) => Number(m[2])));
  eq(Math.round((Math.max(...pys) - 40) * 100) / 100, Math.round(7 * s * 100) / 100, "the layout scale honors the descender depth");
});

test("B4 determinism: layout is byte-identical across runs", () => {
  const a = textToHandStrokes("Handwriting 42!", { x: 12, y: 70, size: 36, letterSpacing: 1.5 });
  const b = textToHandStrokes("Handwriting 42!", { x: 12, y: 70, size: 36, letterSpacing: 1.5 });
  eq(JSON.stringify(a), JSON.stringify(b), "double-run byte-identity");
});

test("B5 letterSpacing: each gap adds exactly ls to the width", () => {
  const base = textToHandStrokes("ABC", { x: 0, y: 50, size: 30 });
  const spaced = textToHandStrokes("ABC", { x: 0, y: 50, size: 30, letterSpacing: 4 });
  eq(Math.round((spaced.width - base.width) * 100) / 100, 8, "two gaps × 4 = 8");
});

test("B6 measureHandWidth agrees with the layout width (one metric)", () => {
  const size = 42;
  const w1 = measureHandWidth("Ibismuh Studio", size, 2);
  const layout = textToHandStrokes("Ibismuh Studio", { x: 0, y: 60, size, letterSpacing: 2 });
  ok(Math.abs(w1 - layout.width) < 1e-6, `the measure and the layout agree (${w1} ≈ ${layout.width})`);
});

test("B7 GLYPH_MISSING: an uncovered Latin character refuses with the typed code", () => {
  const msg = throwCode(() => textToHandStrokes("abcµ", { x: 0, y: 50, size: 30 }), "GLYPH_MISSING", "µ is Latin but uncovered");
  ok(msg.includes("no glyph for"), "the message names the character law");
  try {
    textToHandStrokes("abcµ", { x: 0, y: 50, size: 30 });
  } catch (err) {
    ok(err instanceof HersheyGlyphMissingError, "the error carries the typed class");
    eq((err as HersheyGlyphMissingError).char, "µ", "the error records the offending character");
  }
});

test("B8 UNSUPPORTED_SCRIPT: non-Latin and control characters refuse", () => {
  throwCode(() => textToHandStrokes("你好", { x: 0, y: 50, size: 30 }), "UNSUPPORTED_SCRIPT", "CJK refuses");
  throwCode(() => textToHandStrokes("a\tb", { x: 0, y: 50, size: 30 }), "UNSUPPORTED_SCRIPT", "a control character refuses");
  try {
    textToHandStrokes("你好", { x: 0, y: 50, size: 30 });
  } catch (err) {
    ok(err instanceof HersheyUnsupportedScriptError, "the error carries the typed class");
    ok((err as HersheyUnsupportedScriptError).sample.includes("你"), "the error records the offending span");
  }
});

test("B9 the refusal messages carry the precise diagnosis and the no-fallback guidance", () => {
  const m1 = throwCode(() => textToHandStrokes("§", { x: 0, y: 50, size: 30 }), "GLYPH_MISSING", "§ is Latin-1 but uncovered");
  ok(/refuses loudly|never/i.test(m1), "the message states the refusal law");
  const m2 = throwCode(() => textToHandStrokes("é", { x: 0, y: 50, size: 30 }), "GLYPH_MISSING", "é is Latin-1 but uncovered");
  ok(m2.includes("GLYPH_MISSING"), "é refuses with the missing-glyph code (the precise diagnosis)");
  const m3 = throwCode(() => textToHandStrokes("你好", { x: 0, y: 50, size: 30 }), "UNSUPPORTED_SCRIPT", "CJK refuses with the script code");
  ok(m3.includes("UNSUPPORTED_SCRIPT"), "CJK refuses with the script code (not a missing glyph)");
});

test("B10 hersheyCovers: the boolean probe agrees with the refusal surface", () => {
  ok(hersheyCovers("A") && hersheyCovers("z") && hersheyCovers(" ") && hersheyCovers("~"), "the printable ASCII range is covered");
  ok(!hersheyCovers("µ") && !hersheyCovers("你") && !hersheyCovers("\n"), "everything else is not");
});

// ===========================================================================
// EMIT — applyHandTextMode (C1–C8)
// ===========================================================================

test("C1 the text element is replaced by fill-none pen strokes in its own ink", () => {
  const r = applyHandTextMode('<text id="t1" x="20" y="60" font-size="48" fill="#1d3557">Hi</text>');
  ok(!r.svg.includes("<text"), "no <text> remains");
  ok(/<path id="t1-h0" d="[^"]+" fill="none" stroke="#1d3557"/.test(r.svg), "the first pen stroke is fill-none in the text's ink");
  ok(!r.svg.includes("</text>"), "no closing text tag remains");
});

test("C2 the emitted ids are sequential and every path is a single subpath", () => {
  const r = applyHandTextMode('<text id="lbl" x="20" y="60" font-size="48" fill="#1d3557">Ab</text>');
  const ids = [...r.svg.matchAll(/id="lbl-h(\d+)"/g)].map((m) => Number(m[1]));
  eq(ids.length, HERSHEY_TABLE.glyphs.get("A").strokes.length + HERSHEY_TABLE.glyphs.get("b").strokes.length, "one path per authored polyline");
  eq(JSON.stringify(ids), JSON.stringify(ids.slice().sort((a, b) => a - b)), "the ids are sequential in document order");
  for (const m of r.svg.matchAll(/<path id="lbl-h\d+" d="([^"]+)"/g)) {
    eq((m[1].match(/M/g) ?? []).length, 1, "exactly one M per path (the S67 single-subpath law)");
    ok(/M [\d.-]+ [\d.-]+ L /.test(m[1]), "the path is M + L polylines (pen strokes, no fills)");
  }
});

test("C3 the pen-width law: deterministic, em-proportional, clamped", () => {
  const swOf = (svg: string): number[] => [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
  const small = swOf(applyHandTextMode('<text id="a" x="10" y="30" font-size="27" fill="#111">Hi</text>').svg);
  const big = swOf(applyHandTextMode('<text id="b" x="10" y="60" font-size="54" fill="#111">Hi</text>').svg);
  eq(small[0], Math.max(1.5, Math.round((27 / 18) * 100) / 100), "the 27px nib");
  eq(big[0], Math.max(1.5, Math.round((54 / 18) * 100) / 100), "the 54px nib");
  ok(big[0] > small[0], "the nib scales with the em");
  const tiny = swOf(applyHandTextMode('<text id="c" x="10" y="30" font-size="12" fill="#111">Hi</text>').svg);
  eq(tiny[0], 1.5, "the nib clamps at 1.5");
});

test("C4 anchor shifts: middle and end measure the run and shift the origin", () => {
  const start = applyHandTextMode('<text id="s1" x="100" y="60" font-size="48" fill="#111">Hi</text>');
  const middle = applyHandTextMode('<text id="s2" x="100" y="60" font-size="48" text-anchor="middle" fill="#111">Hi</text>');
  const end = applyHandTextMode('<text id="s3" x="100" y="60" font-size="48" text-anchor="end" fill="#111">Hi</text>');
  const firstX = (svg: string, id: string): number => Number(new RegExp(`id="${id}-h0" d="M ([\\d.-]+) `).exec(svg)?.[1] ?? NaN);
  const w = measureHandWidth("Hi", 48);
  const sx = firstX(start.svg, "s1");
  const mx = firstX(middle.svg, "s2");
  const ex2 = firstX(end.svg, "s3");
  ok(Math.abs(sx - 100) < 40, `the start anchor lays out at the anchor's own origin (${sx} — the first glyph's first VERTEX may sit left of the origin by its left bearing)`);
  ok(Math.abs(mx - (sx - w / 2)) < 0.05, `the middle anchor shifts by −width/2 (${mx} ≈ ${sx} − ${w / 2})`);
  ok(Math.abs(ex2 - (sx - w)) < 0.05, `the end anchor shifts by −width (${ex2} ≈ ${sx} − ${w})`);
});

test("C5 the D3 underline parity: after the letterforms, measured width, deterministic sag", () => {
  const text = '<text id="u1" x="20" y="40" font-size="48" fill="#1d3557">Hi</text>';
  const withUl = applyHandTextMode(text, { underline: true });
  const ul = /<path id="u1-ul" d="([^"]+)"/.exec(withUl.svg);
  ok(ul !== null, "the underline path exists");
  ok(ul.index > withUl.svg.lastIndexOf('id="u1-h'), "the underline comes AFTER the letterforms");
  const w = measureHandWidth("Hi", 48);
  ok(ul[1].startsWith("M 20 50.56"), "the underline starts at the baseline-derived y (40 + 48×0.22)");
  ok(ul[1].includes(` ${20 + w / 2} `) || new RegExp(`Q ${(20 + w / 2).toFixed(2).replace(/\.?0+$/, "")}`).test(ul[1]), "the mid control rides the measured half-width");
  const without = applyHandTextMode(text);
  ok(!without.svg.includes("-ul"), "absent option → no underline");
  eq(applyHandTextMode(text, { underline: true }).svg, withUl.svg, "double-run byte-identical");
});

test("C6 HAND_TEXT_MALFORMED: markup the contract cannot honor refuses loudly", () => {
  throwCode(() => applyHandTextMode('<text x="10" y="30" font-size="30" fill="#111">Hi</text>'), "HAND_TEXT_MALFORMED", "a missing id refuses");
  throwCode(() => applyHandTextMode('<text id="t" x="10" y="30" fill="#111">Hi</text>'), "HAND_TEXT_MALFORMED", "a missing font-size refuses");
  throwCode(() => applyHandTextMode('<text id="t" x="10" y="30" font-size="30" fill="none">Hi</text>'), "HAND_TEXT_MALFORMED", "a non-paint fill refuses (no ink to write with)");
  throwCode(() => applyHandTextMode('<text id="t" x="10" y="30" font-size="30" fill="#111"></text>'), "HAND_TEXT_MALFORMED", "empty content refuses");
});

test("C7 the W3 validator accepts the emitted stroke markup (loadLibrary rides clean)", () => {
  const asset: WhiteboardAsset = {
    id: "wb04a-w3",
    viewBox: { w: 400, h: 120 },
    tags: ["generic", "label"],
    svg: '<text id="lbl" x="20" y="80" font-size="48" fill="#1d3557">Hello</text>',
    textMode: "hand",
  };
  const report = validateAsset(asset as Parameters<typeof validateAsset>[0]);
  ok(report.ok, `the validator accepts the hand asset (${report.findings.map((f) => f.check).join(" · ")})`);
  const lib = loadLibrary([asset]);
  eq(lib.warnings.length, 0, "registration carries zero warnings");
});

test("C8 applyHandTextMode determinism: byte-identical double-run", () => {
  const svg = '<text id="d1" x="8" y="50" font-size="36" fill="#222">Deterministic</text>';
  eq(applyHandTextMode(svg).svg, applyHandTextMode(svg).svg, "double-run byte-identity");
});

// ===========================================================================
// ENGINE — registration, scheduling, genuineness, legacy identity (D1–D10)
// ===========================================================================

function handAsset(id: string, text: string, fontSize = 48): WhiteboardAsset {
  return {
    id,
    viewBox: { w: 900, h: 140 },
    tags: ["upload", "label"],
    svg: `<text id="lbl" x="20" y="100" font-size="${fontSize}" fill="#1d3557">${text}</text>`,
    textMode: "hand",
  };
}

test("D1 registration: the hand asset's texts become extracted paths (no texts remain)", () => {
  const lib = loadLibrary([handAsset("wb04a-d1", "Hello WB-04a")]);
  const ex = lib.extracted.get("wb04a-d1");
  ok(ex !== undefined, "the asset extracted");
  const glyphCount = "Hello WB-04a".replace(/ /g, "").length;
  ok(ex.paths.length >= glyphCount, `every glyph contributes at least one path (${ex.paths.length} paths ≥ ${glyphCount} glyphs)`);
  eq(ex.texts.length, 0, "the text left the text registry (it is drawn ink now)");
});

test("D2 the schedule emits draw_path events (never write_text) for the hand asset", () => {
  const lib = loadLibrary([handAsset("wb04a-d2", "Draw me")]);
  const ex = lib.extracted.get("wb04a-d2");
  const geo = buildGeometry([{ id: "wb04a-d2", paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }]);
  const scene = {
    id: "s",
    narration: "draw me a sentence.",
    background: "#ffffff",
    placements: [{ assetId: "wb04a-d2", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  };
  const events = scheduleScene(scene as never, 8000, geo as never) as { type: string; assetId: string; pathId: string }[];
  const draws = events.filter((e) => e.type === "draw_path" && e.assetId === "wb04a-d2");
  const wipes = events.filter((e) => e.type === "write_text");
  eq(wipes.length, 0, "no write_text events — the pen draws the letters");
  eq(draws.length, ex.paths.length, "every pen stroke is a draw event");
});

test("D3 durations ride REAL path lengths: duration ratios match ink ratios", () => {
  // A LARGE fixture — every stroke's ink length well above the scheduler's
  // 120-unit observability floor (collectSceneWork's max(120, len) law), so
  // the weight is the path length itself.
  const lib = loadLibrary([handAsset("wb04a-d3", "NMNM", 200)]);
  const ex = lib.extracted.get("wb04a-d3");
  const geo = buildGeometry([{ id: "wb04a-d3", paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }]);
  const scene = {
    id: "s",
    narration: "x",
    background: "#ffffff",
    placements: [{ assetId: "wb04a-d3", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  };
  const events = scheduleScene(scene as never, 12000, geo as never) as { type: string; pathId: string; durationMs: number }[];
  // Only the PLAIN hand strokes (the sketch pass's derived siblings — the
  // `-od`/`-h` ids — carry their own 0.45/0.55 derivedFactor and are
  // deliberately excluded from the ratio comparison).
  const draws = events.filter((e) => e.type === "draw_path" && !e.pathId.endsWith("-od") && !e.pathId.endsWith("-h"));
  ok(draws.length >= 4, `the run schedules multiple strokes (${draws.length})`);
  // The REAL path length of each emitted stroke, measured from its own d.
  const lenOf = (d: string): number => {
    const pts = [...d.matchAll(/([\d.-]+) ([\d.-]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return len;
  };
  const withLen = draws.map((e) => {
    const p = ex.paths.find((pp) => pp.id === e.pathId);
    return { dur: e.durationMs, len: lenOf(p.d) };
  });
  ok(withLen.every((w) => w.len > 120), "every stroke rides above the observability floor (the weight is the ink)");
  const ref = withLen[0];
  for (let i = 1; i < withLen.length; i++) {
    const r = withLen[i];
    const ratio = r.dur / ref.dur;
    const expected = r.len / ref.len;
    ok(Math.abs(ratio - expected) < 0.12, `stroke ${i}: duration ratio ${ratio.toFixed(3)} ≈ ink ratio ${expected.toFixed(3)}`);
  }
});

test("D4 the capacity seam: a 30-glyph sentence under a tight clock produces a TYPED conflict", () => {
  const lib = loadLibrary([handAsset("wb04a-d4", "The quick brown fox jumps over the lazy dog")]);
  const ex = lib.extracted.get("wb04a-d4");
  const geo = buildGeometry([{ id: "wb04a-d4", paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }]);
  const scene = {
    id: "s",
    narration: "The quick brown fox jumps over the lazy dog and then some.",
    background: "#ffffff",
    placements: [{ assetId: "wb04a-d4", placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  };
  const tags = new Map([["wb04a-d4", ["upload", "label"]]]);
  const meta = new Map([["wb04a-d4", {}]]);
  const laws = { capacityAwareScheduling: true, naturalVelocity: true } as never;
  const { events, feasibility } = beatSceneEventsWithReport(scene as never, 2500, geo as never, tags, undefined, meta, laws) as never as {
    events: unknown[];
    feasibility: { verdict: string; conflicts: { code: string; message: string }[] } | null;
  };
  ok(events.length > 0, "the schedule still emits events");
  ok(feasibility !== null, "the §6 report rides when the capacity law is on");
  ok(feasibility.verdict === "conflict", `the verdict is typed conflict (${feasibility.verdict})`);
  ok(feasibility.conflicts.length >= 1, "the conflict carries its typed code");
  ok(
    feasibility.conflicts.every((c) => ["CAPACITY_EXCEEDS_WINDOW", "OBSERVABILITY_FLOOR_BREACH", "MOTION_CEILING_EXCEEDED"].includes(c.code)),
    `the codes are from the typed vocabulary (${feasibility.conflicts.map((c) => c.code).join(" · ")})`
  );
  ok(feasibility.conflicts.every((c) => c.message.length > 0), "every conflict explains itself");
});

test("D5 the D6 genuineness receipt counts handwriting in BOTH numbers", () => {
  const lib = loadLibrary([handAsset("wb04a-d5", "Genuine")]);
  const ex = lib.extracted.get("wb04a-d5");
  const events = ex.paths.map((p, i) => ({ type: "draw_path", assetId: "wb04a-d5", pathId: p.id, startMs: i * 300, durationMs: 300 }));
  const g = drawingGenuineness(events as never, { glyphAssets: new Set(["wb04a-d5"]) });
  eq(g.progressiveStrokes, events.length, "counted as progressive strokes");
  eq(g.handwrittenStrokes, events.length, "counted as handwriting — BOTH numbers");
  eq(g.progressiveShare, 1, "a pure handwriting scene shares 1.0");
  eq(g.maskWipeTexts, 0, "no marker wipes — the hand mode never wipes");
  // render.ts source-level: the hand mode joins the glyphAssets accounting.
  const renderSrc = fs.readFileSync(path.join(ROOT, "src", "lib", "ibismuh", "whiteboard", "render.ts"), "utf-8");
  ok(renderSrc.includes('a.textMode === "hand"'), "render.ts counts hand-mode assets as handwriting");
});

test("D6 the readability law: hand text rides the SAME 12px wall", () => {
  const lib = loadLibrary([handAsset("wb04a-d6", "Read me", 48)]);
  ok(lib.assets.has("wb04a-d6"), "the asset registered");
  const report = checkReadability({ assetId: "wb04a-d6", textId: "lbl", placementScale: 1 }, { zoom: 1 }, { width: 1920, sceneWidth: 1920 });
  ok(report.ok, `the 48px hand text passes at scale 1 (rendered ${report.renderedPx}px)`);
  const tiny = checkReadability({ assetId: "wb04a-d6", textId: "lbl", placementScale: 0.2 }, { zoom: 1 }, { width: 1920, sceneWidth: 1920 });
  ok(!tiny.ok, "a scale-0.2 placement collapses below the wall and FAILS (the law is unchanged)");
});

test("D7 anchor re-registration: the replaced text stays measurable (one readability law)", () => {
  const lib = loadLibrary([handAsset("wb04a-d7", "Anchors")]);
  ok(lib.assets.has("wb04a-d7"), "the hand asset registered");
  // The anchors registry is module-level (TEXT_ANCHORS); checkReadability
  // resolving the anchor proves the re-registration happened.
  const report = checkReadability({ assetId: "wb04a-d7", textId: "lbl", placementScale: 1 }, { zoom: 1 }, { width: 1920, sceneWidth: 1920 });
  ok(report.ok, `the anchor resolved and measures (${report.renderedPx}px ≥ ${report.threshold}px)`);
  ok(report.reason === undefined, "no failure reason on a healthy anchor");
});

test("D8 legacy byte-identity: assets WITHOUT textMode register exactly as before", () => {
  const plain: WhiteboardAsset = {
    id: "wb04a-plain",
    viewBox: { w: 200, h: 100 },
    tags: ["upload"],
    svg: '<path id="pp" d="M 10 50 L 190 50" fill="none" stroke="#1d3557" stroke-width="3"/><text id="pt" x="20" y="30" font-size="20" fill="#1d3557">marker</text>',
  };
  const lib = loadLibrary([plain]);
  eq(lib.warnings.length, 0, "no warnings");
  const page = lib.assets.get("wb04a-plain");
  ok(page.svg.includes("<text"), "the plain asset keeps its <text> (the marker wipe path is untouched)");
  ok(page.svg.includes('id="pp"'), "the plain path is untouched");
  eq(lib.extracted.get("wb04a-plain").texts.length, 1, "the text stays in the text registry (wipe semantics)");
});

test("D9 the legacy glyph-outline mode is intact (byte-identity of the Caveat route)", () => {
  const text = '<text id="g1" x="20" y="40" font-size="48" fill="#1d3557">Hello</text>';
  const r = applyGlyphTextMode(text);
  ok(r.svg.includes('id="g1-g0-0"'), "the outline mode still emits its contour ids");
  ok(!r.svg.includes("<text"), "the outline mode still replaces the text");
  ok(/fill="#1d3557"/.test(r.svg), "the outline contours carry the fill (letterform ink)");
  ok(!r.svg.includes('fill="none" stroke="#1d3557" stroke-width='), "the outline mode does NOT emit centerline strokes");
  eq(applyGlyphTextMode(text).svg, r.svg, "double-run byte-identity");
});

test("D10 no-wipe law at registration: an uncovered character THROWS — it never wipes", () => {
  // The marker wipe would silently keep <text>; centerline mode refuses.
  throwCode(() => loadLibrary([handAsset("wb04a-d10", "café")]), "GLYPH_MISSING", "é is Latin but uncovered at registration");
  throwCode(() => loadLibrary([handAsset("wb04a-d10", "言語")]), "UNSUPPORTED_SCRIPT", "CJK refuses at registration");
});

// ===========================================================================
// RENDER — two REAL renders through renderWhiteboard (E1–E8)
// ===========================================================================

function renderProject(assetLiteral: WhiteboardAsset, sceneDurationMs: number): WhiteboardProject {
  return {
    title: "wb04a centerline handwriting battery",
    width: 640,
    height: 360,
    fps: 24,
    hand: { style: "marker" as const, scale: 1, side: "right" as const },
    scenes: [
      {
        id: "intro-empty",
        narration: "x",
        durationMs: 1200,
        background: "#ffffff",
        placements: [],
        animations: [],
        camera: [],
      },
      {
        id: "handwriting-beat",
        narration: "x",
        durationMs: sceneDurationMs,
        background: "#ffffff",
        placements: [
          {
            assetId: assetLiteral.id,
            placementId: `${assetLiteral.id}-p1`,
            placement: { x: 20, y: 40, scale: 0.6, rotateDeg: 0 },
            order: 0,
          },
        ],
        animations: [],
        camera: [],
      },
    ],
  } as unknown as WhiteboardProject;
}

async function renderAndLoad(asset: WhiteboardAsset, sceneDurationMs: number, tag: string) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), `wb04a-${tag}-`));
  const project = renderProject(asset, sceneDurationMs);
  const result = await renderWhiteboard(project, { outDir, uploadedAssets: [asset] });
  return { outDir, result };
}

test("E1 REAL render: the handwriting scene produces a real MP4", async () => {
  const asset = handAsset("wb04a-e1", "Handwriting works");
  const { outDir, result } = await renderAndLoad(asset, 9000, "e1");
  ok(fs.existsSync(result.file), `the MP4 exists at ${result.file}`);
  ok(fs.statSync(result.file).size > 10 * 1024, `the MP4 carries real bytes (${Math.round(fs.statSync(result.file).size / 1024)} KB)`);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("E2 REAL render: the receipt's genuineness counts the handwriting (both numbers, share 1.0)", async () => {
  const asset = handAsset("wb04a-e2", "Counted twice");
  const { outDir, result } = await renderAndLoad(asset, 9000, "e2");
  const scene = result.genuineness[result.genuineness.length - 1];
  ok(scene !== undefined, "the genuineness receipt carries the handwriting scene");
  ok(scene.progressiveStrokes > 0, `progressive strokes ${scene.progressiveStrokes}`);
  eq(scene.handwrittenStrokes, scene.progressiveStrokes, "every progressive stroke is handwriting — BOTH numbers");
  eq(scene.progressiveShare, 1, "the handwriting scene shares 1.0");
  eq(scene.maskWipeTexts, 0, "zero marker wipes in the handwriting scene");
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("E3 REAL render: the capacity evidence channel carries the feasibility verdict", async () => {
  const asset = handAsset("wb04a-e3", "Feasible");
  const { outDir, result } = await renderAndLoad(asset, 9000, "e3");
  const draw = result.capacityFeasibilityByScene?.find((e: { sceneId: string }) => e.sceneId === "handwriting-beat");
  ok(draw !== undefined, "the handwriting scene has a §6 row");
  ok(draw.drawEventCount > 0, `the scene drew ${draw.drawEventCount} strokes`);
  ok(draw.feasibility === null || draw.feasibility.verdict === "feasible" || draw.feasibility.verdict === "conflict", "the typed verdict shape rides the render");
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("E4 REAL render: the delivered frame carries INK (not a blank board)", async () => {
  const asset = handAsset("wb04a-e4", "Ink on board");
  const { outDir, result } = await renderAndLoad(asset, 9000, "e4");
  const frame = path.join(outDir, "probe-frame.png");
  execFileSync("ffmpeg", ["-y", "-sseof", "-0.5", "-i", result.file, "-frames:v", "1", frame], { stdio: "pipe" });
  ok(fs.existsSync(frame), "a late frame was extracted");
  // The frame's mean luma via the repo's own image codec (sharp) — a
  // hand-written board must be darker than a blank one (the defective
  // artifact's mean luma was 254.51/255 — the class this pin closes).
  const { default: sharp } = await import("sharp");
  const stats = await sharp(frame).stats();
  const luma = stats.channels[0].mean;
  ok(Number.isFinite(luma) && luma < 250, `the frame carries ink (mean luma ${luma?.toFixed(2)} < 250 — the blank board would read ≈255)`);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("E5 REAL render: the scene clock rides the window (the capacity seam, not a clamp)", async () => {
  const asset = handAsset("wb04a-e5", "Clock");
  const { outDir, result } = await renderAndLoad(asset, 9000, "e5");
  const frames = result.scenes.reduce((a: number, s: { frames: number }) => a + s.frames, 0);
  ok(frames >= 24, `the render produced ${frames} frames`);
  const expected = Math.round(((1200 + 9000) / 1000) * 24);
  ok(Math.abs(frames - expected) <= 8, `the frame count matches the authored clock (${frames} ≈ ${expected} ±8)`);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("E6 REAL render: determinism — two runs deliver the same frame count and stroke plan", async () => {
  const asset = handAsset("wb04a-e6", "Same twice");
  const a = await renderAndLoad(asset, 9000, "e6a");
  const b = await renderAndLoad(asset, 9000, "e6b");
  const framesA = a.result.scenes.reduce((x: number, s: { frames: number }) => x + s.frames, 0);
  const framesB = b.result.scenes.reduce((x: number, s: { frames: number }) => x + s.frames, 0);
  eq(framesA, framesB, "the frame counts agree");
  const genA = a.result.genuineness.map((g: { progressiveStrokes: number }) => g.progressiveStrokes);
  const genB = b.result.genuineness.map((g: { progressiveStrokes: number }) => g.progressiveStrokes);
  eq(JSON.stringify(genA), JSON.stringify(genB), "the stroke plans agree");
  fs.rmSync(a.outDir, { recursive: true, force: true });
  fs.rmSync(b.outDir, { recursive: true, force: true });
});

test("E7 REAL render: the 30-glyph sentence draws glyph by glyph (the roadmap fixture)", async () => {
  const sentence = "The quick brown fox jumps over the lazy dog"; // 43 chars / 30+ glyphs of ink
  const asset = handAsset("wb04a-e7", sentence, 40);
  const { outDir, result } = await renderAndLoad(asset, 14000, "e7");
  const draw = result.capacityFeasibilityByScene?.find((e: { sceneId: string }) => e.sceneId === "handwriting-beat");
  const letters = sentence.replace(/ /g, "").length;
  ok(draw.drawEventCount >= letters, `the sentence drew ${draw.drawEventCount} strokes ≥ ${letters} letters`);
  const scene = result.genuineness[result.genuineness.length - 1];
  eq(scene.handwrittenStrokes, scene.progressiveStrokes, "every stroke of the sentence is handwriting");
  eq(scene.progressiveShare, 1, "share 1.0 for the sentence scene");
  fs.rmSync(outDir, { recursive: true, force: true });
});

test("E8 REAL render: the intro beat stays clean while the handwriting beat carries all the ink", async () => {
  const asset = handAsset("wb04a-e8", "Two scenes");
  const { outDir, result } = await renderAndLoad(asset, 9000, "e8");
  const intro = result.genuineness[0];
  const beat = result.genuineness[result.genuineness.length - 1];
  eq(intro.progressiveStrokes, 0, "the empty intro draws nothing (honest zeros)");
  eq(intro.progressiveShare, 0, "an empty scene reports 0 share — never a fake pass");
  ok(beat.progressiveStrokes > 0, `the handwriting beat drew ${beat.progressiveStrokes} strokes`);
  fs.rmSync(outDir, { recursive: true, force: true });
});

// ===========================================================================

async function main(): Promise<void> {
  console.log("WB-04a centerline handwriting battery — 44 pins");
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      console.log(`✓ ${t.name}`);
    } catch (e) {
      failed++;
      const msg = e instanceof Error ? e.message : String(e);
      console.log(`✗ ${t.name}: FAIL — ${msg}`);
    }
  }
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}
main();
