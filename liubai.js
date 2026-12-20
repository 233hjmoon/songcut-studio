window.Liubai=(()=>{
'use strict';
const $=id=>document.getElementById('lb-'+id);
const groups=window.SongcutLayout;
const art=new Image();
const fonts=window.SongcutStudioFonts;
const fontFamily='"Microsoft YaHei","PingFang SC",sans-serif';
const presets=[
  [494,540,945,540,816,55,66,'left','#161719','#fffdfa',1.5],
  [518,540,953,542,872,116,76,'left','#08122c','#fff9ed',1.5],
  [478,441,838,660,996,52,83,'left','#f6f1e6','#182f66',1],
  [960,297,244,766,1432,39,68,'center','#0a1126','#fffdf6',1.5],
  [1690,540,146,540,880,112,85,'left','#dce9fa','#0a2555',1]
];

function defaults(style){
  const [cx,cy,x,y,width,pct,size,align,bg,ink,blur]=presets[style];
  return {align,bg,ink,blur};
}
const color=(value,fallback)=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)?value:fallback;
function variant(style,v={}){
  const d=defaults(style);
  return {align:['left','center','right'].includes(v.align)?v.align:d.align,
    bg:color(v.bg,d.bg),ink:color(v.ink,d.ink),
    blur:Number.isFinite(v.blur)?Math.max(0,Math.min(10,v.blur)):d.blur};
}
function normalize(raw){
  const v=raw||{},style=Number.isInteger(v.style)&&presets[v.style]?v.style:0;
  const history={};
  presets.forEach((_,i)=>{
    const saved=v.history?.[i];
    if(saved)history[i]={...variant(i,saved),groups:groups.normalizeLayouts({liubai:saved.groups}).liubai};
  });
  return {style,mode:['scroll','solo','sweep'].includes(v.mode)?v.mode:'scroll',
    sub:v.sub!==false,history,...variant(style,v)};
}
function frame(p){
  const [cx,cy,,,,pct]=presets[p.liubai.style],size=Math.round(pct*10.8);
  return {x:Math.round(cx-size/2),y:Math.round(cy-size/2),size};
}
function refresh(p){
  const on=p.theme==='liubai';
  $('panel').hidden=$('lyrics').hidden=!on;
  if(!on)return;
  const s=p.liubai,def=groups.groups('liubai'),f=frame(p);
  const [,,x,y,width]=presets[s.style];
  Object.assign(def.cover,{x:f.x,y:f.y,width:f.size,height:f.size});
  Object.assign(def.lyrics,{x,y:y-210,width,height:420});
  for(const id of ['style','mode','align','bg','ink','blur'])$(id).value=s[id];
  $('motion').value=s.mode;$('sub').checked=s.sub;
  $('blur-field').hidden=s.mode==='solo';$('level').value=s.blur+' px';
  $('note').textContent=s.mode==='sweep'?'增强 LRC 优先使用字词时间，普通 LRC 按句长估算。':'在「素材」中调整留白配色、文字对齐和翻译显示。';
}
function bind(get,onChange,locked,redraw){
  art.onload=()=>{if(get().theme==='liubai')redraw()};
  if(get().theme==='liubai' && !art.src)art.src='liubai-cover.png';
  for(const id of ['style','mode','motion','align','bg','ink','blur','sub','reset']){
    $(id).addEventListener(id==='reset'?'click':$(id).matches('select')?'change':'input',()=>{
      const p=get(),s=p.liubai;
      if(locked()||p.theme!=='liubai')return;
      if(id==='style'||id==='reset'){
        const n=+$('style').value;
        if(id==='style')s.history[s.style]={...variant(s.style,s),groups:p.layouts.liubai};
        else delete s.history[n];
        const prev=s.history[n];
        Object.assign(s,{style:n},variant(n,prev));
        p.layouts.liubai=groups.normalizeLayouts({liubai:prev?.groups}).liubai;
      }else s[id==='motion'?'mode':id]=id==='sub'?$(id).checked:id==='blur'?+$(id).value:$(id).value;
      refresh(p);onChange();
    });
  }
}
  const graphemes = Intl.Segmenter && new Intl.Segmenter('zh', {granularity:'grapheme'});
  const split = text => graphemes?Array.from(graphemes.segment(text), item => item.segment):Array.from(text);
  function shiftWords(text,delta){
    if(!delta||!Number.isFinite(delta))return text;
    return text.replace(/<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g,(_,m,s,frac)=>{
      const ms=Math.max(0,Math.round((Number(m)*60+Number(s)+Number('0.'+(frac||0))+delta)*1000));
      return '<'+String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')+'>';
    });
  }
  const clamp = x => Math.min(1, Math.max(0,x));
  function timing(line, limit) {
    let raw = line.wordMs?window.SongcutTiming.tagged(line):line.text;
    const markers = [];
    const characters = [];
    let cursor = 0;
    for (const match of raw.matchAll(/<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g)) {
      characters.push(...split(raw.slice(cursor, match.index)));
      markers.push({pos:characters.length, time: Number(match[1])*60+Number(match[2])+Number('0.'+(match[3]||0))});
      cursor = match.index + match[0].length;
    }
    characters.push(...split(raw.slice(cursor)));
    line.text = characters.join('');
    line.chars = characters;
    const valid = markers.length && markers.every((m,i) =>
      m.time>=line.start && m.time<=limit && (!i || m.time>=markers[i-1].time));
    const end = Math.min(limit, line.start + Math.max(2.6, characters.length*.38 + 1.25));
    line.end = end;
    if (valid) {
      const last = markers.at(-1);
      line.end = last.pos===characters.length ? last.time : Math.min(limit,Math.max(end,last.time+.5));
    } else markers.length = 0;
    line.precise = !!markers.length;
    if (markers[0]?.pos!==0) markers.unshift({pos:0,time:line.start});
    if (markers.at(-1).pos!==characters.length) markers.push({pos:characters.length, time:valid?line.end:line.start+(line.end-line.start)*.88});
    const times=[];
    for (let i=1;i<markers.length;i++) {
      const left=markers[i-1],right=markers[i];
      const weights=characters.slice(left.pos,right.pos).map(c=>/[\s\p{P}]/u.test(c)?.12:/[A-Za-z]/.test(c)?.42:1);
      const total=weights.reduce((a,b)=>a+b,0);
      let elapsed=0;
      for (const weight of weights) {
        const start=left.time+(right.time-left.time)*elapsed/total;
        elapsed+=weight;
        times.push([start,left.time+(right.time-left.time)*elapsed/total]);
      }
    }
    line.times=times;
  }

let cacheKey='',cacheLines=[];
function syncLines(o){
  const p=o.project,s=p.liubai;
  const key=JSON.stringify([o.lines,p.fonts,p.fontSizes,s.style,s.sub,fonts.select(p,'lyric','10px sans-serif'),fonts.select(p,'translation','10px sans-serif')]);
  if(cacheKey===key)return cacheLines;
  const lines=[];
  for(const row of o.lines){
    const start=o.parseTime(row.time);
    const last=lines.at(-1);
    if(last?.start===start && row.text && last.text!==row.text){
      last.translation=[last.translation,row.text,row.translation].filter(Boolean).join(' / ');continue;
    }
    if(row.text||row.translation)lines.push({...row,start});
  }
    for (let i=0;i<lines.length;i++) {
      const line=lines[i], next=lines[i+1]?.start??Infinity;
      timing(line,next);
      const span=next-line.start;
      line.enter=span<.1?0:Math.min(.55,span*.56);
      line.gap=next-line.end>.65;
    }
    cacheKey=key;cacheLines=lines.filter(l=>l.chars.length||l.translation);return cacheLines;
  }
  function atTime(lines,t) {
    let left=0,right=lines.length;
    while(left<right) {
      const mid=(left+right)>>>1;
      if(lines[mid].start<=t) left=mid+1;
      else right=mid;
    }
    const index=left-1,line=lines[index];
    return {index,active:!!line && (!line.gap||t<line.end)};
  }
  function fillAt(line,t,offsets) {
    for (let i=0;i<line.times.length;i++) {
      const [a,b]=line.times[i];
      if (t<=a) return offsets[i];
      if (t<b) return offsets[i]+(offsets[i+1]-offsets[i])*clamp((t-a)/(b-a));
    }
    return offsets.at(-1);
  }

function makeCanvas(w,h=w){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
const bgCanvas=makeCanvas(1920,1080),tile=makeCanvas(1),mask=makeCanvas(1);
let prevBg='',prevTile='',prevMask='',prevSource;
function layers(o){
  if(!o.source&&!art.src)art.src='liubai-cover.png';
  const {project:p,transform,moving}=o,s=p.liubai,layout=s.style;
  const f=frame(p),side=f.size,source=o.source||art;
  const w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight;
  const key=JSON.stringify([layout,w,h,transform]);
  const dirty=source!==prevSource||key!==prevTile;
  if(prevMask!==layout){
    mask.width=mask.height=side;
    const base=mask.getContext('2d'),x=0,y=0,bg='#000000';
    base.fillStyle='#fff';
    if(layout===4){base.beginPath();base.arc(side/2,side/2,side/2,0,Math.PI*2);base.fill()}
    else base.fillRect(0,0,side,side);
    if(layout===1){
      const grad=base.createLinearGradient(x+side*.18,y,x+side*.92,y+side*.27);
      for(const [p,alpha] of [[0,'00'],[.37,'00'],[.65,'50'],[.94,'ee'],[1,'ff']])grad.addColorStop(p,bg+alpha);
      base.fillStyle=grad;base.fillRect(x-1,y-1,side+2,side+2);
      const edges=base.createLinearGradient(x,y,x+side,y);
      edges.addColorStop(0,bg);edges.addColorStop(.075,bg+'00');edges.addColorStop(.9,bg+'00');edges.addColorStop(1,bg);
      base.fillStyle=edges;base.fillRect(x-1,y-1,side+2,side+2);
      const ends=base.createLinearGradient(x,y,x,y+side);
      ends.addColorStop(0,bg);ends.addColorStop(.065,bg+'00');ends.addColorStop(.935,bg+'00');ends.addColorStop(1,bg);
      base.fillStyle=ends;base.fillRect(x-1,y-1,side+2,side+2);
      const pixels=base.getImageData(0,0,side,side);
      for(let i=0;i<pixels.data.length;i+=4)pixels.data[i+3]=pixels.data[i];
      base.putImageData(pixels,0,0);
    }

    prevMask=layout;
  }
  if(dirty||moving){
    if(tile.width!==side)tile.width=tile.height=side;
    const c=tile.getContext('2d');
    c.clearRect(0,0,side,side);
    if(w&&h&&(!moving||source.readyState>=2)){
      const a=window.SongcutVideoFrame.getVideoPlacement(w,h,side,transform);
      c.drawImage(source,a.dx,a.dy,a.dw,a.dh);
    }
    if(layout===1||layout===4){
      c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);c.globalCompositeOperation='source-over';
    }
    prevTile=key;prevSource=source;
  }
  const trans=groups.transform(p,'cover'),bgKey=JSON.stringify([s.bg,layout,trans]);
  if(prevBg!==bgKey||dirty){
    const base=bgCanvas.getContext('2d');
    base.fillStyle=s.bg;base.fillRect(0,0,1920,1080);
    if(layout===3&&trans.visible){
      const r=side*trans.scale;
      base.save();base.filter='blur(138px)';base.globalAlpha=.46;
      base.drawImage(tile,f.x+trans.x-1.15*r,f.y+trans.y-1.15*r,r*3.3,r*3.3);base.restore();
    }
    prevBg=bgKey;
  }
  return f;
}

function lyrics(ctx,o,plan=null){
  const p=o.project,s=p.liubai,mode=s.mode,layout=s.style,lines=syncLines(o);
  const [,,textX,textY,widthLimit,,baseSize]=presets[layout];
  const scaled=(role,n)=>Math.round(n*(p.fontSizes[role]||100)/100);
  const face=(n,role='lyric')=>fonts.select({fonts:p.fonts},role,(role==='lyric'?'700 ':'400 ')+n+'px '+fontFamily);
  const size=scaled('lyric',baseSize);
  const gap=size*((layout===3?1.83:2.18)+(s.sub&&lines.some(line=>line.translation)?.34:0));
function layoutLine(line,size){
  if(line.layout)return line.layout;
  const pieces=[];
  const rows=[];
  let row='', start=0;
  ctx.font=face(size);
  if(layout===3){
    const ratio=widthLimit/Math.max(1,ctx.measureText(line.text).width);
    if(ratio<1){
      size=Math.max(Math.round(size*.65),Math.floor(size*ratio));
      ctx.font=face(size);
    }
  }
  line.chars.forEach((char,i)=>{
    if(row && ctx.measureText(row+char).width>widthLimit){
      pieces.push({text:row,start}); start=i; row='';
    }
    row+=char;
  });
  pieces.push({text:row,start});
  const px=Math.min(size, Math.max(1,Math.floor(310/(pieces.length*1.24))));
  ctx.font=face(px);
  const offsets=[0];
  let total=0;
  for(const part of pieces){
    const text=part.text;
    const w=ctx.measureText(text).width;
    rows.push({text,w,offset:total});
    let prefix='';
    for(const char of line.chars.slice(part.start)){
      prefix+=char;
      offsets.push(total+ctx.measureText(prefix).width);
      if(prefix===text)break;
    }
    total+=w;
  }
  const sub=s.sub && line.translation;
  const subSize=scaled('translation',Math.round(baseSize*.51));
  const height=rows.length*px*1.23+(sub?subSize*1.45:0);
  line.layout={rows,offsets,sub,subSize,px,height};
  return line.layout;
}
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
function spring(p){
  const x=clamp(p);
  return (1-(1+7*x)*Math.exp(-7*x))/(1-8*Math.exp(-7));
}
function paintRow(line,y,scale,alpha,blur,sweep,t){
  if(alpha<.004)return;
  const {rows,offsets,sub,subSize,px,height}=line.layout;
  const align=s.align;
  const alignFactor=align==='center'?.5:align==='right'?1:0;
  const x=textX+widthLimit*alignFactor;
  const color=s.ink;
  const extent=sweep?fillAt(line,t,offsets):0;
  if(plan){
    const dim=sweep?1-.68*smooth((t-line.start)/.22):1;
    plan(line,y,scale,alpha,blur,sweep?extent:-1,dim);return;
  }
  ctx.save();
  ctx.translate(x,y);ctx.scale(scale,scale);
  ctx.textBaseline='middle';ctx.textAlign='left';
  ctx.font=face(px);
  if(blur>.2) ctx.filter='blur('+blur.toFixed(1)+'px)';
  ctx.fillStyle=color;
  let top=-height/2+px*.6;
  for(const row of rows){
    const left=-alignFactor*row.w;
    ctx.globalAlpha=alpha*(sweep?1-.68*smooth((t-line.start)/.22):1);
    ctx.fillText(row.text,left,top);
    if(sweep && extent>row.offset){
      const fill=Math.min(row.w,extent-row.offset);
      const fraction=fill/row.w;
      ctx.save();
      const grad=ctx.createLinearGradient(left+fill-px*.38,0,left+fill+px*.38,0);
      grad.addColorStop(0,color);grad.addColorStop(1,color+'00');
      ctx.globalAlpha=alpha;
      ctx.fillStyle=fraction>=1?color:grad;
      ctx.shadowColor=color+'69';ctx.shadowBlur=px*.21;
      ctx.fillText(row.text,left,top);
      ctx.restore();
    }
    top+=px*1.23;
  }
  if(sub){
    ctx.textAlign=align;ctx.globalAlpha=alpha*.75;
    ctx.font=face(subSize,'translation');
    ctx.fillText(sub,0,height/2-subSize*.68,widthLimit);
  }
  ctx.restore();
}

function renderAt(t){
  if(!lines.length)return;
  const {index,active}=atTime(lines,t);
  const k=Math.max(0,index), focus=lines[k], prior=lines[k-1];
  const delta=t-focus.start;
  const progress=focus.enter?spring(delta/focus.enter):1;
  const overlap=prior && !prior.gap;
  const entering=overlap?progress:smooth(delta/Math.min(.26,focus.enter||.025));
  const fade=focus.gap?smooth((focus.end-t)/.38):1;
  const start=Math.max(0,k-2), end=Math.min(k+2,lines.length-1);
  for(let i=start;i<=end;i++)layoutLine(lines[i],size);
  if(mode==='solo'){
    if(overlap && entering<1)paintRow(prior,textY-48*entering,1-.04*entering,1-entering,3*entering,false,t);
    if(active)paintRow(focus,textY+45*(1-entering),.97+.03*entering,entering*fade,0,!!focus.wordMs,t);

    return;
  }
  const centers=[];
  centers[start]=0;
  for(let i=start+1;i<=end;i++){
    const interval=Math.max(gap,(lines[i-1].layout.height+lines[i].layout.height)/2+size*.44);
    centers[i]=centers[i-1]+interval;
  }
  const center=overlap?centers[k-1]+(centers[k]-centers[k-1])*progress:centers[k];
  const blur=s.blur;
  for(let i=start;i<=end;i++){
    const diff=i-k+(overlap?1-progress:0);
    const dist=Math.abs(diff);
    if(dist>=2)continue;
    const emphasis=1-smooth(dist);
    const opacity=(diff<0?.39:.53);
    let alpha=(opacity+(1-opacity)*emphasis)*(1-smooth(dist-1));
    if(!overlap)alpha*=entering;
    alpha*=fade;
    const scale=.76+.24*emphasis;
    paintRow(lines[i],textY+centers[i]-center,scale,alpha,blur*(1-emphasis),(mode==='sweep'||!!lines[i].wordMs)&&i===k&&active,t);
  }

}

return {renderAt,lines,textX,widthLimit};
}
function draw(ctx,o){
  const f=layers(o);
  ctx.save();
  ctx.drawImage(bgCanvas,0,0);
  groups.drawGroup(ctx,o.project,'cover',()=>ctx.drawImage(tile,f.x,f.y));
  groups.drawGroup(ctx,o.project,'lyrics',()=>lyrics(ctx,o).renderAt(o.time));
  ctx.restore();
}
// Send layout measurements and changing text states only. FFmpeg composites all video.
function prepare(o,duration,fps){
  const p=o.project,bounds=groups.groups('liubai');
  layers(o);
  if(!o.moving && !o.source && !art.naturalWidth)throw Error('示例封面尚未加载完成。请上传封面或稍后重试。');
  const visible=groups.transform(p,'lyrics').visible;
  const data={bounds,background:bgCanvas.toDataURL(),artwork:(o.moving?mask:tile).toDataURL(),ink:p.liubai.ink,align:p.liubai.align,rows:[]};
  if(!visible)return data;
  let start,end;
  const states=new Map();
  function collect(line,y,scale,alpha,blur,fill,dim){
    let item=states.get(line);
    if(!item){
      const {sub,subSize,px,height,rows}=line.layout;
      item={sub,subSize,px,height,rows,events:[]};
      states.set(line,item);data.rows.push(item);
    }
    const events=item.events,last=events.at(-1);
    const params=[Math.round(y*10),Math.round(scale*1000),Math.round(alpha*255),Math.round(blur*10),Math.round(fill),Math.round(dim*255)];
    if(last && last[1]===start && params.every((n,i)=>n===last[i+2]))last[1]=end;
    else events.push([start,end,...params]);
  }
  const {renderAt,lines}=lyrics(makeCanvas(1).getContext('2d'),o,collect);
  if(lines.length){
    const limit=Math.ceil(duration*fps);
    for(let i=0;i<limit;i++){
      start=Math.floor(100*i/fps);end=Math.floor(100*(i+1)/fps);
      renderAt(i/fps);
    }
  }
  return data;
}
function readyArt(){
  if(!art.src)art.src='liubai-cover.png';
  return art.decode();
}
return {normalize,refresh,frame,draw,bind,prepare,shiftWords,readyArt};
})();
