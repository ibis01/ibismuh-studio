#!/usr/bin/env python3
"""WB-04a — the deterministic Hershey Roman Simplex centerline-table generator.

Reads the COMMITTED raw sources (registry-before-merge provenance, M0 rule 6):

  public/fonts/hershey/hershey-corpus.part1.txt … part4.txt
      — the classic Hershey 1975 corpus (D. A. Hershey, US National Bureau
      of Standards, public domain), fetched from
      https://paulbourke.net/dataformats/hershey/hershey.zip and committed
      as BYTE-EXACT lexical-order chunks: the concatenation (part1 + part2 +
      part3 + part4, byte stream) hashes to the registered corpus SHA-256.
  public/fonts/hershey/romans.hmp — the Roman Simplex charmap
      (ASCII 32.. → glyph numbers), same registered source

and emits src/lib/ibismuh/whiteboard/glyphs-hershey.ts — the committed,
generated runtime table (the generator is the ONLY writer; the runtime never
parses the corpus format itself).

Corpus record format (per the registered source's own description): each
glyph record is a 5-character right-aligned glyph number, a 2-character
vertex count (which INCLUDES the left/right extent pair), two extent
characters, then (count − 1) two-character coordinate pairs relative to
ASCII 'R'. Long records wrap across lines until the pair count is
satisfied. A pair whose first character is a space (" R") is a pen-up
marker. All coordinates are ABSOLUTE in the glyph cell (y grows DOWNWARD
in the corpus encoding; the measured baseline sits at +9 — the generator
records it, the runtime subtracts it).

Emission format: OBJECT-LITERAL TypeScript rows (not embedded-JSON string
chunks). The WB-SPRINT-01B-R4 session recorded that the string-chunk form
repeatedly suffered transcription damage riding the contents API (the
escape-inside-string-inside-JSON soup); the object-literal form carries the
SAME rows with the SAME canonical content hash while being robust to the
delivery channel. The data hash is invariant: it hashes the canonical JSON
of the rows (sort_keys, compact) — battery-pinned — never the source text.

Usage: python3 scripts/w4-generate-hershey-table.py
"""
import glob
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CORPUS_PARTS_GLOB = "public/fonts/hershey/hershey-corpus.part*.txt"
CHARMAP = ROOT / "public/fonts/hershey/romans.hmp"
OUT = ROOT / "src/lib/ibismuh/whiteboard/glyphs-hershey.ts"

REGISTERED_CORPUS_SHA256 = "f64628825b4bc40461cc8c7cd3868b9a765969c738fea7a541ccc17fb7f77ef9"
REGISTERED_MAP_SHA256 = "3f0be16ce53aa073e51933dae0b6338336103457b308fbb5f1ee5297c8c87c79"

R = ord("R")
CHARSET_FIRST = 32   # space
CHARSET_LAST = 126   # tilde — the map's 96th slot (ASCII 127, DEL) is excluded
CAP_FLAT_BOTTOM = set("EFHIMNTUVWXYZ")  # flat-bottom caps — the baseline law
UPEM_CAP_RATIO = 0.70                    # the recorded cap-height/em normalization

# WB-SPRINT-01B-R6 WP-G — the AUTHORED-EXT glyph set: the educational
# symbols the centerline mode refused (GLYPH_MISSING) and the mission
# demands ("Implement proper support for the missing multiplication symbol
# × and verify other required educational symbols"). The corpus's own
# charmap stops at ASCII 126; these four are AUTHORED in the corpus's own
# coordinate conventions (y-down, cell-centered, measured baseline at +9,
# cap height 21, coordinates −16..16) — they are NOT corpus glyphs and are
# recorded as authored-ext in the emitted table's header. No silent
# substitution: the characters are the exact codepoints, looked up exactly.
AUTHORED_EXT_GLYPHS = {
    # × U+00D7 — the multiplication sign: two crossing strokes spanning the
    # cap band, slightly wider than the letter x (its ASCII cousin).
    "\u00d7": {
        "strokes": [[[-6, -7], [6, 5]], [[-6, 5], [6, -7]]],
        "advance": 14,
    },
    # ÷ U+00F7 — the division sign: a bar on the math axis, two dots above
    # and below (dots are short strokes with >= 2 points, round-capped).
    "\u00f7": {
        "strokes": [[[-7, -1], [7, -1]], [[-4, -8], [-3, -8]], [[-4, 6], [-3, 6]]],
        "advance": 16,
    },
    # ± U+00B1 — plus-minus: vertical, cross bar, underline.
    "\u00b1": {
        "strokes": [[[0, -8], [0, 2]], [[-6, -3], [6, -3]], [[-6, 6], [6, 6]]],
        "advance": 16,
    },
    # ° U+00B0 — the degree sign: a small closed ring at the cap top.
    "\u00b0": {
        "strokes": [[[-1, -12], [2, -9], [1, -6], [-2, -7], [-1, -12]]],
        "advance": 9,
    },
}


def sha256_file(p: pathlib.Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def corpus_bytes() -> bytes:
    """The registered corpus = the lexical-order concatenation of the
    committed byte-exact chunks. The concatenation MUST hash to the
    registered corpus SHA-256 (verified here, fail loudly on drift)."""
    parts = sorted(glob.glob(str(ROOT / CORPUS_PARTS_GLOB)))
    if not parts:
        sys.exit(f"no corpus chunks found under {CORPUS_PARTS_GLOB}")
    buf = b"".join(pathlib.Path(p).read_bytes() for p in parts)
    got = hashlib.sha256(buf).hexdigest()
    if got != REGISTERED_CORPUS_SHA256:
        sys.exit(
            f"corpus SHA-256 drift: the {len(parts)} chunks concatenate to {got}, "
            f"registered {REGISTERED_CORPUS_SHA256}"
        )
    return buf


def parse_charmap() -> dict[int, int]:
    """ASCII code point → corpus glyph number (32..126)."""
    pos = CHARSET_FIRST
    mapped: dict[int, int] = {}
    for tok in CHARMAP.read_text(encoding="ascii").split():
        m = re.fullmatch(r"(\d+)-(\d+)", tok)
        if m:
            for g in range(int(m.group(1)), int(m.group(2)) + 1):
                mapped[pos] = g
                pos += 1
        else:
            mapped[pos] = int(tok)
            pos += 1
    # The map's trailing slot(s) beyond the printable charset are excluded.
    return {c: g for c, g in mapped.items() if c <= CHARSET_LAST}


def parse_corpus(text: str) -> dict[int, dict]:
    """Stream-parse the corpus (records wrap across lines until
    count − 1 coordinate pairs are consumed)."""
    glyphs: dict[int, dict] = {}
    open_record = None
    for raw in text.splitlines():
        line = raw.rstrip("\r\n")
        if open_record is not None:
            num, count, left, right, buf = open_record
            buf += line
            if len(buf) // 2 >= count - 1:
                open_record = None
                close_glyph(glyphs, num, count, left, right, buf)
            else:
                open_record = (num, count, left, right, buf)
            continue
        m = re.match(r"^\s*(\d+)\s+(\d{1,2})(.)(.)", line)
        if not m:
            continue
        num, count = int(m.group(1)), int(m.group(2))
        left, right = ord(m.group(3)) - R, ord(m.group(4)) - R
        buf = line[m.end():]
        if len(buf) // 2 >= count - 1:
            close_glyph(glyphs, num, count, left, right, buf)
        else:
            open_record = (num, count, left, right, buf)
    if open_record is not None:
        num, count, left, right, buf = open_record
        close_glyph(glyphs, num, count, left, right, buf)
    return glyphs


def close_glyph(glyphs: dict[int, dict], num: int, count: int, left: int, right: int, buf: str) -> None:
    pairs = [buf[i:i + 2] for i in range(0, len(buf) - 1, 2)]
    if len(pairs) != count - 1:
        sys.exit(f"corpus record {num}: declared {count - 1} pairs, found {len(pairs)}")
    strokes: list[list[tuple[int, int]]] = []
    cur: list[tuple[int, int]] = []
    for p in pairs:
        if p[0] == " ":
            if cur:
                strokes.append(cur)
                cur = []
        else:
            cur.append((ord(p[0]) - R, ord(p[1]) - R))
    if cur:
        strokes.append(cur)
    glyphs[num] = {"left": left, "right": right, "strokes": strokes}


def ts_string(s: str) -> str:
    """A TypeScript string literal for one character (the only characters
    that ever need escaping are the double quote and the backslash)."""
    if s == '"':
        return '"\\""'
    if s == "\\":
        return '"\\\\"'
    return f'"{s}"'


def main() -> None:
    raw = corpus_bytes()
    map_sha = sha256_file(CHARMAP)
    if map_sha != REGISTERED_MAP_SHA256:
        sys.exit(f"charmap SHA-256 drift: got {map_sha}, registered {REGISTERED_MAP_SHA256}")

    mapped = parse_charmap()
    glyphs = parse_corpus(raw.decode("latin-1"))
    unresolved = [c for c, g in mapped.items() if g not in glyphs]
    if unresolved:
        sys.exit(f"charmap targets unresolved in corpus: {unresolved}")

    rows = []
    for code in range(CHARSET_FIRST, CHARSET_LAST + 1):
        ch = chr(code)
        g = glyphs[mapped[code]]
        # y is stored corpus-faithful (y-down, cell-centered); the runtime
        # subtracts the measured baseline at layout time.
        strokes = [[list(pt) for pt in s] for s in g["strokes"]]
        rows.append({"char": ch, "strokes": strokes, "advance": g["right"] - g["left"]})

    # WB-SPRINT-01B-R6 — append the authored-ext educational symbols after
    # the ASCII block (the A3 charset law pins the ASCII block sequential;
    # the ext rows trail it in registered order).
    for ch, g in AUTHORED_EXT_GLYPHS.items():
        rows.append({
            "char": ch,
            "strokes": [[list(pt) for pt in s] for s in g["strokes"]],
            "advance": g["advance"],
        })

    # The measured metrics: baseline = the flat-bottom caps' maximum y
    # (corpus y-down), capHeight = baseline − the same set's minimum y.
    flat_rows = [r for r in rows if r["char"] in CAP_FLAT_BOTTOM]
    ys = [pt[1] for r in flat_rows for s in r["strokes"] for pt in s]
    baseline_y = max(ys)
    cap_height = baseline_y - min(ys)
    upem = round(cap_height / UPEM_CAP_RATIO)

    # Every non-space glyph carries at least one stroke with >= 2 points;
    # the space is legitimately blank with a positive advance.
    space = next(r for r in rows if r["char"] == " ")
    if space["strokes"]:
        sys.exit("the space glyph unexpectedly carries strokes")
    if space["advance"] <= 0:
        sys.exit("the space glyph advance must be positive")
    for r in rows:
        if r["char"] == " ":
            continue
        if not r["strokes"]:
            sys.exit(f"glyph {r['char']!r} has no strokes")
        for s in r["strokes"]:
            if len(s) < 2:
                sys.exit(f"glyph {r['char']!r} carries a degenerate stroke")
            for x, y in s:
                if not (-16 <= x <= 16 and -16 <= y <= 16):
                    sys.exit(f"glyph {r['char']!r} coordinate outside the Hershey cell: {x},{y}")

    # The content hash: canonical compact JSON of the glyph rows + metrics
    # (sort_keys, compact separators) — the DATA hash, invariant to the
    # emitted source format, battery-pinned.
    canonical = json.dumps(
        {"baselineY": baseline_y, "capHeight": cap_height, "glyphs": rows, "upem": upem},
        separators=(",", ":"), sort_keys=True,
    )
    content_sha = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    # Object-literal emission: one source line per glyph, authored order.
    lines = []
    for r in rows:
        pts = json.dumps(r["strokes"], separators=(",", ":"))
        lines.append(f"  {{ char: {ts_string(r['char'])}, strokes: {pts}, advance: {r['advance']} }},")
    rows_block = "\n".join(lines)

    header = f'''// WB-04a — the committed Hershey Roman Simplex CENTERLINE table (GENERATED FILE).
// Corpus: public/fonts/hershey/hershey-corpus.part1.txt … part4.txt (the
//   lexical-order concatenation hashes to {REGISTERED_CORPUS_SHA256})
// Charmap: public/fonts/hershey/romans.hmp (sha256 {REGISTERED_MAP_SHA256})
// Generator: scripts/w4-generate-hershey-table.py — DO NOT EDIT BY HAND.
// Content hash (canonical JSON of the rows, battery-pinned): {content_sha}
// License: public domain (Dr. A. V. Hershey, US NBS, 1967; the registered
// source is paulbourke.net/dataformats/hershey — provenance and licensing
// records in docs/wb-sprint-01b/WB-04A-HERSHEY-PROVENANCE.md).
// Glyph units: y grows DOWNWARD, cell-centered; the measured baseline sits
// at y = {baseline_y} and the flat-bottom cap height is {cap_height} units,
// normalized to an em of {upem} units (cap/{UPEM_CAP_RATIO}). Each glyph's
// polylines are the AUTHOR pen-stroke order — the runtime must emit them in
// table order, never re-sorted. The runtime reads THIS table (no corpus
// parsing anywhere) — same commit, same glyphs, every machine.
//
// Source format note (WB-SPRINT-01B-R4): the rows are emitted as
// OBJECT-LITERAL TypeScript — the earlier embedded-JSON string-chunk form
// suffered repeated transcription damage riding the contents API. The DATA
// (and its canonical content hash) is unchanged; only the representation
// is transcription-robust.

export interface HersheyGlyphRow {{ char: string; strokes: number[][][]; advance: number }}

export const HERSHEY_ROWS: readonly HersheyGlyphRow[] = [
{rows_block}
];

export const HERSHEY_TABLE: {{
  fontId: string;
  corpusSha256: string;
  mapSha256: string;
  baselineY: number;
  capHeight: number;
  upem: number;
  glyphs: Map<string, HersheyGlyphRow>;
}} = (() => {{
  return {{
    fontId: "hershey-roman-simplex",
    corpusSha256: "{REGISTERED_CORPUS_SHA256}",
    mapSha256: "{REGISTERED_MAP_SHA256}",
    baselineY: {baseline_y},
    capHeight: {cap_height},
    upem: {upem},
    glyphs: new Map(HERSHEY_ROWS.map((g) => [g.char, g])),
  }};
}})();

/** The table's own content hash — the battery pins it so an accidental
 *  regeneration cannot land silently. Regenerate deliberately, update the
 *  pin, review the diff (the glyphs.ts law). */
export const HERSHEY_TABLE_SHA256 = "{content_sha}";
'''
    OUT.write_text(header, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")
    print(f"glyphs: {len(rows)}  baselineY: {baseline_y}  capHeight: {cap_height}  upem: {upem}")
    print(f"content sha256: {content_sha}")


if __name__ == "__main__":
    main()
