// Winter night: painted landscape, aurora and an optional snowman.
// All motion is sampled in song seconds, including the snowman's construction.
(function(root){
  "use strict";
  const W=1920,H=1080,TAU=2*Math.PI;
  const sat=x=>Math.max(0,Math.min(1,x));
  function ease(x){ x=sat(x); return x*x*(3-2*x); }
  const random=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function layer(w,h){
    const c=document.createElement("canvas");
    c.width=w;c.height=h;
    return c.getContext("2d");
  }
  function disc(g,x,y,r,color){
    g.fillStyle=color;
    g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
  }
  function glow(g,x,y,r,color,amount=1){
    if(amount<=0)return;
    const gradient=g.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,color+"dd");gradient.addColorStop(.34,color+"5a");
    gradient.addColorStop(1,color+"00");
    g.globalAlpha=sat(amount);g.fillStyle=gradient;g.fillRect(x-r,y-r,2*r,2*r);g.globalAlpha=1;
  }
  function glint(g,x,y,r,brightness=1,color="#fff6d5"){
    if(brightness<.015)return;
    g.save();g.translate(x,y);g.globalAlpha=brightness;g.fillStyle=color;
    g.beginPath();
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4, d=i%2?.13*r:r;
      g.lineTo(d*Math.cos(angle),1.28*d*Math.sin(angle));
    }
    g.fill();glow(g,0,0,r*1.6,color,.47*brightness);g.restore();
  }
  function crystal(kind){
    const g=layer(96,96);
    g.translate(48,48);
    glow(g,0,0,46,"#c1e2ff",kind===0?.87:.46);
    if(kind===0)disc(g,0,0,16,"#f0faffcb");
    if(kind<2)return g.canvas;
    g.lineCap="round";g.strokeStyle="#e4f6ff";g.lineWidth=2.55;
    g.beginPath();
    for(let i=0;i<6;i++){
      g.moveTo(0,0);g.lineTo(0,42);
      for(const pos of [10,21,29]){
        const d=pos===21?10:6;
        g.moveTo(-d,pos+d);g.lineTo(0,pos);g.lineTo(d,pos+d);
      }
      g.moveTo(0,13);g.lineTo(11,6.5);g.rotate(Math.PI/3);
    }
    g.stroke();
    return g.canvas;
  }

  // Light moving behind the high clouds. The painted ridge remains stationary.
  function curtains(){
    const g=layer(1152,310);
    for(let x=0;x<1152;x++){
      const y=128+Math.sin(x*.012)*31+Math.sin(x*.024)*11+Math.cos(x*.006)*42;
      const h=155+Math.sin(x*.022)*44;
      const c=g.createLinearGradient(0,y-h,0,y+52);
      c.addColorStop(0,"#9576cd00");c.addColorStop(.65,"#559cda55");
      c.addColorStop(.77,"#6fead179");c.addColorStop(1,"#3fcdff00");
      g.fillStyle=c;
      g.globalAlpha=(.67+.16*Math.sin(x*.084)+.06*Math.sin(x*.34)+.11*Math.cos(x*.15))*
        ease(x/180)*ease((1152-x)/180);
      g.fillRect(x,y-h,1,h+52);
    }
    const out=layer(1152,310);out.filter="blur(5px)";out.drawImage(g.canvas,0,0);
    return out.canvas;
  }
  function sky(g,t,stars,aurora,progress){
    g.save();g.globalCompositeOperation="screen";
    g.globalAlpha=.16+.14*progress+.05*Math.sin(.29*t);
    g.drawImage(aurora,-267+128*Math.sin(.15*t),-130+42*Math.cos(.21*t),2430,651);
    for(const a of stars){
      const pulse=.5+.5*Math.sin(t*a.rate+a.phase);
      g.globalAlpha=a.a*(.3+.7*pulse);
      g.fillStyle="#eaf7ff";g.fillRect(a.x,a.y,a.r,a.r);
      if(a.r>1.82&&pulse>.77)glint(g,a.x,a.y,3.8*ease((pulse-.77)/.23),a.a,"#cae6ff");
    }
    const p=(t%26-.58)/1.45;
    if(p>0&&p<1){
      g.save();g.translate(1440-672*p,86+222*p);g.rotate(-.321);
      const trail=g.createLinearGradient(0,0,224,0);
      trail.addColorStop(0,"#ffe7bdee");trail.addColorStop(.33,"#fff5d770");trail.addColorStop(1,"#fff5d700");
      g.globalAlpha=Math.sin(Math.PI*p);g.fillStyle=trail;g.fillRect(0,-.8,224,1.6);
      glint(g,0,0,7,Math.sin(Math.PI*p));g.restore();
    }
    g.restore();
  }
  function village(g,t,wisp){
    g.save();g.scale(W/1672,H/941);g.globalCompositeOperation="screen";
    // Wisps expand in the same leftward wind as the snow on the lake.
    for(let i=0;i<19;i++){
      const u=(t*.116+i/19)%1;
      const x=1542-104*u**1.27+Math.sin(t*.7-u*11)*14*u;
      const y=494-u*166;
      const size=20+112*u;
      g.globalAlpha=.125*ease(u*7)*(1-ease(u));
      g.drawImage(wisp,x-size/2,y-size/2,size*1.2,size);
    }
    const lamp=.75+.05*Math.cos(2*t)+.04*Math.sin(3.83*t);
    glow(g,1184,649,89,"#fe9b3f",lamp*.76);glow(g,1184,649,37,"#ffe7a6",lamp*.94);
    for(const [x,y,r] of [[1372,617,54],[1304,748,62],[1367,749,64],[1465,752,102],[1602,748,72]]){
      glow(g,x,y,r,"#ff973b",.33+.054*Math.sin(t*1.4+x)+.035*Math.cos(t*2.3+y));
    }
    // Broken glints along each reflection, not a global brightness pulse.
    g.fillStyle="#ffd68b";
    for(const [x,y,n] of [[392,794,42],[428,794,67],[459,791,49],[655,787,35],[699,788,22],[926,794,23]]){
      for(let i=0;i<12;i++){
        const u=i/12, v=Math.sin(i*12.5+x+t*(1.6+.11*i));
        g.globalAlpha=(.22+.19*v)*(1-u);
        g.fillRect(x-6+v*(3+u*13),y+n*u+Math.cos(.8*t+i)*1.5,9+v*5,1.5);
      }
    }
    g.restore();
  }
  // Normal-shaded piles coalesce into two snowballs. A burst of snow reveals
  // the finished illustrated courier, without stretching the artwork.
  function snowball(){
    const g=layer(220,220),im=g.createImageData(220,220),rng=random(81);
    for(let y=0;y<220;y++)for(let x=0;x<220;x++){
      const i=4*(y*220+x),a=(x-110)/104,b=(y-110)/104,r=a*a+b*b;
      if(r>1.06)continue;
      const l=sat(.32+.52*a-.42*b+.38*Math.sqrt(Math.max(0,1-r)));
      const grain=(rng()+rng()-1)*25;
      im.data[i]=102+l*155+grain;im.data[i+1]=126+l*118+grain;
      im.data[i+2]=184+l*56+grain;im.data[i+3]=sat((1-r)*26+rng())*255;
    }
    g.putImageData(im,0,0);return g.canvas;
  }
  function courier(g,t,amount,illustration,ball,tiles){
    if(amount<=0)return;
    const x=223,y=1037,body=ease(amount/.42),head=ease((amount-.37)/.36);
    const show=ease((amount-.7)/.24);
    g.save();
    g.translate(x,y);
    g.save();g.scale(1,.16);glow(g,0,-45,185,"#1c315e",.81*body);g.restore();
    if(show<1){
      g.globalAlpha=1-show;
      const b=105*Math.sqrt(body),h=77*Math.sqrt(head);
      if(b>0)g.drawImage(ball,-b,8-1.77*b,2*b,2*b);
      if(h>0)g.drawImage(ball,4-h,-134-1.64*h,2*h,2*h);
    }
    if(show>0){
      g.globalAlpha=show;g.drawImage(illustration,-115,-282,222,296);
      glint(g,28,-95,6,show*(.53+.46*Math.sin(t*2.82)));
      glint(g,27,-255,4.5,show*(.53+.46*Math.sin(t*2.82+1)));
    }
    const burst=1-ease(Math.abs(amount-.82)/.18);
    if(burst>0){
      glow(g,0,-143,205,"#c9ddff",burst*.64);
      for(let i=0;i<152;i++){
        const angle=i*2.39996,r=42+101*(amount-.64)/.36+Math.sin(i*15)*33;
        const size=10+(i%11)*1.2;
        g.globalAlpha=burst*(.6+.34*Math.sin(i));
        g.drawImage(tiles[i%5===0?2:0],r*Math.cos(angle),-135+r*1.16*Math.sin(angle),size,size);
      }
    }
    g.restore();
  }
  function makeCourier(image){
    const thumbnail=layer(444,592),ball=snowball(),tiles=[0,1,2].map(crystal);
    thumbnail.imageSmoothingQuality="high";
    thumbnail.drawImage(image,0,0,444,592);
    return (g,t,amount)=>courier(g,t,amount,thumbnail.canvas,ball,tiles);
  }
  root.WinterScene={ease,random,layer,glow,sky,village,curtains,makeCourier};
})(globalThis);
