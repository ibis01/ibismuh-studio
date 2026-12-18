# UX-02-FI-A-R2 — Canonical Project Identity Mapping

Audited defect: bare ids `p10`–`p14` existed in BOTH fixture families, and the resolver's shared-first lookup silently resolved the library family's records to the shared family's productions (e.g. clicking the library card "Introduction to Solar Energy" opened the shared "Spanish Subjunctive Mood" whiteboard project). This document is the published identity mapping; `validation/identity-proof.js` **executes** the resolver against every record and proves the invariants below (`validation/identity-mapping.json` is its machine-readable output).

## Scheme

Canonical id = `<family>:<family-local-id>` — globally unique across the workspace:

| Family | Namespace | Local ids | Source |
|---|---|---|---|
| Shared (dashboards, render jobs, notifications, usage) | `shared` | `p1`–`p14` | `UxState.PROJECTS` |
| Production library | `library` | `p01`–`p14` | `LIBRARY_PROJECT_IDENTITY` |
| Pending creation draft (dynamic, at most one) | `draft` | `p_<unique>` minted at creation | pending-draft slot |

## Resolution contract (`resolveProjectIdentity`)

1. **Canonical ids match exactly** against exactly one family — never stripped, never split.
2. **Legacy bare ids resolve only when unambiguous**: `p1`–`p9` → shared, `p01`–`p09` → library, `p_*` → pending draft. Leading zeroes are meaningful; families are never normalized (`shared:p01` and `library:p1` do not exist).
3. **Ambiguous legacy ids (`p10`–`p14`) resolve to an explicit ambiguous result** — `{ exists:false, ambiguous:true, candidates:[…] }` naming both canonical candidates. No lookup-precedence reversal, no first-match selection, no zero removal. Every consumer renders a safe state.
4. Anything else resolves to `{ exists:false }` — consumers render an explicit safe state and never fall back to the Whiteboard benchmark.

## Complete mapping (28 static records)

| Canonical id | Family | Legacy id | Lane | Title | Benchmark demo |
|---|---|---|---|---|---|
| `shared:p1` | shared | `p1` | whiteboard | Intro to Linear Algebra |  |
| `shared:p2` | shared | `p2` | whiteboard | Cellular Respiration — Pyruvate |  |
| `shared:p3` | shared | `p3` | story | Newton’s Third Law — Live Demo |  |
| `shared:p4` | shared | `p4` | story | The French Revolution (1789) |  |
| `shared:p5` | shared | `p5` | graphics2d | Quick Sort Visualized |  |
| `shared:p6` | shared | `p6` | graphics2d | Brand Motion Pack — Q4 |  |
| `shared:p7` | shared | `p7` | slides | Top 10 Quotes — Vertical Deck |  |
| `shared:p8` | shared | `p8` | whiteboard | Photosynthesis for Grade 9 |  |
| `shared:p9` | shared | `p9` | classic | How Compounding Works |  |
| `shared:p10` | shared | `p10` | whiteboard | Spanish Subjunctive Mood |  |
| `shared:p11` | shared | `p11` | whiteboard | Stoichiometry — Limiting Reactant |  |
| `shared:p12` | shared | `p12` | whiteboard | Onboarding — How to Sketch |  |
| `shared:p13` | shared | `p13` | podcast | The Build Podcast — Ep. 04 |  |
| `shared:p14` | shared | `p14` | advertisement | Spotlight — Aurora Launch Teaser |  |
| `library:p01` | library | `p01` | whiteboard | How a Solar Power System Works | yes |
| `library:p02` | library | `p02` | story | The Quiet Power of Compounding |  |
| `library:p03` | library | `p03` | classic | Photosynthesis — Step by Step |  |
| `library:p04` | library | `p04` | graphics2d | Q3 Growth Highlight Reel |  |
| `library:p05` | library | `p05` | character | Focus. Depth. Clarity. |  |
| `library:p06` | library | `p06` | slides | Setting Up Your First Studio |  |
| `library:p07` | library | `p07` | whiteboard | Water Cycle — Animated Whiteboard |  |
| `library:p08` | library | `p08` | story | The Science of Sleep |  |
| `library:p09` | library | `p09` | graphics2d | Compound Interest Visualized |  |
| `library:p10` | library | `p10` | classic | Introduction to Solar Energy |  |
| `library:p11` | library | `p11` | whiteboard | Cellular Respiration Deep Dive |  |
| `library:p12` | library | `p12` | story | Old Demo Reel — 2024 |  |
| `library:p13` | library | `p13` | podcast | The Build Podcast — Ep. 04 |  |
| `library:p14` | library | `p14` | advertisement | Spotlight — Aurora Launch Teaser |  |

Ambiguous legacy ids (explicit safe state, never auto-resolved): `p10`, `p11`, `p12`, `p13`, `p14`.

The solar benchmark fixture ("How a Solar Power System Works", the drawing-studio storyboard, the brief solar idea/attachments, the dashboard solar render items) belongs to exactly ONE canonical identity: `library:p01`. It renders as that project's own content only there; every other whiteboard project gets an honest deferred state (WP2), and every route in the prototype carries canonical ids (WP4).

## Executed proofs

| Proof | Invariant | Result |
|---|---|---|
| P1 | Every canonical id round-trips to its own record (28/28) | HOLDS |
| P2 | No two distinct records share a canonical id | HOLDS |
| P3 | p10–p14 bare ids produce explicit ambiguity with both candidates | HOLDS |
| P4 | Unambiguous legacy links keep working; no zero stripping | HOLDS |
| P5 | Every render job, notification and usage event carries a resolvable canonical id | HOLDS |
| P6 | Solar benchmark content is bound to exactly `library:p01` | HOLDS |

Reproduce: `node validation/identity-proof.js --write` (exit 0 = all proofs hold).

## Internal reference migration (R2)

Render jobs `r1`–`r12`, notifications `n1`–`n12` and usage events now carry `shared:pN` ids (previously bare `pN`; the ambiguous ones — `r7`/`p11`, `r11`/`p13`, `r12`/`p14`, `n11`/`p10` — previously resolved by lookup precedence, not by identity). Dashboard, library, overview and lane-overview routes carry `library:pNN` / `shared:pN` / `draft:p_*` ids. Unambiguous legacy links (`p1`–`p9`, `p01`–`p09`) keep working for backward compatibility.
