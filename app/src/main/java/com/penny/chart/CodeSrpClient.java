package com.penny.chart;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONObject;

/** SRP-6a SHA-256 wire format used by secure-remote-password 0.3.1. The identity binds the PC certificate. */
final class CodeSrpClient {
    static final BigInteger N=new BigInteger("ac6bdb41324a9a9bf166de5e1389582faf72b6651987ee07fc3192943db56050a37329cbb4a099ed8193e0757767a13dd52312ab4b03310dcd7f48a9da04fd50e8083969edb767b0cf6095179a163ab3661a05fbd5faaae82918a9962f0b93b855f97993ec975eeaa80d740adbf4ff747359d041d5c33ea71d281e446b14773bca97b43a23fb801676bd207a436c6481f1d2b9078717461a5b9d32e688f87748544523b524b0d57d5ea77a2775d2ecfa032cfbdbf52fb3786160279004e57ae6af874e7303ce53299ccc041c7bc308d82a5698f3a8d0c38271ae35f8e9dbfbb694b5c803d89f7ae435de236d525f54759b65e372fcd68ef20fa7111f9e4aff73",16),G=BigInteger.valueOf(2);
    final BigInteger a,A;
    private byte[] key,proof;
    CodeSrpClient(){this(new BigInteger(256,new SecureRandom()).setBit(255));}
    CodeSrpClient(BigInteger secret){a=secret;A=G.modPow(a,N);}
    static byte[] unhex(String s){if(s==null||(s.length()&1)!=0||!s.matches("[0-9a-fA-F]+"))throw new IllegalArgumentException("잘못된 연결 응답");byte[] r=new byte[s.length()/2];for(int i=0;i<r.length;i++)r[i]=(byte)Integer.parseInt(s.substring(i*2,i*2+2),16);return r;}
    static String hex(byte[] bytes){StringBuilder b=new StringBuilder();for(byte x:bytes)b.append(String.format(java.util.Locale.ROOT,"%02x",x&255));return b.toString();}
    static byte[] pad(BigInteger n){byte[] src=n.toByteArray(),out=new byte[256];int len=Math.min(src.length,256);System.arraycopy(src,src.length-len,out,256-len,len);return out;}
    static byte[] utf(String s){return s.getBytes(StandardCharsets.UTF_8);}
    static byte[] h(byte[]...parts)throws Exception{MessageDigest d=MessageDigest.getInstance("SHA-256");for(byte[] p:parts)d.update(p);return d.digest();}
    String publicHex(){return hex(pad(A));}
    String prove(String saltHex,String bHex,String identity,String digits)throws Exception{
        if(!saltHex.matches("[0-9a-fA-F]{64}")||!bHex.matches("[0-9a-fA-F]{512}")||!digits.matches("[0-9]{6}"))throw new Exception("잘못된 연결 응답");
        byte[] salt=unhex(saltHex);BigInteger B=new BigInteger(bHex,16);
        if(B.signum()<=0||B.compareTo(N)>=0)throw new Exception("잘못된 PC 인증 응답");
        BigInteger x=new BigInteger(1,h(salt,h(utf(identity+":"+digits)))),k=new BigInteger(1,h(pad(N),new byte[]{2})),u=new BigInteger(1,h(pad(A),pad(B)));
        if(u.signum()==0)throw new Exception("잘못된 PC 인증 응답");
        BigInteger S=B.subtract(k.multiply(G.modPow(x,N))).mod(N).modPow(a.add(u.multiply(x)),N);
        key=h(pad(S));byte[] hn=h(pad(N)),hg=h(new byte[]{2});for(int i=0;i<hn.length;i++)hn[i]^=hg[i];
        proof=h(hn,h(utf(identity)),salt,pad(A),pad(B),key);return hex(proof);
    }
    String open(JSONObject reply,String identity,String session)throws Exception{
        String p=reply.optString("proof");if(!p.matches("[0-9a-fA-F]{64}")||!MessageDigest.isEqual(h(pad(A),proof,key),unhex(p)))throw new Exception("6자리 코드가 일치하지 않습니다");
        byte[] iv=java.util.Base64.getDecoder().decode(reply.getString("iv")),sealed=java.util.Base64.getDecoder().decode(reply.getString("sealed"));
        if(iv.length!=12||sealed.length>8192||sealed.length<16)throw new Exception("잘못된 연결 응답");
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,iv));c.updateAAD(utf(identity+":"+session));return new String(c.doFinal(sealed),StandardCharsets.UTF_8);
    }
}
