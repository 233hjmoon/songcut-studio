// Editing uses integer milliseconds. A lyric stores cue offsets relative to its line.
(function(root){
"use strict";
const graphemes=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
const segment=text=>graphemes?Array.from(graphemes.segment(text),part=>part.segment):Array.from(text);
const number=Number.isFinite, round=Math.round;
const stamp=ms=>String(Math.floor(ms/60000)).padStart(2,"0")+":"+String(Math.floor(ms/1000)%60).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");
const msOf=t=>round(String(t).split(":").reduce((a,b)=>a*60+Number(b),0)*1000);
const marker=/<(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?>/g;
function units(text){
  const out=[];
  let leading="",latin=false;
  for(const g of segment(text)){
    const word=/^[a-zA-Z0-9À-ž]/u.test(g);
    if(/^[\p{P}\s]/u.test(g)){
      if(out.length)out[out.length-1]+=g;else leading+=g;
      latin=latin&&/['’]/.test(g);
    }else if(word&&latin)out[out.length-1]+=g;
    else {out.push(leading+g);leading="";latin=word}
  }
  return out.length?out:leading?[leading]:[];
}
function valid(values,count){
  if(!Array.isArray(values)||values.length!==count||!count||values[0]!==0)return false;
  let prev=-1;
  return values.every(v=>v===null||Number.isSafeInteger(v)&&v>prev&&v<86400000&&(prev=v)>=0);
}
function normalize(line){
  const copy={...line};
  if(!copy.text.includes("<")&&!copy.wordMs)return copy;
  const tags=[],start=msOf(copy.time);
  let skipped=0;
  const plain=copy.text.replace(marker,(tag,m,s,f,index)=>{
    tags.push([index-skipped,(+m*60+ +s)*1000+round(Number("0."+(f||0))*1000)]);
    skipped+=tag.length;return "";
  });
  const parts=units(plain);
  if(tags.length){
    const values=parts.map(()=>null);
    let n=0;
    for(const [i,part] of parts.entries()){
      const tag=tags.find(([pos])=>pos===n);
      if(tag)values[i]=tag[1]-start;
      n+=part.length;
    }
    if(values[0]===null)values[0]=0;
    // Preserve unusual enhanced LRC (e.g. a separate release timestamp) for the original renderer.
    if(valid(values,parts.length)&&!tags.some(([pos])=>pos>=plain.length)){
      copy.text=plain;copy.wordMs=values;
    }
  }
  if(!valid(copy.wordMs,parts.length))delete copy.wordMs;
  return copy;
}
function tagged(row){
  if(!row.wordMs)return row.text;
  const start=msOf(row.time);
  return units(row.text).map((s,i)=>number(row.wordMs[i])?"<"+stamp(start+row.wordMs[i])+">"+s:s).join("");
}
function unpack(line){
  const clean=normalize(line);
  return {...clean,ms:msOf(clean.time),wordMs:clean.wordMs?.slice()||null};
}
function pack(rows){
  return rows.map(({id,text,translation,ms,wordMs})=>({id,text,translation:translation||"",time:stamp(ms),...(wordMs?{wordMs:wordMs.slice()}:{})}));
}
function fromText(raw,parser){
  const clean=parser.cleanLyricPaste(raw).replace(/^\uFEFF/,"");
  const rows=[];
  for(const str of clean.split(/\r?\n/)){
    const timed=/^\s*\[\d+:/.test(str);
    for(const parsed of parser.parseLyricText(str,{allowUntimed:true})){
      const row=unpack(parsed);
      if(!timed){row.ms=null;row.wordMs=null}
      rows.push(row);
    }
  }
  if(rows.every(x=>number(x.ms)))rows.sort((a,b)=>a.ms-b.ms);
  return rows;
}
function lrc(rows,enhanced=true){
  return pack(rows).map(row=>"["+row.time+"]"+(enhanced?tagged(row):row.text)+(row.translation?" | "+row.translation:"")).join("\r\n")+"\r\n";
}
function last(row){return row?.wordMs?.findLast(number)??0}
function issue(rows,duration,complete=true){
  if(!rows.length)return "请先导入歌词";
  if(rows.length>1000)return "一次最多支持 1000 句";
  let prev=-1;
  for(const [i,row] of rows.entries()){
    if(row.ms===null&&!complete)continue;
    const label="第 "+(i+1)+" 句";
    if(!Number.isSafeInteger(row.ms)||row.ms<0)return label+" 还未打轴";
    if(row.ms<=prev)return label+" 与前一句重叠，请调整落点";
    prev=row.ms+last(row);
    if(prev>=duration)return label+" 超出音轨范围";
  }
  return "";
}
function change(rows,i,k,ms,duration){
  const r=rows[i]; if(!r)return {error:"请选择要打轴的歌词"};
  const row={...r},parts=k>=0?units(r.text):[];
  if(!number(ms)||ms<0||ms>=duration)return {error:"落点需要在音轨范围内"};
  if(k>0){
    if(!number(r.ms))return {error:"先标记本句第一个字"};
    if(k>=parts.length)return {error:"请选择歌词中的字"};
    const values=r.wordMs?.slice()||parts.map((_,j)=>j?null:0);
    values[k]=ms-r.ms;
    if(!valid(values,parts.length))return {error:"落点应在前后两个字之间"};
    row.wordMs=values;
  }else{
    row.ms=ms;
    if(k===0&&parts.length&&!r.wordMs)row.wordMs=parts.map((_,j)=>j?null:0);
  }
  if(row.ms+last(row)>=duration)return {error:"句尾已超出音轨范围"};
  const left=rows.slice(0,i).findLast(x=>number(x.ms)),right=rows.slice(i+1).find(x=>number(x.ms));
  if(left&&row.ms<=left.ms+last(left))return {error:"落点需要晚于上一句的最后一个字"};
  if(right&&row.ms+last(row)>=right.ms)return {error:"与后一句重叠。重新打轴可先清除本句及之后的时间"};
  return {rows:rows.with(i,row)};
}
// Unmarked syllables use an interpolated preview only. Never serialize guesses as taps.
const cache=new WeakMap();
function cues(line,start,end){
  if(!line?.wordMs)return null;
  const hit=cache.get(line.wordMs);
  if(hit&&hit.text===line.text&&hit.start===start&&hit.end===end)return hit.data;
  const parts=units(line.text);
  if(!valid(line.wordMs,parts.length))return null;
  const times=line.wordMs.map(v=>number(v)?start+v/1000:null);
  const lastIndex=times.findLastIndex(number);
  const stop=Math.min(end,Math.max(start+2.5,times[lastIndex]+.36*(parts.length-lastIndex)));
  if(times[lastIndex]>=end)return null;
  for(let i=0;i<times.length;i++){
    if(times[i]!==null)continue;
    let j=i;
    while(j<times.length&&times[j]===null)j++;
    const a=times[i-1],b=times[j]??stop;
    for(let p=i;p<j;p++)times[p]=a+(b-a)*(p-i+1)/(j-i+1);
    i=j;
  }
  const data={parts,times,stop};
  cache.set(line.wordMs,{text:line.text,start,end,data});
  return data;
}
function characters(line,start,end){
  const c=cues(line,start,end);
  return c&&c.parts.flatMap((s,i)=>Array.from(s,()=>c.times[i]));
}
function fraction(line,start,end,t,measure){
  const c=cues(line,start,end); if(!c)return null;
  const i=c.times.findLastIndex(x=>x<=t);
  if(i<0)return 0;
  const prefix=c.parts.slice(0,i).join("");
  const f=Math.min(1,(t-c.times[i])/Math.max(.015,Math.min(.5,(c.times[i+1]??c.stop)-c.times[i])));
  const a=measure(prefix);
  return (a+(measure(prefix+c.parts[i])-a)*f)/Math.max(1,measure(line.text));
}
function sweep(ctx,text,x,y,lines,i,t,parse){
  const row=lines[i];
  const f=row.wordMs&&fraction(row,parse(row.time),lines[i+1]?parse(lines[i+1].time):Infinity,t,s=>ctx.measureText(s).width);
  if(f==null||f>=1){ctx.fillText(text,x,y);return}
  const w=ctx.measureText(text).width, left=x-(ctx.textAlign==="center"?w/2:0);
  ctx.save();ctx.globalAlpha*=.45;ctx.fillText(text,x,y);ctx.restore();
  ctx.save();ctx.beginPath();ctx.rect(left-3,y-250,w*f+3,500);ctx.clip();ctx.fillText(text,x,y);ctx.restore();
}
const api={units,stamp,msOf,valid,normalize,tagged,unpack,pack,fromText,lrc,issue,change,last,cues,characters,fraction,sweep};
root.SongcutTiming=api;
if(typeof module!=="undefined")module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
