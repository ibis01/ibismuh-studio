#!/usr/bin/env node
// WB-SPRINT-01B-R6 — the pack-6 authoring contact sheet: rasterizes every
// wb6-* asset (the sanitized SVG, the stroke art as-authored) into one
// contact sheet PNG for the visual authoring check.
// Run: node --import tsx scripts/wb-r6-pack6-sheet.mts
// (NOTE: requires the wb6 pack registered — hand-engine.patch applied.)
import fs from "node:fs";
import { chromium } from "playwright";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const COLS = 3;
const CELL_W = 460;
const CELL_H = 340;

const lib = await loadLibrary();
const ids = [...lib.assets.keys()].filter((i) => i.startsWith("wb6-")).sort();
console.log("wb6 assets:", ids.join(", "));

const cells = ids.map((id) => {
  const a = lib.assets.get(id);
  if (!a) throw new Error(`missing asset ${id}`);
  const s = Math.min((CELL_W - 20) / a.viewBox.w, (CELL_H - 34) / a.viewBox.h);
  const w = a.viewBox.w * s, h = a.viewBox.h * s;
  const label = id;
  return `<div class="cell"><div class="lbl">${label}</div><svg viewBox="0 0 ${a.viewBox.w} ${a.viewBox.h}" width="${w}" height="${h}">${a.svg}</svg></div>`;
});

const rows = Math.ceil(cells.length / COLS);
const html = `<!doctype html><html><head><style>
body { margin: 0; background: #f6f5f2; font-family: sans-serif; }
.grid { display: grid; grid-template-columns: repeat(${COLS}, ${CELL_W}px); }
.cell { width: ${CELL_W}px; height: ${CELL_H}px; border: 1px solid #ddd; background: #ffffff; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.lbl { font-size: 12px; color: #1d3557; padding-bottom: 6px; }
</style></head><body><div class="grid">${cells.join("")}</div></body></html>`;

fs.writeFileSync("/tmp/wb6-sheet.html", html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: COLS * CELL_W, height: rows * CELL_H } });
await page.goto("file:///tmp/wb6-sheet.html");
await page.screenshot({ path: "/tmp/wb6-sheet.png" });
await browser.close();
console.log("sheet written: /tmp/wb6-sheet.png");
