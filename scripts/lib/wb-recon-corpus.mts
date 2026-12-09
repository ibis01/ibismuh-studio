/**
 * WB-RECON — the ONE 8-reference feasibility corpus (Unlimited-SVG Phase 1).
 *
 * Extracted verbatim from scripts/test-whiteboard-reconstruction-fixtures.mts
 * so that every consumer — the pinned fixture battery AND the real-provider
 * experiment runner (scripts/wb-recon-provider-experiment.mts) — consumes
 * the SAME inputs (the one-corpus law: a Phase-1 run must never measure a
 * different dataset than the one the fixture battery pins).
 *
 * Deterministic SVG sources; each is rasterized to PNG at run time and both
 * hashes recorded. These are the INPUTS a real Unlimited-SVG inference run
 * consumes — committed as source, never as binaries.
 */
import sharp from "sharp";

export interface ReferenceFixture {
  id: string;
  klass: string;
  w: number;
  h: number;
  svg: string;
}

export const REFERENCES: ReferenceFixture[] = [
  {
    id: "ref-educational-diagram",
    klass: "educational-diagram",
    w: 900, h: 700,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 700">
  <circle cx="150" cy="120" r="60" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 260 180 C 300 120 380 110 430 160 C 470 120 560 120 600 170" fill="none" stroke="#222" stroke-width="5"/>
  <path d="M 120 520 L 300 320 L 480 520 Z" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 380 520 L 520 380 L 660 520 Z" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 160 200 C 200 260 240 300 300 330" fill="none" stroke="#888" stroke-width="4" stroke-dasharray="12 8"/>
  <path d="M 640 220 C 600 280 560 320 500 350" fill="none" stroke="#888" stroke-width="4" stroke-dasharray="12 8"/>
  <text x="90" y="210" font-family="sans-serif" font-size="30" fill="#222">sun</text>
  <text x="360" y="100" font-family="sans-serif" font-size="30" fill="#222">cloud</text>
  <text x="240" y="580" font-family="sans-serif" font-size="30" fill="#222">mountain</text>
  <text x="500" y="640" font-family="sans-serif" font-size="26" fill="#555">evaporation</text>
</svg>`,
  },
  {
    id: "ref-infrastructure",
    klass: "engineering-infrastructure",
    w: 1100, h: 800,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 800">
  <path d="M 60 620 L 1040 620" fill="none" stroke="#222" stroke-width="10"/>
  <path d="M 300 620 L 300 220 M 800 620 L 800 220" fill="none" stroke="#222" stroke-width="14"/>
  <path d="M 60 300 C 300 200 800 200 1040 300" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 300 220 C 420 260 680 260 800 220" fill="none" stroke="#222" stroke-width="5"/>
  <path d="M 150 620 L 150 680 M 350 620 L 350 680 M 750 620 L 750 680 M 950 620 L 950 680" fill="none" stroke="#222" stroke-width="12"/>
  <path d="M 60 680 L 1040 680" fill="none" stroke="#222" stroke-width="8"/>
  <text x="260" y="180" font-family="sans-serif" font-size="34" fill="#222">tower A</text>
  <text x="760" y="180" font-family="sans-serif" font-size="34" fill="#222">tower B</text>
  <text x="430" y="560" font-family="sans-serif" font-size="30" fill="#555">main span</text>
</svg>`,
  },
  {
    id: "ref-labelled-process",
    klass: "labelled-process",
    w: 900, h: 600,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
  <rect x="60" y="220" width="200" height="140" rx="18" fill="none" stroke="#222" stroke-width="7"/>
  <rect x="350" y="220" width="200" height="140" rx="18" fill="none" stroke="#222" stroke-width="7"/>
  <rect x="640" y="220" width="200" height="140" rx="18" fill="none" stroke="#222" stroke-width="7"/>
  <path d="M 268 290 L 340 290 M 320 272 L 344 290 L 320 308" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 558 290 L 630 290 M 610 272 L 634 290 L 610 308" fill="none" stroke="#222" stroke-width="6"/>
  <text x="100" y="300" font-family="sans-serif" font-size="32" fill="#222">INPUT</text>
  <text x="380" y="300" font-family="sans-serif" font-size="30" fill="#222">PROCESS</text>
  <text x="672" y="300" font-family="sans-serif" font-size="32" fill="#222">OUTPUT</text>
  <text x="120" y="430" font-family="sans-serif" font-size="22" fill="#666">collect</text>
  <text x="400" y="430" font-family="sans-serif" font-size="22" fill="#666">transform</text>
  <text x="690" y="430" font-family="sans-serif" font-size="22" fill="#666">deliver</text>
</svg>`,
  },
  {
    id: "ref-character-prop",
    klass: "character-prop",
    w: 700, h: 900,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 900">
  <path d="M 200 260 C 200 170 500 170 500 260 L 500 380 C 500 440 200 440 200 380 Z" fill="#eef2ff" stroke="#222" stroke-width="8"/>
  <circle cx="290" cy="300" r="34" fill="#222"/>
  <circle cx="410" cy="300" r="34" fill="#222"/>
  <path d="M 300 370 C 340 400 360 400 400 370" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 350 170 L 350 110 M 330 110 L 370 110" fill="none" stroke="#222" stroke-width="8"/>
  <circle cx="350" cy="96" r="18" fill="#ffd24d" stroke="#222" stroke-width="5"/>
  <rect x="220" y="470" width="260" height="240" rx="24" fill="#dbe7ff" stroke="#222" stroke-width="8"/>
  <path d="M 220 540 L 480 540" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 220 480 C 120 500 120 620 200 640 M 480 480 C 580 500 580 620 500 640" fill="none" stroke="#222" stroke-width="8"/>
  <text x="260" y="800" font-family="sans-serif" font-size="36" fill="#222">the helper</text>
</svg>`,
  },
  {
    id: "ref-dense-infographic",
    klass: "dense-infographic",
    w: 1000, h: 1000,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
  <rect x="40" y="40" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <rect x="520" y="40" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <rect x="40" y="540" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <rect x="520" y="540" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 90 400 L 150 320 L 210 350 L 270 240 L 330 280 L 390 180 L 450 220" fill="none" stroke="#d33" stroke-width="8"/>
  <path d="M 570 380 L 610 380 M 570 330 L 650 330 M 570 280 L 690 280 M 570 230 L 730 230 M 570 180 L 770 180" stroke="#225" stroke-width="22" fill="none"/>
  <path d="M 90 900 L 150 830 L 210 860 L 270 760" fill="none" stroke="#3a3" stroke-width="8"/>
  <path d="M 570 920 C 620 840 700 880 760 780 C 800 720 880 740 920 660" fill="none" stroke="#d33" stroke-width="8"/>
  <text x="70" y="110" font-family="sans-serif" font-size="40" fill="#222">GROWTH 47%</text>
  <text x="550" y="110" font-family="sans-serif" font-size="40" fill="#222">BUDGET 12M</text>
  <text x="70" y="610" font-family="sans-serif" font-size="40" fill="#222">REACH 82K</text>
  <text x="550" y="610" font-family="sans-serif" font-size="40" fill="#222">TREND UP</text>
</svg>`,
  },
  {
    id: "ref-portrait",
    klass: "portrait-aspect",
    w: 800, h: 1200,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1200">
  <circle cx="400" cy="300" r="140" fill="none" stroke="#222" stroke-width="8"/>
  <path d="M 100 1000 L 320 560 L 480 780 L 600 640 L 720 1000 Z" fill="none" stroke="#222" stroke-width="8"/>
  <path d="M 250 420 C 300 400 340 420 380 400 M 430 380 C 470 360 520 380 560 370" fill="none" stroke="#222" stroke-width="6"/>
  <text x="300" y="1120" font-family="sans-serif" font-size="44" fill="#222">vertical</text>
</svg>`,
  },
  {
    id: "ref-square",
    klass: "square-aspect",
    w: 1024, h: 1024,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <circle cx="512" cy="512" r="360" fill="none" stroke="#222" stroke-width="10"/>
  <path d="M 512 300 L 560 460 L 700 480 L 580 570 L 620 720 L 512 630 L 404 720 L 444 570 L 324 480 L 464 460 Z" fill="#fff2cc" stroke="#222" stroke-width="8"/>
  <circle cx="512" cy="512" r="70" fill="none" stroke="#222" stroke-width="10"/>
  <text x="420" y="940" font-family="sans-serif" font-size="40" fill="#222">settings</text>
</svg>`,
  },
  {
    id: "ref-landscape",
    klass: "landscape-aspect",
    w: 1280, h: 720,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
  <path d="M 0 720 L 520 720 L 620 420 L 660 420 L 760 720 L 1280 720" fill="none" stroke="#222" stroke-width="8"/>
  <path d="M 640 420 L 640 300 M 600 300 L 680 300" fill="none" stroke="#222" stroke-width="10"/>
  <path d="M 160 300 C 260 260 380 260 480 300 M 800 260 C 900 220 1020 220 1120 260" fill="none" stroke="#222" stroke-width="6"/>
  <circle cx="1100" cy="120" r="70" fill="none" stroke="#222" stroke-width="7"/>
  <text x="560" y="640" font-family="sans-serif" font-size="40" fill="#222">route 12</text>
</svg>`,
  },
];

/** sha256 over a buffer (hex) — the receipt's own anchor format. */
export function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

import crypto from "node:crypto";

/** Rasterize one corpus reference to PNG (the same sharp settings the
 *  fixture battery pins: default density, PNG out). Deterministic for a
 *  given sharp version. */
export async function rasterizeReference(ref: ReferenceFixture): Promise<Buffer> {
  return sharp(Buffer.from(ref.svg)).png().toBuffer();
}
