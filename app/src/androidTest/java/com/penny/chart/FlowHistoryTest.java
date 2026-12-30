package com.penny.chart;
import android.content.Context;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONObject;
import org.json.JSONArray;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class FlowHistoryTest {
 @Test public void foregroundAndBackgroundReceiptsPersistAndDeduplicate() throws Exception {
  Context ctx=InstrumentationRegistry.getInstrumentation().getTargetContext();
  assertEquals("com.penny.chart.verify",ctx.getPackageName());
  ctx.getSharedPreferences("penny.flow.v1",Context.MODE_PRIVATE).edit().clear().commit();
  try {
   JSONObject body=new JSONObject().put("interval","flow").put("historyId","qa-stable").put("symbol","005930").put("provider","toss").put("title","검증").put("text","외국인 +10").put("time","2026-11-16").put("flow",new JSONObject().put("investor",new JSONObject().put("foreign",10).put("individual",JSONObject.NULL)));
   JSONObject event=new JSONObject().put("type","alarm").put("id",1).put("ts",100).put("body",body.toString());
   FlowHistory.record(ctx,event);FlowHistory.record(ctx,event);
   JSONArray saved=FlowHistory.read(ctx);assertEquals(1,saved.length());assertEquals(10,saved.getJSONObject(0).getJSONObject("flow").getJSONObject("investor").getInt("foreign"));
   assertTrue(saved.getJSONObject(0).getJSONObject("flow").getJSONObject("investor").isNull("individual"));
   body.put("historyId","qa-next").put("text","외国인 +20");event.put("body",body.toString());FlowHistory.record(ctx,event);
   assertEquals(2,FlowHistory.read(ctx).length());assertEquals("qa-next",FlowHistory.read(ctx).getJSONObject(0).getString("id"));
   body.put("interval","1m");event.put("body",body.toString());FlowHistory.record(ctx,event);assertEquals(2,FlowHistory.read(ctx).length());
  } finally {ctx.getSharedPreferences("penny.flow.v1",Context.MODE_PRIVATE).edit().clear().commit();}
 }
}
