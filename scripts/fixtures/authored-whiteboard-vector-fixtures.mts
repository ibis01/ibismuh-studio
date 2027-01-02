import {circle,ellipse,polygon,roundRect,path,group,anchor} from "../../src/lib/ibismuh/graphics/authoring/assets/vector";
import type {AssetDefinition,PathCommand,VectorNode} from "../../src/lib/ibismuh/graphics/authoring/contracts";
const ink="#142f46",green="#217249",teal="#176b70",blue="#2866a1",gold="#a96c13",red="#943d3f";
const M=(x:number,y:number):PathCommand=>({cmd:"M",coords:[x,y]});
const L=(x:number,y:number):PathCommand=>({cmd:"L",coords:[x,y]});
const Q=(x:number,y:number,ex:number,ey:number):PathCommand=>({cmd:"Q",coords:[x,y,ex,ey]});
const C=(x:number,y:number,x2:number,y2:number,ex:number,ey:number):PathCommand=>({cmd:"C",coords:[x,y,x2,y2,ex,ey]});
const Z:PathCommand={cmd:"Z",coords:[]};
const line=(id:string,pts:PathCommand[],stroke=ink,w=5)=>path(id,pts,{stroke,strokeWidth:w});
const circ=(id:string,x:number,y:number,r:number,stroke=ink,w=5)=>line(id,circle(x,y,r),stroke,w);
const oval=(id:string,x:number,y:number,rx:number,ry:number,stroke=ink,w=4)=>line(id,ellipse(x,y,rx,ry),stroke,w);
const rect=(id:string,x:number,y:number,w:number,h:number,r:number,stroke=ink)=>line(id,roundRect(x,y,w,h,r),stroke);
const shape=(id:string,pts:readonly (readonly[number,number])[],stroke=ink)=>line(id,polygon(pts),stroke);
const viewBox={x:0,y:0,width:1600,height:820};
const def=(id:string,nodes:VectorNode[],anchors:AssetDefinition["anchors"]=[]):AssetDefinition=>({id,version:1,viewBox,semanticTags:[id],root:group(id+"-root",nodes),anchors,provenance:{author:"Local original typed-vector diagnostic",license:"Original draft for Studio review, no external art copied"}});
export const fixtures=[
 {topic:"Photosynthesis",source:"https://openstax.org/books/biology-2e/pages/8-1-overview-of-photosynthesis",excerpt:"Plants capture light energy from sunlight during photosynthesis. Chloroplasts contain membranes involved in light energy conversion, and water and carbon dioxide are the inputs in oxygen-producing photosynthesis. Carbohydrate compounds store chemical energy, and oxygen is released.",
 claims:["In a green plant, sunlight supplies the energy used during photosynthesis, while water absorbed by the roots and carbon dioxide from the air provide material for the process.","Inside leaf cells, the chloroplast uses captured light energy during photosynthesis to build carbohydrates, with oxygen released in the oxygen-producing process as water and carbon dioxide are used.","These carbohydrates contain chemical energy that plants and other organisms can use, making photosynthesis an important process for living systems that depend on plants and related organisms."],
 parts:[
 {subject:"Green plant with roots, leaf and sunlight",action:"Show system context and inputs",phrase:"sunlight",definition:def("plant-context",[
  circ("sun",160,125,57,gold,7),
  ...Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return line("ray"+i,[M(160+77*Math.cos(a),125+77*Math.sin(a)),L(160+101*Math.cos(a),125+101*Math.sin(a))],gold,5)}),
  line("light-path",[M(250,174),Q(330,205,458,245)],gold,6),
  line("light-head1",[M(425,225),L(458,245),L(420,249)],gold,5),
  line("soil",[M(55,594),Q(280,582,530,594),L(710,594)],ink,6),
  line("stem",[M(470,594),C(453,481,463,336,490,240)],green,8),
  line("leaf-top",[M(490,240),C(420,190,348,202,306,264),C(378,316,451,296,490,240),Z],green,6),
  line("leaf-top-vein",[M(306,264),Q(397,256,490,240)],green,4),
  line("leaf-top-v1",[M(375,259),L(354,235)],green,3),
  line("leaf-top-v2",[M(416,252),L(402,282)],green,3),
  line("leaf-right",[M(462,370),C(506,291,598,302,644,344),C(599,408,510,419,462,370),Z],green,6),
  line("leaf-right-vein",[M(462,370),Q(547,367,644,344)],green,4),
  line("leaf-right-v1",[M(523,367),L(548,334)],green,3),
  line("leaf-right-v2",[M(581,358),L(591,386)],green,3),
  line("leaf-bottom",[M(466,481),C(385,420,305,436,275,491),C(340,540,405,518,466,481),Z],green,6),
  line("leaf-bottom-vein",[M(275,491),Q(364,482,466,481)],green,4),
  line("rootmain",[M(470,594),Q(466,650,457,715)],green,6),
  line("rootleft",[M(467,630),Q(414,650,382,690)],green,4),
  line("rootright",[M(462,662),Q(505,690,535,716)],green,4),
  line("water-flow",[M(290,725),Q(365,705,457,715)],blue,6),
  line("water-head",[M(420,700),L(457,715),L(419,728)],blue,4),
  line("co2-flow",[M(725,275),Q(710,330,644,344)],teal,5),
  line("co2-head",[M(668,323),L(644,344),L(672,352)],teal,4)
 ],[anchor("leaf-detail",[644,344])]),labels:[["sunlight",75,245],["water",230,770],["carbon dioxide",500,238]] as const},
 {subject:"Magnified chloroplast and source-backed energy conversion",action:"Add plant-cell component and outputs",phrase:"chloroplast",definition:def("chloroplast-mechanism",[
  line("magnify",[M(644,344),L(820,335)],teal,5),
  oval("chloroplast",1130,335,310,218,green,7),
  oval("inner-membrane",1130,335,290,196,green,4),
  ...[990,1130,1270].flatMap((x,i)=>[oval("stack"+i+"a",x,305,49,15,green,4),oval("stack"+i+"b",x,323,49,15,green,4),oval("stack"+i+"c",x,341,49,15,green,4),oval("stack"+i+"d",x,359,49,15,green,4),line("lamella"+i,[M(x+49,340),L(x+75,340)],green,3)]),
  line("output-energy",[M(1120,553),L(1120,636)],gold,6),
  line("energy-head",[M(1103,609),L(1120,636),L(1137,609)],gold,4),
  rect("storage",1010,647,220,84,18,gold),
  line("storage-detail1",[M(1040,680),L(1090,680)],gold,4),
  line("storage-detail2",[M(1100,680),L(1150,680)],gold,4),
  line("storage-detail3",[M(1160,680),L(1200,680)],gold,4),
  line("oxygen",[M(1380,453),Q(1480,500,1500,550)],blue,5),
  line("oxygen-head",[M(1468,538),L(1500,550),L(1495,520)],blue,4)
 ],[anchor("inset-port",[820,335])]),labels:[["chloroplast",1030,99],["carbohydrates",980,786],["oxygen",1420,600]] as const}
 ]},
 {topic:"Water cycle",source:"https://www.usgs.gov/water-science-school/science/precipitation-and-water-cycle",excerpt:"Cloud droplets are small liquid drops formed by condensation and visible together in clouds. Droplets can grow by condensation and collision, then fall when gravity overcomes upward air movement. Rain returns atmospheric water to the Earth's surface.",
 claims:["A cloud contains cloud droplets, which are tiny drops of condensed water, far too small individually to fall as rain, but collectively visible as the cloud overhead.","As droplets grow through condensation and collisions, some become large enough to fall out of the cloud when their downward motion overcomes rising air, and rain reaches the surface.","Rain is one way atmospheric water returns to the land and water surfaces, linking the processes that operate in clouds with the water found on the Earth."],
 parts:[
 {subject:"Cloud cross-section with many spherical droplets above hills and water",action:"Establish tiny drops and landscape",phrase:"cloud droplets",definition:def("water-context",[
  line("cloud-outline",[M(245,307),C(178,300,157,229,224,196),C(230,125,310,94,376,137),C(436,71,531,103,562,163),C(651,111,713,162,722,215),C(792,258,753,308,689,307),L(245,307),Z],ink,7),
  ...[[281,211],[337,184],[394,235],[449,172],[498,221],[555,199],[617,239],[672,218],[310,260],[520,270]].map(([x,y],i)=>circ("tiny-drop"+i,x,y,8+i%3,blue,3)),
  line("ridge",[M(55,588),L(240,415),L(385,530),L(530,390),L(670,555),L(840,455),L(1040,595)],green,7),
  line("terrain",[M(55,588),L(730,590),Q(1020,570,1530,602)],green,6),
  line("lake",[M(722,650),Q(1050,595,1460,650),Q(1540,695,1400,724),Q(1050,767,750,720),Q(672,680,722,650),Z],blue,6),
  line("wave1",[M(855,673),Q(964,660,1070,675)],blue,4),
  line("wave2",[M(1120,700),Q(1240,686,1350,700)],blue,4)
 ],[anchor("cloud-bottom",[689,307])]),labels:[["cloud droplets",250,65]] as const},
 {subject:"Droplet growth and rainfall descending toward surface",action:"Show collisions then rain",phrase:"droplets",definition:def("rain-mechanism",[
  line("magnify",[M(689,307),L(890,220)],teal,5),
  circ("detail-box",1060,220,170,teal,6),
  ...[[985,174,13],[1012,202,15],[1030,162,11],[1102,229,25],[1130,183,14]].map(([x,y,r],i)=>circ("grow-drop"+i,x,y,r,blue,4)),
  line("growth-flow",[M(1047,195),L(1075,217)],blue,4),
  line("growth-head",[M(1060,218),L(1075,217),L(1070,204)],blue,3),
  ...[[285,344],[365,357],[445,340],[520,355],[600,345],[650,365]].map(([x,y],i)=>line("rain"+i,[M(x,y),L(x-14,y+80+(i%2)*16)],blue,6)),
  line("surface-runoff",[M(590,566),Q(670,594,750,650)],blue,6),
  line("surface-head",[M(718,641),L(750,650),L(736,620)],blue,4)
 ],[anchor("inset-port",[890,220])]),labels:[["droplets",960,445],["rain",335,470],["surface",1230,770]] as const}
 ]},
 {topic:"Solar photovoltaic electricity",source:"https://www.energy.gov/cmei/systems/articles/pv-cells-101-primer-solar-photovoltaic-cell",excerpt:"Photovoltaic cells contain semiconductor material that absorbs sunlight and produces an electrical current. Metal contacts collect this direct current, which travels to an inverter that converts it to alternating current. Solar modules combine many cells in a panel.",
 claims:["Photovoltaic cells in a solar module absorb energy from sunlight and generate an electrical current, while the connected cells work together as part of the larger panel.","An inverter converts direct current from the panel into alternating current, using a separate device connected to the panel, so we can distinguish the panel's electrical output from the converted output.","During this process the panel needs incoming light and a connected circuit, and the illustration is a conceptual overview rather than a practical diagram for assembling electrical equipment."],
 parts:[
 {subject:"Solar panel with visible cell grid, sun and actual panel port",action:"Show module capturing sunlight",phrase:"solar module",definition:def("pv-context",[
  circ("sun",180,118,58,gold,6),
  ...Array.from({length:7},(_,i)=>{const a=(i+1)*Math.PI/4;return line("sunray"+i,[M(180+76*Math.cos(a),118+76*Math.sin(a)),L(180+100*Math.cos(a),118+100*Math.sin(a))],gold,5)}),
  line("light1",[M(265,187),L(400,290)],gold,5),
  line("light2",[M(325,180),L(490,291)],gold,5),
  line("light3",[M(385,172),L(580,291)],gold,5),
  shape("module-housing",[[290,300],[750,300],[850,590],[185,590]],ink),
  shape("module-surface",[[309,320],[731,320],[817,569],[220,569]],blue),
  ...[1,2,3,4].map(i=>line("grid-column"+i,[M(309+(731-309)*i/5,320),L(220+(817-220)*i/5,569)],teal,4)),
  ...[1,2,3].map(i=>line("grid-row"+i,[M(309+(220-309)*i/4,320+(569-320)*i/4),L(731+(817-731)*i/4,320+(569-320)*i/4)],teal,4)),
  line("stand-left",[M(405,590),L(405,650),L(320,650)],ink,6),
  line("stand-right",[M(625,590),L(625,650),L(710,650)],ink,6),
  line("terminal",[M(850,590),L(865,590)],red,5)
 ],[anchor("dc-out",[865,590])]),labels:[["sunlight",75,230],["solar module",360,710]] as const},
 {subject:"Connected inverter with DC and AC waveform distinction",action:"Explain conversion, conceptual not wiring",phrase:"inverter",definition:def("pv-inverter",[
  line("connection",[M(865,590),L(940,590),Q(985,590,985,540),L(985,480)],red,6),
  rect("case",985,300,360,300,28,ink),
  rect("display",1020,335,290,105,14,ink),
  line("dc", [M(1040,380),L(1115,380)],red,5),
  line("change",[M(1140,380),L(1170,380)],gold,5),
  line("change-head",[M(1154,368),L(1170,380),L(1154,392)],gold,4),
  line("ac",[M(1184,380),C(1200,345,1217,415,1233,380),C(1249,345,1266,415,1282,380)],blue,5),
  ...[0,1,2].map(i=>line("vent"+i,[M(1028,474+i*20),L(1135,474+i*20)],ink,4)),
  circ("status",1280,495,14,green,4),
  line("output",[M(1345,480),L(1500,480)],blue,6)
 ],[anchor("dc-in",[985,480])]),labels:[["inverter",1100,270],["direct current",874,660],["alternating current",1145,715]] as const}
 ]}
];
