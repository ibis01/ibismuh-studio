# Source-directed automatic Whiteboard storyboard — milestone 1

## Goal and limits

The owner-requested reference uses original drawable paths, a calibrated photorealistic marker hand, timed visual explanation and a concluding check. The implementation adopts the **existing** Studio Whiteboard path compiler, hand, scene clock, quality configuration, camera director and asset store, not a second video engine. This milestone improves the real approval-free Automatic workflow's visual choices. It does not claim automatic factual research, a novel illustration generator, new hand art, measured audio, or parity with the owner's reference.

### Research

- [VideoScribe entrance animations](https://help.videoscribe.co/knowledge/entrance-animations): separate entrance/draw treatment, selected drawing tool, and comprehensible pauses.
- [IES Organizing Instruction and Study to Improve Student Learning](https://ies.ed.gov/ncee/wwc/Docs/PracticeGuide/20072004.pdf#page=25): combine meaningful visual representations with verbal explanations.
- [Cambridge handbook, signaling](https://www.cambridge.org/core/books/abs/cambridge-handbook-of-multimedia-learning/signaling-or-cueing-principle-in-multimedia-learning/3972D4ACC628D5B53F7B2F4785DB2B06): cues direct attention to relevant material; [temporal and spatial contiguity](https://www.cambridge.org/core/books/abs/multimedia-learning/principles-for-reducing-extraneous-processing-in-multimedia-learning-coherence-signaling-redundancy-spatial-contiguity-and-temporal-contiguity-principles/C98AB3A6CE760DD63C048936EA0B3B44) support meaningful concurrent narration and visual explanation.

### Previous actual entry

`POST .../whiteboard/workflow` with `action: "run-automatic"` called the legacy scaffold without generated cards, process assets, admitted library geometry or measured viewboxes. Unknown subjects therefore could inherit benchmark cards (including another video's text) or position-dependent unrelated icons. The manual scaffold supplied richer generated assets already and remains unchanged.

### Production bridge

Normal automatic creation now requests an opt-in source-directed storyboard using the approved or creator-provided stored narration. Every source scene independently receives:

1. A real original process diagram when the existing strict `processSteps` grammar supports the full source statement. No inferred sequence or invented step.
2. Otherwise a uniquely identified **literal** named built-in library illustration (whole multiword ID/alias phrase in narration, not position or broad tags). Ambiguous or negated examples are not assigned unsupported visuals.
3. Otherwise a complete supported sentence written with the existing centerline handwriting compiler. This is an honest limited text treatment, not a factual verification or made-up illustration. If no drawable source sentence is available, the visuals stage stops with an actionable reason.

All generated assets are prepared before persistence; content-derived identifiers keep old creator artwork intact. Existing storage and count/byte budgets apply. The exact uploaded bytes and their geometry must reload into the admitted library; the existing planner uses its hero pose, ink-fit duration, readable hold, and camera discovery. The unchanged validator must accept the compiled project. Concurrent source/doc modifications refuse rather than replacing a creator's work.

### Acceptance

- Explicit process scenes from unrelated writing, plant-growth and repair subjects preserve narration exactly and compile to actual stroked paths, admitted placements and native schedule.
- Unknown/negated/ambiguous scene treatment never creates unrelated generic artwork. Unsupported glyph/script with no usable source description stops rather than fabricating assets.
- Authenticated normal automatic POST persists a source-derived asset in the correct tenant, reloads it from storage, and retry preserves existing doc bytes.
- Existing legacy calls, manual choices, quality intent, paid-provider consent, and async preview/export queues remain unchanged. No video render or new external calls are needed to verify the compiler/route logic.
- A later milestone must add source research and more diverse substantive illustrations, then compare real rendered output on unrelated topics to the approved reference. Full render parity is **not** proven here.
