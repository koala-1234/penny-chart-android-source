package com.penny.chart;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;
final class MacroData {
 static final Map<String,String> MAP=new LinkedHashMap<>();
 // 2.8.33: the rest of PC 3.2.6's list. Ids that are also US stock tickers (ES, MOVE, BTC, ETH) are kept as Yahoo codes
 // (ES=F, ^MOVE, BTC-USD …) so a stock already in a watchlist keeps meaning the stock;, so TradingView's tickers (ES1!, RTY1!, XSP, MOVE, TA35, USDTWD, BTCUSD, SOLANA …) can be added on the phone too
 static {String[] ids={"VIX","GOLD","SILVER","COPPER","OIL","BRENT","US5Y","US10Y","US30Y","NQ","RTY","YM","NATGAS","DXY","USDKRW","USDJPY","NDX","XSP","USDTWD","TA35","BTC-USD","ETH-USD","SOL-USD"},
  codes={"^VIX","GC=F","SI=F","HG=F","CL=F","BZ=F","^FVX","^TNX","^TYX","NQ=F","RTY=F","YM=F","NG=F","DX-Y.NYB","KRW=X","JPY=X","^NDX","^XSP","TWD=X","TA35.TA","BTC-USD","ETH-USD","SOL-USD"};for(int i=0;i<ids.length;i++)MAP.put(ids[i],codes[i]);}
 static String yahoo(String s){return MAP.get(s);}
 static boolean rate(String s){return s.matches("(?:JP|KR)(?:5|10|30)Y");}
 static String text(String url,String body)throws Exception {
  HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();c.setConnectTimeout(12000);c.setReadTimeout(20000);c.setInstanceFollowRedirects(false);c.setRequestProperty("User-Agent","Penny Chart market display");
  try{if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/x-www-form-urlencoded;charset=UTF-8");c.setRequestProperty("Referer","https://www.kofiabond.or.kr/");try(OutputStream out=c.getOutputStream()){out.write(body.getBytes(StandardCharsets.UTF_8));}}if(c.getResponseCode()!=200)throw new IOException("금리 자료원 응답 "+c.getResponseCode());try(InputStream in=c.getInputStream()){return new String(MainActivity.readBounded(in,12*1024*1024),StandardCharsets.UTF_8);}}finally{c.disconnect();}
 }
 static JSONObject obj(Object... p)throws Exception{JSONObject r=new JSONObject();for(int i=0;i<p.length;i+=2)r.put((String)p[i],p[i+1]);return r;}
 static JSONObject candle(long t,double c)throws Exception{return obj("time",t,"open",c,"high",c,"low",c,"close",c,"volume",0);}
 static String field(String s,String tag){Matcher m=Pattern.compile("<"+tag+">([^<]*)</"+tag+">").matcher(s);return m.find()?m.group(1).trim():"";}
 static String korea(String fn,String date)throws Exception{return text("https://www.kofiabond.or.kr/proframeWeb/XMLSERVICES/","<?xml version='1.0' encoding='utf-8'?><message><proframeHeader><pfmAppName>BIS-KOFIABOND</pfmAppName><pfmSvcName>BISLastAskPrcROPSrchSO</pfmSvcName><pfmFnName>"+fn+"</pfmFnName></proframeHeader><systemHeader></systemHeader><BISComDspDatDTO>"+(date.isEmpty()?"":"<val1>"+date+"</val1>")+"</BISComDspDatDTO></message>");}
 static final Map<String,JSONObject> CACHE=new HashMap<>();
 static synchronized JSONObject bars(String symbol,String interval,int count,long since)throws Exception {
  if(!Arrays.asList("1d","1w","1M").contains(interval))throw new Exception("국채 금리는 일봉·주봉·월봉으로 제공됩니다");
  JSONObject saved=CACHE.get(symbol);if(saved==null || System.currentTimeMillis()-saved.optLong("fetchedAt")>3600000){
   TreeMap<Long,JSONObject> all=new TreeMap<>();String year=symbol.substring(2,symbol.length()-1);
   if(symbol.startsWith("JP")){
    String root="https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/";
    for(String url:new String[]{root+"historical/jgbcme_all.csv",root+"jgbcme.csv"}){String[] lines=text(url,null).split("\r?\n");int idx=-1;for(String line:lines){String[] v=line.replace("\"","").split(",",-1);if(line.contains("Date")){for(int k=0;k<v.length;k++)if(v[k].trim().matches("^"+year+"(?:\\s.*|Y.*|$)"))idx=k;continue;}if(idx<0||idx>=v.length||!v[0].matches("[0-9]{4}/[0-9]{1,2}/[0-9]{1,2}"))continue;try{String[] d=v[0].split("/");long t=LocalDate.of(Integer.parseInt(d[0]),Integer.parseInt(d[1]),Integer.parseInt(d[2])).atStartOfDay(ZoneOffset.UTC).toEpochSecond();double c=Double.parseDouble(v[idx]);if(Double.isFinite(c))all.put(t,candle(t,c));}catch(NumberFormatException ignored){}}}
   }else{
    String date=field(korea("getExistMaxDate",""),"val1");if(!date.matches("[0-9]{8}"))throw new Exception("한국 금리 공표일 없음");LocalDate end=LocalDate.parse(date,java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
    for(int n=0;n<45;n++){LocalDate d=end.minusDays(n);if(d.getDayOfWeek().getValue()>5)continue;String xml=korea("listDay",d.format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE));Matcher m=Pattern.compile("<BISComDspDatDTO>(?s:(.*?))</BISComDspDatDTO>").matcher(xml);while(m.find()){String block=m.group(1);if(!field(block,"val1").equals("국고채권("+year+"년)"))continue;String raw=field(block,"val4");if(raw.isEmpty())raw=field(block,"val3");try{double c=Double.parseDouble(raw);long t=d.atStartOfDay(ZoneOffset.UTC).toEpochSecond();if(Double.isFinite(c))all.put(t,candle(t,c));}catch(NumberFormatException ignored){}}}
   }
   if(all.isEmpty())throw new Exception("국채 금리 자료 없음");JSONArray a=new JSONArray();for(JSONObject b:all.values())a.put(b);saved=obj("bars",a,"base","1d","source",symbol.startsWith("JP")?"일본 재무성 · 일별 공표":"금융투자협회 · 일별 공표","fetchedAt",System.currentTimeMillis());CACHE.put(symbol,saved);
  }
  JSONArray raw=saved.getJSONArray("bars"),out=new JSONArray();for(int i=Math.max(0,raw.length()-Math.max(count,300));i<raw.length();i++)if(raw.getJSONObject(i).getLong("time")>=since)out.put(raw.get(i));return obj("bars",out,"base","1d","unit","%","source",saved.getString("source"));
 }
 // UK 30-year gilt yield (TradingView GB30Y) from CNBC; Yahoo has none.
 static boolean cnbc(String s){return s.equals("GB30Y");}
 static final Map<String,JSONObject> CNBC=new HashMap<>();
 static synchronized JSONArray cnbcBars(String range)throws Exception{
  JSONObject saved=CNBC.get(range);if(saved!=null&&System.currentTimeMillis()-saved.optLong("fetchedAt")<(range.equals("5D")?300000:3600000))return saved.getJSONArray("bars");
  JSONArray b=new JSONObject(text("https://ts-api.cnbc.com/harmony/app/charts/"+range+".json?symbol=GB30Y-GB",null)).getJSONObject("barData").getJSONArray("priceBars");
  CNBC.put(range,obj("bars",b,"fetchedAt",System.currentTimeMillis()));return b;
 }
 // TradingView's GB30Y shows the London session: CNBC's quotes after ~19:00 UTC and before 07:00 UTC are left out.
 // 10/29: TradingView 5.709 / -0.033 = CNBC's last session bars 5.7093 (10/28) and 5.7419 (10/27); CNBC's own previous close
 // (5.7217) and late quote (5.7213) do not match, so they are not used.
 // last London-session value per UTC date (yyyy-MM-dd -> {ms, close}) for the last five days
 static TreeMap<String,double[]> cnbcDays()throws Exception{
  JSONArray b=cnbcBars("5D");TreeMap<String,double[]> days=new TreeMap<>();
  for(int i=0;i<b.length();i++){JSONObject x=b.getJSONObject(i);long ms;try{ms=Long.parseLong(String.valueOf(x.opt("tradeTimeinMills")));}catch(Exception e){continue;}double c=x.optDouble("close",Double.NaN);
   // 2.8.40: the day ends with the 18:30 UTC bar, as on TradingView (10/29: 18:30 5.7079 = TradingView 5.708; the 18:55 print 5.7140 gave 0.00% for +0.23%)
   Instant at=Instant.ofEpochMilli(ms);ZonedDateTime u=at.atZone(ZoneOffset.UTC);int m=u.getHour()*60+u.getMinute();if(!(c>0)||m<420||m>1110)continue;days.put(at.toString().substring(0,10),new double[]{ms,c});}
  return days;
 }
 // 2.8.35: how many minutes Yahoo runs late, from Yahoo's own quote data (exchangeDataDelayedBy, 10/29; PC 3.2.8 reads it live):
 // CME/CBOT/COMEX/NYMEX futures and the ICE dollar index 10, MOVE 20, XSP/VIX/Cboe yields/Tel Aviv 15, Osaka and KRX indices 20,
 // currencies, coins, Nasdaq-100 and S&P 500 indices 0. -1 = not known (shown as plain "지연 시세").
 static int delay(String symbol){String y=yahoo(symbol);if(y==null)y=symbol;
  if(y.endsWith("=F")||y.equals("DX-Y.NYB"))return 10;
  if(y.endsWith("=X")||y.endsWith("-USD")||y.equals("^NDX")||y.equals("^GSPC"))return 0;
  switch(y){case "^MOVE":case "^N225":case "^KS11":case "^KQ11":return 20;case "^XSP":case "^VIX":case "^TNX":case "^FVX":case "^TYX":case "TA35.TA":return 15;}
  return y.startsWith("^")||y.contains(".")?-1:0;}
 static JSONObject cnbcQuote(String s)throws Exception{
  TreeMap<String,double[]> days=cnbcDays();
  if(days.isEmpty())throw new Exception("영국 금리 자료 없음");
  Map.Entry<String,double[]> cur=days.lastEntry(),prev=days.lowerEntry(cur.getKey());
  boolean near=prev!=null&&LocalDate.parse(cur.getKey()).toEpochDay()-LocalDate.parse(prev.getKey()).toEpochDay()<=8;
  return obj("symbol",s,"lastPrice",cur.getValue()[1],"previousClose",near?prev.getValue()[1]:0,"currency","%","source","CNBC");
 }
 // 2.8.40 (PC 3.2.43): the market card's yields from CNBC 5-minute bars, with TradingView's day. The published daily rates and Yahoo's
 // ^TNX were a day apart or measured at another hour (10/30 US10Y -0.74% / JP10Y +0.31% while TradingView showed +0.20% / -2.67%).
 //   ny: US Treasuries close at 17:00 New York, the base is the last print by 17:05 (10/29 US10Y 4.937 = TradingView)
 //   tokyo: JGBs close at 15:30 JST (06:30 UTC); CNBC's later overseas prints are left out, as on TradingView
 //   asia: Korea, the last print of the previous UTC day (KR5Y 3.913, KR10Y 4.100 = TradingView)
 // KR30Y has no CNBC quote and keeps the published rate. The charts keep the published daily bars.
 static String[] live(String s){switch(s){case "US5Y":case "US10Y":case "US30Y":return new String[]{s,"ny"};case "JP5Y":case "JP10Y":case "JP30Y":return new String[]{s,"tokyo"};case "KR5Y":case "KR10Y":return new String[]{s,"asia"};}return null;}
 static final Map<String,JSONObject> LIVE=new HashMap<>();
 static long nyCutoff(long ms){ZonedDateTime ny=Instant.ofEpochMilli(ms).atZone(ZoneId.of("America/New_York")),c=ny.withHour(17).withMinute(0).withSecond(0).withNano(0);if(c.isAfter(ny))c=c.minusDays(1);return c.toInstant().toEpochMilli();}
 static JSONObject liveQuote(String s)throws Exception{
  String[] code=live(s);JSONArray b;
  synchronized(LIVE){JSONObject saved=LIVE.get(code[0]);if(saved==null||System.currentTimeMillis()-saved.optLong("fetchedAt")>60000){saved=obj("bars",new JSONObject(text("https://ts-api.cnbc.com/harmony/app/charts/5D.json?symbol="+code[0],null)).getJSONObject("barData").getJSONArray("priceBars"),"fetchedAt",System.currentTimeMillis());LIVE.put(code[0],saved);}b=saved.getJSONArray("bars");}
  List<double[]> bars=new ArrayList<>();
  for(int i=0;i<b.length();i++){JSONObject x=b.getJSONObject(i);long ms;try{ms=Long.parseLong(String.valueOf(x.opt("tradeTimeinMills")));}catch(Exception e){continue;}double c=x.optDouble("close",Double.NaN);if(c>0)bars.add(new double[]{ms,c});}
  if(bars.isEmpty())throw new Exception("금리 자료 없음");
  double[] last=bars.get(bars.size()-1),prev=null;
  if(code[1].equals("ny")){long cut=nyCutoff((long)last[0])+300000;for(int k=bars.size()-1;k>=0;k--)if(bars.get(k)[0]<=cut){prev=bars.get(k);break;}}
  else if(code[1].equals("tokyo")){
   String today=Instant.ofEpochMilli((long)last[0]).toString().substring(0,10);long cut=Instant.parse(today+"T06:30:00Z").toEpochMilli();
   if(last[0]>cut)for(int k=bars.size()-1;k>=0;k--)if(bars.get(k)[0]<=cut){last=bars.get(k);break;}
   String day=Instant.ofEpochMilli((long)last[0]).toString().substring(0,10);String before=null;
   for(double[] x:bars){String d=Instant.ofEpochMilli((long)x[0]).toString().substring(0,10);if(d.compareTo(day)<0&&(before==null||d.compareTo(before)>0))before=d;}
   if(before!=null){long pc=Instant.parse(before+"T06:30:00Z").toEpochMilli();for(int k=bars.size()-1;k>=0;k--)if(bars.get(k)[0]<=pc){prev=bars.get(k);break;}}}
  else{String day=Instant.ofEpochMilli((long)last[0]).toString().substring(0,10);for(int k=bars.size()-1;k>=0;k--)if(Instant.ofEpochMilli((long)bars.get(k)[0]).toString().substring(0,10).compareTo(day)<0){prev=bars.get(k);break;}}
  return obj("symbol",s,"lastPrice",last[1],"previousClose",prev!=null&&last[0]-prev[0]<=8*864e5?prev[1]:0,"currency","%","source","CNBC");
 }
 static JSONObject cnbcDaily(String s,String interval,int count,long since)throws Exception{
  if(!Arrays.asList("1d","1w","1M").contains(interval))throw new Exception("영국 금리는 일봉·주봉·월봉으로 제공됩니다");
  // 1Y = daily bars for about two years (5Y is weekly). Bars are stamped at midnight New York, and CNBC also keeps Saturday/Sunday
  // bars from after-hours quotes (10/24-10/25) that TradingView does not have, so weekends are dropped.
  // CNBC's daily close (10/28 5.7217) is not TradingView's (5.709): the last five days take the London-session close the quote uses.
  JSONArray b=cnbcBars("1Y");TreeMap<Long,JSONObject> all=new TreeMap<>();TreeMap<String,double[]> days;try{days=cnbcDays();}catch(Exception e){days=new TreeMap<>();}
  for(int i=0;i<b.length();i++){JSONObject x=b.getJSONObject(i);long ms;try{ms=Long.parseLong(String.valueOf(x.opt("tradeTimeinMills")));}catch(Exception e){continue;}
   double o=x.optDouble("open",Double.NaN),h=x.optDouble("high",Double.NaN),l=x.optDouble("low",Double.NaN),c=x.optDouble("close",Double.NaN);if(!(c>0&&o>0&&h>0&&l>0))continue;
   LocalDate day=Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate();if(day.getDayOfWeek().getValue()>5)continue;
   double[] session=days.get(day.toString());if(session!=null)c=session[1];
   long t=day.atStartOfDay(ZoneOffset.UTC).toEpochSecond();all.put(t,obj("time",t,"open",o,"high",Math.max(h,Math.max(o,c)),"low",Math.min(l,Math.min(o,c)),"close",c,"volume",0));}
  if(all.isEmpty())throw new Exception("영국 금리 자료 없음");
  JSONArray out=new JSONArray();List<JSONObject> list=new ArrayList<>(all.values());for(int i=Math.max(0,list.size()-Math.max(count,300));i<list.size();i++)if(list.get(i).getLong("time")>=since)out.put(list.get(i));
  return obj("bars",out,"base","1d","unit","%","source","CNBC");
 }
 static JSONObject quote(String s)throws Exception{JSONArray a=bars(s,"1d",300,0).getJSONArray("bars");JSONObject last=a.getJSONObject(a.length()-1);return obj("symbol",s,"lastPrice",last.getDouble("close"),"previousClose",a.length()>1?a.getJSONObject(a.length()-2).getDouble("close"):0,"currency","%");}
}
