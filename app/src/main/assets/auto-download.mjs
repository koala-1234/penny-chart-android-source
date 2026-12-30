import {downloadAllowed,RETRY_MS} from './download-policy.mjs';
// A native Handler wakes the WebView when its ordinary JS timers are throttled.
export function startAutoDownload(prefetch,{network,settings,onError=()=>{}}){
 let timer,disposed=false;
 const schedule=()=>{clearTimeout(timer);if(!disposed)timer=setTimeout(tick,RETRY_MS);};
 const tick=()=>{if(disposed)return;if(downloadAllowed(settings(),network()))void prefetch.run().catch(onError);schedule();};
 const changed=()=>{prefetch.networkChanged?.();tick();};
 window.addEventListener('online',changed);window.addEventListener('penny-network',changed);
 window.addEventListener('penny-download-tick',tick);
 window.__prefetchRun=tick;
 timer=setTimeout(tick,1500);
 return ()=>{disposed=true;clearTimeout(timer);window.removeEventListener('online',changed);window.removeEventListener('penny-network',changed);window.removeEventListener('penny-download-tick',tick);};
}
