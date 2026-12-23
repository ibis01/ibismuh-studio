import type { GraphicsScene, GraphicsElement, ShapePayload } from "../src/lib/ibismuh/graphics/types";
import { windTurbine } from "../src/lib/ibismuh/graphics/wind-turbine";
import { depthPan } from "../src/lib/ibismuh/graphics/layer-motion";

export function windShot(delivery:boolean):GraphicsScene {
  const elements:GraphicsElement[]=[];
  const durationMs=9500;
  function add(id:string,x:number,y:number,shape:ShapePayload,opacity=1,delayMs=0){
    const el:GraphicsElement={id,kind:"shape",at:{x,y,scale:1,rotateDeg:0},shape,opacity,
      enter:{kind:"fade",delayMs,durationMs:delayMs?580:42,ease:"linear"}};
    elements.push(el);
    return el;
  }
  const poly=(id:string,fill:string,points:number[][],delay=0)=>add(id,0,0,{kind:"path",fill,commands:[
    {cmd:"M",coords:points[0]},...points.slice(1).map(coords=>({cmd:"L" as const,coords})),{cmd:"Z",coords:[]}]},1,delay);
  const rect=(id:string,x:number,y:number,w:number,h:number,fill:string,delay=0)=>add(id,x,y,{kind:"rect",w,h,fill},1,delay);
  add("sky",960,540,{kind:"rect",w:1920,h:1080,fill:"#548899",gradient:delivery
    ?{from:"#102550",to:"#f39377",angleDeg:90}:{from:"#2082aa",to:"#ffecab",angleDeg:90}});
  const sun=delivery?"#ffddaa":"#ffeaac";
  add("halo",1555,318,{kind:"circle",r:173,fill:sun},0.2);
  add("sun",1555,318,{kind:"circle",r:129,fill:sun});
  for(let i=0;i<2;i++){
    const cloud=add("mist-"+i,160+i*910,237+i*120,{kind:"path",fill:"#fff1cf",commands:[
      {cmd:"M",coords:[0,30]},{cmd:"C",coords:[30,-20,88,24,105,0]},
      {cmd:"C",coords:[140,-53,228,-44,264,2]},{cmd:"Q",coords:[365,-14,398,30]},{cmd:"Z",coords:[]}]},0.45);
    cloud.tweens=[depthPan(durationMs,350,i?0.48:1)];
  }
  poly("horizon",delivery?"#535585":"#629aa3",[[0,640],[345,411],[710,645],[1030,425],[1270,560],[1710,405],[2100,572],[2100,1080],[0,1080]]).tweens=[depthPan(durationMs,-60,0.5)];
  poly("hill",delivery?"#2b4262":"#207985",[[0,667],[470,530],[1070,698],[1720,537],[2070,574],[2070,1080],[0,1080]]).tweens=[depthPan(durationMs,-60,1)];
  if(!delivery)elements.push(...windTurbine({id:"far",x:725,y:507,scale:0.56,durationMs,turns:1,angle:35}));
  elements.push(...windTurbine({id:"main",x:delivery?445:1220,y:396,scale:1.2,durationMs,turns:1.5,angle:16}));
  add("meadow",0,0,{kind:"path",fill:delivery?"#143345":"#13545b",commands:[
    {cmd:"M",coords:[0,762]},{cmd:"C",coords:[600,578,1110,953,1920,711]},
    {cmd:"L",coords:[1920,1080]},{cmd:"L",coords:[0,1080]},{cmd:"Z",coords:[]}]});
  if(delivery){
    rect("walls",1430,659,342,310,"#e5a26e");
    poly("gable","#ffd4a0",[[1259,519],[1430,367],[1601,519]]);
    poly("roof","#692d43",[[1223,510],[1430,330],[1637,510],[1614,537],[1430,378],[1246,537]]);
    rect("door",1430,710,78,208,"#482b40");
    for(const x of [1332,1528]){
      rect("frame-"+x,x,646,86,109,"#142741");
      rect("lamp-"+x,x,646,68,91,"#ffdd72",6500);
      rect("sash-"+x,x,646,6,104,"#583341");
    }
    const points=[{x:445,y:426},{x:445,y:910},{x:1430,y:910},{x:1430,y:813}];
    const cable=add("transmission",0,0,{kind:"polyline",points,stroke:"#ffcd67",strokeWidth:9});
    cable.enter={kind:"draw",delayMs:2600,durationMs:3900,ease:"linear"};
    const spark=add("pulse",445,426,{kind:"circle",r:14,fill:"#fffbea"});
    spark.enter={kind:"fade",delayMs:2600,durationMs:130,ease:"linear"};
    spark.exit={kind:"fade",delayMs:6500,durationMs:260,ease:"linear"};
    const times=[0,1207,3659,3900];
    spark.tweens=[{delayMs:2600,durationMs:3900,channels:[
      {channel:"dx",keys:points.map((p,i)=>({tMs:times[i],value:p.x-445}))},
      {channel:"dy",keys:points.map((p,i)=>({tMs:times[i],value:p.y-426}))},
    ]}];
  }else{
    for(let i=0;i<4;i++){
      const gust=add("gust-"+i,40+92*i,330+73*i,{kind:"path",commands:[
        {cmd:"M",coords:[0,0]},{cmd:"C",coords:[125,-34,222,34,322,0]}],stroke:"#ffffff",strokeWidth:6},0.73);
      gust.tweens=[depthPan(durationMs,660,1-i*0.09)];
    }
  }
  elements.push({id:"line",kind:"headline",at:{x:122,y:993,scale:1,rotateDeg:0},
    text:{text:delivery?"02    From generator to home":"01    Moving air turns the rotor",sizePx:48,align:"left",space:"screen",color:"#ffffff"},
    enter:{kind:"fade",delayMs:400,durationMs:520,ease:"linear"}});
  return {id:delivery?"delivery":"wind",elements,durationMs,background:"#183a52",narration:delivery?
    "The shaft drives a generator. Electrical energy travels through the power network to a home. Inside, the lights come on.":
    "Moving air flows past the curved blades. Lift on the blades turns the rotor, which spins a shaft inside the turbine."};
}
