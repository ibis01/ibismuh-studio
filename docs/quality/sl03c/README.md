# SL03C — actionable creator draft review

Baseline: accepted Studio main 317edf37 (SL02B CPU diagnostics). SL03A already
provides the verified photo picker; SL03B already provides copy/reorder timing
and keyboard headline jumps. The missing link was an opaque disabled save
button when a scene had missing fields. Director's proposal review remains
separate and unchanged.

The same unsaved author fields now drive a deterministic, browser-only review
in the sequence. Each scene reports fields complete or corrections needed:
headline, narrated text, photo selection, process steps, comparison labels and
values, opener and whole-second slot bounds. Deck title, row count and total
duration are explicit. The correction action focuses the real corresponding
field, using stable keys through copy/reorder/remove. The comparison minimum
ratio mirrors the existing server's 4% rule; use a different layout rather
than alter real values just to fit. The duplicate adjacent normalized headline
and same design is a nonblocking reminder, not a creative score.

The helper has no provider, persistence, render or approval interface. A
cleared draft is not fact-checked, rights-verified, speech-measured, previewed
or approved. Save remains subject to existing authoritative server checks,
tenant rights and immutable revision binding; previews, measured audio and
export approval remain explicit. No changes to Director, provider selection,
narration generation, renderer, or server APIs.

Local pure verification: 5 review tests plus 6 existing sequence tests;
CI registration contract passes. Native test exercises real fictional
account/photo upload, actionable field focus, repeated headline allowed,
existing revision endpoint, prior version unchanged and another fictional
tenant refused. Four viewport checks. Native and final hosted results are
reported against the exact reviewed commit in the PR; no provider or paid
requests and no render requested by this milestone.
