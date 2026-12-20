(function(root){
"use strict";
const q=v=>Math.round(v*1000)/1000;
const effects=["normalize","denoise","voice","limit","smooth"];
const empty=Object.freeze([]);
const hasSound=s=>effects.some(k=>s?.[k]);
function check(entity,duration,raw){
  const invalid=()=>{throw Error("区间音量无效，请检查范围、重叠和分贝值，每轨最多 512 段")};
  const opt=entity.sound;
  if(opt!==undefined&&(!opt||typeof opt!=="object"||Array.isArray(opt)||Object.entries(opt).some(([k,v])=>!effects.includes(k)||typeof v!=="boolean")))throw Error("声音优化设置无效");
  if(entity.gains===undefined)return;
  if(raw&&(!Array.isArray(entity.gains)||entity.gains.length!==2))invalid();
  for(const lane of raw?entity.gains:[entity.gains]){
    if(!Array.isArray(lane)||lane.length>512)invalid();
    let prev=0;
    for(const r of lane){
      if(!Array.isArray(r)||r.length!==3||!r.every(Number.isFinite)||r[0]<prev||r[1]-r[0]<.00099||r[1]>duration+.001||r[2]<-36||r[2]>12)invalid();
      prev=r[1];
    }
  }
}
function join(rows){
  const out=[];
  for(const [a,b,db] of rows){
    if(q(a)>=q(b)||!db)continue;
    if(out.length&&out.at(-1)[1]===q(a)&&out.at(-1)[2]===db)out.at(-1)[1]=q(b);
    else out.push([q(a),q(b),db]);
  }
  return out;
}
function paint(list,left,right,db){
  const next=[];
  for(const [a,b,v] of list){
    if(b<=left||a>=right)next.push([a,b,v]);
    else{
      if(a<left)next.push([a,left,v]);
      if(b>right)next.push([right,b,v]);
    }
  }
  return join([...next,[left,right,db]].sort((a,b)=>a[0]-b[0]));
}
function project(list,ranges){
  if(!list?.length)return [];
  const out=[];
  let time=0;
  for(const [start,end] of ranges){
    for(const [a,b,v] of list){
      if(b<=start)continue;
      if(a>=end)break;
      out.push([time+Math.max(a,start)-start,time+Math.min(b,end)-start,v]);
    }
    time=q(time+end-start);
  }
  return join(out);
}
function inherit(song,doc,backing=false){
  const ranges=root.SongcutConcert.keep(song.start,song.end,song.cuts);
  song.sound={...doc.sound};
  song.tracks.forEach((t,i)=>{t.gains=i===0||i===1&&backing?project(doc.gains?.[i],ranges):[]});
  return song;
}
const api={check,paint,project,inherit,effects,hasSound,empty};
root.SongcutClipTools=api;
if(typeof module!=="undefined")module.exports=api;
})(globalThis);
