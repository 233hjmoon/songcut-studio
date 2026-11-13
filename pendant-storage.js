(function (root) {
  'use strict';
  const DB='songcut-studio-drafts', STORE='projects', KEY='current';
  function open() {
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(DB,1);
      request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>resolve(request.result);
    });
  }
  async function read() {
    const db=await open();
    try{return await new Promise((resolve,reject)=>{
      const transaction=db.transaction(STORE,'readonly');const request=transaction.objectStore(STORE).get(KEY);
      request.onsuccess=()=>resolve(request.result || null);request.onerror=()=>reject(request.error);
    });}finally{db.close();}
  }
  async function write(value) {
    const db=await open();
    try{return await new Promise((resolve,reject)=>{
      const transaction=db.transaction(STORE,'readwrite');transaction.objectStore(STORE).put(value,KEY);
      transaction.oncomplete=()=>resolve(true);transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error);
    });}finally{db.close();}
  }
  async function backup(value) {
    const db=await open(),id='conflict-'+Date.now()+'-'+crypto.randomUUID();
    try{return await new Promise((resolve,reject)=>{
      const transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
      store.put(value,id);store.put(id,'latest-conflict-backup');
      transaction.oncomplete=()=>resolve(id);transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error);
    });}finally{db.close();}
  }
  async function readBackup() {
    const db=await open();
    try{return await new Promise((resolve,reject)=>{
      const transaction=db.transaction(STORE,'readonly'),store=transaction.objectStore(STORE),first=store.get('latest-conflict-backup');
      first.onsuccess=()=>{if(!first.result){resolve(null);return;}const second=store.get(first.result);second.onsuccess=()=>resolve(second.result||null);second.onerror=()=>reject(second.error);};
      first.onerror=()=>reject(first.error);
    });}finally{db.close();}
  }
  async function hasBackup() {
    const db=await open();
    try{return await new Promise((resolve,reject)=>{
      const request=db.transaction(STORE,'readonly').objectStore(STORE).get('latest-conflict-backup');
      request.onsuccess=()=>resolve(!!request.result);request.onerror=()=>reject(request.error);
    });}finally{db.close();}
  }
  root.SongcutPendantStorage={read,write,backup,readBackup,hasBackup};
})(window);
