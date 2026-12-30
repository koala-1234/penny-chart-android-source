package com.penny.chart;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import com.google.zxing.*;
import com.google.zxing.common.*;
import com.google.zxing.qrcode.QRCodeWriter;
@RunWith(AndroidJUnit4.class)
public class NativeTests {
    @Test public void onlyLiteralPrivateLanHosts(){
        for(String s:new String[]{"10.0.2.2","192.168.0.22","172.16.1.5","172.31.255.1"})assertTrue(s,PcSync.privateHost(s));
        for(String s:new String[]{"8.8.8.8","example.com","192.168.0.999","192.168.01.1","10..2.2","172.32.0.1","169.254.1.2","localhost"})assertFalse(s,PcSync.privateHost(s));
    }
    @Test public void qrPairingPayloadDecodesLosslessly()throws Exception{
        String code="{\"v\":1,\"host\":\"192.168.0.22\",\"port\":39230,\"fp\":\""+"a".repeat(64)+"\",\"token\":\""+"b".repeat(43)+"\",\"expires\":1800000000000,\"name\":\"Penny PC\"}";
        BitMatrix m=new QRCodeWriter().encode(code,BarcodeFormat.QR_CODE,480,480);int[] pixels=new int[480*480];for(int y=0;y<480;y++)for(int x=0;x<480;x++)pixels[y*480+x]=m.get(x,y)?0xff000000:0xffffffff;
        BinaryBitmap bitmap=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(480,480,pixels)));
        assertEquals(code,new MultiFormatReader().decode(bitmap).getText());
    }
}
