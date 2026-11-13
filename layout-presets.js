(function(root){
 'use strict';
 const KEY='songcut-layout-presets-v1', KIND='songcut-layout-presets';
 function createPresetStore(storage, normalize, themes){
  const clone=value=>JSON.parse(JSON.stringify(value));
  function parse(raw){
   const data=JSON.parse(raw);
   if(!data || data.kind!==KIND || data.version!==1 || !Array.isArray(data.presets) || data.presets.length>100) throw new Error('预设文件格式不正确或数量超过 100 个。');
   const keys=new Set();
   return data.presets.map(item=>{
    if(!item || !themes.includes(item.theme) || typeof item.name!=='string' || !item.name.trim() || item.name.trim().length>60 || !item.layout || typeof item.layout!=='object' || Array.isArray(item.layout)) throw new Error('预设内容不完整或主题不受支持。');
    const name=item.name.trim(),key=JSON.stringify([item.theme,name]);if(keys.has(key))throw new Error('预设文件中存在重复名称。');keys.add(key);
    return {theme:item.theme,name,layout:normalize(item.theme,clone(item.layout))};
   });
  }
  function load(){const value=storage.getItem(KEY);return value?parse(value):[];}
  function dump(list){return JSON.stringify({kind:KIND,version:1,presets:list},null,2);}
  function write(list){if(list.length>100)throw new Error('最多保存 100 个预设。');storage.setItem(KEY,dump(list));}
  return {
   list(theme){return clone(load().filter(x=>x.theme===theme));},
   save(theme,name,layout){
    if(!themes.includes(theme))throw new Error('当前主题不支持布局预设。');
    if(typeof name!=='string'||!name.trim()||name.trim().length>60)throw new Error('请输入 1 至 60 个字符的预设名称。');
    const all=load();name=name.trim();if(all.some(x=>x.theme===theme&&x.name===name))throw new Error('同一主题已有同名预设，请使用其他名称。');
    all.push({theme,name,layout:normalize(theme,clone(layout))});write(all);
   },
   remove(theme,name){const all=load(),next=all.filter(x=>x.theme!==theme||x.name!==name);if(next.length===all.length)throw new Error('预设不存在。');write(next);},
   exportJSON(){return dump(load());},
   importJSON(raw){const incoming=parse(raw),all=load();let added=0,skipped=0;for(const p of incoming){if(all.some(x=>x.theme===p.theme&&x.name===p.name))skipped++;else{all.push(p);added++;}}write(all);return {added,skipped};}
  };
 }
 const api={createPresetStore};if(typeof module!=='undefined'&&module.exports)module.exports=api;if(root)root.SongcutLayoutPresets=api;
})(typeof window!=='undefined'?window:null);
