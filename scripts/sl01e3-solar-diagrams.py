"""Original, schematic educational illustrations for the isolated E3 film.
No external image asset or copied diagram. Not electrical installation instructions."""
import math,sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
W,H=1400,900
NAVY=(10,27,49); PANEL=(20,57,96); BLUE=(40,151,205); CYAN=(74,222,239); GOLD=(255,193,72); WHITE=(230,244,251); MUTED=(145,178,198)
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
def canvas(k,title):
 im=Image.new('RGB',(W,H),NAVY);d=ImageDraw.Draw(im)
 for y in range(H):
  t=y/H;d.line((0,y,W,y),fill=tuple(round(x+(z-x)*t) for x,z in zip(NAVY,(15,51,75))))
 d.rounded_rectangle((48,48,W-48,H-48),radius=35,outline=(61,104,133),width=3)
 d.text((85,82),f'SOLAR ENERGY  /  {k:02}',font=ImageFont.truetype(BOLD,32),fill=CYAN)
 d.text((85,132),title,font=ImageFont.truetype(BOLD,54),fill=WHITE)
 return im,d
def label(d,x,y,s,fill=WHITE,size=36):
 d.text((x,y),s,font=ImageFont.truetype(BOLD,size),fill=fill,anchor='mm')
def arrow(d,a,b,color=CYAN,w=12):
 d.line((a,b),fill=color,width=w);theta=math.atan2(b[1]-a[1],b[0]-a[0]);L=30
 d.polygon([b,(b[0]-L*math.cos(theta-.5),b[1]-L*math.sin(theta-.5)),(b[0]-L*math.cos(theta+.5),b[1]-L*math.sin(theta+.5))],fill=color)
def sun(d,x,y,r):
 d.ellipse((x-r,y-r,x+r,y+r),fill=GOLD)
 for a in range(0,360,45):
  q=math.radians(a);d.line((x+(r+20)*math.cos(q),y+(r+20)*math.sin(q),x+(r+60)*math.cos(q),y+(r+60)*math.sin(q)),fill=GOLD,width=9)
def panel(d,x,y,w,h,cols=4,rows=3):
 d.rounded_rectangle((x,y,x+w,y+h),radius=18,fill=(13,38,67),outline=WHITE,width=8)
 for i in range(cols):
  for j in range(rows):
   a=x+14+(w-28)*i/cols;b=y+14+(h-28)*j/rows;c=x+10+(w-28)*(i+1)/cols;f=y+10+(h-28)*(j+1)/rows
   d.rounded_rectangle((a,b,c,f),radius=5,fill=PANEL,outline=BLUE,width=3)
def house(d,x,y,w,h):
 d.polygon([(x,y+h*.4),(x+w/2,y),(x+w,y+h*.4)],fill=CYAN)
 d.rectangle((x+w*.12,y+h*.4,x+w*.88,y+h),fill=WHITE)
 d.rectangle((x+w*.4,y+h*.65,x+w*.6,y+h),fill=PANEL)
def save(im,k):im.save(out/f'solar-{k:02}.png',optimize=True)
im,d=canvas(1,'Sunlight becomes power');sun(d,260,420,94);panel(d,490,330,420,270);arrow(d,(385,420),(478,420),GOLD);arrow(d,(920,465),(1040,465));house(d,1045,345,230,230);label(d,260,685,'SUNLIGHT',GOLD);label(d,700,685,'PV PANEL');label(d,1160,685,'ELECTRICITY',CYAN);save(im,1)
im,d=canvas(2,'Light energizes charges');d.rounded_rectangle((270,350,1130,620),radius=20,fill=BLUE);d.rectangle((270,490,1130,620),fill=PANEL);d.line((270,490,1130,490),fill=WHITE,width=5)
for x in (410,620,830,1040):arrow(d,(x-100,265),(x,365),GOLD,9)
for x,y in [(390,425),(590,448),(790,404),(1000,446)]:d.ellipse((x-19,y-19,x+19,y+19),fill=CYAN);label(d,x,y,'−',NAVY,28)
for x,y in [(470,546),(740,565),(930,538)]:d.ellipse((x-20,y-20,x+20,y+20),outline=GOLD,width=5);label(d,x,y,'+',GOLD,29)
label(d,700,685,'SEMICONDUCTOR CELL');save(im,2)
im,d=canvas(3,'Charge flows in a circuit');panel(d,160,350,330,250,1,1);d.line([(490,410),(820,410),(820,320),(1080,320),(1080,430)],fill=CYAN,width=12);d.line([(1080,530),(1080,690),(320,690),(320,600)],fill=CYAN,width=12);arrow(d,(600,410),(750,410));arrow(d,(780,690),(625,690));d.ellipse((1000,400,1160,550),fill=GOLD,outline=WHITE,width=5);d.rectangle((1032,550,1128,585),fill=MUTED);label(d,325,740,'CELL');label(d,1080,740,'LOAD');label(d,680,267,'DIRECT CURRENT',CYAN);save(im,3)
im,d=canvas(4,'One cell to an array');panel(d,120,375,220,220,1,1);arrow(d,(355,480),(470,480));panel(d,490,325,340,300,3,3);arrow(d,(845,480),(940,480));panel(d,960,325,310,140,4,2);panel(d,960,480,310,140,4,2);label(d,230,700,'CELL');label(d,660,700,'MODULE');label(d,1115,700,'ARRAY');save(im,4)
im,d=canvas(5,'Convert DC to AC');d.rounded_rectangle((125,340,440,605),radius=24,fill=PANEL,outline=BLUE,width=4);d.line((175,472,390,472),fill=GOLD,width=10);d.line((175,508,390,508),fill=GOLD,width=5);label(d,280,390,'DC',GOLD,50);arrow(d,(445,480),(545,480));d.rounded_rectangle((555,340,845,605),radius=24,fill=WHITE);label(d,700,470,'INVERTER',NAVY,32);arrow(d,(850,480),(950,480));d.rounded_rectangle((960,340,1275,605),radius=24,fill=PANEL,outline=BLUE,width=4);pts=[(995+x,500+65*math.sin(x/240*4*math.pi)) for x in range(240)];d.line(pts,fill=CYAN,width=10);label(d,1115,390,'AC',CYAN,50);label(d,700,695,'CONVERSION',MUTED);save(im,5)
im,d=canvas(6,'Use power where needed');panel(d,130,365,350,250);arrow(d,(490,485),(620,485));d.rounded_rectangle((630,420,850,550),radius=20,fill=WHITE);label(d,740,485,'INVERTER',NAVY,28);d.line((850,485,920,485),fill=CYAN,width=12);arrow(d,(920,485),(1015,350));arrow(d,(920,485),(1015,620));house(d,1025,260,220,200);label(d,1130,500,'HOME',WHITE,30);d.line([(1100,530),(1130,680),(1160,530)],fill=WHITE,width=8);d.line((1080,580,1180,580),fill=WHITE,width=5);d.line((1070,620,1190,620),fill=WHITE,width=5);label(d,1130,740,'GRID',WHITE,30);save(im,6)
im,d=canvas(7,'Storage is optional');panel(d,130,365,330,230);arrow(d,(472,480),(600,480));d.rounded_rectangle((600,350,1040,625),radius=35,outline=CYAN,width=10);d.rectangle((1044,430,1080,545),fill=CYAN)
for i in range(4):d.rounded_rectangle((635+i*94,385,710+i*94,590),radius=9,fill=GOLD if i<3 else PANEL)
label(d,820,705,'BATTERY',WHITE);label(d,290,705,'PV ARRAY',WHITE);save(im,7)
im,d=canvas(8,'The energy journey');sun(d,180,445,65);panel(d,370,370,240,160,3,2);d.rounded_rectangle((760,370,955,530),radius=20,fill=WHITE);label(d,857,450,'INVERTER',NAVY,25);house(d,1100,350,180,180)
for a,b in [((285,445),(350,445)),((620,445),(747,445)),((965,445),(1085,445))]:arrow(d,a,b)
for x,s in [(180,'LIGHT'),(490,'DC'),(857,'AC'),(1190,'USE')]:label(d,x,640,s,CYAN,32)
save(im,8)
