package com.penny.chart;

import android.content.Context;
import android.net.*;
import org.json.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** Public crypto endpoints shared by the activity and scheduled downloader. */
final class ChartNetwork {
    static String type(Context context) {
        try {
            ConnectivityManager cm=context.getSystemService(ConnectivityManager.class);
            NetworkCapabilities c=cm.getNetworkCapabilities(cm.getActiveNetwork());
            if(c==null||!c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))return "none";
            if(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))return "wifi";
            return c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)?"cellular":"other";
        }catch(RuntimeException e){return "unknown";}
    }
    static Object request(String path)throws Exception {
        if(path.length()>4000)throw new Exception("시세 주소가 너무 깁니다");
        URL u=new URL(path);
        boolean up="api.upbit.com".equals(u.getHost())&&(u.getPath().equals("/v1/market/all")||u.getPath().equals("/v1/ticker")||u.getPath().matches("/v1/candles/(days|weeks|months|minutes/(1|3|5|10|15|30|60|240))"));
        boolean bin="data-api.binance.vision".equals(u.getHost())&&(u.getPath().equals("/api/v3/klines")||u.getPath().equals("/api/v3/ticker/24hr")||u.getPath().equals("/api/v3/exchangeInfo"));
        if(!"https".equals(u.getProtocol())||u.getPort()!=-1||u.getUserInfo()!=null||(!up&&!bin))throw new Exception("허용되지 않은 시세 주소");
        HttpsURLConnection c=(HttpsURLConnection)u.openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(15000);
        c.setRequestProperty("Accept","application/json");c.setRequestProperty("User-Agent","PennyChartAndroid/2.8.16");
        try {
            int code=c.getResponseCode();if(code!=200)throw new Exception("시세 서버 응답 "+code);
            Object value=new JSONTokener(new String(MainActivity.readBounded(c.getInputStream(),8*1024*1024),StandardCharsets.UTF_8)).nextValue();
            if(!(value instanceof JSONObject)&&!(value instanceof JSONArray))throw new Exception("잘못된 시세 응답");return value;
        }finally{c.disconnect();}
    }
}
