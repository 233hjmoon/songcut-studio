  // Only the desktop host can acknowledge exit. Wait for both IndexedDB transactions.
  async function closeStudio() {
    if (window === window.top && window.chrome?.webview) {
      window.chrome.webview.postMessage("request-exit");
    }
  }
  if (window === window.top && window.chrome?.webview) {
    window.songcutPrepareExit = async function () {
      try {
        clearTimeout(saveTimer);
        const saved = await Promise.all([persistDraft(),window.songcutFlushConcert?.()]);
        if (saved.includes(false)) throw Error("草稿未能保存");
        window.chrome.webview.postMessage("saved");
      } catch (err) {
        window.chrome.webview.postMessage("save-failed");
      }
    };
    window.chrome.webview.addEventListener("message",ev=>{
      if (typeof ev.data==="string" && ev.data.startsWith("file:")) {
        const text=ev.data.substring(5);
        status(text,!text.startsWith("已保存")&&!text.includes("取消"));
      }
      if (ev.data === "exit") window.songcutPrepareExit();
    });
  }
