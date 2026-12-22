# GFX-05B — DELIVERY: applying the verified engine patch

The GFX-05B illustration/typography/QA upgrade rides TWO transports on this
branch:

1. **Directly pushed commits** — the asset families, the eight-shot flagship
   plan, the generalization fixtures and the negative-control battery
   (`d4c15f28`…`cdad24eb`).
2. **The checksummed fragments patch** — the fourteen surgical engine seams
   whose base files exceed the API transport's per-request budget
   (`.github/patches/gfx05b-fragments.part1` + `.part2`, this directory).
   The workflow-scope limitation on this App installation blocks writing
   `.github/workflows/*` (the PR #92 receipt), so the patch is applied with
   three commands instead of a workflow:

```bash
curl -sO https://raw.githubusercontent.com/ibis01/ibismuh-studio/a7a012200df745aaa0d0f746443c6cd89916b58e/.github/patches/gfx05b-fragments.part1
curl -sO https://raw.githubusercontent.com/ibis01/ibismuh-studio/a7a012200df745aaa0d0f746443c6cd89916b58e/.github/patches/gfx05b-fragments.part2
python3 -c "import hashlib,sys; p1=open('gfx05b-fragments.part1','rb').read().rstrip(b'\n'); p2=open('gfx05b-fragments.part2','rb').read().rstrip(b'\n'); canon=p1+b'\n'+p2+b'\n'; assert hashlib.sha256(canon).hexdigest()=='49cfeacec10716cae7b2ff028bfe7c380d06841f24380c01e207ae1f790e0f0b', 'checksum mismatch'; open('combined.patch','wb').write(canon); print('verified 49cfeace')"
git apply combined.patch && git add -A && git commit -m "feat(gfx): GFX-05B M3+M6 — typography bands, screen-space shapes, the QA laws, the engine seams and the 12px floor repair (patch 49cfeace)"
```

**Important:** each part must be rstripped of trailing newlines and joined
with exactly one newline (the `python3` line above does exactly that) — the
API transport that stored the parts stripped their trailing newlines, and a
naive `cat part1 part2` would corrupt the junction.

## What the patch carries (14 files)

| File | The GFX-05B law it lands |
| --- | --- |
| `src/components/ibismuh/whiteboard/whiteboard-studio.tsx` | **The 12px floor repair** — the production-config chip's `text-[11px]` pinned to `text-xs` (the baseline's failing `test:typography-scale` check) |
| `src/lib/ibismuh/graphics/authoring/typography.ts` | The five design bands (hero 64–88 · section 48–64 · explanation 36–48 · diagram 30–38 · annotation 26–32, ±2px) + `TYPO-030` + the **5% title-safe gate** |
| `src/lib/ibismuh/graphics/authoring/document-compiler.ts` | Band validation, progressive-disclosure label timing, **screen-space leader lines** |
| `src/lib/ibismuh/graphics/authoring/contracts.ts` | `LabelSpec.sizePx` |
| `src/lib/ibismuh/graphics/authoring/validation.ts` | `AUTH-106` size sanity + `LABEL_KEYS.sizePx` |
| `src/lib/ibismuh/graphics/authoring/repair.ts` | The deterministic **text-collision repair ladder** (reposition → re-anchor → stagger; never shrinks text) |
| `src/lib/ibismuh/graphics/visual-qa.ts` | **Same-instance law**, **leader-crossing law**, **text-contrast law**, leader-own-label exemptions |
| `src/lib/ibismuh/graphics/compose.ts` | The **fill-only law** (unauthored strokes render as no stroke) + screen-space shapes |
| `src/lib/ibismuh/graphics/types.ts` | `ShapePayload.space` (parse + strict write + serializer) |
| `src/lib/ibismuh/graphics/authoring/assets/energy/electrical.ts` | The inverter redesign (heat-sink fins, indicator window, screws, status glow), the conversion-wave demo board, panel toggles, lamp canopy |
| `src/lib/ibismuh/graphics/authoring/assets/index.ts` | Registry: electron/hole glyphs, current markers, generation burst, window glow, wave board, extra vegetation/clouds |
| `src/lib/ibismuh/graphics/authoring/fixtures/water-cycle.ts` | The cloud cleared of the title band (the GFX-05 defect) + droplet re-anchoring |
| `package.json` | `test:gfx05-negative-controls` registration (check chain + scripts) |
| `.github/workflows/ci.yml` | The negative-control step in the check job |

## Verification matrix (executed on the patched tree)

| Check | Result |
| --- | --- |
| `git apply --check` (canonical bytes) | clean on `a7a01220` |
| `npx tsc --noEmit` | 0 errors |
| `npm run test:typography-scale` | PASS — 0 sub-12px utilities across 745 scanned files (12px floor holds) |
| `npm run test:gfx05-planning` | 29/29 |
| `npm run test:gfx05-water-cycle` | 10/10 |
| `npm run test:gfx05-negative-controls` | 8/8 |
| `npm run test:gfx05-authoring` | 38/38 |
| `npm run test:gfx05-assets` | 15/15 |
| `npm run test:ci-registration` | PASSED — no drift |
| flagship compile + QA sweep | 8 scenes / 672 frames, **0 findings** |
| flagship determinism | double render identical: `dc4d63dda2216077` |

Patch canonical sha256: `49cfeacec10716cae7b2ff028bfe7c380d06841f24380c01e207ae1f790e0f0b`
