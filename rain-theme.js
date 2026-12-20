window.RainStudio=(()=>{
'use strict';
const faces={Long:'龙藏体',Wen:'霞鹜文楷 · 轻',Ma:'马善政楷体'};
const id=s=>document.getElementById(s);
const bg=new Image();
let ready=false,pending=null;
function load(){
 if(!pending){
  bg.src='rain-canopy.png';
  pending=Promise.all([bg.decode(),...Object.keys(faces).map(async f=>{
    const result=await document.fonts.load('56px '+f,'雨');
    if(!result.length)throw Error('没有加载字体 '+faces[f]);
  })]).then(()=>{ready=true}).catch(err=>{pending=null;throw err});
 }
 return pending;
}
function normalize(value){
 const spacing=value?.spacing;
 return {...RainScene.settings(value),face:Object.hasOwn(faces,value?.face)?value.face:'Long',
  spacing:Number.isFinite(spacing)?Math.round(Math.max(0,Math.min(70,spacing))):44};
}
function create(){
let c,face,zoom,gap,scenes=[],cache=new Map(),lastKey;
let region=null,positions=null,customScene=false,shade=0;


const W=1672,H=940.5,TAU=2*Math.PI;
const lines=[
 ['我又想起了你',539,692,43,53,.18,[0,.31,.57,.94,1.27,1.7]],
 ['在雨落下的瞬间',1071,426,58,75,3,[0,.26,.55,.86,1.21,1.47,1.77]],
 ['风从街角吹过',1122,696,51,65,6,[0,.33,.57,.82,1.15,1.59]],
 ['只剩雨声',886,393,60,78,9,[0,.39,.78,1.25]]
];
const sat=x=>Math.min(1,Math.max(0,x));
const ease=x=>{x=sat(x);return x*x*(3-2*x)};
let seed=52745;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const field=Float32Array.from({length:65536},rand);
function noise(x,y) {
 const a=Math.floor(x),b=Math.floor(y),u=ease(x-a),v=ease(y-b),k=(a+256*b)&65535;
 return ((1-u)*field[k]+u*field[(k+1)&65535])*(1-v)+((1-u)*field[(k+256)&65535]+u*field[(k+257)&65535])*v;
}
function fbm(x,y) {return .43*noise(x/56,y/56)+.24*noise(x/21,y/21)+.16*noise(x/8,y/8)+.10*noise(x/3,y/3)+.07*noise(x,y)-.5}
// Each letter has one fixed release point on its ink. No moving object on entry.
function makeInk(q,baseline,size,idx,line) {
 let state=(Math.imul(line+3,175121)+Math.imul(idx+8,442673)+Math.imul(q.ch.codePointAt(0),601))>>>0;
 const rng=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
 const stagger=rng()*.38;
 const side=Math.max(32,Math.ceil(size*1.5*2)), unit=side/1.5;
 const plate=document.createElement('canvas');plate.width=plate.height=side;
 const ink=plate.getContext('2d',{willReadFrequently:true});
 ink.fillStyle='#f4f9fd';ink.textAlign='center';ink.textBaseline='middle';
 ink.font=unit+'px '+face+',Wen,serif';
 ink.fillText(q.ch,side*.5,side*.5+.025*unit);
 const image=ink.getImageData(0,0,side,side), pixels=image.data;
 const opaque=[],active=[];
 for(let i=3;i<pixels.length;i+=4){
  if(pixels[i]>110)opaque.push((i-3)/4);
  if(pixels[i])active.push((i-3)/4)
 }
 if(!active.length)return ()=>{};
 const pool=opaque.length?opaque:active;
 const sample=()=>pool[Math.floor(rng()*pool.length)];
 const px=i=>(i%side+.5-side*.5)/unit;
 const py=i=>(Math.floor(i/side)+.5-side*.5)/unit;
 const origin=sample(),ox=px(origin),oy=py(origin),salt=384*rng();
 const phase=(x,y)=>Math.max(0,.345*Math.hypot(x-ox,(y-oy)*.88)
    +.115*(noise(7.6*x+salt,6.5*y)-.5)+.038*(noise(x*23,y*37+salt)-.5));
 const times=Float32Array.from(active,i=>phase(px(i),py(i)));
 const alpha=Uint8ClampedArray.from(active,i=>pixels[4*i+3]);
 const inklets=[];
 const amount=Math.min(11,Math.max(3,Math.round(opaque.length/(unit*unit)*100)));
 for(let j=0;j<amount;j++){
  let p=j?sample():origin;
  for(let k=0;k<10&&inklets.some(b=>Math.abs(b.x-px(p))<.058);k++)p=sample();
  const x=px(p),y=py(p);
  inklets.push({x,y,t:j?phase(x,y)+.026:0,r:j?.009+.014*rng():.042,
    path:j?.44+rng()*1.25:1.75+rng()*.52,life:j?.25+rng()*.17:.46,
    tilt:-.074+(rng()-.5)*.073,opacity:j?.50+.38*rng():.96})
 }
 const width=size*1.5;
 let previous=-1;
 return function(a,remaining,span) {
  const t=remaining+.15-stagger;
  if(a<0||t>1.02)return;
  const visible=ease((a-.018)/Math.min(.32,span*.18));
  if(!visible)return;
  if(t<.63){
   if(t>0||previous>0){
    for(let k=0;k<active.length;k++){
     const f=ease((t-times[k])/.146);
     pixels[active[k]*4+3]=alpha[k]*(1-f)
    }
    ink.putImageData(image,0,0)
   }
   c.save();c.globalAlpha=.97*visible;
   if(visible<.95)c.filter='blur('+(3.6*(1-visible)).toFixed(1)+'px)';
   c.drawImage(plate,q.x-width/2,baseline-width/2,width,width);c.restore()
  }
  previous=t;
  if(t<=0)return;
  c.save();c.translate(q.x,baseline);c.scale(size,size);
  for(const b of inklets){
   const u=(t-b.t)/b.life;
   if(u<=0||u>=1)continue;
   const travel=b.path*(.09*u+.91*u*u);
   const len=Math.min(travel,(b.r*4+.42*u)*(.85+.15*Math.sin(6*u)));
   const r=b.r*(1-.54*u),w=r*(.85+.78*u);
   c.save();c.translate(b.x+travel*b.tilt,b.y+travel);c.rotate(-b.tilt);
   c.globalAlpha=visible*b.opacity*ease(u/.115)*(1-ease((u-.29)/.71));
   const tail=c.createLinearGradient(0,-len,0,0);
   tail.addColorStop(0,'#d6eafa00');tail.addColorStop(.68,'#dceef6aa');tail.addColorStop(1,'#f6fdff');
   c.fillStyle=tail;c.beginPath();c.moveTo(0,-len);c.lineTo(r,0);c.lineTo(-r,0);c.closePath();c.fill();
   c.fillStyle='#f6fdff';c.beginPath();c.ellipse(0,0,r,w,0,0,TAU);c.fill();
   c.restore()
  }
  c.restore()
 }
}

function stain([words,x,y,size,spacing,at,times],j){
 const glyphs=[...words];
 const drops=glyphs.map((ch,i)=>({ch,x:x+(i-(glyphs.length-1)/2)*spacing,y:y+(rand()-.5)*size*.46,t:times[i],r:size*(1.38+rand()*.67)}));
 const w=(glyphs.length-1)*spacing+size*6,h=size*5.6;
 const left=x-w/2,top=y-h/2;
 const letters=drops.map((q,i)=>makeInk(q,y,size,i,j));
 const layer=document.createElement('canvas'),res=.65;
 layer.width=Math.ceil(w*res);layer.height=Math.ceil(h*res);
 const d=layer.getContext('2d'),im=d.createImageData(layer.width,layer.height),data=im.data;
 const n=layer.width*layer.height;
 const tint=new Float32Array(n),time=new Float32Array(n),fade=new Float32Array(n);
 for(let py=0,p=0;py<layer.height;py++)for(let px=0;px<layer.width;px++,p++){
   const X=left+px/res,Y=top+py/res;
   const a=fbm(X,Y),b=fbm(X-395,Y+163);
   const xx=X+a*size*.57, yy=Y+b*size*.69;
   let fill=0,start=100;
   for(const q of drops){
     const r=Math.hypot((xx-q.x)/.98,yy-q.y)/q.r;
     fill+=Math.exp(-1.47*r*r);
     start=Math.min(start,q.t+.76*r*r+.15*a);
   }
   const wet=fill*(.9+a*.45);
   tint[p]=(1-Math.exp(-wet*1.52))*(.64+.36*ease((wet+.16*a-.12)*5))*(1+.25*b);
   // Feather the stain at the boundary instead of cutting a dark rectangle into the picture.
   if(region){
     const edge=Math.min(X-region.x*W,(region.x+region.w)*W-X,Y-region.y*H,(region.y+region.h)*H-Y);
     tint[p]*=ease(edge/(size*.58));
   }
   time[p]=start;fade[p]=a*.72+b*.28;
   data[p*4]=19;data[p*4+1]=44;data[p*4+2]=64;
 }
 return function(t){
  const age=t-at,span=times.span||3,last=j===scenes.length-1;
  const rem=age-span+Math.min(last ? .97 : .22,span*.3);
  if(age<0||rem>1.55)return;
  for(let i=0;i<n;i++){
    const on=ease((age-time[i]+.035)/.34);
    const dry=1-ease((rem+.13+fade[i]*.65)/.87);
    data[i*4+3]=Math.round(126*tint[i]*on*dry);
  }
  d.putImageData(im,0,0);c.drawImage(layer,left,top,w,h);
  for(let i=0;i<drops.length;i++){
   const q=drops[i],a=age-q.t;
   if(a>=0&&q.ch.trim())letters[i](a,rem,span);
  }
 }
}
function wave(x,y,t,maxR,intensity,life){
 const u=t/life;
 if(u<=0||u>1)return;
 c.save();c.translate(x,y);c.rotate(.09*Math.sin(x));c.scale(1,.81+.1*Math.cos(y));
 for(let k=0;k<3;k++){
   const v=(u-k*.089);
   if(v<=0)continue;
   const r=maxR*(1-Math.pow(1-v,2.3));
   const alpha=intensity*Math.pow(1-u,1.7)*(1-k*.22)*ease(v/.05);
   const th=Math.max(.7,r*.046);
   const g=c.createRadialGradient(0,0,Math.max(0,r-2*th),0,0,r+2*th);
   g.addColorStop(0,'#102b4200');g.addColorStop(.32,'#1b395453');g.addColorStop(.59,'#deedff73');g.addColorStop(.76,'#cdeafb11');g.addColorStop(1,'#ccedff00');
   c.globalAlpha=alpha;c.fillStyle=g;
   const e=r+2*th;c.fillRect(-e,-e,2*e,2*e);
 }
 c.restore();
}
const rain=Array.from({length:148},()=>({x:rand()*W,y:rand()*H,t:rand()*12,r:17+rand()*40,life:.48+rand()*.82,alpha:.24+rand()*.48}));
const drizzle=Array.from({length:135},()=>({x:rand()*W,y:rand()*H,rate:10+Math.floor(rand()*12),h:26+rand()*73,a:.026+rand()*.049}));
function paintLyrics(t){
 const live=[];
 for(let i=scenes.length-1;i>=0;i--){
  const s=scenes[i]; if(t<s[5])continue;
  if(t>s[5]+(s[6].span||3)+1.55)break;
  live.unshift(i);if(live.length===3)break
 }
 for(const i of live){
  if(!cache.has(i)){
   const [str,x,y,base,,at,times]=scenes[i],len=Array.from(str).length;
   const room=Math.min(2*(W-x-48),2*(x-52),x<700?910:1230);
   const size=positions?positions[i].size:Math.min(base*zoom,room/(1+(len-1)*(1+gap)));
   seed=18347+1009*i;
   cache.set(i,stain([str,positions?.[i].x??x,positions?.[i].y??y,size,size*(1+gap),at,times],i));
  }
  cache.get(i)(t)
 }
 for(const i of cache.keys())if(!live.includes(i))cache.delete(i)
}
function draw(t,background){
 c.setTransform(c.canvas.width/W,0,0,c.canvas.width/W,0,0);c.globalAlpha=1;
 if(customScene){
   c.fillStyle='#273e50';c.fillRect(0,0,W,H);
   if(background)RainScene.cover(c,background,W,H);
 }else{
   c.drawImage(bg,0,0,W,H);
 }
 if(shade>0){
   c.fillStyle='rgba(0,0,0,'+shade/100+')';c.fillRect(0,0,W,H);
 }
 if(!customScene)drawCanopyRain(t);
 c.save();
 if(region){
   c.beginPath();c.rect(region.x*W,region.y*H,region.w*W,region.h*H);c.clip();
 }
 paintLyrics(t);
 c.restore();
 if(customScene)return;
 c.fillStyle='#e8f4fa';c.globalAlpha=.59;c.fillRect(1358,38,39,.88);
 c.textAlign='left';c.textBaseline='middle';c.font='10px "Segoe UI",sans-serif';
 [...'LYRIC VISUALIZER'].forEach((v,i)=>c.fillText(v,1427+i*14.15,38));c.globalAlpha=1;
}
function drawCanopyRain(t){
 c.lineWidth=.95;c.strokeStyle='#e1f5ff';
 for(const p of drizzle){
   const y=((p.y+t*p.rate*(H+100)/12)%(H+100))-90;
   const x=p.x-y*.125;
   if(x<1400&&y>70)continue;
   c.globalAlpha=p.a;c.beginPath();c.moveTo(x,y);c.lineTo(x-p.h*.125,y+p.h);c.stroke();
 }
 c.globalAlpha=1;
 for(const q of rain){
   if(q.x>1600-.32*(q.y-370)||Math.abs(q.x-348+.25*q.y)<50)continue;
   const a=(t+12-q.t)%12;
   if(a>q.life*2)continue;
   const g=c.createRadialGradient(q.x,q.y,0,q.x,q.y,q.r*.63*(1+.26*a));g.addColorStop(0,'#16334b56');g.addColorStop(1,'#14324a00');
   c.fillStyle=g;c.globalAlpha=q.alpha*(1-ease(a/(q.life*2)));c.fillRect(q.x-q.r,q.y-q.r,2*q.r,2*q.r);c.globalAlpha=1;
   wave(q.x,q.y,a,q.r,q.alpha,q.life);
 }
}

function configure(project,lyrics,parse,duration,placeholder){
 const style=project.rain;
 customScene=!!(style.backgroundName||style.image);
 shade=style.shade||0;
 const font=project.fonts.rainLyric,custom=window.SongcutStudioFonts?.get(font);
 const nextFace=custom?.family||style.face;
 const key=JSON.stringify([nextFace,project.fontSizes.rainLyric,style.spacing,style.area,style.seed,duration,placeholder,lyrics.map(l=>[l.time,l.text,l.wordMs])]);
 if(lastKey===key)return;
 lastKey=key;cache.clear();
 face=nextFace;zoom=1.22*(project.fontSizes.rainLyric||100)/100;gap=style.spacing/100;
 region=style.area;
 const place=()=>region?RainScene.layout(region,style.seed,scenes.map(([text,,,base])=>({
   count:Array.from(text).length,size:base*zoom,tracking:1+gap
 }))):null;
 if(placeholder){scenes=lines;positions=place();return}
 const rows=[];
 for(const line of lyrics){
  const text=line.text.replace(/<\d+:\d+(?:[.:]\d+)?>/g,'').trim();
  const t=parse(line.time);
  if(!text||!Number.isFinite(t)||t>=duration)continue;
  if(rows.length&&rows.at(-1).t===t)rows.at(-1).text+='　'+text;
  else rows.push({text,t,line});
 }
 scenes=rows.map(({text,t,line},i)=>{
   const cues=line.wordMs&&window.SongcutTiming.characters(line,t,rows[i+1]?.t??duration);
   const span=Math.max(.06,Math.min(cues?Math.max(7,cues.at(-1)-t+1.5):7,(rows[i+1]?.t??duration)-t));
   const [x,y,size]=[[1071,426,58],[589,697,49],[1130,642,55],[913,399,55]][i%4];
   const count=[...text].length;
   const times=Array.from(text,(_,n)=>cues?.[n]!=null?cues[n]-t:n/Math.max(1,count-1)*Math.min(4.4,span*.65));
   times.span=span;
   return [text,x,y,size,0,t,times]
 });
 positions=place();
}
function render(context,time,background){
 c=context;c.save();
 try{
  if(!ready){c.fillStyle='#60778d';c.fillRect(0,0,c.canvas.width,c.canvas.height);return}
  c.globalAlpha=1;c.globalCompositeOperation='source-over';c.filter='none';
  c.textAlign='left';c.textBaseline='alphabetic';draw(time,background)
 }finally{c.restore()}
}
return {configure,render}
}
return {normalize,create,load,faces,ready:()=>ready}
})();

