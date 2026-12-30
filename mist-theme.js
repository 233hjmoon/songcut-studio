// 雾窗 • all animation is sampled at the requested media timestamp.
(function(root){
  "use strict";
  const geometry=root.RainScene||(typeof require==="function"&&require("./rain-scene.js"));
  const bounded=(v,min,max,d)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):d;
  function normalize(v){
    return {...geometry.settings(v),
      useVideo:v?.useVideo===true,translation:v?.translation!==false,
      whole:v?.whole!==false, speed:bounded(v?.speed,.5,2,1),
      strength:bounded(v?.strength,0,100,90),size:bounded(v?.size,40,140,94),
      direction:Number.isInteger(v?.direction)&&v.direction>=0&&v.direction<6?v.direction:-1};
  }

  const clip=x=>Math.max(0,Math.min(1,x));
const soft=x=>{x=clip(x);return x*x*(3-2*x)};
// y points up in a gesture, independently of the screen's downward pixel axis.
const strokes=[
 {x: 0,y: 1,name:'向上',deg:0},   {x: 0,y:-1,name:'向下',deg:180},
 {x:-1,y: 1,name:'左上',deg:-45}, {x: 1,y: 1,name:'右上',deg:45},
 {x:-1,y:-1,name:'左下',deg:-135},{x: 1,y:-1,name:'右下',deg:135}
];
// Consume a shuffled set without replacement. A new set cannot start on the
// previous gesture, even when resuming random mode after a fixed direction.
function strokePicker(random=Math.random){
 let bag=[];
 return function pick(previous=-1){
  if(!bag.length){
   bag=strokes.map((_,i)=>i);
   for(let i=bag.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [bag[i],bag[j]]=[bag[j],bag[i]];
   }
  }
  if(bag[0]===previous){
   if(bag.length===1){bag=[];return pick(previous)}
   const j=1+Math.floor(random()*(bag.length-1));
   [bag[0],bag[j]]=[bag[j],bag[0]];
  }
  return bag.shift();
 }
}


  // Fast phrases share the same cleared patch. An empty timestamp explicitly
  // ends a phrase. Long instrumental sections return to untouched glass.
  function timeline(lines,parse,duration,seed){
    let state=seed>>>0,previous=-1;
    const pick=strokePicker(()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296));
    const groups=[];
    let group;
    for(let i=0;i<lines.length;i++){
      const line=lines[i],at=parse(line.time);
      const next=Math.min(duration,i+1<lines.length?parse(lines[i+1].time):duration);
      if(!Number.isFinite(at)||!(next>at))continue;
      if(!line.text.trim()){group=null;continue}
      if(!group||Math.round(1000*(at-group.last))>=3200){
        group={start:at,dir:pick(previous),rows:[]};
        previous=group.dir;groups.push(group);
      }
      const words=root.SongcutTiming?.cues(line,at,next);
      group.rows.push({line,at,next});
      group.last=at;
      group.end=Math.min(next,Math.max(at+7.4,(words?.times.at(-1)??at)+1.6));
    }
    return groups;
  }
  function sample(groups,t,speed){
    let lo=0,hi=groups.length;
    while(lo<hi){const i=(lo+hi)>>1;if(groups[i].start<=t)lo=i+1;else hi=i}
    const group=groups[lo-1];
    const vapor=groups.length?soft((t+.15)/Math.min(1.2,groups[0].start+.15)):1;
    if(!group||t>=group.end)return {rise:0,fall:0,close:0,vapor,lit:0,dir:0};
    const {start,end,dir,rows}=group;
    const age=t-start,d=Math.min(end,rows[0].next)-start;
    const fade=Math.min(.89,(end-rows.at(-1).at)*.24);
    const pace=1+(speed-1)*(.54+.46*soft((d-1.35)/2.4));
    const rate=Math.max(pace,Math.min(2.238,.735*d)/(d*.95));
    const up=Math.min(1.14,.38*d)/rate,down=Math.min(.99,.319*d)/rate;
    const pause=Math.min(.108,.036*d)/rate;
    let i=0;
    while(i+1<rows.length&&t>=rows[i+1].at)i++;
    const row=rows[i];
    const incoming=i===0?1:.52+.48*soft((t-row.at)/Math.min(.065,(row.at-rows[i-1].at)*.14));
    const outgoing=i+1===rows.length?1:.52+.48*soft((row.next-t)/Math.min(.065,(row.next-row.at)*.13));
    return {line:row.line,dir,rise:clip(age/up),fall:clip((age-up-pause)/down),
      close:2.14*(1+(t-end)/fade)-.36,vapor,lit:incoming*outgoing};
  }

  // Typeset the actual project, including custom fonts, inside a padded RGBA
  // texture. Subtitles stay attached when the line wraps or the user moves it.
  function lettering(){
    const c=document.createElement("canvas");c.width=1280;c.height=360;
    const g=c.getContext("2d"),type=root.WinterType;
    return function print(key){
      g.clearRect(0,0,1280,360);
      if(!key)return c;
      const [text,translation,font,subFont,hint,subHint,maxHeight]=JSON.parse(key);
      const main=type.plain(g,text,font,{center:0,hint,maxWidth:1080});
      const sub=translation?type.plain(g,translation,subFont,{center:0,hint:subHint,role:"translation",maxWidth:1070}):null;
      const gap=sub?Math.min(main.point*.24,23):0;
      const height=main.bottom-main.top+gap+(sub?sub.bottom-sub.top:0);
      const scale=Math.min(1,maxHeight/Math.max(1,height));
      g.save();g.translate(640,180);g.scale(scale,scale);
      g.translate(-960,-height/2-main.top);
      g.fillStyle="#fff";g.shadowColor="rgba(0,0,0,.93)";g.shadowBlur=11;g.shadowOffsetY=3;
      type.draw(g,main,1);
      if(sub){g.translate(0,main.bottom+gap-sub.top);g.shadowBlur=6;type.draw(g,sub,.96)}
      g.restore();
      return c;
    };
  }

  let assets,pending;
  function load(){
    if(!pending){
      const night=new Image(),glass=new Image();
      night.src="mist-night.png";glass.src="mist-glass.png";
      pending=Promise.all([night.decode(),glass.decode(),root.WinterType.load()])
        .then(()=>{assets={night,glass}})
        .catch(e=>{pending=null;throw e});
    }
    return pending;
  }

  // Software fallback for WebViews where GPU rendering is unavailable.
  function software(canvas,plate){
    const g=canvas.getContext("2d"),print=lettering();
    const field=document.createElement("canvas");field.width=1920;field.height=1080;
    const f=field.getContext("2d");
    let key=null,letters;
    return (s,density,whole,x,y,scale,dir)=>{
      if(key!==s.line){key=s.line;letters=print(key)}
      const {x:dx,y:dy}=strokes[dir],life=1-soft(s.close);
      g.clearRect(0,0,1920,1080);
      if(whole){g.save();g.globalAlpha=.69;g.drawImage(plate,0,0,1920,1080);g.restore()}
      f.clearRect(0,0,1920,1080);f.save();
      f.translate(x*1920,y*1080);f.scale(scale,scale);
      const mist=f.createRadialGradient(0,0,120,0,0,900);
      mist.addColorStop(0,"#dce6f3a8");mist.addColorStop(1,whole?"#b6cede63":"#b6cede00");
      f.fillStyle=mist;f.globalAlpha=density*s.vapor;
      f.fillRect(-1920/scale,-1080/scale,3840/scale,2160/scale);
      f.globalCompositeOperation="destination-out";
      f.globalAlpha=life*soft(s.rise/.3)*(.62+.3*s.fall);
      f.transform(1,0,-dx*dy*.1,dy,0,0);
      f.filter="blur(19px)";
      for(let i=-2;i<=2;i++){
        f.beginPath();
        f.ellipse(i*204+dx*52*soft(s.rise),100-108*soft(s.rise),160,64+106*soft(s.rise)+26*s.fall,0,0,Math.PI*2);
        f.fillStyle="#000";f.fill();
      }
      f.restore();g.drawImage(field,0,0);
      g.save();g.translate(x*1920,y*1080);g.scale(scale,scale);
      g.globalAlpha=life*s.lit*soft(s.rise/.74);g.drawImage(letters,-640,-180);g.restore();
    };
  }
  let engine;
  function init(){
    const make=()=>Object.assign(document.createElement("canvas"),{width:1920,height:1080});
    const canvas=make();
    try{
      const draw=createMist(canvas,assets.glass);
      canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();engine=null});
      return {canvas,draw,software:false};
    }catch(e){
      console.warn("雾窗使用兼容绘制",e.message);
      const fallback=make();
      return {canvas:fallback,draw:software(fallback,assets.glass),software:true};
    }
  }
  function render(g,t,project,lines,parse,duration,source,layerOnly=false){
    const style=project.mist;
    if(!layerOnly){
      g.fillStyle="#0f213a";g.fillRect(0,0,1920,1080);
      if(!assets)return;
      geometry.cover(g,source||assets.night,1920,1080);
      if(style.shade){g.fillStyle="rgba(4,13,23,"+style.shade/100+")";g.fillRect(0,0,1920,1080)}
    }
    if(!assets)return;
    engine ||= init();
    const groups=timeline(lines,parse,duration,style.seed);
    const s=sample(groups,t,style.speed);
    const a=style.area,x=a?a.x+a.w/2:.5,y=a?a.y+a.h/2:.5;
    const scale=Math.min(style.size/100,a?a.w*1920/1150:Infinity);
    const height=Math.floor(Math.min(302,a?a.h*1080*.86/scale:302));
    const type=root.WinterType,fonts=root.SongcutStudioFonts;
    const sub=style.translation?s.line?.translation?.trim():"";
    s.line=s.line?JSON.stringify([s.line.text.trim(),sub||"",
      fonts.select(project,"mistLyric","161px "+type.base),
      fonts.select(project,"translation","54px "+type.base),
      type.context(lines),sub?type.context(lines,"translation"):"zh",height]):"";
    engine.draw(s,style.strength/100,+style.whole,x,y,scale,style.direction<0?s.dir:style.direction);
    g.drawImage(engine.canvas,0,0);
  }

  const vertex=`#version 300 es
precision highp float;
out vec2 uv;
void main(){
 vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 uv=p;gl_Position=vec4(2.*p-1.,0.,1.);
}
`;
const material=`#version 300 es
precision highp float;
in vec2 uv;
layout(location=0) out vec4 fields;
layout(location=1) out vec4 details;
uniform sampler2D seeds;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float n(vec2 q){
 vec2 k=floor(q),f=fract(q);
 return texture(seeds,(k+f*f*(3.-2.*f)+.5)/512.).x;
}
float fnoise(vec2 q){
 mat2 m=mat2(1.63,1.21,-1.21,1.63);
 return .42*n(q)+.27*n(m*q+13.57)+.16*n(m*m*q+17.01)+.1*n(m*m*m*q)+.05*n(m*m*m*m*q);
}
float beads(vec2 p,float size,float gate){
 vec2 cell=floor(p/size);
 vec4 d=texture(seeds,(cell+.5)/512.);
 if(d.b>gate)return 0.;
 vec2 pos=fract(p/size)-.5+(d.rg-.5)*.54;
 float rad=(.048+.185*sq(d.a));
 vec2 h=pos*vec2(1.,.96+d.b*.13)/rad;
 float l=length(h);
 if(l>1.45)return 0.;
 float blade=1.-smoothstep(.91,1.42,l);
 float hilight=exp(-dot(h-vec2(.28,.64),h-vec2(.28,.64))*9.);
 float shade=exp(-dot(h-vec2(-.14,-.38),h-vec2(-.14,-.38))*2.);
 float ring=exp(-sq((l-.86)*6.));
 return (hilight*.9-shade*.54+ring*.13+.22*h.y)*blade*smoothstep(.24,1.61,rad*size);
}
void main(){
 vec2 p=uv*vec2(1920.,1080.);
 vec2 df=vec2(fnoise(p/154.+18.3),fnoise(p/189.-3.7))-.5;
 vec2 a=p+df*48.;
 float coarse=fnoise(a/185.);
 float mid=fnoise(a/38.+26.);
 float fine=n(p/4.1+df*5.);
 float dust=texture(seeds,(floor(p)+.5)/512.).g;
 float fog=(coarse-.5)*.76+(mid-.5)*.46+(fine-.5)*.13;
 float wet=beads(p,8.8,.40)+beads(p+93.,16.8,.24)+beads(p+17.,4.6,.56);
 float m=smoothstep(.27,.66,coarse*.35+mid*.65);
 float sh=clamp(wet*(.5+.53*m)+.3*(fine-.5)+.29*(dust-.5),-1.,1.);
 vec2 local=(p-vec2(956.,534.)+df*vec2(158.,110.))/vec2(848.,352.);
 float eps=length(local)+.082*(mid-.5)+.074*(coarse-.5);
 float vaporField=1.-smoothstep(.54,1.12,eps);
 vec2 steam=vec2((p.x-960.)/750.,(p.y-537.)/396.);
 float breath=.5+.09*(coarse-.5)+.06*(mid-.5)+.37*(n(a/380.)-.5)+.12*(n(a/115.)-.5);
 fields=vec4(vaporField,clamp(.5+fog,0.,1.),.5+.5*sh,sat(breath-.205*length(steam)+.13));
 // Two independent films follow the upstroke and the return path. Each is fixed to the pane once the palm passes.
 vec2 r=p-vec2(960.,540.);
 float dragU=r.x+.158*r.y+29.*sin(r.y*.0092+.30)+df.x*6.;
 float dragD=r.x-.22*r.y+17.*sin(r.y*.008-.97)+df.y*5.;
 vec2 str=vec2(0.);
 for(int i=0;i<2;i++){
   float coord=i==0?dragU:dragD+91.;
   float along=(p.y+33.)/440.;
   float a=.35*n(vec2(coord/18.,along))+.28*n(vec2(coord/6.,along*1.3))+.22*n(vec2(coord/2.7,along*1.81))+.15*n(vec2(coord/1.5,along*3.1));
   float ridge=.5+.5*sin(coord*.146+2.5*sin(coord*.025)+.4*along);
   str[i]=sat(.33+(a-.5)*1.5+.12*pow(ridge,5.));
 }
 float micro=sat(.5+(dust-.5)*.48+(fine-.5)*.29+wet*.71);
 float scatter=beads(p+331.,18.,.45)+beads(p+22.,13.,.65)+beads(p+713.,5.,.9);
 details=vec4(sat(.5+scatter*.6),str.x,str.y,micro);
}
`;
const mist=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 frag;
uniform sampler2D surface;
uniform sampler2D letters;
uniform sampler2D shine;
uniform sampler2D glass;
uniform vec4 beat;
uniform vec2 axis;
uniform float density;
uniform float whole;
uniform float lineStrength;
uniform vec3 placement;
float sat(float n){return clamp(n,0.,1.);}
float sq(float p){return p*p;}
float bell(float p){return exp(-p*p);}
vec4 lay(vec4 back,vec3 color,float opacity){
 float a=sat(opacity);return back*(1.-a)+vec4(color*a,a);
}
// Signed pressure footprint of a pad after travelling between two heights.
float mark(float x,float y,float start,float stop,float halfWidth,float depth){
 float signY=start>0.?-1.:1.;
 float farY=(y-stop)*signY;
 float origin=(start-y)*signY;
 float lengthwise=max(0.,max(farY/depth,origin/(depth*.67)));
 return length(vec2(x/halfWidth,lengthwise));
}
float unionSoft(float a,float b,float radius){
 float h=max(radius-abs(a-b),0.)/radius;
 return min(a,b)-.25*radius*h*h;
}
float ease(float z){z=sat(z);return z*z*(3.-2.*z);}
void main(){
 vec2 q=vec2(uv.x,1.-uv.y);
 vec2 area=(q-placement.xy)/placement.z+.5;
 vec2 p=area*vec2(1920.,1080.);
 vec4 data=texture(surface,q),micro=texture(shine,area);
 vec4 gr=texture(glass,q);
 vec4 outp=vec4(gr.rgb*gr.a,gr.a)*whole*.69;
 float contact=beat.x, down=beat.y, endFog=beat.z, cur=beat.w;
 float mass=data.g-.5;
 float patina=(data.b-.5)*2.;
 float breath=data.a;
 float grit=texture(shine,q).a-.5;
 float bead=(micro.r-.5)*2.;
 vec2 border=min(area,1.-area);
 float c=texture(surface,area).r*smoothstep(.0,.061,min(border.x,border.y));
 float windowArea=mix(c,.84+.16*c,whole);
 if(windowArea<.0001){frag=outp;return;}
 float f=cur;
 float bloom=smoothstep(-.06,1.,f+(breath-.45)*.64+mass*.063+grit*.017)*smoothstep(0.,.52,f);
 float cloud=.429+.224*c+.286*mass+.109*patina+.049*grit;
 float vapour=sat((.038*whole+bloom*(1.-.038*whole))*cloud*density*windowArea);
 vec2 loc=p-vec2(960.,540.);
 // Orient only the hand. The glass, beads, light and type stay in screen space.
 // The wrist rolls into the far fingers, then the trailing edge catches up.
 float diagonal=abs(axis.x);
 vec2 h=loc*vec2(axis.x<-.5?-1.:1.,axis.y);
 float roll=smoothstep(-540.,540.,h.x);
 float Y=h.y+diagonal*.063*h.x;
 float X=h.x*mix(1.,.942,diagonal)+diagonal*.72*Y;
 contact=sat((beat.x-.32*diagonal*roll)/(1.-.32*diagonal));
 down=sat((beat.y-.27*diagonal*(1.-roll))/(1.-.27*diagonal));
 float arcU=X+.158*Y+29.*sin(Y*.0092+.30);
 float arcD=X-.22*Y+17.*sin(Y*.008-.97);
 float p1=ease(contact*1.003+.007);
 float p2=ease(contact*1.01+.003);
 float p3=ease((contact-.057)*1.069+.002);
 float p4=ease((contact-.095)*1.104+.001);
 float a=mark(arcU+410.,Y,107.,mix(107.,-76.,p1),161.,93.);
 float b=mark(arcU+161.,Y,143.,mix(143.,-151.,p2),172.,98.);
 float k=mark(arcU-107.,Y,132.,mix(132.,-123.,p3),180.,94.);
 float d=mark(arcU-367.,Y,147.,mix(147.,-51.,p4),181.,89.);
 float palm=unionSoft(unionSoft(a,b,.39),unionSoft(k,d,.44),.36);
 float turn=ease((down-.022)*1.041);
 float da=mark(arcD+369.,Y,-87.,mix(-87.,120.,ease((down-.09)*1.13)),223.,91.);
 float db=mark(arcD+131.,Y,-120.,mix(-120.,129.,ease((down-.047)*1.05)),187.,92.);
 float dc=mark(arcD-136.,Y,-132.,mix(-132.,159.,turn),201.,116.);
 float dd=mark(arcD-400.,Y,-82.,mix(-82.,110.,ease(down*1.16)),188.,104.);
 float palm2=unionSoft(unionSoft(da,db,.53),unionSoft(dc,dd,.45),.36);
 // A little water is trapped in the gaps. The return redistributes it, especially at the ends.
 vec2 trails=texture(shine,vec2(X,Y)/vec2(1920.,1080.)+.5).gb;
 float ridgeUp=trails.x-.4,ridgeDn=trails.y-.4;
 float rough=mass*.20+.045*grit+.012*patina;
 float push=.82+.13*ease(contact*2.5)+.04*sin(3.14*contact);
 float du=palm+rough+.127*ridgeUp;
 float dv=palm2+rough+.182*ridgeDn;
 float press=ease(contact/.245);
 float second=ease(down/.22);
 float A=(1.-smoothstep(.67,1.18,du/push))*press;
 float B=(1.-smoothstep(.62,1.13,dv))*second;
 float dryA=A*sat(.594-.28*ridgeUp-.084*patina-.072*du);
 float dryB=B*sat(.80-.305*ridgeDn-.058*patina-.027*dv);
 float recovery=ease(endFog+.67*mass+.095*grit+.054*patina+.20*(breath-.5)-.10*sat(abs(loc.y)/180.));
 float life=1.-recovery;
 float cleared=(dryA+dryB*(1.-dryA))*life;
 float rimU=bell((du-.93*push)*12.0)*press*(1.-B)*(.94-.33*down);
 float rimD=bell((dv-.914)*11.5)*second*(1.15+.4*sin(3.1415*turn));
 float wetEdge=sat(rimU+.89*rimD)*life*windowArea;
 float streakA=(.017+.079*min(1.,du))*smoothstep(.07,.47,ridgeUp)*A*(1.-.85*B);
 float streakB=(.024+.101*min(1.,dv))*smoothstep(.09,.5,ridgeDn)*B;
 float water=windowArea*life*(streakA+streakB)+wetEdge*(.04+.5*bead+.18*patina);
 float fog=sat(vapour*(1.-cleared)+water);
 float light=.48+.44*sin(p.x*.0044+1.8)+.11*cos(p.y*.008);
 vec3 hue=mix(vec3(.66,.758,.813),vec3(.842,.892,.923),sat(.28*light+.23+mass*.44))+.052*patina;
 outp=lay(outp,hue,fog);
 outp=lay(outp,vec3(.04,.098,.146),.085*cleared*windowArea);
 outp=lay(outp,vec3(.955,.983,1.),(.05+max(0.,bead)*.82)*wetEdge);
 vec2 letterUV=loc/vec2(1280.,360.)+.5;
 vec4 ink=texture(letters,letterUV);
 float pen=ink.r*ink.a;
 float mask=ease((1.22-du)/.43)*press;
 float appear=max(mask,ease((beat.x-.66)/.23));
 float v=appear*life*smoothstep(0.,.085,bloom)*lineStrength;
 vec3 ivory=mix(vec3(.892,.965,.99),vec3(1.,.988,.957),sat(.53+light*.36+mass*.3+patina*.11));
 outp=lay(outp,vec3(.02,.078,.123),ink.a*.83*v*v);
 outp=lay(outp,ivory,pen*sat(.97+.043*grit+.036*mass)*v);
 frag=outp;
}
`;
'use strict';
function createMist(canvas,glassPlate){
 const gl=canvas.getContext("webgl2",{alpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,premultipliedAlpha:true});
 if(!gl)throw new Error('当前浏览器没有开启 WebGL 2。请用开启图形加速的 Chrome 或 Edge 打开。');
 const W=canvas.width,H=canvas.height;
 function program(vs,fs){
  let pg=gl.createProgram();
  for(const [type,body] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
   const sh=gl.createShader(type);gl.shaderSource(sh,body);gl.compileShader(sh);
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));
   gl.attachShader(pg,sh);gl.deleteShader(sh);
  }
  gl.linkProgram(pg);if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pg));return pg;
 }
 const quad=program(vertex,mist),bake=program(vertex,material);
 function tex(width,height,data=null,rep=false,filter=false){
   const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
   const f=filter?gl.LINEAR:gl.NEAREST;
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,f);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,f);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,rep?gl.REPEAT:gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,rep?gl.REPEAT:gl.CLAMP_TO_EDGE);
   if(data instanceof HTMLImageElement||data instanceof HTMLCanvasElement)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,data);
   else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
   return texture;
 }
 function bind(pg,name,unit,texture){
  gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.uniform1i(gl.getUniformLocation(pg,name),unit);
 }
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
 gl.disable(gl.DITHER);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
 let v=1269673;const samples=new Uint8Array(512*512*4);
 for(let i=0;i<samples.length;i++){
  v^=v<<13;v^=v>>>17;v^=v<<5;samples[i]=v>>>24;
 }
 const noise=tex(512,512,samples,true,true);
 const base=tex(W,H),spark=tex(W,H);
 const fbo=gl.createFramebuffer();
 gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,base,0);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,spark,0);
 gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('无法初始化玻璃材质。');
 gl.viewport(0,0,W,H);gl.useProgram(bake);bind(bake,'seeds',0,noise);
 gl.drawArrays(gl.TRIANGLES,0,3);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 gl.deleteFramebuffer(fbo);gl.deleteTexture(noise);gl.deleteProgram(bake);
 const print=lettering(),atlas=new Map(),plate=tex(W,H,glassPlate);
 gl.useProgram(quad);
 bind(quad,'surface',0,base);bind(quad,'shine',2,spark);bind(quad,'glass',3,plate);
 const uniforms=Object.fromEntries(['placement','density','whole','beat','lineStrength','axis'].map(n=>[n,gl.getUniformLocation(quad,n)]));
 function glyphs(text){
   if(atlas.has(text)){const found=atlas.get(text);atlas.delete(text);atlas.set(text,found);return found}
   if(atlas.size>=8){const head=atlas.keys().next().value;gl.deleteTexture(atlas.get(head));atlas.delete(head)}
   const g=tex(1280,360,print(text),false,true);atlas.set(text,g);return g
 }
 let active=null;
 return function draw(state,strength=.9,extent=1,x=.5,y=.5,scale=.94,dir=0){
  if(active!==state.line){
   gl.activeTexture(gl.TEXTURE1);const bitmap=glyphs(state.line);
   bind(quad,'letters',1,bitmap);active=state.line;
  }
  const motion=strokes[dir]||strokes[0];
  gl.uniform2f(uniforms.axis,motion.x,motion.y);
  gl.uniform3f(uniforms.placement,x,y,scale);
  gl.uniform1f(uniforms.density,strength);gl.uniform1f(uniforms.whole,extent);
  gl.uniform4f(uniforms.beat,state.rise,state.fall,state.close,state.vapor);gl.uniform1f(uniforms.lineStrength,state.lit);
  gl.drawArrays(gl.TRIANGLES,0,3)
 }
}

  const api={normalize,timeline,sample,load,ready:()=>!!assets,render,software:()=>!!engine?.software};
  root.MistStudio=api;
  if(typeof module!=="undefined")module.exports=api;
})(globalThis);
