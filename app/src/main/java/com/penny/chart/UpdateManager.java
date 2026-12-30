package com.penny.chart;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.google.crypto.tink.subtle.Ed25519Verify;
import org.json.JSONObject;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * App updates, same idea as the PC app: three files on a GitHub release (a manifest, its ed25519 signature made with the author's private key,
 * and the APK). The manifest must verify against the public key built into this app, the APK must match the signed sha512 and size, and
 * nothing is installed unless the person taps the button. Android itself only accepts the APK as an update when it is signed with the same
 * key as the installed app, which keeps the app's data (saved charts, settings) in place.
 */
final class UpdateManager {
    static final String BASE = "https://github.com/koala-1234/penny-chart/releases/download/android-latest";
    private static final String MANIFEST = "latest-android.json";
    // ed25519 public key (SPKI, base64) of the author; the same key signs the PC app's updates
    private static final String PUBLIC_KEY = "MCowBQYDK2VwAyEAbo5ZOGnGLbcR5DXLxwX22g3QTt79CyHywuVe09XTj3o=";
    private static final Pattern FILE = Pattern.compile("^Penny-Chart-Android-(\\d+\\.\\d+\\.\\d+)(?:-debug)?\\.apk$");
    private static final Pattern VERSION = Pattern.compile("^(\\d+)\\.(\\d+)\\.(\\d+)$");
    private static final long MAX_APK = 200L * 1024 * 1024;

    private final Context context;
    private final PcSync.Listener listener;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile String base = BASE;
    private volatile String publicKey = PUBLIC_KEY;
    private final JSONObject state = new JSONObject();
    private JSONObject manifest;
    private File ready;
    private boolean busy;

    UpdateManager(Context context, PcSync.Listener listener) {
        this.context = context;
        this.listener = listener;
        set("status", "idle", "current", BuildConfig.VERSION_NAME, "version", "", "notes", "", "size", 0L, "received", 0L, "date", "", "error", "", "checkedAt", 0L);
    }

    /** Test builds only: another server and key. Never honoured in a release build. */
    void debugServer(String url, String key) {
        if (!BuildConfig.DEBUG) return;
        if (url != null && !url.isEmpty()) base = url;
        if (key != null && !key.isEmpty()) publicKey = key;
    }

    private synchronized void set(Object... kv) {
        try { for (int i = 0; i < kv.length; i += 2) state.put((String) kv[i], kv[i + 1]); } catch (Exception ignored) { }
    }

    private void publish() {
        JSONObject copy;
        synchronized (this) { try { copy = new JSONObject(state.toString()); } catch (Exception e) { return; } }
        listener.event("__updateState", copy);
    }

    void emit() { publish(); }

    private static int[] parse(String v) {
        Matcher m = VERSION.matcher(String.valueOf(v));
        if (!m.matches()) return null;
        return new int[]{Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3))};
    }

    static boolean newer(String a, String b) {
        int[] x = parse(a), y = parse(b);
        if (x == null || y == null) return false;
        for (int i = 0; i < 3; i++) if (x[i] != y[i]) return x[i] > y[i];
        return false;
    }

    private boolean hostOk(URL url) {
        if (!base.equals(BASE)) return true; // a test server (debug builds only)
        String h = url.getHost().toLowerCase(Locale.ROOT);
        return url.getProtocol().equals("https") && (h.equals("github.com") || h.endsWith(".githubusercontent.com") || h.equals("githubusercontent.com"));
    }

    private HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "PennyChartAndroid/" + BuildConfig.VERSION_NAME);
        int code = c.getResponseCode();
        if (!hostOk(c.getURL())) { c.disconnect(); throw new Exception("허용되지 않은 주소로 연결되었습니다"); }
        if (code == 404) { c.disconnect(); throw new Exception("아직 올라온 업데이트가 없습니다"); }
        if (code != 200) { c.disconnect(); throw new Exception("서버 응답 " + code); }
        return c;
    }

    private byte[] fetch(String url, int limit) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) != -1) {
                if (out.size() + n > limit) throw new Exception("응답이 너무 큽니다");
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } finally { c.disconnect(); }
    }

    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte v : b) s.append(String.format(Locale.ROOT, "%02x", v & 255)); return s.toString(); }

    private void verify(byte[] data, byte[] sig) throws Exception {
        byte[] spki = Base64.getDecoder().decode(publicKey);
        if (spki.length != 44) throw new Exception("업데이트 공개키 형식 오류");
        try { new Ed25519Verify(Arrays.copyOfRange(spki, 12, 44)).verify(sig, data); }
        catch (java.security.GeneralSecurityException e) { throw new Exception("업데이트 정보의 서명이 맞지 않아 무시했습니다"); }
    }

    void check() {
        worker.execute(() -> {
            synchronized (this) { if (busy || "downloading".equals(state.optString("status"))) return; busy = true; }
            set("status", "checking", "error", ""); publish();
            try {
                byte[] raw = fetch(base + "/" + MANIFEST, 64 * 1024), sig = fetch(base + "/" + MANIFEST + ".sig", 1024);
                verify(raw, sig);
                JSONObject m = new JSONObject(new String(raw, StandardCharsets.UTF_8));
                if (BuildConfig.DEBUG && m.optJSONObject("debug") != null) { JSONObject d=m.getJSONObject("debug"); m.put("file",d.getString("file")).put("sha512",d.getString("sha512")).put("size",d.getLong("size")); }
                String version = m.optString("version"), file = m.optString("file"), sha = m.optString("sha512");
                Matcher f = FILE.matcher(file);
                if (!"penny-update-android/1".equals(m.optString("format")) || parse(version) == null || !f.matches() || !f.group(1).equals(version)) throw new Exception("업데이트 정보 형식이 올바르지 않습니다");
                if (!sha.matches("[0-9a-f]{128}") || m.optLong("size") < 1024 * 1024 || m.optLong("size") > MAX_APK) throw new Exception("업데이트 파일 정보가 올바르지 않습니다");
                boolean keepReady = ready != null && ready.isFile() && manifest != null && m.optString("sha512").equals(manifest.optString("sha512")) && m.optString("file").equals(manifest.optString("file"));
                manifest = m;
                // 2.8.66: a separately installed build (com.penny.chart.independent / .verify) must not offer the public APK: that installs
                // as another app (com.penny.chart), this one stays old and asks again forever. It is updated by installing its own build.
                if (!"com.penny.chart".equals(context.getPackageName()) && m.optJSONObject("debug") == null) { ready = null; set("status", "uptodate", "version", BuildConfig.VERSION_NAME, "checkedAt", System.currentTimeMillis()); return; }
                if (!newer(version, BuildConfig.VERSION_NAME)) { ready = null; set("status", "uptodate", "version", version, "checkedAt", System.currentTimeMillis()); return; }
                String notes = m.optString("notes");
                set("status", keepReady ? "ready" : "available", "version", version, "notes", notes.length() > 4000 ? notes.substring(0, 4000) : notes, "size", m.optLong("size"), "date", m.optString("date"), "received", keepReady ? m.optLong("size") : 0L, "checkedAt", System.currentTimeMillis());
            } catch (Exception e) {
                set("status", "error", "error", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(), "checkedAt", System.currentTimeMillis());
            } finally { synchronized (this) { busy = false; } publish(); }
        });
    }

    private File dir() { File d = new File(context.getCacheDir(), "update"); //noinspection ResultOfMethodCallIgnored
        d.mkdirs(); return d; }

    void download() {
        worker.execute(() -> {
            JSONObject m = manifest;
            if (m == null || !"available".equals(state.optString("status"))) return;
            File part = new File(dir(), m.optString("file") + ".part"), done = new File(dir(), m.optString("file"));
            set("status", "downloading", "received", 0L, "error", ""); publish();
            try {
                HttpURLConnection c = open(base + "/" + m.optString("file"));
                long size = m.optLong("size"), got = 0, last = 0;
                MessageDigest sha = MessageDigest.getInstance("SHA-512");
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        got += n;
                        if (got > size) throw new Exception("설치 파일이 예상보다 큽니다");
                        sha.update(buf, 0, n);
                        out.write(buf, 0, n);
                        long now = System.currentTimeMillis();
                        if (now - last > 300) { last = now; set("received", got); publish(); }
                    }
                } finally { c.disconnect(); }
                if (got != size) throw new Exception("받은 크기가 맞지 않습니다 (" + got + " / " + size + ")");
                if (!hex(sha.digest()).equals(m.optString("sha512"))) { //noinspection ResultOfMethodCallIgnored
                    part.delete(); throw new Exception("받은 파일이 서명된 정보와 다릅니다 (해시 불일치). 설치하지 않았습니다"); }
                //noinspection ResultOfMethodCallIgnored
                done.delete();
                if (!part.renameTo(done)) throw new Exception("받은 파일을 저장하지 못했습니다");
                ready = done;
                set("status", "ready", "received", got);
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
                set("status", "available", "received", 0L, "error", e.getMessage() == null ? "내려받지 못했습니다" : e.getMessage());
            } finally { publish(); }
        });
    }

    private static String fileHash(File f) throws Exception {
        MessageDigest sha = MessageDigest.getInstance("SHA-512");
        try (InputStream in = new FileInputStream(f)) { byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) != -1) sha.update(buf, 0, n); }
        return hex(sha.digest());
    }

    void install() {
        worker.execute(() -> {
            try {
                if (!"ready".equals(state.optString("status")) || ready == null || manifest == null || !ready.isFile()) throw new Exception("설치할 준비가 된 업데이트가 없습니다");
                if (!fileHash(ready).equals(manifest.optString("sha512"))) { //noinspection ResultOfMethodCallIgnored
                    ready.delete(); ready = null; set("status", "available", "error", "설치 파일이 바뀌어 있어 중단했습니다. 다시 받으세요"); return; }
                if (!context.getPackageManager().canRequestPackageInstalls()) {
                    set("error", "Penny의 '이 출처 앱 설치'를 허용한 뒤 다시 [설치]를 눌러 주세요");
                    main.post(() -> { try { context.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { } });
                    return;
                }
                Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".files", ready);
                Intent go = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                set("error", "");
                main.post(() -> { try { context.startActivity(go); } catch (Exception e) { set("error", "설치 화면을 열지 못했습니다"); publish(); } });
            } catch (Exception e) {
                set("error", e.getMessage() == null ? "설치하지 못했습니다" : e.getMessage());
            } finally { publish(); }
        });
    }
}
