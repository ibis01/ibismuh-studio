// One SVG path per pen contact, in the order the lesson explains it.
export function windDiagram(stage: "wind" | "delivery") {
  const ink="#163456", blue="#008a94", gold="#e48417";
  const paths:string[]=[];
  function stroke(d:string,color=ink,width=6) {
    paths.push(`<path id="wind-${paths.length}" d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`);
  }
  function turbine(x:number,y:number) {
    stroke(`M ${x-10} ${y+22} L ${x-21} 428 L ${x+21} 428 L ${x+10} ${y+22}`);
    for(let i=0;i<3;i++){
      const a=i*2*Math.PI/3+0.22;
      const point=(u:number,v:number)=>Math.round(x+u*Math.cos(a)-v*Math.sin(a))+" "+Math.round(y+u*Math.sin(a)+v*Math.cos(a));
      stroke(`M ${point(-8,-20)} C ${point(-32,-55)} ${point(-14,-116)} ${point(4,-163)} Q ${point(12,-166)} ${point(10,-122)} L ${point(8,-20)}`);
    }
    stroke(`M ${x-22} ${y} a 22 22 0 1 0 44 0 a 22 22 0 1 0 -44 0`,blue);
  }
  if(stage==="wind"){
    stroke("M 68 159 H 316 C 389 159 372 70 322 92 Q 295 104 311 129",blue);
    stroke("M 133 205 H 415 L 385 181",blue);
    stroke("M 415 205 L 385 229",blue);
    stroke("M 40 251 H 284 C 350 251 338 335 290 314 Q 265 302 282 283",blue);
    turbine(644,201);
    stroke("M 483 106 Q 533 25 617 27 L 591 10",gold);
    stroke("M 617 27 L 595 48",gold);
    stroke("M 366 446 Q 635 411 900 446",blue);
  } else {
    turbine(205,201);
    stroke("M 205 236 V 449 H 754 V 339",blue);
    stroke("M 367 424 L 391 449 L 367 474",gold);
    stroke("M 465 424 L 489 449 L 465 474",gold);
    stroke("M 562 235 L 747 91 L 933 235",ink,9);
    stroke("M 601 207 V 397 H 900 V 207");
    stroke("M 719 291 C 719 271 683 254 683 220 C 683 132 825 132 825 220 C 825 254 789 271 789 291 Z",gold);
    stroke("M 722 309 H 786");
    stroke("M 735 329 H 773");
    stroke("M 744 288 L 728 227 L 754 245 L 780 227 L 764 288",gold);
  }
  return {customSvg:paths.join(""),customViewBox:{w:960,h:490}};
}
