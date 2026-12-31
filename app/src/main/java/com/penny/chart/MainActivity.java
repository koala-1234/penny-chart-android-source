package com.penny.chart;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** Local app assets only. The bridge has no arbitrary code, credentials, orders or filesystem access. */
public class MainActivity extends androidx.fragment.app.FragmentActivity {
    static volatile boolean uiActive;
    private PcSync sync;
    private SecData sec;
    // SEC downloads are a few MB and rate-limited: one at a time, off the shared network pool
    private final ExecutorService secWork = Executors.newSingleThreadExecutor();
    private RelayLink relay;
    private AppLock lock;
    private OwnerPairServer ownerPair;
    private UpdateManager updates;
    private final java.util.concurrent.ExecutorService relayWorker=Executors.newSingleThreadExecutor();
    private StockData stocks;
    private final java.util.concurrent.ExecutorService syncWorker=Executors.newSingleThreadExecutor();
    private final androidx.activity.result.ActivityResultLauncher<com.journeyapps.barcodescanner.ScanOptions> scanner=registerForActivityResult(new com.journeyapps.barcodescanner.ScanContract(), r->{String c=r.getContents();if(c==null)return;if(c.startsWith("PENNYKEYS1."))syncWorker.execute(()->sync.importKeyQr(c));else syncWorker.execute(()->sync.pair(c));});
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private final ExecutorService network = Executors.newFixedThreadPool(3);
    // 2.8.49: logo downloads get their own thread, so a first start with 40 logos to fetch never queues behind (or in front of) the quotes and candles
    private final ExecutorService logoNet = Executors.newSingleThreadExecutor();
    // the member account sync waits for the server: its own thread, one call at a time
    private final ExecutorService accountNet = Executors.newSingleThreadExecutor();
    private AccountSync account;
    private LogoStore logos;
    private WebView web;
    private byte[] pendingExport;
    private ValueCallback<Uri[]> fileCallback;
    private boolean destroyed;
    private volatile boolean resumed;
    private volatile boolean downloading;
    private boolean releaseAfterPortrait;
    // 2.8.67: light (일반) style. Remembered natively so the bars and backdrop match before the page paints.
    private FrameLayout rootView;private boolean lightUi;
    private int downloadOwners;
    private static final int IMPORT = 41, EXPORT = 42, FILE = 43, NOTIFY = 44;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        uiActive=true;ChartDownloadJob.stopForUi();ChartDownloadJob.schedule(this);
        sync=new PcSync(this,(fn,v)->js("window."+fn+"&&window."+fn+"("+v+")"));sec=new SecData(this,sync);
        ownerPair=new OwnerPairServer(this,sync,(fn,v)->js("window."+fn+"&&window."+fn+"("+v+")"),qr->syncWorker.submit(()->{sync.pair(qr);return sync.linkedTo(new JSONObject(qr).getString("fp"));}).get(25,java.util.concurrent.TimeUnit.SECONDS));
        stocks=new StockData(sync::secretValue);stocks.tossProxy=sync::tossViaPc;stocks.pcChart=sync::chartCache;stocks.pcLinked=()->sync.hasPeer()||relay!=null&&relay.hasPc();stocks.tossHere=getSharedPreferences("stock",MODE_PRIVATE).getBoolean("tossHere",false);logos=new LogoStore(getFilesDir());
        relay=new RelayLink(this,(fn,v)->js("window."+fn+"&&window."+fn+"("+v+")"));
        relay.onWipe=this::wipeAll;account=new AccountSync(this);
        relay.ownName=sync::deviceName;   // 2.8.62: sent to the other devices end-to-end encrypted only
        updates=new UpdateManager(this,(fn,v)->js("window."+fn+"&&window."+fn+"("+v+")"));
        try{Class.forName("com.penny.chart.PushBridge").getMethod("start",android.content.Context.class).invoke(null,this);}catch(Throwable ignored){}
        FrameLayout root = new FrameLayout(this);
        rootView=root;lightUi=getSharedPreferences("ui",MODE_PRIVATE).getBoolean("light",false);
        root.setBackgroundColor(lightUi?Color.rgb(0xf8,0xf4,0xea):Color.rgb(16,20,28));
        android.content.pm.PackageInfo provider=WebView.getCurrentWebViewPackage();
        int webVersion=0;try{webVersion=Integer.parseInt(provider.versionName.split("\\.")[0]);}catch(Exception ignored){}
        if(webVersion<110){
            android.widget.TextView help=new android.widget.TextView(this);
            help.setText("Penny를 실행하려면 Android System WebView를 업데이트해주세요.\n\n이 화면을 탭하면 업데이트 페이지가 열립니다.");help.setTextColor(Color.WHITE);help.setTextSize(17);help.setPadding(40,40,40,40);help.setGravity(17);
            help.setOnClickListener(v->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://play.google.com/store/apps/details?id="+(provider==null?"com.google.android.webview":provider.packageName))));}catch(Exception ignored){help.setText("Play 스토어에서 Android System WebView 또는 Chrome을 업데이트해주세요.");}});
            root.addView(help,new FrameLayout.LayoutParams(-1,-1));setContentView(root);return;
        }
        web = new WebView(this);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT,false);
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        applyUiStyle();
        lock=new AppLock(this,root,()->js("window.__lockState&&window.__lockState("+lock.stateJson()+")"));lock.onCreate();
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets b = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(b.left,b.top,b.right,b.bottom); return insets;
            });
        }
        applyOrientation(getResources().getConfiguration());
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("https".equals(u.getScheme()) && "appassets.androidplatform.net".equals(u.getHost())) return loader.shouldInterceptRequest(u);
                return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",java.util.Collections.emptyMap(),new java.io.ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return !request.getUrl().toString().startsWith(ORIGIN+"/assets/"); }
            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                Log.e("Penny","WebView renderer exited");
                root.removeView(view); view.destroy(); web=null;
                android.widget.TextView recovery = new android.widget.TextView(MainActivity.this);
                recovery.setText("차트를 다시 열어주세요.\n탭하면 복구합니다."); recovery.setTextColor(Color.WHITE); recovery.setGravity(17);
                recovery.setOnClickListener(v->recreate()); root.addView(recovery,new FrameLayout.LayoutParams(-1,-1)); return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                if (BuildConfig.DEBUG) Log.d("PennyJS",message.message()+" @"+message.lineNumber()); return true;
            }
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback=callback;
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                internalReturnAt=System.currentTimeMillis();startActivityForResult(pick,FILE); return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"PennyNative");
        web.loadUrl(ORIGIN+"/assets/index.html");
        startDownloadWatcher();
        getOnBackPressedDispatcher().addCallback(this,new androidx.activity.OnBackPressedCallback(true){
            @Override public void handleOnBackPressed(){if(web==null){setEnabled(false);getOnBackPressedDispatcher().onBackPressed();return;}web.evaluateJavascript("window.__back&&window.__back()",value->{if(!"true".equals(value)){setEnabled(false);getOnBackPressedDispatcher().onBackPressed();setEnabled(true);}});}
        });
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("price","Penny 가격 알림",NotificationManager.IMPORTANCE_DEFAULT));
    }
    private android.net.ConnectivityManager.NetworkCallback downloadNetwork;
    private final android.os.Handler downloadWatch=new android.os.Handler(android.os.Looper.getMainLooper());
    private void startDownloadWatcher(){
        downloadNetwork=new android.net.ConnectivityManager.NetworkCallback(){
            private String previous="";
            private void changed(){String type=ChartNetwork.type(MainActivity.this);if(type.equals(previous))return;previous=type;js("window.dispatchEvent(new Event('penny-network'))");}
            @Override public void onAvailable(android.net.Network network){changed();}
            @Override public void onLost(android.net.Network network){changed();}
            @Override public void onCapabilitiesChanged(android.net.Network network,android.net.NetworkCapabilities caps){changed();}
        };
        getSystemService(android.net.ConnectivityManager.class).registerDefaultNetworkCallback(downloadNetwork);
        downloadWatch.postDelayed(new Runnable(){public void run(){if(destroyed)return;if(resumed||downloading)js("window.dispatchEvent(new Event('penny-download-tick'))");downloadWatch.postDelayed(this,60000);}},60000);
    }
    private synchronized boolean setDownloadActive(int owner,boolean running){
        if(running&&!resumed&&!downloading)return false;
        int next=running?downloadOwners|owner:downloadOwners&~owner;
        try{if(next!=0&&downloadOwners==0){fgsStop.removeCallbacksAndMessages(null);fgsStartedAt=System.currentTimeMillis();androidx.core.content.ContextCompat.startForegroundService(this,new Intent(this,ChartDownloadService.class));}
            else if(next==0){
                // Android kills the app if a foreground service is stopped before it has called startForeground(): a sync that fails at once (PC off) used to do exactly that.
                long wait=Math.max(0,2500-(System.currentTimeMillis()-fgsStartedAt));
                if(wait==0)stopService(new Intent(this,ChartDownloadService.class));
                else fgsStop.postDelayed(()->{synchronized(MainActivity.this){if(downloadOwners==0)stopService(new Intent(this,ChartDownloadService.class));}},wait);
            }
            downloadOwners=next;downloading=next!=0;return true;
        }catch(RuntimeException e){return false;}
    }
    private long fgsStartedAt;
    private final android.os.Handler fgsStop=new android.os.Handler(android.os.Looper.getMainLooper());
    private void runPcSync(String mobile,boolean initial){
        boolean held=setDownloadActive(2,true);
        try{sync.sync(mobile,initial);}finally{if(held)setDownloadActive(2,false);}
    }
    void js(String script) { runOnUiThread(()->{if (!destroyed&&web!=null) {if(downloading&&!resumed){web.onResume();web.resumeTimers();}web.evaluateJavascript(script,null);}}); }
    private void result(String id, Object value, String error) {
        js("window.__nativeResult("+JSONObject.quote(id)+","+(value==null?"null":value.toString())+","+(error==null?"null":JSONObject.quote(error))+")");
    }
    static byte[] readBounded(InputStream in, int limit) throws Exception {
        try (InputStream stream=in; ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[8192]; int n; while((n=stream.read(buf))!=-1) { if(out.size()+n>limit) throw new Exception("파일 크기 제한을 초과했습니다"); out.write(buf,0,n); } return out.toByteArray();
        }
    }
    private void applyUiStyle(){
        int bg=lightUi?Color.rgb(0xf8,0xf4,0xea):Color.rgb(16,20,28);
        if(rootView!=null)rootView.setBackgroundColor(bg);
        if(web!=null)web.setBackgroundColor(bg);
        getWindow().getDecorView().setBackgroundColor(bg);
        getWindow().setStatusBarColor(bg);getWindow().setNavigationBarColor(bg);
        androidx.core.view.WindowInsetsControllerCompat bars=androidx.core.view.WindowCompat.getInsetsController(getWindow(),getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(lightUi);bars.setAppearanceLightNavigationBars(lightUi);
    }
    // 2.8.69: coming back from the app's own QR scanner or file picker is not "opening the app", so it does not take Toss
    // back from the PC (2.8.68 takes it on a real open / foreground). Set when such a screen is launched, used once by onResume.
    private volatile long internalReturnAt;
    public final class Bridge {
        @JavascriptInterface public String appVersion(){return BuildConfig.VERSION_NAME;}
        // 2.8.69: while the app lock is on and not yet passed, the calls that change keys, paired devices, the relay group,
        // backups or install an update are refused. Reading (sync, key previews, quotes) keeps running so the app is ready on unlock.
        private boolean lockedOut(){if(lock==null||!lock.isLocked())return false;js("window.__nativeMessage&&window.__nativeMessage(\"먼저 Penny 잠금을 해제해주세요\")");return true;}
        @JavascriptInterface public void setUiStyle(boolean light){runOnUiThread(()->{if(light==lightUi)return;lightUi=light;getSharedPreferences("ui",MODE_PRIVATE).edit().putBoolean("light",light).apply();applyUiStyle();});}
        // 2.8.45: in-app rotate button. Works even when the phone's auto-rotate is off; does not touch system settings.
        // Back to portrait: pin PORTRAIT first (UNSPECIFIED alone leaves a rotation-locked phone in landscape), then release once portrait.
        @JavascriptInterface public void setLandscape(boolean on){runOnUiThread(()->{
            if(on){releaseAfterPortrait=false;setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);return;}
            boolean land=getResources().getConfiguration().orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE;
            releaseAfterPortrait=land;setRequestedOrientation(land?android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT:android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);});}
        @JavascriptInterface public void ownerPairStart(){runOnUiThread(()->{if(lock!=null&&lock.isLocked()){js("window.__nativeMessage(\"먼저 Penny 잠금을 해제해주세요\")");return;}network.execute(()->ownerPair.begin());});}
        @JavascriptInterface public void ownerPairStop(){if(ownerPair!=null)ownerPair.stop();}
        @JavascriptInterface public void ownerPairStatus(){if(ownerPair!=null)ownerPair.emit();}
        @JavascriptInterface public void ownerIssuePc(){if(lockedOut())return;syncWorker.execute(()->sync.issuePcPairing());}
        @JavascriptInterface public void downloadDelay(int id,int ms){if(ms<0||ms>10000)return;new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->js("window.__pennyDownloadDelay&&window.__pennyDownloadDelay("+id+")"),ms);}
        @JavascriptInterface public void scanQr(){if(lockedOut())return;internalReturnAt=System.currentTimeMillis();runOnUiThread(()->scanner.launch(new com.journeyapps.barcodescanner.ScanOptions().setDesiredBarcodeFormats(com.journeyapps.barcodescanner.ScanOptions.QR_CODE).setPrompt("PC Penny의 연결 QR 또는 키 QR를 스캔하세요").setBeepEnabled(false).setOrientationLocked(true)));}
        @JavascriptInterface public void pairPc(String code){if(lockedOut())return;syncWorker.execute(()->sync.pair(code));}
        @JavascriptInterface public void syncPc(String mobile){syncWorker.execute(()->runPcSync(mobile,false));}
        @JavascriptInterface public void initialSync(String mobile){syncWorker.execute(()->runPcSync(mobile,true));}
        @JavascriptInterface public void syncStatus(){sync.statusEvent();}
        @JavascriptInterface public void forgetPc(){if(lockedOut())return;syncWorker.execute(()->sync.forget());}
        @JavascriptInterface public void debugMoveHost(){if(BuildConfig.DEBUG)syncWorker.execute(()->sync.debugMoveHost());}
        @JavascriptInterface public boolean downloadAlive(){return downloading&&ChartDownloadService.alive;}
        @JavascriptInterface public boolean downloadRunning(boolean running){return setDownloadActive(1,running);}
        @JavascriptInterface public void stockCall(String id,String method,String args){if(id.length()>100||args.length()>20000)return;(method.equals("logos")?logoNet:network).execute(()->{try{org.json.JSONObject a=new org.json.JSONObject(args);stocks.setWifi("wifi".equals(netType()));Object r;if(method.equals("bars"))r=stocks.bars(a.getString("symbol"),a.getString("interval"),a.optInt("count",600),a.optLong("since",0),a.optBoolean("bulk",false),a.optBoolean("noPc",false));else if(method.equals("fearGreed"))r=MarketSentiment.fearGreed();else if(method.equals("compassBars"))r=stocks.compassBars(a.getString("symbol"));else if(method.equals("quotes"))r=stocks.quotes(a.getJSONArray("symbols"));else if(method.equals("has"))r=new org.json.JSONObject().put("alpaca",stocks.hasAlpaca()).put("toss",stocks.hasToss());else if(method.equals("logos"))r=new org.json.JSONObject().put("logos",logos.batch(a.getJSONArray("items")));else throw new Exception("허용되지 않은 조회");result(id,r,null);}catch(Exception e){result(id,null,e.getMessage()==null?"시세 조회 실패":e.getMessage());}});}
        /** 2.9.0 Home: a source link of a signal opens in the browser. https only, after a tap in the app. */
        @JavascriptInterface public void openWeb(String url){if(url==null||url.length()>900||!url.matches("https://[^\\s\"<>]+"))return;runOnUiThread(()->{if(!uiActive)return;try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}catch(android.content.ActivityNotFoundException e){js("window.__nativeMessage('링크를 열 앱이 없습니다')");}});}
        @JavascriptInterface public void openAaii(){runOnUiThread(()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://www.aaii.com/sentimentsurvey")));}catch(android.content.ActivityNotFoundException ignored){}});}
        @JavascriptInterface public void stockMix(String kr,String us){if(kr!=null&&us!=null&&kr.length()<12&&us.length()<12)stocks.setMix(kr,us);}
        @JavascriptInterface public void debugStockBases(String alpaca,String toss){if(BuildConfig.DEBUG)stocks.debugBases(alpaca,toss);}
        @JavascriptInterface public void debugAgePeer(int days){if(BuildConfig.DEBUG)syncWorker.execute(()->sync.debugAgePeer(days));}
        @JavascriptInterface public boolean tossHere(){return stocks.tossHere;}
        // 2.8.66: Toss token handed over by use: is the PC holding it, and the user touched this app (take it back on the next read)
        @JavascriptInterface public boolean tossYielded(){return stocks!=null&&stocks.tossYielded;}
        @JavascriptInterface public void tossReclaim(){if(stocks!=null)stocks.tossReclaim();}
        @JavascriptInterface public boolean pcLinked(){java.util.function.BooleanSupplier f=stocks.pcLinked;return f!=null&&f.getAsBoolean();}
        @JavascriptInterface public void setTossHere(boolean on){stocks.tossHere=on;getSharedPreferences("stock",MODE_PRIVATE).edit().putBoolean("tossHere",on).apply();}
        @JavascriptInterface public void account(String id,String method,String args){if(id==null||id.length()>100||method==null||args==null||args.length()>8*1024*1024)return;
            if(("login".equals(method)||"logout".equals(method))&&lockedOut()){result(id,null,"locked");return;}
            accountNet.execute(()->{try{result(id,account.call(method,args),null);}catch(AccountSync.Code e){result(id,null,e.getMessage());}catch(Exception e){Log.w("Penny","account "+method+": "+e.getClass().getSimpleName());result(id,null,"server");}});}
        @JavascriptInterface public String netType(){return ChartNetwork.type(MainActivity.this); }
        @JavascriptInterface public void setDeviceName(String name){if(name==null||name.length()>60)return;syncWorker.execute(()->{sync.setDeviceName(name);relayWorker.execute(()->relay.refresh());});}
        @JavascriptInterface public void devRename(String id,String name){if(lockedOut())return;if(id.length()>60||name==null||name.length()>60)return;syncWorker.execute(()->sync.devRename(id,name));}
        @JavascriptInterface public void devicesRefresh(){syncWorker.execute(()->sync.devicesRefresh());}
        @JavascriptInterface public void devRevoke(String id){if(lockedOut())return;if(id.length()>60)return;syncWorker.execute(()->sync.devRevoke(id));}
        @JavascriptInterface public void devMain(String id){if(lockedOut())return;if(id.length()>60)return;syncWorker.execute(()->sync.devMain(id));}
        @JavascriptInterface public void pcMain(){if(lockedOut())return;syncWorker.execute(()->sync.pcMain());}
        @JavascriptInterface public void pcForget(int slot){if(lockedOut())return;if(slot<1||slot>2)return;syncWorker.execute(()->sync.pcForget(slot));}
        @JavascriptInterface public void keysList(){syncWorker.execute(()->sync.keysEvent());}
        @JavascriptInterface public void keysSave(String id,String fields){if(lockedOut())return;if(id.length()>40||fields.length()>8000)return;syncWorker.execute(()->sync.keySave(id,fields));}
        @JavascriptInterface public void keysDiscard(String id){if(lockedOut())return;if(id.length()>40)return;syncWorker.execute(()->sync.keysDiscard(id));}
        @JavascriptInterface public void keysPush(){if(lockedOut())return;syncWorker.execute(()->sync.keysPush());}
        // relay server (device registry + end-to-end encrypted alarms/changes); every call is logged in the app's transmission log
        @JavascriptInterface public void lockState(){runOnUiThread(()->{if(lock!=null)js("window.__lockState&&window.__lockState("+lock.stateJson()+")");});}
        @JavascriptInterface public void setAppLock(boolean on){runOnUiThread(()->{if(lock!=null)lock.setEnabled(on);});}
        @JavascriptInterface public void relayLinkPc(){if(lockedOut())return;relayWorker.execute(()->{try{
            JSONObject info=relay.handshakeInfo();if(info==null)return;
            org.json.JSONArray answers=sync.relayHandshake(info);
            for(int i=0;i<answers.length();i++){JSONObject a=answers.optJSONObject(i);if(a==null||a.optString("deviceId").isEmpty())continue;
                if(!a.optString("deviceId").matches("[a-f0-9]{32}"))continue;
                relay.approveTrusted(a.optString("deviceId"),a.optString("signPub"));}
            relay.emitState();}catch(Exception ignored){}});}
        @JavascriptInterface public void relayJoinViaPc(){if(lockedOut())return;relayWorker.execute(()->{try{
            JSONObject info=sync.relayInfo();if(info==null)return;
            if(relay.isRegistered()&&!relay.leaveSoloGroup())return;   // 2.8.57: only a phone that is alone in its own group moves to the PC's group
            relay.joinExpect(info.getString("groupId"),"",info.getString("mainSignPub"));}catch(Exception ignored){}});}
        @JavascriptInterface public void flowHistory(){relayWorker.execute(()->js("window.__flowHistory&&window.__flowHistory("+FlowHistory.read(MainActivity.this)+")"));}
        @JavascriptInterface public void relayInbox(){relayWorker.execute(()->js("window.__relayInbox&&window.__relayInbox("+relay.inboxDrain()+")"));}
        @JavascriptInterface public void updateState(){if(updates!=null)updates.emit();}
        @JavascriptInterface public void updateCheck(){if(updates!=null)updates.check();}
        @JavascriptInterface public void updateDownload(){if(updates!=null)updates.download();}
        @JavascriptInterface public void updateInstall(){if(lockedOut())return;if(updates!=null)updates.install();}
        @JavascriptInterface public void debugUpdateServer(String url,String key){if(BuildConfig.DEBUG&&updates!=null&&url!=null&&url.length()<200)updates.debugServer(url,key);}
        @JavascriptInterface public void relayEnsure(){relayWorker.execute(()->{if(!relay.isRegistered())relay.register(sync.deviceName());});}
        @JavascriptInterface public void relayState(){relayWorker.execute(()->relay.emitState());}
        @JavascriptInterface public void relayRegister(String name){if(lockedOut())return;if(name==null||name.length()>64)return;relayWorker.execute(()->relay.register(name));}
        @JavascriptInterface public void relayJoin(String group,String name){if(lockedOut())return;if(group==null||group.length()>64||name==null||name.length()>64)return;relayWorker.execute(()->relay.join(group,name));}
        @JavascriptInterface public void relayRefresh(){relayWorker.execute(()->relay.refresh());}
        @JavascriptInterface public void relayApprove(String id){if(lockedOut())return;if(id==null||!id.matches("[a-f0-9]{32}"))return;relayWorker.execute(()->relay.approve(id));}
        @JavascriptInterface public void relayRevoke(String id){if(lockedOut())return;if(id==null||!id.matches("[a-f0-9]{32}"))return;relayWorker.execute(()->relay.revoke(id));}
        @JavascriptInterface public void relayRename(String id,String name){if(lockedOut())return;if(id==null||!id.matches("[a-f0-9]{32}")||name==null||name.length()>64)return;relayWorker.execute(()->relay.rename(id,name));}
        @JavascriptInterface public void relayMain(String id){if(lockedOut())return;if(id==null||!id.matches("[a-f0-9]{32}"))return;relayWorker.execute(()->relay.transferMain(id));}
        @JavascriptInterface public void relayKill(String id){if(lockedOut())return;if(id==null||!id.matches("[a-f0-9]{32}"))return;relayWorker.execute(()->relay.kill(id));}
        @JavascriptInterface public void relayForget(){if(lockedOut())return;relayWorker.execute(()->relay.forget());}
        @JavascriptInterface public void relayInspect(boolean on){relayWorker.execute(()->relay.setInspect(on));}
        @JavascriptInterface public void relayPoll(){relayWorker.execute(()->relay.poll());}
        @JavascriptInterface public void relaySend(String type,String body){if(type==null||body==null||body.length()>40000)return;relayWorker.execute(()->relay.send(type,body,null));}
        @JavascriptInterface public void relayLog(){relayWorker.execute(()->js("window.__relayLog&&window.__relayLog("+relay.logList()+")"));}
        @JavascriptInterface public void relayLogClear(){relayWorker.execute(()->relay.logClear());}
        // the judgement reads earnings stored on the phone at the last sync; it never asks the PC (the phone works on its own)
        @JavascriptInterface public void secCompany(String id,String symbol){if(id.length()>100||symbol.length()>40)return;secWork.execute(()->{try{result(id,sec.company(symbol),null);}catch(Exception e){result(id,null,e.getMessage());}});}
        @JavascriptInterface public void financialLocal(String id,String symbol){if(id.length()>100||symbol.length()>40)return;network.execute(()->{try{result(id,sync.financialLocal(symbol),null);}catch(Exception e){result(id,null,e.getMessage());}});}
        @JavascriptInterface public void pcRead(String id,String method,String args){network.execute(()->{try{result(id,sync.market(method,args),null);}catch(Exception e){result(id,null,e.getMessage());}});}

        @JavascriptInterface public void request(String id,String path) {
            if (id.length()>100 || path.length()>4000) return;
            network.execute(()->{
                HttpsURLConnection c=null;
                try {
                    URL u=new URL(path);
                    boolean upbit="api.upbit.com".equals(u.getHost()) && (u.getPath().equals("/v1/market/all") || u.getPath().equals("/v1/ticker") || u.getPath().matches("/v1/candles/(days|weeks|months|minutes/(1|3|5|10|15|30|60|240))"));
                    boolean binance="data-api.binance.vision".equals(u.getHost()) && (u.getPath().equals("/api/v3/klines") || u.getPath().equals("/api/v3/ticker/24hr") || u.getPath().equals("/api/v3/exchangeInfo"));
                    boolean signals="penny-signals.dorytossy.workers.dev".equals(u.getHost()) && u.getPath().equals("/feed.json") && u.getQuery()==null; // 2.9.0 Home: read only
                    if (!"https".equals(u.getProtocol()) || u.getPort()!=-1 || u.getUserInfo()!=null || (!upbit&&!binance&&!signals)) throw new Exception("허용되지 않은 시세 주소");
                    c=(HttpsURLConnection)u.openConnection(); c.setInstanceFollowRedirects(false); c.setConnectTimeout(12000); c.setReadTimeout(15000);
                    c.setRequestProperty("Accept","application/json"); c.setRequestProperty("User-Agent","PennyChartAndroid/2.6.0");
                    int code=c.getResponseCode(); if(code!=200) throw new Exception("시세 서버 응답 "+code+(code==429?" · 잠시 후 재시도":""));
                    String body=new String(readBounded(c.getInputStream(),8*1024*1024),StandardCharsets.UTF_8);
                    Object parsed=new org.json.JSONTokener(body).nextValue();
                    if (!(parsed instanceof JSONObject) && !(parsed instanceof org.json.JSONArray)) throw new Exception("잘못된 시세 응답");
                    result(id,parsed,null);
                } catch(Exception e) { result(id,null,e.getMessage()==null?"네트워크 연결 오류":e.getMessage()); }
                finally { if(c!=null) c.disconnect(); }
            });
        }
        @JavascriptInterface public void exportFile(String filename,String text) {
            if(lockedOut())return;internalReturnAt=System.currentTimeMillis();
            if(text.length()>16*1024*1024) { js("window.__nativeMessage('백업이 너무 큽니다')"); return; }
            pendingExport=text.getBytes(StandardCharsets.UTF_8);
            runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE,safeName(filename)),EXPORT));
        }
        @JavascriptInterface public void importFile() { if(lockedOut())return;internalReturnAt=System.currentTimeMillis();runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),IMPORT)); }
        @JavascriptInterface public void shareImage(String data) {
            if(!data.startsWith("data:image/png;base64,") || data.length()>16*1024*1024) return;
            network.execute(()->{try {
                File dir=new File(getCacheDir(),"exports"); if(!dir.exists()&&!dir.mkdirs()) throw new Exception("공유 폴더 생성 실패");
                File f=new File(dir,"Penny-Chart-2.6.0.png");
                try(FileOutputStream out=new FileOutputStream(f)){out.write(Base64.decode(data.substring(22),Base64.DEFAULT));}
                Uri uri=FileProvider.getUriForFile(MainActivity.this,getPackageName()+".files",f);
                Intent share=new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(()->startActivity(Intent.createChooser(share,"차트 이미지 공유")));
            } catch(Exception e) { js("window.__nativeMessage('이미지를 공유하지 못했습니다')"); }});
        }
        @JavascriptInterface public void shareToAi(String data,String text,String pkg) {
            if(!data.startsWith("data:image/png;base64,") || data.length()>16*1024*1024 || text==null || text.length()>20000 || pkg==null || pkg.length()>80) return;
            network.execute(()->{try {
                File dir=new File(getCacheDir(),"exports"); if(!dir.exists()&&!dir.mkdirs()) throw new Exception("공유 폴더 생성 실패");
                File f=new File(dir,"Penny-Chart-AI.png");
                try(FileOutputStream out=new FileOutputStream(f)){out.write(Base64.decode(data.substring(22),Base64.DEFAULT));}
                Uri uri=FileProvider.getUriForFile(MainActivity.this,getPackageName()+".files",f);
                Intent send=new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri).putExtra(Intent.EXTRA_TEXT,text).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(()->{
                    try{((android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("Penny AI",text));}catch(Exception ignored){}
                    if(!pkg.isEmpty()){try{startActivity(new Intent(send).setPackage(pkg));return;}catch(android.content.ActivityNotFoundException ignored){js("window.__nativeMessage('선택한 AI 앱이 없어 공유창을 엽니다')");}}
                    startActivity(Intent.createChooser(send,"AI 앱 선택"));
                });
            } catch(Exception e) { js("window.__nativeMessage('AI로 보내지 못했습니다')"); }});
        }
        @JavascriptInterface public void notificationsState(){runOnUiThread(()->{boolean on=getSystemService(NotificationManager.class).areNotificationsEnabled();
            if(on&&Build.VERSION.SDK_INT>=26){android.app.NotificationChannel ch=getSystemService(NotificationManager.class).getNotificationChannel("price");if(ch!=null&&ch.getImportance()==NotificationManager.IMPORTANCE_NONE)on=false;}
            js("window.__notifState&&window.__notifState("+on+")");});}
        @JavascriptInterface public void openNotificationSettings(){runOnUiThread(()->{try{startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));}catch(Exception ignored){}});}
        @JavascriptInterface public void enableNotifications() { runOnUiThread(()->{if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY);else js("window.__nativeMessage('기기 알림이 활성화되어 있습니다')");}); }
        @JavascriptInterface public void notifyPrice(String title,String body) {
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
            Intent launch=new Intent(MainActivity.this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi=PendingIntent.getActivity(MainActivity.this,0,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            android.app.Notification n=new android.app.Notification.Builder(MainActivity.this,"price").setSmallIcon(R.drawable.ic_penny).setColor(0xFFE5383B).setContentTitle(title.substring(0,Math.min(100,title.length()))).setContentText(body.substring(0,Math.min(300,body.length()))).setContentIntent(pi).setAutoCancel(true).build();
            getSystemService(NotificationManager.class).notify((int)(System.currentTimeMillis()%100000),n);
        }
    }
    private static String safeName(String name) { return name.replaceAll("[^a-zA-Z0-9._-]","_"); }
    @Override protected void onActivityResult(int request,int code,Intent data) {
        super.onActivityResult(request,code,data);
        if(request==FILE) { if(fileCallback!=null){fileCallback.onReceiveValue(code==RESULT_OK&&data!=null?new Uri[]{data.getData()}:null);fileCallback=null;}return; }
        if(code!=RESULT_OK||data==null||data.getData()==null){pendingExport=null;return;}
        Uri uri=data.getData();
        if(request==EXPORT) { byte[] bytes=pendingExport;pendingExport=null;if(bytes==null)return;network.execute(()->{try(OutputStream out=getContentResolver().openOutputStream(uri)){if(out==null)throw new Exception();out.write(bytes);js("window.__nativeMessage('백업 파일을 저장했습니다')");}catch(Exception e){js("window.__nativeMessage('저장 실패 · 다시 시도해주세요')");}}); }
        if(request==IMPORT) network.execute(()->{try {
            String text=new String(readBounded(getContentResolver().openInputStream(uri),16*1024*1024),StandardCharsets.UTF_8);
            js("window.__nativeImport("+JSONObject.quote(text)+")");
        }catch(Exception e){js("window.__nativeMessage('파일을 읽지 못했습니다 · 16MB 이하 파일을 사용해주세요')");}});
    }
    // 2.8.45: landscape chart. configChanges keeps the activity (and the WebView with its chart state) alive on rotation;
    // here we only hide the system bars in landscape and tell the page which way it is.
    @Override public void onConfigurationChanged(android.content.res.Configuration c){super.onConfigurationChanged(c);applyOrientation(c);}
    private void applyOrientation(android.content.res.Configuration c){
        boolean land=c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE;
        if(!land&&releaseAfterPortrait){releaseAfterPortrait=false;getWindow().getDecorView().post(()->setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED));}
        androidx.core.view.WindowInsetsControllerCompat bars=androidx.core.view.WindowCompat.getInsetsController(getWindow(),getWindow().getDecorView());
        bars.setSystemBarsBehavior(androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if(land)bars.hide(androidx.core.view.WindowInsetsCompat.Type.systemBars());else bars.show(androidx.core.view.WindowInsetsCompat.Type.systemBars());
        js("window.__orientation&&window.__orientation("+land+")");
    }
    @Override public void onUserInteraction(){super.onUserInteraction();if(lock!=null)lock.onInput();}
    @Override protected void onPause(){uiActive=false;resumed=false;if(lock!=null)lock.onPause();js("window.__nativeLifecycle&&window.__nativeLifecycle(false)");super.onPause();if(web!=null&&!downloading)web.onPause();}
    @Override protected void onResume(){super.onResume();uiActive=true;boolean fromInternal=internalReturnAt>0&&System.currentTimeMillis()-internalReturnAt<10*60_000;internalReturnAt=0;if(stocks!=null&&!fromInternal)stocks.tossReclaim();ChartDownloadJob.stopForUi();resumed=true;if(lock!=null){lock.onResume();if(android.os.Build.VERSION.SDK_INT>=33)setRecentsScreenshotEnabled(!lock.enabled());}if(web!=null){web.onResume();js("window.__nativeLifecycle&&window.__nativeLifecycle(true)");}}
    /** The PC's kill switch reached this phone: API keys, synced PC data, relay identity and the page's saved state are erased. */
    private void wipeAll(){
        try{sync.wipeLocal();}catch(Exception ignored){}
        try{relay.wipeLocal();}catch(Exception ignored){}
        if(account!=null)account.wipe();
        runOnUiThread(()->{if(web!=null){web.evaluateJavascript("try{localStorage.clear();sessionStorage.clear();}catch(e){}",null);web.postDelayed(()->web.reload(),700);}});
    }

    @Override protected void onDestroy(){uiActive=false;downloadWatch.removeCallbacksAndMessages(null);if(downloadNetwork!=null)try{getSystemService(android.net.ConnectivityManager.class).unregisterNetworkCallback(downloadNetwork);}catch(RuntimeException ignored){}if(lock!=null)lock.dispose();if(ownerPair!=null)ownerPair.stop();if(isFinishing()&&lock!=null)lock.onClose();stopService(new Intent(this,ChartDownloadService.class));destroyed=true;network.shutdownNow();syncWorker.shutdownNow();relayWorker.shutdownNow();secWork.shutdownNow();logoNet.shutdownNow();accountNet.shutdown();if(web!=null){web.removeJavascriptInterface("PennyNative");web.destroy();}super.onDestroy();}
}
