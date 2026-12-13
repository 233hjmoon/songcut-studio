(function (root) {
  "use strict";
  let schema = {themes:{}};
  const identity = () => ({x:0,y:0,scale:1,visible:true});
  const finite = (v, fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  function setSchema(value) { schema = value; }
  function groups(theme) { return schema.themes[theme] || {}; }
  function normalizeLayouts(value) {
    const result = {};
    for (const [theme, defs] of Object.entries(schema.themes)) {
      result[theme] = {};
      for (const id of Object.keys(defs)) {
        let saved = value?.[theme]?.[id] || {};
        if (theme === "vinyl-player" && id === "arm" && value?.[theme]?.arm == null && result[theme].cover) {
          const cover = result[theme].cover, origin = defs.cover, arm = defs.arm;
          saved = {x:cover.x+(origin.x-arm.x)*(1-cover.scale), y:cover.y+(origin.y-arm.y)*(1-cover.scale), scale:cover.scale, visible:cover.visible};
        }
        result[theme][id] = {x:clamp(finite(saved.x,0),-1920,1920), y:clamp(finite(saved.y,0),-1080,1080),
          scale:clamp(finite(saved.scale,1),.25,2), visible:saved.visible !== false};
      }
    }
    return result;
  }
  function transform(project, id) { return project.layouts?.[project.theme]?.[id] || identity(); }
  function mapPoint(project, id, point) {
    const b=groups(project.theme)[id]; if (!b) return point;
    const t=transform(project,id);
    return {x:b.x+t.x+(point.x-b.x)*t.scale, y:b.y+t.y+(point.y-b.y)*t.scale};
  }
  function unmapPoint(project, id, point) {
    const b=groups(project.theme)[id]; if (!b) return point;
    const t=transform(project,id);
    return {x:b.x+(point.x-b.x-t.x)/t.scale, y:b.y+(point.y-b.y-t.y)/t.scale};
  }
  function bounds(project,id) {
    const b=groups(project.theme)[id],t=transform(project,id);
    return {...b,x:b.x+t.x,y:b.y+t.y,width:b.width*t.scale,height:b.height*t.scale};
  }
  function hitTest(project,point) {
    for (const id of Object.keys(groups(project.theme)).reverse()) {
      if (!transform(project,id).visible) continue;
      const b=bounds(project,id);
      if(point.x>=b.x&&point.y>=b.y&&point.x<=b.x+b.width&&point.y<=b.y+b.height) return id;
    }
    return null;
  }
  function drawGroup(ctx,project,id,draw) {
    if (root.SongcutPendantBeforeGroup) root.SongcutPendantBeforeGroup(id);
    const b=groups(project.theme)[id]; if(!b) return draw();
    const t=transform(project,id); if(!t.visible) return;
    ctx.save();
    try { ctx.translate(b.x+t.x,b.y+t.y);ctx.scale(t.scale,t.scale);ctx.translate(-b.x,-b.y);draw(); }
    finally {ctx.restore();}
  }
  function attach({canvas,getProject,onChange,isLocked}) {
    const $=id=>document.getElementById(id), overlay=$("layout-overlay"),toggle=$("layout-edit"), panel=$("layout-panel"), select=$("layout-group");
    const fields={x:$("layout-x"),y:$("layout-y"),scale:$("layout-scale"),visible:$("layout-visible")};
    let selected="cover",lastTheme="",editing=false,drag=null,lastSignature="";
    const presetStore=root.SongcutLayoutPresets.createPresetStore(localStorage,(theme,value)=>{
      const data=normalizeLayouts({[theme]:value})[theme];
      if(theme==='liubai' && value.liubai)data.liubai=root.Liubai.normalize(value.liubai);
      return data;
    },['flow-player','vinyl-player','hydrogen-player','liubai']);
    const presetStatus=$("preset-status"),presetList=$("preset-list");
    const presetMessage=message=>{presetStatus.textContent=message;};
    function refreshPresets() {
      try {
        const current=presetList.value, entries=presetStore.list(getProject().theme);
        presetList.replaceChildren(...entries.map(item=>{const o=document.createElement('option');o.value=item.name;o.textContent=item.name;return o;}));
        if(entries.some(item=>item.name===current))presetList.value=current;
        $("preset-apply").disabled=!entries.length||isLocked();$("preset-delete").disabled=!entries.length||isLocked();
      } catch(error) {presetMessage('无法读取布局预设：'+error.message);}
    }

    const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*1920/r.width,y:(e.clientY-r.top)*1080/r.height};};
    function update(changes) {
      if(isLocked()) return;
      const p=getProject();p.layouts=normalizeLayouts(p.layouts);
      p.layouts[p.theme][selected]={...p.layouts[p.theme][selected],...changes};
      p.layouts=normalizeLayouts(p.layouts);refresh();onChange();
    }
    function refresh() {
      const p=getProject(),defs=groups(p.theme),supported=Object.keys(defs).length>0,locked=isLocked();
      toggle.disabled=!supported||locked;toggle.textContent=editing?"完成排版":"编辑排版";toggle.setAttribute("aria-pressed",String(editing));
      panel.classList.toggle("hidden",!supported);$("layout-unavailable").classList.toggle("hidden",supported);
      if(lastTheme!==p.theme) {
        select.replaceChildren(...Object.entries(defs).map(([id,d])=>{const o=document.createElement("option");o.value=id;o.textContent=d.label;return o;}));
        if(!defs[selected]) selected=Object.keys(defs)[0]||"cover";
        lastTheme=p.theme;lastSignature="";refreshPresets();
      }
      select.value=selected;
      overlay.classList.toggle("hidden",!editing||!supported||locked);
      if(!supported) return;
      const t=transform(p,selected);
      for(const [key,input] of Object.entries(fields)) {
        input.disabled=locked;
        if(key==="visible")input.checked=t.visible;
        else if(document.activeElement!==input) input.value=String(Math.round((key==="scale"?t[key]*100:t[key])*10)/10);
      }
      const sig=JSON.stringify([p.theme,defs,p.layouts,selected,editing,locked]);if(sig===lastSignature)return;lastSignature=sig;
      overlay.replaceChildren();
      if(!editing||locked)return;
      const ns="http://www.w3.org/2000/svg";
      const rect=(b,cls)=>{const el=document.createElementNS(ns,"rect");for(const k of ["x","y","width","height"])el.setAttribute(k,b[k]);el.setAttribute("class",cls);overlay.append(el);return el;};
      for(const id of Object.keys(defs)){
        if(!transform(p,id).visible&&id!==selected)continue;
        const b=bounds(p,id);rect(b,id===selected?"layout-selection":"layout-outline");
        if(id===selected){
          const label=document.createElementNS(ns,"text");label.setAttribute("x",Math.max(5,b.x+7));label.setAttribute("y",Math.max(30,b.y-10));label.textContent=defs[id].label+(t.visible?"":"（已隐藏）");overlay.append(label);
          const right=p.theme==='liubai'?Math.min(1904,b.x+b.width):b.x+b.width;
          const bottom=p.theme==='liubai'?Math.min(1064,b.y+b.height):b.y+b.height;
          const handle=rect({x:right-15,y:bottom-15,width:30,height:30},"layout-handle");handle.dataset.handle="resize";
        }
      }
    }
    $("preset-save").addEventListener("click",()=>{
      if(isLocked())return;try{const p=getProject();presetStore.save(p.theme,$("preset-name").value,p.theme==="liubai"?{...p.layouts.liubai,liubai:{...p.liubai,history:{}}}:p.layouts[p.theme]);refreshPresets();presetList.value=$("preset-name").value.trim();presetMessage("已保存本主题布局预设。");}catch(error){presetMessage(error.message);}
    });
    $("preset-apply").addEventListener("click",()=>{
      if(isLocked())return;try{const p=getProject(),item=presetStore.list(p.theme).find(x=>x.name===presetList.value);if(!item)throw new Error("请先选择预设。");p.layouts=normalizeLayouts(p.layouts);if(p.theme==="liubai" && item.layout.liubai){
        p.liubai=item.layout.liubai;delete item.layout.liubai;root.Liubai.refresh(p);
      }
      p.layouts[p.theme]=item.layout;refresh();onChange();presetMessage("已应用布局预设。");}catch(error){presetMessage(error.message);}
    });
    $("preset-delete").addEventListener("click",()=>{
      if(isLocked()||!presetList.value)return;const name=presetList.value;if(!window.confirm(`删除预设“${name}”？`))return;
      try{presetStore.remove(getProject().theme,name);refreshPresets();presetMessage("已删除预设。");}catch(error){presetMessage(error.message);}
    });
    $("preset-export").addEventListener("click",()=>{
      try{const blob=new Blob([presetStore.exportJSON()],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='歌切布局预设.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);presetMessage("已导出全部布局预设。");}catch(error){presetMessage(error.message);}
    });
    $("preset-import").addEventListener("change",async e=>{
      const input=e.target,file=input.files?.[0];if(!file)return;
      try{if(file.size>1024*1024)throw new Error("预设文件超过 1 MB。");const result=presetStore.importJSON(await file.text());refreshPresets();presetMessage(`已导入 ${result.added} 个预设，跳过 ${result.skipped} 个同名预设。`);}catch(error){presetMessage("导入失败："+error.message);}finally{input.value='';}
    });
    toggle.addEventListener("click",()=>{editing=!editing;drag=null;refresh();});
    select.addEventListener("change",()=>{selected=select.value;refresh();});
    fields.visible.addEventListener("change",()=>update({visible:fields.visible.checked}));
    for(const key of ["x","y","scale"])fields[key].addEventListener("input",()=>{
      if(fields[key].value===""||!fields[key].validity.valid)return;
      update({[key]:Number(fields[key].value)/(key==="scale"?100:1)});
    });
    $("layout-reset-one").addEventListener("click",()=>update(identity()));
    $("layout-reset-theme").addEventListener("click",()=>{
      if(isLocked())return;const p=getProject();p.layouts=normalizeLayouts(p.layouts);delete p.layouts[p.theme];p.layouts=normalizeLayouts(p.layouts);refresh();onChange();
    });
    overlay.addEventListener("pointerdown",e=>{
      if(!editing||isLocked()||e.button!==0)return;const p=getProject(),pt=point(e);
      const resize=e.target.dataset.handle==="resize";
      const id=resize?selected:hitTest(p,pt);if(!id)return;selected=id;
      drag={id:e.pointerId,start:pt,resize,original:{...transform(p,id)}};overlay.setPointerCapture(e.pointerId);e.preventDefault();refresh();
    });
    overlay.addEventListener("pointermove",e=>{
      if(!drag||drag.id!==e.pointerId||isLocked())return;
      const pt=point(e),d=drag,def=groups(getProject().theme)[selected];
      if(d.resize){const dx=pt.x-d.start.x,dy=pt.y-d.start.y;update({scale:d.original.scale+(dx*def.width+dy*def.height)/(def.width**2+def.height**2)});}
      else update({x:d.original.x+pt.x-d.start.x,y:d.original.y+pt.y-d.start.y});
    });
    const finish=e=>{if(drag?.id===e.pointerId){drag=null;if(overlay.hasPointerCapture(e.pointerId))overlay.releasePointerCapture(e.pointerId);onChange();}};
    overlay.addEventListener("pointerup",finish);overlay.addEventListener("pointercancel",finish);overlay.addEventListener("lostpointercapture",()=>{drag=null;});
    refresh();return {refresh,editing:()=>editing&&Object.keys(groups(getProject().theme)).length>0};
  }
  const api={setSchema,groups,normalizeLayouts,transform,mapPoint,unmapPoint,bounds,hitTest,drawGroup,attach};
  root.SongcutLayout=api;if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
