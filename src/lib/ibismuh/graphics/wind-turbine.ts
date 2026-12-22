import type { GraphicsElement, ShapePayload } from "./types";

type Options = {
  id: string;
  x: number;
  y: number;
  scale: number;
  durationMs: number;
  turns: number;
  angle?: number;
};

// The blade contours share one local pivot. Only the rotor rotates.
export function windTurbine({id,x,y,scale,durationMs,turns,angle=0}:Options):GraphicsElement[] {
  if (![x,y,scale,angle,turns].every(Number.isFinite) || scale<=0 ||
      !Number.isInteger(durationMs) || durationMs<1 || Math.abs(turns)>4)
    throw new RangeError("Invalid turbine geometry or rotation");
  function part(name:string,shape:ShapePayload):GraphicsElement {
    return {id:id+"-"+name,kind:"shape",shape,at:{x,y,scale,rotateDeg:0},
      enter:{kind:"fade",durationMs:42,delayMs:0,ease:"linear"}};
  }
  const tower=part("tower",{kind:"path",fill:"#f9f3df",commands:[
    {cmd:"M",coords:[-11,0]},{cmd:"L",coords:[-26,445]},{cmd:"L",coords:[26,445]},
    {cmd:"L",coords:[11,0]},{cmd:"Z",coords:[]}]});
  const shade=part("shade",{kind:"path",fill:"#88b6c5",commands:[
    {cmd:"M",coords:[0,0]},{cmd:"L",coords:[4,445]},{cmd:"L",coords:[26,445]},
    {cmd:"L",coords:[11,0]},{cmd:"Z",coords:[]}]});
  const commands:NonNullable<ShapePayload["commands"]>=[];
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    const point=(u:number,v:number)=>[u*Math.cos(a)-v*Math.sin(a),v*Math.cos(a)+u*Math.sin(a)];
    commands.push({cmd:"M",coords:point(-7,0)},
      {cmd:"C",coords:[...point(-38,-69),...point(-14,-177),...point(10,-255)]},
      {cmd:"Q",coords:[...point(16,-261),...point(16,-241)]},
      {cmd:"L",coords:point(7,0)},{cmd:"Z",coords:[]});
  }
  const rotor=part("rotor",{kind:"path",commands,fill:"#fffbed"});
  rotor.at.rotateDeg=angle;
  rotor.tweens=[{delayMs:0,durationMs,channels:[{channel:"rotateDeg",
    keys:[{tMs:0,value:0},{tMs:durationMs,value:360*turns}]}]}];
  return [tower,shade,rotor,part("hub",{kind:"circle",r:22,fill:"#173957"}),
    part("cap",{kind:"circle",r:12,fill:"#feb356"})];
}
