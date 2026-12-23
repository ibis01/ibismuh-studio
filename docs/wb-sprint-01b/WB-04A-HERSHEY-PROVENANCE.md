# WB-04a — the Hershey Roman Simplex dataset: provenance and licensing

- **Date:** 2026-12-18 · **Milestone:** WB-04a (genuine centerline handwriting)
- **Status:** DELIVERED — registry-before-merge provenance (M0 rule 6), battery-pinned.
- **Supersedes:** the lost local builds of the recycled WB-SPRINT-01B-R2/R4 sessions (their
  bundles and local commits died with the sandboxes). This delivery re-fetched the registered
  sources and the provenance reproduced byte-exact — see §3.

## 1. What rides the repository

| File | Role | SHA-256 |
|---|---|---|
| `public/fonts/hershey/hershey-corpus.part1.txt … part4.txt` | the raw glyph corpus as BYTE-EXACT lexical-order chunks — the concatenation hashes to the registered corpus SHA | `f64628825b4bc40461cc8c7cd3868b9a765969c738fea7a541ccc17fb7f77ef9` (the CONCATENATION) |
| `public/fonts/hershey/romans.hmp` | the Roman Simplex charmap (ASCII → glyph number) | `3f0be16ce53aa073e51933dae0b6338336103457b308fbb5f1ee5297c8c87c79` |
| `src/lib/ibismuh/whiteboard/glyphs-hershey.ts` | the GENERATED runtime table (do not edit by hand) | content hash `5235ddfbd94910d03e7510dddc0bada1949d1c1a4fa63d91111d8008544b28e9` |
| `scripts/w4-generate-hershey-table.py` | the generator (the only corpus reader) | — |
| `src/lib/ibismuh/whiteboard/hershey.ts` | the typed runtime surface (lookup + refusals) | — |

**The chunk law:** the corpus is larger than one contents-API delivery carried safely
(WB-SPRINT-01B-R4 recorded repeated transcription damage on the 110 KB single file), so it
rides as four byte-exact chunks; the GENERATOR and the BATTERY both read the lexical-order
concatenation and verify it against the registered SHA-256 before any parse. There is no
single-file copy in the tree — no partial-corpus drift is possible. (WB-SPRINT-01B-R4 also
changed the GENERATED table's source form from embedded-JSON string chunks to OBJECT-LITERAL
TypeScript rows for the same transport reason: the DATA hash `5235ddfb…` is invariant and
battery-pinned — only the representation changed.)

## 2. Registered source and license

- **Source:** Paul Bourke's registered Hershey snapshot — `https://paulbourke.net/dataformats/hershey/`
  - corpus: `https://paulbourke.net/dataformats/hershey/hershey.zip` (the archive's `hershey` file, committed byte-exact as the four chunks)
  - charmap: `https://paulbourke.net/dataformats/hershey/romans.hmp` ("Roman Simplex", committed byte-exact)
- **Origin and license:** the Hershey vector fonts were created by **Dr. A. V. Hershey** at the
  **US National Bureau of Standards** (ca. 1967) and are in the **public domain**. Paul Bourke's
  page itself introduces the set as "one of the standard descriptions in the public domain".
  No license file is required for public-domain material; this document IS the license record,
  per the repo's registry-before-merge law. The implementation is an independent parser and
  generator (concepts only, per the license matrix's independent-implementation law) — no
  third-party code was copied.
- **Subset used:** Roman Simplex only — the 95 printable ASCII characters (32 space … 126
  tilde) via `romans.hmp`. The charmap's 96th slot (ASCII 127, DEL) is excluded by the
  documented charset law. Every ASCII character 32–126 resolves; Latin-1 supplement letters
  (é, µ, §, …) are intentionally NOT covered — they refuse with the typed `GLYPH_MISSING`
  (never a substitute glyph, never a wipe).

## 3. Reproducibility receipt (FIVE independent reproductions)

The dataset was fetched and verified across FIVE sandbox sessions (four of which were
recycled before or during delivery), and the registered provenance reproduced **byte-exact
every time**:

1. the original build session;
2. the WB-SPRINT-01B-R4 rebuild (2026-12-18): corpus `f6462882…`, charmap `3f0be16c…`;
3. the WB-SPRINT-01B-R4 post-recycle recovery #1 (2026-12-18): re-fetch byte-exact AGAIN,
   generator re-derived the table with the identical content hash `5235ddfb…`;
4. the WB-SPRINT-01B-R4 post-recycle recovery #2 (2026-12-18): re-fetch byte-exact AGAIN,
   generator re-derived the table byte-identical to the pushed remote HEAD (`8fbfa5b7…`);
5. the WB-SPRINT-01B-R4 post-recycle recovery #3 (2026-12-18): re-fetch byte-exact AGAIN,
   and the four pushed remote chunks verified chunk-by-chunk against the canonical split
   (part1 `ba85e0bc…`, part2 `d0cf35e9…`, part3 `7d7c19df…`, part4 `aced23f4…`).

## 4. Corpus format (as parsed, per the registered source's own description)

Each glyph record: a 5-character right-aligned glyph number, a 2-character vertex count
(which INCLUDES the left/right extent pair), two extent characters, then (count − 1)
two-character coordinate pairs relative to ASCII `R`. Long records wrap across lines until
the pair count is satisfied. A pair whose first character is a space (`" R"`) is a pen-up
marker. All coordinates are absolute in the glyph cell; the corpus's y axis grows downward
with the measured baseline at **y = 9** and the flat-bottom cap height at **21 units**;
the generator records `baselineY=9`, `capHeight=21`, and normalizes the em to
**30 units** (cap / 0.70, the standard cap-height/em ratio). Each glyph's polylines are
stored in the corpus's **authored pen-stroke order** — the runtime emits them in table
order, never re-sorted.

## 5. Generation (reproducible offline)

```bash
python3 scripts/w4-generate-hershey-table.py
# → re-verifies the chunk-concatenation SHA-256 and the charmap SHA-256
#   against the registered values, re-parses the corpus + charmap,
#   re-measures the metrics, re-emits glyphs-hershey.ts byte-identically,
#   prints the content hash.
```

The battery (`scripts/test-whiteboard-wb04a-centerline-handwriting.mts`) pins: the chunk
concatenation + charmap SHAs (A1/A2), the 95-glyph sequential charset (A3), per-glyph
structural sanity (A4), the content-hash re-hash (A5), an independent corpus re-parse
cross-checking authored stroke order (A6), and the measured metrics (A7).
