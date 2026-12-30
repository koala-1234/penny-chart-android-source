package com.penny.chart;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * US company earnings straight from SEC EDGAR, fetched by the phone itself (same sources as PC sec-data.cjs).
 * Only the SEC contact e-mail comes from the PC sync. The raw companyfacts file is several MB, so only the tags
 * the judgement reads are kept; assets/judge/sec-financials.mjs turns them into the same values the PC computes.
 */
final class SecData {
    private static final long TTL=6*3600000L,TICKER_TTL=7*86400000L;
    // tag names of PC sec-financials.cjs `tags`
    private static final java.util.Set<String> TAGS=new java.util.HashSet<>(java.util.Arrays.asList(
        "EarningsPerShareDiluted","EarningsPerShareBasic","RevenueFromContractWithCustomerExcludingAssessedTax","RevenueFromContractWithCustomerIncludingAssessedTax","Revenues","SalesRevenueNet","Revenue",
        "NetIncomeLoss","ProfitLoss","GrossProfit","OperatingIncomeLoss","NetCashProvidedByUsedInOperatingActivities","PaymentsToAcquirePropertyPlantAndEquipment","Assets","Liabilities",
        "StockholdersEquity","StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest","Equity","AssetsCurrent","LiabilitiesCurrent","CashAndCashEquivalentsAtCarryingValue","CashCashEquivalentsAndShortTermInvestments",
        "LongTermDebtCurrent","LongTermDebtAndCapitalLeaseObligationsCurrent","LongTermDebtNoncurrent","LongTermDebt","EntityCommonStockSharesOutstanding","CommonStockSharesOutstanding","EntityPublicFloat","RetainedEarningsAccumulatedDeficit"));
    private final File dir; private final PcSync sync;
    private long nextAt=0,cooldown=0;

    SecData(Context context,PcSync sync){dir=new File(context.getNoBackupFilesDir(),"sec-data");dir.mkdirs();this.sync=sync;}

    interface Slim{JSONObject apply(JSONObject raw)throws Exception;}

    synchronized JSONObject company(String symbol)throws Exception{
        String ticker=symbol.toUpperCase(Locale.ROOT);
        if(!ticker.matches("[A-Z][A-Z0-9.\\-]{0,15}"))throw new Exception("미국 종목 티커가 아닙니다");
        String contact=sync.secretValue("sec","contact").trim();
        if(contact.isEmpty())throw new Exception("SEC 연락 이메일이 없습니다");
        JSONObject[] tickers=cached("tickers","https://www.sec.gov/files/company_tickers_exchange.json",TICKER_TTL,contact,raw->{
            JSONArray fields=raw.getJSONArray("fields"),rows=raw.getJSONArray("data");int ci=-1,ti=-1;
            for(int i=0;i<fields.length();i++){if("cik".equals(fields.optString(i)))ci=i;if("ticker".equals(fields.optString(i)))ti=i;}
            if(ci<0||ti<0)throw new Exception("SEC 종목 목록 형식이 바뀌었습니다");
            JSONObject map=new JSONObject();
            for(int i=0;i<rows.length();i++){JSONArray r=rows.getJSONArray(i);String t=r.optString(ti).replace('.','-');if(!map.has(t))map.put(t,r.optLong(ci));}
            return map;});
        long cikNo=tickers[0].optLong(ticker.replace('.','-'),0);
        if(cikNo<=0)throw new Exception(ticker+"은 SEC 목록에 없습니다");
        String cik=String.format(Locale.ROOT,"%010d",cikNo);
        JSONObject[] facts=cached(cik+"-facts","https://data.sec.gov/api/xbrl/companyfacts/CIK"+cik+".json",TTL,contact,raw->{
            JSONObject out=new JSONObject(),all=raw.optJSONObject("facts"),keep=new JSONObject();
            out.put("cik",raw.opt("cik"));out.put("entityName",raw.opt("entityName"));
            for(String ns:new String[]{"us-gaap","ifrs-full","dei"}){
                JSONObject src=all==null?null:all.optJSONObject(ns);if(src==null)continue;JSONObject dst=new JSONObject();
                for(String tag:TAGS){JSONObject f=src.optJSONObject(tag);if(f!=null&&f.has("units"))dst.put(tag,new JSONObject().put("units",f.get("units")));}
                keep.put(ns,dst);
            }
            out.put("facts",keep);return out;});
        JSONObject[] subs=cached(cik+"-submissions","https://data.sec.gov/submissions/CIK"+cik+".json",TTL,contact,raw->{
            JSONObject out=new JSONObject();
            for(String k:new String[]{"cik","name","sic","sicDescription","website","tickers","exchanges"})if(raw.has(k))out.put(k,raw.get(k));
            JSONObject biz=raw.optJSONObject("addresses")==null?null:raw.optJSONObject("addresses").optJSONObject("business");
            if(biz!=null)out.put("addresses",new JSONObject().put("business",new JSONObject().put("stateOrCountry",biz.opt("stateOrCountry")).put("stateOrCountryDescription",biz.opt("stateOrCountryDescription"))));
            JSONObject recent=raw.optJSONObject("filings")==null?null:raw.optJSONObject("filings").optJSONObject("recent");
            JSONArray form=new JSONArray(),date=new JSONArray(),report=new JSONArray();
            if(recent!=null){JSONArray f=recent.optJSONArray("form"),d=recent.optJSONArray("filingDate"),r=recent.optJSONArray("reportDate");
                for(int i=0;f!=null&&i<f.length();i++){String x=f.optString(i);if(!x.matches("10-Q|10-K|20-F|40-F"))continue;form.put(x);date.put(d==null?"":d.optString(i));report.put(r==null?"":r.optString(i));}}
            out.put("filings",new JSONObject().put("recent",new JSONObject().put("form",form).put("filingDate",date).put("reportDate",report)));
            return out;});
        JSONObject res=new JSONObject();
        res.put("symbol",ticker);res.put("cik",cik);res.put("facts",facts[0]);res.put("submissions",subs[0]);
        res.put("fetchedAt",Math.min(facts[1].optLong("fetchedAt"),subs[1].optLong("fetchedAt")));
        boolean stale=tickers[1].optBoolean("stale")||facts[1].optBoolean("stale")||subs[1].optBoolean("stale");res.put("stale",stale);
        String err=facts[1].optString("error",subs[1].optString("error",""));if(!err.isEmpty())res.put("error",err);
        return res;
    }

    /** [data, meta{fetchedAt,stale,error}] — the slim copy on disk is reused for `ttl`; a failed refresh falls back to it. */
    private JSONObject[] cached(String key,String url,long ttl,String contact,Slim slim)throws Exception{
        File file=new File(dir,key+".json.gz");JSONObject saved=null;
        if(file.isFile())try(InputStream in=new GZIPInputStream(new FileInputStream(file))){saved=new JSONObject(new String(MainActivity.readBounded(in,32*1024*1024),StandardCharsets.UTF_8));}catch(Exception ignored){}
        long now=System.currentTimeMillis();
        if(saved!=null&&now-saved.optLong("fetchedAt")<ttl)return new JSONObject[]{saved.getJSONObject("data"),new JSONObject().put("fetchedAt",saved.optLong("fetchedAt"))};
        try{
            JSONObject data=slim.apply(new JSONObject(get(url,contact))),out=new JSONObject().put("fetchedAt",now).put("data",data);
            File tmp=new File(dir,key+".tmp");
            try(OutputStream o=new GZIPOutputStream(new FileOutputStream(tmp))){o.write(out.toString().getBytes(StandardCharsets.UTF_8));}
            if(!tmp.renameTo(file)){file.delete();tmp.renameTo(file);}
            return new JSONObject[]{data,new JSONObject().put("fetchedAt",now)};
        }catch(Exception e){
            if(saved!=null)return new JSONObject[]{saved.getJSONObject("data"),new JSONObject().put("fetchedAt",saved.optLong("fetchedAt")).put("stale",true).put("error",String.valueOf(e.getMessage()))};
            throw e;
        }
    }

    // SEC asks for a contact in the User-Agent and at most 10 requests/second; this stays under 3, like the PC.
    private String get(String url,String contact)throws Exception{
        long now=System.currentTimeMillis();
        if(now<cooldown)throw new Exception("SEC가 잠시 요청을 막았습니다. 몇 분 뒤 다시 시도합니다");
        if(nextAt>now)Thread.sleep(nextAt-now);nextAt=System.currentTimeMillis()+350;
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        try{
            c.setConnectTimeout(15000);c.setReadTimeout(25000);c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent","PennyChart/"+BuildConfig.VERSION_NAME+" "+contact);c.setRequestProperty("Accept","application/json");
            int code=c.getResponseCode();
            if(code!=200){if(code==403||code==429)cooldown=System.currentTimeMillis()+300000;throw new Exception("SEC HTTP "+code);}
            try(InputStream in=c.getInputStream()){return new String(MainActivity.readBounded(in,96*1024*1024),StandardCharsets.UTF_8);}
        }finally{c.disconnect();}
    }
}
