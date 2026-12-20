(function(root){
"use strict";
const T=root.SongcutClipTools||require("./clip-tools.js");
const q=v=>Math.round(v*1000)/1000;
const clip=(v,min,max)=>q(Math.max(min,Math.min(v,max)));
const uid=()=>crypto.randomUUID();
const names=["录播原声","伴奏","附加音轨"];
const lane=()=>({gain:1,muted:false,solo:false,asset:null,blocks:[],mutes:[]});
const block=(at,offset,len)=>({id:uid(),at:q(at),offset:q(offset),len:q(len),fi:0,fo:0,points:[]});
function keep(a,b,cuts){
  if(!(Number.isFinite(a)&&a>=0&&Number.isFinite(b)&&b-a<=3600.00001&&Array.isArray(cuts)&&cuts.length<=24))throw Error("每首歌须在 0.1 秒至 60 分钟之间");
  const out=[];let t=a;
  for(const [u,v] of [...cuts].sort((x,y)=>x[0]-y[0])){
    if(!Number.isFinite(u)||!Number.isFinite(v)||q(u-t)<.1||q(v-u)<.1)throw Error("请检查精剪区间，删除段不能重叠");
    out.push([t,u]);t=v;
  }
  if(q(b-t)<.1)throw Error("请留出至少 0.1 秒的有效选段");
  out.push([t,b]);return out;
}
// Recording time and the edited song clock differ after cuts and repeats.
function mergeMutes(intervals){
  const out=[];
  for(const [a,b] of intervals.map(r=>r.map(q)).sort((x,y)=>x[0]-y[0])){
    if(b<=a)continue;
    const prev=out.at(-1);
    if(prev&&a<=prev[1])prev[1]=Math.max(prev[1],b);
    else out.push([a,b]);
  }
  return out;
}
function projectMutes(intervals,ranges){
  if(!intervals?.length)return [];
  const out=[];
  let at=0;
  for(const [start,end] of ranges){
    for(const [a,b] of intervals){
      if(b<=start)continue;
      if(a>=end)break;
      out.push([at+Math.max(a,start)-start,at+Math.min(b,end)-start]);
    }
    at=q(at+end-start);
  }
  return mergeMutes(out);
}
const muteFade=.006;
function muteGain(intervals,time){
  let gain=1;
  for(const [a,b] of intervals){
    if(a>time+muteFade)break;
    gain=Math.min(gain,Math.max(0,a-time,time-b)/muteFade);
  }
  return gain;
}
function checkMutes(list,duration){
  if(list===undefined)return;
  const bad=()=>{throw Error("静音区无效，请检查起止时间，每轨最多 512 个静音区")};
  if(!Array.isArray(list)||list.length>512)bad();
  let prev=-1;
  for(const r of list){
    if(!Array.isArray(r)||r.length!==2||!r.every(Number.isFinite)||r[0]<0||r[0]<=prev||r[1]<=r[0]||r[1]>duration+.001)bad();
    prev=r[1];
  }
}
function song(title,start,end,cuts,mutes=[]){
  const ranges=keep(start,end,cuts), tracks=names.map(lane);
  tracks.forEach((t,i)=>{t.mutes=projectMutes(mutes[i],ranges)});
  let len=0;
  for(const [a,b] of ranges){
    tracks[0].blocks.push(block(len,a-start,b-a));len=q(len+b-a);
  }
  return {id:uid(),title,start,end,cuts:structuredClone(cuts),len,tracks,markers:[],checked:true,studio:null};
}
function sourceAt(song,time){
  let rest=time;
  for(const [a,b] of keep(song.start,song.end,song.cuts)){
    if(rest<b-a-.00001)return q(a+rest);
    rest-=b-a;
  }
  return song.end;
}
// Validate the entire list before appending any songs. Only missing end times
// depend on their neighbour. Explicit ranges can overlap in a medley.
function chapters(text,duration,parseTime,capacity=200){
  const rows=[];
  const timestamp=String.raw`(?:\d+:)?\d+:\d{1,2}(?:\.\d{1,3})?`;
  const linePattern=new RegExp("^("+timestamp+")(?:\\s*(?:-|–|—|~|至|→)\\s*("+timestamp+"))?(?:\\s+(.+))?$");
  for(const [i,raw] of text.split(/\r?\n/).entries()){
    const line=raw.replace(/：/g,":").replace(/^\s*\[([\d:.]+)\]\s*/,"$1 ").trim();
    if(!line)continue;
    if(rows.length>=capacity)throw Error("一个工程最多 200 首，请减少导入行数");
    const match=line.match(linePattern);
    if(!match||(!match[2]&&/^(?:[-–—~→]|至)\s*\d/.test(match[3]||"")))throw Error("第 "+(i+1)+" 行格式有误，请输入起点、可选终点和歌名");
    const start=parseTime(match[1]),end=match[2]?parseTime(match[2]):null;
    const title=match[3]?.trim()||"歌曲 "+String(rows.length+1).padStart(2,"0");
    if(title.length>100)throw Error("第 "+(i+1)+" 行歌名超过 100 字");
    rows.push({line:i+1,title,start,end});
  }
  if(!rows.length)throw Error("请先粘贴歌单或读取录播标记");
  for(const [i,row] of rows.entries()){
    if(row.end===null)row.end=rows[i+1]?.start??q(duration);
    const {start,end}=row;
    if(!Number.isFinite(start+end)||start<0||end>duration+.00051||q(end-start)<.1||q(end-start)>3600)
      throw Error("第 "+row.line+" 行范围无效，请检查时间顺序和录播时长，每首限 0.1 秒至 60 分钟");
  }
  return rows;
}
function curve(points,t){
  if(!points.length)return 1;
  const k=points.findIndex(p=>p[0]>=t);
  if(k<0)return points.at(-1)[1];
  if(k===0)return points[0][1];
  const [a,u]=points[k-1],[b,v]=points[k];
  return u+(v-u)*(t-a)/(b-a);
}
function level(b,t){
  const f=b.fi?Math.min(1,t/b.fi):1,g=b.fo?Math.min(1,(b.len-t)/b.fo):1;
  return Math.max(0,curve(b.points,t)*f*g);
}
function slice(b,a,z){
  const len=q(z-a);
  if(a<0||len<.01||z>b.len+.001)throw Error("片段过短");
  const points=b.points.filter(p=>p[0]>a&&p[0]<z).map(([t,v])=>[q(t-a),v]);
  if(b.points.length){points.unshift([0,q(curve(b.points,a))]);points.push([len,q(curve(b.points,z))])}
  const part=block(b.at+a,b.offset+a,len);
  part.fi=q(Math.min(len,Math.max(0,b.fi-a)));
  part.fo=q(Math.min(len,Math.max(0,b.fo-(b.len-z))));
  // A cut inside a fade must retain the original level at the cut.
  if((a>0&&(a<b.fi||a>b.len-b.fo))||(z<b.len&&(z>b.len-b.fo||z<b.fi))){
    const at=[0,len,...points.map(p=>p[0]),q(b.fi-a),q(b.len-b.fo-a)];
    part.points=[...new Set(at.filter(t=>t>=0&&t<=len))].sort((x,y)=>x-y).map(t=>[t,q(level(b,a+t))]);
    part.fi=part.fo=0;
  }else part.points=points;
  return part;
}
function split(track,id,time){
  const i=track.blocks.findIndex(b=>b.id===id),b=track.blocks[i];
  if(!b||time<=b.at+.009||time>=b.at+b.len-.009)throw Error("请将切点放在片段内部");
  const x=q(time-b.at),right=slice(b,x,b.len);
  track.blocks.splice(i,1,slice(b,0,x),right);return right.id;
}
// A newly loaded backing file may be longer than the song. Its position is
// the file's time zero, even when that point is to the left of the view.
function align(b,at,length,duration){
  const min=Math.max(.01,b.fi,b.fo);
  at=clip(at,min-duration,length-min);
  const offset=Math.max(0,-at),start=Math.max(0,at);
  return {...b,at:start,offset,len:q(Math.min(length-start,duration-offset))};
}
function resize(b,left,right){
  if(left>=0&&right<=b.len)return slice(b,left,right);
  // Recover available source media when a previously trimmed edge is extended.
  return {...b,whole:false,at:q(b.at+left),offset:q(b.offset+left),len:q(right-left),
    points:b.points.map(([t,v])=>[q(t-left),v])};
}
function audible(s,t){return !t.muted&&(!s.tracks.some(k=>k.solo)||t.solo)}
function mix(s){
  return s.tracks.flatMap((t,i)=>audible(s,t)?t.blocks.map(({id,...b})=>({...b,gain:t.gain,track:i})):[]);
}
function snap(t,targets,radius){
  const nearest=targets.reduce((best,x)=>Math.abs(x-t)<Math.abs(best-t)?x:best,Infinity);
  return q(Math.abs(nearest-t)<=radius?nearest:t);
}
function check(s,max){
  const err=()=>{throw Error("歌单参数无效，检查音轨长度、重叠或包络点")};
  const num=(v,max=604800)=>Number.isFinite(v)&&v>=0&&v<=max;
  const id=v=>typeof v==="string"&&/^[a-f0-9-]{36}$/.test(v);
  if(!id(s.id)||typeof s.title!=="string"||!s.title.trim()||s.title.length>120||!num(s.start)||!num(s.end,max+.001)||!num(s.len,3600.001))err();
  const duration=keep(s.start,s.end,s.cuts).reduce((n,[a,b])=>n+b-a,0);
  if(Math.abs(s.len-duration)>.001||!Array.isArray(s.tracks)||s.tracks.length!==3||!Array.isArray(s.markers)||s.markers.length>512||s.markers.some(t=>!num(t,s.len)))err();
  T.check(s,s.len,false);
  let count=0;const ids=new Set();
  for(const [n,t] of s.tracks.entries()){
    T.check(t,s.len,false);
    checkMutes(t.mutes,s.len);
    if(!num(t.gain,1)||!Array.isArray(t.blocks))err();
    if(n&&t.blocks.length&&(!t.asset||typeof t.asset.name!=="string"||typeof t.asset.key!=="string"||!num(t.asset.duration)))err();
    let last=0;
    for(const b of [...t.blocks].sort((a,b)=>a.at-b.at)){
      if(!id(b.id)||ids.has(b.id)||!num(b.at)||!num(b.offset)||!num(b.len)||b.len<.01||b.at<last-.0001||b.at+b.len>s.len+.001||b.offset+b.len>(n?t.asset.duration:s.end-s.start)+.002||!num(b.fi,b.len)||!num(b.fo,b.len)||!Array.isArray(b.points)||b.points.length>32||++count>128)err();
      ids.add(b.id);last=b.at+b.len;
      let prev=-1;
      for(const [x,y] of b.points){if(!num(x,b.len)||x<=prev||!num(y,1))err();prev=x}
    }
  }
  return s;
}
function validate(doc,duration){
  if(doc?.format!=="songcut-concert-v1"||!Array.isArray(doc.songs)||doc.songs.length>200||!Array.isArray(doc.markers)||doc.markers.some(t=>!Number.isFinite(t)||t<0||t>duration)||new Set(doc.songs.map(s=>s.id)).size!==doc.songs.length)throw Error("工程格式或录播时长不匹配");
  T.check(doc,duration,true);
  if(doc.mutes!==undefined){
    if(!Array.isArray(doc.mutes)||doc.mutes.length!==2)throw Error("录播静音轨道数量无效");
    for(const list of doc.mutes)checkMutes(list,duration);
  }
  for(const s of doc.songs)check(s,duration);
  return doc;
}
const api={mergeMutes,projectMutes,muteFade,muteGain,q,clip,uid,names,lane,block,keep,song,sourceAt,curve,level,slice,split,audible,mix,snap,check,validate,chapters,resize,align};
root.SongcutConcert=api;
if(typeof module!=="undefined")module.exports=api;
})(globalThis);
