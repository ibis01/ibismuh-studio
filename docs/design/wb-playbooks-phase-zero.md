# WB-PLAYBOOKS PHASE ZERO — AUDIT AND DESIGN FREEZE

Status: COMPLETE (Phase Zero gate artifact)
Branch: `wb-playbooks-1` (cut from `main` @ `55ce6a0`)
Date: 2026-12-05
Directive: "Production Playbooks & Visual Directions" — initial target Whiteboard Animation.

---

## 1. Repository baseline

| Item | Value |
|---|---|
| Branch at survey time | `snvidia-2-provider-truth` @ `0e2e84a` (1 unmerged commit ahead of main; PRESERVED, untouched) |
| Base for this feature | `main` @ `55ce6a0` ("Merge PR #63: WB-P2 AFTER") |
| Working tree | clean (0 modified, 0 untracked) |
| Node | >=24 required (`engines`), v24.23.0 present |
| Stack | Next 16.4.6, React 19, Prisma 7.10.1, TypeScript 5.9.3 |
| Lockfile | `package-lock.json` (npm) |
| CI | `.github/workflows/ci.yml` + `nightly.yml` |
| Tests | ~60 npm test scripts; aggregate gate `npm run check`; Playwright `npm run test:e2e` |
| Stale-branch sweep | Remote has only `main` + `snvidia-2-provider-truth`. No stale branches to delete. `snvidia-2-provider-truth` holds unmerged provider work (9 files, +568/−91) and is NOT deleted. Local tag `rc-2026-12-01` points at a commit already contained in `main` (harmless marker, left in place). |

---

## 2. Existing architecture map (verified, read-only)

### 2.1 Source-of-truth matrix — whiteboard lane

| Capability | Authoritative module | Notes |
|---|---|---|
| Visual profiles | `src/lib/ibismuh/whiteboard/profiles.ts` (264 L) | 5 profiles: `classic-whiteboard`, `storytelling`, `mathematical-scientific`, `technical-engineering`, `modern-motion`. Type `WhiteboardProfileRecipe` carries the ONLY profile-owned settings: `hand{style,scale,side?}`, `sfxOn?`, `sceneBackground?` (`#ffffff`\|`#f8f5ee`), `board?{mode,exit?}`, `accent?` (ONE-accent law L4), `surface?` (paper register L8). `applyWhiteboardProject`-style API: `applyWhiteboardProfile(project, profileId)` is PURE, never overwrites authored choices, returns `WhiteboardProfileApplyReport` (ephemeral, not persisted). |
| Recipes | `src/lib/ibismuh/whiteboard/recipes.ts` (215 L) | 10 recipe IDs (semantic naming/classification only): `symbol-reveal`, `object-annotation`, `process-flow`, `growth-chart`, `person-prop`, `warning-alert`, `compare-states`, `compound-assembly`, `handwriting-title`, `board-conclusion`. Scheduling authority is `timing.ts scheduleScene` + `beat-plan.ts beatSceneEvents` — recipes do NOT schedule. Compound choreography presets: `choreography.ts` (9 presets). |
| Project schema + validator | `src/lib/ibismuh/whiteboard/storyboard.ts` (1098 L) | `WhiteboardProject` (L322): title,width,height,fps,hand,sfxOn?,`profile?:string`,scenes[]. `WhiteboardScene` (L162): narration, voFile?, durationMs?, background, accent?, surface?, placements, animations, camera, board?, choreography receipts. Budgets `WB_BUDGETS` (L373: 24 scenes/64 placements/256 animations/32 cam keys/120s scene/900s project). Fail-closed validator `validateWhiteboardProject` (L459). |
| Scaffolding | `whiteboard/whiteboard-planner.ts` (native, $0) + `whiteboard/llm-planner.ts` (AI) | `scaffoldWhiteboardProject(input)` applies `input.profileId ?? null`; no profile ⇒ classic house shape. |
| Engine | `whiteboard/render.ts` (S64 chromium+ffmpeg) + `whiteboard/timing.ts` (PURE frame plan) + `whiteboard/wb-page.ts` (composeScene/framePayload/APPLY_FRAME_FN) | ONE renderer. Editor preview (`wb-canvas.tsx`) consumes the SAME seams in a srcdoc iframe; `parity.ts` numerically pins preview≡final. `whiteboard/e2/*` is a frozen prototype imported by nothing in `src/`. |
| Assets | `whiteboard/assets.ts` + `library-pack{,2,3,4}.ts` + `compounds.ts`; uploads `asset-store.ts` (Prisma `WhiteboardAssetUpload`); validation `asset-validate.ts`; IR `drawable-ir.ts` | 129 built-ins incl. character kit (12) + room/diagram kit (12) + 5 compounds. Upload walls 48/video + 240/org. |
| Surface/accent | `wb-page.ts` (`WB_SURFACE_REGISTERS`, `remapAccent`) + `storyboard.ts` fields | Surface register WINS over `background` at compose. Accent remap collapses `WB_SECONDARY_COLORS` to ONE accent; ink stays ink. |
| Craft laws L1–L12 | `docs/design/wb-p2-competitive-standard.md` §2 (prose) + code invariants across the modules above | No central laws module exists. |

### 2.2 Persistence & revisions

- `Video.whiteboardProject` — JSON TEXT column (`prisma/schema.prisma` L427), wrapped as `WhiteboardDoc {rev, project}` (`whiteboard-planner.ts` L1158). LWW with **advisory rev**: PUT `whiteboard/route.ts` bumps `rev`, returns **409 + `{current:{rev,project}}`** on mismatch. No If-Match/ETag anywhere.
- Scene-level: append-only `SceneRevision` chain (`scene-revisions.ts`, 622 L) with `expectedVersion` optimistic gate + hard unique index; rollback = new revision.
- Working buffer: client-local `useState` in `whiteboard-studio.tsx` (`buffer`, `dirty`) — NOT a store; a failed/cancelled operation never touches the server doc.
- Save invalidates rendered artifacts (`invalidateRenderedArtifacts` + `hasVideo:false`) — render staleness is derived, never guessed.
- Tenant law: `requireUser` + `auth.enter()` (AsyncLocalStorage `TenantCtx`), org-scoped Prisma `$extends` (`tenant-db.ts`); pinned by `test:route-guards` / `test:tenant-isolation`.

### 2.3 Studio UI regions (mutation seam)

`whiteboard-studio.tsx` (1,947 L): scene tabs + Edit toggle; edit mode = canvas + right rail (`<aside aria-label="Board editor panels">`, 340px, nine stacked groups ①–⑨, NOT tabbed). Group ⑦ is the existing **Production profile** select (`WHITEBOARD_PROFILES` + `applyWhiteboardProfile`). Mutation seam: `mutateScene`/`mutateProject` (immutable + dirty flag). Host: `production-workspace.tsx` AREA_TABS (Director/Storyboard/Canvas/Timeline/Inspector). `/studio` planner surface (`InspectorRail` `<Section>` pattern) is the closest existing section primitive but is a SEPARATE lane pipeline (ADR-0001: separate ownership).

### 2.4 Render integration

- Queue: Prisma `Job` table, `queue.ts` lease/fencing (`claimJob`/`renewLease`/`reapExpiredLeases`/`writeOutcomeIfLeased`, `LeaseLostError`); permanent-failure dead-letter law; per-org heavy cap 2.
- Render manifest (S117): `RenderManifest` on `Video.renderManifest` (`render-assembly.ts` L101) — records scene revision set (`AssemblyEntry`), expectedCuts, narrationAlignment, captionWindows, blackWindows. **Does NOT yet capture playbook identity** — this is the additive hook for Phase Three.
- QC: `qc.ts` battery (pass/fail/**unmeasured** — no WARN status; warn-class = `severity:"report"` rows), `QC_ENFORCEMENT_MATRIX` (`qc-policy.ts`), QC-gate at render enqueue (`render-eligibility.ts evaluateQcGate`), manifest-replay law (designed blacks/cuts/alignment replayed at QC re-run).
- Provider capabilities (`providers/registry.ts`): `CapabilityId = chat|tts|asr|image|video`. Voice tiers (`voice-router.ts`); whiteboard lane capabilities (`lane-contracts.ts` L137): `voice-provider, measured-audio, word-anchors, chromium-engine, image-free-render`.

### 2.5 Existing profile inventory (exactly 5 — no others)

| Profile ID | hand | sfx | surface | board | accent |
|---|---|---|---|---|---|
| `classic-whiteboard` | marker ×1.0 | off | plain white | clean | house accent |
| `storytelling` | pencil ×1.05 | ON | cream + `surface:"cream"` | continuous, exit keep | warm accent |
| `mathematical-scientific` | marker ×1.1 | off | plain white | clean | — |
| `technical-engineering` | pencil ×1.15 | off | plain white | clean | — |
| `modern-motion` | marker ×1.2 | off | plain white | clean, exit pan-away | — |

**Directive-truth note:** "Editorial Sketch" and "Bold Social Motion" DO NOT EXIST in this codebase. Per directive §8.4 they must remain preview-only / excluded until real adapter support + output evidence exist. V1 catalogue will present them as UNSUPPORTED, never as selectable directions.

---

## 3. Data ownership map (playbook ≠ authority)

The playbook system is a DECLARATIVE ORCHESTRATION LAYER. It introduces NO new source of truth:

| Concept | Owner |
|---|---|
| Production playbook (versioned contract) | NEW `src/lib/ibismuh/playbooks/*` (registry + contract types) — versioned, immutable once published, frozen const records pinned by hash tests |
| Visual direction (creator-facing identity) | Playbook record fields (name/promise/audience/tokens/sample policy) |
| Lane adapter (playbook → lane settings) | NEW `src/lib/ibismuh/playbooks/adapter-whiteboard.ts` — maps playbook defaults onto EXISTING `WhiteboardProfileRecipe` fields; refuses unsupported fields |
| Scene recipes | UNCHANGED — `whiteboard/recipes.ts` remains the only recipe authority; playbooks may RECOMMEND a recipe id, never define one |
| Authored project | UNCHANGED — `Video.whiteboardProject` (`WhiteboardDoc`) stays the sole editable truth |
| Render receipt | UNCHANGED — `Video.renderManifest` + `Video.qcReport` extended additively (playbook block) in Phase Three |

## 4. Supported-field matrix (what the whiteboard adapter can TRUTHFULLY apply)

Every playbook setting below has: owner (existing schema field), consumer (compose/render path), validation rule (existing validator), test plan (Phase One tests).

| Playbook setting | Owner field | Consumer | Validation | Test plan |
|---|---|---|---|---|
| hand style/scale/side | `project.hand` | timing.ts pen laws, render | validator + HandStyle enum | contract: apply→resolver output; UI test |
| sfxOn | `project.sfxOn` | render.ts SFX layer | boolean | contract |
| surface register | `scene.surface` | wb-page WB_SURFACE_REGISTERS | enum plain\|cream\|grey-grain\|crumpled | contract + parity |
| background | `scene.background` | wb-page register fallback | `#ffffff`\|`#f8f5ee` | contract |
| ONE accent | `scene.accent` | wb-page remapAccent | 6-digit hex (validator L529) | contract |
| board mode/exit/transitionMs | `scene.board` | timing carried-ink/eraser | BoardPolicy validator | contract |
| profile reference | `project.profile` | validator admission (L1069) | must be one of the 5 frozen IDs | contract: unknown id fails safely |
| recipe recommendation | ADVISORY ONLY | UI hint; classifyWhiteboardRecipe untouched | recipe ID in the 10-ID vocab | contract: advisory never applied |

**Unsupported/uncertain (must be declared UNSUPPORTED in v1 playbooks):** typography choices (font families not schema-owned), per-scene camera direction (authored), placements/asset selection (authored), narration pacing (voice anchors measured), captions style (compositor lanes only), palette beyond ONE accent (L4 law), any 2D-graphics lane setting (future adapter, Phase Five).

## 5. Provenance strategy

Additive, field-level, persisted INSIDE the whiteboard doc envelope (no new DB column needed):

```ts
// WhiteboardDoc {rev, project, meta?}
interface WhiteboardDocMeta {
  playbook?: { id: string; version: string; appliedAt: string; resolutionHash: string;
               scope: "unmodified-only" | "selected-scenes" | "all-scenes";
               sceneIds?: string[] };
  provenance?: Record<string, ProvenanceOrigin>; // dotted paths e.g. "hand.style", "scenes.s3.surface"
}
type ProvenanceOrigin = "authored" | "playbook_default" | "system_default"
                       | "system_clamped" | "unknown_legacy";
```

- Legacy projects (no `meta`): every existing value is treated as `unknown_legacy` and PRESERVED (directive §5.2: never infer "unused default" from value equality).
- `applyWhiteboardProfile` already returns an apply report; the resolver EXTENDS this with per-field origins rather than replacing it (no duplicate authority).
- UI provenance badges (Phase Two) read `meta.provenance`; individual reset restores the playbook default and rewrites only that field's origin.

## 6. Resolution rules (precedence, pure + deterministic)

`resolvePlaybook({ project, playbookId, playbookVersion, lane, applyScope })` — PURE, no I/O, sha256 resolution hash over canonical JSON of (project-relevant slice + playbook id/version + adapter version + scope).

Precedence (directive §6): 1) engine safety invariants (`WB_BUDGETS`, validator fail-closed) → 2) creator-authored values (`provenance:"authored"` OR `unknown_legacy` in legacy projects) → 3) creator overrides of playbook fields → 4) playbook defaults → 5) lane defaults (profiles.ts house shape).

Policy classes: `invariant` (engine-enforced), `hard` (playbook constraint, enforced within declared scope, actionable conflict), `advisory` (recommendation only, never silently applied). Determinism law: same inputs ⇒ same output + same hash; applying twice changes nothing (idempotence test).

Safe default scope: **unmodified settings only**. Selected-scenes and all-scenes scopes require explicit UI confirmation; all-scenes restyle additionally requires the revision-bound confirm (§7).

## 7. Transaction design (revision-bound)

Review snapshot (returned with every diff): `{videoId, docRev, playbookId, playbookVersion, adapterVersion, applyScope, resolutionHash, proposed}`. Apply transaction:
1. Re-read server doc; if `rev !== docRev` → 409-style conflict, invalidate approval, recompute.
2. Verify playbook version + adapter version + hash match the reviewed resolution.
3. Apply via the EXISTING `PUT /api/videos/[id]/whiteboard` (rev bump, validator, 409-with-current) — no new write path.
4. Persist `meta.playbook` + `meta.provenance` in the same doc write (single atomic save).

Preview never mutates: catalogue/preview selection touches only component state; previews render from the proposed resolution in memory (same `composeScene` seam), cache keys include playbook id/version + adapter version + resolution hash + rev + aspect.

## 8. Versioning model

`PlaybookRecord { id, version, status: draft|validated|published|deprecated|retired, changelog, contract… }` — frozen const registry in-repo (no runtime mutation, no DB authority for v1). Published versions immutable (hash-pinned tests). Projects pin `meta.playbook.version`; newer versions never silently restyle (migration = explicit re-apply). Unknown/retired versions fail safely with actionable error (typed result, never silent fallback).

## 9. V1 playbooks (truth-mapped to existing profiles)

| Playbook | Maps to | Hard constraints (declared scope) | Advisory |
|---|---|---|---|
| **Classic Ink** (`classic-ink`) | `classic-whiteboard` | marker hand; plain surface; clean board | ONE restrained accent; spacious composition guidance |
| **Warm Storyboard** (`warm-storyboard`) | `storytelling` | pencil hand; cream surface; continuous board w/ keep exit; sfxOn | conversational pauses; illustration softness guidance |
| **Technical Clarity** (`technical-clarity`) | `technical-engineering` | pencil ×1.15; plain white; clean board; minimal accent | precise-labels / diagram-grammar guidance (L10) |
| Editorial Sketch / Bold Social Motion | NOT ADVERTISED as supported | — | shown as UNSUPPORTED/preview-only in catalogue |

## 10. UI flow (Phase Two, additive only)

- Create flow (`create-view.tsx`): optional "Choose a production direction" step AFTER lane pick; skip = current behavior verbatim (no playbook meta written).
- Direction catalogue: cards with promise/best-for/avoid-when/support status/lane/limitations; sample policy: `sample-unavailable` state until Phase Four canonical samples exist (honest labeling, no stock imagery).
- Apply-to-existing: field-level review modal with WILL CHANGE / PRESERVED / CONFLICTS / UNSUPPORTED / ADVISORY groups; scope selector (unmodified-only default); revision-bound confirm; conflict → recompute + re-approve.
- Editor integration: Direction control in the existing header actions row + a Direction section inside the EXISTING rail (no new column); provenance badges + per-setting reset; three disclosure levels (Direction / Fine-tune / Advanced=existing scene editor).
- Responsive: reuses existing `lg:` two-column collapse; mobile stacks rail below canvas (existing behavior); full keyboard support + reduced-motion respected.

## 11. Test plan (per phase)

- Phase One: contract tests as new `scripts/test-playbooks-*.mts` wired into `npm run check` + package.json — legacy-no-metadata invariance, every old profile ID, unknown playbook ID/version fail-safe, invalid settings, provenance, hard constraints vs advisory, determinism (same hash twice), idempotent double-apply, selected-scene scope, all-scene scope.
- Phase Two: UI tests via existing patterns (component-level script + Playwright spec): preview-does-not-mutate, cancel, overrides intact, broad-restyle confirmation, stale preview rejection, revision conflict re-approval, keyboard nav, responsive (3 viewports per existing e2e projects).
- Phase Three: receipt tests — manifest playbook block matches actual render inputs; stale-rev cannot be represented as current; aspect/fps/duration/frame-count truth; preview/export consistency via existing `parity.ts` budgets.
- Render evidence: use the existing chromium engine + `scripts/test-whiteboard-e2`-style sample render or queue drill; QC battery re-run law respected.

## 12. Security & tenancy

Playbook apply rides the EXISTING guarded routes (`requireUser` + `auth.enter()` + org-scoped db) — no new unauthenticated surface. Playbook data is code-const (no arbitrary code/URL/execution path); adapter validates IDs/versions/enums/ranges fail-closed. Secrets never enter playbook data. No destructive migrations: `meta` lives inside the existing JSON doc; rollback = revert commits + existing docs unchanged (docs without `meta` behave exactly as today).

## 13. Phase Zero gate decision

**PASS** — every proposed setting has an owner, consumer, validation rule and test plan (§4); no duplicated authority (§3); no unverified assumptions (all paths verified against branch `snvidia-2-provider-truth`/`main` by three independent read-only surveys; absence claims: no Editorial Sketch/Bold Social Motion profiles, no provenance tracking, no playbook system, no ETag). Implementation may proceed incrementally: Phase One contract/registry/adapter/resolver first, independently reviewable.

## 14. Known limitations (honest)

1. Canonical sample previews do not exist yet — catalogue will show explicit `sample-unavailable` until Phase Four.
2. NVIDIA hosted API has NO TTS capability (pinned absence in `test:nvidia` pin 1); voice work continues on existing TTS providers. NVIDIA ASR is text-only (no word timestamps) and degrades to the silence ladder — word-anchor parity for whiteboard remains on VoiceStudio/other ASR.
3. Human quality review (Phase Four, ≥5 reviewers) is out of scope for automated phases; results will be reported as NOT RUN until conducted.
4. `/studio` planner-pipeline surface is a separate lane pipeline (ADR-0001); v1 playbooks target the canonical `/` whiteboard surface only.
