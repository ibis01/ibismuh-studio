# Studio review, 21 December 2026

This is a checkpoint on the combined review branch. The engineering labels R10 and GFX-09 refer to individual iterations, not acceptance milestones.

| Quality milestone | Evidence and remaining work |
| --- | --- |
| M1 Evidence closure | Closed by PR #96. |
| M2 Human review | Open. The two-arm comparison below is prepared. Independent scores, the separate 44.7-second visual checklist and the recorded verdict remain outstanding. |
| M3 Production samples | Partial. Whiteboard and Graphics have authored narrated demonstrations and a native planner smoke test. The full eight-lane sample set and repeatability receipts remain outstanding. |
| M4 Preview and delivery | Open. Running both exporters does not establish editor-to-export parity. Check the same document and timestamps in each surface. |
| M5 Provider evaluation | Deferred. These checks need no paid services. No live-provider results are claimed. |

## Whiteboard review

The [comparison receipt](../baselines/wb-p2b-render-benchmark-a1baf50.json) was generated from clean commit a1baf500. Both versions use the same assets and narration window, with 194 frames at 24 fps and an identical 8077 ms event span. The videos are silent. Frame digests are MD5 checksums of decoded 320 by 180 grayscale frames. Differences at this resolution can include encoder noise. They cannot rank visual quality.

Give the offline review page to at least two independent reviewers. Keep the mapping in the receipt private until voting ends. Each reviewer should use a different code. Collect one JSON file per person, then run the following command locally.

```bash
node --import tsx scripts/wb-p2b-votes.mts first.json second.json
```

Review the notes and agreement for each dimension. Only two clips are included, so agreement estimates are descriptive. Follow [the blind protocol](benchmark-test-plan.md#6-the-whiteboard-ab-protocol) for disagreements and re-scoring. Complete the [separate visual checklist](../whiteboard/p5-human-visual-review-checklist.md) before marking the gate closed.

## Native planner checks

Run `node --import tsx scripts/test-wind-scaffold.mts --render validation/native-wind` from a configured checkout with a fresh output path. The test invokes the same native planner functions that the scaffold routes use. It validates landscape, vertical and square documents and renders the landscape version. The script does not sign in, write a video row, exercise editor controls or synthesize narration.

The narrow first case recognizes explicit English wind turbine cues. It tests a complete Whiteboard illustration and editable Graphics shapes. The authored [wind film](../demos/wind-comparison.md) remains a separate test. Next verify save, reload, preview and export of a real project, then broaden the illustration catalog.

## R12 and GFX-11 process diagrams

Try a single scene titled “The writing process” with “First, plan the story. Then draft the text. Finally, edit the draft.” The native planners also accept a sequence such as “Sow → Water → Grow → Harvest”. They recognize three to five steps with short English labels (up to 19 characters, letters, spaces and hyphens). Other scripts keep their previous planning behavior. Opening and closing scenes in multi-scene projects retain their existing treatment. Graphics uses the baseline recipe, with separate editable labels and shapes. Whiteboard stores the drawing as one vector asset.

Run `node --import tsx scripts/test-process-scaffold.mts --render validation/native-process` with a fresh output directory under an existing parent. The script checks three aspect ratios and exports two silent landscape clips. The sample took 535 Whiteboard frames and 111 Graphics frames at 24 fps. Verify the different pacing with speech before using these timings in a narrated film.

A separate local check used authenticated scaffold, GET, PUT and GET handlers against disposable PostgreSQL. Both projects kept their diagrams and edited narration after reload. Whiteboard advanced from revision 1 to 2 and Graphics from 0 to 1. Browser editing and preview-to-export comparison remain open.
