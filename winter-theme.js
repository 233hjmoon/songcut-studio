// 冬日来信. Use absolute cue times for the sky, every grain of snow, and the
// height of the powder along the lower edge. Rendering frame n never depends on frame n-1.
(function(root){
  "use strict";
  const {ease,random}=root.WinterScene;
  const geometry=root.RainScene||(typeof require==="function"&&require("./rain-scene.js"));
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b));
  const rowWidth=1390,baseline=406;
  function normalize(v){
    return {...geometry.settings(v),
      texture:v?.texture==="frost"?"frost":"packed",
      density:Number.isFinite(v?.density)?clamp(v.density,25,180):100,
      gather:Number.isFinite(v?.gather)?clamp(v.gather,.6,3):2.5,
      frost:Number.isFinite(v?.frost)?Math.round(clamp(v.frost,0,100)):70,
      postman:v?.postman===true,translation:v?.translation!==false,
      showSnow:v?.showSnow!==false,useVideo:v?.useVideo===true,
      randomPosition:v?.randomPosition===true,
      fullCover:v?.fullCover!==false,
      snowLimit:Number.isFinite(v?.snowLimit)?Math.round(clamp(v.snowLimit,5,20)):15};
  }
  let pending,assets;
  function load(){
    if(!pending){
      const village=new Image(),postman=new Image();
      village.src="winter-village.png";postman.src="winter-postman.png";
      pending=Promise.all([village.decode(),postman.decode(),root.WinterType.load()])
        .then(()=>{assets={village,postman}})
        .catch(e=>{pending=null;throw e});
    }
    return pending;
  }

  // Shorten both transitions on a quick verse. On word-synced lines the
  // actual word attacks override the default left-to-right arrival wave.
  function timeline(lines,parse,duration,gather){
    const entries=[];
    for(let i=0;i<lines.length;i++){
      const line=lines[i],start=parse(line.time);
      const next=Math.min(duration,lines[i+1]?parse(lines[i+1].time):duration);
      if(!line.text.trim()||next<=start)continue;
      const cues=root.SongcutTiming.cues(line,start,next);
      const last=cues?.times.at(-1)??start;
      const end=Math.min(next,Math.max(start+7.4,last+1.85));
      const length=end-start;
      const previous=entries.at(-1)?.start??0;
      const lead=Math.min(gather,(start-previous)*(entries.length ? .66 : 1));
      const release=Math.min(1.56,length*.32,(end-last)*.74);
      entries.push({start,end,cues,line,lead,release,begin:start-lead});
    }
    return entries;
  }
  function accumulation(entries,t){
    if(!entries.length)return 0;
    // Complete the courier before the last couplet. A solo line still has
    // enough time to show the letter before the frame cuts.
    const count=entries.length===1?1:Math.min(entries.length-1,Math.ceil(entries.length*.72));
    let delivered=0;
    for(let i=0;i<count;i++){
      const s=entries[i];
      if(t<s.start)break;
      if(entries.length===1)return ease((t-s.start)/((s.end-s.start)*.76));
      const ratio=(t-s.end+s.release)/s.release;
      delivered+=ease((ratio-.37)/.59);
    }
    return clamp(delivered/count);
  }
  function typeset(measure,parts,font,packed,start,translated,hint,maxWidth=rowWidth){
    const rng=random(2357+Math.round(start*1000));
    const y=baseline-(translated?38:0);
    const plan=root.WinterType.layout(measure,parts,font,{hint,center:y,maxWidth});
    const size=plan.point,step=Math.max(1,Math.round(size/(packed?33:41)));
    const units=plan.tokens.map(tok=>{
      // Retain the holes in lower-case e and a, and the dakuten on kana.
      const coating=tok.lang==="en" ? .58 : tok.lang==="ja" ? .64 : 1;
      const unit=root.WinterGlyph.glyph(tok.text,tok.x,tok.y,tok.width,size,tok.css,rng,step,packed,coating);
      unit.center=tok.x+tok.width*.5;
      return unit;
    });
    return {units,plan,subY:y+plan.halfPitch+Math.max(size*.56,42)+51};
  }
  function subtitle(g,sub,opacity){
    if(opacity<=0)return;
    const type=root.WinterType;
    g.save();
    g.translate(0,sub.halfPitch);
    g.fillStyle="#fffcf6";g.shadowColor="#041536";g.shadowBlur=7;g.shadowOffsetY=2;
    type.draw(g,sub,opacity);g.restore();
  }
  // Budget the ending after the final sung word. On a short outro, shorten
  // the transition instead of letting the snow cover the last lyric early.
  function timing(t,duration,entries,fullCover,credits){
    const length=Math.max(.001,duration);
    const last=entries.at(-1);
    const attack=last?.cues?.times.at(-1)??last?.start??0;
    const room=Math.max(.001,length-attack);
    const tail=Math.min(7.1,length*.36,room-Math.min(1.2,room*.48));
    const begin=length-tail, ramp=Math.min(begin,3.7);
    const now=clamp(t,0,length);
    const part=clamp((now-begin)/Math.max(.0001,tail));
    const clock=now>=begin?17.9+7.1*part:
      now>begin-ramp?14.2+3.7*(now-begin+ramp)/ramp:14.2*now/Math.max(.001,begin-ramp);
    const growth=!fullCover?22*now/length:credits?clock:
      now<=begin?clock:17.9+3.25*part;
    // If there is no credit, keep the last line for its full time in shallow mode.
    const finish=credits?begin+tail*.24:fullCover?begin+tail*.48:length;
    return {clock,growth,finish};
  }
  function create(){
    let scene;
    const cache=new Map();
    const measure=document.createElement("canvas").getContext("2d");
    function render(g,t,project,lines,parse,duration,source){
      if(!assets){g.fillStyle="#0a1f53";g.fillRect(0,0,1920,1080);return}
      scene ||= root.WinterWindow.create(assets);
      const style=normalize(project.winter),packed=style.texture==="packed";
      const entries=timeline(lines,parse,duration,style.gather);
      const progress=accumulation(entries,t);
      const hint=root.WinterType.context(lines);
      const credits=!!(project.title?.trim()||project.artist?.trim());
      const {clock,growth,finish}=timing(t,duration,entries,style.showSnow&&style.fullCover,credits);
      const type=root.WinterType,area=style.area;
      const subFont=root.SongcutStudioFonts.select(project,"translation","43px "+type.base);
      const subHint=style.translation?type.context(lines,"translation"):"zh";
      const font=root.SongcutStudioFonts.select(project,"winterLyric",
        (packed?147:137)+'px Long, Wen, "Microsoft YaHei",sans-serif');
      g.save();
      scene.world(g,t,style,clock,growth,source);
      // A deliberately placed subtitle remains readable over a low snowbank.
      if(area)scene.bank(g,t,style,growth,progress);
      for(const s of entries){
        const {start,line,begin,cues}=s;
        const end=Math.min(s.end,finish);
        const release=Math.min(s.release,(end-(cues?.times.at(-1)??start))*.75);
        if(begin>t)continue;
        if(end<=t)continue;
        const translation=style.translation&&line.translation?.trim();
        const width=area?Math.round(clamp(Math.max(area.w*1920*.93,
          area.w*1920/(area.h*1080)*(translation?228:158)),690,1680)):rowWidth;
        const key=JSON.stringify([line.text,start,cues?.parts,font,packed,translation,hint,subFont,subHint,width]);
        let layout=cache.get(key);
        if(!layout){
          const parts=cues?.parts??root.SongcutTiming.units(line.text.trim());
          layout=typeset(measure,parts,font,packed,start,!!translation,hint,width);
          if(translation){
            const sub=type.plain(measure,translation,subFont,{role:"translation",
              center:layout.subY,maxWidth:area?width:1350,hint:subHint});
            layout.sub={...sub,top:sub.top+sub.halfPitch,bottom:sub.bottom+sub.halfPitch};
          }
          if(cache.size===5)cache.delete(cache.keys().next().value);
          cache.set(key,layout);
        }
        const out=clamp((t-end+release)/release);
        const span=Math.min(.75,(end-start)*.15);
        const units=layout.units;
        const frame=type.placement(area,layout.plan,layout.sub,style.randomPosition?style.seed:null,start);
        g.save();type.position(g,frame);
        for(let i=0;i<units.length;i++){
          const k=i/Math.max(1,units.length-1);
          const arrive=cues?.times[i]??start+Math.min(span*.63,Math.max(.03,.52-s.lead))+k*span*.75;
          const flight=Math.max(.06,Math.min(style.gather,arrive-begin));
          scene.glyph(g,units[i],t,k,arrive,flight,out,frame);
        }
        if(layout.sub)subtitle(g,layout.sub,ease((t-start+.16)/.38)*(1-ease(out*3)));
        g.restore();
      }
      if(!area)scene.bank(g,t,style,growth,progress);
      scene.credit(g,clock,project,style.showSnow&&style.fullCover,hint,area);
      g.restore();
    }
    return {render};
  }
  const api={normalize,load,ready:()=>!!assets,create,timeline,accumulation,timing,typeset};
  root.WinterStudio=api;
  if(typeof module!=="undefined")module.exports=api;
})(globalThis);
