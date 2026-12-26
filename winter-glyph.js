// Snow particles are sampled from the actual font mask. Evaluate trajectories
// at song time so seeking, composition and offline encoding share the same frame.
(function(root){
  "use strict";
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const random=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function canvas(w,h){
    const c=document.createElement("canvas");
    c.width=Math.ceil(w);c.height=Math.ceil(h);
    return c;
  }
  // Distance in pixels from the nearest non-transparent part of the
  // glyph, or (inverse) from the air outside it. Glyphs have a clear margin.
  function distance(alpha,w,h,inverse){
    const d=new Float32Array(w*h);
    for(let i=0;i<d.length;i++){
      const a=alpha[4*i+3]/255;
      const coverage=inverse?1-a:a;
      d[i]=coverage?1-coverage:1e4;
    }
    for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
      d[i]=Math.min(d[i],1+Math.min(d[i-1],d[i-w]),1.414+Math.min(d[i-w-1],d[i-w+1]));
    }
    for(let y=h-2;y>0;y--)for(let i=(y+1)*w-2;i>y*w;i--){
      d[i]=Math.min(d[i],1+Math.min(d[i+1],d[i+w]),1.414+Math.min(d[i+w-1],d[i+w+1]));
    }
    return d;
  }
  // Build a rounded height field once per cached glyph. Small clumps collect
  // on upward-facing strokes. Fine grain is fixed in the snow, even on seek.
  function packSnow(image,size,seed){
    const {data,width:w,height:h}=image;
    const rng=random(seed),scale=clamp(size/150,.2,1.5);
    const outside=distance(data,w,h,false);
    const noise=Float32Array.from({length:2048},()=>rng()-.5);
    function lump(x,y){
      const u=x|0,v=y|0,a=ease(x-u),b=ease(y-v);
      const i=(u+v*71)&2047;
      return (1-b)*(noise[i]*(1-a)+noise[(i+1)&2047]*a)
        +b*(noise[(i+71)&2047]*(1-a)+noise[(i+72)&2047]*a);
    }
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(outside[i]>scale*10+1)continue;
      const up=clamp((outside[i-w]-outside[i+w])*.5);
      const ridge=lump(x/11,y/8),crust=lump(x/3,y/3);
      const coat=scale*(3.25+up*(1.9+ridge*3.4)+ridge*1.7+crust*1.9+(rng()-.5)*1.7);
      data[i*4+3]=255*clamp(coat+.52-outside[i]);
    }
    const depth=distance(data,w,h,true),radius=8.4*scale;
    for(let i=0;i<depth.length;i++){
      const r=1-clamp(depth[i]/radius);
      depth[i]=radius*Math.sqrt(1-r*r);
    }
    const span=Math.max(1,Math.round(2*scale));
    for(let y=span;y<h-span;y++)for(let x=span;x<w-span;x++){
      const i=y*w+x,k=i*4;
      if(!data[k+3])continue;
      const dx=(depth[i+span]-depth[i-span])/(2*span);
      const dy=(depth[i+span*w]-depth[i-span*w])/(2*span);
      const light=(dx*.44+dy*.78+.62)/Math.sqrt(1+dx*dx+dy*dy);
      const shade=clamp(.55-.62*light);
      const grain=(rng()+rng()-1)*30+14*lump(x/3,y/3)+10*lump(x/8,y/8);
      const glint=rng()<.03?40:0;
      data[k]=255-131*shade+grain+glint;
      data[k+1]=254-85*shade+grain+glint;
      data[k+2]=251-36*shade+grain*.74+glint;
    }
  }
  function glyph(text,x,y,width,size,font,rng,step,packed,coating=1){
    const pad=size*.32;
    const plate=canvas(width+2*pad,size*1.8),g=plate.getContext("2d",{willReadFrequently:true});
    g.font=font;g.textBaseline="middle";g.fillStyle="#eef9ff";
    g.fillText(text,pad,plate.height/2);
    const left=x-pad,top=y-plate.height/2;
    const image=g.getImageData(0,0,plate.width,plate.height);
    if(packed){
      packSnow(image,size*coating,Math.round(x*13)+text.codePointAt(0));
      g.putImageData(image,0,0);
    }
    const pixels=image.data;
    const points=[];
    for(let j=0;j<plate.height;j+=step){
      for(let i=0;i<plate.width;i+=step){
        const u=i+Math.floor(rng()*step),v=j+Math.floor(rng()*step);
        if(u>=plate.width||v>=plate.height||pixels[(v*plate.width+u)*4+3]<64)continue;
        const flake=rng()<.042;
        points.push({x:left+u,y:top+v,dx:(rng()-.54)*570,dy:140+rng()*460,
          sway:rng()*105-52,lag:rng(),phase:rng()*6.28,
          r:step*(1.2+1.55*rng()),flake,wind:40+rng()*240});
      }
    }
    return {plate,points,left,top,packed};
  }
  root.WinterGlyph={glyph};
})(globalThis);
