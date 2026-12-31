package com.penny.chart;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.KeyStore;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * The member account that keeps this phone and the PCs in step (assets/account-sync.mjs does the merging).
 * The page derives the proof from the password, so the password never reaches this class or the server. The session token is
 * sealed by an Android Keystore key and never given to the page. Error messages are codes: the page has the words.
 */
final class AccountSync {
    static final String SITE = "https://penny-chart.dorytossy.workers.dev";
    private static final String KEY_ALIAS = "penny.account.v1", SIGNED_OUT = "not_signed_in";
    private static final Pattern COOKIE = Pattern.compile("^\\s*__Host-penny_session=([A-Za-z0-9_-]{43})(?:;.*)?$");
    private static final Pattern TEST_SITE = Pattern.compile("http://10\\.0\\.2\\.2:\\d{2,5}");
    private static final int MAX_REPLY = 8 * 1024 * 1024;

    static final class Code extends Exception { Code(String code) { super(code); } }

    private final Context context;
    private final File root;
    private JSONObject config;

    AccountSync(Context context) {
        this.context = context.getApplicationContext();
        root = new File(this.context.getNoBackupFilesDir(), "account");
        //noinspection ResultOfMethodCallIgnored
        root.mkdirs();
        config = parse(read(new File(root, "session.json")));
    }

    /** The JSON text for the page. Runs on its own single thread, one call at a time. */
    synchronized String call(String method, String args) throws Exception {
        switch (method) {
            case "status": return status().toString();
            case "login": return login(new JSONObject(args));
            case "logout": return logout();
            case "pull": return synced("GET", "/api/sync?since=" + Math.max(0, new JSONObject(args).optLong("since")), null);
            case "push": return synced("PUT", "/api/sync", "{\"items\":" + args + "}");
            case "base": { byte[] b = read(new File(root, "base.json")); return b == null ? "null" : new String(b, StandardCharsets.UTF_8); }
            case "saveBase": write(new File(root, "base.json"), args.getBytes(StandardCharsets.UTF_8)); return "true";
            default: throw new Code("server");
        }
    }

    /** The PC's kill switch: the token and the merge record go, the account itself is untouched. */
    synchronized void wipe() {
        for (String name : new String[]{"session.json", "base.json"}) { //noinspection ResultOfMethodCallIgnored
            new File(root, name).delete(); }
        config = new JSONObject();
    }

    private String site() {
        // debug builds only: a test server on the computer that runs the emulator
        if (BuildConfig.DEBUG) { String v = context.getSharedPreferences("account-debug", Context.MODE_PRIVATE).getString("site", ""); if (TEST_SITE.matcher(v).matches()) return v; }
        return SITE;
    }

    private String login(JSONObject p) throws Exception {
        try { storeKey(); } catch (Exception e) { throw new Code("secure_storage"); }
        String[] token = new String[1];
        JSONObject body = parse(send("POST", "/api/account/login", new JSONObject().put("id", p.optString("id")).put("proof", p.optString("proof")).toString(), null, 0, token));
        long uid = body.optLong("uid");
        if (token[0] == null || uid <= 0) throw new Code("server");
        JSONObject next = new JSONObject().put("id", body.optString("id")).put("uid", uid);
        try { next.put("token", seal(token[0])); } catch (Exception e) { throw new Code("secure_storage"); }
        save(next);
        return status().put("termsNeeded", body.optBoolean("termsNeeded")).toString();
    }

    private String logout() throws Exception {
        String token = token();
        // offline: this phone still forgets the token
        if (token != null) try { send("POST", "/api/account/logout", "{}", token, config.optLong("uid"), null); } catch (Exception ignored) { }
        signOutHere();
        return status().toString();
    }

    private String synced(String method, String path, String body) throws Exception {
        String token = token();
        if (token == null) throw new Code(SIGNED_OUT);
        long uid = config.optLong("uid");
        try {
            String reply = new String(send(method, path, body, token, uid, null), StandardCharsets.UTF_8);
            if (new JSONObject(reply).optLong("uid") != uid) throw new Code("server");
            return reply;
        } catch (Code e) {
            if (SIGNED_OUT.equals(e.getMessage())) signOutHere(); // ended on another device or expired
            throw e;
        }
    }

    private byte[] send(String method, String path, String body, String token, long uid, String[] newToken) throws Code {
        HttpURLConnection c = null;
        try {
            String site = site();
            c = (HttpURLConnection) new URL(site + path).openConnection();
            c.setRequestMethod(method);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(15_000);
            c.setReadTimeout(30_000);
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("Origin", site);
            if (token != null) { c.setRequestProperty("Cookie", "__Host-penny_session=" + token); c.setRequestProperty("X-Penny-Workspace-UID", Long.toString(uid)); }
            if (body != null) {
                byte[] b = body.getBytes(StandardCharsets.UTF_8);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(b.length);
                try (OutputStream o = c.getOutputStream()) { o.write(b); }
            }
            int status = c.getResponseCode();
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            byte[] reply = in == null ? new byte[0] : MainActivity.readBounded(in, MAX_REPLY);
            if (status >= 200 && status < 300) { if (newToken != null) newToken[0] = tokenOf(c.getHeaderFields()); return reply; }
            String code = parse(reply).optString("error");
            throw new Code(code.matches("[a-z_]{2,40}") ? code : status == 403 || status == 451 ? "blocked" : "server");
        } catch (Code e) { throw e; } catch (IOException e) { throw new Code("network"); } catch (Exception e) { throw new Code("server"); } finally { if (c != null) c.disconnect(); }
    }

    static String tokenOf(Map<String, List<String>> headers) {
        for (Map.Entry<String, List<String>> h : headers.entrySet()) {
            if (!"set-cookie".equalsIgnoreCase(h.getKey())) continue;
            for (String v : h.getValue()) { Matcher m = COOKIE.matcher(v); if (m.matches()) return m.group(1); }
        }
        return null;
    }

    // ---------- storage ----------
    private JSONObject status() throws Exception {
        boolean on = token() != null;
        return new JSONObject().put("signedIn", on).put("id", config.optString("id")).put("uid", on ? config.optLong("uid") : 0);
    }
    private void signOutHere() throws Exception { save(new JSONObject().put("id", config.optString("id"))); }
    private void save(JSONObject v) throws Exception { write(new File(root, "session.json"), v.toString().getBytes(StandardCharsets.UTF_8)); config = v; }

    private SecretKey storeKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(KEY_ALIAS)) {
            javax.crypto.KeyGenerator g = javax.crypto.KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
            g.generateKey();
        }
        return (SecretKey) ks.getKey(KEY_ALIAS, null);
    }
    private String seal(String text) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, storeKey());
        byte[] ct = c.doFinal(text.getBytes(StandardCharsets.UTF_8)), iv = c.getIV(), out = new byte[iv.length + ct.length];
        System.arraycopy(iv, 0, out, 0, iv.length);
        System.arraycopy(ct, 0, out, iv.length, ct.length);
        return Base64.encodeToString(out, Base64.NO_WRAP);
    }
    private String token() {
        try {
            String sealed = config.optString("token");
            if (sealed.isEmpty()) return null;
            byte[] raw = Base64.decode(sealed, Base64.NO_WRAP);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, storeKey(), new GCMParameterSpec(128, raw, 0, 12));
            return new String(c.doFinal(raw, 12, raw.length - 12), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }
    private static JSONObject parse(byte[] b) { try { return b == null ? new JSONObject() : new JSONObject(new String(b, StandardCharsets.UTF_8)); } catch (Exception e) { return new JSONObject(); } }
    private static byte[] read(File f) { try { return f.isFile() ? Files.readAllBytes(f.toPath()) : null; } catch (IOException e) { return null; } }
    private static void write(File f, byte[] b) throws Exception {
        File tmp = new File(f.getPath() + ".tmp");
        Files.write(tmp.toPath(), b);
        Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
    }
}
