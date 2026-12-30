// Acceptance helper for the FUTURE explicit V7 render adapter. Not registered
// or executed yet. No browser, image, frame, provider or media generated here.
import assert from "node:assert/strict";
import type {Page} from "playwright";
import {authoredSlideGeometry,slideHtml,type AuthoredSlideAspect,type SlideSpec} from "../src/lib/ibismuh/slides";
import {storyCaptionLayout} from "../src/lib/ibismuh/story-caption-style";
// This fixture deliberately passes a self-contained JavaScript expression to
// Chromium. tsx/esbuild's keepNames can introduce a Node-only __name helper
// into serialized callbacks. No host-dependent helpers may enter page.evaluate.
type CollectionBounds={left:number;right:number;top:number;bottom:number};
type CollectionDomObservation={
 layout:string|undefined;contract:string|undefined;aspect:string|undefined;captionContract:string|null;
 viewport:{width:number;height:number};headline:string|null;lines:(string|null)[];footer:string|null;
 structure:boolean;footprint:boolean;nonOverlap:boolean;glyphCount:number;allTextHasGlyphs:boolean;
 readableText:boolean;glyphsInside:boolean;overflow:boolean;visible:{opacity:number;displayed:boolean}[];rowOpacity:number[];
 geometry:{stage:CollectionBounds|null;card:CollectionBounds|null;main:CollectionBounds[];rows:CollectionBounds[];safe:CollectionBounds};
};
export async function assertCollectionDom(page:Page,html:string,spec:SlideSpec,aspect:AuthoredSlideAspect,captions:boolean,load=true,final=true,atMs:number|null=null){
 const {width,height}=authoredSlideGeometry(aspect),safeBottom=captions?storyCaptionLayout(width,height).boxY:height;
 assert.equal(spec.layout,"card");assert.ok(spec.cardLines.length>=3&&spec.cardLines.length<=4);
 if(load){await page.setViewportSize({width,height});await page.setContent(html);await page.evaluate(()=>document.fonts.ready);}
 const observed=await page.evaluate<CollectionDomObservation>(String.raw`(({width,safeBottom})=>{
  const box=(el)=>el.getBoundingClientRect();
  const positive=(r)=>r.right>r.left&&r.bottom>r.top;
  const contains=(outer,inner)=>inner.left>=outer.left&&inner.right<=outer.right&&inner.top>=outer.top&&inner.bottom<=outer.bottom;
  const overlaps=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>0.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.5;
  const safe={left:0,top:0,right:width,bottom:safeBottom};
  const stage=document.querySelector(".stage"),card=document.querySelector(".spec-card"),headline=document.querySelector(".headline"),footer=document.querySelector(".footer");
  const rows=[...document.querySelectorAll(".spec-card .spec-line")];
  const texts=[...document.querySelectorAll(".headline,.spec-card .spec-line .big,.footer")];
  const visible=(e)=>{
   let opacity=1,displayed=true;
   for(let n=e;n;n=n.parentElement){
    const s=getComputedStyle(n);opacity*=Number(s.opacity);
    displayed&&=s.display!=="none"&&s.visibility!=="hidden"&&s.visibility!=="collapse"&&s.contentVisibility!=="hidden"&&s.clipPath==="none"&&s.maskImage==="none"&&s.filter==="none";
   }
   return {opacity,displayed};
  };
  const clipMode=(v)=>["hidden","clip","auto","scroll"].includes(v);
  // Range glyph bounds, plus clipping ancestors. For clipping scroll boxes
  // the client box excludes borders/scrollbars; translations preserve size.
  function ancestorClipSafe(node,r){
   for(let el=node.parentElement;el;el=el.parentElement){
    const s=getComputedStyle(el),b=el.getBoundingClientRect(),clipX=clipMode(s.overflowX),clipY=clipMode(s.overflowY);
    const xScale=el.offsetWidth?b.width/el.offsetWidth:1,yScale=el.offsetHeight?b.height/el.offsetHeight:1;
    const inner={left:b.left+el.clientLeft*xScale,top:b.top+el.clientTop*yScale,right:b.left+(el.clientLeft+el.clientWidth)*xScale,bottom:b.top+(el.clientTop+el.clientHeight)*yScale};
    if(clipX&&(r.left<inner.left||r.right>inner.right)||clipY&&(r.top<inner.top||r.bottom>inner.bottom))return false;
   }
   return true;
  }
  const glyphsByText=texts.map(e=>{
   const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),out=[];let n;
   while((n=walker.nextNode())){
    const range=document.createRange();range.selectNodeContents(n);
    for(const r of range.getClientRects()){
     if(!positive(r))continue;
     out.push({box:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},clipSafe:ancestorClipSafe(n,r),withinComposition:!!stage&&contains(box(stage),r)&&(!card?.contains(e)||contains(box(card),r))});
    }
   }
   return out;
  });
  const glyphs=glyphsByText.flat();
  const readableText=texts.every(e=>{const style=getComputedStyle(e);return Number.parseFloat(style.fontSize)>0&&style.color!=="transparent"&&!/rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(style.color);});
  const mainBoxes=[headline,card,footer].filter((x)=>!!x).map(box);
  const rowBoxes=rows.map(box);
  const tidy=(s)=>s?.replace(/\s+/g," ").trim()??null;
  const structure=!!stage&&!!card&&!!headline&&stage.contains(card)&&stage.contains(headline)&&(!footer||stage.contains(footer))&&
   document.querySelectorAll(".stage").length===1&&document.querySelectorAll(".spec-card").length===1&&document.querySelectorAll(".headline").length===1&&document.querySelectorAll(".footer").length<2&&
   rows.length===card.querySelectorAll('[data-k="row"]').length&&rows.every(r=>r.querySelectorAll(".big").length===1);
  const footprint=!!stage&&!!card&&positive(box(stage))&&positive(box(card))&&contains(safe,box(stage))&&contains(box(stage),box(card))&&
   mainBoxes.every(r=>positive(r)&&contains(box(stage),r))&&rowBoxes.every(r=>positive(r)&&contains(box(card),r));
  const disjoint=(boxes)=>boxes.every((r,i)=>boxes.slice(i+1).every(next=>!overlaps(r,next)));
  const coords=(r)=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom});
  return {layout:document.body.dataset.layout,contract:document.body.dataset.authoredCollection,aspect:document.body.dataset.aspect,captionContract:document.body.dataset.authoredCaptions??null,
   viewport:{width:document.documentElement.clientWidth,height:document.documentElement.clientHeight},
   headline:tidy(headline?.textContent),lines:rows.map(e=>tidy(e.querySelector(".big")?.textContent)),footer:tidy(footer?.textContent),
   structure,footprint,nonOverlap:disjoint(mainBoxes)&&disjoint(rowBoxes),
   geometry:{stage:stage?coords(box(stage)):null,card:card?coords(box(card)):null,main:mainBoxes.map(coords),rows:rowBoxes.map(coords),safe},
   glyphCount:glyphs.length,allTextHasGlyphs:glyphsByText.every(g=>g.length>0),readableText,glyphsInside:glyphs.every(g=>contains(safe,g.box)&&g.clipSafe&&g.withinComposition),
   overflow:[...texts,...rows,...(stage?[stage]:[]),...(card?[card]:[])].some(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1),
   visible:[...texts,...rows,...(card?[card]:[])].map(visible),rowOpacity:rows.map(r=>visible(r).opacity)};
 })(${JSON.stringify({width,safeBottom})})`);
 assert.equal(observed.layout,"card");assert.equal(observed.contract,"v7");assert.equal(observed.aspect,aspect);assert.equal(observed.captionContract,captions?"v7":null);
 assert.deepEqual(observed.viewport,{width,height});assert.ok(observed.structure,"Expected real V7 card and kinetic row DOM, no fallback");
 assert.equal(observed.headline,spec.headline);assert.deepEqual(observed.lines,spec.cardLines.map(x=>x.big));assert.equal(observed.footer,spec.footer);
 const diagnostic=JSON.stringify({aspect,captions,atMs,headline:spec.headline,footprint:observed.footprint,nonOverlap:observed.nonOverlap,geometry:observed.geometry});
 assert.ok(observed.footprint&&observed.nonOverlap,"Card/stage/heading/footer/row footprints must fit actual caption-safe canvas without overlap: "+diagnostic);
 assert.ok(observed.glyphCount>0&&observed.allTextHasGlyphs&&observed.readableText&&observed.glyphsInside&&!observed.overflow,"Glyphs must remain within composition and all clipping ancestors without scroll overflow: "+diagnostic+"; "+JSON.stringify({glyphCount:observed.glyphCount,allTextHasGlyphs:observed.allTextHasGlyphs,readableText:observed.readableText,glyphsInside:observed.glyphsInside,overflow:observed.overflow}));
 assert.ok(observed.visible.every(v=>v.displayed&&Number.isFinite(v.opacity)&&v.opacity>=0&&v.opacity<=1),"Actual rendered elements must remain present and not display/visibility clipped");
 if(final){assert.ok(observed.visible.every(v=>v.opacity>=0.999)&&observed.rowOpacity.length===spec.cardLines.length&&observed.rowOpacity.every(v=>v>=0.999),"All real DOM rows and text must be fully revealed at the final hold");}
 return observed;
}
// Actual current landscape rejection is intentionally preserved until a
// separately versioned renderer contract exists. Do not remove this guard
// merely to make a card appear in an old lane.
export function assertLegacyLandscapeRefusal(spec:SlideSpec){
 assert.throws(()=>slideHtml(spec,null,null,true,"16:9",undefined,false),/Unsupported authored landscape slide layout/);
}
