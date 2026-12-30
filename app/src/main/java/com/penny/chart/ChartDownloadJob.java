package com.penny.chart;

import android.annotation.SuppressLint;
import android.app.job.*;
import android.content.*;
import android.net.*;
import android.os.*;
import android.webkit.*;
import androidx.webkit.WebViewAssetLoader;
import org.json.*;
import java.util.concurrent.*;

/** A persisted Wi-Fi job uses the same origin, IndexedDB and checkpoint as the visible app. */
public final class ChartDownloadJob extends JobService {
    static final int ID=2815;
    static volatile ChartDownloadJob current;
    private WebView web;
    private JobParameters params;
    private ExecutorService worker;
    private StockData stocks;
    private final Handler main=new Handler(Looper.getMainLooper());
    private volatile int generation;
    static void schedule(Context context){
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler.getPendingJob(ID)!=null)return;
        JobInfo.Builder job=new JobInfo.Builder(ID,new ComponentName(context,ChartDownloadJob.class))
            .setPersisted(true).setPeriodic(15*60*1000L,5*60*1000L).setRequiresStorageNotLow(true);
        if(Build.VERSION.SDK_INT>=28)job.setRequiredNetwork(new NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build());
        else job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED);
        scheduler.schedule(job.build());
    }
    static void stopForUi(){ChartDownloadJob job=current;if(job!=null)job.finish(false);}
    @SuppressLint("SetJavaScriptEnabled")
    @Override public boolean onStartJob(JobParameters job){
        if(MainActivity.uiActive||ChartDownloadService.alive||!"wifi".equals(ChartNetwork.type(this)))return false;
        params=job;current=this;generation++;
        PcSync secrets=new PcSync(this,(fn,value)->{});stocks=new StockData(secrets::secretValue);stocks.pcChart=secrets::chartCache;stocks.setWifi(true);stocks.background=true;stocks.pcLinked=secrets::hasPeer;
        worker=Executors.newFixedThreadPool(2);
        web=new WebView(this);WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
                Uri u=req.getUrl();if("https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost()))return loader.shouldInterceptRequest(u);
                return new WebResourceResponse("text/plain","UTF-8",new java.io.ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){return true;}
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){finish(true);return true;}
        });
        web.addJavascriptInterface(new Bridge(),"PennyNative");
        web.loadUrl("https://appassets.androidplatform.net/assets/downloader.html");
        // OS jobs are bounded: stop cleanly before the ordinary execution window ends.
        main.postDelayed(()->finish(true),4*60*1000L);return true;
    }
    private void js(String script){main.post(()->{if(web!=null)web.evaluateJavascript(script,null);});}
    private void result(int run,String id,Object value,Exception error){
        if(run!=generation)return;js("window.__nativeResult("+JSONObject.quote(id)+","+(value==null?"null":value.toString())+","+(error==null?"null":JSONObject.quote(String.valueOf(error.getMessage())))+")");
    }
    public final class Bridge {
        @JavascriptInterface public String netType(){return ChartNetwork.type(ChartDownloadJob.this);}
        @JavascriptInterface public void downloadDelay(int id,int ms){if(ms>=0&&ms<=10000)main.postDelayed(()->js("window.__pennyDownloadDelay?.("+id+")"),ms);}
        @JavascriptInterface public void downloadFinished(boolean retry){main.post(()->finish(retry));}
        @JavascriptInterface public void stockMix(String kr,String us){if(kr!=null&&us!=null&&kr.length()<12&&us.length()<12)stocks.setMix(kr,us);}
        @JavascriptInterface public void stockCall(String id,String method,String args){
            if(id.length()>100||args.length()>20000||!method.equals("bars"))return;
            int run=generation;ExecutorService queue=worker;if(queue==null)return;
            queue.execute(()->{try{if(!"wifi".equals(netType()))throw new Exception("Wi-Fi 연결 대기");JSONObject a=new JSONObject(args);result(run,id,stocks.bars(a.getString("symbol"),a.getString("interval"),a.optInt("count",600),a.optLong("since",0),true,a.optBoolean("noPc",false)),null);}catch(Exception e){result(run,id,null,e);}});
        }
        @JavascriptInterface public void request(String id,String url){
            if(id.length()>100)return;int run=generation;ExecutorService queue=worker;if(queue==null)return;
            queue.execute(()->{try{if(!"wifi".equals(netType()))throw new Exception("Wi-Fi 연결 대기");result(run,id,ChartNetwork.request(url),null);}catch(Exception e){result(run,id,null,e);}});
        }
    }
    private void cleanup(){generation++;main.removeCallbacksAndMessages(null);if(web!=null){web.removeJavascriptInterface("PennyNative");web.destroy();web=null;}if(worker!=null){worker.shutdownNow();worker=null;}current=null;}
    private void finish(boolean retry){JobParameters done=params;params=null;cleanup();if(done!=null)jobFinished(done,retry);}
    @Override public boolean onStopJob(JobParameters job){params=null;cleanup();return true;}
    @Override public void onDestroy(){params=null;cleanup();super.onDestroy();}
}
