// Glass, airborne snow and a continuous bank for the winter preview and exports.
(function(root){
"use strict";
const {layer,glow,sky,village,curtains,random,ease}=root.WinterScene;
const W=1920,H=1080,clamp=x=>Math.max(0,Math.min(1,x)),tau=Math.PI*2;

function landscape(bg){
  const rng=random(74),aurora=curtains();
  const stars=Array.from({length:128},()=>({x:W*rng(),y:500*rng(),a:.25+.54*rng(),r:.5+1.64*rng(),rate:.63+rng()*1.85,phase:6.3*rng()}));
  const vapor=layer(110,110);
  for(let i=0;i<15;i++)glow(vapor,55+(rng()-.5)*43,55+(rng()-.5)*43,21+15*rng(),"#d6d5f5",.165);
  const plane=layer(W,H);
  plane.filter="blur(1.2px) saturate(.87)";plane.drawImage(bg,-3,-3,W+6,H+6);
  return (g,t)=>{
    g.save();g.fillStyle="#132964";g.fillRect(0,0,W,H);
    g.translate(960,520);const z=1.005+.018*ease(t/21);g.scale(z,z);g.translate(-960,-520);
    g.drawImage(plane.canvas,0,0);
    sky(g,t,stars,aurora,ease(t/20));
    village(g,t,vapor.canvas);
    g.restore();
  };
}
function noiseField(seed){
  const rng=random(seed);
  const lut=Float32Array.from({length:65536},()=>rng()-.5);
  return (x,y)=>{
    const u=Math.floor(x),v=Math.floor(y),a=ease(x-u),b=ease(y-v),n=(u+v*257)&65535;
    return (1-b)*(lut[n]*(1-a)+lut[(n+1)&65535]*a)+b*(lut[(n+257)&65535]*(1-a)+lut[(n+258)&65535]*a);
  };
}
function dampPane(){
  const rng=random(6382), noise=noiseField(941);
  const pane=layer(W,H),mist=layer(640,360),haze=layer(640,360);
  const alpha=mist.createImageData(640,360),milk=haze.createImageData(640,360);
  function damp(x,y){
    const u=x/960-1,v=y/540-1;
    const a=Math.abs(u),b=Math.abs(v);
    const scatter=noise(x/210,y/170)*.105+noise(x/80,y/90)*.074+
                  noise(x/35,y/35)*.029+noise(x/8,y/8)*.017;
    return ease((.61*Math.max(a,b)+.39*Math.hypot(a,b)+scatter-.75)*2.85);
  }
  for(let y=0;y<360;y++)for(let x=0;x<640;x++){
    const i=(y*640+x)*4,v=damp(x*3,y*3);
    alpha.data[i+3]=v*248;
    milk.data.set([207,222,238,v*(76+22*rng())],i);
  }
  mist.putImageData(alpha,0,0);haze.putImageData(milk,0,0);
  pane.drawImage(haze.canvas,0,0,W,H);
  const diffuse=(x,y,width,height,tint,power)=>{
    pane.save();pane.translate(x,y);pane.scale(1,height/width);
    glow(pane,0,0,width,tint,power);pane.restore();
  };
  diffuse(-42,416,363,700,"#f8b875",.33);
  diffuse(58,343,84,318,"#ffce8c",.27);
  diffuse(54,352,66,100,"#ffcf8c",.24);
  diffuse(102,397,33,39,"#ffe0b0",.13);
  diffuse(142,354,31,239,"#ffcd91",.088);
  diffuse(32,244,90,90,"#ffe3b0",.16);
  diffuse(1827,64,370,454,"#d5edf9",.063);
  diffuse(1984,638,242,550,"#ffd195",.126);
  diffuse(1890,601,37,295,"#ffbc65",.076);
  diffuse(1710,1012,520,290,"#fbc478",.137);
  // Condensation beads are small, asymmetrical and clustered towards the edge.
  const drop=(x,y,r,wet)=>{
    pane.save();pane.translate(x,y);pane.scale(r,r*(1.05+r*.057));
    pane.globalAlpha=wet;
    const c=pane.createRadialGradient(.1,-.11,.13,0,0,1);
    c.addColorStop(0,"#aac0da00");c.addColorStop(.65,"#2e517924");c.addColorStop(.92,"#23355778");c.addColorStop(1,"#cfe8ff27");
    pane.fillStyle=c;pane.beginPath();pane.arc(0,0,1,0,tau);pane.fill();
    pane.strokeStyle="#eef7ffac";pane.lineCap="round";pane.lineWidth=.19;
    pane.beginPath();pane.arc(0,0,.77,.84,2.01);pane.stroke();
    pane.fillStyle="#f4fbff";pane.beginPath();pane.ellipse(-.32,-.58,.21,.12,-.5,0,tau);pane.fill();pane.restore();
  };
  for(let j=0;j<39000;j++){
    const x=rng()*W,y=rng()*H,wet=damp(x,y);
    if(rng()>wet*.85)continue;
    const size=.32+.75*rng()**3;
    pane.globalAlpha=(.057+.26*rng())*wet;
    pane.fillStyle=rng()<.55?"#f4faff":"#1b4462";
    pane.fillRect(x,y,size,size);
  }
  pane.globalAlpha=1;
  for(let j=0;j<3000;j++){
    const x=rng()*W,y=rng()*H,a=damp(x,y);
    if(rng()>a*.56||y>966)continue;
    const size=1.3+rng()**5*6.9;
    if(size>4.7&&rng()<.31){
      const L=24+rng()*102;
      const line=pane.createLinearGradient(0,y-L,0,y);
      line.addColorStop(0,"#a8d9ff00");line.addColorStop(1,"#d9edf52e");
      pane.strokeStyle=line;pane.lineWidth=1.16;
      pane.beginPath();pane.moveTo(x+2,y-L);pane.bezierCurveTo(x-4,y-L*.78,x+4,y-L*.28,x,y);pane.stroke();
    }
    drop(x,y,size,Math.min(.93,a*.74+.29));
  }
  const fogged=layer(640,360),soft=layer(334,188);
  return (g,t,frost)=>{
    const settle=ease((t-16.35)/4.23);
    // Blur the scene through the glass without blurring text on its surface.
    soft.clearRect(0,0,334,188);
    soft.filter='blur('+(2.55+4*settle).toFixed(1)+'px)';
    soft.drawImage(g.canvas,0,0,334,188);
    fogged.globalCompositeOperation="copy";fogged.drawImage(soft.canvas,7,4,320,180,0,0,640,360);
    fogged.globalCompositeOperation="destination-in";
    fogged.drawImage(mist.canvas,0,0);
    g.globalAlpha=clamp(frost/70);
    g.drawImage(fogged.canvas,0,0,W,H);
    g.globalAlpha=settle*.91;
    g.drawImage(soft.canvas,7,4,320,180,0,0,W,H);
    g.globalAlpha=clamp(frost/82)*(.86+.14*ease(t/13));
    g.drawImage(pane.canvas,0,0);
    g.globalAlpha=1;
  };
}
// Natural white flecks, soft at different depths. No decorative snowflake symbol.
function powderSpeck(blur){
  const a=layer(50,50);
  const ink=a.createRadialGradient(25,25,0,25,25,25);
  ink.addColorStop(0,"#ffffff");
  ink.addColorStop(.23,blur?"#f0f6fbb6":"#f9fcffff");
  ink.addColorStop(.49,blur?"#d7e8ff45":"#edf7fca8");
  ink.addColorStop(.73,blur?"#e2f4ff15":"#d5f0ff18");
  ink.addColorStop(1,"#d8efff00");
  a.fillStyle=ink;a.fillRect(0,0,50,50);
  return a.canvas;
}
function flurries(specks){
  const rng=random(1985);
  const field=Array.from({length:1990},()=>{
    const depth=rng()**2.5,near=depth>.87;
    const size=near?18+25*rng():2.6+depth*11+rng()*2.4;
    return {x:rng()*2220,y:rng()*1220,depth,size,near,
      speed:35+depth*126+24*rng(),over:.72+rng()*.41,
      amount:(.36+.59*rng())*(near?.3:.87),phase:rng()*tau};
  });
  return (g,t,density)=>{
    const breeze=33*Math.cos(t*.56)+15*Math.cos(t*.97);
    for(const [j,f] of field.entries()){
      const alpha=clamp(((830+212*ease(t/17)+43*Math.sin(.53*t))*density/100-j)/95);
      if(!alpha)break;
      const y=(f.y+f.speed*t)%1220-70;
      const x=2070-(f.x+t*f.speed*.174)%2220+(breeze+Math.sin(t*.89+f.phase)*37)*(.27+.83*f.depth);
      if(x< -24||x>1944||y< -24||y>1104)continue;
      const focus=1-.49*ease((206-Math.abs(y-425))/100)*ease((951-Math.abs(x-960))/230);
      g.globalAlpha=alpha*focus*f.amount*(.88+.12*Math.sin(t*1.25+f.phase));
      const r=f.size;
      g.drawImage(specks[f.near?1:0],x-.5*r,y-.5*r,r*f.over,r);
    }
    g.globalAlpha=1;
  };
}

function snowSheet(){
  const rng=random(6621),noise=noiseField(93527);
  const sheet=layer(W,H),powder=sheet.createImageData(W,H);
  const grainValue=Float32Array.from({length:65536},()=>rng()+rng()+rng()-1.5);
  const macro=layer(480,270),light=macro.createImageData(480,270);
  for(let y=0;y<270;y++)for(let x=0;x<480;x++){
    const p=(x+y*480)*4,u=x/480,v=y/270;
    const sky=.5+.43*Math.sin(2.45*u+2.41*v+.86)+noise(x/115,y/99)*.16;
    const warmth=.86*Math.exp(-(((u-.87)/.28)**2+((v-.77)/.32)**2))+
      .56*Math.exp(-(((u-.06)/.36)**2+((v-.2)/.46)**2));
    const shimmer=noise(x/31,y/19)*1.88+noise(x/4,y/4)*1.12;
    light.data[p]=200+36*sky+25*warmth+shimmer;
    light.data[p+1]=217+26*sky+12*warmth+shimmer;
    light.data[p+2]=239+12*sky-7*warmth+shimmer;
    light.data[p+3]=255;
  }
  macro.putImageData(light,0,0);sheet.drawImage(macro.canvas,0,0,W,H);
  const smooth=sheet.getImageData(0,0,W,H);
  for(let i=0;i<W*H;i++){
    const j=i*4,grain=grainValue[(i+(i>>12)*783)&65535]*7+((rng()>.995)?9:0);
    powder.data[j]=smooth.data[j]+grain;powder.data[j+1]=smooth.data[j+1]+grain;
    powder.data[j+2]=smooth.data[j+2]+grain;powder.data[j+3]=255;
  }
  sheet.putImageData(powder,0,0);
  return sheet.canvas;
}

// One connected surface. The same profile is used for both drawing and contacts.
function driftCover(shallow,sheet){
  const {read,depth,dx,fps,scaleFor}=buildDrifts(W,shallow);
  const noise=noiseField(513),rng=random(9821),n=W+1;
  let scale=1;
  const heights=new Float32Array(n),raw=new Float32Array(n);
  const rim=raw.slice(),middle=raw.slice(),wide=raw.slice(),temp=raw.slice();
  const speck=powderSpeck(false),dust=powderSpeck(true);
  const jumps=new Float32Array(n);
  const value=(a,i)=>a[Math.min(n-1,Math.max(0,i))];
  function smooth(source,target,r){
    let s=0;
    for(let i=-r;i<=r;i++)s+=value(source,i);
    for(let i=0;i<n;i++){
      target[i]=s/(2*r+1);s+=value(source,i+r+1)-value(source,i-r);
    }
  }
  function roll(src,dst,r){smooth(src,temp,r);smooth(temp,dst,r)}
  // Small clusters of falling powder concentrate in the air over the patches
  // that actually receive fresh snow. The points are sampled by deposited mass.
  const landings=[];
  for(let f=1;f<depth.length;f++){
    const t=f/fps;
    let sum=0;
    const cdf=Float32Array.from(depth[f],(v,i)=>
      sum+=.023+Math.max(0,v-depth[f-1][i]));
    const count=Math.min(43,Math.floor(3+1.04*Math.sqrt(sum/2.8)+rng()));
    for(let j=0;j<count;j++){
      const p=rng()*sum;
      let l=0,r=cdf.length-1;
      while(l<r){const mid=(l+r)>>1;if(cdf[mid]<p)l=mid+1;else r=mid}
      const x=Math.max(0,Math.min(W,(l-.5+rng())*dx)),at=t-rng()/fps;
      const y=H-read(x,at);
      if(y<-16)continue;
      const speed=(read(x,at+.08)-read(x,at-.08))/.16;
      const a=Math.max(0,Math.min(1,speed/370));
      landings.push({at,x,y,v:97+98*rng()+a*53,side:48*rng()-42,osc:rng()*tau,
        size:3.5+rng()**2*9.4,opacity:.4+.55*rng(),life:(.81+.97*rng())*(1-.63*a),
        kick:rng()<.19,spread:rng()*2-1,fluff:14+22*rng()});
    }
  }
  function phase(t,percent){
    scale=scaleFor(percent);
    for(let x=0;x<n;x++){
      raw[x]=H-scale*read(x,t);
      jumps[x]=clamp((read(x,t+.1)-read(x,t-.1))/63);
    }
    roll(raw,rim,35);roll(rim,middle,56);roll(middle,wide,127);
    for(let x=0;x<n;x++){
      const y=rim[x];
      // Patchy snow grains stay attached to the bank as the crest passes.
      heights[x]=y+6.4*noise(x/36,y/82)+3.6*noise(x/14,y/31)+
                    1.78*noise(x/4,y/19)+1.2*noise(x/1.1,y/12);
    }
  }
  function land(g,t,density){
    for(const s of landings){
      const dt=s.at-t;
      if(dt>s.life||dt<-.25)continue;
      const x=s.x-s.side*dt+24*(Math.sin(s.osc+dt*2)-Math.sin(s.osc));
      const ground=heights[Math.min(W,Math.max(0,Math.round(x)))];
      if(dt>0){
        const y=H-(H-s.y)*scale-s.v*dt;
        if(y>ground+2)continue;
        const edgeDist=ground-y;
        const r=s.size;
        const keepText=1-.78*ease((190-Math.abs(y-406))/95)*ease((810-Math.abs(x-960))/152);
        g.globalAlpha=clamp(density*.01)*s.opacity*ease((1-dt/s.life)*1.86)*keepText;
        g.drawImage(speck,x-r*.5,y-r*.5,r,r);
        if(edgeDist<28){
          g.globalAlpha*=.48*ease(1-edgeDist/28);
          g.drawImage(dust,x-r*1.65,ground-r*1.65,3.3*r,3.3*r);
        }
      }else if(s.kick){
        // A tiny spray in the slipstream. Do not emit stars or large crystals.
        const f=-dt*4,v=Math.sin(f*Math.PI)*s.fluff*.41,rad=3.6*(1-.5*f);
        g.globalAlpha=clamp(density*.01)*(1-ease(f))*.76;
        g.drawImage(speck,s.x+s.spread*f*25,ground-v,rad,rad);
        g.globalAlpha*=.36;
        g.drawImage(dust,x-s.fluff*.7,ground-v*.5-s.fluff*.6,s.fluff*1.4,s.fluff);
      }
    }
    g.globalAlpha=1;
  }

  // Illuminate the rounded top and flanks of the bank. Measure the slope at
  // three scales and blend towards broader normals deeper inside the snow.
  const rw=W/3,rh=H/3,light=layer(rw,rh),im=light.createImageData(rw,rh);
  const variation=new Float32Array(rw*rh);
  for(let y=0;y<rh;y++)for(let x=0;x<rw;x++){
    const drift=y+14*noise(x/31,y/57)+6*Math.sin(x*.049);
    variation[x+y*rw]=noise(x/81,y/65)*.135+noise(x/25,drift/14)*.103+
      noise(x/8,drift/4)*.055+noise(x/2,y/2)*.052+(rng()-.5)*.051;
  }
  function shade(t){
    const end=1-ease((t-19.65)/1.59),sky=ease((t-17.85)/2.95);
    let min=H;
    for(let x=0;x<W;x+=3)min=Math.min(min,rim[x]);
    const y0=Math.max(0,Math.floor((min-24)/3));
    const data=im.data;
    for(let u=0;u<rw;u++){
      const x=u*3+1,b=rim[x];
      const s=(value(rim,x+19)-value(rim,x-19))/38;
      const m=(value(middle,x+43)-value(middle,x-43))/86;
      const w=(value(wide,x+100)-value(wide,x-100))/200;
      const c=Math.tanh((middle[x]-b)/22);
      const hill=Math.tanh((wide[x]-middle[x])/34);
      const fresh=jumps[x];
      const warm=Math.exp(-(((x-1570)/309)**2))*(1-sky)*.76;
      const softness=111+30*hill+24*c+fresh*27+18*noise(x/106,b/106);
      const thickness=1/Math.sqrt(1+s*s);
      const direction=.83-.28*warm;
      for(let v=y0;v<rh;v++){
        const j=u+rw*v,p=j*4;
        const d=Math.max(0,(v*3+1-b)*thickness);
        const dist=d/softness,falloff=1/(1+dist*dist*.48);
        const a=1/(1+d/34),broad=ease(d/264);
        const tilt=a*s+(1-a)*(m*(1-broad)+w*broad);
        const dome=(c*a+hill*(1-a));
        const scatter=variation[j];
        const top=1/(1+(d/(.53*softness))**1.6);
        const cloud=1/(1+(d/18)**2);
        const normal=tilt*direction+dome*.32;
        const N=.315+.524*top+.11*cloud+.037*fresh*top+
          (.98-.57*top)*normal+scatter;
        const lit=Math.min(1.065,Math.max(0,N));
        const amber=warm*(.91-.34*lit);
        data[p]=149+96*lit+amber*36;
        data[p+1]=177+71*lit+amber*20;
        data[p+2]=219+34*lit+amber*3;
        data[p+3]=255*end*Math.min(.88,falloff*.83+.14*(1-ease((d-150)/390)));
      }
    }
    light.putImageData(im,0,0,0,y0,rw,rh-y0);
  }
  function paint(g,t){
    if(!shallow&&t>21.25){g.drawImage(sheet,0,0);return}
    if(shallow)t=0;
    shade(t);
    // Scattered backlight rises near the ridge while the glass fogs over.
    const veil=ease((t-18.39)/2.41);
    g.save();
    if(veil>0){
      g.globalAlpha=.68*veil;
      g.fillStyle="#edf3fc";g.fillRect(0,0,W,H);g.globalAlpha=1;
    }
    g.beginPath();g.moveTo(0,H);
    for(let x=0;x<n;x++)g.lineTo(x,heights[x]);
    g.lineTo(W,H);g.closePath();
    g.shadowColor="rgba(235,246,255,.41)";g.shadowBlur=9;
    g.fillStyle="#e6f2ff";g.fill();g.shadowBlur=0;
    g.clip();g.drawImage(sheet,0,0);
    g.drawImage(light.canvas,0,0,W,H);
    g.restore();
  }
  return {phase,land,paint,heights};
}

// When a line melts, its grains fall back to this same surface. There is no
// second pool of symbol flakes and no separate release flash.
function lyricUnit(g,speck,u,t,k,arrival,flight,released,height,frame){
  const landing=clamp(1+(t-arrival)/flight);
  if(!landing)return;
  const out=clamp((released-.13*k)/.87);
  const fixed=ease((landing-.79)/.21)*(1-ease(out*3.1));
  if(fixed>0){
    g.globalAlpha=fixed;g.shadowColor='#13244198';g.shadowOffsetY=3;g.shadowBlur=8;
    g.drawImage(u.plate,u.left,u.top);g.shadowOffsetY=g.shadowBlur=0;g.globalAlpha=1;
  }
  if(fixed===1||out>=1)return;
  for(const p of u.points){
    const motion=clamp((landing-.23*p.lag)/(.55+.22*p.lag));
    if(!motion)continue;
    const travel=clamp((out-.24*p.lag)/(.71+.04*Math.sin(p.phase)));
    if(travel===1)continue;
    const d=(1-motion)**1.55;
    let x=p.x+d*(p.dx*.84+38*Math.sin(4*motion+2*k)+p.sway*Math.sin(4*motion+p.phase))
      +(p.sway*1.95-p.wind*.47)*travel+Math.sin(travel*4.6+p.phase)*Math.sin(Math.PI*travel)*62;
    if(frame)x=p.x+(x-p.x)*Math.min(1,(frame.right-frame.left)/1120);
    const ground=frame?frame.bottom:height?height[Math.max(0,Math.min(W,Math.floor(x)))]:H+24;
    const fall=frame?Math.max(0,p.y-frame.top)*(.42+.57*p.lag):p.dy*.87+45;
    const y=p.y-d*fall+(ground-p.y+3)*travel**1.47
      -Math.sin(travel*Math.PI)*p.sway*(frame ? .37 : .91);
    if(y>ground+1)continue;
    const part=motion===1?.91:ease(motion*4)*(.13+.79*ease((motion-.29)/.7));
    const lead=p.lag<.14?1-ease((travel-.91)/.09):1-ease((travel-.12)/.67);
    g.globalAlpha=part*lead*(1-fixed**2.4)*(.91+.09*Math.sin(t*2+p.phase));
    if(frame)g.globalAlpha*=ease(Math.min(x-frame.left,frame.right-x,y-frame.top,frame.bottom-y)/19);
    const r=p.r*(1+.26*d-.23*travel);
    g.drawImage(speck,x-r/2,y-r/2,r,r);
  }
  g.globalAlpha=1;
}

function drawCredit(g,clock,project,full,hint,area){
  if(clock<20.84)return;
  const title=project.title?.trim(),artist=project.artist?.trim(),type=root.WinterType;
  if(!title&&!artist)return;
  g.save();
  g.shadowColor=full?"#ffffffc9":"#07112eeb";
  g.shadowBlur=full?4:12;g.shadowOffsetY=full?2:4;
  g.fillStyle=full?"#304965":"#fbfcff";
  const credit=title&&type.plain(g,title,"172px "+type.base,
    {role:"title",center:artist?446:506,maxWidth:1440,hint});
  const byline=artist&&type.plain(g,"翻唱 · "+artist,(title?46:70)+"px "+type.base,
    {role:"artist",center:title?620+credit.halfPitch:496,maxWidth:1300,hint});
  if(!full&&area)type.position(g,type.placement(area,credit,byline,null));
  if(credit)type.draw(g,credit,1,clock-20.84);
  if(byline)type.draw(g,byline,ease((clock-(title?22.28:20.84))/.79));
  g.restore();
}

function create(assets){
  const glass=dampPane(),scenery=landscape(assets.village);
  const specks=[powderSpeck(false),powderSpeck(true)],snow=flurries(specks);
  const covers=new Map();
  let drift,courier,sheet;
  // The normalised animation clock drives only the bank. Background footage
  // and airborne flakes continue at playback speed, even on long songs.
  function world(g,t,style,clock,growth,source){
    const shallow=!style.showSnow||!style.fullCover;
    drift=null;
    if(style.showSnow){
      if(!covers.has(shallow))covers.set(shallow,driftCover(shallow,sheet ||= snowSheet()));
      drift=covers.get(shallow);
      drift.phase(growth,style.snowLimit);
      if(!shallow&&growth>21.25)return;
    }
    if(source){
      g.fillStyle="#132340";g.fillRect(0,0,W,H);
      root.RainScene.cover(g,source,W,H);
    }else scenery(g,t);
    if(style.shade){g.fillStyle="rgba(4,15,41,"+style.shade/100+")";g.fillRect(0,0,W,H)}
    snow(g,t,style.density);
    glass(g,shallow?Math.min(clock,15):clock,style.frost);
    drift?.land(g,growth,style.density);
  }
  function glyph(g,u,t,k,arrive,flight,out,frame){
    lyricUnit(g,specks[0],u,t,k,arrive,flight,out,drift?.heights,frame);
  }
  function bank(g,t,style,growth,progress){
    if(!drift)return;
    if(style.postman){
      courier ||= root.WinterScene.makeCourier(assets.postman);
      g.save();
      g.translate(0,drift.heights[223]-1019);
      courier(g,t,progress);
      g.restore();
    }
    drift.paint(g,growth);
  }
  return {world,bank,glyph,credit:drawCredit};
}
root.WinterWindow={create};
})(globalThis);
