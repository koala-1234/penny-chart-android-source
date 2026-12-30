package com.penny.chart;
import org.json.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

final class MarketSentiment {
    static JSONObject fearGreed()throws Exception {
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://production.dataviz.cnn.io/index/fearandgreed/graphdata").openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(15000);
        // CNN answers 418 to a bare "Mozilla/5.0"; a full browser string is accepted (same as the PC app)
        c.setRequestProperty("User-Agent","Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36");c.setRequestProperty("Origin","https://edition.cnn.com");c.setRequestProperty("Referer","https://edition.cnn.com/");c.setRequestProperty("Accept","application/json");
        try {
            int code=c.getResponseCode();if(code!=200)throw new Exception("CNN 응답 "+code);
            JSONObject f=new JSONObject(new String(MainActivity.readBounded(c.getInputStream(),4*1024*1024),StandardCharsets.UTF_8)).getJSONObject("fear_and_greed");
            double score=f.getDouble("score");if(!Double.isFinite(score)||score<0||score>100)throw new Exception("CNN 응답 형식 변경");
            return new JSONObject().put("score",score).put("rating",f.optString("rating")).put("date",f.optString("timestamp")).put("previousClose",f.optDouble("previous_close")).put("week",f.optDouble("previous_1_week")).put("month",f.optDouble("previous_1_month"));
        }finally{c.disconnect();}
    }
}
