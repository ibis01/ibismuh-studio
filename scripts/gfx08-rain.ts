import type { GraphicsElement, GraphicsScene, ShapePayload } from "../src/lib/ibismuh/graphics/types";
import { depthPan } from "../src/lib/ibismuh/graphics/layer-motion";

type Commands = NonNullable<ShapePayload["commands"]>;
const M = (...coords:number[])=>({cmd:"M" as const,coords});
const L = (...coords:number[])=>({cmd:"L" as const,coords});
const C = (...coords:number[])=>({cmd:"C" as const,coords});
const Z = {cmd:"Z" as const,coords:[]};
export function valley(): GraphicsScene {
  const elements:GraphicsElement[]=[];
  const durationMs=8500;
  function add(id:string,x:number,y:number,shape:ShapePayload,depth=0,opacity=1) {
    const el:GraphicsElement={id,kind:"shape",at:{x,y,scale:1,rotateDeg:0},shape,opacity,
      enter:{kind:"fade",delayMs:0,durationMs:42,ease:"linear"},
      tweens:[depthPan(durationMs,-112,depth)]};
    elements.push(el);
    return el;
  }
  const path=(id:string,fill:string,commands:Commands,depth:number)=>
    add(id,0,0,{kind:"path",commands,fill},depth);
  add("sky",960,540,{kind:"rect",w:1920,h:1080,fill:"#82b6be",gradient:{from:"#488ca8",to:"#ffe8ae",angleDeg:90}});
  add("halo",1635,242,{kind:"circle",r:167,fill:"#ffda93"},0.05,0.25);
  add("light",1635,242,{kind:"circle",r:119,fill:"#ffdc93"},0.05);
  const cloud:Commands=[M(0,110),C(-20,50,45,0,109,38),C(141,-70,290,-70,327,24),
    C(384,-15,472,25,484,77),C(522,61,565,90,561,126),L(10,126),Z];
  for(const [i,x,y,scale] of [[0,170,160,0.5],[1,870,128,1.2],[2,1170,215,0.8]]){
    const el=add("cloud-"+i,x,y,{kind:"path",commands:cloud,fill:i===1?"#e0eced":"#fff3db"},0,0.95);
    el.at.scale=scale;
    el.tweens=[depthPan(durationMs,135,0.45+i*0.2)];
  }
  path("mountains","#61899b",[M(0,570),L(270,368),L(572,572),L(890,300),L(1190,520),L(1620,348),L(2050,570),L(2050,940),L(0,940),Z],0.19);
  path("ridges","#43687d",[M(0,640),L(270,368),L(225,515),L(380,635),L(890,300),L(765,566),L(902,511),L(1150,660),L(1620,348),L(1490,612),L(2050,520),L(2050,910),L(0,910),Z],0.19);
  path("foothills","#2b676c",[M(0,533),C(550,366,815,870,1310,616),C(1635,432,1900,495,2070,525),L(2070,950),L(0,950),Z],0.36);
  add("lake",1040,913,{kind:"rect",w:2120,h:444,fill:"#50abb2",gradient:{from:"#9fd5c9",to:"#337e91",angleDeg:90}});
  const reflection:Commands=[];
  for(let j=0;j<14;j++){
    const x=1618+Math.sin(j*9)*41, y=706+j*15, w=130-j*7;
    reflection.push(M(x-w,y),L(x+w,y),L(x+w-10,y+5),L(x-w,y+5));
  }
  path("reflection","#fae2a6",reflection,0.05).opacity=0.72;
  path("bank","#184a53",[M(0,612),C(430,558,647,681,1150,771),L(0,789),Z],0.58);
  const trees:Commands=[];
  for(const [x,y,h] of [[135,677,215],[217,680,156],[335,688,200],[785,728,143],[848,739,192],[925,747,125]]){
    trees.push(M(x,y-h),L(x+46,y-37),L(x+23,y-45),L(x+55,y),L(x-55,y),L(x-23,y-45),L(x-46,y-37),Z);
  }
  path("grove","#133e48",trees,0.58);
  path("cottage","#ffd199",[M(462,714),L(462,600),L(536,520),L(618,600),L(728,600),L(728,715),Z],0.58);
  path("roof","#b84b39",[M(437,614),L(536,507),L(666,507),L(748,614),L(611,614),L(536,540),L(467,614),Z],0.58);
  path("windows","#673e3a",[M(509,716),L(509,631),L(553,631),L(553,716),Z,M(624,638),L(692,638),L(692,682),L(624,682),Z],0.58);
  // Short streaks cross the illuminated strip above the lake in staggered waves.
  for(let i=0;i<4;i++){
    const marks:Commands=[];
    for(let j=0;j<16;j++){
      const x=(j*113+i*63)%457,y=(j*57+i*13)%94;
      marks.push(M(x,y),L(x-7,y+24));
    }
    const rain=add("rain-"+i,1010,292,{kind:"path",commands:marks,stroke:"#d9fbff",strokeWidth:4},0,0.8);
    const keys=(values:number[])=>values.map((value,k)=>({tMs:k*360,value}));
    rain.tweens=[{delayMs:1750+i*340,durationMs:4320,channels:[
      {channel:"dy",keys:keys([0,91,182,273,0,91,182,273,0,91,182,273,273])},
      {channel:"dx",keys:keys([0,-25,-50,-75,0,-25,-50,-75,0,-25,-50,-75,-75])},
      {channel:"opacity",keys:keys([0,1,1,0,0,1,1,0,0,1,1,0,0])},
    ]}];
  }
  path("near","#103444",[M(0,849),C(480,854,516,1090,1180,992),C(1550,971,1645,790,2080,804),L(2080,1080),L(0,1080),Z],1);
  path("reeds","#103444",[M(1880,880),L(1790,650),L(1884,775),L(1900,590),L(1932,754),L(2010,643),L(1950,886),Z],1);
  return {id:"water-cycle",narration:"Tiny drops of water join together in a cloud. When they grow heavy enough, gravity pulls them down as rain. The water gathers in the lake.",background:"#85afbb",elements,durationMs};
}
