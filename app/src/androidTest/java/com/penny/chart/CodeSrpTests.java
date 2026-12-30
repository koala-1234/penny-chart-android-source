package com.penny.chart;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;import org.junit.runner.RunWith;import org.json.JSONObject;import java.math.BigInteger;import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class CodeSrpTests {
 @Test public void matchesNodeServerIncludingLeadingZeroCodeAndEncryptedBootstrap()throws Exception{
  JSONObject f;try(java.io.InputStream in=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("six-srp.json")){f=new JSONObject(new String(MainActivity.readBounded(in,32768),java.nio.charset.StandardCharsets.UTF_8));}
  CodeSrpClient c=new CodeSrpClient(new BigInteger(f.getString("secret"),16));JSONObject start=f.getJSONObject("start"),reply=f.getJSONObject("reply");assertEquals(f.getString("A"),c.publicHex());
  assertEquals(f.getString("proof"),c.prove(start.getString("salt"),start.getString("B"),f.getString("identity"),f.getString("digits")));
  JSONObject qr=new JSONObject(c.open(reply,f.getString("identity"),start.getString("session")));assertEquals(f.getJSONObject("qr").getString("token"),qr.getString("token"));
  JSONObject bad=new JSONObject(reply.toString()).put("proof","0".repeat(64));try{c.open(bad,f.getString("identity"),start.getString("session"));fail("Accepted false server proof");}catch(Exception expected){}
  try{c.prove(start.getString("salt"),"0".repeat(512),f.getString("identity"),f.getString("digits"));fail("Accepted zero public value");}catch(Exception expected){}
 }
}
