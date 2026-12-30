package com.penny.chart;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;

/**
 * 2.8.49: company and coin logos for the watch rows. The WebView may not load anything from the web (every request but the app's own is blocked),
 * so the phone fetches them natively, keeps them on disk like the PC's logo-cache-v1, and hands the page a data URI.
 * Sources (fixed https hosts): coins - Upbit, then Binance; stocks (US tickers and Korean codes) - Toss, then Financial Modeling Prep.
 * A logo is kept 30 days; "this symbol has no logo" is kept 3 days; a network error is not remembered as "no logo".
 */
final class LogoStore {
    private static final long HIT_TTL = 30L * 86400000, MISS_TTL = 3L * 86400000;
    private static final int MAX_BYTES = 200 * 1024;
    private final File dir;

    LogoStore(File filesDir) { dir = new File(filesDir, "logo-cache-v1"); dir.mkdirs(); }

    /** items: [{k:"crypto"|"stock", s:"BTC"}], at most 20 -> {"crypto:BTC":"data:image/png;base64,..." | ""} */
    JSONObject batch(JSONArray items) throws Exception {
        List<String[]> want = new ArrayList<>();
        for (int i = 0; i < items.length() && i < 20; i++) {
            JSONObject o = items.getJSONObject(i); String k = o.optString("k"), s = o.optString("s").toUpperCase(Locale.ROOT);
            if (!(k.equals("crypto") || k.equals("stock")) || !s.matches("[A-Z0-9][A-Z0-9.\\-]{0,19}")) continue;
            want.add(new String[]{k, s});
        }
        ExecutorService pool = Executors.newFixedThreadPool(4); Map<String, Future<String>> jobs = new LinkedHashMap<>();
        for (String[] w : want) jobs.put(w[0] + ":" + w[1], pool.submit(() -> get(w[0], w[1])));
        JSONObject out = new JSONObject();
        for (Map.Entry<String, Future<String>> e : jobs.entrySet()) {
            String uri = null; try { uri = e.getValue().get(25, TimeUnit.SECONDS); } catch (Exception ignored) { }
            out.put(e.getKey(), uri == null ? "" : uri);
        }
        pool.shutdownNow();
        return out;
    }

    /** data URI of the logo, or null (none exists, or the network failed this time). */
    String get(String kind, String symbol) {
        String key = kind + "-" + symbol.replace('.', '_');
        File img = new File(dir, key + ".img"), none = new File(dir, key + ".none");
        long now = System.currentTimeMillis();
        byte[] saved = img.isFile() ? read(img) : null;
        if (saved != null && now - img.lastModified() < HIT_TTL) return uri(saved);
        if (saved == null && none.isFile() && now - none.lastModified() < MISS_TTL) return null;
        boolean definitive = true;   // every source answered "no logo" (404, not an image), none failed on the network
        for (String url : candidates(kind, symbol)) {
            try {
                byte[] b = fetch(url);
                if (b != null) { write(img, b); none.delete(); return uri(b); }
            } catch (IOException e) { definitive = false; }
        }
        if (saved != null) return uri(saved);   // refresh failed: the old logo is better than none
        if (definitive) { try { none.createNewFile(); none.setLastModified(now); } catch (Exception ignored) { } }
        return null;
    }

    private static List<String> candidates(String kind, String s) {
        if (kind.equals("crypto")) return Arrays.asList("https://static.upbit.com/logos/" + s + ".png", "https://bin.bnbstatic.com/static/assets/logos/" + s + ".png");
        return Arrays.asList("https://static.toss.im/png-icons/securities/icn-sec-fill-" + s + ".png", "https://financialmodelingprep.com/image-stock/" + s.replace('.', '-') + ".png");
    }

    /** The image bytes; null when the host says there is no such logo (or it is not a PNG / JPEG / WebP picture); IOException on a network problem. */
    private static byte[] fetch(String url) throws IOException {
        URL u = new URL(url);
        if (!"https".equals(u.getProtocol())) throw new IOException("https only");
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        c.setConnectTimeout(6000); c.setReadTimeout(8000); c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent", "Mozilla/5.0"); c.setRequestProperty("Accept", "image/png,image/jpeg,image/webp");
        try {
            int code = c.getResponseCode();
            if (code >= 500 || code == 429) throw new IOException("server " + code);
            if (code != 200) return null;
            String type = String.valueOf(c.getContentType()).toLowerCase(Locale.ROOT);
            if (!(type.startsWith("image/png") || type.startsWith("image/jpeg") || type.startsWith("image/webp"))) return null;
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); if (out.size() > MAX_BYTES) return null; }
                byte[] b = out.toByteArray();
                return mime(b) == null ? null : b;
            }
        } finally { c.disconnect(); }
    }

    /** mime type from the first bytes (never from the server's word alone); null for anything that is not PNG / JPEG / WebP */
    static String mime(byte[] b) {
        if (b == null || b.length < 12) return null;
        if ((b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if ((b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8) return "image/jpeg";
        if (b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }

    private static String uri(byte[] b) { String m = mime(b); return m == null ? null : "data:" + m + ";base64," + android.util.Base64.encodeToString(b, android.util.Base64.NO_WRAP); }

    private static byte[] read(File f) {
        try (InputStream in = new FileInputStream(f)) { ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) out.write(buf, 0, n); byte[] b = out.toByteArray(); return mime(b) == null ? null : b; }
        catch (IOException e) { return null; }
    }

    private static void write(File f, byte[] b) {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(b); } catch (IOException e) { tmp.delete(); return; }
        if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f); }
    }
}
