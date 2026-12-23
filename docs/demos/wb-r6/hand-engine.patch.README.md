# WB-SPRINT-01B-R6 — the hand-engine patch (compressed transport).
#
# The complete diffs of the R6 hand system + composition wiring + the
# authored-ext × ÷ ± ° Hershey glyphs + the battery/registration updates,
# against R5 HEAD 4ae792b9b1b931de23d37640c6ff742bee9a957c:
#
#   src/lib/ibismuh/whiteboard/assets.ts        the v2 hand family (the bent-taper sleeve,
#   │                                            the scaled grip, the pen/pen-only/none styles,
#   │                                            the pose assets, HAND_TIPS, style maps) + the
#   │                                            wb6 pack registration + V2_ARM_ART exported
#   src/lib/ibismuh/whiteboard/render.ts        the no-hand presentation seam (handNone stamp)
#   src/lib/ibismuh/whiteboard/wb-page.ts       the applier's data-hand="none" total-hide branch
#   src/lib/ibismuh/whiteboard/storyboard.ts    the "pen" | "pen-only" | "none" parse law
#   src/lib/ibismuh/whiteboard/text-draw.ts     wordSpacing (opt-in) + the measureHandWidth metric
#   src/lib/ibismuh/whiteboard/glyphs-hershey.ts the regenerated table (99 glyphs, content sha
#   │                                            3230a772d8ce8200ff5913c7bdea6a7eb7e057279c30f61b5cdf37a86da42d0c)
#   scripts/w4-generate-hershey-table.py        the AUTHORED_EXT_GLYPHS set (× ÷ ± °)
#   scripts/test-whiteboard-wb04a-...mts        A3 (99 glyphs) + A5 (the new hash, ensure_ascii law)
#   package.json                                the test:whiteboard-r6-visual-quality script + chain
#   scripts/check-ci-registration.mts           the R6 battery's chain-local row (the drift law)
#
# Decode + apply (verified: `git apply --check` clean at 4ae792b):
#
#   base64 -d hand-engine.patch.gz.b64 | gunzip > hand-engine.patch
#   git apply hand-engine.patch
#
# NOTE: run scripts/wb-r6-hand-sleeve-surgery.py + the module regenerator
# BEFORE this patch's photo-hand-raster.ts hunks land — the surgery reads
# the R5 module state (see reproduction.md). The patch itself does not
# touch the raster base64; on a patched tree the raster regeneration
# instead rides the same three scripts it ships with.
#
# The b64 payload below is gzip -9 of the git diff; sha256 of the decoded
# patch is pinned in docs/demos/wb-r6/SHA256SUMS.txt (delivery channel).
