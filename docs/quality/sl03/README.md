# SL03A — independent creator photo inspector

Base: accepted main b8a7cb11b04267f82b0ec0569ef7663d0f5289f7.
The V6 creator already edits titles, narration, four authored layouts,
duration/order, assets and fit, captions, voice and soundtrack controls.
Preview/render remain explicit and version-bound; saving makes an immutable
revision, not a new rendering job. The bigger workspace timeline and live
design interactions must follow separately from the active Director branch.

This isolated first slice improves the existing photo picker: filters search
creator credit/license only (40 recent eligible server-returned records, no
semantic image search or external search), photo orientation, clear filters,
refresh/retry, loading/error/empty/no-match distinction and a selected photo
that remains selected when filtering. Selection remains a draft until save;
the actual native renderer, rights checks, authenticated preview, and
append-only revision contract remain unchanged. The source-photo crop is
illustrative, not the final animated layout. Editing file/right/credit/source
requires renewed rights attestation; successful upload clears the file input.

Evidence: `e2e/sl03-image-inspector.spec.ts` makes three fictional original
raster uploads through the real app, exercises filter, keyboard selection,
native thumbnail loading, framing, no-match preservation, revision binding,
old fingerprint preservation and four inspector widths. The isolated local
browser reached real registration/email verification and app hydration but
was stopped when concurrent cloud resource contention stalled the browser.
No local full browser pass, new render, external provider call, paid usage,
engine change, deployment or merge is claimed. Exact-head hosted CI and
visual review remain mandatory before any merge.

Initial hosted CI run 52477774792: eight executed non-browser jobs passed;
Docker conditional skip. The actual creator browser passed through three
uploads, filter/selection/fit and 1440/768/390px inspection; all three
attempts refused 320px inspector overflow (191px client / 208px scroll).
Exact failure artifact SHA256:
a544c020d412f9a4c9ac7392b41430d02c2fc2d623336f42fbe570f9d5310615.
Repair uses an inspector-container-based layout, minimum-zero tracks and
wrapping control labels, preserves the existing width assertion, and adds
explicit descendant-bound diagnostics. Director merged first; its workspace
and provider/direction files are not changed by this slice. Final integration
CI/native review still required.
