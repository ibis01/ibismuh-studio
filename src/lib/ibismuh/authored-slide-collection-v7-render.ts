// INACTIVE explicit V7 HTML adapter, no production caller. Reuses the
// existing portrait card markup; reflows only its versioned V7 branch.
// Old slideHtml and its legacy/landscape whitelist are untouched.
import {createHash} from "node:crypto";
import {canonicalStringify} from "./canonical";
import {authoredSlideGeometry,slideHtml} from "./slides";
import {storyCaptionLayout} from "./story-caption-style";
import {readReviewedCollectionV7,V7_LAYOUT_CONTRACT} from "./authored-slide-collection-v7";
export const V7_COLLECTION_RENDER_VERSION="authored-collection-card-geometry-v2";
type Approval=Parameters<typeof readReviewedCollectionV7>[2];
type VerifiedReview=Parameters<typeof readReviewedCollectionV7>[3];
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");
function replaceExactlyOnce(source:string,needle:string,replacement:string){
 if(source.split(needle).length!==2)throw Error("Legacy card markup changed; review explicit V7 adapter");
 return source.replace(needle,replacement);
}
function cardCss(aspect:"9:16"|"16:9",stageHeight:number,width:number,height:number){
 const selector='body[data-authored-collection="v7"]';
 const landscape=aspect==="16:9";
 // Body receives a fixed native canvas, but card and complete relation
 // remain inside a separate caption-safe stage. This is an unmeasured
 // candidate geometry, not visual acceptance.
 // V7 reserves the shared 44px kinetic rise: portrait card/footer gap
 // and landscape card bottom padding must accommodate it before opacity.
 return `
 html:has(${selector}),${selector}{width:${width}px;height:${height}px;overflow:hidden}
 ${selector}{justify-content:flex-start;transform-origin:center}
 ${selector} .stage{
   width:${width}px;height:${stageHeight}px;flex:none;box-sizing:border-box;
   padding:${landscape?"48px 96px":"68px 84px"};gap:${landscape?"42px":"56px"};
   display:${landscape?"grid":"flex"};align-items:center;justify-content:center;
   ${landscape?"grid-template-columns:minmax(0,0.88fr) minmax(0,1.12fr);grid-template-rows:minmax(0,1fr) minmax(0,auto);":"flex-direction:column;"}
 }
 ${selector} .headline{
   min-width:0;width:100%;max-width:${landscape?"none":"900px"};
   font-size:${landscape?62:76}px!important;line-height:1.12;
   overflow-wrap:anywhere;text-wrap:balance;text-align:${landscape?"left":"center"};
 }
 ${selector} .headline [data-w]{max-width:100%;overflow-wrap:anywhere}
 ${selector} .spec-card{
   min-width:0;width:100%;max-width:${landscape?"none":"900px"};
   padding:${landscape?"56px 44px":"48px 54px"};margin:0;gap:${landscape?"22px":"32px"};
   border-radius:40px;box-sizing:border-box;
 }
 ${selector} .spec-line{min-width:0}
 ${selector} .spec-line .big{font-size:${landscape?38:44}px;line-height:1.17;overflow-wrap:anywhere}
 ${selector} .footer{
   width:100%;max-width:100%;font-size:${landscape?28:30}px;
   line-height:1.26;letter-spacing:0.02em;text-transform:none;
   margin:0;overflow-wrap:anywhere;text-align:${landscape?"left":"center"};color:#56565e
 }
 ${landscape?`
 ${selector} .headline{grid-column:1;grid-row:1;align-self:center}
 ${selector}[data-has-qualifier="true"] .headline{align-self:end}
 ${selector} .footer{grid-column:1;grid-row:2;align-self:start}
 ${selector} .spec-card{grid-column:2;grid-row:1 / 3;align-self:center}
 ${selector}[data-has-qualifier="false"] .headline{grid-row:1 / 3}
 `:""}
 `;
}
/** Exact serialized parent and server-owned persisted review must first be
 * resolved by future authenticated tenant/lineage code. This prototype is
 * not a permission grant or actual native renderer integration. */
export function renderReviewedCollectionV7SceneHtml(rawV7:string,rawParent:string,approval:Approval,verifiedReview:VerifiedReview,sceneRef:string){
 const deck=readReviewedCollectionV7(rawV7,rawParent,approval,verifiedReview);
 if(deck.layoutContract!==V7_LAYOUT_CONTRACT||sceneRef!==approval.sceneRef)throw Error("Explicit V7 card scene required");
 const row=deck.rows.find(r=>r.sceneRef===sceneRef);
 if(!row||!("collection" in row)||row.spec.layout!=="card"||row.image!==undefined)throw Error("Reviewed card missing");
 const {width,height}=authoredSlideGeometry(deck.aspect);
 const captions=deck.captionMode==="burned";
 const safeBottom=captions?storyCaptionLayout(width,height).boxY:height;
 const stageHeight=Math.floor(safeBottom)-24; // reserve transform and caption margin
 if(!Number.isFinite(stageHeight)||stageHeight<500||stageHeight>height)throw Error("Invalid V7 caption-safe geometry");
 // Invoke existing composer only within its legal portrait card path. Reflow
 // the identical card/word/row targets explicitly; never call landscape
 // slideHtml with card or change its historical rejection.
 const legacy=slideHtml(row.spec,null,null,true,"9:16",undefined,false);
 let html=replaceExactlyOnce(legacy,'<body data-layout="card">',`<body data-layout="card" data-authored-collection="v7" data-aspect="${deck.aspect}" data-has-qualifier="${row.spec.footer!==null}"${captions?' data-authored-captions="v7"':""}>`);
 html=replaceExactlyOnce(html,"</head>",`<style>${cardCss(deck.aspect,stageHeight,width,height)}</style></head>`);
 const camera={kind:"hold" as const,amp:0}; // existing kinetic row reveal; no crop-causing camera scale in initial card
 const htmlSha256=sha(html);
 const renderFingerprint=sha(canonicalStringify({contract:V7_COLLECTION_RENDER_VERSION,deckFingerprint:deck.fingerprint,sceneRef,width,height,durationMs:row.durationMs,camera,captions,htmlSha256}));
 return {contract:V7_COLLECTION_RENDER_VERSION,deckFingerprint:deck.fingerprint,sceneRef,width,height,safeBottom,durationMs:row.durationMs,spec:row.spec,camera,captions,html,htmlSha256,renderFingerprint};
}
