let sequence=0;const pending=new Map();
globalThis.__pennyDownloadDelay=id=>{const resolve=pending.get(id);if(resolve){pending.delete(id);resolve();}};
export const downloadSleep=ms=>new Promise(resolve=>{
 if(globalThis.PennyNative?.downloadDelay){const id=++sequence;pending.set(id,resolve);PennyNative.downloadDelay(id,ms);}
 else setTimeout(resolve,ms);
});
