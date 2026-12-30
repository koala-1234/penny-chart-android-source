package com.penny.chart;
import java.math.BigInteger;import java.security.*;import java.util.*;import org.json.JSONObject;
/** Short-lived phone-owned SRP session; compatible with the bundled Node client. */
final class CodeSrpServer {
 final String digits,identity,salt;final long expires;private int tries;private boolean used;private final BigInteger verifier;private final Map<String,Session> sessions=new HashMap<>();
 static final class Session {String id,remote,AHex,pcFp;JSONObject pc;BigInteger secret,B;byte[] key,proof;long expires;}
 CodeSrpServer(String fp)throws Exception{digits=String.format(Locale.ROOT,"%06d",new SecureRandom().nextInt(1000000));identity="penny-owner-v1:"+fp;expires=System.currentTimeMillis()+120000;byte[] s=new byte[32];new SecureRandom().nextBytes(s);salt=CodeSrpClient.hex(s);BigInteger x=new BigInteger(1,CodeSrpClient.h(s,CodeSrpClient.h(CodeSrpClient.utf(identity+":"+digits))));verifier=CodeSrpClient.G.modPow(x,CodeSrpClient.N);}
 synchronized boolean active(){return !used&&System.currentTimeMillis()<expires;}
 synchronized JSONObject start(JSONObject p,String remote)throws Exception{
  if(!active())throw new Exception("연결 코드가 만료되었거나 이미 사용됐습니다");if(tries++>=5)throw new Exception("연결 시도 5회 초과 · 안드로이드1에서 새 코드를 만드세요");String a=p.optString("A");JSONObject pc=p.optJSONObject("pc");
  if(!a.matches("[0-9a-fA-F]{512}")||pc==null||!pc.optString("fp").matches("[0-9a-f]{64}")||pc.optInt("port")!=39230||pc.optString("name").length()>80)throw new Exception("잘못된 PC 연결 요청");BigInteger A=new BigInteger(a,16);if(A.signum()<=0||A.compareTo(CodeSrpClient.N)>=0)throw new Exception("잘못된 PC 인증값");
  Session v=new Session();v.id=UUID.randomUUID().toString().replace("-","");v.remote=remote;v.AHex=a;v.pc=pc;v.pcFp=pc.getString("fp");v.expires=Math.min(expires,System.currentTimeMillis()+30000);v.secret=new BigInteger(256,new SecureRandom()).setBit(255);
  BigInteger k=new BigInteger(1,CodeSrpClient.h(CodeSrpClient.pad(CodeSrpClient.N),new byte[]{2}));v.B=k.multiply(verifier).add(CodeSrpClient.G.modPow(v.secret,CodeSrpClient.N)).mod(CodeSrpClient.N);
  sessions.entrySet().removeIf(e->e.getValue().expires<System.currentTimeMillis());sessions.put(v.id,v);return new JSONObject().put("session",v.id).put("salt",salt).put("B",CodeSrpClient.hex(CodeSrpClient.pad(v.B)));
 }
 synchronized Session finish(JSONObject p,String remote)throws Exception{
  if(!active())throw new Exception("연결 코드가 만료되었거나 이미 사용됐습니다");Session v=sessions.get(p.optString("session"));if(v==null||!v.remote.equals(remote)||v.expires<System.currentTimeMillis())throw new Exception("연결 요청이 만료되었습니다");sessions.remove(v.id);
  String actual=p.optString("proof");if(!actual.matches("[0-9a-fA-F]{64}"))throw new Exception("6자리 코드가 일치하지 않습니다");BigInteger A=new BigInteger(v.AHex,16),u=new BigInteger(1,CodeSrpClient.h(CodeSrpClient.pad(A),CodeSrpClient.pad(v.B)));if(u.signum()==0)throw new Exception("잘못된 PC 인증값");
  BigInteger S=A.multiply(verifier.modPow(u,CodeSrpClient.N)).mod(CodeSrpClient.N).modPow(v.secret,CodeSrpClient.N);v.key=CodeSrpClient.h(CodeSrpClient.pad(S));byte[] hn=CodeSrpClient.h(CodeSrpClient.pad(CodeSrpClient.N)),hg=CodeSrpClient.h(new byte[]{2});for(int i=0;i<hn.length;i++)hn[i]^=hg[i];
  byte[] m=CodeSrpClient.h(hn,CodeSrpClient.h(CodeSrpClient.utf(identity)),CodeSrpClient.unhex(salt),CodeSrpClient.pad(A),CodeSrpClient.pad(v.B),v.key);if(!MessageDigest.isEqual(m,CodeSrpClient.unhex(actual)))throw new Exception("6자리 코드가 일치하지 않습니다");
  v.proof=CodeSrpClient.h(CodeSrpClient.pad(A),m,v.key);used=true;sessions.clear();return v;
 }
}
