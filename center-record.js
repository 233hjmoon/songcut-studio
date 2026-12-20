(function(root) {
  "use strict";
  const LABEL = Object.freeze({x:800,y:250,size:320,cx:960,cy:410,radius:160});
  function lyricMotion(lines,seconds,parseTime) {
    let selected=-1;
    for(let i=0;i<lines.length;i++) {
      if(parseTime(lines[i].time)>seconds) break;
      selected=i;
    }
    if(selected<0) return [];
    const ease=p=>1-Math.pow(1-Math.max(0,Math.min(1,p)),3);
    const rows=[];
    for(let i=0;i<selected;i++) {
      const start=parseTime(lines[i].time), end=parseTime(lines[i+1].time);
      if(end<=start || seconds>=end+.3) continue;
      const entered=ease((end-start)/.3), exited=ease((seconds-end)/.3);
      rows.push({line:lines[i],alpha:entered*(1-exited),
        offset:72*(1-entered)*(1-exited)-72*exited});
    }
    const progress=ease((seconds-parseTime(lines[selected].time))/.3);
    rows.push({line:lines[selected],alpha:progress,offset:72*(1-progress)});
    return rows;
  }
  function draw(ctx,project,opts) {
    const hydrogen=root.SongcutHydrogenTheme;
    const colors=hydrogen.displayColors({...project,hydrogenAppearance:"dark"});
    const gradient=ctx.createLinearGradient(0,0,0,1080);
    gradient.addColorStop(0,colors[0]); gradient.addColorStop(.55,colors[1]); gradient.addColorStop(1,"#05070c");
    ctx.save(); ctx.fillStyle=gradient; ctx.fillRect(0,0,1920,1080);
    if(root.SongcutPendantBeforeGroup)root.SongcutPendantBeforeGroup('cover');
    ctx.shadowColor="rgba(0,0,0,.45)"; ctx.shadowBlur=32; ctx.shadowOffsetY=12;
    ctx.fillStyle="#0c0d10"; ctx.beginPath(); ctx.arc(960,410,260,0,Math.PI*2); ctx.fill();
    ctx.shadowColor="transparent"; ctx.shadowBlur=0; ctx.shadowOffsetY=0;
    ctx.strokeStyle="#303036"; ctx.lineWidth=3; ctx.stroke();
    ctx.save(); ctx.translate(960,410); ctx.rotate(root.SongcutVinylTheme.rotationAngle(opts.seconds,project.vinylSecondsPerTurn)); ctx.translate(-960,-410);
    for(let n=0;n<50;n++) {
      const shade=n%5===0?29:20;
      ctx.strokeStyle="rgb("+shade+","+shade+","+(shade+2)+")"; ctx.lineWidth=1;
      ctx.beginPath(); ctx.arc(960,410,169+n*1.75,0,Math.PI*2); ctx.stroke();
    }
    ctx.save(); ctx.beginPath(); ctx.arc(960,410,160,0,Math.PI*2); ctx.clip();
    ctx.translate(800,250); ctx.scale(320/643,320/643); opts.drawCover(0,0,643);
    ctx.restore(); ctx.restore();
    if(root.SongcutPendantBeforeGroup)root.SongcutPendantBeforeGroup('arm');
    ctx.strokeStyle="#f6f4f1"; ctx.lineWidth=12; ctx.lineCap="round"; ctx.lineJoin="round";
    ctx.beginPath(); ctx.moveTo(960,34); ctx.lineTo(980,135); ctx.lineTo(1001,188); ctx.lineTo(1094,270); ctx.stroke();
    ctx.fillStyle="#f8f7f5"; ctx.beginPath(); ctx.arc(960,34,16,0,Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(1083,254); ctx.lineTo(1101,251); ctx.lineTo(1127,273); ctx.lineTo(1110,291); ctx.closePath(); ctx.fill();
    function line(role,value,y,size,color,maxWidth,source) {
      const css = size+"px 'Microsoft YaHei',sans-serif";
      ctx.font = root.SongcutStudioFonts?.select(project, role, css) || css; ctx.textAlign="center"; ctx.textBaseline="top"; ctx.fillStyle=color;
      const text=hydrogen.wrapText(value,s=>ctx.measureText(s).width,maxWidth,1)[0];
      if(source?.wordMs)root.SongcutTiming.sweep(ctx,text,960,y,opts.lines,opts.lines.indexOf(source),opts.seconds,opts.parseTime);
      else ctx.fillText(text,960,y);
    }
    if(root.SongcutPendantBeforeGroup)root.SongcutPendantBeforeGroup('info');
    line("title",project.title||"未命名歌曲",715,44,"#f4f1ef",1000);
    line("artist",project.artist||"未填写主播",778,25,"#b8abb0",1000);
    if(root.SongcutPendantBeforeGroup)root.SongcutPendantBeforeGroup('lyrics');
    for(const row of lyricMotion(opts.lines,opts.seconds,opts.parseTime)) {
      ctx.globalAlpha=row.alpha;
      line("lyric",row.line.text||"（空白歌词）",862+row.offset,31,"#ece3e5",1400,row.line);
      if(row.line.translation) line("translation",row.line.translation,910+row.offset,20,"#b8a9ae",1400);
    }
    ctx.globalAlpha=1;
    if(root.SongcutPendantBeforeGroup)root.SongcutPendantBeforeGroup('progress');
    const rgb=colors[1].slice(1).match(/../g).map(v=>Math.min(255,Math.round(parseInt(v,16)*2.4+65)));
    const color="rgb("+rgb.join(",")+")", width=1920*Math.max(0,Math.min(1,opts.seconds/Math.max(opts.duration,.001)));
    if(width>0) {
      ctx.shadowColor=color; ctx.shadowBlur=18; ctx.fillStyle=color; ctx.globalAlpha=.85;
      ctx.fillRect(0,1078,width,2);
    }
    ctx.restore();
  }
  const api={LABEL,draw,lyricMotion};
  root.SongcutCenterRecord=api;
  if(typeof module!=="undefined" && module.exports) module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
