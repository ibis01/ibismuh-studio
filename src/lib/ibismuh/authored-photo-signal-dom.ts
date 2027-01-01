// Browser-realm literal, avoiding Playwright serialization of tsx helpers.
// A double-contrast outline and a short adjacent label highlight the actual
// contained bitmap. All geometry is recomputed after the ordinary photo
// transform, not the card's nominal rectangle. No pixel/word inference.
import type {PhotoSignalPlan} from "./authored-photo-signal";
export interface PhotoSignalGeometry {
 active:boolean;contained:boolean;rect:number[];labelRect:number[];bitmapRect:number[];
}
export const PHOTO_SIGNAL_DOM_FN=`
function paintSignal({plan,active,bandTop}){
 const img=document.querySelector(".photo-card img"),title=document.querySelector(".headline");
 if(!img||!title||!img.naturalWidth||!img.naturalHeight||bandTop!==804||document.body.dataset.aspect!=="16:9"||!document.body.dataset.photoEditorial||!document.body.dataset.authoredCaptions)return false;
 const b=img.getBoundingClientRect(),ratio=img.naturalWidth/img.naturalHeight,w=Math.min(b.width,b.height*ratio),h=w/ratio,left=b.left+(b.width-w)/2,top=b.top+(b.height-h)/2;
 const bitmap=[left,top,left+w,top+h],r=plan.region,rect=[left+w*r.x/1000,top+h*r.y/1000,left+w*(r.x+r.width)/1000,top+h*(r.y+r.height)/1000];
 let wrap=document.querySelector("[data-photo-signal]");
 if(!wrap){
   wrap=document.createElement("div");wrap.dataset.photoSignal="photo-signal-v1";
   wrap.style.cssText="position:fixed;inset:0;z-index:5;pointer-events:none;";
   const outline=document.createElement("div");outline.dataset.signalOutline="";outline.style.cssText="position:fixed;box-sizing:border-box;border:5px solid #ffde58;box-shadow:0 0 0 4px #101f38;border-radius:10px;background:transparent;";
   const tag=document.createElement("div");tag.dataset.signalTag="";tag.style.cssText="position:fixed;box-sizing:border-box;background:#101f38;color:#f7f7f8;border:3px solid #ffde58;border-radius:10px;padding:6px 14px;font:700 36px/1.15 Arial,sans-serif;white-space:nowrap;";
   wrap.append(outline,tag);document.body.append(wrap);
 }
 const outline=wrap.querySelector("[data-signal-outline]"),tag=wrap.querySelector("[data-signal-tag]");
 if(!outline||!tag)return false;
 tag.textContent=plan.label;
 if(!active){wrap.style.display="none";return {active:false,contained:getComputedStyle(wrap).display==="none",rect:[],labelRect:[],bitmapRect:bitmap};}
 wrap.style.display="block";
 const [x,y,right,bottom]=rect;
 outline.style.left=x+"px";outline.style.top=y+"px";outline.style.width=(right-x)+"px";outline.style.height=(bottom-y)+"px";
 const measure=tag.getBoundingClientRect(),tw=measure.width,th=measure.height;
 const margin=6,gap=10;
 const tx=Math.max(left+margin,Math.min(x,right-tw,left+w-tw-margin));
 const above=y-gap-th,below=bottom+gap;
 const ty=above>=top+margin?above:below+th<=top+h-margin?below:null;
 if(ty===null)return false;
 tag.style.left=tx+"px";tag.style.top=ty+"px";
 const ob=outline.getBoundingClientRect(),tb=tag.getBoundingClientRect(),headline=title.getBoundingClientRect();
 const contained=(box,pad)=>box.left-pad>=left&&box.top-pad>=top&&box.right+pad<=left+w&&box.bottom+pad<=Math.min(top+h,bandTop-12)&&box.left-pad>=0&&box.top-pad>=0&&box.right+pad<=1920;
 const disjoint=(a,c)=>a.right<=c.left||a.left>=c.right||a.bottom<=c.top||a.top>=c.bottom;
 const safe=contained(ob,4)&&contained(tb,0)&&disjoint(ob,tb)&&disjoint(ob,headline)&&disjoint(tb,headline)&&tag.scrollWidth<=tag.clientWidth+1&&tag.scrollHeight<=tag.clientHeight+1&&Math.abs(ob.left-x)<.1&&Math.abs(ob.top-y)<.1&&Math.abs(ob.right-right)<.1&&Math.abs(ob.bottom-bottom)<.1&&parseFloat(getComputedStyle(tag).fontSize)>=36&&getComputedStyle(outline).borderTopWidth==="5px"&&getComputedStyle(wrap).display!=="none";
 return {active:true,contained:safe,rect:[ob.left,ob.top,ob.right,ob.bottom],labelRect:[tb.left,tb.top,tb.right,tb.bottom],bitmapRect:bitmap};
}
`;
export function photoSignalDomExpression(plan:PhotoSignalPlan,active:boolean,bandTop:number|null):string{
 return `(${PHOTO_SIGNAL_DOM_FN})(${JSON.stringify({plan,active,bandTop})})`;
}
