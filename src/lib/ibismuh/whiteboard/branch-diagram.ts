// The same terminal coordinates drive the leads, contact and lamp geometry.
export function branchDiagram(layout: "series" | "parallel", open: boolean) {
  const ink = "#183452", live = "#087f83", warm = "#e98523";
  const shapes: string[] = [];
  function line(d: string, stroke = ink, width = 7) {
    for (const strokePath of d.split(/(?=M)/)) shapes.push(`<path id="trace-${shapes.length}" d="${strokePath}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  function ring(x: number,y: number,r: number, color: string) {
    const k = Math.round(r * 0.5523);
    line(`M ${x-r} ${y} C ${x-r} ${y-k} ${x-k} ${y-r} ${x} ${y-r} C ${x+k} ${y-r} ${x+r} ${y-k} ${x+r} ${y} C ${x+r} ${y+k} ${x+k} ${y+r} ${x} ${y+r} C ${x-k} ${y+r} ${x-r} ${y+k} ${x-r} ${y}`, color);
  }
  function lamp(x: number,y: number,on: boolean) {
    ring(x,y,44,ink);
    line(`M ${x-30} ${y-30} L ${x+30} ${y+30} M ${x+30} ${y-30} L ${x-30} ${y+30}`,on ? warm : ink);
    if (on) for (const dx of [-1,0,1]) for (const dy of [-1,1]) {
      line(`M ${x+dx*44} ${y+dy*56} l ${dx*14} ${dy*19}`,warm,6);
    }
  }
  const parallel = layout === "parallel";
  // Follow the circuit from the positive terminal. Leave the return
  // lead until both branches are complete so a wire never jumps a lamp.
  line("M 24 204 L 48 204 M 36 192 L 36 216 M 33 240 L 127 240 M 56 264 L 104 264 M 24 299 L 48 299",live);
  line("M 80 240 L 80 110 L 333 110");
  ring(340,110,7,ink);
  line(open ? "M 340 110 L 426 48" : "M 340 110 L 440 110",open ? "#cd4140" : live);
  ring(440,110,7,ink);
  if (parallel) {
    line("M 447 110 L 576 110");
    lamp(620,110,!open);
    line("M 664 110 L 810 110");
    ring(220,110,4,live);
    line("M 220 110 L 220 292 L 576 292",live);
    lamp(620,292,true);
    line("M 664 292 L 810 292 L 810 110",live);
    ring(810,110,4,live);
  } else {
    line("M 447 110 L 516 110");
    lamp(560,110,!open);
    line("M 604 110 L 726 110");
    lamp(770,110,!open);
  }
  line(`M ${parallel ? 810 : 814} 110 L 910 110 L 910 440 L 80 440 L 80 264`);
  return {customSvg: shapes.join(""), customViewBox: {w:960,h:480}};
}
