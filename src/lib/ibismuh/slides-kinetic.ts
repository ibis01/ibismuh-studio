// S153 — the KINETIC SLIDES ENGINE: the keynote deck stops being "designed
// stills + camera" and becomes what the picker always promised — a kinetic-
// typography render. Every slide animates per frame through the SAME laws
// the other engines ride:
//
//   PURE FRAME TRUTH  slideFrameAt(spec, tMs, durMs, camera) → the frame
//                     state (word stagger, accent pop, counter count-up,
//                     bar growth, row enters, camera scale) — deterministic,
//                     no fs, no DOM, no clock, no randomness (the S64 law).
//   ONE APPLIER       APPLY_SLIDE_FRAME_FN — the page-side function the
//                     renderer evaluates per frame (the graphics/rig shape:
//                     one compose, one applier, two callers — the editor
//                     seam when the studio wants scrubbing later).
//   THE SEAT          the clip is VIDEO-ONLY (the rig-clip law): buildSegment
//                     owns the mix — narration, SFX, ambience, music, the
//                     loudness chain all ride the story segment's audio graph
//                     unchanged. Transitions, the stitch, QC and loudnorm
//                     never learn the clip is animated.
//   THE CLOCK         the clip renders at min(fps, 30) (the D3 shared
//                     timebase — a 60fps program's clips render at 30 and
//                     the segment's -r resample carries them); frames come
//                     from frameCountOf — ONE clock derivation.
//   THE CACHE         the i2v/rig clip-cache shape upgraded: a sha256
//                     sidecar over EVERY input (spec bytes, duration, fps,
//                     brand, camera plan, art file stat) — a mismatch
//                     re-renders, the cache never lies.
//   THE BUDGET        SLIDES_KINETIC_FRAME_BUDGET per scene clip (the engine
//                     wall, 25,920 frames) — the caller checks the DECK total
//                     before the pass and falls back to the static deck with
//                     a visible note when the program would exceed it.
//   THE FALLBACK      every failure is HONEST and non-fatal: a scene whose
//                     clip fails answers null and that scene plays the
//                     proven static deck + zoompan (the S153-era path,
//                     byte-identical); the caller reports the degradation in
//                     the progress feed and the liveliness ledger. Cancellation
//                     is the one error that is NEVER swallowed (a cancel must
//                     abort the render, not degrade it — detected by the
//                     error's name to keep this module leaf-clean of the jobs
//                     import cycle).
//
// SECURITY POSTURE (whiteboard/graphics/rig parity): the composed HTML is the
// composer's own output (esc() at every interpolation); chromium launches
// with ALL network routes aborted; the page mounts via setContent — the
// photo art and the brand logo ride as data URIs, so the page needs NO
// network and NO file navigation (an aborted route can never break a
// navigation — the graphics engine's exact shape); per-scene context
// recycling hands chromium's memory back (the S75 E10 receipt).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { WB_CHROMIUM_LAUNCH_ARGS } from "./render-kernel/chromium";
import { runProcess } from "./proc";
import {assertPhotoSignalPlan,photoSignalActive,type PhotoSignalPlan} from "./authored-photo-signal";
import {photoSignalDomExpression,type PhotoSignalGeometry} from "./authored-photo-signal-dom";
import {guidedFlowFrameAt,planGuidedFlow,type GuidedFlowPlan,type GuidedFlowFrame} from "./authored-guided-flow-plan";
import { storyCaptionLayout } from "./story-caption-style";
import { frameCountOf } from "./anim/clock";
import { authoredSlideGeometry, AUTHORED_LANDSCAPE_LAYOUT_VERSION, AUTHORED_IMAGE_LAYOUT_VERSION, AUTHORED_CAPTION_LAYOUT_VERSION, slideHtml, assertDiagramFocusProof, assertPhotoEditorialProof, assertGuidedFlowProof, type PhotoEditorialProof, type DiagramFocusProof, type AuthoredSlideAspect, type AuthoredSlideImagePresentation, type SlideBrand, type SlideSpec } from "./slides";

// ---------------------------------------------------------------------------
// The motion model — timings are receipts to tune; the NAMES are the contract.
// ---------------------------------------------------------------------------

/** The v1 kinetic semantics — ONE source, cited by the pins. */
export const SLIDE_KINETIC_SEMANTICS = {
  /** badge enter (ms) — fade + rise. */
  badgeDurMs: 480,
  badgeDyPx: 40,
  /** headline words: first delay, per-word stagger, per-word duration. */
  wordStartMs: 140,
  wordStaggerMs: 90,
  wordDurMs: 420,
  wordDyPx: 34,
  /** the accent word's pop (ease-out-back overshoot). */
  accentPopFrom: 0.86,
  accentPopDurMs: 520,
  /** focal element / rows enter. */
  focalStartMs: 380,
  focalDyPx: 44,
  rowStaggerMs: 110,
  rowDurMs: 520,
  /** counter count-up. */
  counterStartMs: 420,
  counterDurMs: 1200,
  /** bars growth. */
  barStartMs: 420,
  barStaggerMs: 160,
  barDurMs: 900,
  /** footer + source fade. */
  footerStartMs: 650,
  footerDurMs: 480,
  /** the photo settle (a Ken Burns-lite inside the card). */
  photoSettleDurMs: 1400,
  photoSettleFrom: 1.05,
} as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const easeOutCubic = (p: number): number => 1 - Math.pow(1 - p, 3);

/** The pop's overshoot (ease-out-back, the graphics ease-back shape). */
function easeOutBack(p: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}

const slideEnter = (tMs: number, delayMs: number, durMs: number): number =>
  easeOutCubic(clamp01((tMs - delayMs) / durMs));

const rise = (progress: number, dyPx: number): number => (1 - progress) * dyPx;

// ---------------------------------------------------------------------------
// The camera — the SAME endpoints slideMotionPlan gives the zoompan path
// (gentle push/pull, the rehook punch, motion-off holds), evaluated here as
// a CSS scale about center. One camera model, two executors.
// ---------------------------------------------------------------------------

export type SlideCameraKind = "push" | "pull" | "punch" | "hold";

/** The camera plan for one kinetic slide — mirrors slideMotionPlan's
 *  decisions exactly (rehook → punch; every third beat breathes the other
 *  way; motion off → hold). */
export function kineticCameraKind(
  scene: { rehook?: boolean | null; index: number },
  settings: { mode?: string | null; intensity?: number | null } | null
): SlideCameraKind {
  if (!settings || settings.mode === "off") return "hold";
  if (scene.rehook) return "punch";
  return scene.index % 3 === 0 ? "pull" : "push";
}

/** The camera amplitude — the same lever slideMotionPlan pulls. */
export function kineticCameraAmp(
  settings: { mode?: string | null; intensity?: number | null } | null
): number {
  if (!settings || settings.mode === "off") return 0;
  return Math.min(0.06, Math.max(0.02, ((settings.intensity ?? 10) / 100) * 0.5));
}

/** The camera scale at scene-local progress t01 (0..1) — the SAME endpoints
 *  the zoompan executor uses (punch = amp × 1.4), so the animated deck and
 *  the static fallback feel like the same format. Pure. */
export function kineticCameraScale(t01: number, kind: SlideCameraKind, amp: number): number {
  switch (kind) {
    case "hold":
      return 1;
    case "pull":
      return 1 + amp - amp * clamp01(t01);
    case "punch":
      return 1 + amp * 1.4 * clamp01(t01);
    case "push":
    default:
      return 1 + amp * clamp01(t01);
  }
}

// ---------------------------------------------------------------------------
// The counter — parse once, format deterministically (no locale arithmetic).
// ---------------------------------------------------------------------------

export interface CounterShape {
  sign: number;
  prefix: string;
  value: number;
  decimals: number;
  suffix: string;
}

/** Parse the spec's number text ("27.4", "29,239,000,000", "$2,599", "-12%")
 *  into an animatable shape — null when the text is not a clean number (the
 *  counter then holds the literal text, honest and static). */
export function parseCounterValue(raw: string): CounterShape | null {
  const m = /^([-+]?)([$€£]?)([\d.,]+)([%×xX]?)$/.exec(raw.trim());
  if (!m) return null;
  const [, sign, prefix, digits, suffix] = m;
  const decimals = digits.includes(".") ? (digits.split(".")[1]?.length ?? 0) : 0;
  const value = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  return { sign: sign === "-" ? -1 : 1, prefix, value, decimals, suffix };
}

/** The deterministic grouped format ("29,239,000,000", never locale math). */
export function formatCounterValue(c: CounterShape, value: number): string {
  const neg = value < 0 || (value === 0 && c.sign < 0);
  const fixed = Math.abs(value).toFixed(c.decimals);
  const [int, dec] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${c.prefix}${grouped}${dec ? `.${dec}` : ""}${c.suffix}`;
}

// ---------------------------------------------------------------------------
// The pure frame truth
// ---------------------------------------------------------------------------

export interface SlideWordFrame {
  opacity: number;
  dy: number;
  scale: number;
}

export interface SlideRowFrame {
  opacity: number;
  dy: number;
}

export interface SlideFrameState {
  /** the CSS camera scale (1 = none). */
  cameraScale: number;
  badge: SlideRowFrame | null;
  words: SlideWordFrame[];
  /** the focal root(s) — shared enter state (opacity, dy, settle scale). */
  focalOpacity: number;
  focalDy: number;
  focalScale: number;
  /** counter layout: the formatted value at t (null = hold the literal). */
  counterText: string | null;
  /** bars: per-row fill progress 0..1. */
  barProgress: number[];
  /** card lines / steps rows. */
  rowStates: SlideRowFrame[];
  footerOpacity: number;
  sourceOpacity: number;
  guidedFlow?:GuidedFlowFrame;
  photoSignalActive?:boolean;
}

/** The ONE frame rule: (spec, tMs, scene duration, camera) → frame state.
 *  Pure — same input → byte-identical output (the sweep-hash pin). */
/** Authored comparison values must determine the final widths. This is a
 * strict opt-in law; legacy generated decks retain their historical animation. */
export function authoredBarWeights(spec: SlideSpec): number[] {
  if (spec.layout !== "bars") return [];
  const positiveDecimal = (s: unknown): number => {
    if (typeof s !== "string" || s.length > 14 || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) throw new Error("Invalid authored bar value");
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0) throw new Error("Invalid authored bar value");
    return n;
  };
  if (spec.bars.length < 2 || spec.bars.length > 4) throw new Error("Invalid authored bar count");
  const values = spec.bars.map(row => positiveDecimal(row.valueText));
  const maximum = Math.max(...values);
  if (positiveDecimal(spec.number) !== maximum) throw new Error("Authored bar maximum value mismatch");
  return values.map((value,i) => {
    const expected = value / maximum;
    const supplied = spec.bars[i].weight;
    if (expected < 0.04 || !Number.isFinite(supplied) || supplied < 0.04 || supplied > 1 || Math.abs(supplied - expected) > 0.000001) throw new Error("Invalid authored bar width");
    return expected;
  });
}

export function slideFrameAt(
  spec: SlideSpec,
  tMs: number,
  durationMs: number,
  camera: { kind: SlideCameraKind; amp: number },
  strictAuthored = false
): SlideFrameState {
  const t = Math.max(0, tMs);

  // Camera across the scene's own clock.
  const cameraScale = kineticCameraScale(
    durationMs > 0 ? clamp01(t / durationMs) : 1,
    camera.kind,
    camera.amp
  );

  // Headline word stagger (the accent word pops with ease-back on its own
  // slot).
  const words = spec.headline.split(/\s+/).filter(Boolean);
  const accentLower = spec.accentWord?.toLowerCase() ?? null;
  let accentTaken = false;
  const wordFrames: SlideWordFrame[] = words.map((w, i) => {
    const delay = SLIDE_KINETIC_SEMANTICS.wordStartMs + i * SLIDE_KINETIC_SEMANTICS.wordStaggerMs;
    const p = slideEnter(t, delay, SLIDE_KINETIC_SEMANTICS.wordDurMs);
    let scale = 1;
    const isAccent = accentLower !== null && !accentTaken && w.toLowerCase() === accentLower;
    if (isAccent) {
      accentTaken = true;
      const pp = easeOutBack(clamp01((t - delay) / SLIDE_KINETIC_SEMANTICS.accentPopDurMs));
      scale =
        SLIDE_KINETIC_SEMANTICS.accentPopFrom +
        (1 - SLIDE_KINETIC_SEMANTICS.accentPopFrom) * pp;
    }
    return { opacity: p, dy: rise(p, SLIDE_KINETIC_SEMANTICS.wordDyPx), scale };
  });

  const badgeFrame = spec.badge
    ? {
        opacity: slideEnter(t, 0, SLIDE_KINETIC_SEMANTICS.badgeDurMs),
        dy: rise(
          slideEnter(t, 0, SLIDE_KINETIC_SEMANTICS.badgeDurMs),
          SLIDE_KINETIC_SEMANTICS.badgeDyPx
        ),
      }
    : null;

  const focalP = slideEnter(t, SLIDE_KINETIC_SEMANTICS.focalStartMs, SLIDE_KINETIC_SEMANTICS.rowDurMs);
  const focalOpacity = focalP;
  const focalDy = rise(focalP, SLIDE_KINETIC_SEMANTICS.focalDyPx);
  const focalScale =
    spec.layout === "photo"
      ? SLIDE_KINETIC_SEMANTICS.photoSettleFrom -
        (SLIDE_KINETIC_SEMANTICS.photoSettleFrom - 1) *
          easeOutCubic(clamp01(t / SLIDE_KINETIC_SEMANTICS.photoSettleDurMs))
      : 1;

  // The counter counts UP (0 → the spec's value) inside the focal window;
  // an unparseable number holds the literal text (honest static).
  let counterText: string | null = null;
  if ((spec.layout === "counter" || spec.layout === "bars") && spec.number) {
    const shape = parseCounterValue(spec.number);
    if (shape) {
      const p = easeOutCubic(
        clamp01((t - SLIDE_KINETIC_SEMANTICS.counterStartMs) / SLIDE_KINETIC_SEMANTICS.counterDurMs)
      );
      counterText = formatCounterValue(shape, shape.value * p);
    }
  }

  const authoredWeights = strictAuthored && spec.layout === "bars" ? authoredBarWeights(spec) : null;
  const barProgress = spec.bars.map((_, bi) =>
    easeOutCubic(
      clamp01(
        (t - SLIDE_KINETIC_SEMANTICS.barStartMs - bi * SLIDE_KINETIC_SEMANTICS.barStaggerMs) /
          SLIDE_KINETIC_SEMANTICS.barDurMs
      )
    ) * (authoredWeights?.[bi] ?? 1)
  );

  const rowCount =
    spec.layout === "card"
      ? spec.cardLines.length
      : spec.layout === "steps"
        ? spec.steps.length
        : 0;
  const rowStates: SlideRowFrame[] = Array.from({ length: rowCount }, (_, ri) => {
    const p = slideEnter(
      t,
      SLIDE_KINETIC_SEMANTICS.focalStartMs + (ri + 1) * SLIDE_KINETIC_SEMANTICS.rowStaggerMs,
      SLIDE_KINETIC_SEMANTICS.rowDurMs
    );
    return { opacity: p, dy: rise(p, SLIDE_KINETIC_SEMANTICS.focalDyPx) };
  });

  return {
    cameraScale,
    badge: badgeFrame,
    words: wordFrames,
    focalOpacity,
    focalDy,
    focalScale,
    counterText,
    barProgress,
    rowStates,
    footerOpacity: spec.footer
      ? slideEnter(t, SLIDE_KINETIC_SEMANTICS.footerStartMs, SLIDE_KINETIC_SEMANTICS.footerDurMs)
      : 1,
    sourceOpacity: spec.source
      ? slideEnter(t, SLIDE_KINETIC_SEMANTICS.footerStartMs, SLIDE_KINETIC_SEMANTICS.footerDurMs)
      : 1,
  };
}

/** Deterministic sweep hash — two runs of the same doc MUST produce the
 *  same hash (the graphics determinism law, mirrored). */
export function slideKineticSweepHash(spec: SlideSpec, durationMs: number, camera: { kind: SlideCameraKind; amp: number }): string {
  const { createHash } = crypto;
  const parts: string[] = [];
  const total = Math.max(1, Math.floor(durationMs));
  const stepMs = Math.max(60, Math.ceil(total / 400));
  for (let t = 0; t <= total; t += stepMs) {
    parts.push(JSON.stringify(slideFrameAt(spec, t, durationMs, camera)));
  }
  return createHash("sha256").update(parts.join("\n")).digest("hex");
}

// ---------------------------------------------------------------------------
// The ONE applier — page-side, evaluated per frame (the graphics evaluate
// law: the payload string is JSON.stringify'd INTO the call; the node list
// is computed once per page).
// ---------------------------------------------------------------------------

// Keep browser-realm functions as literal JavaScript, like APPLY_SLIDE_FRAME_FN.
// tsx/esbuild keepNames injects module-local __name into nested arrow functions
// when a TypeScript callback is serialized by Playwright; the page has no such helper.
export const PHOTO_EDITORIAL_GEOMETRY_FN = `
function photoEditorialGeometry({width,height,role,captionBandTop}) {
                const img=document.querySelector(".photo-card img"),card=document.querySelector(".photo-card"),title=document.querySelector(".headline"),stage=document.querySelector(".stage");if(!img||!card||!title||!stage||!img.naturalWidth||!img.naturalHeight)throw Error("Missing editorial visual geometry");
                const b=img.getBoundingClientRect(),c=card.getBoundingClientRect(),t=title.getBoundingClientRect(),g=stage.getBoundingClientRect(),ratio=img.naturalWidth/img.naturalHeight;
                const bitmapWidth=Math.min(b.width,b.height*ratio),bitmapHeight=bitmapWidth/ratio,top=b.top+(b.height-bitmapHeight)/2,left=b.left+(b.width-bitmapWidth)/2;
                const textRange=document.createRange();textRange.selectNodeContents(title);const lines=Array.from(textRange.getClientRects()).filter(r=>r.width>0&&r.height>0);
                const right=left+bitmapWidth,bottom=top+bitmapHeight,portrait=role==="portrait-detail-v1";
                const feature=role==="portrait-feature-v2"||role==="landscape-feature-v2";
                const titleGap=feature?left-Math.max(t.right,...lines.map(r=>r.right)):portrait?Math.min(t.left,...lines.map(r=>r.left))-right:top-Math.max(t.bottom,...lines.map(r=>r.bottom));
                const captioned=captionBandTop!=null,visualBottom=captioned?captionBandTop-12:height;
                const contains=(r)=>r.left>=0&&r.top>=0&&r.right<=width&&r.bottom<=visualBottom;
                const cs=getComputedStyle(card),bs=getComputedStyle(document.body),ts=getComputedStyle(title),ss=getComputedStyle(stage);
                const scale=cs.transform==="none"?1:new DOMMatrixReadOnly(cs.transform).a;
                const expectedBackground=captioned?"rgb(247, 247, 248)":"rgb(16, 31, 56)",expectedInk=feature?"rgb(243, 248, 255)":captioned?"rgb(16, 31, 56)":"rgb(241, 247, 255)";
                const applied=(feature||role==="portrait-detail-v1"||role==="landscape-detail-v1")&&document.body.dataset.photoEditorial===role&&document.body.dataset.authoredImage==="v3"&&document.body.dataset.aspect==="16:9"&&document.body.dataset.layout==="photo"&&bs.backgroundColor===expectedBackground&&bs.backgroundImage==="none"&&bs.color===(feature?"rgb(16, 31, 56)":expectedInk)&&bs.transform==="none"&&ts.color===expectedInk&&ts.transform==="none"&&(captioned?document.body.dataset.authoredCaptions==="v5":!document.body.dataset.authoredCaptions)&&cs.width===(feature?(role==="portrait-feature-v2"?"640px":"1216px"):portrait?(captioned?"600px":"710px"):(captioned?"1200px":"1360px"))&&cs.height===(feature?"720px":portrait?(captioned?"700px":"924px"):(captioned?"640px":"864px"))&&ss.display===(feature||portrait?"grid":"flex")&&(!feature||(captioned&&ss.backgroundColor==="rgb(13, 26, 45)"&&ts.borderLeftColor==="rgb(255, 177, 91)"&&ts.borderLeftWidth==="12px"&&ts.textAlign==="left"))&&cs.padding==="0px"&&cs.backgroundColor==="rgba(0, 0, 0, 0)"&&!document.querySelector(".source,.badge,.footer")&&Array.from(title.querySelectorAll("[data-w]")).every(el=>getComputedStyle(el).color===expectedInk&&getComputedStyle(el).transform==="none");
                const rgbLuma=(r,g,b)=>{const lin=(x)=>{x/=255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;};return 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b);};
                const contrast=feature?(rgbLuma(243,248,255)+0.05)/(rgbLuma(13,26,45)+0.05):((captioned?rgbLuma(247,247,248):rgbLuma(241,247,255))+0.05)/(rgbLuma(16,31,56)+0.05);
                const contained=applied&&getComputedStyle(img).objectFit==="contain"&&getComputedStyle(img).objectPosition==="50% 50%"&&contains({left,right,top,bottom})&&contains(c)&&contains(t)&&lines.length>0&&lines.every(contains)&&left>=c.left-0.1&&right<=c.right+0.1&&top>=c.top-0.1&&bottom<=c.bottom+0.1&&left>=g.left&&right<=g.right&&top>=g.top&&bottom<=g.bottom&&title.scrollWidth<=title.clientWidth+1;
                return {role,bitmapArea:bitmapWidth*bitmapHeight,bitmapWidth,bitmapHeight,titleGap,contained,titleRect:[t.left,t.top,t.right,t.bottom],scale,opacity:Number(cs.opacity),contrast,...(captioned?{maxContentBottom:Math.max(c.bottom,t.bottom,...lines.map(r=>r.bottom)),captionBandTop}:{})};

}
`;
export function photoEditorialGeometryExpression(input:{width:number;height:number;role:PhotoEditorialProof;captionBandTop?:number|null}):string {
  return `(${PHOTO_EDITORIAL_GEOMETRY_FN})(${JSON.stringify(input)})`;
}
// Literal browser-realm function, as for the existing photo geometry test.
// Do not serialize TypeScript callbacks containing tsx's module-local __name.
export const GUIDED_FLOW_GEOMETRY_FN=`
function guidedFlowGeometry({bandTop,states}) {
                const title=document.querySelector(".headline"),nodes=Array.from(document.querySelectorAll("[data-flow-node]")),arrows=Array.from(document.querySelectorAll(".guided-flow-arrow"));
                if(!title||bandTop===null||nodes.length!==states.length||arrows.length!==nodes.length-1)return false;
                const bounds=(el)=>{const b=el.getBoundingClientRect();return b.left>=0&&b.top>=0&&b.right<=1920&&b.bottom<=bandTop-12&&b.width>0&&b.height>0&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1;};
                const t=title.getBoundingClientRect();
                return bounds(title)&&nodes.every((n,i)=>{
                  const b=n.getBoundingClientRect(),label=n.querySelector(".guided-flow-label"),status=n.querySelector(".guided-flow-status"),number=n.querySelector(".guided-flow-number");
                  return !!label&&!!status&&!!number&&bounds(n)&&bounds(label)&&bounds(status)&&bounds(number)&&parseFloat(getComputedStyle(label).fontSize)>=48&&b.top>=t.bottom+12&&n.dataset.state===states[i]&&status.textContent===(states[i]==="active"?"Now":states[i]==="complete"?"Done":"Next")&&[label,status,number].every(el=>{const r=el.getBoundingClientRect();return r.left>=b.left&&r.right<=b.right&&r.top>=b.top&&r.bottom<=b.bottom;})&&(!i||nodes[i-1].getBoundingClientRect().right<b.left);
                })&&arrows.every((a,i)=>bounds(a)&&a.getBoundingClientRect().left>=nodes[i].getBoundingClientRect().right&&a.getBoundingClientRect().right<=nodes[i+1].getBoundingClientRect().left);

}
`;
export function guidedFlowGeometryExpression(input:{bandTop:number|null;states:GuidedFlowFrame["states"]}):string {
 return `(${GUIDED_FLOW_GEOMETRY_FN})(${JSON.stringify(input)})`;
}

export const APPLY_SLIDE_FRAME_FN = `
function __slideApply(payload) {
  if (!window.__slideNodes) {
    window.__slideNodes = {
      words: Array.prototype.slice.call(document.querySelectorAll('[data-w]')),
      badge: document.querySelector('[data-k="badge"]'),
      focals: Array.prototype.slice.call(document.querySelectorAll('[data-k="focal"]')),
      counterValue: document.querySelector('[data-k="counter-value"]'),
      bars: Array.prototype.slice.call(document.querySelectorAll('[data-k="bar"]')),
      rows: Array.prototype.slice.call(document.querySelectorAll('[data-k="row"]')),
      footer: document.querySelector('[data-k="footer"]'),
      source: document.querySelector('[data-k="source"]')
    };
  }
  const n = window.__slideNodes;
  document.body.style.transform = payload.cameraScale !== 1 ? 'scale(' + payload.cameraScale + ')' : '';
  if (n.badge) {
    n.badge.style.opacity = payload.badge ? String(payload.badge.opacity) : '';
    n.badge.style.transform = payload.badge && payload.badge.dy ? 'translateY(' + payload.badge.dy + 'px)' : '';
  }
  for (let i = 0; i < payload.words.length; i++) {
    const el = n.words[i];
    if (!el) continue;
    const w = payload.words[i];
    el.style.opacity = String(w.opacity);
    const t = [];
    if (w.dy) t.push('translateY(' + w.dy + 'px)');
    if (w.scale !== 1) t.push('scale(' + w.scale + ')');
    el.style.transform = t.join(' ');
  }
  for (let i = 0; i < n.focals.length; i++) {
    const el = n.focals[i];
    el.style.opacity = String(payload.focalOpacity);
    const t = [];
    if (payload.focalDy) t.push('translateY(' + payload.focalDy + 'px)');
    if (payload.focalScale !== 1) t.push('scale(' + payload.focalScale + ')');
    el.style.transform = t.join(' ');
  }
  if (n.counterValue && payload.counterText !== null && payload.counterText !== undefined) {
    n.counterValue.textContent = payload.counterText;
  }
  for (let i = 0; i < payload.barProgress.length; i++) {
    const el = n.bars[i];
    if (el) el.style.width = (payload.barProgress[i] * 100).toFixed(2) + '%';
  }
  for (let i = 0; i < payload.rowStates.length; i++) {
    const el = n.rows[i];
    if (!el) continue;
    const r = payload.rowStates[i];
    el.style.opacity = String(r.opacity);
    el.style.transform = r.dy ? 'translateY(' + r.dy + 'px)' : '';
  }
  if(payload.guidedFlow){
    const nodes=Array.from(document.querySelectorAll('[data-flow-node]'));
    if(nodes.length!==payload.guidedFlow.states.length)throw Error('Guided flow node count differs');
    nodes.forEach((node,i)=>{const state=payload.guidedFlow.states[i];node.dataset.state=state;const status=node.querySelector('.guided-flow-status');status.textContent=state==='active'?'Now':state==='complete'?'Done':'Next';});
  }
  if (n.footer) n.footer.style.opacity = String(payload.footerOpacity);
  if (n.source) n.source.style.opacity = String(payload.sourceOpacity);
  return true;
}
`;

// ---------------------------------------------------------------------------
// The clip renderer — ONE browser for the deck, per-scene contexts, the
// rig-clip encode law (video-only, -t bounded, yuv420p).
// ---------------------------------------------------------------------------

const SLIDE_OUT_W = 1080;
const SLIDE_OUT_H = 1920;
/** 1.5× supersample — the zoompan path's own work-canvas ratio (1620×2880),
 *  so the animated deck's text is as crisp as the still deck's. */
const SLIDE_KINETIC_SCALE = 1.5;

export const SLIDES_KINETIC_FRAME_BUDGET = 25_920; // the engine wall (18 min @24)

export const SLIDE_KINETIC_CLIP_FLOOR = 10_000;

/** The per-scene encode args — video-only (the buildSegment audio graph owns
 *  the mix), frames supersampled to 1620×2880 then lanczos'd to the deck's
 *  1080×1920. Exported for the unit pins — the arg list IS the contract. */
export function slideKineticEncodeArgs(input: {
  framesDir: string;
  fps: number;
  durSec: number;
  sceneFile: string;
  strictAuthored?: boolean;
  aspect?: AuthoredSlideAspect;
}): string[] {
  const {width,height}=authoredSlideGeometry(input.aspect);
  if (input.aspect === "16:9" && !input.strictAuthored) throw new Error("Landscape slide encoding requires authored mode");
  return [
    "-y",
    "-framerate", String(input.fps),
    "-i", path.join(input.framesDir, "f%05d.jpg"),
    "-filter_complex",
    input.strictAuthored
      ? `[0:v]scale=${width}:${height}:flags=lanczos:out_range=tv:out_color_matrix=bt709,format=yuv420p,setsar=1[v]`
      : `[0:v]scale=${SLIDE_OUT_W}:${SLIDE_OUT_H}:flags=lanczos,format=yuv420p[v]`,
    "-map", "[v]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "19",
    ...(input.strictAuthored ? ["-color_range", "tv", "-colorspace", "bt709"] : []),
    "-t", input.durSec.toFixed(3),
    input.sceneFile,
  ];
}

export interface KineticClipItem {
  scene: { index: number; rehook?: boolean | null };
  spec: SlideSpec;
  /** The DELIVERED scene duration in ms (the WAV-derived clock the segment
   *  will be cut on — the clip matches it exactly). */
  durationMs: number;
  /** The photo layout's art path (file:// URL) — null when unused. */
  imageUrl?: string | null;
  /** Immutable private copied bytes, only the explicit V3 authored path. */
  authoredImage?: AuthoredSlideImagePresentation & {sha256:string};
  /** Internal proof only; no persisted authoring caller. */
  diagramFocus?:DiagramFocusProof;
  photoEditorial?:PhotoEditorialProof;
  /** Isolated renderer proof. Production callers must derive this from approved samples. */
  guidedFlow?:GuidedFlowPlan;
  /** Internal opt-in proof, never accepted from a route or legacy deck. */
  photoSignal?:PhotoSignalPlan;
}

/** Internal diagnostics only, not an editor or API setting. Raw hashes are
 * recorded only by explicitly requesting a receipt (the bounded benchmark). */
export interface AuthoredRasterReceipt {
  sceneIndex:number;
  frames:number;
  screenshots:number;
  reusedFrames:number;
  rasterMs:number;
  encodeMs:number;
  frameSha256:string[];
  stateSha256:string[];
}
/** Conservative still-image proof for caching. Any unknown source, animated
 * PNG/WebP container marker or GIF/SVG disables reuse; visual rendering itself
 * stays on its existing path. Verified authored image bytes already passed
 * the adapter's full decode and SHA check. False positives only cost time. */
export function authoredRasterSourceIsStatic(imageDataUri:string|null, hasVerifiedImage:boolean, hasLogo:boolean):boolean {
  if(hasLogo)return false;
  if(!imageDataUri)return !hasVerifiedImage;
  if(!hasVerifiedImage)return false;
  const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(imageDataUri);
  if(!m)return false;
  const bytes=Buffer.from(m[2],"base64");
  if(m[1]==="png")return bytes.length>8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&!bytes.includes(Buffer.from("acTL"))&&!bytes.includes(Buffer.from("fcTL"))&&!bytes.includes(Buffer.from("fdAT"));
  if(m[1]==="webp")return bytes.length>12&&bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WEBP"&&!bytes.includes(Buffer.from("ANIM"))&&!bytes.includes(Buffer.from("ANMF"));
  return bytes.length>4&&bytes[0]===0xff&&bytes[1]===0xd8;
}
/** Same private frame directory only. The hard link/copy retains the exact
 * prior JPEG bytes at the next frame filename; no interpolated or skipped
 * video frame. Unexpected errors fail the strict authored render. */
function reuseAuthoredRaster(previous:string,next:string):void {
  try {fs.linkSync(/*turbopackIgnore: true*/ previous,/*turbopackIgnore: true*/ next);}
  catch(err){
    const code=(err as NodeJS.ErrnoException).code;
    if(!code||!["EXDEV","EPERM","EOPNOTSUPP","ENOTSUP","EMLINK"].includes(code))throw err;
    fs.copyFileSync(/*turbopackIgnore: true*/ previous,/*turbopackIgnore: true*/ next,fs.constants.COPYFILE_EXCL);
  }
}

export interface DiagramGeometryFrame {sceneIndex:number;frame:number;bitmapWidth:number;bitmapHeight:number;bitmapArea:number;opacity:number;titleGap:number;contained:boolean;focusRecipeApplied:boolean;}
export interface PhotoEditorialGeometryFrame {sceneIndex:number;frame:number;role:PhotoEditorialProof;bitmapArea:number;bitmapWidth:number;bitmapHeight:number;titleGap:number;contained:boolean;titleRect:number[];scale:number;opacity:number;contrast:number;maxContentBottom?:number;captionBandTop?:number;}
export interface RenderKineticClipsOptions {
  outDir: string;
  brand?: SlideBrand | null;
  /** The Smart Motion settings — the camera plan is decided PER SCENE from
   *  them (kineticCameraKind: the slideMotionPlan decisions verbatim). */
  motion: { mode?: string | null; intensity?: number | null } | null;
  fps: number;
  force?: boolean;
  /** Authored visual-only callers fail closed rather than use legacy fallback. */
  strictAuthored?: boolean;
  aspect?: AuthoredSlideAspect;
  authoredCaptions?:boolean;
  /** Explicit internal benchmark opt-out; production strict authored defaults on. */
  disableExactAuthoredRasterReuse?: boolean;
  onAuthoredRasterReceipt?: (receipt:AuthoredRasterReceipt)=>void;
  onDiagramGeometry?: (receipt:DiagramGeometryFrame)=>void;
  onPhotoEditorialGeometry?: (receipt:PhotoEditorialGeometryFrame)=>void;
  onGuidedFlowGeometry?: (sceneIndex:number,frame:number)=>void;
  onPhotoSignalGeometry?: (sceneIndex:number,frame:number,geometry:PhotoSignalGeometry)=>void;
  checkCancelled?: () => Promise<void>;
  onProgress?: (done: number, total: number, label: string) => void;
}

/** The cache hash — deterministic over EVERY render input. Pure. */
export function kineticClipHash(item: KineticClipItem, opts: RenderKineticClipsOptions): string {
  const stat = (p: string | null | undefined): { size: number; mtimeMs: number } | null => {
    if (!p) return null;
    try {
      const s = fs.statSync(p);
      return { size: s.size, mtimeMs: s.mtimeMs };
    } catch {
      return null;
    }
  };
  if(item.diagramFocus!==undefined){
    if(!opts.strictAuthored||opts.fps!==30||kineticCameraKind(item.scene,opts.motion)!=="hold"||kineticCameraAmp(opts.motion)!==0||!item.imageUrl)throw new Error("Invalid internal diagram focus clip");
    assertDiagramFocusProof(item.diagramFocus,item.spec,opts.aspect??"9:16",item.authoredImage,!!opts.authoredCaptions,opts.brand);
  }
  if(item.photoEditorial!==undefined){
    if(item.diagramFocus!==undefined||!opts.strictAuthored||opts.fps!==30||kineticCameraKind(item.scene,opts.motion)!=="hold"||kineticCameraAmp(opts.motion)!==0||!item.imageUrl||!Number.isInteger(item.durationMs)||item.durationMs%1000!==0||item.durationMs<(opts.authoredCaptions?6000:2000)||item.durationMs>(opts.authoredCaptions?12000:8000))throw Error("Invalid private editorial photo clip");
    assertPhotoEditorialProof(item.photoEditorial,item.spec,opts.aspect??"9:16",item.authoredImage,!!opts.authoredCaptions,opts.brand);
  }
  if(item.photoSignal){
    if(!item.authoredImage||(item.photoEditorial!=="landscape-detail-v1"&&item.photoEditorial!=="landscape-feature-v2")||!opts.strictAuthored||!opts.authoredCaptions||opts.aspect!=="16:9"||opts.fps!==30||opts.motion||item.diagramFocus||item.guidedFlow||opts.brand||!opts.force)throw Error("Invalid private source photo signal clip");
    assertPhotoSignalPlan(item.photoSignal,item.authoredImage.sha256,item.durationMs);
  }
  if(item.guidedFlow){
    const plan=item.guidedFlow;
    if(!opts.strictAuthored||opts.fps!==30||opts.motion||item.authoredImage||item.imageUrl||item.photoEditorial||item.diagramFocus||plan.durationMs!==item.durationMs)throw Error("Invalid internal guided-flow clip");
    assertGuidedFlowProof(item.spec,opts.aspect??"9:16",!!opts.authoredCaptions,opts.brand);
    const checked=planGuidedFlow({labels:item.spec.steps.map(s=>s.label),narration:plan.beats.map(b=>b.sentence).join(" "),sentences:plan.beats.map(b=>b.sentence),spans:plan.beats.map(b=>({startMs:b.startMs,endMs:b.endMs})),durationMs:item.durationMs});
    if(!checked.ok||JSON.stringify(checked.plan)!==JSON.stringify(plan))throw Error("Invalid source-bound guided-flow plan");
  }
  const camera = {
    kind: kineticCameraKind(item.scene, opts.motion),
    amp: kineticCameraAmp(opts.motion),
  };
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        version: 1, // the applier/timing contract version — bump re-renders
        spec: item.spec,
        durationMs: item.durationMs,
        camera,
        fps: opts.fps,
        brand: opts.brand ?? null,
        imageUrl: item.imageUrl ?? null,
        imageStat: stat(item.imageUrl ?? null),
        ...(opts.aspect === "16:9" ? {aspect:opts.aspect,landscapeLayoutVersion:AUTHORED_LANDSCAPE_LAYOUT_VERSION,geometry:authoredSlideGeometry(opts.aspect)} : {}),
        ...(item.authoredImage ? {authoredImage:item.authoredImage,authoredImageLayoutVersion:AUTHORED_IMAGE_LAYOUT_VERSION} : {}),
        ...(opts.authoredCaptions?{authoredCaptionLayoutVersion:AUTHORED_CAPTION_LAYOUT_VERSION}:{}),
        ...(item.diagramFocus?{diagramFocus:item.diagramFocus}:{}),
        ...(item.guidedFlow?{guidedFlow:item.guidedFlow,recipe:"guided-flow-v1"}:{}),
        ...(item.photoSignal?{photoSignal:item.photoSignal}:{}),
        ...(item.photoEditorial?{photoEditorial:item.photoEditorial,...(opts.authoredCaptions?{photoEditorialCaptionLayout:"caption-safe-v1"}:{})}:{}),
      })
    )
    .digest("hex");
}

function slideKineticClipPath(videoDirPath: string, sceneIndex: number): string {
  return path.join(videoDirPath, `slide-anim-${String(sceneIndex).padStart(2, "0")}.mp4`);
}

/** File path (or file:// URL) → data URI (null when unreadable) — the
 *  page mounts via setContent with ALL routes aborted, so every image must
 *  ride INSIDE the document (the graphics engine's no-navigation shape). */
async function dataUriFromFile(p: string | null | undefined): Promise<string | null> {
  if (!p) return null;
  const file = p.startsWith("file://") ? p.slice("file://".length) : p;
  try {
    const bytes = fs.readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    const mime =
      ext === ".png" ? "image/png" :
      ext === ".webp" ? "image/webp" :
      ext === ".svg" ? "image/svg+xml" :
      ext === ".gif" ? "image/gif" : "image/jpeg";
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch {
    return null; // unreadable art → the photo layout degrades to its fallback (the composer's law)
  }
}

/** Render the deck's kinetic clips. Per scene: a cache hit answers the clip
 *  path; a miss renders frames + encodes; a FAILURE of one scene answers
 *  null for it (that scene falls back to the static deck — the honest
 *  degradation) EXCEPT cancellation, which propagates (a cancel must abort,
 *  never degrade). A browser-level failure rethrows — the caller notes the
 *  fallback once for the whole deck. */
export async function renderKineticSlideClips(
  videoDirPath: string,
  items: KineticClipItem[],
  opts: RenderKineticClipsOptions
): Promise<(string | null)[]> {
  const geometry=authoredSlideGeometry(opts.aspect);
  const landscape=opts.aspect === "16:9";
  if (landscape && !opts.strictAuthored) throw new Error("Landscape slides require strict authored mode");
  if(opts.authoredCaptions&&!opts.strictAuthored)throw new Error("Caption-safe slides require strict authored mode");
  const captionBandTop=opts.authoredCaptions?storyCaptionLayout(geometry.width,geometry.height).boxY:null;
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true, args: [...WB_CHROMIUM_LAUNCH_ARGS] });
  const out: (string | null)[] = new Array(items.length).fill(null);
  const fps = Math.min(opts.fps, 30); // the D3 shared timebase (the rig law)
  const isCancel = (e: unknown): boolean =>
    e instanceof Error && e.name === "JobCancelledError";
  // The brand's logo rides INSIDE the page too (one read per deck).
  const brandDataUri = await dataUriFromFile(opts.brand?.logoUrl ?? null);
  const brand = brandDataUri && opts.brand ? { ...opts.brand, logoUrl: brandDataUri } : opts.brand;
  try {
    for (const [i, item] of items.entries()) {
      await opts.checkCancelled?.();
      const clipPath = slideKineticClipPath(videoDirPath, item.scene.index);
      const hashPath = `${clipPath}.hash`;
      const hash = kineticClipHash(item, opts);
      opts.onProgress?.(i, items.length, `Animating slide ${i + 1} of ${items.length}`);
      if (
        !opts.force &&
        fs.existsSync(clipPath) &&
        fs.existsSync(hashPath) &&
        fs.readFileSync(hashPath, "utf8").trim() === hash &&
        fs.statSync(clipPath).size > SLIDE_KINETIC_CLIP_FLOOR
      ) {
        out[i] = clipPath;
        continue;
      }
      const frames = frameCountOf(item.durationMs, fps);
      if (frames > SLIDES_KINETIC_FRAME_BUDGET) {
        // One scene past the wall — that scene falls back; the caller's
        // deck-total gate makes this near-impossible (it refuses the pass
        // before chromium launches).
        continue;
      }
      const camera = {
        kind: kineticCameraKind(item.scene, opts.motion),
        amp: kineticCameraAmp(opts.motion),
      };
      const framesDir = path.join(opts.outDir, `slide-anim-${String(item.scene.index).padStart(2, "0")}-frames`);
      try {
        fs.mkdirSync(framesDir, { recursive: true });
        const durSec = frames / fps;
        // The photo art rides as a data URI — setContent + ALL routes
        // aborted (the graphics engine's page shape; a route abort must
        // never be able to break the page's own mounting).
        if(item.authoredImage&&!opts.strictAuthored||opts.strictAuthored&&item.spec.useImage&&!item.authoredImage)throw new Error("Invalid authored image renderer binding");
        const imageDataUri = await dataUriFromFile(item.imageUrl);
        if(item.authoredImage&&!imageDataUri)throw new Error("Verified authored image is unavailable");
        const html = slideHtml(item.spec, imageDataUri, brand ?? null, true, opts.aspect,item.authoredImage,opts.authoredCaptions,item.diagramFocus,item.photoEditorial,!!item.guidedFlow);
        const context = await browser.newContext({
          viewport: geometry,
          deviceScaleFactor: SLIDE_KINETIC_SCALE,
        });
        await context.route("**/*", (route) => route.abort());
        const page = await context.newPage();
        try {
          await page.setContent(html, { waitUntil: "load" });
          await page.waitForTimeout(30); // font shaping settle (the PNG law)
          if (opts.strictAuthored) {
            await page.evaluate(() => document.fonts.ready.then(() => undefined));
            const valid = await page.evaluate((layout) => document.body.dataset.layout === layout, item.spec.layout);
            if (!valid) throw new Error("Authored slide layout fell back");
            if(item.authoredImage){
              const loaded=await page.evaluate(async binding=>{
                const img=document.querySelector<HTMLImageElement>(".photo-card img");if(!img)return false;
                await img.decode();const style=getComputedStyle(img);
                return img.complete&&img.naturalWidth===binding.width&&img.naturalHeight===binding.height&&style.objectFit===binding.fit&&style.objectPosition==="50% 50%"&&img.getBoundingClientRect().width>0&&img.getBoundingClientRect().height>0;
              },item.authoredImage);
              if(!loaded)throw new Error("Verified authored image failed native decode or fit");
            }
          }
          // No approximation, temporal grouping, FPS alteration, persistent
          // cache, or legacy changes. Compare the exact serialized state of
          // consecutive frames in this one private authored scene.
          const canReuse=!!opts.strictAuthored&&!opts.disableExactAuthoredRasterReuse&&authoredRasterSourceIsStatic(imageDataUri,!!item.authoredImage,!!brand?.logoUrl)&&(!item.imageUrl||!!imageDataUri);
          const receipt=opts.strictAuthored&&opts.onAuthoredRasterReceipt?{sceneIndex:item.scene.index,frames,screenshots:0,reusedFrames:0,rasterMs:0,encodeMs:0,frameSha256:[] as string[],stateSha256:[] as string[]}:null;
          let previousState:string|null=null,previousPath:string|null=null,previousSettled=false;
          const rasterStart=performance.now();
          for (let f = 0; f < frames; f++) {
            if (f % 12 === 0) await opts.checkCancelled?.();
            const tMs = (f / fps) * 1000;
            const payload = slideFrameAt(item.spec, tMs, item.durationMs, camera, opts.strictAuthored);
            // The complete single bitmap remains fixed and uncropped. Its
            // normal entrance opacity reveals it, without invented component motion.
            if(item.diagramFocus){payload.focalDy=0;payload.focalScale=1;for(const word of payload.words){word.opacity=1;word.dy=0;word.scale=1;}}
            // Explicit proof-only image reframing: no crop, global camera, title motion or invented object motion.
            if(item.photoEditorial){payload.focalDy=0;payload.focalOpacity=1;payload.focalScale=0.94+0.06*clamp01((f-12)/(Math.min(90,frames-1)-12));for(const word of payload.words){word.opacity=1;word.dy=0;word.scale=1;}}
            if(item.guidedFlow){payload.cameraScale=1;for(const word of payload.words){word.opacity=1;word.dy=0;word.scale=1;}payload.guidedFlow=guidedFlowFrameAt(item.guidedFlow,tMs);}
            if(item.photoSignal)payload.photoSignalActive=photoSignalActive(item.photoSignal,tMs);
            const exactState=JSON.stringify(payload);
            await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${exactState})`);
            if(item.photoSignal){
              const result=await page.evaluate(photoSignalDomExpression(item.photoSignal,!!payload.photoSignalActive,captionBandTop)) as PhotoSignalGeometry|false;
              if(!result||result.active!==payload.photoSignalActive||!result.contained)throw Error("Photo signal visual state or bitmap geometry failed");
              opts.onPhotoSignalGeometry?.(item.scene.index,f,result);
            }
            if(item.authoredImage&&item.spec.layout==="photo"&&(item.diagramFocus||opts.onDiagramGeometry)){
              const receipt=await page.evaluate(({width,height})=>{
                const img=document.querySelector<HTMLImageElement>(".photo-card img"),card=document.querySelector<HTMLElement>(".photo-card"),title=document.querySelector<HTMLElement>(".headline");if(!img||!card||!title||!img.naturalWidth||!img.naturalHeight)throw Error("Missing diagram geometry");
                const b=img.getBoundingClientRect(),c=card.getBoundingClientRect(),t=title.getBoundingClientRect(),ratio=img.naturalWidth/img.naturalHeight,bitmapWidth=Math.min(b.width,b.height*ratio),bitmapHeight=bitmapWidth/ratio,top=b.top+(b.height-bitmapHeight)/2,left=b.left+(b.width-bitmapWidth)/2;
                const words=Array.from(title.querySelectorAll("[data-w]")).map(el=>el.getBoundingClientRect());
                const titleBottom=Math.max(t.bottom,...words.map(rect=>rect.bottom));
                const contained=getComputedStyle(img).objectFit==="contain"&&getComputedStyle(img).objectPosition==="50% 50%"&&left>=0&&top>=0&&left+bitmapWidth<=width&&top+bitmapHeight<=height&&left>=c.left-0.1&&top>=c.top-0.1&&left+bitmapWidth<=c.right+0.1&&top+bitmapHeight<=c.bottom+0.1&&t.left>=0&&t.top>=0&&t.right<=width&&titleBottom<=height&&title.scrollWidth<=title.clientWidth+1&&words.every(w=>w.left>=0&&w.right<=width&&w.top>=0&&w.bottom<=height);
                const stage=document.querySelector<HTMLElement>(".stage"),intro=document.querySelector<HTMLElement>(".image-intro");
                const bodyStyle=getComputedStyle(document.body),stageStyle=stage?getComputedStyle(stage):null,introStyle=intro?getComputedStyle(intro):null,cardStyle=getComputedStyle(card),titleStyle=getComputedStyle(title);
                const focusRecipeApplied=document.body.dataset.diagramFocus==="diagram-focus-v1"&&document.body.dataset.authoredImage==="v3"&&document.body.dataset.aspect==="16:9"&&document.body.dataset.layout==="photo"&&bodyStyle.backgroundColor==="rgb(16, 31, 56)"&&bodyStyle.backgroundImage==="none"&&bodyStyle.color==="rgb(241, 247, 255)"&&stageStyle?.display==="flex"&&stageStyle.flexDirection==="column"&&stageStyle.gap==="20px"&&stageStyle.paddingTop==="32px"&&stageStyle.paddingLeft==="80px"&&introStyle?.display==="flex"&&introStyle.height==="112px"&&introStyle.alignItems==="center"&&titleStyle.fontSize==="76px"&&titleStyle.textAlign==="center"&&titleStyle.whiteSpace==="nowrap"&&cardStyle.width==="1344px"&&cardStyle.maxWidth==="1344px"&&cardStyle.height==="840px"&&cardStyle.flexShrink==="0"&&cardStyle.padding==="0px"&&!document.querySelector(".source,.badge,.footer");
                return {bitmapWidth,bitmapHeight,bitmapArea:bitmapWidth*bitmapHeight,opacity:Number(cardStyle.opacity),titleGap:top-titleBottom,contained,focusRecipeApplied};
              },geometry);
              if(item.diagramFocus&&(!receipt.focusRecipeApplied||!receipt.contained||receipt.titleGap<12||receipt.bitmapWidth>1344.1||receipt.bitmapHeight>840.1))throw Error("Diagram focus frame exceeds contained visual/title geometry");
              opts.onDiagramGeometry?.({sceneIndex:item.scene.index,frame:f,...receipt});
            }
            if(item.photoEditorial){
              const receipt=await page.evaluate(photoEditorialGeometryExpression({...geometry,role:item.photoEditorial,captionBandTop})) as Omit<PhotoEditorialGeometryFrame,"sceneIndex"|"frame">;

              if(!receipt.contained||receipt.titleGap<12||receipt.contrast<4.5||receipt.opacity!==1||receipt.scale<0.9399||receipt.scale>1.0001)throw Error("Editorial image/title geometry failed");
              opts.onPhotoEditorialGeometry?.({sceneIndex:item.scene.index,frame:f,...receipt});
            }
            if(item.guidedFlow){
              const safe=await page.evaluate(guidedFlowGeometryExpression({bandTop:captionBandTop,states:payload.guidedFlow?.states??[]}));
              if(!safe)throw Error("Guided flow visual state or caption-safe geometry failed");
              opts.onGuidedFlowGeometry?.(item.scene.index,f);
            }
            if(captionBandTop!==null){
              // The entire actual animated composition, including source
              // credits and nested letters, must remain above the reserved
              // band even during rises/pop/settle. Never crop to hide it.
              const safe=await page.evaluate(({width,bandTop})=>{
                const nodes=Array.from(document.querySelectorAll<HTMLElement>(".headline,.badge,[data-k=focal],[data-k=row],.source,.footer,.image-intro,.image-steps-text,.photo-card,.photo-card img,.landscape-intro,.step-row .label,.step-row .n,.bar-label,.bar-value,[data-w],[data-k=counter-value]"));
                return nodes.every(el=>{const b=el.getBoundingClientRect();if(b.width<=0||b.height<=0||b.left<0||b.top<0||b.right>width||b.bottom>bandTop-12||el.clientWidth>0&&el.scrollWidth>el.clientWidth+1)return false;const r=document.createRange();r.selectNodeContents(el);return Array.from(r.getClientRects()).every(q=>q.width===0||q.height===0||q.left>=0&&q.top>=0&&q.right<=width&&q.bottom<=bandTop-12);});
              },{width:geometry.width,bandTop:captionBandTop});
              if(!safe)throw new Error("Authored caption-safe slide content overlaps the reserved caption band");
            }
            if (opts.strictAuthored && f === frames - 1) {
              const fits = item.authoredImage ? await page.evaluate(({width,height,landscape,diagramFocus})=>{
                const nodes=Array.from(document.querySelectorAll<HTMLElement>(".headline,.badge,[data-k=focal],[data-k=row],.source,.footer,.image-intro,.image-steps-text,.photo-card,.photo-card img,.step-row .label,.step-row .n,[data-w]"));
                const textFits=nodes.every(el=>{
                  const b=el.getBoundingClientRect();
                  if(b.width<=0||b.height<=0||b.left<0||b.top<0||b.right>width||b.bottom>height||el.clientWidth>0&&el.scrollWidth>el.clientWidth+1)return false;
                  const range=document.createRange();range.selectNodeContents(el);return Array.from(range.getClientRects()).every(r=>r.width===0||r.height===0||r.left>=0&&r.top>=0&&r.right<=width&&r.bottom<=height);
                });
                const photo=document.querySelector(".photo-card")?.getBoundingClientRect();
                const text=document.querySelector(".image-intro,.image-steps-text,.headline")?.getBoundingClientRect();
                const source=document.querySelector(".source")?.getBoundingClientRect();
                const separated=photo&&text&&(landscape&&!diagramFocus?photo.right<text.left||text.right<photo.left:photo.bottom<text.top||text.bottom<photo.top);
                return textFits&&separated&&(!source||nodes.filter(el=>el!==document.querySelector(".source")).every(el=>el.getBoundingClientRect().bottom<source.top));
              },{...geometry,landscape,diagramFocus:!!item.diagramFocus||item.photoEditorial==="landscape-detail-v1"}) : landscape ? await page.evaluate(() => {
                const nodes=Array.from(document.querySelectorAll<HTMLElement>(".headline,.badge,[data-k=focal],[data-k=row],.source,.footer,.landscape-intro,.step-row .label,.step-row .n,.bar-label,.bar-value,[data-w],[data-k=counter-value]"));
                const textFits=nodes.every(el=>{
                  const box=el.getBoundingClientRect();
                  if(box.width<=0||box.height<=0||box.left<0||box.top<0||box.right>1920||box.bottom>1080||el.clientWidth>0&&el.scrollWidth>el.clientWidth+1)return false;
                  // Actual rendered line boxes catch nested long words and labels,
                  // not merely a wrapper whose overflowing text is clipped.
                  const range=document.createRange();range.selectNodeContents(el);
                  return Array.from(range.getClientRects()).every(r=>r.width===0||r.height===0||r.left>=0&&r.top>=0&&r.right<=1920&&r.bottom<=1080);
                });
                const intro=document.querySelector(".landscape-intro")?.getBoundingClientRect();
                const content=document.querySelector(".steps-card,.bars")?.getBoundingClientRect();
                const source=document.querySelector(".source")?.getBoundingClientRect();
                return textFits&&(!intro||!content||intro.right<content.left)&&(!source||nodes.filter(el=>el!==document.querySelector(".source")).every(el=>el.getBoundingClientRect().bottom<source.top));
              }) : await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>(".headline,.badge,[data-k=focal],[data-k=row],.source,.footer")).every(el => {
                const box = el.getBoundingClientRect();
                return box.width > 0 && box.height > 0 && box.left >= 0 && box.top >= 0 && box.right <= 1080 && box.bottom <= 1920 && el.scrollWidth <= el.clientWidth + 1;
              }));
              if (!fits) throw new Error(item.authoredImage?"Authored image slide content exceeds native canvas":landscape ? "Authored slide content exceeds native landscape canvas" : "Authored slide content exceeds native portrait canvas");
            }
            const framePath=path.join(framesDir,`f${String(f).padStart(5,"0")}.jpg`);
            // The generated document has no remote routes or uncontrolled
            // JavaScript, but still guard font/image readiness and native CSS
            // animation state both before reuse and after a capture.
            const settled=canReuse&&await page.evaluate(()=>document.fonts.status==="loaded"&&typeof document.getAnimations==="function"&&document.getAnimations().every(a=>a.playState==="finished"||a.playState==="idle")&&Array.from(document.images).every(img=>img.complete&&img.naturalWidth>0&&img.naturalHeight>0));
            if(settled&&previousSettled&&previousPath&&exactState===previousState){
              reuseAuthoredRaster(previousPath,framePath);
              if(receipt)receipt.reusedFrames++;
            }else{
              await page.screenshot({path:framePath,type:"jpeg",quality:90,clip:{x:0,y:0,...geometry}});
              if(receipt)receipt.screenshots++;
            }
            previousSettled=settled&&await page.evaluate(()=>document.fonts.status==="loaded"&&typeof document.getAnimations==="function"&&document.getAnimations().every(a=>a.playState==="finished"||a.playState==="idle")&&Array.from(document.images).every(img=>img.complete&&img.naturalWidth>0&&img.naturalHeight>0));
            previousState=exactState;previousPath=framePath;
            if(receipt){
              receipt.frameSha256.push(crypto.createHash("sha256").update(fs.readFileSync(/*turbopackIgnore: true*/ framePath)).digest("hex"));
              receipt.stateSha256.push(crypto.createHash("sha256").update(exactState).digest("hex"));
            }
            if (f % 24 === 0) {
              opts.onProgress?.(
                i,
                items.length,
                `Animating slide ${i + 1} of ${items.length} — frame ${f + 1}/${frames}`
              );
            }
          }
          if(receipt)receipt.rasterMs=performance.now()-rasterStart;
          await opts.checkCancelled?.();
          const sceneFile = path.join(opts.outDir, `slide-anim-render-${item.scene.index}.mp4`);
          const encodeStart=performance.now();
          await runFfmpeg(slideKineticEncodeArgs({ framesDir, fps, durSec, sceneFile, strictAuthored:opts.strictAuthored,aspect:opts.aspect }));
          if(receipt){receipt.encodeMs=performance.now()-encodeStart;opts.onAuthoredRasterReceipt?.(receipt);}
          await opts.checkCancelled?.();
          fs.renameSync(sceneFile, clipPath);
          fs.writeFileSync(hashPath, hash);
          out[i] = clipPath;
        } finally {
          await context.close().catch(() => {});
        }
      } catch (err) {
        if (isCancel(err) || opts.strictAuthored) throw err;
        // A broken spec / encode failure for ONE scene — answer null, that
        // scene plays the static deck (the honest degradation, reported by
        // the caller through the null entries).
        continue;
      } finally {
        fs.rmSync(framesDir, { recursive: true, force: true });
      }
    }
  } finally {
    await browser.close();
  }
  return out;
}

async function runFfmpeg(args: string[]): Promise<void> {
  // The zombie-aware runner (proc.ts) — the engine doctrine (the S154
  // consistency fix): a hung reaper after Playwright can't stall a clip
  // encode; runProcess decides completion itself.
  await runProcess("ffmpeg", args, { timeoutMs: 10 * 60 * 1000, label: "slide-kinetic-encode" });
}
