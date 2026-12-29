# SL03B — draft sequence and timing control
Stacked on exact reviewed SL03A 00471cb43d04fb7bfe114be081d065d0121b840d.
Existing editor already has duration selectors, add/remove/reorder and
immutable save/revision. This adds a compact derived sequence, exact
start/end and remaining duration, keyboard jump to the actual headline,
copy-after-original with fresh local key, focus and explicit budget refusal.
Copy is deliberately a draft-field allowlist: no generated audio, mix,
preview, render artifacts or rights approvals are copied; the existing
same-tenant approved image reference is revalidated by the authoritative
server on save. No external generation or render is started. Existing
scene minimums, opener rule, renderer, server validation, Director and
provider behavior remain unchanged. Ordinary edits clear action notice;
removal/reordering describe the actual current operation and removal
returns focus to another row.

Evidence: six pure tests exercise time, clone identity/independence, exact
silent/narrated bounds, unexpected artifact/approval stripping and
stale/busy/invalid refusal. The original implementation passed a real
local Chromium journey (one fictional local image, actual create, copy,
keyboard focus, reversal, reorder, cap, all four widths and real saved
revision with immutable earlier fingerprint). After that pass a narrow
status/focus refinement was developed; the cloud reset during its second
native run and destroyed temporary source and all screenshots. Source and
regressions were reconstructed from the retained reviewed edits; the
original historical browser pass is not an exact-final-head pass. Final
native status-refinement proof and full hosted CI remain required after
SL03A merge/integration. No redundant hosted PR run, paid calls,
model inference, published media or merge.
