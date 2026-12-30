package com.penny.chart;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import android.util.JsonReader;
import android.util.JsonToken;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.*;

/** QR pins a single LAN peer. Secrets never enter the WebView or shared storage. */
final class PcSync {
    interface Listener { void event(String function, JSONObject value); }
    private final Context context;
    private final File root;
    private final Listener listener;
    private final AtomicBoolean busy = new AtomicBoolean();
    private JSONObject peer, peer2; // main PC and (optional) second PC: two at most
    private final List<JSONObject> localHistory=new ArrayList<>();
    static final long EXPIRE_MS=14L*86400000L;
    private String installId="",deviceName="";
    private long lastSync;
    private volatile boolean down;
    private int authFails;
    private int fileCount;
    PcSync(Context context, Listener listener) {
        this.context=context.getApplicationContext();
        root=new File(context.getNoBackupFilesDir(),"pc-sync"); root.mkdirs(); this.listener=listener;
        try { peer=readJson("peer"); } catch(Exception ignored) {}
        try { peer2=readJson("peer2"); } catch(Exception ignored) {}
        try { JSONArray h=readJson("history").optJSONArray("items"); if(h!=null)for(int i=0;i<h.length();i++)localHistory.add(h.getJSONObject(i)); } catch(Exception ignored) {}
        try{File f=new File(root,"install-id");if(f.isFile()){try(BufferedReader r=new BufferedReader(new FileReader(f))){installId=r.readLine();}}if(installId==null||installId.length()<8){installId=UUID.randomUUID().toString();try(FileWriter w=new FileWriter(f)){w.write(installId);}}}catch(Exception ignored){installId=UUID.randomUUID().toString();}
        try{File f=new File(root,"device-name");if(f.isFile()){try(BufferedReader r=new BufferedReader(new FileReader(f))){deviceName=r.readLine();}}}catch(Exception ignored){}
        if(deviceName==null)deviceName="";
        long now0=System.currentTimeMillis();
        try { if(peer!=null&&!peer.has("lastOk")){peer.put("lastOk",now0);save("peer",peer);} if(peer2!=null&&!peer2.has("lastOk")){peer2.put("lastOk",now0);save("peer2",peer2);} } catch(Exception ignored) {}
        try { JSONObject s=snapshotLite(); lastSync=s.optLong("syncedAt"); JSONArray fl=s.optJSONArray("files"); fileCount=fl==null?0:fl.length(); } catch(Throwable ignored) {}
        checkExpiry();
    }
    private static JSONObject object(Object... pairs) { JSONObject v=new JSONObject();try { for(int i=0;i<pairs.length;i+=2)v.put((String)pairs[i],pairs[i+1]); }catch(Exception ignored){}return v; }
    private static byte[] bytes(String s){return s.getBytes(StandardCharsets.UTF_8);}
    private static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte v:b)s.append(String.format(Locale.ROOT,"%02x",v&255));return s.toString();}
    private static String hash(byte[] b)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(b));}
    static boolean privateHost(String host) {
        if(host==null||!host.matches("\\d{1,3}(\\.\\d{1,3}){3}"))return false;
        String[] p=host.split("\\."); int[] n=new int[4];for(int i=0;i<4;i++){n[i]=Integer.parseInt(p[i]);if(n[i]>255||p[i].length()>1&&p[i].startsWith("0"))return false;}
        return n[0]==10||n[0]==192&&n[1]==168||n[0]==172&&n[1]>=16&&n[1]<=31||BuildConfig.DEBUG&&n[0]==127;
    }
    private SecretKey key()throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias("penny.pc.sync.v1"))return (SecretKey)ks.getKey("penny.pc.sync.v1",null);
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");gen.init(new KeyGenParameterSpec.Builder("penny.pc.sync.v1",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());return gen.generateKey();
    }
    private Cipher encrypt(String name,OutputStream out)throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());c.updateAAD(bytes(name));out.write(new byte[]{'P','N','Y',1});out.write(c.getIV());return c;
    }
    private byte[] read(String name,int limit)throws Exception{
        try(InputStream in=new AtomicFile(new File(root,name)).openRead()){
            byte[] header=new byte[16];int got=0;while(got<16){int n=in.read(header,got,16-got);if(n<0)break;got+=n;}if(got!=16||header[0]!='P'||header[1]!='N'||header[2]!='Y'||header[3]!=1)throw new IOException("암호화 자료 형식 오류");
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Arrays.copyOfRange(header,4,16)));c.updateAAD(bytes(name));
            return c.doFinal(MainActivity.readBounded(in,limit+32));
        }
    }
    private JSONObject readJson(String name)throws Exception{return new JSONObject(new String(read(name,32*1024*1024),StandardCharsets.UTF_8));}
    private final Map<String,String> keyCache=new HashMap<>();
    private void save(String name,JSONObject value)throws Exception{
        if(name.equals("snapshot")||name.equals("pending-keys")||name.equals("qr-keys"))synchronized(keyCache){keyCache.clear();}
        AtomicFile file=new AtomicFile(new File(root,name));FileOutputStream out=null;
        try{out=file.startWrite();Cipher c=encrypt(name,out);out.write(c.doFinal(bytes(value.toString())));file.finishWrite(out);}catch(Exception e){if(out!=null)file.failWrite(out);throw e;}
    }
    synchronized JSONObject status(){JSONArray pcs=new JSONArray();for(JSONObject q:new JSONObject[]{peer,peer2})if(q!=null)pcs.put(object("name",q.optString("name"),"main",q==peer,"lastOk",q.optLong("lastOk"),"role",q.optString("role","")));return object("paired",peer!=null,"down",down,"name",peer==null?"":peer.optString("name"),"lastSync",lastSync,"files",fileCount,"busy",busy.get(),"pcs",pcs,"role",peer==null?"":peer.optString("role",""));}
    void statusEvent(){listener.event("__syncStatus",status());}
    private void progress(String message,boolean active){listener.event("__syncProgress",object("message",message,"busy",active));}
    void pair(String code){
        if(!busy.compareAndSet(false,true))return;
        try {
            if(code.length()>4096)throw new Exception("QR 코드가 너무 큽니다");
            if(code.matches("[0-9]{6}"))code=SixDigitPairing.resolve(context,code,message->progress(message,true));
            JSONObject p=new JSONObject(code);
            if(p.optInt("v")!=1||!privateHost(p.optString("host"))||p.optInt("port")<1024||p.optInt("port")>65535||!p.optString("fp").matches("[a-f0-9]{64}")||!p.optString("token").matches("[A-Za-z0-9_-]{43}")||p.optString("name").length()>80)throw new Exception("Penny PC 연결 QR가 아닙니다");
            if(p.optLong("expires")<System.currentTimeMillis()-60000||p.optLong("expires")>System.currentTimeMillis()+300000)throw new Exception("QR 코드가 만료되었습니다. PC에서 새로 생성해주세요");
            int slot; // 2.8.57: two PCs (RelayLink.MAX_PCS). The first is the main PC (keys and data come from it); a PC that pairs again keeps its slot.
            synchronized(this){String fp=p.optString("fp");
                if(peer==null||fp.equals(peer.optString("fp")))slot=1;
                else if(peer2==null||fp.equals(peer2.optString("fp")))slot=2;
                else throw new Exception("PC는 "+RelayLink.MAX_PCS+"대까지 연결할 수 있습니다 · 기기 목록에서 먼저 한 대를 해제하세요");}
            progress("PC 인증서를 확인하고 연결 중…",true);
            JSONObject answer=call(p,"POST","/pair",object("token",p.getString("token"),"name",deviceName.isEmpty()?android.os.Build.MODEL:deviceName,"installId",installId).toString(),false);
            if(!answer.getString("id").matches("[a-f0-9-]{36}")||Base64.decode(answer.getString("secret"),Base64.DEFAULT).length!=32)throw new Exception("잘못된 연결 응답");
            p.remove("token");p.remove("expires");p.put("id",answer.getString("id"));p.put("secret",answer.getString("secret"));p.put("name",answer.optString("name","PC"));p.put("clockOffset",answer.getLong("serverTime")-System.currentTimeMillis());
            JSONObject previous;synchronized(this){previous=slot==1?peer:peer2;}
            p.put("lastOk",System.currentTimeMillis());
            save(slot==1?"peer":"peer2",p);synchronized(this){if(slot==1){peer=p;lastSync=0;fileCount=0;}else peer2=p;}
            if(previous!=null&&!previous.optString("id").equals(p.optString("id"))){try{call(previous,"POST","/revoke-self","{}",true);}catch(Exception ignored){}}
            note("pc-pair",(slot==1?"PC1(메인) ":"PC2 ")+p.optString("name")+" 연결");
            try{updateRole(p);}catch(Exception ignored){}
            statusEvent();
            if("member".equals(p.optString("role")))listener.event("__memberPaired",object("pc",p.optString("name")));   // this PC already has a main phone: ask to join its group
            if(slot==1){progress("암호화 연결 완료 · 자료를 동기화합니다",false);listener.event("__paired",object("ok",true));}
            else progress("두 번째 PC 연결 완료 · 메인 PC는 그대로입니다 (메인 변경은 기기 화면에서)",false);
        }catch(Exception e){progress(error(e),false);}finally{busy.set(false);statusEvent();}
    }
    private String error(Exception e){if(e instanceof SSLException||e instanceof java.security.cert.CertificateException)return "PC 인증서 확인 실패 · QR를 다시 확인해주세요 ("+e.getClass().getSimpleName()+": "+String.valueOf(e.getMessage()).replaceAll("[\r\n]+"," ")+")";if(e instanceof java.net.ConnectException||e instanceof java.net.SocketTimeoutException)return "PC에 연결할 수 없습니다 · 같은 Wi-Fi, PC 실행 상태와 방화벽을 확인해주세요";return e.getMessage()==null?"동기화 실패":e.getMessage();}
    private static String dbg(X509Certificate c){try{return hash(c.getEncoded()).substring(0,8);}catch(Exception x){return "?";}}
    private void probe(JSONObject p)throws Exception{
        String host=p.getString("host");int port=p.getInt("port");SSLContext ssl=pinned(p.getString("fp"));
        try(Socket raw=new Socket()){raw.connect(new InetSocketAddress(host,port),3000);
            try(SSLSocket s=(SSLSocket)ssl.getSocketFactory().createSocket(raw,host,port,true)){s.setSoTimeout(3000);s.startHandshake();}}
    }
    private static SSLContext pinned(final String pin)throws Exception {
        TrustManager[] trust={new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] c,String auth)throws java.security.cert.CertificateException{throw new java.security.cert.CertificateException();}
            public void checkServerTrusted(X509Certificate[] certs,String auth)throws java.security.cert.CertificateException{
                try{if(certs.length<1||!MessageDigest.isEqual(bytes(pin),bytes(hash(certs[0].getEncoded()))))throw new Exception();certs[0].checkValidity();}catch(Exception e){throw new java.security.cert.CertificateException("QR 인증서 불일치"+(e.getMessage()==null?" 지문 "+pin.substring(0,8)+"/"+(certs.length<1?"none":dbg(certs[0])):" "+e.getClass().getSimpleName()+" "+e.getMessage()));}
            }}};
        SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,trust,new SecureRandom());return ssl;
    }
    /** Same Wi-Fi, new IP (router lease changed): look for the one host on our /24 that presents the QR-pinned certificate. */
    private String findPc(JSONObject p) {
        try {
            String self=null;
            for(NetworkInterface ni:Collections.list(NetworkInterface.getNetworkInterfaces())){
                if(!ni.isUp()||ni.isLoopback())continue;
                for(InterfaceAddress ia:ni.getInterfaceAddresses()){InetAddress a=ia.getAddress();if(a instanceof Inet4Address&&a.isSiteLocalAddress()&&self==null)self=a.getHostAddress();}
            }
            if(self==null)return null;
            progress("같은 Wi-Fi에서 PC를 다시 찾는 중…",true);
            final String prefix=self.substring(0,self.lastIndexOf('.')+1),own=self,pin=p.getString("fp");final int port=p.getInt("port");
            final SSLContext ssl=pinned(pin);
            java.util.concurrent.ExecutorService pool=java.util.concurrent.Executors.newFixedThreadPool(48);
            java.util.concurrent.CompletionService<String> done=new java.util.concurrent.ExecutorCompletionService<>(pool);
            int count=0;
            for(int i=1;i<=254;i++){
                final String host=prefix+i;if(host.equals(own))continue;count++;
                done.submit(()->{
                    try(Socket raw=new Socket()){
                        raw.connect(new InetSocketAddress(host,port),600);
                        try(SSLSocket s=(SSLSocket)ssl.getSocketFactory().createSocket(raw,host,port,true)){s.setSoTimeout(2000);s.startHandshake();return host;}
                    }catch(Exception e){return null;}
                });
            }
            String found=null;long end=System.currentTimeMillis()+6000;
            for(int i=0;i<count&&found==null;i++){
                java.util.concurrent.Future<String> f=done.poll(Math.max(1,end-System.currentTimeMillis()),java.util.concurrent.TimeUnit.MILLISECONDS);
                if(f==null)break;String host=f.get();if(host!=null)found=host;
            }
            pool.shutdownNow();return found;
        }catch(Exception e){return null;}
    }
    /** A phone that is not on the relay yet asks its LAN-paired PC which relay group it is in (null if no PC is on the relay). */
    JSONObject relayInfo() {
        JSONObject[] peers;synchronized(this){peers=new JSONObject[]{peer,peer2};}
        for(JSONObject p:peers){
            if(p==null)continue;
            try{JSONObject a=call(p,"POST","/relay-info","{}",true);if(a.optString("groupId").matches("[A-Za-z0-9_-]{8,64}")&&!a.optString("mainSignPub").isEmpty())return a;}catch(Exception ignored){}
        }
        return null;
    }
    /** Tells each LAN-paired PC the relay group of this phone; returns what each PC answered (its relay device id and signing key). */
    JSONArray relayHandshake(JSONObject info) {
        JSONArray out=new JSONArray();
        JSONObject[] peers;synchronized(this){peers=new JSONObject[]{peer,peer2};}
        for(JSONObject p:peers){
            if(p==null)continue;
            try{JSONObject answer=call(p,"POST","/relay",info.toString(),true);answer.put("pc",p.optString("name"));out.put(answer);}
            catch(Exception e){out.put(object("pc",p.optString("name"),"error",String.valueOf(e.getMessage())));}
        }
        return out;
    }
    private JSONObject call(JSONObject p,String method,String path,String body,boolean signed)throws Exception {
        try{JSONObject r=callOnce(p,method,path,body,signed);if(signed)touch(p);return r;}
        catch(java.net.ConnectException|java.net.NoRouteToHostException|java.net.SocketTimeoutException e){
            // Never replay money-moving or key-changing requests; everything else may follow the PC to its new address.
            if(!signed||path.startsWith("/order/")||path.equals("/secrets")||path.equals("/revoke-self"))throw e;
            String found=findPc(p);
            if(found==null||found.equals(p.getString("host"))){
                // Same address still answers badly (PC busy or Wi-Fi hiccup): reads are safe to repeat, so retry them a few times.
                if(!method.equals("GET"))throw e;
                Exception last=e;for(int i=0;i<2;i++){try{Thread.sleep(1500L*(i+1));JSONObject r=callOnce(p,method,path,body,signed);touch(p);return r;}catch(java.net.ConnectException|java.net.NoRouteToHostException|java.net.SocketTimeoutException x){last=x;}}
                throw last;
            }
            p.put("host",found);try{if(peer!=null&&peer.optString("id").equals(p.optString("id")))save("peer",p);}catch(Exception ignored){}
            JSONObject r=callOnce(p,method,path,body,signed);touch(p);return r;
        }
    }
    private JSONObject callOnce(JSONObject p,String method,String path,String body,boolean signed)throws Exception {return callOnce(p,method,path,body,signed,5000);}
    private JSONObject callOnce(JSONObject p,String method,String path,String body,boolean signed,int connectMs)throws Exception {
        if(!privateHost(p.getString("host")))throw new Exception("LAN 주소만 연결할 수 있습니다");
        final String pin=p.getString("fp");
        SSLContext ssl=pinned(pin);
        URL url=new URL("https://"+p.getString("host")+":"+p.getInt("port")+path);HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
        c.setSSLSocketFactory(ssl.getSocketFactory());c.setHostnameVerifier((host,session)->host.equals(p.optString("host"))); // Exact QR host + cryptographic certificate pin; no system-wide override.
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(connectMs);c.setReadTimeout(path.equals("/order/commit")||path.equals("/secrets")?180000:60000);c.setRequestMethod(method);c.setRequestProperty("Accept","application/json");
        if(signed){String time=Long.toString(System.currentTimeMillis()+p.optLong("clockOffset")),nonce=UUID.randomUUID().toString().replace("-","");Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(Base64.decode(p.getString("secret"),Base64.DEFAULT),"HmacSHA256"));String sign=hex(mac.doFinal(bytes(String.join("\n",method,path,time,nonce,hash(bytes(body))))));c.setRequestProperty("X-Penny-Device",p.getString("id"));c.setRequestProperty("X-Penny-Time",time);c.setRequestProperty("X-Penny-Nonce",nonce);c.setRequestProperty("X-Penny-Sign",sign);}
        try{if(!method.equals("GET")){c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");byte[] data=bytes(body);c.setFixedLengthStreamingMode(data.length);try(OutputStream out=c.getOutputStream()){out.write(data);}}
            int code=c.getResponseCode();if(code!=200){if(code==401)throw new Exception("PC 연결 인증이 만료되거나 해제되었습니다 · QR로 다시 연결해주세요");if(code==404&&path.equals("/secrets"))throw new Exception("이 PC의 Penny는 API 키 받기를 지원하지 않습니다 · PC Penny를 최신 버전으로 업데이트해주세요");String detail="";try{detail=new JSONObject(new String(MainActivity.readBounded(c.getErrorStream(),65536),StandardCharsets.UTF_8)).optString("error");}catch(Exception ignored){}throw new Exception(detail.isEmpty()?"PC 동기화 응답 "+code:detail);}
            return new JSONObject(new String(MainActivity.readBounded(c.getInputStream(),32*1024*1024),StandardCharsets.UTF_8));
        }finally{c.disconnect();}
    }
    void sync(String mobile,boolean initial){
        if(!busy.compareAndSet(false,true))return;
        JSONObject p; synchronized(this){p=peer;}
        try{
            if(p==null)throw new Exception("먼저 PC QR로 연결해주세요");if(mobile.length()>16*1024*1024)throw new Exception("모바일 자료가 너무 큽니다");
            // A PC that is off must show up in seconds, not after the long snapshot timeouts: one short TLS probe first (it also follows the PC to a new address).
            try{probe(p);}catch(java.net.ConnectException|java.net.NoRouteToHostException|java.net.SocketTimeoutException e){
                String found=findPc(p);if(found==null||found.equals(p.getString("host")))throw e;
                p.put("host",found);synchronized(this){if(peer!=null&&peer.optString("id").equals(p.optString("id")))save("peer",p);}
            }
            progress("PC 설정과 자료 목록 확인 중…",true);
            JSONObject s=call(p,"GET","/snapshot","",true);if(s.optInt("protocol")!=1)throw new Exception("동기화 프로토콜 오류");
            // Newest change wins: compare when each side last changed the shared settings (both on the PC clock).
            long skew=p.optLong("clockOffset"),phoneAt=0;try{phoneAt=new JSONObject(mobile).optLong("modifiedAt",0);}catch(Exception ignored){}if(phoneAt>0)phoneAt+=skew;
            long pcAt=s.optLong("mobileAt",0);boolean pcNewer=!s.isNull("mobile")&&pcAt>phoneAt;
            if(!pcNewer&&!initial&&phoneAt>pcAt){JSONObject doc=new JSONObject(mobile);doc.put("modifiedAt",phoneAt);call(p,"POST","/mobile",doc.toString(),true);}
            JSONArray files=s.getJSONArray("files");if(files.length()>20000)throw new Exception("PC 파일 개수 제한 초과");long total=0;int copied=0;Set<String> current=new HashSet<>();int problems=0;String lastProblem="";
            for(int i=0;i<files.length();i++){
                JSONObject f=files.getJSONObject(i);String path=f.getString("path"),digest=f.getString("sha256");long size=f.getLong("size");total+=size;
                if(path.length()>240||!digest.matches("[a-f0-9]{64}")||size<0||size>512L*1024*1024||total>2L*1024*1024*1024)throw new Exception("PC 파일 목록 형식 오류");
                String name="blob-"+hash(bytes(p.getString("id")+"\n"+path+"\n"+digest));current.add(name);f.put("local",name);
                if(new File(root,name).isFile()||problems>=3)continue;
                if(size+64>root.getUsableSpace())throw new Exception("기기 저장 공간이 부족합니다");
                progress("자료 암호화 저장 · "+(i+1)+" / "+files.length(),true);
                AtomicFile file=new AtomicFile(new File(root,name));FileOutputStream out=null;
                try {out=file.startWrite();Cipher cipher=encrypt(name,out);MessageDigest check=MessageDigest.getInstance("SHA-256");long offset=0;
                    while(offset<size){String query="/file?snapshot="+URLEncoder.encode(s.getString("snapshotId"),"UTF-8")+"&path="+URLEncoder.encode(path,"UTF-8")+"&offset="+offset;JSONObject chunk=call(p,"GET",query,"",true);byte[] data=Base64.decode(chunk.getString("data"),Base64.DEFAULT);if(chunk.getLong("offset")!=offset||data.length==0||offset+data.length>size)throw new Exception("PC 파일이 변경되었습니다 · 다시 동기화해주세요");check.update(data);byte[] encrypted=cipher.update(data);if(encrypted!=null)out.write(encrypted);offset+=data.length;}
                    if(!MessageDigest.isEqual(bytes(digest),bytes(hex(check.digest()))))throw new Exception("자료 무결성 확인 실패 · 다시 동기화해주세요");out.write(cipher.doFinal());file.finishWrite(out);copied++;
                }catch(Exception e){if(out!=null)file.failWrite(out);if(e instanceof SSLException||e instanceof java.security.cert.CertificateException)throw e;problems++;lastProblem=e.getMessage()==null?"파일 수신 실패":e.getMessage();}
            }
            if(problems>0)progress("일부 저장 자료를 받지 못했습니다("+lastProblem+") · 설정과 북마크는 정상 반영합니다",true);
            s.put("syncedAt",System.currentTimeMillis());s.remove("snapshotId");
            {JSONObject slim=new JSONObject(),keep=new JSONObject(),all=s.optJSONObject("configs");
                if(all!=null){Iterator<String> names=all.keys();while(names.hasNext()){String n=names.next();if(NEEDED_CONFIGS.contains(n))keep.put(n,all.get(n));}}
                slim.put("syncedAt",s.getLong("syncedAt"));slim.put("files",s.getJSONArray("files"));slim.put("configs",keep);save("snapshot",slim);}
            for(File file:Objects.requireNonNull(root.listFiles()))if(file.getName().startsWith("blob-")&&!current.contains(file.getName())&&!file.getName().endsWith(".bak"))file.delete();
            synchronized(this){lastSync=s.getLong("syncedAt");fileCount=files.length();}call(p,"POST","/complete","{}",true);
            JSONObject config=s.getJSONObject("configs"),result=object("files",fileCount,"copied",copied,"name",s.optString("pcName"),"syncSource",p.optString("id"),"requestedMobileAt",phoneAt>0?phoneAt-skew:0);
            JSONObject watch=config.optJSONObject("watchlist.json");if(watch==null)watch=config.optJSONObject("watch.json");
            if(watch!=null&&watch.optJSONArray("items")==null)throw new Exception("PC 관심목록 형식을 확인해주세요");
            if(watch==null){boolean listed=false;for(int i=0;i<files.length();i++){String name=files.getJSONObject(i).optString("path");if(name.equals("watchlist.json")||name.equals("watch.json"))listed=true;}if(listed)throw new Exception("PC 관심목록을 읽지 못해 기존 목록을 보존했습니다");watch=object("items",new JSONArray());}
            result.put("watchAt",Math.max(watch.optLong("modifiedAt",0),watch.optLong("updatedAt",0))>0?Math.max(watch.optLong("modifiedAt",0),watch.optLong("updatedAt",0))-skew:0);
            if(watch!=null){JSONObject tags;try{tags=new JSONObject(s.getJSONObject("browser").optString("desktop.symbolTags.v1","{}"));}catch(Exception ignored){tags=new JSONObject();}JSONArray items=watch.optJSONArray("items");if(items!=null)for(int i=0;i<items.length();i++){JSONObject item=items.getJSONObject(i);JSONArray typed=tags.optJSONArray(item.optString("symbol")),all=new JSONArray();if(typed!=null)for(int k=0;k<typed.length();k++)all.put(typed.optString(k));JSONObject names=watch.optJSONObject("names");String color=item.optString("color",""),group=names==null?"":names.optString(color,"");if(group.isEmpty()&&color.equals("none"))group="미분류";if(!group.isEmpty()){boolean has=false;for(int k=0;k<all.length();k++)if(group.equals(all.optString(k)))has=true;if(!has)all.put(group);}item.put("tags",all);}result.put("watch",watch);if(s.optJSONObject("watchSync")!=null)result.put("watchSync",s.getJSONObject("watchSync"));}
            result.put("pcFiles",fileCount);
            try{ // the PC's chart panes (symbol -> indicators) and the script indicators they use; script code stays on the phone and only runs in the sandboxed runner
                JSONObject br=s.optJSONObject("browser");if(br!=null){
                    result.put("pcIndOrg","").put("pcSetup","").put("pcScreener",object("saved","","prefs","")).put("pcCharts",new JSONObject()).put("pcScripts",new JSONArray()).put("drawings",new JSONObject());
                    final String orgText=br.optString("penny.indicators.org.v1","");
                    if(!orgText.isEmpty()&&orgText.length()<400000)result.put("pcIndOrg",orgText);
                    {String setup=br.optString("desk.setupConfig.v1","");if(setup.length()<100000&&!setup.isEmpty())result.put("pcSetup",setup);}
                    {String saved=br.optString("desktop.screener.saved.v1",""),prefs=br.optString("desktop.screener.v1","");if(saved.length()<400000&&prefs.length()<400000&&(!saved.isEmpty()||!prefs.isEmpty()))result.put("pcScreener",object("saved",saved,"prefs",prefs));}
                    JSONObject charts=new JSONObject();StringBuilder text=new StringBuilder();Iterator<String> names=br.keys();
                    while(names.hasNext()){String k=names.next();if(!k.startsWith("oac-widget:")||!k.endsWith(":grid")||k.contains("-sample"))continue;String v=br.optString(k);if(v.length()>400000||text.length()+v.length()>1500000)continue;charts.put(k,v);text.append(v);}
                    String ws=br.optString("desktop.workspaces.v1","");if(ws.length()<400000&&charts.length()>0){charts.put("desktop.workspaces.v1",ws);}
                    if(charts.length()>0)result.put("pcCharts",charts);
                    { // 2.8.45: every script indicator saved on the PC comes over (listed under PC 스크립트), not only the ones on a chart or bookmarked; the ones in use go first so the limits never drop them
                     String all=text.toString();JSONArray scripts=new JSONArray(br.optString("desktop.scripts.v1","[]")),keep=new JSONArray();int bytes=0;
                     for(int pass=0;pass<2;pass++)for(int i=0;i<scripts.length()&&keep.length()<60;i++){JSONObject sc=scripts.optJSONObject(i);if(sc==null)continue;String code=sc.optString("code","");String sid=sc.optString("id"),lib=sc.optString("lib");boolean wanted=all.contains("\"script-"+sid+"\"")||orgText.contains("script-"+sid)||(!lib.isEmpty()&&orgText.contains("\"l:"+lib+"\""));if(wanted!=(pass==0)||code.length()>600000||bytes+code.length()>3000000)continue;bytes+=code.length();keep.put(sc);}
                     result.put("pcScripts",keep);}
                }
            }catch(Exception ignored){}
            {JSONObject browser=s.optJSONObject("browser");if(browser!=null){JSONObject merged=new JSONObject();Set<String> seen=new HashSet<>();Iterator<String> keys=browser.keys();
                while(keys.hasNext()){String k=keys.next();if(!k.startsWith("oac-widget:")||!k.endsWith(":grid-drawings"))continue;
                    try{JSONObject charts=new JSONObject(browser.getString(k)).optJSONObject("charts");if(charts==null)continue;Iterator<String> panes=charts.keys();
                        while(panes.hasNext()){JSONObject byInstrument=charts.optJSONObject(panes.next());if(byInstrument==null)continue;Iterator<String> instruments=byInstrument.keys();
                            while(instruments.hasNext()){String inst=instruments.next();JSONObject st=byInstrument.optJSONObject(inst);JSONArray list=st==null?null:st.optJSONArray("drawings");if(list==null)continue;JSONArray into=merged.optJSONArray(inst);if(into==null){into=new JSONArray();merged.put(inst,into);}
                                for(int i=0;i<list.length()&&into.length()<300;i++){JSONObject d=list.optJSONObject(i);if(d==null)continue;String sig=inst+"|"+d.optString("tool")+"|"+d.optJSONArray("points");if(seen.add(sig))into.put(d);}}}
                    }catch(Exception ignored){}
                }
                if(merged.length()>0&&merged.toString().length()<1500000)result.put("drawings",merged);}}
            if(pcNewer){result.put("mobile",s.getJSONObject("mobile"));result.put("mobileAt",pcAt-skew);}
            down=false;authFails=0;listener.event("__syncComplete",result);progress("암호화 동기화 완료 · "+fileCount+"개 파일 (새 자료 "+copied+"개)",false);
        }catch(Exception e){down=true;noteRejected(e);progress(error(e),false);}finally{busy.set(false);statusEvent();}
    }
    /** The PC answers but no longer knows this phone, or presents another certificate (re-installed): after three refusals in a row the link is dropped so the person can connect again. */
    private void noteRejected(Exception e){
        String m=String.valueOf(e.getMessage());
        if(!m.contains("인증이 만료되거나 해제")&&!m.contains("QR 인증서 불일치")){authFails=0;return;}   // the PC forgot this phone, or the PC's identity changed (re-installed)
        if(++authFails<3)return;
        authFails=0;
        synchronized(this){wipeKeys();peer=null;peer2=null;lastSync=0;fileCount=0;down=false;new File(root,"peer").delete();new File(root,"peer2").delete();new File(root,"snapshot").delete();}
        note("pc-unlinked","PC가 이 기기를 해제해 연결을 끊고 받아 둔 API 키와 자료를 지웠습니다");
        new android.os.Handler(android.os.Looper.getMainLooper()).post(()->{statusEvent();keysEvent();});
    }
    /** Remote erase (the PC's kill switch): every stored PC secret, API key and synced file of this phone goes away. No network use. */
    void wipeLocal(){
        synchronized(this){peer=null;peer2=null;lastSync=0;fileCount=0;down=false;authFails=0;
            File[] all=root.listFiles();if(all!=null)for(File f:all)if(!f.getName().equals("install-id"))f.delete();
            localHistory.clear();synchronized(keyCache){keyCache.clear();}}
        statusEvent();keysEvent();
    }
    /** Toss market read through the paired PC; null when no PC is paired (the caller goes direct). */
    JSONObject tossViaPc(String path)throws Exception{
        JSONObject p; synchronized(this){p=peer;}if(p==null)return null;
        // 2.8.47: a PC that does not answer must not hold the quotes back (it took 5 s to connect and another ~3.6 s searching the LAN for the PC's new
        // address: 8.6 s before the direct read started, on every app start with the PC off). The PC is on the same LAN, so a connection that is not
        // up in 1.5 s is not coming; no address search here (the sync follows the PC to a new address), the caller reads direct and skips the PC for 2 minutes.
        JSONObject r=callOnce(p,"POST","/market",object("method","tossGet","args",object("path",path)).toString(),true,1500);touch(p);return r;
    }
    boolean hasPeer(){synchronized(this){return peer!=null;}}
    /** 2.8.63: past candles the paired PC has saved (POST /chart-cache); null when no PC is paired. LAN only, 1.5 s to connect. */
    JSONObject chartCache(String symbol,String interval,int count)throws Exception{
        JSONObject p; synchronized(this){p=peer;}if(p==null)return null;
        JSONObject r=callOnce(p,"POST","/chart-cache",object("symbol",symbol,"interval",interval,"count",Math.min(5000,count)).toString(),true,1500);touch(p);return r;
    }
    JSONObject market(String method,String args)throws Exception{
        JSONObject p; synchronized(this){p=peer;}if(p==null){if(method.equals("financial"))return financialCached(new JSONObject(args).optString("symbol"));throw new Exception("PC QR 연결이 필요합니다");}
        if(!Arrays.asList("accounts","journal","alerts","alertToggle","orderAccounts","openOrders","orderPrepare","orderCommit","financial").contains(method)||args.length()>20000)throw new Exception("허용되지 않은 조회");
        if(method.equals("orderPrepare")||method.equals("orderCommit"))return call(p,"POST",method.equals("orderPrepare")?"/order/prepare":"/order/commit",new JSONObject(args).toString(),true);
        try{return call(p,"POST","/market",object("method",method,"args",new JSONObject(args)).toString(),true);}catch(Exception e){if(method.equals("financial"))try{return financialCached(new JSONObject(args).optString("symbol"));}catch(Exception ignored){}throw e;}
    }

    /** Earnings for the phone's own judgement: only the copy the last PC sync stored on this phone. Never contacts the PC. */
    JSONObject financialLocal(String symbol)throws Exception{return financialCached(symbol);}
    private JSONObject financialCached(String symbol)throws Exception{
        symbol=symbol.toUpperCase(Locale.ROOT);if(!symbol.matches("[A-Z0-9][A-Z0-9.\\^-]{0,19}"))throw new Exception("종목 티커를 확인하세요");
        JSONObject snap=snapshotLite();JSONArray files=snap.optJSONArray("files");
        for(String dir:new String[]{"financial-data-v1/","fmp-data-v1/"})for(int i=0;files!=null&&i<files.length();i++){
            JSONObject file=files.getJSONObject(i);if(!file.optString("path").equals(dir+symbol+".json.gz"))continue;
            byte[] gzip=read(file.getString("local"),32*1024*1024);try(InputStream in=new java.util.zip.GZIPInputStream(new ByteArrayInputStream(gzip))){JSONObject cached=new JSONObject(new String(MainActivity.readBounded(in,16*1024*1024),StandardCharsets.UTF_8)),data=cached.getJSONObject("data");data.put("stale",true);data.put("phoneCache",true);return data;}
        }throw new Exception("이 종목의 동기화된 재무 자료가 없습니다. PC에서 먼저 조회하고 동기화하세요.");
    }

    // ================= API keys (PC <-> Android). Values stay native; the WebView only sees masked previews. =================
    private static final String[][] KEY_GROUPS={
        // id, label, config file(s), then field triples name|label|secret
        {"toss","토스증권 API","settings.json","clientId|Client ID|0","clientSecret|Client Secret|1"},
        {"broker:kis","한국투자증권 API","broker-settings.json","appKey|App Key|1","appSecret|App Secret|1","accountNumber|계좌번호 10자리|1"},
        {"broker:kiwoom","키움증권 API","broker-settings.json","appKey|App Key|1","appSecret|App Secret|1"},
        {"broker:ls","LS증권 API","broker-settings.json","appKey|App Key|1","appSecret|App Secret|1"},
        {"fmp","FMP 개인 API","fmp-settings.json","apiKey|개인 API 키|1"},
        {"sec","SEC 연락 이메일","sec-settings.json","contact|연락 이메일|0"},
        {"alpaca","Alpaca API","alpaca.json","keyId|Key ID|0","secret|Secret Key|1"},
        {"grok","Grok (xAI) API 키","grok-settings.json|grok-connection.json","key|API 키|1"},
        {"discord","Discord 웹훅","discord-settings.json","webhook|웹훅 주소|1"},
        {"coinalyze","Coinalyze API","coinflow-settings.json","apiKey|API 키|1"},
    };
    static String mask(String v){if(v==null||v.isEmpty())return "";return v.length()<=8?"••••":"••••"+v.substring(v.length()-4);}
    // What of the PC's data the phone keeps on disk: the files that hold API keys / the watchlist, and the list of synced files.
    // (The PC's whole browser storage can be many MB; parsing that again and again from several threads ran the app out of memory.)
    private static final Set<String> NEEDED_CONFIGS=new HashSet<>(Arrays.asList("settings.json","broker-settings.json","fmp-settings.json","sec-settings.json","alpaca.json","grok-settings.json","grok-connection.json","discord-settings.json","coinflow-settings.json","watchlist.json","watch.json"));
    private JSONObject snapMemo; private String snapStamp="";
    /** The saved snapshot, parsed once and shared. An old oversized snapshot is first rewritten small (streaming, so it never sits in memory as a tree). */
    private synchronized JSONObject snapshotLite(){
        File f=new File(root,"snapshot");
        if(!f.isFile())return new JSONObject();
        String stamp=f.lastModified()+":"+f.length();
        if(snapMemo!=null&&stamp.equals(snapStamp))return snapMemo;
        try{
            if(f.length()>3L*1024*1024){slimSnapshot();stamp=f.lastModified()+":"+f.length();}
            snapMemo=readJson("snapshot");snapStamp=stamp;
        }catch(Throwable e){snapMemo=new JSONObject();snapStamp=stamp;}
        return snapMemo;
    }
    private void slimSnapshot()throws Exception{
        byte[] data=read("snapshot",48*1024*1024);
        JSONObject slim=new JSONObject();
        try(JsonReader r=new JsonReader(new InputStreamReader(new ByteArrayInputStream(data),StandardCharsets.UTF_8))){
            data=null;
            r.beginObject();
            while(r.hasNext()){
                String name=r.nextName();
                if(name.equals("syncedAt")||name.equals("files"))slim.put(name,readAny(r));
                else if(name.equals("configs")){JSONObject keep=new JSONObject();r.beginObject();while(r.hasNext()){String file=r.nextName();if(NEEDED_CONFIGS.contains(file))keep.put(file,readAny(r));else r.skipValue();}r.endObject();slim.put("configs",keep);}
                else r.skipValue();
            }
            r.endObject();
        }
        save("snapshot",slim);
    }
    private static Object readAny(JsonReader r)throws Exception{
        JsonToken t=r.peek();
        if(t==JsonToken.BEGIN_OBJECT){JSONObject o=new JSONObject();r.beginObject();while(r.hasNext())o.put(r.nextName(),readAny(r));r.endObject();return o;}
        if(t==JsonToken.BEGIN_ARRAY){JSONArray a=new JSONArray();r.beginArray();while(r.hasNext())a.put(readAny(r));r.endArray();return a;}
        if(t==JsonToken.STRING)return r.nextString();
        if(t==JsonToken.NUMBER){String n=r.nextString();try{return Long.parseLong(n);}catch(NumberFormatException e){return Double.parseDouble(n);}}
        if(t==JsonToken.BOOLEAN)return r.nextBoolean();
        r.nextNull();return JSONObject.NULL;
    }
    private JSONObject configs(){try{JSONObject c=snapshotLite().optJSONObject("configs");return c==null?new JSONObject():c;}catch(Throwable e){return new JSONObject();}}
    // 2.8.45: keys scanned from the PC's key QR. Whichever is newer wins: this QR or the last LAN snapshot; an empty value never wins.
    private JSONObject qrKeys(){try{return readJson("qr-keys");}catch(Exception e){return new JSONObject();}}
    private String pcKey(JSONObject cfg,JSONObject qr,String[] g,String field){
        String snap=groupConfig(cfg,g[0],g[2]).optString(field,"");
        JSONObject all=qr.optJSONObject("k"),one=all==null?null:all.optJSONObject(g[0]);String q=one==null?"":one.optString(field,"");
        boolean qrNewer=qr.optLong("t",0)>snapshotLite().optLong("syncedAt",0);
        return qrNewer?(q.isEmpty()?snap:q):(snap.isEmpty()?q:snap);
    }
    /** "PENNYKEYS1." + base64url(raw deflate(JSON {v:1,t,pc,k:{group:{field:value}}})) from PC 옵션 > 동기화 > 키 QR 보기. */
    synchronized void importKeyQr(String text){
        try{
            byte[] raw=Base64.decode(text.substring(11).trim(),Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);if(raw.length>8192)throw new Exception("QR이 너무 큽니다");
            java.util.zip.Inflater inf=new java.util.zip.Inflater(true);inf.setInput(raw);ByteArrayOutputStream bo=new ByteArrayOutputStream();byte[] buf=new byte[4096];
            try{while(!inf.finished()){int n=inf.inflate(buf);if(n==0&&(inf.needsInput()||inf.needsDictionary()))break;bo.write(buf,0,n);if(bo.size()>65536)throw new Exception("QR 내용이 너무 큽니다");}}finally{inf.end();}
            JSONObject o=new JSONObject(new String(bo.toByteArray(),StandardCharsets.UTF_8));if(o.optInt("v")!=1)throw new Exception("지원하지 않는 키 QR 버전");
            JSONObject k=o.getJSONObject("k"),clean=new JSONObject();int n=0;
            for(String[] g:KEY_GROUPS){JSONObject src=k.optJSONObject(g[0]);if(src==null)continue;JSONObject one=new JSONObject();
                for(int i=3;i<g.length;i++){String name=g[i].split("\\|")[0],v=src.optString(name,"");if(!v.isEmpty()&&v.length()<=1000&&!v.matches("(?s).*[\\x00-\\x08\\x0b-\\x1f].*"))one.put(name,v);}
                if(one.length()>0){clean.put(g[0],one);n++;}}
            if(n==0)throw new Exception("QR에 API 키가 없습니다");
            String pc=o.optString("pc","PC").replaceAll("[\\x00-\\x1f]","");if(pc.length()>40)pc=pc.substring(0,40);
            save("qr-keys",object("t",System.currentTimeMillis(),"pc",pc,"k",clean));
            progress(pc+"의 API 키 "+n+"개를 이 폰에 암호화 저장했습니다",false);
        }catch(Exception e){progress("키 QR을 읽지 못했습니다 · "+(e.getMessage()==null?"형식 오류":e.getMessage()),false);}
        keysEvent();
    }
    private JSONObject pendingKeys(){try{return readJson("pending-keys");}catch(Exception e){return new JSONObject();}}
    private static JSONObject groupConfig(JSONObject configs,String id,String files){
        for(String f:files.split("\\|")){
            JSONObject file=configs.optJSONObject(f);if(file==null)continue;
            if(id.startsWith("broker:")){JSONObject profiles=file.optJSONObject("profiles");JSONObject one=profiles==null?null:profiles.optJSONObject(id.substring(7));if(one!=null)return one;}
            else return file;
        }
        return new JSONObject();
    }
    private static String[] fieldSpec(String[] group,String name){for(int i=3;i<group.length;i++)if(group[i].startsWith(name+"|"))return group[i].split("\\|");return null;}
    private static String[] groupById(String id){for(String[] g:KEY_GROUPS)if(g[0].equals(id))return g;return null;}
    synchronized JSONObject keysSnapshot(){
        JSONObject cfg=configs(),pend=pendingKeys(),qr=qrKeys();JSONArray out=new JSONArray();int dirty=0,stored=0;
        try{
            JSONArray groups=new JSONArray();
            for(String[] g:KEY_GROUPS){
                JSONObject mine=pend.optJSONObject(g[0]);JSONArray fields=new JSONArray();
                for(int i=3;i<g.length;i++){
                    String[] f=g[i].split("\\|");String pcValue=pcKey(cfg,qr,g,f[0]),local=mine==null?"":mine.optString(f[0],"");
                    boolean isPending=!local.isEmpty(),has=isPending||!pcValue.isEmpty();if(isPending)dirty++;else if(has)stored++;
                    fields.put(object("name",f[0],"label",f[1],"secret","1".equals(f[2]),"set",has,"pending",isPending,"preview",mask(isPending?local:pcValue)));
                }
                groups.put(object("id",g[0],"label",g[1],"fields",fields));
            }
            return object("groups",groups,"pending",dirty,"stored",stored,"paired",peer!=null);
        }catch(Exception e){return object("groups",out,"pending",0,"stored",0,"paired",peer!=null);}
    }
    /** Native-only access for direct broker data calls: a key typed on this phone wins over the PC copy. */
    String secretValue(String group,String field){
        String k=group+"/"+field;synchronized(keyCache){String hit=keyCache.get(k);if(hit!=null)return hit;}
        String value="";
        try{JSONObject mine=pendingKeys().optJSONObject(group);if(mine!=null)value=mine.optString(field,"");if(value.isEmpty()){String[] g=groupById(group);if(g!=null)value=pcKey(configs(),qrKeys(),g,field);}}catch(Exception ignored){}
        synchronized(keyCache){keyCache.put(k,value);}return value;
    }
    void keysEvent(){listener.event("__keys",keysSnapshot());}
    synchronized void keySave(String id,String fieldsJson){
        try{
            String[] g=groupById(id);if(g==null)throw new Exception("알 수 없는 API 키 항목");
            JSONObject input=new JSONObject(fieldsJson),pend=pendingKeys(),mine=pend.optJSONObject(id);if(mine==null)mine=new JSONObject();
            Iterator<String> it=input.keys();int n=0;
            while(it.hasNext()){
                String name=it.next();if(fieldSpec(g,name)==null)throw new Exception("허용되지 않은 항목");
                String value=input.getString(name).trim();if(value.isEmpty())continue;
                if(value.length()>1000||value.matches(".*[\\x00-\\x08\\x0b-\\x1f].*"))throw new Exception("키 형식이 올바르지 않습니다");
                mine.put(name,value);n++;
            }
            if(n==0)throw new Exception("입력한 값이 없습니다");
            pend.put(id,mine);save("pending-keys",pend);progress(n+"개 항목을 이 기기에 암호화 저장했습니다 · PC로 보내기를 눌러 반영하세요",false);
        }catch(Exception e){progress(error(e),false);}
        keysEvent();
    }
    synchronized void keysDiscard(String id){try{JSONObject pend=pendingKeys();pend.remove(id);save("pending-keys",pend);}catch(Exception ignored){}keysEvent();}
    private void applyToSnapshot(String id,JSONObject values){
        try{
            snapshotLite();JSONObject snap=readJson("snapshot"),cfg=snap.optJSONObject("configs");if(cfg==null){cfg=new JSONObject();snap.put("configs",cfg);}
            String[] g=groupById(id);String file=g[2].split("\\|")[0];JSONObject f=cfg.optJSONObject(file);if(f==null){f=new JSONObject();cfg.put(file,f);}
            JSONObject target=f;
            if(id.startsWith("broker:")){JSONObject profiles=f.optJSONObject("profiles");if(profiles==null){profiles=new JSONObject();f.put("profiles",profiles);}target=profiles.optJSONObject(id.substring(7));if(target==null){target=new JSONObject();profiles.put(id.substring(7),target);}}
            Iterator<String> it=values.keys();while(it.hasNext()){String k=it.next();target.put(k,values.getString(k));}
            save("snapshot",snap);
        }catch(Exception ignored){}
    }
    void keysPush(){
        if(!busy.compareAndSet(false,true))return;
        JSONObject p;synchronized(this){p=peer;}
        try{
            if(p==null)throw new Exception("먼저 PC QR로 연결해주세요");
            JSONObject pend=pendingKeys();JSONArray items=new JSONArray();List<String> ids=new ArrayList<>();
            Iterator<String> it=pend.keys();
            while(it.hasNext()){
                String id=it.next();JSONObject fields=pend.getJSONObject(id);if(fields.length()==0)continue;
                JSONObject send=new JSONObject(fields.toString());String provider=id;
                if(id.startsWith("broker:")){provider="broker";send.put("provider",id.substring(7));}
                items.put(object("provider",provider,"fields",send));ids.add(id);
            }
            if(items.length()==0)throw new Exception("PC로 보낼 새 API 키가 없습니다");
            progress("PC에서 허용 창이 열립니다 · PC 화면에서 [허용]을 눌러주세요 (최대 3분)",true);
            JSONObject answer=call(p,"POST","/secrets",object("items",items).toString(),true);
            JSONArray results=answer.getJSONArray("results");int ok=0;List<String> failed=new ArrayList<>();
            for(int i=0;i<results.length()&&i<ids.size();i++){
                JSONObject r=results.getJSONObject(i);String id=ids.get(i);
                if(r.optBoolean("ok")){ok++;applyToSnapshot(id,pend.getJSONObject(id));synchronized(this){JSONObject now=pendingKeys();now.remove(id);save("pending-keys",now);}}
                else failed.add(r.optString("label",id)+": "+r.optString("error","실패"));
            }
            progress("PC에 API 키 "+ok+"개 반영"+(failed.isEmpty()?"":" · 실패 "+failed.size()+"개 ("+String.join(" / ",failed)+")"),false);
        }catch(Exception e){progress(error(e),false);}finally{busy.set(false);statusEvent();keysEvent();}
    }
    /** Debug builds only: pretend the router handed the PC a new address so the rediscovery path can be tested. */
    void debugMoveHost(){if(!BuildConfig.DEBUG)return;try{synchronized(this){if(peer!=null){peer.put("host","10.0.2.9");save("peer",peer);}}progress("테스트: 저장된 PC 주소를 10.0.2.9로 바꿨습니다",false);}catch(Exception e){progress(error(e),false);}}

    // ================= devices, history, expiry =================
    private void touch(JSONObject p){
        try{long now=System.currentTimeMillis();if(now-p.optLong("lastOk")<300000)return;p.put("lastOk",now);String name=p==peer?"peer":p==peer2?"peer2":null;if(name!=null)save(name,p);}catch(Exception ignored){}
    }
    private void note(String kind,String text){
        synchronized(localHistory){try{localHistory.add(object("t",System.currentTimeMillis(),"kind",kind,"text",text));while(localHistory.size()>100)localHistory.remove(0);JSONArray arr=new JSONArray();for(JSONObject h:localHistory)arr.put(h);save("history",object("items",arr));}catch(Exception ignored){}}
    }
    /** Learns this phone's role (main or member) and slot from the PC, and returns the PC's device list. */
    private JSONObject updateRole(JSONObject p)throws Exception{
        JSONObject d=call(p,"GET","/devices","",true);JSONArray list=d.optJSONArray("devices");
        if(list!=null)for(int i=0;i<list.length();i++){JSONObject x=list.getJSONObject(i);if(x.optBoolean("me")){p.put("role",x.optBoolean("main")?"main":"member");p.put("slot",x.optInt("slot"));}}
        p.put("pcName",d.optString("pc"));String name=p==peer?"peer":p==peer2?"peer2":null;if(name!=null)save(name,p);return d;
    }
    private void wipeKeys(){
        try{snapshotLite();JSONObject snap=readJson("snapshot"),cfg=snap.optJSONObject("configs");
            if(cfg!=null){for(String[] g:KEY_GROUPS){JSONObject src=groupConfig(cfg,g[0],g[2]);for(int i=3;i<g.length;i++){String f=g[i].split("\\|")[0];if(src.has(f))src.put(f,"");}}save("snapshot",snap);}
        }catch(Exception ignored){}
        File pend=new File(root,"pending-keys");if(pend.exists())pend.delete();File qrk=new File(root,"qr-keys");if(qrk.exists())qrk.delete();synchronized(keyCache){keyCache.clear();}
    }
    /** Two weeks without any contact with a PC: its API keys are removed from this phone and the link is cut. Everything else is kept. */
    synchronized void checkExpiry(){
        long now=System.currentTimeMillis();boolean changed=false;
        JSONObject[] both={peer,peer2};
        for(JSONObject p:both){
            if(p==null)continue;long last=p.optLong("lastOk",now);
            if(now-last<=EXPIRE_MS)continue;
            boolean wasMain=p==peer;String who=p.optString("name");
            if(wasMain){wipeKeys();}
            try{new File(root,wasMain?"peer":"peer2").delete();}catch(Exception ignored){}
            if(wasMain){peer=peer2;peer2=null;try{if(peer!=null){save("peer",peer);new File(root,"peer2").delete();}}catch(Exception ignored){}new File(root,"snapshot").delete();lastSync=0;fileCount=0;}else peer2=null;
            note("expire","PC "+who+" · "+Math.round(EXPIRE_MS/86400000.0)+"일 이상 접속 없음 → 연결 해제, API 키 삭제");changed=true;
        }
        if(changed)new android.os.Handler(android.os.Looper.getMainLooper()).post(()->{statusEvent();keysEvent();progress("2주 이상 PC에 접속하지 않아 연결을 끊고 API 키를 삭제했습니다 (나머지 자료는 유지)",false);});
    }
    /** Debug builds only: pretend the main PC has not been reached for N days, then run the expiry check. */
    void debugAgePeer(int days){if(!BuildConfig.DEBUG)return;try{synchronized(this){if(peer!=null){peer.put("lastOk",System.currentTimeMillis()-days*86400000L);save("peer",peer);}}}catch(Exception ignored){}checkExpiry();}
    void devicesRefresh(){try{devicesRefreshImpl();}catch(Exception e){progress(error(e),false);}}
    private void devicesRefreshImpl()throws Exception{
        JSONArray pcs=new JSONArray(),history=new JSONArray();JSONObject mainDevices=null;
        JSONObject[] both;synchronized(this){both=new JSONObject[]{peer,peer2};}
        for(int s=0;s<2;s++){
            JSONObject p=both[s];if(p==null)continue;JSONObject row=object("slot",s+1,"main",s==0,"name",p.optString("name"),"lastOk",p.optLong("lastOk"),"id",p.optString("id").substring(0,8));
            try{JSONObject d=updateRole(p);row.put("reachable",true);row.put("role",p.optString("role"));row.put("devices",d.optJSONArray("devices"));row.put("limit",d.optInt("limit",2));row.put("expireDays",d.optInt("expireDays",14));
                if(s==0){JSONObject h=call(p,"GET","/history?limit=100","",true);JSONArray list=h.optJSONArray("history");if(list!=null)history=list;}
            }catch(Exception e){row.put("reachable",false);row.put("error",error(e));}
            pcs.put(row);
        }
        JSONArray local=new JSONArray();synchronized(localHistory){for(int i=localHistory.size()-1;i>=0;i--)local.put(localHistory.get(i));}
        listener.event("__devices",object("pcs",pcs,"history",history,"local",local,"myName",deviceName(),"defaultName",android.os.Build.MODEL));
    }
    synchronized boolean canIssueOwner(){return peer==null||mainRole();}
    boolean linkedTo(String fp){synchronized(this){return peer!=null&&fp.equals(peer.optString("fp"))||peer2!=null&&fp.equals(peer2.optString("fp"));}}
    JSONObject ownerIdentity(String pcFp,String phoneFp,String ticket)throws Exception{JSONObject p=null;synchronized(this){for(JSONObject q:new JSONObject[]{peer,peer2})if(q!=null&&pcFp.equals(q.optString("fp")))p=q;}JSONObject r=object("installId",installId,"name",deviceName());if(p!=null){Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(Base64.decode(p.getString("secret"),Base64.DEFAULT),"HmacSHA256"));r.put("existingId",p.getString("id"));r.put("auth",hex(m.doFinal(bytes("owner-link:"+phoneFp+":"+ticket))));}return r;}
    void issuePcPairing(){try{if(!mainRole())throw new Exception("메인 안드로이드1에서만 할 수 있습니다");call(peer,"POST","/owner/pairing","{}",true);progress("PC 화면에 새 연결용 QR·6자리 코드를 표시했습니다",false);}catch(Exception e){progress(error(e),false);}}
    private boolean mainRole(){return peer!=null&&"main".equals(peer.optString("role"));}
    private void devAction(String path,String deviceId,String okText){
        if(!busy.compareAndSet(false,true))return;
        try{JSONObject p;synchronized(this){p=peer;}if(p==null)throw new Exception("연결된 PC가 없습니다");if(!mainRole())throw new Exception("메인 휴대폰(안드로이드1)에서만 할 수 있습니다");
            call(p,"POST",path,object("id",deviceId).toString(),true);note("device",okText);progress(okText,false);
        }catch(Exception e){progress(error(e),false);}finally{busy.set(false);}
        devicesRefresh();
    }

    synchronized String deviceName(){return deviceName.isEmpty()?android.os.Build.MODEL:deviceName;}
    /** This phone's own name (empty = default). Sent to every connected PC. */
    void setDeviceName(String name){
        String clean=name==null?"":name.replaceAll("[\\p{Cntrl}]","").trim();if(clean.length()>30)clean=clean.substring(0,30);
        synchronized(this){deviceName=clean;}
        try(FileWriter w=new FileWriter(new File(root,"device-name"))){w.write(clean);}catch(Exception ignored){}
        for(JSONObject q:new JSONObject[]{peer,peer2})if(q!=null){try{call(q,"POST","/devices/rename",object("name",clean).toString(),true);}catch(Exception ignored){}}
        note("rename","이 휴대폰 이름을 \""+deviceName()+"\"(으)로 변경");devicesRefresh();
    }
    /** The main phone names another phone (empty = its default name). */
    void devRename(String id,String name){
        if(!busy.compareAndSet(false,true))return;
        try{JSONObject q;synchronized(this){q=peer;}if(q==null)throw new Exception("연결된 PC가 없습니다");call(q,"POST","/devices/rename",object("id",id,"name",name==null?"":name).toString(),true);progress("이름을 바꿨습니다",false);}
        catch(Exception e){progress(error(e),false);}finally{busy.set(false);}
        devicesRefresh();
    }
    void devRevoke(String id){devAction("/devices/revoke",id,"기기 연결을 해제했습니다");}
    void devMain(String id){devAction("/devices/main",id,"메인 휴대폰을 바꿨습니다");}
    /** Makes the second PC the main one (only the main phone may do this). */
    void pcMain(){
        if(!busy.compareAndSet(false,true))return;
        try{synchronized(this){if(peer2==null)throw new Exception("두 번째 PC가 없습니다");if(!mainRole())throw new Exception("메인 휴대폰(안드로이드1)에서만 메인 PC를 바꿀 수 있습니다");
                JSONObject a=peer,b=peer2;peer=b;peer2=a;save("peer",peer);save("peer2",peer2);new File(root,"snapshot").delete();lastSync=0;fileCount=0;synchronized(keyCache){keyCache.clear();}}
            note("pc-main","메인 PC를 "+peer.optString("name")+"(으)로 바꿈");statusEvent();listener.event("__paired",object("ok",true));
        }catch(Exception e){progress(error(e),false);}finally{busy.set(false);}
        devicesRefresh();
    }
    /** Disconnects from one PC (slot 1 = main, 2 = second). The key copy of that PC is removed from this phone. */
    void pcForget(int slot){
        progress("PC 연결 해제 중…",true);
        JSONObject target;synchronized(this){target=slot==1?peer:peer2;}
        if(target==null){statusEvent();return;}
        String message="PC "+target.optString("name")+" 연결을 해제했습니다";
        try{call(target,"POST","/revoke-self","{}",true);}catch(Exception e){message+=" (PC가 꺼져 있어 PC 목록에서는 직접 해제해주세요)";}
        synchronized(this){
            if(slot==1){wipeKeys();new File(root,"peer").delete();peer=peer2;peer2=null;if(peer!=null){try{save("peer",peer);new File(root,"peer2").delete();}catch(Exception ignored){}}new File(root,"snapshot").delete();lastSync=0;fileCount=0;}
            else{new File(root,"peer2").delete();peer2=null;}
        }
        note("pc-forget",message);statusEvent();keysEvent();progress(message,false);if(peer!=null&&slot==1)listener.event("__paired",object("ok",true));
        devicesRefresh();
    }
    void forget(){progress("PC 연결 해제 중…",true);JSONObject previous; synchronized(this){previous=peer;}String message="PC와 이 기기의 연결을 해제하고 암호화 자료를 삭제했습니다";try{if(previous!=null)call(previous,"POST","/revoke-self","{}",true);}catch(Exception e){message="이 기기의 연결과 자료를 삭제했습니다. PC에 연결되지 않아 PC의 기기 목록에서도 이 기기를 해제해주세요.";}synchronized(this){peer=null;lastSync=0;fileCount=0;peer2=null;for(File f:Objects.requireNonNull(root.listFiles()))if(!f.getName().startsWith("history"))f.delete();note("pc-forget","모든 PC 연결을 해제하고 API 키를 삭제했습니다");statusEvent();keysEvent();progress(message,false);}}
}
