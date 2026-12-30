package com.penny.chart;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

// Saved before relay acknowledgement, so FCM receipt while the WebView is closed is still visible later.
final class FlowHistory {
    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences("penny.flow.v1", Context.MODE_PRIVATE); }
    static synchronized JSONArray read(Context ctx) {
        try { return new JSONArray(prefs(ctx).getString("rows", "[]")); } catch (Exception e) { return new JSONArray(); }
    }
    static synchronized void record(Context ctx, JSONObject event) throws Exception {
        if (!"alarm".equals(event.optString("type"))) return;
        JSONObject body = new JSONObject(event.optString("body", "{}"));
        if (!"flow".equals(body.optString("interval"))) return;
        String id = body.optString("historyId", "relay-" + event.optLong("id"));
        JSONArray old = read(ctx), next = new JSONArray();
        for (int i=0; i<old.length(); i++) if (id.equals(old.optJSONObject(i).optString("id"))) return;
        JSONObject row = new JSONObject();
        row.put("id", id); row.put("provider", body.optString("provider", "toss"));
        row.put("symbol", body.optString("symbol")); row.put("title", body.optString("title", "수급 정보"));
        row.put("message", body.optString("text")); row.put("date", body.optString("time"));
        row.put("receivedAt", event.optLong("ts", System.currentTimeMillis())); row.put("flow", body.optJSONObject("flow"));
        // 2.8.60: the PC marks 특이 수급동향 (only those pop up) and sends the stock name
        if (body.optJSONObject("unusual") != null) row.put("unusual", body.optJSONObject("unusual"));
        if (body.has("name")) row.put("name", body.optString("name"));
        next.put(row); for(int i=0; i<old.length() && next.length()<1000; i++) next.put(old.get(i));
        if(!prefs(ctx).edit().putString("rows", next.toString()).commit()) throw new java.io.IOException("수급 기록 저장 실패");
    }
}
