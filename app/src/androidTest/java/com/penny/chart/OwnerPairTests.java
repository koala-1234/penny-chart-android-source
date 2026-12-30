package com.penny.chart;
import androidx.test.ext.junit.runners.AndroidJUnit4;import androidx.test.platform.app.InstrumentationRegistry;import org.junit.Test;import org.junit.runner.RunWith;import org.json.JSONObject;import java.lang.reflect.Field;import java.util.concurrent.atomic.AtomicReference;import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class OwnerPairTests {
 @Test public void phoneTlsInvitationUsesKeystoreAndAnswersDiscovery()throws Exception{
  android.content.Context context=InstrumentationRegistry.getInstrumentation().getContext();PcSync sync=new PcSync(context,(f,v)->{});AtomicReference<JSONObject> response=new AtomicReference<>();OwnerPairServer server=new OwnerPairServer(context,sync,(f,v)->response.set(v),qr->false);
  try{server.begin();assertEquals("",response.get().optString("message"));assertTrue(response.get().toString(),response.get().optString("digits").matches("[0-9]{6}"));android.net.ConnectivityManager cm=context.getSystemService(android.net.ConnectivityManager.class);String host=cm.getLinkProperties(cm.getActiveNetwork()).getLinkAddresses().stream().filter(x->x.getAddress() instanceof java.net.Inet4Address).findFirst().get().getAddress().getHostAddress();
   javax.net.ssl.SSLContext ssl=javax.net.ssl.SSLContext.getInstance("TLS");ssl.init(null,new javax.net.ssl.TrustManager[]{new javax.net.ssl.X509TrustManager(){public java.security.cert.X509Certificate[] getAcceptedIssuers(){return new java.security.cert.X509Certificate[0];}public void checkClientTrusted(java.security.cert.X509Certificate[] c,String a){}public void checkServerTrusted(java.security.cert.X509Certificate[] c,String a){}}},new java.security.SecureRandom());
   javax.net.ssl.HttpsURLConnection c=(javax.net.ssl.HttpsURLConnection)new java.net.URL("https://"+host+":39231/owner/discover").openConnection();c.setSSLSocketFactory(ssl.getSocketFactory());c.setHostnameVerifier((h,s)->true);c.setConnectTimeout(5000);c.setReadTimeout(5000);try{assertEquals(200,c.getResponseCode());JSONObject r=new JSONObject(new String(MainActivity.readBounded(c.getInputStream(),16384),java.nio.charset.StandardCharsets.UTF_8));assertEquals("penny-owner-v1",r.getString("app"));assertTrue(r.getString("fp").matches("[0-9a-f]{64}"));assertFalse(r.has("digits"));}finally{c.disconnect();}
  }finally{server.stop();}
 }
 @Test public void phoneSrpServerMatchesClientAndRejectsReuse()throws Exception{
  CodeSrpServer s=new CodeSrpServer("a".repeat(64));CodeSrpClient c=new CodeSrpClient();JSONObject b=s.start(new JSONObject().put("A",c.publicHex()).put("pc",new JSONObject().put("fp","b".repeat(64)).put("port",39230).put("name","Synthetic PC")),"192.168.0.2");String proof=c.prove(b.getString("salt"),b.getString("B"),s.identity,s.digits);
  CodeSrpServer.Session verified=s.finish(new JSONObject().put("session",b.getString("session")).put("proof",proof),"192.168.0.2");JSONObject sealed=OwnerPairServer.seal(new JSONObject().put("test","ok"),verified.key,s.identity+":"+b.getString("session")).put("proof",CodeSrpClient.hex(verified.proof));assertEquals("ok",new JSONObject(c.open(sealed,s.identity,b.getString("session"))).getString("test"));assertFalse(s.active());
  try{s.finish(new JSONObject().put("session",b.getString("session")).put("proof",proof),"192.168.0.2");fail("Reused invitation");}catch(Exception expected){}
 }
 @Test public void secondaryPhoneCannotIssueOwnerInvitation()throws Exception{
  android.content.Context context=InstrumentationRegistry.getInstrumentation().getContext();PcSync sync=new PcSync(context,(f,v)->{});Field peer=PcSync.class.getDeclaredField("peer");peer.setAccessible(true);peer.set(sync,new JSONObject().put("role","secondary"));assertFalse(sync.canIssueOwner());
  AtomicReference<JSONObject> response=new AtomicReference<>();OwnerPairServer server=new OwnerPairServer(context,sync,(f,v)->response.set(v),qr->{fail("Secondary phone connected");return false;});try{server.begin();assertEquals("",response.get().getString("digits"));assertTrue(response.get().getString("message").contains("기존 연결을 해제"));}finally{server.stop();}
 }
}
