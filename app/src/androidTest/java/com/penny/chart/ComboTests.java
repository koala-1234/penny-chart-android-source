package com.penny.chart;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.*;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class ComboTests {
 private StockData engine(boolean validToss){StockData s=new StockData((group,field)->group.equals("alpaca")?(field.equals("keyId")?"SYNTH-ALPACA-ID-WXYZ":"SYNTH-ALPACA-SECRET-9876"):(field.equals("clientId")?(validToss?"SYNTH-CLIENT-1234":"bad-client"):"SYNTH-TOSS-secret"));s.debugBases("https://127.0.0.1:39311/alpaca","https://127.0.0.1:39311/toss");s.setMix("free","combo");return s;}
 @Test public void wifiCombinesAlpacaBarsWithTossQuotes()throws Exception{StockData s=engine(true);s.setWifi(true);assertEquals("alpaca",s.bars("AAPL","15m",100,0).getString("source"));JSONObject q=s.quotes(new JSONArray().put("AAPL"));assertTrue(q.getBoolean("comboActive"));assertEquals(71000,q.getJSONArray("data").getJSONObject(0).getDouble("lastPrice"),0);assertEquals("",q.getString("comboFallback"));}
 @Test public void cellularSkipsTossAndUsesAlpacaWithNotice()throws Exception{StockData s=engine(false);s.setWifi(false);JSONObject q=s.quotes(new JSONArray().put("AAPL"));assertFalse(q.getBoolean("comboActive"));assertTrue(q.getString("comboFallback").contains("Wi-Fi"));assertEquals(191.5,q.getJSONArray("data").getJSONObject(0).getDouble("lastPrice"),0);}
 @Test public void rejectedTossKeyFallsBackAndDoesNotRetryImmediately()throws Exception{StockData s=engine(false);s.setWifi(true);JSONObject q=s.quotes(new JSONArray().put("AAPL"));assertFalse(q.getBoolean("comboActive"));assertTrue(q.getString("comboFallback").contains("실패"));assertEquals(191.5,q.getJSONArray("data").getJSONObject(0).getDouble("lastPrice"),0);assertTrue(s.quotes(new JSONArray().put("AAPL")).getString("comboFallback").contains("재시도"));}
}
