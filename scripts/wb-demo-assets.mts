// GENUINE-STROKE DIRECTIVE DEMO (2026-11-30) — the original demonstration
// assets. Concept: "How a studio turns a script into a finished film" —
// five scenes, one complex multi-object illustration, connectors, labels,
// internal details, deliberate draw order.
//
// Authoring laws (the W3 validator gates every one of these):
//   - every path is ONE subpath (a mid-path M would teleport the hand);
//   - no self-crossing strokes (endpoint touches are legal);
//   - stroke widths 3-7, round caps, the house palette;
//   - closed shapes wind (nonzero net area);
//   - arrows are authored HEAD-LAST with the head at the stem's tip
//     (direction control rides `reversePaths` for non-arrow strokes);
//   - every path + text carries a charset-legal id.
//
// Pure data + pure helpers — no fs, no clock, no rendering.
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";

const INK = "#1d3557";
const RED = "#e63946";
const TEAL = "#457b9d";
const GOLD = "#e9c46a";
const pen = (w = 4): string => `fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const A = (
  id: string,
  viewBox: { w: number; h: number },
  tags: string[],
  svg: string,
  meta: Partial<WhiteboardAsset> = {}
): WhiteboardAsset => ({ id, viewBox, tags, svg, ...meta });

// ---------------------------------------------------------------------------
// Scene 1 — the title (handwriting + generated underline) and the clapper.
// ---------------------------------------------------------------------------

const demoTitle = A(
  "demo-title",
  { w: 1200, h: 220 },
  ["generic", "title"],
  `<text id="ttl-1" x="30" y="120" font-size="100" fill="${INK}" font-weight="bold">How a film is made</text>`,
  { textMode: "glyph", underline: true, a11y: "Handwritten title: How a film is made" }
);

const demoClapper = A(
  "demo-clapper",
  { w: 200, h: 160 },
  ["generic", "film", "clapper"],
  `
  <path id="cl-body" d="M 30 80 L 30 140 L 170 140 L 170 80 Z" ${pen(5)}/>
  <path id="cl-top" d="M 30 78 L 30 44 L 170 44 L 170 78" ${pen(5)}/>
  <path id="cl-s1" d="M 62 44 L 74 78" ${pen(4.5)} stroke="${RED}"/>
  <path id="cl-s2" d="M 102 44 L 114 78" ${pen(4.5)} stroke="${RED}"/>
  <path id="cl-s3" d="M 142 44 L 154 78" ${pen(4.5)} stroke="${RED}"/>
  `
);

// ---------------------------------------------------------------------------
// Scene 2 — the script page (fold, ruled lines) and the handwritten label.
// ---------------------------------------------------------------------------

const demoScript = A(
  "demo-script",
  { w: 220, h: 260 },
  ["generic", "script", "page"],
  `
  <path id="sc-page" d="M 40 30 L 160 30 L 185 55 L 185 230 L 40 230 Z" ${pen(5)}/>
  <path id="sc-fold" d="M 160 30 L 160 55 L 185 55" ${pen(4)} stroke="${TEAL}"/>
  <path id="sc-l1" d="M 60 95 L 165 95" ${pen(4)} stroke="${TEAL}"/>
  <path id="sc-l2" d="M 60 125 L 165 125" ${pen(4)} stroke="${TEAL}"/>
  <path id="sc-l3" d="M 60 155 L 165 155" ${pen(4)} stroke="${TEAL}"/>
  <path id="sc-l4" d="M 60 185 L 120 185" ${pen(4)} stroke="${RED}"/>
  `,
  { durWeight: 0.8, a11y: "A script page with a folded corner and four ruled lines" }
);

const demoLabelWords = A(
  "demo-label-words",
  { w: 420, h: 110 },
  ["generic", "label"],
  `<text id="lw-1" x="16" y="62" font-size="52" fill="${TEAL}">your words</text>`,
  { role: "label", textMode: "glyph", underline: true }
);

// ---------------------------------------------------------------------------
// Scene 3 — the COMPLEX illustration: the director (person), the storyboard
// board (frame + three panels + internal details), the connector arrow, and
// the label. Four assets, deliberate sequence: person → arrow → board →
// label — the arrow drawn BETWEEN the two objects it connects.
// ---------------------------------------------------------------------------

const demoDirector = A(
  "demo-director",
  { w: 220, h: 270 },
  ["generic", "person", "director"],
  `
  <path id="dc-head" d="M 80 60 A 28 28 0 1 1 136 60 A 28 28 0 1 1 80 60 Z" ${pen(5)}/>
  <path id="dc-smile" d="M 94 66 Q 108 80 122 66" ${pen(4)} stroke="${TEAL}"/>
  <path id="dc-torso" d="M 66 178 C 64 122, 152 122, 150 178" ${pen(5)}/>
  <path id="dc-leg1" d="M 84 176 L 84 232" ${pen(5)}/>
  <path id="dc-leg2" d="M 132 176 L 132 232" ${pen(5)}/>
  <path id="dc-arm" d="M 148 134 C 168 128, 182 120, 196 106" ${pen(5)}/>
  <path id="dc-hand" d="M 190 100 A 9 9 0 1 1 208 100 A 9 9 0 1 1 190 100 Z" ${pen(4)} stroke="${RED}"/>
  `,
  { durWeight: 1.2, a11y: "A director: head, smile, torso, legs, an arm and a highlighted hand" }
);

const demoArrowRight = A(
  "demo-arrow-right",
  { w: 200, h: 120 },
  ["generic", "arrow", "flow"],
  `
  <path id="ar-stem" d="M 30 60 L 160 60" ${pen(5)}/>
  <path id="ar-head" d="M 140 42 L 164 60 L 140 78" ${pen(5)}/>
  `,
  { role: "arrow" }
);

const demoStoryboard = A(
  "demo-storyboard",
  { w: 320, h: 220 },
  ["generic", "storyboard", "board"],
  `
  <path id="sb-frame" d="M 20 20 L 300 20 L 300 200 L 20 200 Z" ${pen(5)}/>
  <path id="sb-hinge" d="M 20 44 L 300 44" ${pen(3.5)} stroke="${TEAL}"/>
  <path id="sb-p1" d="M 40 62 L 110 62 L 110 130 L 40 130 Z" ${pen(4)}/>
  <path id="sb-p2" d="M 130 62 L 200 62 L 200 130 L 130 130 Z" ${pen(4)}/>
  <path id="sb-p3" d="M 220 62 L 280 62 L 280 130 L 220 130 Z" ${pen(4)}/>
  <path id="sb-mtn" d="M 50 122 L 68 92 L 88 122" ${pen(3.5)} stroke="${TEAL}"/>
  <path id="sb-mini" d="M 157 92 A 8 8 0 1 1 173 92 A 8 8 0 1 1 157 92 Z" ${pen(3.5)} stroke="${RED}"/>
  <path id="sb-arrow" d="M 232 112 L 266 78" ${pen(3.5)}/>
  <path id="sb-arrow-head" d="M 256 76 L 268 76 L 260 88" ${pen(3.5)}/>
  <path id="sb-note1" d="M 46 158 L 108 158" ${pen(3.5)} stroke="${TEAL}"/>
  `,
  { a11y: "A storyboard: frame, hinge, three panels with a mountain, a figure and an arrow inside, plus one caption line" }
);

const demoLabelSketch = A(
  "demo-label-sketch",
  { w: 640, h: 110 },
  ["generic", "label"],
  `<text id="ls-1" x="16" y="62" font-size="52" fill="${INK}">sketch every shot</text>`,
  { role: "label", textMode: "glyph" }
);

// ---------------------------------------------------------------------------
// Scene 4 — the asset cards (picture / music / text, each with internal
// details) + the connector arrows + the label.
// ---------------------------------------------------------------------------

const demoCardPicture = A(
  "demo-card-picture",
  { w: 180, h: 210 },
  ["generic", "card", "picture"],
  `
  <path id="cp-card" d="M 20 20 L 160 20 L 160 190 L 20 190 Z" ${pen(5)}/>
  <path id="cp-mtn" d="M 40 150 L 78 100 L 116 150" ${pen(4)} stroke="${TEAL}"/>
  <path id="cp-sun" d="M 122 62 A 15 15 0 1 1 152 62 A 15 15 0 1 1 122 62 Z" ${pen(4)} stroke="${GOLD}"/>
  <path id="cp-ground" d="M 40 150 L 140 150" ${pen(3.5)} stroke="${TEAL}"/>
  `
);

const demoCardMusic = A(
  "demo-card-music",
  { w: 180, h: 210 },
  ["generic", "card", "music"],
  `
  <path id="cm-card" d="M 20 20 L 160 20 L 160 190 L 20 190 Z" ${pen(5)}/>
  <path id="cm-stem" d="M 96 58 L 96 132" ${pen(4.5)} stroke="${RED}"/>
  <path id="cm-head" d="M 74 132 A 15 11 0 1 0 104 132 A 15 11 0 1 0 74 132 Z" ${pen(4.5)} stroke="${RED}"/>
  <path id="cm-flag" d="M 96 58 C 118 64 124 84 110 98" ${pen(4.5)} stroke="${RED}"/>
  <path id="cm-line1" d="M 46 160 L 134 160" ${pen(3.5)} stroke="${TEAL}"/>
  `
);

const demoCardText = A(
  "demo-card-text",
  { w: 180, h: 210 },
  ["generic", "card", "text"],
  `
  <path id="ct-card" d="M 20 20 L 160 20 L 160 190 L 20 190 Z" ${pen(5)}/>
  <path id="ct-l1" d="M 42 62 L 138 62" ${pen(4)} stroke="${TEAL}"/>
  <path id="ct-l2" d="M 42 92 L 138 92" ${pen(4)} stroke="${TEAL}"/>
  <path id="ct-l3" d="M 42 122 L 100 122" ${pen(4)} stroke="${TEAL}"/>
  <path id="ct-cursor" d="M 42 140 L 42 168" ${pen(4)} stroke="${GOLD}"/>
  `
);

const demoArrowShort = A(
  "demo-arrow-short",
  { w: 120, h: 80 },
  ["generic", "arrow", "flow"],
  `
  <path id="as-stem" d="M 20 40 L 88 40" ${pen(4.5)}/>
  <path id="as-head" d="M 76 28 L 92 40 L 76 52" ${pen(4.5)}/>
  `,
  { role: "arrow", durWeight: 0.6 }
);

const demoLabelStrokes = A(
  "demo-label-strokes",
  { w: 640, h: 110 },
  ["generic", "label"],
  `<text id="lk-1" x="16" y="62" font-size="52" fill="${INK}">stroke by stroke</text>`,
  { role: "label", textMode: "glyph" }
);

// ---------------------------------------------------------------------------
// Scene 5 — the render: monitor (screen, play triangle, progress line,
// stand), the exported film card, the closing handwritten phrase.
// ---------------------------------------------------------------------------

const demoMonitor = A(
  "demo-monitor",
  { w: 320, h: 270 },
  ["generic", "monitor", "render"],
  `
  <path id="mo-frame" d="M 40 30 L 280 30 L 280 180 L 40 180 Z" ${pen(5)}/>
  <path id="mo-screen" d="M 60 50 L 260 50 L 260 160 L 60 160 Z" ${pen(4)} stroke="${TEAL}"/>
  <path id="mo-play" d="M 140 85 L 192 105 L 140 125 Z" ${pen(5)} stroke="${RED}"/>
  <path id="mo-progress" d="M 78 145 L 168 145" ${pen(4.5)} stroke="${GOLD}"/>
  <path id="mo-pole" d="M 160 180 L 160 214" ${pen(5)}/>
  <path id="mo-base" d="M 112 220 L 208 220" ${pen(5)}/>
  `,
  { durWeight: 0.9, a11y: "A monitor with an inset screen, a play triangle, a progress line, a stand pole and base" }
);

const demoFilmCard = A(
  "demo-film-card",
  { w: 200, h: 160 },
  ["generic", "film", "export"],
  `
  <path id="fc-card" d="M 30 30 L 140 30 L 170 60 L 170 130 L 30 130 Z" ${pen(5)}/>
  <path id="fc-fold" d="M 140 30 L 140 60 L 170 60" ${pen(4)} stroke="${TEAL}"/>
  <path id="fc-play" d="M 66 64 L 102 84 L 66 104 Z" ${pen(4.5)} stroke="${RED}"/>
  <path id="fc-line" d="M 58 116 L 130 116" ${pen(3.5)} stroke="${TEAL}"/>
  `
);

const demoLabelReady = A(
  "demo-label-ready",
  { w: 560, h: 110 },
  ["generic", "label"],
  `<text id="lr-1" x="16" y="62" font-size="52" fill="${INK}">ready to share</text>`,
  { role: "label", textMode: "glyph", underline: true }
);

/** Every demo asset, in registration order (built-ins stay first — the demo
 *  assets are UPLOADED assets and ride the same loadLibrary merge). */
export const DEMO_ASSETS: WhiteboardAsset[] = [
  demoTitle,
  demoClapper,
  demoScript,
  demoLabelWords,
  demoDirector,
  demoArrowRight,
  demoStoryboard,
  demoLabelSketch,
  demoCardPicture,
  demoCardMusic,
  demoCardText,
  demoArrowShort,
  demoLabelStrokes,
  demoMonitor,
  demoFilmCard,
  demoLabelReady,
];

/** The per-scene narration — the text the TTS lane spoke into scene-N.wav
 *  (validation/wb-demo/vo). Word-for-word identical: the beat matcher and
 *  the anchors index THIS tokenization. One sentence per object, with
 *  enough words per sentence that the fill law fits the object's strokes
 *  inside the spoken window (the 250ms/item floor law — measured by the
 *  schedule probe). */
export const DEMO_NARRATION: Record<string, string> = {
  "demo-1-title":
    "Every video begins as one simple idea. Here is how a studio turns the words on your page into a finished film you can actually share.",
  "demo-2-script":
    "It always starts with the script. The words you write here become the plan for every single scene in your story.",
  "demo-3-director":
    "Next, the director reads every line and thinks about the flow of the story, shot by shot. The storyboard lays out each scene, panel by panel, before anything moves at all.",
  "demo-4-assets":
    "Then the studio gathers everything the story needs. A picture for the scene, a card for the title. Every illustration is drawn by hand, one stroke at a time.",
  "demo-5-render":
    "Finally, the render engine draws everything in order, mixes the music and the voice together, and exports your film as one file. Your story is ready to share with the whole world.",
};
