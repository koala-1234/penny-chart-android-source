// Wi-Fi always downloads, including installations that previously disabled prefetch.
export const AUTO_REFRESH_MS=15*60e3,RETRY_MS=60e3;
export function downloadAllowed(cfg,network,manual=false){
 if(network==='none'||network==='unknown')return false;
 if(network==='wifi')return true;
 return !cfg.wifi&&(manual||cfg.on);
}
export function retryDelay({failed=0,interrupted=false}={}){return failed||interrupted?RETRY_MS:AUTO_REFRESH_MS;}
