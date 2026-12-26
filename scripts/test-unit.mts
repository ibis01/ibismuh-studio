    // (scripts/test-tenant-registry.mts) found these five org-owned models
    // missing; they join the scoped set (defense in depth — all were safe
    // via explicit-organizationId raw paths, the registry now covers any
    // future request-scoped access).
    "session", "spendreservation", "storagereservation", "storageusage",
    "usagerecord",
    // The sandbox planner pipeline's rows (the /studio surface) — registered
    // when the S136 schema-scan pin caught them unscoped on the merged tree.
    "studioproject", "planrevision", "assetrecord", "audioreceiptrecord",
    "renderjob", "qcreportrecord", "studioevent",
    // Phase 9 (master plan after 941a6ee): the webhook dead-letter store
    // (nullable org — operator redrive surface) and the per-tier render
    // admission counter join the scoped registry (defense in depth; both
    // write through the raw billing gateway, the registration covers any
    // future request-scoped access).
    "webhookdeadletter", "tierrendercounter",
    // MD-3 (music director): the recommendation + approval records are
    // org-owned rows — the scoped registry covers any request-scoped access.
    "musicdirectorpick",
    // The 2026-12 review's ticket 7 — the media/rights ledger rows are org
    // content exactly like the assets they describe (registered WITH the
    // models, never after a scan caught them).
    "mediaasset", "scenemediadecision",
    // The M1 whiteboard production workflow — the persisted stage state
    // machine is org content (the workflow row + every per-stage row carry
    // organizationId; docs/whiteboard/workflow-slice-m1.md is the receipt).
    "whiteboardworkflow", "whiteboardstagestate",
  ];
