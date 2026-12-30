package com.penny.chart;

import android.content.Context;
import android.net.*;
import org.json.JSONObject;
import java.net.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;

/** Untrusted LAN discovery carries no code or secret. SRP authenticates the discovered certificate before pairing. */
final class SixDigitPairing {
    interface Progress { void show(String text); }
    private static final int PORT=39230;
    private static JSONObject request(String host,String pin,String path,JSONObject body)throws Exception{
        if(!PcSync.privateHost(host))throw new Exception("같은 Wi-Fi의 PC만 연결할 수 있습니다");
        final String[] actual={null};
        TrustManager[] tm={new X509TrustManager(){public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}public void checkClientTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{throw new java.security.cert.CertificateException();}
            public void checkServerTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{try{if(c.length==0)throw new Exception();c[0].checkValidity();actual[0]=CodeSrpClient.hex(MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded()));if(pin!=null&&!MessageDigest.isEqual(CodeSrpClient.utf(pin),CodeSrpClient.utf(actual[0])))throw new Exception();}catch(Exception e){throw new java.security.cert.CertificateException("PC 인증서가 변경되었습니다");}}
        }};
        SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,tm,new SecureRandom());
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://"+host+":"+PORT+path).openConnection();
        c.setSSLSocketFactory(ssl.getSocketFactory());c.setHostnameVerifier((h,s)->h.equals(host));c.setConnectTimeout(pin==null?400:1800);c.setReadTimeout(pin==null?1200:5000);c.setInstanceFollowRedirects(false);c.setRequestProperty("Accept","application/json");
        try{if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");byte[] b=CodeSrpClient.utf(body.toString());c.setFixedLengthStreamingMode(b.length);try(java.io.OutputStream out=c.getOutputStream()){out.write(b);}}
            int status=c.getResponseCode();JSONObject r=new JSONObject(new String(MainActivity.readBounded(status==200?c.getInputStream():c.getErrorStream(),16384),java.nio.charset.StandardCharsets.UTF_8));
            if(status!=200)throw new Exception(r.optString("error","PC 연결 응답 "+status));
            if(pin==null){if(!"penny-six-v1".equals(r.optString("app"))||!Objects.equals(r.optString("fp"),actual[0])||r.optInt("port")!=PORT)throw new Exception("Penny PC가 아닙니다");r.put("host",host);}
            return r;
        }finally{c.disconnect();}
    }
    static String resolve(Context context,String digits,Progress progress)throws Exception{
        ConnectivityManager cm=context.getSystemService(ConnectivityManager.class);Network net=cm.getActiveNetwork();NetworkCapabilities caps=net==null?null:cm.getNetworkCapabilities(net);LinkProperties links=net==null?null:cm.getLinkProperties(net);
        if(caps==null||links==null||!(caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)))throw new Exception("PC와 같은 Wi-Fi에 연결해주세요");
        String own=null;int prefixLength=24;for(LinkAddress link:links.getLinkAddresses())if(link.getAddress() instanceof Inet4Address&&PcSync.privateHost(link.getAddress().getHostAddress())){own=link.getAddress().getHostAddress();prefixLength=Math.max(22,link.getPrefixLength());break;}
        if(own==null)throw new Exception("Wi-Fi 주소를 확인할 수 없습니다");
        progress.show("같은 Wi-Fi에서 PC를 찾는 중…");byte[] address=InetAddress.getByName(own).getAddress();long ip=0;for(byte b:address)ip=(ip<<8)|(b&255);long mask=0xffffffffL<<(32-prefixLength)&0xffffffffL,start=ip&mask,end=start+(1L<<(32-prefixLength))-1;
        ExecutorService pool=Executors.newFixedThreadPool(32);CompletionService<JSONObject> done=new ExecutorCompletionService<>(pool);List<Future<JSONObject>> jobs=new ArrayList<>();List<JSONObject> found=new ArrayList<>();
        try{for(long v=start+1;v<end;v++){if(v==ip)continue;final String host=((v>>24)&255)+"."+((v>>16)&255)+"."+((v>>8)&255)+"."+(v&255);jobs.add(done.submit(()->{try{return request(host,null,"/pair-code/discover",null);}catch(Exception e){return null;}}));}
            long until=System.nanoTime()+TimeUnit.SECONDS.toNanos(16);for(int i=0;i<jobs.size();i++){Future<JSONObject> f=done.poll(Math.max(1,until-System.nanoTime()),TimeUnit.NANOSECONDS);if(f==null)break;JSONObject p=f.get();if(p!=null&&found.size()<8)found.add(p);}
        }finally{for(Future<?> f:jobs)f.cancel(true);pool.shutdownNow();}
        if(found.isEmpty())throw new Exception("연결 코드를 표시한 PC를 찾지 못했습니다 · PC에서 새 코드를 만들고 같은 Wi-Fi인지 확인해주세요");
        String matched=null;String last="6자리 코드가 일치하지 않거나 만료되었습니다 · PC에 표시된 코드를 확인해주세요";
        for(JSONObject p:found){try{
            progress.show(p.optString("name","PC")+" · 6자리 코드 확인 중…");CodeSrpClient srp=new CodeSrpClient();String identity="penny-six-v1:"+p.getString("fp");JSONObject begin=request(p.getString("host"),p.getString("fp"),"/pair-code/start",new JSONObject().put("A",srp.publicHex()));
            String proof=srp.prove(begin.getString("salt"),begin.getString("B"),identity,digits);JSONObject reply=request(p.getString("host"),p.getString("fp"),"/pair-code/finish",new JSONObject().put("session",begin.getString("session")).put("proof",proof));
            String code=srp.open(reply,identity,begin.getString("session"));JSONObject qr=new JSONObject(code);if(!p.getString("fp").equals(qr.optString("fp")))throw new Exception("PC 인증서가 일치하지 않습니다");qr.put("host",p.getString("host"));if(matched!=null)throw new IllegalStateException("같은 코드를 쓰는 PC가 둘 이상입니다 · 새 코드를 만들어주세요");matched=qr.toString();
        }catch(IllegalStateException e){throw e;}catch(Exception e){if(e.getMessage()!=null&&e.getMessage().contains("5회"))last=e.getMessage();}}
        if(matched==null)throw new Exception(last);return matched;
    }
}
