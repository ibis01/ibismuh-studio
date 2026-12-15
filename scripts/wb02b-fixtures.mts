/**
 * WB-02B — the fixture corpus for junction-aware graph extraction (spec §15).
 *
 * REUSE LAW (spec §3): the WB-02A corpus (36 dev + 11 held-out, generator
 * wb02a-fixtures-1.0.0) is the certified foundation and is reused VERBATIM —
 * same generators, same frozen annotations, same pre-registered expectations.
 * This module adds the §15 classes the WB-02A corpus does not cover:
 *
 *   - roof-junction          (a dedicated §15.4 roof: ridge corner + a
 *                             chimney crossing the right slope — an X on an
 *                             incline, the class the house only samples)
 *   - dense-illustration     (§15.6 dense hand-drawn illustration: closed
 *                             frame + hatch + zigzag + circle overlapping the
 *                             frame + punctuation dots — many components,
 *                             junctions and cycles in one raster)
 *   - heldout-roof-junction  (parameter-jittered roof)
 *   - heldout-dense-illustration (jittered dense composition)
 *   - heldout-y-4px          (Y dev-only in WB-02A; held-out here)
 *   - heldout-closed-rect    (closed rectangle held-out variant)
 *
 * The remaining §15 classes map onto the WB-02A corpus (documented in
 * docs/demos/wb02b-graph-extraction/comparison.md §6): antialiased
 * diagonal = the binarized 2px double-staircase class (the collapse lives
 * upstream in binarization — WB-02A comparison.md §6); punctuation dots,
 * tiny branches, closely spaced parallels, nested loops, house and circuit
 * all ride the reused corpus verbatim.
 *
 * Every new fixture is deterministic (mulberry32 for seeded jitter) and
 * annotated from measurement, cross-checked by the battery's
 * annotation-self-consistency pin BEFORE any certified claim.
 */

import {
  blank,
  drawEllipseOutline,
  drawLine,
  fillEllipse,
  fillRect,
  mulberry32,
  refCircle,
  refLine,
  type Point,
  type RequiredArm,
  type Wb02aFixture,
  buildFixtureCorpus as buildWb02aCorpus,
  buildHeldOutCorpus as buildWb02aHeldOut,
} from "./wb02a-fixtures.mts";

export const WB02B_FIXTURE_GENERATOR_VERSION = "wb02b-fixtures-1.0.0";
export type { Point, RequiredArm, Wb02aFixture };

function fx(
  id: string,
  category: Wb02aFixture["category"],
  description: string,
  w: number,
  h: number,
  build: (m: Uint8Array, w: number, h: number) => RequiredArm[],
  requiredTopology: { foregroundComponents: number; holes: number },
  heldOut = false
): Wb02aFixture {
  const mask = blank(w, h);
  const requiredArms = build(mask, w, h);
  return { id, category, description, w, h, mask, requiredTopology, requiredArms, heldOut };
}

/** §15.4 roof junction: two slopes meeting at a ridge + a chimney crossing
 *  the right slope (an X-junction on an incline + a ridge corner).
 *  ANNOTATION LAW (the WB-02A house convention): 3px strokes — the drawn
 *  line IS the brush centerline — and reference samples exactly on the
 *  drawn centerlines (samples on a 4px brush edge measured 2.5–3px off the
 *  skeleton and were corrected before freezing). */
function buildRoofJunction(m: Uint8Array, w: number, h: number, jitter: number): RequiredArm[] {
  const rnd = mulberry32(jitter);
  const ridgeX = 32 + Math.round(rnd() * 4) - 2;
  const eaveY = 26 + Math.round(rnd() * 4) - 2;
  drawLine(m, w, h, ridgeX, 6, 6, eaveY, 3); // left slope — centerline = drawn line
  drawLine(m, w, h, ridgeX, 6, 58, eaveY, 3); // right slope
  const chimX = 46;
  const yAtChim = Math.round(6 + ((chimX - ridgeX) * (eaveY - 6)) / (58 - ridgeX));
  drawLine(m, w, h, chimX, 4, chimX, 22, 3); // chimney crosses the right slope
  return [
    { id: "roof-left", samples: refLine(ridgeX, 6, 6, eaveY), anchor: { x: ridgeX, y: 6 } },
    { id: "roof-right-upper", samples: refLine(ridgeX, 6, chimX, yAtChim), anchor: { x: ridgeX, y: 6 } },
    { id: "roof-right-lower", samples: refLine(chimX, yAtChim, 58, eaveY), anchor: { x: chimX, y: yAtChim } },
    { id: "chimney-upper", samples: refLine(chimX, 4, chimX, yAtChim), anchor: { x: chimX, y: yAtChim } },
    { id: "chimney-lower", samples: refLine(chimX, yAtChim, chimX, 22), anchor: { x: chimX, y: yAtChim } },
  ];
}

/** §15.6 dense hand-drawn illustration: closed frame + 45° hatch + a zigzag +
 *  a circle overlapping the frame + punctuation dots (deterministic jitter). */
function buildDenseIllustration(m: Uint8Array, w: number, h: number, jitter: number): RequiredArm[] {
  const rnd = mulberry32(jitter);
  const x1 = 6 + Math.round(rnd() * 2);
  const x2 = w - 7 - Math.round(rnd() * 2);
  const y1 = 6 + Math.round(rnd() * 2);
  const y2 = h - 7 - Math.round(rnd() * 2);
  // closed outer frame
  fillRect(m, w, h, x1, y1, x2, y1);
  fillRect(m, w, h, x1, y2, x2, y2);
  fillRect(m, w, h, x1, y1, x1, y2);
  fillRect(m, w, h, x2, y1, x2, y2);
  // diagonal hatch inside the lower-left quadrant — brush rows span
  // y−1..y+2 for a 2px stroke, so the centerline starts ≥3px above the
  // frame line to keep a real 1px+ gap (measured: touching the frame
  // merges the hatch into the bottom line and erodes its skeleton)
  for (let k = 0; k < 6; k++) {
    const ox = x1 + 2 + k * 6;
    drawLine(m, w, h, ox, y2 - 5, ox + 10, y2 - 17, 2);
  }
  // zigzag across the upper band
  let zx = x1 + 4;
  let zy = y1 + 8;
  for (let k = 0; k < 4; k++) {
    const nx = zx + 8;
    const ny = k % 2 === 0 ? y1 + 4 : y1 + 12;
    drawLine(m, w, h, zx, zy, nx, ny, 2);
    zx = nx;
    zy = ny;
  }
  // a circle overlapping the right frame edge (inter-object junctions)
  drawEllipseOutline(m, w, h, x2 - 2, Math.round((y1 + y2) / 2), 9, 9, 3);
  // punctuation dots (disconnected — the §15 dots class inside dense art)
  fillEllipse(m, w, h, x1 + 4, y1 + 4, 1, 1);
  fillEllipse(m, w, h, Math.round((x1 + x2) / 2), y2 - 5, 1, 1);
  return [
    { id: "frame-top", samples: refLine(x1, y1, x2, y1), anchor: { x: x1, y: y1 } },
    { id: "frame-bottom", samples: refLine(x1, y2, x2, y2), anchor: { x: x1, y: y2 } },
    { id: "zigzag", samples: refLine(x1 + 4, y1 + 8, x1 + 4 + 32, y1 + 8), advisory: true },
    { id: "ring-right", samples: refCircle(x2 - 2, Math.round((y1 + y2) / 2), 7.5), anchor: { x: x2, y: Math.round((y1 + y2) / 2) } },
  ];
}

export function buildWb02bNewFixtures(): Wb02aFixture[] {
  const fixtures: Wb02aFixture[] = [];
  fixtures.push(
    fx(
      "roof-junction",
      "architecture",
      "roof: ridge corner + chimney crossing the right slope (X-on-incline + ridge corner)",
      64,
      32,
      (m, w, h) => buildRoofJunction(m, w, h, 20261215),
      { foregroundComponents: 1, holes: 0 }
    ),
    fx(
      "dense-illustration",
      "architecture",
      "dense hand-drawn illustration: closed frame + hatch + zigzag + frame-overlapping circle + dots",
      96,
      80,
      (m, w, h) => buildDenseIllustration(m, w, h, 7919),
      // annotated from measurement; the battery's self-consistency pin holds it
      { foregroundComponents: 3, holes: 3 }
    ),
  );
  return fixtures;
}

export function buildWb02bNewHeldOut(): Wb02aFixture[] {
  const fixtures: Wb02aFixture[] = [];
  fixtures.push(
    fx(
      "heldout-roof-junction",
      "architecture",
      "held-out roof: jittered ridge/eave geometry, chimney on the left slope",
      64,
      32,
      (m, w, h) => {
        const rnd = mulberry32(31 * 104729 + 5);
        const ridgeX = 30 + Math.round(rnd() * 4);
        const eaveY = 25 + Math.round(rnd() * 3);
        drawLine(m, w, h, ridgeX, 6, 6, eaveY, 3);
        drawLine(m, w, h, ridgeX, 6, 58, eaveY, 3);
        const chimX = 18;
        const yAtChim = Math.round(6 + ((chimX - ridgeX) * (eaveY - 6)) / (6 - ridgeX));
        drawLine(m, w, h, chimX, 4, chimX, 22, 3);
        return [
          { id: "roof-left-upper", samples: refLine(ridgeX, 6, chimX, yAtChim), anchor: { x: ridgeX, y: 6 } },
          { id: "roof-left-lower", samples: refLine(chimX, yAtChim, 6, eaveY), anchor: { x: chimX, y: yAtChim } },
          { id: "roof-right", samples: refLine(ridgeX, 6, 58, eaveY), anchor: { x: ridgeX, y: 6 } },
          { id: "chimney-upper", samples: refLine(chimX, 4, chimX, yAtChim), anchor: { x: chimX, y: yAtChim } },
          { id: "chimney-lower", samples: refLine(chimX, yAtChim, chimX, 22), anchor: { x: chimX, y: yAtChim } },
        ];
      },
      { foregroundComponents: 1, holes: 0 },
      true
    ),
    fx(
      "heldout-dense-illustration",
      "architecture",
      "held-out dense illustration: jittered frame/hatch/zigzag/ring/dots composition",
      92,
      76,
      (m, w, h) => buildDenseIllustration(m, w, h, 104729),
      { foregroundComponents: 3, holes: 3 },
      true
    ),
    fx(
      "heldout-y-4px",
      "junction",
      "held-out Y-junction, 4px arms (Y was dev-only in WB-02A)",
      52,
      46,
      (m, w, h) => {
        drawLine(m, w, h, 25, 32, 25, 43, 4);
        drawLine(m, w, h, 25, 16, 10, 6, 4);
        drawLine(m, w, h, 25, 16, 40, 6, 4);
        drawLine(m, w, h, 25, 16, 25, 32, 4);
        return [
          { id: "arm-stem", samples: refLine(25, 32, 25, 43), anchor: { x: 25, y: 32 } },
          { id: "arm-upper-left", samples: refLine(25, 16, 10, 6), anchor: { x: 25, y: 16 } },
          { id: "arm-upper-right", samples: refLine(25, 16, 40, 6), anchor: { x: 25, y: 16 } },
        ];
      },
      { foregroundComponents: 1, holes: 0 },
      true
    ),
    fx(
      "heldout-closed-rect",
      "cycle",
      "held-out closed rectangle, 4px outline",
      48,
      36,
      (m, w, h) => {
        fillRect(m, w, h, 4, 4, 43, 4);
        fillRect(m, w, h, 4, 31, 43, 31);
        fillRect(m, w, h, 4, 4, 6, 31);
        fillRect(m, w, h, 41, 4, 43, 31);
        return [
          { id: "edge-top", samples: refLine(4, 4, 43, 4), anchor: { x: 4, y: 4 } },
          { id: "edge-bottom", samples: refLine(4, 31, 43, 31), anchor: { x: 4, y: 31 } },
        ];
      },
      { foregroundComponents: 1, holes: 1 },
      true
    ),
  );
  return fixtures;
}

/** The full WB-02B dev corpus: the WB-02A corpus VERBATIM + the new classes. */
export function buildWb02bCorpus(): Wb02aFixture[] {
  return [...buildWb02aCorpus(), ...buildWb02bNewFixtures()];
}

/** The full WB-02B held-out corpus: WB-02A's held-out set VERBATIM + new. */
export function buildWb02bHeldOut(): Wb02aFixture[] {
  return [...buildWb02aHeldOut(), ...buildWb02bNewHeldOut()];
}
