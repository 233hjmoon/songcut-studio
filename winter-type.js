// Typography belongs to the standalone winter theme. Never rewrite a lyric
// or change the number or order of its timestamped units.
(function(root){
  "use strict";
  const kana=/[\p{sc=Hiragana}\p{sc=Katakana}ー]/u;
  const han=/\p{sc=Han}/u;
  const latin=/[\p{sc=Latin}0-9]/u;
  const opening=/[「『（〈《【〔〖“‘(\[]+$/u;
  const noStart=/^[、。，．！？：；…‥・’”〗】〕〉》」』）)\],.:;!?〜～ー々ゝゞヽヾぁぃぅぇぉゃゅょっゎゕゖァィゥェォャュョッヮヵヶｧｨｩｪｫｯｬｭｮｰ]/u;
  const boundary=/[。！？、，；：,.!?;:…」』”]$/u;
  const runEnd=/[、，。！？；;!?,.」』]/u;
  const words=root.SongcutTiming;
  const segments=new Map();
  const cache=new Map();
  const base='Long, Wen, "Microsoft YaHei", sans-serif';

  // Only infer Japanese for an ambiguous all-Han title or line when the
  // surrounding lyrics strongly favour it. Latin phrases do not vote.
  function context(lines,key="text"){
    let ja=0,other=0;
    for(const line of lines){
      const text=line[key]||"";
      if(kana.test(text))ja++;
      else if(han.test(text))other++;
    }
    return ja>other*2?"ja":"zh";
  }
  function tokenize(parts,hint="zh"){
    const list=parts.map((word,index)=>({
      index,text:word.normalize("NFC").trim(),space:/\s$/u.test(word)
    }));
    // Timing groups punctuation with the preceding cue. A closing mark stays
    // there, whereas an opening bracket belongs visually with the next word.
    for(let i=1;i<list.length;i++){
      const prev=list[i-1],left=prev.text.match(opening)?.[0];
      if(left&&left!==prev.text){
        prev.text=prev.text.slice(0,-left.length);
        list[i].text=left+list[i].text;
      }
    }
    const whole=parts.join("");
    const hasKana=kana.test(whole);
    let start=0;
    while(start<list.length){
      let end=start+1;
      while(end<list.length&&!runEnd.test(list[end-1].text.slice(-1)))end++;
      const clause=list.slice(start,end).map(x=>x.text).join("");
      const cjk=kana.test(clause)||(hasKana&&!whole.includes("，"))||(!hasKana&&hint==="ja")?"ja":"zh";
      for(let i=start;i<end;i++){
        const item=list[i];
        item.lang=latin.test(item.text)&&!han.test(item.text)&&!kana.test(item.text)?"en":cjk;
      }
      start=end;
    }
    return list;
  }
  function font(css,lang,role){
    const small=role==="translation"||role==="artist";
    const family=lang==="ja"?'WinterJP, Wen, "Yu Gothic"':
      lang==="en"?(small?'WinterJP, Wen, Arial':'WinterEN, Wen, Arial'):
      small?"Wen":"Long, Wen";
    // Keep a user-supplied typeface first. Missing characters then fall
    // back through the theme's script-specific font and its larger CJK set.
    return css.replace(/Long,\s*Wen/,family);
  }
  function gap(a,b,role){
    if(a.space)return a.lang==="en"?.33:.31;
    if(a.lang==="en"&&b.lang==="en")return 0;
    if(a.lang==="en"||b.lang==="en")return .125;
    if(boundary.test(a.text)||opening.test(a.text))return 0;
    if(role==="translation"||role==="artist")return .012;
    if(role==="title")return .075;
    return a.lang==="ja"?.03:.105;
  }
  function breakAt(tokens,widths,gaps,threshold){
    const n=widths.length;
    const total=widths.reduce((a,b,i)=>a+b+(gaps[i]||0),0);
    if(n<2||total<=threshold)return n;
    const lang=tokens.some(t=>t.lang==="ja")?"ja":"zh";
    let edges;
    if(typeof Intl.Segmenter==="function"){
      if(!segments.has(lang))segments.set(lang,new Intl.Segmenter(lang,{granularity:"word"}));
      const text=tokens.map(t=>t.text+(t.space?" ":"")).join("");
      edges=new Set(Array.from(segments.get(lang).segment(text),s=>s.index));
    }
    let best=Infinity,at=n,first=0,quoteDepth=0,offset=0;
    for(let i=1;i<n;i++){
      const a=tokens[i-1],b=tokens[i];
      offset+=a.text.length+Number(a.space);
      for(const ch of a.text){
        if(opening.test(ch))quoteDepth++;
        if(/[」』）〉》】〕〗”’\])]/u.test(ch))quoteDepth=Math.max(0,quoteDepth-1);
      }
      first+=widths[i-1]+(gaps[i-1]||0);
      if(opening.test(a.text)||noStart.test(b.text))continue;
      if(!a.space&&/[-‐‑’']$/u.test(a.text)&&b.lang==="en")continue;
      const second=total-first-gaps[i];
      const penalty=(boundary.test(a.text)?0:a.space?.05:.16)+
        (quoteDepth?.39:0)+(edges&&!edges.has(offset)?.21:0);
      const score=Math.abs(first-second)/total+penalty;
      if(score<best){best=score;at=i}
    }
    return at;
  }

  // Use a reference word per script so that small kana and punctuation retain
  // their vertical position. Centre the visible ink, not trailing spaces.
  function layout(ctx,parts,css,options={}){
    const {role="lyric",hint="zh",center=406,maxWidth=1390}=options;
    const tokens=tokenize(parts,hint),size=parseFloat(css);
    const compact=role==="translation"||role==="artist";
    const gaps=tokens.map((tok,i)=>i?gap(tokens[i-1],tok,role)*size:0);
    ctx.save();ctx.textAlign="left";ctx.textBaseline="middle";
    const widths=tokens.map((tok,index)=>{
      tok.font=font(css,tok.lang,role);
      ctx.font=tok.font;
      const ink=ctx.measureText(tok.text);
      // Set full-width CJK punctuation closer to the next word, leaving
      // enough clear space even for a proportional user-supplied font.
      if(index+1<tokens.length&&!tok.space&&/[、，。]$/u.test(tok.text)){
        gaps[index+1]=-Math.min(size*.32,Math.max(0,ink.width-ink.actualBoundingBoxRight-size*.2));
      }
      return ink.width;
    });
    const cut=breakAt(tokens,widths,gaps,maxWidth*(compact?1.18:1.39));
    const rows=[tokens.slice(0,cut)];
    if(cut<tokens.length)rows.push(tokens.slice(cut));
    const pitch=compact?1.32:1.25;
    let point=rows.length===1?size:Math.min(size,compact?57:role==="title"?126:118);
    const widthsAtSize=[];
    for(let pass=0;pass<3;pass++){
      const refs=new Map();
      for(const [r,row] of rows.entries()){
        let left=Infinity,right=-Infinity,x=0;
        for(const [col,tok] of row.entries()){
          if(col)x+=gaps[tok.index]*point/size;
          tok.css=tok.font.replace(/[\d.]+px/,point+"px");
          ctx.font=tok.css;
          if(!refs.has(tok.css)){
            const m=ctx.measureText(tok.lang==="en"?"Hag":"雪明");
            refs.set(tok.css,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)*.5);
          }
          const m=ctx.measureText(tok.text);
          tok.x=x;tok.width=m.width;tok.row=r;
          tok.y=center+(r-(rows.length-1)/2)*point*pitch+refs.get(tok.css);
          tok.top=tok.y-m.actualBoundingBoxAscent;
          tok.bottom=tok.y+m.actualBoundingBoxDescent;
          left=Math.min(left,x-m.actualBoundingBoxLeft);
          right=Math.max(right,x+m.actualBoundingBoxRight);
          x+=m.width;
        }
        widthsAtSize[r]=right-left;
        for(const tok of row)tok.x+=960-(left+right)*.5;
      }
      const scale=maxWidth/Math.max(1,...widthsAtSize);
      if(scale>=1||pass===2)break;
      point*=scale*.996;
    }
    ctx.restore();
    return {tokens,rows,point,widths:widthsAtSize,halfPitch:(rows.length-1)*point*pitch/2,
      top:Math.min(...tokens.map(t=>t.top)),bottom:Math.max(...tokens.map(t=>t.bottom))};
  }
  // Fit the ink and translation as one block. Coordinates returned for the
  // particle simulation are in the original text space, before the transform.
  function placement(area,main,sub,seed,stamp=0){
    if(!area)return null;
    const x=area.x*1920,y=area.y*1080,w=area.w*1920,h=area.h*1080;
    const plans=[main,sub].filter(Boolean);
    const top=Math.min(...plans.map(p=>p.top)),bottom=Math.max(...plans.map(p=>p.bottom));
    const width=Math.max(...plans.flatMap(p=>p.widths));
    const bleed=11+Math.max(...plans.map(p=>p.point))*.064;
    const bw=width+2*bleed,bh=bottom-top+2*bleed;
    const scale=Math.min(1,w*.96/bw,h*.96/bh);
    const random=root.WinterScene.random((seed^Math.imul(0x9e3779b1,Math.round(stamp*1000)))>>>0);
    const offset=room=>seed==null?0:(random()-.5)*room*.92;
    const cx=x+w/2+offset(w-bw*scale),cy=y+h/2+offset(h-bh*scale);
    const dx=cx-960*scale,dy=cy-(top+bottom)*scale/2;
    return {x,y,w,h,scale,dx,dy,left:(x-dx)/scale,right:(x+w-dx)/scale,
      top:(y-dy)/scale,bottom:(y+h-dy)/scale};
  }
  function position(ctx,frame){
    if(!frame)return;
    ctx.beginPath();ctx.rect(frame.x,frame.y,frame.w,frame.h);ctx.clip();
    ctx.translate(frame.dx,frame.dy);ctx.scale(frame.scale,frame.scale);
  }
  function plain(ctx,text,css,options){
    const key=JSON.stringify([text,css,options]);
    if(!cache.has(key)){
      if(cache.size>=24)cache.delete(cache.keys().next().value);
      cache.set(key,layout(ctx,words.units(text),css,options));
    }
    return cache.get(key);
  }
  function draw(ctx,plan,opacity,progress){
    ctx.save();ctx.textAlign="left";ctx.textBaseline="middle";
    for(const tok of plan.tokens){
      const reveal=progress===undefined?1:root.WinterScene.ease((progress-tok.index/plan.tokens.length*1.44)/.59);
      ctx.globalAlpha=opacity*reveal;
      ctx.font=tok.css;
      ctx.fillText(tok.text,tok.x,tok.y+12*(1-reveal));
    }
    ctx.restore();
  }
  async function load(){
    const fonts=await Promise.all([["Long","雪"],["Wen","雪"],["WinterJP","あ雪"],["WinterEN","Winter"]]
      .map(([face,sample])=>document.fonts.load("128px "+face,sample)));
    if(fonts.some(result=>!result.length))throw new Error("冬日来信字体未载入");
    cache.clear();
  }
  const api={base,context,tokenize,font,breakAt,layout,plain,draw,load,placement,position};
  root.WinterType=api;
  if(typeof module!=="undefined")module.exports=api;
})(globalThis);
