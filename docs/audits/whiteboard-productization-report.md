# Whiteboard Productization — the milestone report (2026-12-07)

**Milestone:** turn the whiteboard composition primitives into a
user-reachable, visually verified product workflow. **Baseline:** `e9b7f47`
(Programme V). **Head at this report:** see `git log` — the workstream
commits A→H land in order, every one with the acceptance format in its
message.

---

## 1. What reached the product (the chain, per the plan's §1)

| Chain stage | Status | Evidence |
| --- | --- | --- |
| recipe choice in the Studio → apply | **DONE** | the Scene recipes panel (`scene-recipe-panel.tsx`); the apply transaction route (`scene-recipe/route.ts`); 36 route pins incl. tenant isolation + positive control (`npm run test:scene-recipe-route`) |
| persisted through revision/tenant/validation/invalidation | **DONE** | the route rides parse → validate → rev echo (409) → serialize → `invalidateRenderedArtifacts`; the battery pins rev bumps, meta preservation, artifact staling, no-partial-save refusals |
| inspect/edit groups, behaviours, timing, draw maps without JSON | **DONE** | the behaviour inspector (`behaviour-inspector.tsx`), the draw timeline's authored/derived editing + warnings, the draw-map editor (`draw-map-editor.tsx`), the group/compound rail (pre-existing) |
| a complex infographic from reusable assets + compounds | **DONE (engine + product path; the pixel benchmark at 16:9)** | S-PAK-5's 18 assets + `transport-infrastructure-system` + the `transport-board` recipe; P5 renders it (receipt below) |
| preview ≡ export identity | **DONE (structural, pinned)** | one applier pinned by anchors-parity + whiteboard-trace; the draw-map bytes proven identical over the wire; frame-level pixel receipts recorded as Workstream-G follow-up |
| benchmarks render at three aspects | **PARTIAL — honest** | the W1 harness: five fixed scenes × 16:9 / 9:16 / 1:1, 912/912 frames each, QC pass, GATE GREEN (2026-12-07). The five-PROJECT suite (WB-G) rendered 16:9 in-session; the full project×aspect matrix is one documented flag (`--aspects`) |
| benchmark suite with real frames + MP4s + QC + performance + rubric results | **DONE (16:9 receipts)** | `validation/wb-g/wb-g-receipt.json` + the W1 baseline JSON; the doc receipts in §3 |
| ≥3 blind human reviewers | **OPERATOR GATE — kit ready** | the codenamed kit + local-only key generated 2026-12-07 (`validation/w1/blind/`); the 12-dimension instrument appended to `docs/audits/w1-blind-rubric.md`; the scoring is the humans' lane, never claimed by a script |
| composite score ≥ 4/5 or documented follow-up | **HONEST — pending humans; measured defects documented** | §4 below |

## 2. Workstream receipts

- **A (baseline):** the missing-assets finding verified STALE at `e9b7f47`
  (both JPGs tracked; typecheck + lint green on the clean clone);
  `docs/audits/whiteboard-productization-baseline.md` + the runbook
  (`docs/runbooks/whiteboard-productization.md`).
- **B (recipes → product):** route + catalogue + picker + 36 pins
  (b01d54d); the typography-floor repair (94b1206) — the budget scanner
  caught the panel's sub-12px utilities, fixed the same day.
- **C (assets + compound + layout):** S-PAK-5 (18 assets, 0 validator
  findings), the reference compound, the transport-board recipe, the
  leaf-pure layout lens (audit + bounded repair), the label seat planner,
  the arrow router, 16 pins + THE C EXIT GATE (transport-board audits
  clean post-repair at all three aspects) (f657f4c).
- **D (Smart Draw editor):** the draw-map editor + 26 route pins over
  real handlers/storage — the derived preview proven byte-identical to
  the render's derivation over the wire; tenant isolation, cover-law
  refusals, corruption degradation, the source law, idempotent reset
  (b2e549f).
- **E (behaviours + timeline):** the behaviour inspector with the
  engine's honest vocabulary (unsupported stages labeled, compile report
  verbatim), the timeline warnings lens (sub-floor, one-hand-overlap,
  emphasis-ink, move-fight) with 7 pins (f281986).
- **F (Voice Director → whiteboard):** the integration fixture —
  Director plan → TTS (real seam; synthetic-slot fallback receipted) →
  anchor ladder → transport-board composition → the PRODUCTION render
  invocation → MEASURED alignment evidence. GATE GREEN with the honest
  documented finding (§4.1) (2763d50).
- **G (benchmarks):** the five-project suite from the REAL system —
  scaffold rule table (now with the transport vocabulary), recipes, the
  compound, the accent, the continuous carry — rendered at 16:9 with QC
  receipts, progressive-drawing shares, layout-lens warnings (this
  report's §3); the W1 harness stays the three-aspect proof of record.
- **H (blind review):** the kit generated; the instrument extended;
  the humans' gate honestly pending.

## 3. The measured artifacts (2026-12-07)

**W1 (three aspects, five fixed scene types):** 912/912 frames each,
QC pass ×3, GATE GREEN — receipt
`validation/w1/w1-whiteboard-baseline-2026-12-07.json` (gitignored per
the W convention; the committed frozen baselines stand).

**WB-G (five fixed projects, 16:9, production engine, synthetic VO
receipted):** per-project frames — p1 166, p2 391, p3 128, p4 628,
p5 683 — every container QC lens pass (aspect, fps, frames, black,
scene-cuts); progressive-drawing share 1.0 on every project (every
schedule event is genuine stroke work); layout warnings ride the
receipts (title-card band overflow recorded — §4.2). The audio lenses
(tail-fade / loudness-range) fail on the long-hold synthetic boards —
the DOCUMENTED synthetic-hold finding (§4.3); the real-voice run is the
operator's close-out.

**WB-F:** `validation/wb-f/final.mp4` + receipt — the full chain end to
end.

## 4. The measured defects (documented, with follow-ups — never hidden)

1. **Dense-board narration overrun (measured):** the transport-board's
   ink floor (27.9s of natural drawing) exceeds its 7.3s spoken beat; the
   clock carries the ink (the audio is never truncated), but the ink
   completes 18.8s after the words end. Remedies (named in the receipt):
   a longer beat for dense boards, a lighter recipe, or the engine's
   ink-compression follow-up. The draw timeline's ink-floor warning
   already surfaces this to the author.
2. **Title-card safe-band overflow (measured):** the scaffold's title
   card at scale 1.25 runs ~155 scene units past the strict 6% camera
   band — the lens works as designed; the follow-up is the scaffold's
   title sizing (or the band's calibration for full-width cards).
3. **Synthetic-hold audio lenses (measured):** tail-fade / loudness-range
   fail when the synthetic slot ends while dense ink keeps drawing — the
   mix tails through the ducked bed. The container lenses pass; the
   real-voice run is the close-out.
4. **Camera holds the active group:** the camera-director's
   groupsForBeat wiring remains the parity programme's declared
   follow-up — recorded in the WB-F receipt instead of claimed.

## 5. The release gate

The plan's gate is explicit: **every core dimension ≥ 4/5 by at least
three blind human reviewers, or an approved known limitation with a
follow-up.** The kit, the instrument and the receipts are ready; the
scores are the humans' to record. The four measured defects above are
the candidates for that record — each with its root cause and follow-up
already written.

## 6. The check chain

Every workstream battery is wired into `npm run check` and CI:
`test:scene-recipe-route` (36), `test:whiteboard-layout` (16),
`test:draw-map-route` (26), the E3 suite inside `test:draw-timeline`
(39), plus the pre-existing whiteboard wall. `wb:voice-whiteboard-proof`
and `wb:product-benchmark` are the measured-artifact scripts (minutes,
not milliseconds — deliberately outside the unit chain).
