package com.penny.chart;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.InputStream;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.concurrent.*;
import java.util.*;
import javax.net.ssl.*;

/**
 * Stock candles and quotes straight from the broker data APIs, using the API keys that came over from the PC.
 * Keys are read natively and never reach the WebView. Alpaca serves US tickers, Toss serves Korean codes (and US as a fallback).
 * Toss only has 1-minute and daily candles, so the page aggregates those into the other intervals.
 */
final class StockData {
    interface Keys { String get(String group, String field); }
    private final Keys keys;
    private String alpacaBase = "https://data.alpaca.markets", tossBase = "https://openapi.tossinvest.com";
    private boolean overridden;
    private String tossToken = "", tossTokenFor = "";
    private long tossExpires;

    StockData(Keys keys) { this.keys = keys; }

    // ------------------------------------------------------------------------------------------------ free sources (no key)
    // Naver Finance and Yahoo Finance: public, unofficial endpoints. Naver: Korean daily/weekly/monthly (since 2000) and 1-minute candles of about the last
    // 7 sessions, US daily/weekly/monthly (no US minute candles -> Yahoo). Yahoo: 1m for 7 days, 5m/15m 60 days, 1h 2 years, daily since listing.
    private volatile String mixKr = "auto", mixUs = "auto";
    private static final String BROWSER = "Mozilla/5.0";
    private static final List<String> FREE_HOSTS = Arrays.asList("query1.finance.yahoo.com", "m.stock.naver.com");
    private final Map<String, String> yahooKr = new ConcurrentHashMap<>();

    private volatile boolean wifi;

    void setWifi(boolean value){wifi=value;}
    void setMix(String kr, String us) {
        mixKr = Arrays.asList("auto","free","toss").contains(kr) ? kr : "auto";
        mixUs = Arrays.asList("auto","free","toss","alpaca","combo").contains(us) ? us : "auto";
    }
    private List<String> routes(boolean kr, boolean quote) { return routes(kr, quote, false); }
    // 2.8.63: bulk = the background chart download. It never uses Toss: walking hundreds of symbols (up to 14 candle pages each) used up
    // the key's rate limit, and the chart on screen then fell back to Yahoo (20 minutes late) with "토스 요청 한도 초과".
    private List<String> routes(boolean kr, boolean quote, boolean bulk) {
        String choice=kr?mixKr:mixUs; List<String> out=new ArrayList<>();
        boolean toss=hasToss()&&wifi&&!bulk;
        if(!choice.equals("free")) {
            if(kr) {if(toss)out.add("toss");}
            else {
                boolean tossFirst=quote&&!choice.equals("alpaca") || choice.equals("toss");
                if(tossFirst&&toss)out.add("toss");
                if(hasAlpaca())out.add("alpaca");
                if(!tossFirst&&toss)out.add("toss");
            }
        }
        out.add("yahoo");return out;
    }
    private final Map<String,Long> retries=new ConcurrentHashMap<>();
    private boolean ready(String key){return System.currentTimeMillis()>=retries.getOrDefault(key,0L);}
    private void failed(String key){retries.put(key,System.currentTimeMillis()+60000);}
    // 2.8.63: why the last Toss / Alpaca chart read for a symbol failed (message only, never a key), handed to the page as sourceError
    private final Map<String, String> sourceErrors = new ConcurrentHashMap<>();
    private JSONObject noteSource(JSONObject r, String symbol) { try { String e = sourceErrors.get(symbol); if (e != null && !r.optString("source").equals("toss") && !r.optString("source").equals("alpaca")) r.put("sourceError", e); } catch (Exception ignored) {} return r; }
    private String freeText(String url, String charset) throws Exception {
        URL u = new URL(url);
        if (!"https".equals(u.getProtocol()) || !FREE_HOSTS.contains(u.getHost())) throw new Exception("허용되지 않은 시세 주소");
        HttpsURLConnection c = (HttpsURLConnection) u.openConnection();
        c.setInstanceFollowRedirects(false); c.setConnectTimeout(12000); c.setReadTimeout(20000); c.setRequestMethod("GET");
        c.setRequestProperty("Accept", "application/json,text/plain,*/*"); c.setRequestProperty("User-Agent", BROWSER); c.setRequestProperty("Accept-Language", "ko-KR,ko;q=0.9,en;q=0.8");
        try {
            int code = c.getResponseCode();
            if (code == 404 || code == 409) throw new Exception("시세 제공처에 이 종목이 없습니다");
            if (code == 429) throw new Exception("시세 제공처 요청 한도 초과 · 잠시 후 다시 시도해주세요");
            if (code != 200) throw new Exception("시세 제공처 응답 " + code);
            try (InputStream in = c.getInputStream()) { return new String(MainActivity.readBounded(in, 12 * 1024 * 1024), charset); }
        } finally { c.disconnect(); }
    }
    private JSONArray freeArray(String url) throws Exception { return new JSONArray(freeText(url, "UTF-8")); }
    private JSONObject freeObject(String url) throws Exception { return new JSONObject(freeText(url, "UTF-8")); }

    private static long midnight(String yyyyMmDd, String zone) { return LocalDate.parse(yyyyMmDd.substring(0, 4) + "-" + yyyyMmDd.substring(4, 6) + "-" + yyyyMmDd.substring(6, 8)).atStartOfDay(ZoneId.of(zone)).toEpochSecond(); }
    private static final String KST = "Asia/Seoul", NY = "America/New_York";

    private static boolean valid(double o, double h, double l, double c) { return !Double.isNaN(o) && !Double.isNaN(h) && !Double.isNaN(l) && !Double.isNaN(c) && c > 0 && o > 0 && h >= Math.max(o, c) - 1e-9 && l <= Math.min(o, c) + 1e-9; }
    private static JSONObject finish(TreeMap<Long, JSONObject> all, String base, String source, String empty) throws Exception {
        if (all.isEmpty()) throw new Exception(empty);
        JSONArray out = new JSONArray(); for (JSONObject b : all.values()) out.put(b);
        return object("bars", out, "base", base, "source", source);
    }

    private String yahooSymbol(String symbol, boolean kr) throws Exception {
        if (symbol.equals("KOSPI")) return "^KS11"; if (symbol.equals("KOSDAQ")) return "^KQ11";
        String mapped = MacroData.yahoo(symbol); if (mapped != null) return mapped;
        if (!kr) return symbol.replace('.', '-');
        String hit = yahooKr.get(symbol); if (hit != null) return hit;
        for (String suffix : new String[]{".KS", ".KQ"}) {
            try { JSONObject r = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + symbol + suffix + "?interval=1d&range=5d"); JSONArray res = r.getJSONObject("chart").optJSONArray("result"); if (res != null && res.length() > 0 && res.getJSONObject(0).optJSONArray("timestamp") != null) { yahooKr.put(symbol, symbol + suffix); return symbol + suffix; } } catch (Exception ignored) { }
        }
        throw new Exception("야후에서 이 국내 종목을 찾지 못했습니다");
    }
    private JSONObject yahooBars(String symbol, String interval, boolean kr, long since) throws Exception {return yahooBars(symbol,interval,kr,since,false);}
    private JSONObject yahooBars(String symbol, String interval, boolean kr, long since, boolean adjusted) throws Exception {
        String iv, range, base;
        switch (interval) {
            case "1m": iv = "1m"; range = "7d"; base = "raw"; break;
            case "5m": iv = "5m"; range = "60d"; base = "raw"; break;
            case "15m": iv = "15m"; range = "60d"; base = "raw"; break;
            case "1h": iv = "60m"; range = "2y"; base = "raw"; break;
            case "4h": iv = "60m"; range = "2y"; base = "1h"; break;
            case "1w": iv = "1wk"; range = ""; base = "raw"; break;
            case "1M": iv = "1mo"; range = ""; base = "raw"; break;
            default: iv = "1d"; range = ""; base = "raw";
        }
        String ys = yahooSymbol(symbol, kr);
        long now = System.currentTimeMillis() / 1000;
        // 2.8.45: an update (since > 0) asks Yahoo only for the days after the saved candles, not the whole history again.
        // Yahoo keeps intraday candles for a limited window, so an older start falls back to that window.
        long window = range.equals("7d") ? 7L * 86400 : range.equals("60d") ? 60L * 86400 : range.equals("2y") ? 730L * 86400 : Long.MAX_VALUE;
        long from = since > 0 ? since - 3L * 86400 : 0;
        String span = adjusted ? "&period1=" + (now - 1000L * 86400) + "&period2=" + now
            : since > 0 && now - from < window - 86400 ? "&period1=" + from + "&period2=" + now
            : range.isEmpty() ? "&period1=0&period2=" + now : "&range=" + range;
        JSONObject r = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + enc(ys) + "?interval=" + iv + (!kr && iv.endsWith("m") ? "&includePrePost=true" : "") + span + "&includePrePost=false&includeAdjustedClose=true");
        JSONArray res = r.getJSONObject("chart").optJSONArray("result");
        if (res == null || res.length() == 0 || res.getJSONObject(0).optJSONArray("timestamp") == null) {
            if (since > 0 && res != null && res.length() > 0) return object("bars", new JSONArray(), "base", base, "source", "yahoo"); // nothing new since the saved candles
            throw new Exception("야후에 이 종목의 봉이 없습니다");
        }
        JSONObject first = res.getJSONObject(0); JSONArray ts = first.getJSONArray("timestamp"); JSONObject q = first.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0);
        JSONArray op = q.optJSONArray("open"), hi = q.optJSONArray("high"), lo = q.optJSONArray("low"), cl = q.optJSONArray("close"), vo = q.optJSONArray("volume");
        JSONArray adjustedRows=first.getJSONObject("indicators").optJSONArray("adjclose");
        JSONArray adjustedClose=adjustedRows!=null&&adjustedRows.length()>0?adjustedRows.getJSONObject(0).optJSONArray("adjclose"):null;
        boolean daily = interval.equals("1d") || interval.equals("1w") || interval.equals("1M");
        String zone = kr ? KST : NY; TreeMap<Long, JSONObject> all = new TreeMap<>();
        for (int i = 0; i < ts.length(); i++) {
            if (op == null || op.isNull(i) || hi.isNull(i) || lo.isNull(i) || cl.isNull(i)) continue;
            double o = op.getDouble(i), h = hi.getDouble(i), l = lo.getDouble(i), c = cl.getDouble(i);
            if(adjusted){
                if(adjustedClose==null||adjustedClose.isNull(i)||c<=0)continue;
                double ratio=adjustedClose.getDouble(i)/c;if(!Double.isFinite(ratio)||ratio<=0)continue;
                o*=ratio;h*=ratio;l*=ratio;c*=ratio;
            }
            long t = ts.getLong(i);
            // 2.8.65: Yahoo's 1wk / 1mo answer ends with an extra row stamped with the last trading day (the week of 11-30 came back as
            // 11-30 (the week) and 12-04 (that day only)). Every row is put on its week (Monday) / month (1st) and the first one, the real
            // week or month, is kept, so a single day no longer becomes a "week" of its own after the real one.
            if (daily) { java.time.LocalDate day = Instant.ofEpochSecond(t).atZone(ZoneId.of(zone)).toLocalDate();
                if (interval.equals("1w")) day = day.with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY));
                else if (interval.equals("1M")) day = day.withDayOfMonth(1);
                t = day.atStartOfDay(ZoneId.of(zone)).toEpochSecond(); }
            else if (iv.equals("1m") || iv.equals("5m") || iv.equals("15m")) t -= Math.floorMod(t, iv.equals("1m") ? 60L : iv.equals("5m") ? 300L : 900L);   // 2.8.46: Yahoo stamps the unfinished candle with its last trade (13:22:29)
            if (since > 0 && t < since) continue;
            if (valid(o, h, l, c) && !(all.containsKey(t) && (interval.equals("1w") || interval.equals("1M")))) all.put(t, object("time", t, "open", o, "high", h, "low", l, "close", c, "volume", vo == null || vo.isNull(i) ? 0 : vo.optDouble(i, 0)));
        }
        if (all.isEmpty() && since > 0) return object("bars", new JSONArray(), "base", base, "source", "yahoo");
        return finish(all, base, "yahoo", "야후에 이 종목의 봉이 없습니다");
    }

    /** Free candles. Naver has no US minute candles, so those come from Yahoo; the result says which source answered. */
    JSONObject freeBars(String source, String symbol, String interval, int want, long since) throws Exception {
        boolean kr = korean(symbol), minute = !(interval.equals("1d") || interval.equals("1w") || interval.equals("1M"));
        JSONObject r = yahooBars(symbol, interval, kr, since);
        JSONArray bars = r.getJSONArray("bars"), cut = new JSONArray();
        int from = Math.max(0, bars.length() - Math.max(want, 100) * (r.optString("base").equals("1m") ? 8 : 1));
        for (int i = from; i < bars.length(); i++) { JSONObject b = bars.getJSONObject(i); if (since > 0 && b.getLong("time") < since) continue; cut.put(b); }
        r.put("bars", cut); boolean yahoo = r.optString("source").equals("yahoo"); int late = !yahoo ? 0 : kr ? 20 : MacroData.delay(symbol);
        r.put("delay", late); r.put("live", yahoo && late == 0);   // Yahoo shows Korean prices 20 minutes late; Yahoo-US stocks, coins and FX are live; macro items: MacroData.delay
        return r;
    }

    // Change % baseline (previous close), the same whichever quote source answered:
    //   US and Yahoo macros (VIX, futures …): the close of the Yahoo daily bar right before Yahoo's own latest session.
    //   Korean codes: the KRX official base price = Naver price - Naver change. Failing that the Yahoo .KS/.KQ bar (KRX close).
    //   Toss Korean prices and candles carry the Nextrade (NXT, until 20:00) price, Alpaca's prevDailyBar is IEX only, and
    //   Yahoo's chartPreviousClose with range=5d is the close five sessions back, so none of those are used.
    // No verified value → 0, the page shows — instead of a wrong %.
    // Outside regular hours a stock row shows the last regular session like TradingView and Naver: Toss's US day-market /
    // after-hours and Korean NXT prices would otherwise be measured against the close before (SOXL 10/28: 107.35 +6.20%, not 97.49).
    private static final class Base {
        final double close, last; final String day; final boolean open; final long at; String prevDay = "";
        Base(double close, String day) { this(close, day, 0, true); }
        Base(double close, String day, double last, boolean open) { this.close = close; this.day = day; this.last = last; this.open = open; this.at = System.currentTimeMillis(); }
    }
    private final Map<String, Base> bases = new ConcurrentHashMap<>();
    private static String zoneOf(String symbol) { return korean(symbol) ? KST : NY; }
    /** {close, session day} from a Yahoo chart result, or null. Only the session right before counts: an empty close there is never replaced by an older one. */
    private static Base yahooBase(JSONObject result) {
        JSONObject meta = result.optJSONObject("meta"); JSONArray t = result.optJSONArray("timestamp");
        JSONArray q = result.optJSONObject("indicators") == null ? null : result.optJSONObject("indicators").optJSONArray("quote");
        JSONArray c = q == null || q.length() == 0 ? null : q.optJSONObject(0).optJSONArray("close");
        if (meta == null || t == null || c == null || !meta.has("regularMarketTime")) return null;
        // futures trade from the evening before (18:00 New York): by UTC date the session after 20:00 New York is already the next day,
        // so the base is the day before's settlement as TradingView shows (by New York date it would be one day older)
        boolean future = meta.optString("symbol").endsWith("=F");
        long offset = future ? 0 : meta.optLong("gmtoffset", 0);
        LocalDate session = LocalDate.ofEpochDay(Math.floorDiv(meta.optLong("regularMarketTime") + offset, 86400));
        for (int i = t.length() - 1; i >= 0; i--) {
            LocalDate d = LocalDate.ofEpochDay(Math.floorDiv(t.optLong(i) + offset, 86400));
            if (!d.isBefore(session)) continue;
            double close = c.isNull(i) ? Double.NaN : c.optDouble(i, Double.NaN);
            if (!Double.isFinite(close) || close <= 0 || session.toEpochDay() - d.toEpochDay() > 8) return null;
            JSONObject regular = meta.optJSONObject("currentTradingPeriod") == null ? null : meta.optJSONObject("currentTradingPeriod").optJSONObject("regular");
            long now = System.currentTimeMillis() / 1000;
            boolean open = regular == null || (now >= regular.optLong("start") && now < regular.optLong("end"));
            Base b = new Base(close, session.toString(), meta.optDouble("regularMarketPrice", 0), open); b.prevDay = d.toString(); return b;
        }
        return null;
    }
    private Base naverBase(String symbol) {
        try {
            JSONObject j = freeObject("https://m.stock.naver.com/api/stock/" + enc(symbol) + "/basic");
            double price = Double.parseDouble(j.optString("closePrice").replace(",", "")), change = Double.parseDouble(j.optString("compareToPreviousClosePrice").replace(",", ""));
            String day = j.optString("localTradedAt"); if (day.length() < 10 || !(price > 0) || !(price - change > 0)) return null;
            return new Base(price - change, day.substring(0, 10), price, "OPEN".equals(j.optString("marketStatus")));
        } catch (Exception e) { return null; }
    }
    private Base yahooBase(String symbol) {
        try { String ys = yahooSymbol(symbol, korean(symbol)); JSONObject r = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + enc(ys) + "?interval=1d&range=1mo").getJSONObject("chart").getJSONArray("result").getJSONObject(0); return checked(ys, yahooBase(r), r.getJSONObject("meta").optLong("regularMarketTime")); }
        catch (Exception e) { return null; }
    }
    /** Yahoo's futures daily bar is sometimes wrong (Brent BZ=F 10/28: 115.32 against ~111.6 at settlement, natural gas 2.817 against ~3.02):
     *  the close is kept only when the last hourly bar of that day (UTC, up to 21h) agrees within 2%. */
    private Base futuresChecked(String ys, Base b) {
        if (b == null || !ys.endsWith("=F") || b.prevDay.isEmpty()) return b;
        try {
            JSONObject r = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + enc(ys) + "?interval=60m&range=5d").getJSONObject("chart").getJSONArray("result").getJSONObject(0);
            JSONArray t = r.optJSONArray("timestamp"); JSONArray c = r.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).optJSONArray("close");
            for (int i = t == null || c == null ? -1 : t.length() - 1; i >= 0; i--) {
                String at = Instant.ofEpochSecond(t.optLong(i)).toString();
                if (!at.startsWith(b.prevDay) || at.substring(11, 13).compareTo("21") > 0 || c.isNull(i)) continue;
                double last = c.optDouble(i, Double.NaN);
                return Double.isFinite(last) && Math.abs(b.close / last - 1) <= 0.02 ? b : null;
            }
        } catch (Exception ignored) { }
        return null;
    }
    /** TradingView's GOLD/SILVER (TVC) close their day at 17:00 New York, not at the COMEX settlement, and crypto at 00:00 UTC
     *  (PC 3.2.6). SILVER 10/29: settlement 53.457 gave -0.43%, TradingView -1.50% from 53.979; the last trade before 17:00 NY
     *  (54.04) gives -1.49%. BTC: TradingView 81,249.31, Yahoo's hourly close before 00:00 UTC 81,246.97 (its daily bar was empty).
     *  Other futures keep the settlement with the hourly check. */
    /** 2.8.40 (PC 3.2.43): futures are measured from the exchange settlement, as on TradingView (CL1!, HG1!, BRN1! …). Yahoo's
     *  chartPreviousClose of a one-day chart is that settlement: 10/30 HG 6.6025, BZ 110.8 equal TradingView, while the daily bar's close
     *  (HG 6.581) is a later trade and Brent's daily bar was wrong (shown as —). */
    private Base settlement(String ys, Base b) {
        try {
            double v = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + enc(ys) + "?interval=1d&range=1d").getJSONObject("chart").getJSONArray("result").getJSONObject(0).getJSONObject("meta").optDouble("chartPreviousClose", Double.NaN);
            if (Double.isFinite(v) && v > 0) return b == null ? new Base(v, "") : new Base(v, b.day, b.last, b.open);
        } catch (Exception ignored) { }
        return futuresChecked(ys, b);
    }
    /** at = Yahoo's regularMarketTime (seconds): the day boundary is taken from the last quote, so a weekend still measures Friday.
     *  2.8.40 (PC 3.2.43): currencies (=X) turn their day at 17:00 New York and TradingView's base is the close of the hour that starts
     *  then (10/30 USDTWD 32.504, USDKRW 1339.03; Yahoo's daily TWD=X bar closed at 32.383 in the Taipei session: +0.61% for +0.24%).
     *  The dollar index: the close of the 18:00 New York hour (10/30 101.853 = TradingView; Yahoo's daily bar 102.04). */
    private Base checked(String ys, Base b, long at) {
        boolean metal = ys.equals("GC=F") || ys.equals("SI=F"), crypto = ys.endsWith("-USD"), fx = ys.endsWith("=X"), dxy = ys.equals("DX-Y.NYB");
        if (!metal && !crypto && !fx && !dxy) return ys.endsWith("=F") ? settlement(ys, b) : futuresChecked(ys, b);
        long cut;
        if (crypto) cut = Math.floorDiv(System.currentTimeMillis() / 1000, 86400) * 86400;
        else {
            ZonedDateTime ny = at > 0 ? Instant.ofEpochSecond(at).atZone(ZoneId.of(NY)) : ZonedDateTime.now(ZoneId.of(NY)), c = ny.withHour(metal ? 17 : fx ? 18 : 19).withMinute(0).withSecond(0).withNano(0);
            if (c.isAfter(ny)) c = c.minusDays(1); cut = c.toEpochSecond();
        }
        try {
            JSONObject r = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + enc(ys) + "?interval=60m&range=5d").getJSONObject("chart").getJSONArray("result").getJSONObject(0);
            JSONArray t = r.optJSONArray("timestamp"); JSONArray c = r.getJSONObject("indicators").getJSONArray("quote").getJSONObject(0).optJSONArray("close");
            for (int i = t == null || c == null ? -1 : t.length() - 1; i >= 0; i--) {
                long end = t.optLong(i) + 3600; if (end > cut) continue; if (cut - end > 4 * 86400) break;
                double close = c.isNull(i) ? Double.NaN : c.optDouble(i, Double.NaN); if (!Double.isFinite(close) || close <= 0) continue;
                return b == null ? new Base(close, "") : new Base(close, b.day, b.last, b.open);
            }
        } catch (Exception ignored) { }
        return null;
    }
    /** Asked again after 3 minutes (the open / closed state changes with the session). */
    Base session(String symbol) {
        Base hit = bases.get(symbol);
        // 2.8.48: a base is kept 3 minutes, but a failed lookup (no close) only 15 seconds — one slow or refused Yahoo answer used to leave the change as "—" for 3 minutes
        if (hit != null && System.currentTimeMillis() - hit.at < (hit.close > 0 ? 180000 : 15000)) return hit;
        Base got = symbol.matches("\\d[0-9A-Z]{5}") ? naverBase(symbol) : null;
        if (got == null) got = yahooBase(symbol);
        bases.put(symbol, got != null ? got : new Base(0, ""));
        return got;
    }

    private JSONArray freeQuotes(String source, List<String> symbols) throws Exception {
        JSONArray rows = new JSONArray();
        List<String> kr = new ArrayList<>(), other = new ArrayList<>();
        for (String s : symbols) (korean(s) ? kr : other).add(s);
        List<String> rest = new ArrayList<>(kr); rest.addAll(other);
        if (!rest.isEmpty()) {
            ExecutorService pool = Executors.newFixedThreadPool(6); List<Future<JSONObject>> jobs = new ArrayList<>();
            for (String s : rest) jobs.add(pool.submit(() -> {
                boolean isKr = korean(s);
                JSONObject result = freeObject("https://query1.finance.yahoo.com/v8/finance/chart/" + enc(yahooSymbol(s, isKr)) + "?interval=1d&range=1mo").getJSONObject("chart").getJSONArray("result").getJSONObject(0), meta = result.getJSONObject("meta");
                // the base comes from these same daily bars (Korean codes still prefer Naver's KRX base price in quotes())
                Base base = checked(meta.optString("symbol"), yahooBase(result), meta.optLong("regularMarketTime")); if (base != null && !s.matches("\\d[0-9A-Z]{5}")) bases.put(s, base);
                return object("symbol", s, "lastPrice", meta.getDouble("regularMarketPrice"), "previousClose", base == null ? 0 : base.close, "currency", meta.optString("currency", isKr ? "KRW" : "USD"));
            }));
            Exception last = null;
            for (Future<JSONObject> f : jobs) { try { rows.put(f.get(25, TimeUnit.SECONDS)); } catch (Exception e) { last = e; } }
            pool.shutdownNow();
            if (rows.length() == 0 && last != null) throw last;
        }
        return rows;
    }

    /** Debug builds only: point both services at a local test server so the success path can be exercised without real keys. */
    void debugBases(String alpaca, String toss) { if (!BuildConfig.DEBUG) return; alpacaBase = alpaca; tossBase = toss; overridden = true; tossToken = ""; }

    private static boolean korean(String symbol) { return symbol.matches("\\d[0-9A-Z]{5}") || symbol.equals("KOSPI") || symbol.equals("KOSDAQ"); }
    boolean hasAlpaca() { return !keys.get("alpaca", "keyId").isEmpty() && !keys.get("alpaca", "secret").isEmpty(); }
    boolean hasToss() { return !keys.get("toss", "clientId").isEmpty() && !keys.get("toss", "clientSecret").isEmpty(); }

    private static JSONObject object(Object... pairs) { JSONObject v = new JSONObject(); try { for (int i = 0; i < pairs.length; i += 2) v.put((String) pairs[i], pairs[i + 1]); } catch (Exception ignored) {} return v; }

    // ------------------------------------------------------------------------------------------------ HTTP
    private SSLSocketFactory trustAll() throws Exception {
        TrustManager[] all = {new X509TrustManager() {
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            public void checkClientTrusted(X509Certificate[] c, String a) {}
            public void checkServerTrusted(X509Certificate[] c, String a) {}
        }};
        SSLContext ssl = SSLContext.getInstance("TLS"); ssl.init(null, all, new SecureRandom()); return ssl.getSocketFactory();
    }
    private JSONObject http(String method, String url, Map<String, String> headers, String body, String service) throws Exception {
        URL u = new URL(url);
        if (!"https".equals(u.getProtocol()) || u.getUserInfo() != null) throw new Exception("허용되지 않은 시세 주소");
        if (!overridden && !(u.getHost().equals("data.alpaca.markets") || u.getHost().equals("openapi.tossinvest.com"))) throw new Exception("허용되지 않은 시세 주소");
        HttpsURLConnection c = (HttpsURLConnection) u.openConnection();
        if (overridden) { c.setSSLSocketFactory(trustAll()); c.setHostnameVerifier((h, s) -> true); }
        c.setInstanceFollowRedirects(false); c.setConnectTimeout(12000); c.setReadTimeout(20000); c.setRequestMethod(method);
        c.setRequestProperty("Accept", "application/json"); c.setRequestProperty("User-Agent", "PennyChartAndroid/2.6.0");
        if (headers != null) for (Map.Entry<String, String> h : headers.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
        try {
            if (body != null) { c.setDoOutput(true); byte[] data = body.getBytes(StandardCharsets.UTF_8); c.setFixedLengthStreamingMode(data.length); try (java.io.OutputStream out = c.getOutputStream()) { out.write(data); } }
            int code = c.getResponseCode();
            if (code != 200) {
                String detail = ""; try { detail = new JSONObject(new String(MainActivity.readBounded(c.getErrorStream(), 65536), StandardCharsets.UTF_8)).optString("message", ""); } catch (Exception ignored) {}
                if (code == 401 || code == 403) throw new Exception(service + " API 키가 거절되었습니다 (" + code + ")" + (detail.isEmpty() ? "" : " · " + detail) + (service.equals("토스") ? " · 등록한 IP(집) 밖이면 막힙니다" : ""));
                if (code == 429) throw new Exception(service + " 요청 한도 초과 · 잠시 후 다시 시도해주세요");
                throw new Exception(service + " 응답 " + code + (detail.isEmpty() ? "" : " · " + detail));
            }
            try (InputStream in = c.getInputStream()) { return new JSONObject(new String(MainActivity.readBounded(in, 8 * 1024 * 1024), StandardCharsets.UTF_8)); }
        } finally { c.disconnect(); }
    }

    // ------------------------------------------------------------------------------------------------ Alpaca
    private Map<String, String> alpacaHeaders() { Map<String, String> h = new HashMap<>(); h.put("APCA-API-KEY-ID", keys.get("alpaca", "keyId")); h.put("APCA-API-SECRET-KEY", keys.get("alpaca", "secret")); return h; }
    private static String enc(String s) throws Exception { return URLEncoder.encode(s, "UTF-8"); }

    private JSONObject alpacaBars(String symbol, String interval, int want, long since) throws Exception {
        String tf; long days;
        switch (interval) {
            case "1m": tf = "1Min"; days = 30; break;
            case "5m": tf = "5Min"; days = 120; break;
            case "15m": tf = "15Min"; days = 400; break;
            case "1h": tf = "1Hour"; days = 1100; break;
            case "4h": tf = "4Hour"; days = 2000; break;
            case "1w": tf = "1Week"; days = 7300; break;
            case "1M": tf = "1Month"; days = 14600; break;
            default: tf = "1Day"; days = 3650;
        }
        String start = since > 0 ? Instant.ofEpochSecond(since).toString() : Instant.now().minusSeconds(days * 86400L).toString();
        JSONArray out = new JSONArray(); String token = null; int pages = 0;
        do {
            String url = alpacaBase + "/v2/stocks/" + enc(symbol) + "/bars?timeframe=" + tf + "&start=" + enc(start) + "&limit=" + Math.min(1000, Math.max(100, want - out.length())) + "&sort=desc&adjustment=split&feed=iex" + (token == null ? "" : "&page_token=" + enc(token));
            JSONObject r = http("GET", url, alpacaHeaders(), null, "Alpaca");
            JSONArray raw = r.optJSONArray("bars");
            if (raw != null) for (int i = 0; i < raw.length(); i++) {
                JSONObject b = raw.getJSONObject(i);
                out.put(object("time", Instant.parse(b.getString("t")).getEpochSecond(), "open", b.getDouble("o"), "high", b.getDouble("h"), "low", b.getDouble("l"), "close", b.getDouble("c"), "volume", b.optDouble("v", 0)));
            }
            token = r.isNull("next_page_token") ? null : r.optString("next_page_token", null);
            pages++;
        } while (token != null && !token.isEmpty() && out.length() < want && pages < 8);
        if (out.length() == 0) { if (since > 0) return object("bars", out, "base", "raw", "source", "alpaca"); throw new Exception("Alpaca에 이 종목의 봉이 없습니다 (무료 계정은 IEX 거래소 종목·시간만 제공)"); }
        JSONArray asc = new JSONArray(); for (int i = out.length() - 1; i >= 0; i--) asc.put(out.get(i));
        return object("bars", asc, "base", "raw", "source", "alpaca");
    }

    // ------------------------------------------------------------------------------------------------ Toss
    private String tossToken() throws Exception {
        String id = keys.get("toss", "clientId"), secret = keys.get("toss", "clientSecret"), who = id + ":" + secret.hashCode();
        if (!tossToken.isEmpty() && who.equals(tossTokenFor) && System.currentTimeMillis() < tossExpires - 60000) return tossToken;
        Map<String, String> h = new HashMap<>(); h.put("Content-Type", "application/x-www-form-urlencoded");
        JSONObject r = http("POST", tossBase + "/oauth2/token", h, "grant_type=client_credentials&client_id=" + enc(id) + "&client_secret=" + enc(secret), "토스");
        String token = r.optString("access_token", ""); if (token.isEmpty()) throw new Exception("토스 토큰 발급 실패");
        tossToken = token; tossTokenFor = who; tossExpires = System.currentTimeMillis() + r.optLong("expires_in", 3600) * 1000; return token;
    }
    // 2.8.45: Toss keeps one token per key. While the paired PC answers, its market reads go through the PC (which holds the token),
    // so this phone does not issue its own and knock the PC's out. PC away / no answer: direct, and the PC is skipped for 2 minutes.
    interface TossProxy { JSONObject get(String path) throws Exception; }
    volatile TossProxy tossProxy;
    // 2.8.63: one Toss token per key. A phone linked to a PC (LAN or relay) that cannot reach the PC on the same Wi-Fi does not issue its own
    // token (that knocked the PC's out and the PC took it back: 401 both ways) unless the user chose "이 폰에서 토스 쓰기" in Settings.
    // A 401 right after a reissue is not answered with another reissue for 10 minutes.
    // 2.8.66: the token is handed over by use instead. PC 4.0.11+ waits when the phone takes it and takes it back only when the
    // user works on the PC; the phone does the same: a 401 on a live token = the PC took it, so no reissue (tossYielded) until the user
    // opens or touches this app (tossReclaim). The background download job (background=true) never takes it from a paired PC.
    // tossHere (the 2.8.63 setting) is no longer read.
    volatile java.util.function.BooleanSupplier pcLinked;
    volatile boolean tossHere, tossYielded, background;
    static final String TOSS_PC_BUSY = "PC가 토스 사용 중";
    // 2.8.68: "열면 자꾸 지연된 시세". After the user worked on the PC, the PC holds a new token and the phone's cached one is dead
    // but not expired. Opening the app (tossReclaim) only cleared tossYielded, so the first read sent the dead token, got 401 and, the token
    // looking live, yielded again: the phone fell back to Yahoo. A 401 within RECLAIM_MS of an open / touch now means "take it": reissue at once.
    static final long RECLAIM_MS = 30000;
    private volatile long reclaimAt = 0;
    // 2.8.69: the 401 rules as one pure function so they can be unit tested. Behaviour is unchanged.
    static final int T401_USE_NEWER = 0, T401_YIELD = 1, T401_PAUSE = 2, T401_REISSUE = 3, T401_TAKE = 4;
    static int on401(boolean haveNewer, boolean haveToken, long now, long expires, boolean background, long reclaimAt, long lastReissue) {
        if (haveNewer) return T401_USE_NEWER;                        // a parallel read already issued a newer token
        boolean live = haveToken && now < expires - 60000, taking = !background && now - reclaimAt < RECLAIM_MS;
        if (live && !taking) return T401_YIELD;                       // the PC took it: wait for an open / touch
        if (!taking && now - lastReissue < 600000) return T401_PAUSE; // no reissue loop: rest 10 minutes
        return taking ? T401_TAKE : T401_REISSUE;
    }
    void tossReclaim() { tossYielded = false; toss401Until = 0; reclaimAt = System.currentTimeMillis(); }
    private volatile long toss401Until = 0, lastReissue = 0;
    // 2.8.63: past candles from the paired PC over Wi-Fi (POST /chart-cache): the PC's stored Toss history, read before the phone's own sources
    interface PcChart { JSONObject get(String symbol, String interval, int count) throws Exception; }
    volatile PcChart pcChart;
    private volatile long pcChartDownUntil = 0;
    private volatile long proxyDownUntil = 0;
    volatile String proxyNote = "";   // 2.8.47: how the last PC-proxied Toss read went ("ok 120ms" / "fail 9031ms ConnectException"), returned in the quotes timing
    private JSONObject tossGet(String path) throws Exception {
        TossProxy px = tossProxy;
        if (px != null && System.currentTimeMillis() >= proxyDownUntil) {
            long pt0 = System.currentTimeMillis();
            try { JSONObject r = px.get(path); proxyNote = (r != null ? "ok " : "no peer ") + (System.currentTimeMillis() - pt0) + "ms"; if (r != null) return r.has("result") && r.opt("result") instanceof JSONObject ? r.getJSONObject("result") : r; }
            catch (Exception e) { proxyNote = "fail " + (System.currentTimeMillis() - pt0) + "ms " + e.getClass().getSimpleName(); proxyDownUntil = System.currentTimeMillis() + 120000; }
        }
        java.util.function.BooleanSupplier linked = pcLinked;
        if (background && linked != null && linked.getAsBoolean()) throw new Exception(TOSS_PC_BUSY + " · 백그라운드에서는 PC의 토스를 가져오지 않습니다");
        if (tossYielded) throw new Exception(TOSS_PC_BUSY + " · 앱을 누르면 폰으로 가져옵니다");
        if (System.currentTimeMillis() < toss401Until) throw new Exception("토스 인증 거절 (401) · 같은 키를 다른 기기가 쓰는 중일 수 있어 잠시 쉽니다");
        String used; synchronized (tossLock) { used = tossToken(); }
        Map<String, String> h = new HashMap<>(); h.put("Authorization", "Bearer " + used);
        try { return tossResult(http("GET", tossBase + path, h, null, "토스")); }
        catch (Exception e) {
            if (!String.valueOf(e.getMessage()).contains("(401)")) throw e;
            String retry;
            synchronized (tossLock) {
                long now = System.currentTimeMillis();
                int d = on401(!tossToken.isEmpty() && !tossToken.equals(used), !tossToken.isEmpty(), now, tossExpires, background, reclaimAt, lastReissue);
                if (d == T401_USE_NEWER) retry = tossToken;
                else {
                    boolean taking = d == T401_TAKE;
                    tossToken = "";
                    if (d == T401_YIELD) { tossYielded = true; throw new Exception(TOSS_PC_BUSY + " · 앱을 누르면 폰으로 가져옵니다"); }
                    if (d == T401_PAUSE) { toss401Until = now + 600000; throw new Exception("토스 인증 거절 (401) · 같은 키를 다른 기기(PC)가 쓰는 중일 수 있어 10분 쉽니다"); }
                    lastReissue = now; if (taking) reclaimAt = 0; retry = tossToken(); // taking: once per open / touch, so the phone and the PC never trade it back and forth
                }
            }
            Map<String, String> h2 = new HashMap<>(); h2.put("Authorization", "Bearer " + retry);
            return tossResult(http("GET", tossBase + path, h2, null, "토스"));
        }
    }
    private final Object tossLock = new Object();
    private static JSONObject tossResult(JSONObject r) throws Exception { return r.has("result") && r.opt("result") instanceof JSONObject ? r.getJSONObject("result") : r; }
    private static double num(JSONObject o, String a, String b) { return o.has(a) ? o.optDouble(a, Double.NaN) : o.optDouble(b, Double.NaN); }

    private JSONObject tossBars(String symbol, String interval, int want, long since) throws Exception {
        boolean daily = interval.equals("1d") || interval.equals("1w") || interval.equals("1M");
        String base = daily ? "1d" : "1m";
        long step = interval.equals("1M") ? 2592000L : interval.equals("1w") ? 604800L : interval.equals("1d") ? 86400L : interval.equals("4h") ? 14400L : interval.equals("1h") ? 3600L : interval.equals("15m") ? 900L : interval.equals("5m") ? 300L : 60L;
        int baseWanted = daily ? Math.min(want * (interval.equals("1M") ? 22 : interval.equals("1w") ? 5 : 1), 4000) : Math.min(want * (int) (step / 60), 4000);
        int pages = Math.max(1, Math.min(14, (baseWanted + 199) / 200));
        TreeMap<Long, JSONObject> all = new TreeMap<>(); String before = null;
        for (int p = 0; p < pages; p++) {
            JSONObject r = tossGet((symbol.equals("KOSPI") || symbol.equals("KOSDAQ") ? "/api/v1/market-indicators/" + symbol + "/candles" : "/api/v1/candles") + "?symbol=" + enc(symbol) + "&interval=" + base + "&count=200&adjusted=true" + (before == null ? "" : "&before=" + enc(before)));
            JSONArray list = r.optJSONArray("candles"); if (list == null) list = r.optJSONArray("result"); if (list == null || list.length() == 0) break;
            long oldest = Long.MAX_VALUE; String oldestIso = null;
            for (int i = 0; i < list.length(); i++) {
                JSONObject c = list.getJSONObject(i); String ts = c.optString("timestamp", c.optString("time", ""));
                long t; try { t = OffsetDateTime.parse(ts).toInstant().getEpochSecond(); } catch (Exception e) { t = Instant.parse(ts).getEpochSecond(); }
                if (base.equals("1m")) t -= 60; // the API stamps a minute candle with its close time
                double o = num(c, "openPrice", "open"), hi = num(c, "highPrice", "high"), lo = num(c, "lowPrice", "low"), cl = num(c, "closePrice", "close");
                if (Double.isNaN(o) || Double.isNaN(cl)) continue;
                all.put(t, object("time", t, "open", o, "high", Double.isNaN(hi) ? Math.max(o, cl) : hi, "low", Double.isNaN(lo) ? Math.min(o, cl) : lo, "close", cl, "volume", c.optDouble("volume", 0)));
                if (t < oldest) { oldest = t; oldestIso = ts; }
            }
            String next = r.optString("nextBefore", ""); before = next.isEmpty() ? oldestIso : next;
            if (before == null || list.length() < 200) break;
            if (since > 0 && oldest <= since) break; // everything newer than the saved candles is already here
        }
        if (all.isEmpty()) { if (since > 0) return object("bars", new JSONArray(), "base", base, "source", "toss"); throw new Exception("토스에 이 종목의 봉이 없습니다"); }
        JSONArray out = new JSONArray(); for (JSONObject b : all.values()) out.put(b);
        return object("bars", out, "base", base, "source", "toss");
    }

    JSONObject compassBars(String symbol)throws Exception {
        if(!symbol.matches("[A-Z][A-Z0-9.\\-]{0,19}|\\^VIX"))throw new Exception("미국 종목 코드를 확인하세요");
        JSONObject r=yahooBars(symbol,"1d",false,0,true);JSONArray all=r.getJSONArray("bars"),out=new JSONArray();
        for(int i=Math.max(0,all.length()-600);i<all.length();i++)out.put(all.get(i));
        return r.put("bars",out).put("adjusted",true);
    }

    // 2.8.46: Alpaca's free IEX feed and Toss minute candles carry almost no pre-market / after-hours trades, so the chart stopped at the
    // 16:00 close (or 09:30 open) while the quote already moved. Yahoo's includePrePost minute candles fill those hours. Only candles
    // outside New York regular hours (09:30-16:00) come from Yahoo, from the first source's own start on; regular-hours candles stay from
    // the source the user chose. The first source's own pre/after candles are replaced, not kept: an IEX-only candle there is one or two
    // trades (open = high = low = close, a flat tick beside Yahoo's full candles). A Yahoo failure leaves the answer as it was.
    private JSONObject withExtendedHours(JSONObject r, String symbol, String interval, long since) {
        try {
            if (!Arrays.asList("1m", "5m", "15m").contains(interval) || korean(symbol) || r.optString("source").equals("yahoo")) return r;
            JSONArray mine = r.getJSONArray("bars");
            long from = mine.length() > 0 ? mine.getJSONObject(0).getLong("time") : since;
            JSONArray extra = yahooBars(symbol, interval, false, since).getJSONArray("bars");
            if (extra.length() == 0) return r;
            // Yahoo stamps the candle still in progress with the time of its last trade (13:22:29), not the candle start (13:20:00). Left as it
            // is, every refresh stored another half-finished candle for the same slot. Snap the time to the interval start (1m / 5m / 15m).
            long step = interval.equals("1m") ? 60L : interval.equals("5m") ? 300L : 900L;
            for (int i = 0; i < extra.length(); i++) { JSONObject b = extra.getJSONObject(i); long t = b.getLong("time"); b.put("time", t - Math.floorMod(t, step)); }
            ZoneId ny = ZoneId.of(NY); long yahooFirst = extra.getJSONObject(0).getLong("time");
            TreeMap<Long, JSONObject> all = new TreeMap<>(); int changed = 0;
            for (int i = 0; i < mine.length(); i++) {
                JSONObject b = mine.getJSONObject(i); long t = b.getLong("time");
                if (t >= yahooFirst && !regularHours(t, ny)) { changed++; continue; }   // replaced by Yahoo's candle below
                all.put(t, b);
            }
            for (int i = 0; i < extra.length(); i++) {
                JSONObject b = extra.getJSONObject(i); long t = b.getLong("time");
                if (t < from || regularHours(t, ny)) continue;
                all.put(t, b); changed++;
            }
            if (changed == 0) return r;
            JSONArray merged = new JSONArray(); for (JSONObject b : all.values()) merged.put(b);
            r.put("bars", merged); r.put("extendedFrom", "yahoo"); return r;
        } catch (Exception ignored) { return r; }
    }
    private static boolean regularHours(long t, ZoneId ny) {
        ZonedDateTime z = Instant.ofEpochSecond(t).atZone(ny); int minute = z.getHour() * 60 + z.getMinute();
        return minute >= 570 && minute < 960;
    }

    // ------------------------------------------------------------------------------------------------ public
    JSONObject bars(String symbol, String interval, int count, long since) throws Exception { return bars(symbol, interval, count, since, false); }
    JSONObject bars(String symbol, String interval, int count, long since, boolean bulk) throws Exception { return bars(symbol, interval, count, since, bulk, false); }
    /** noPc: the tail read after a PC answer (data.mjs), which must come from the phone's own sources */
    JSONObject bars(String symbol, String interval, int count, long since, boolean bulk, boolean noPc) throws Exception {
        // 2.8.46: the phone's recent minute base is ~5 trading days of 04:00-20:00 minutes (960 a day), so a 1m request may ask for more than the usual 3000
        int want = Math.max(100, Math.min(count <= 0 ? 600 : count, interval.equals("1m") ? 6000 : 3000));
        if (!symbol.matches("[0-9A-Z.^=\\-]{1,20}")) throw new Exception("종목 코드를 확인하세요");
        if (!Arrays.asList("1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M").contains(interval)) throw new Exception("지원하지 않는 봉 주기");
        if (MacroData.rate(symbol)) return MacroData.bars(symbol, interval, want, since);
        if (MacroData.cnbc(symbol)) return MacroData.cnbcDaily(symbol, interval, want, since);
        if (MacroData.yahoo(symbol) != null || symbol.startsWith("^") || symbol.endsWith("=F")) return freeBars("yahoo",symbol,interval,want,since);
        Exception last=null;JSONObject best=null;long bestLast=Long.MIN_VALUE;
        long staleAfter=interval.equals("1M")?40L*86400:interval.equals("1w")?12L*86400:5L*86400,now=System.currentTimeMillis()/1000;
        // 2.8.63: background and full loads ask the paired PC first (same Wi-Fi only); a stale or missing answer falls through to the sources below
        PcChart pc=pcChart;
        if(pc!=null&&!noPc&&wifi&&(bulk||since==0)&&System.currentTimeMillis()>=pcChartDownUntil){
            try{JSONObject r=pc.get(symbol,interval,want);JSONArray got=r==null?null:r.optJSONArray("bars");
                if(got!=null&&got.length()>0&&!r.optBoolean("mock")){long newest=got.getJSONObject(got.length()-1).optLong("time");
                    // an open chart's minute / hour bars must be current: the PC's saved copy only when its last bar is under 3 hours old
                    boolean intraday=!interval.equals("1d")&&!interval.equals("1w")&&!interval.equals("1M");
                    if(newest>=now-(!bulk&&intraday?3L*3600:staleAfter)){JSONArray keep=new JSONArray();for(int i=0;i<got.length();i++){JSONObject b=got.getJSONObject(i);if(b.optLong("time")>=since)keep.put(b);}
                        return object("bars",keep,"base","raw","source",r.optString("source","toss"),"via","pc");}}}
            catch(java.io.IOException e){pcChartDownUntil=System.currentTimeMillis()+120000;}
            catch(Exception ignored){/* the PC has nothing saved for it */}
        }
        // 2.8.45: sources are mixed. A source whose newest candle is old (e.g. Alpaca's free IEX feed stopped on a renamed ticker)
        // does not end the search: the next source is asked too and the freshest answer is used. The phone store merges by time.
        for(String source:routes(korean(symbol),false,bulk)) {
            String retry=source+":bars:"+symbol;
            if(!source.equals("yahoo")&&!ready(retry))continue;
            try {
                JSONObject r=source.equals("alpaca")?alpacaBars(symbol,interval,want,since):source.equals("toss")?tossBars(symbol,interval,want,since):freeBars("yahoo",symbol,interval,want,since);
                JSONArray got=r.getJSONArray("bars");
                if(got.length()==0&&since==0)throw new Exception("봉 자료 없음");
                if(last!=null)r.put("fallback",true);
                long newest=got.length()==0?Long.MIN_VALUE+1:got.getJSONObject(got.length()-1).getLong("time");
                if(best==null||newest>bestLast){if(best!=null)r.put("mixed",true);best=r;bestLast=newest;}
                if(!source.equals("yahoo"))sourceErrors.remove(symbol);
                if(newest>=now-staleAfter)return noteSource(withExtendedHours(best,symbol,interval,since),symbol);
            }catch(Exception e){last=e;if(!source.equals("yahoo")){failed(retry);String m=e.getMessage();sourceErrors.put(symbol,(source.equals("toss")?"토스: ":"Alpaca: ")+(m==null?e.getClass().getSimpleName():m.length()>160?m.substring(0,160):m));}}
        }
        if(best!=null)return noteSource(withExtendedHours(best,symbol,interval,since),symbol);
        throw last!=null?last:new Exception("시세 연결을 확인해주세요");
    }

    private JSONArray tossQuoteRows(List<String> symbols)throws Exception{
        JSONObject r=tossGet("/api/v1/prices?symbols="+enc(String.join(",",symbols)));JSONArray list=r.optJSONArray("prices");if(list==null)list=r.optJSONArray("data");if(list==null)list=r.optJSONArray("result");JSONArray rows=new JSONArray();Set<String> seen=new HashSet<>();
        for(int i=0;list!=null&&i<list.length();i++){JSONObject b=list.getJSONObject(i);String symbol=b.optString("symbol");double price=num(b,"lastPrice","price");if(symbols.contains(symbol)&&seen.add(symbol)&&Double.isFinite(price)&&price>0)rows.put(object("symbol",symbol,"lastPrice",price,"previousClose",b.optDouble("previousClose",0),"currency",b.optString("currency",korean(symbol)?"KRW":"USD"),"source","toss"));}return rows;
    }
    private JSONArray alpacaQuotes(List<String> symbols)throws Exception {
        JSONObject r=http("GET",alpacaBase+"/v2/stocks/snapshots?symbols="+enc(String.join(",",symbols))+"&feed=iex",alpacaHeaders(),null,"Alpaca");
        JSONArray rows=new JSONArray();
        for(String sym:symbols) {
            JSONObject s=r.optJSONObject(sym);if(s==null)continue;
            JSONObject trade=s.optJSONObject("latestTrade"),day=s.optJSONObject("dailyBar"),prev=s.optJSONObject("prevDailyBar");
            double price=trade==null?Double.NaN:trade.optDouble("p",Double.NaN);
            if((!Double.isFinite(price)||price<=0)&&day!=null)price=day.optDouble("c",Double.NaN);
            if(Double.isFinite(price)&&price>0)rows.put(object("symbol",sym,"lastPrice",price,"previousClose",prev==null?0:prev.optDouble("c",0),"currency","USD","source","alpaca"));
        }
        return rows;
    }
    JSONObject quotes(JSONArray symbols)throws Exception {
        Set<String> requested=new LinkedHashSet<>();
        for(int i=0;i<symbols.length()&&i<50;i++){String s=symbols.optString(i);if(s.matches("[0-9A-Z.^=\\-]{1,20}"))requested.add(s);}
        long tq0=System.nanoTime(),tqMacro=0,tqRoutes=0;   // 2.8.47: stage times, returned as "timing" (read over the debug port)
        // 2.8.47: the verified base of each stock (previous close, last regular price) is asked while the quote source answers, not after it.
        // They were two steps in a row (a few seconds with 40 stocks and 6 threads); a base is cached for 3 minutes, so a refresh costs nothing.
        ExecutorService basePool=Executors.newFixedThreadPool(10);Map<String,Future<Base>> baseJobs=new HashMap<>();
        for(String s:requested)if(!MacroData.rate(s)&&!MacroData.cnbc(s))baseJobs.put(s,basePool.submit(()->session(s)));
        Map<String,JSONObject> rows=new LinkedHashMap<>();Map<String,String> errors=new LinkedHashMap<>();
        Exception last=null;boolean comboActive=false;String comboFallback="";
        List<String> kr=new ArrayList<>(),us=new ArrayList<>(),macro=new ArrayList<>();
        for(String s:requested){if(MacroData.yahoo(s)!=null||MacroData.rate(s)||MacroData.cnbc(s)||s.startsWith("^")||s.endsWith("=F"))macro.add(s);else (korean(s)?kr:us).add(s);}
        for(String s:macro){try{JSONObject row=null;if(MacroData.live(s)!=null)try{row=MacroData.liveQuote(s);}catch(Exception e){}if(row==null)row=MacroData.rate(s)?MacroData.quote(s):MacroData.cnbc(s)?MacroData.cnbcQuote(s):freeQuotes("yahoo",Arrays.asList(s)).getJSONObject(0);if(!row.has("source"))row.put("source",MacroData.rate(s)?"공표 금리":"yahoo");rows.put(s,row);}catch(Exception e){last=e;errors.put(s,e.getMessage());}}
        tqMacro=System.nanoTime();
        for(boolean isKr:new boolean[]{true,false}) {
            List<String> remaining=new ArrayList<>(isKr?kr:us);
            for(String source:routes(isKr,true)) {
                if(remaining.isEmpty())break;
                List<String> eligible=new ArrayList<>();for(String sym:remaining)if(source.equals("yahoo")||ready(source+":quotes:"+sym))eligible.add(sym);
                if(eligible.isEmpty())continue;
                try {
                    JSONArray got=source.equals("toss")?tossQuoteRows(eligible):source.equals("alpaca")?alpacaQuotes(eligible):freeQuotes("yahoo",eligible);
                    for(int i=0;i<got.length();i++){JSONObject row=got.getJSONObject(i);String sym=row.optString("symbol");double price=row.optDouble("lastPrice",Double.NaN);if(!eligible.contains(sym)||!Double.isFinite(price)||price<=0)continue;row.put("source",source);rows.put(sym,row);remaining.remove(sym);errors.remove(sym);if(!isKr&&source.equals("toss")&&hasAlpaca()&&!mixUs.equals("free"))comboActive=true;}
                    for(String sym:eligible)if(remaining.contains(sym)){errors.put(sym,source+" 시세 없음");if(!source.equals("yahoo"))failed(source+":quotes:"+sym);}
                }catch(Exception e){last=e;for(String sym:eligible){errors.put(sym,e.getMessage());if(!source.equals("yahoo"))failed(source+":quotes:"+sym);}}
            }
        }
        if(!us.isEmpty()&&hasToss()&&hasAlpaca()&&!mixUs.equals("free")&&!mixUs.equals("alpaca")&&!comboActive)comboFallback=wifi?"토스 현재가를 받지 못해 사용 가능한 시세로 전환했습니다.":"Wi-Fi 연결이 없어 사용 가능한 시세로 전환했습니다.";
        tqRoutes=System.nanoTime();
        if(rows.isEmpty()){basePool.shutdownNow();throw last!=null?last:new Exception("시세를 받을 수 없습니다");}
        // every row's previousClose is replaced by the verified base (published rates keep their own)
        // stock rows outside regular hours: the last regular price too (macros such as futures keep their live price)
        Map<String,Future<Base>> jobs=new LinkedHashMap<>();
        for(String sym:rows.keySet())if(!MacroData.rate(sym)&&!MacroData.cnbc(sym)&&!"CNBC".equals(rows.get(sym).optString("source")))jobs.put(sym,baseJobs.containsKey(sym)?baseJobs.get(sym):basePool.submit(()->session(sym)));
        for(Map.Entry<String,Future<Base>> e:jobs.entrySet()){Base b=null;try{b=e.getValue().get(25,TimeUnit.SECONDS);}catch(Exception ignored){}JSONObject row=rows.get(e.getKey());
            row.put("previousClose",b==null?0:b.close);
            if(b!=null&&b.close>0&&!b.open&&b.last>0&&!macro.contains(e.getKey())){row.put("extendedPrice",row.optDouble("lastPrice",0));row.put("lastPrice",b.last);}}
        basePool.shutdownNow();
        JSONArray result=new JSONArray();for(JSONObject row:rows.values())result.put(row);
        long tqEnd=System.nanoTime();
        return object("data",result,"errors",new JSONObject(errors),"comboActive",comboActive,"comboFallback",comboFallback,
            "timing",object("proxy",proxyNote,"n",rows.size(),"macro",macro.size(),"macroMs",(tqMacro-tq0)/1000000,"routesMs",(tqRoutes-tqMacro)/1000000,"sessionMs",(tqEnd-tqRoutes)/1000000));
    }
}
