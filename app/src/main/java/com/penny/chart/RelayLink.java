package com.penny.chart;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.google.crypto.tink.subtle.Ed25519Sign;
import com.google.crypto.tink.subtle.Ed25519Verify;
import com.google.crypto.tink.subtle.Hkdf;
import com.google.crypto.tink.subtle.X25519;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Locale;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/**
 * Link to the Penny relay (Cloudflare Worker): the server only holds device metadata, public keys and opaque ciphertext.
 * Keys never leave the phone through here; every payload is end-to-end encrypted to the receiving device.
 * Everything sent to the server is also written to a local transmission log (see {@link #logList}).
 * Wire format of the events: see RELAY-E2E-FORMAT.md.
 */
final class RelayLink {
    interface Listener { void event(String fn, String jsonValue); }

    static final String DEFAULT_BASE = BuildConfig.RELAY_URL;   // 2.9.0: set at build time (PENNY_RELAY_URL); empty = this build has no relay server
    private static final String KEY_ALIAS = "penny.relay.identity";
    private static final int MAX_LOG = 300;
    /** 2.8.57: PCs one main phone may link. The relay server refuses a third one ("limit reached: max 2 pc"). */
    static final int MAX_PCS = 2;

    private final Context ctx;
    private final Listener listener;
    private final File root;
    private final SecureRandom random = new SecureRandom();
    private JSONObject me;               // identity + cached group view, sealed on disk
    private String lastError = "";
    private boolean busy;
    private JSONArray devices = new JSONArray();
    /** Called (off the main thread) when the paired PC asks this phone to erase itself. */
    volatile Runnable onWipe;
    /** 2.8.62: this phone's display name (PcSync.deviceName()). Only sent end-to-end encrypted, never to the server. Null where no UI runs (push service). */
    volatile java.util.function.Supplier<String> ownName;

    RelayLink(Context context, Listener listener) {
        this.ctx = context.getApplicationContext();
        this.listener = listener;
        this.root = new File(ctx.getNoBackupFilesDir(), "relay");
        //noinspection ResultOfMethodCallIgnored
        root.mkdirs();
        load();
    }

    // ---------- storage (identity sealed by an Android Keystore AES key) ----------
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

    private void load() {
        try {
            File f = new File(root, "identity");
            if (!f.isFile()) return;
            byte[] raw = Files.readAllBytes(f.toPath());
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, storeKey(), new GCMParameterSpec(128, raw, 0, 12));
            me = new JSONObject(new String(c.doFinal(raw, 12, raw.length - 12), StandardCharsets.UTF_8));
        } catch (Exception e) {
            me = null;
        }
    }

    private synchronized void save() throws Exception {
        if (me == null) { //noinspection ResultOfMethodCallIgnored
            new File(root, "identity").delete(); return; }
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, storeKey());
        byte[] ct = c.doFinal(me.toString().getBytes(StandardCharsets.UTF_8)), iv = c.getIV();
        byte[] out = new byte[iv.length + ct.length];
        System.arraycopy(iv, 0, out, 0, iv.length);
        System.arraycopy(ct, 0, out, iv.length, ct.length);
        File tmp = new File(root, "identity.tmp");
        Files.write(tmp.toPath(), out);
        Files.move(tmp.toPath(), new File(root, "identity").toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }

    // ---------- small helpers ----------
    private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }
    private static byte[] unb64(String s) { return Base64.decode(s, Base64.DEFAULT); }
    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte v : b) s.append(String.format(Locale.ROOT, "%02x", v & 255)); return s.toString(); }
    private static byte[] sha256(byte[] b) throws Exception { return MessageDigest.getInstance("SHA-256").digest(b); }
    private static byte[] utf8(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    private static JSONObject obj(Object... kv) { JSONObject o = new JSONObject(); try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); } catch (Exception ignored) { } return o; }
    private String base() { return me != null && me.optString("base").startsWith("https://") ? me.optString("base") : DEFAULT_BASE; }
    private boolean registered() { return me != null && !me.optString("deviceId").isEmpty(); }
    boolean isRegistered() { return registered(); }

    static String certPayload(String group, String id, String kind, String signPub, String encPub, long issuedAt) {
        return "PENNY-CERT-v1\n" + group + "\n" + id + "\n" + kind + "\n" + signPub + "\n" + encPub + "\n" + issuedAt;
    }

    private String newNonce() { byte[] n = new byte[16]; random.nextBytes(n); return Base64.encodeToString(n, Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE); }

    private byte[] sign(byte[] msg) throws Exception { return new Ed25519Sign(unb64(me.getString("signSeed"))).sign(msg); }

    // ---------- network (signed requests) + transmission log ----------
    private SSLContext inspectContext() throws Exception {
        // "전송 검사 허용": also trust CAs the user installed (e.g. Fiddler's root) so the traffic of THIS link can be compared with the log.
        KeyStore ks = KeyStore.getInstance("AndroidCAStore");
        ks.load(null);
        TrustManagerFactory tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tmf.init(ks);
        SSLContext c = SSLContext.getInstance("TLS");
        c.init(null, tmf.getTrustManagers(), random);
        return c;
    }

    private volatile int lastHttp;

    private JSONObject call(String method, String path, JSONObject body, boolean signed, String plainNote) throws Exception {
        if (!path.startsWith("/")) throw new Exception("bad path");
        if (base().isEmpty()) throw new Exception("중계 서버 주소 없이 빌드한 앱입니다");
        byte[] data = body == null ? new byte[0] : utf8(body.toString());
        long t0 = System.currentTimeMillis();
        HttpsURLConnection c = (HttpsURLConnection) new URL(base() + path).openConnection();
        if (me != null && me.optBoolean("inspect")) c.setSSLSocketFactory(inspectContext().getSocketFactory());
        c.setConnectTimeout(12000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(false);
        c.setRequestMethod(method);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("User-Agent", "PennyChart-Android");   // 2.8.62: the default Dalvik agent names the model and Android version
        if (signed) {
            String ts = Long.toString(System.currentTimeMillis()), nonce = newNonce();
            String msg = "PENNY-RELAY-v1\n" + method + "\n" + path + "\n" + ts + "\n" + nonce + "\n" + hex(sha256(data));
            if (registered()) c.setRequestProperty("x-device-id", me.getString("deviceId"));
            c.setRequestProperty("x-timestamp", ts);
            c.setRequestProperty("x-nonce", nonce);
            c.setRequestProperty("x-signature", b64(sign(utf8(msg))));
        }
        int code = -1;
        String response = "";
        String error = null; lastHttp = 0;
        try {
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(data.length);
                try (OutputStream out = c.getOutputStream()) { out.write(data); }
            }
            code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int n;
                while ((n = in.read(chunk)) > 0) { buf.write(chunk, 0, n); if (buf.size() > 2 * 1024 * 1024) throw new Exception("response too large"); }
                response = buf.toString("UTF-8");
            }
            JSONObject parsed = response.isEmpty() ? new JSONObject() : new JSONObject(response);
            if (code >= 400) { error = parsed.optString("error", "HTTP " + code); lastHttp = code; throw new Exception(error); }
            return parsed;
        } catch (Exception e) {
            if (error == null) error = String.valueOf(e.getMessage());
            throw e;
        } finally {
            c.disconnect();
            log(method, path, code, data.length, response.length(), System.currentTimeMillis() - t0, body == null ? "" : body.toString(), response, plainNote, error);
        }
    }

    // ---------- transmission log: what the phone sent to the relay, in plain text ----------
    private synchronized void log(String method, String path, int code, int sent, int got, long ms, String body, String response, String plain, String error) {
        try {
            JSONObject e = obj("t", System.currentTimeMillis(), "method", method, "path", path, "status", code, "sentBytes", sent, "gotBytes", got, "ms", ms,
                    "body", body.length() > 6000 ? body.substring(0, 6000) + "…" : body, "response", response.length() > 2000 ? response.substring(0, 2000) + "…" : response);
            if (plain != null && !plain.isEmpty()) e.put("plain", plain.length() > 4000 ? plain.substring(0, 4000) + "…" : plain);
            if (error != null) e.put("error", error);
            File f = new File(root, "log.jsonl");
            Files.write(f.toPath(), (e + "\n").getBytes(StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND);
            if (f.length() > 600_000) {
                ArrayList<String> lines = new ArrayList<>(Files.readAllLines(f.toPath(), StandardCharsets.UTF_8));
                int from = Math.max(0, lines.size() - MAX_LOG);
                Files.write(f.toPath(), (String.join("\n", lines.subList(from, lines.size())) + "\n").getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) { }
    }

    JSONArray logList() {
        JSONArray out = new JSONArray();
        try {
            File f = new File(root, "log.jsonl");
            if (!f.isFile()) return out;
            java.util.List<String> lines = Files.readAllLines(f.toPath(), StandardCharsets.UTF_8);
            for (int i = lines.size() - 1; i >= 0 && out.length() < MAX_LOG; i--) { try { out.put(new JSONObject(lines.get(i))); } catch (Exception ignored) { } }
        } catch (Exception ignored) { }
        return out;
    }

    void logClear() { //noinspection ResultOfMethodCallIgnored
        new File(root, "log.jsonl").delete(); emitState(); }

    // ---------- state shown in the app ----------
    JSONObject state() {
        JSONObject s = obj("registered", registered(), "busy", busy, "error", lastError, "base", base(), "inspect", me != null && me.optBoolean("inspect"),
                "fcm", me != null && !me.optString("fcmToken").isEmpty(), "devices", devicesForUi(), "wipePending", pendingWipes(), "maxPcs", MAX_PCS);
        if (registered()) {
            try {
                s.put("deviceId", me.getString("deviceId")).put("groupId", me.optString("groupId")).put("isMain", me.optBoolean("isMain")).put("name", ownDisplay())
                        .put("status", me.optString("status", "active")).put("fingerprint", fingerprint(me.getString("signPub"))).put("lastEvent", me.optLong("cursor"));
            } catch (Exception ignored) { }
        }
        return s;
    }

    private static String fingerprint(String signPubB64) {
        try { String h = hex(sha256(unb64(signPubB64))).toUpperCase(Locale.ROOT); return h.substring(0, 4) + "-" + h.substring(4, 8) + "-" + h.substring(8, 12); } catch (Exception e) { return ""; }
    }

    /** 2.8.63: a PC is in this phone's relay group (Toss token: the PC holds it) */
    boolean hasPc() {
        for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && "pc".equals(d.optString("kind")) && "active".equals(d.optString("status", "active"))) return true; }
        return false;
    }
    private boolean senderIsPc(String id) {
        for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && id.equals(d.optString("device_id", d.optString("id"))) && "pc".equals(d.optString("kind")) && "active".equals(d.optString("status", "active"))) return true; }
        return false;
    }

    /** Drops this phone's relay identity and everything kept from it (log, waiting changes) without touching the network. */
    synchronized void wipeLocal() {
        me = null; devices = new JSONArray();
        try { save(); } catch (Exception ignored) { }
        for (String n : new String[]{"inbox.jsonl", "log.jsonl"}) { try { new File(root, n).delete(); } catch (Exception ignored) { } }
        emitState();
    }

    void emitState() { listener.event("__relayState", state().toString()); }

    private interface Job { void run() throws Exception; }

    private void guarded(Job job) {
        synchronized (this) { if (busy) return; busy = true; lastError = ""; }
        emitState();
        boolean removed = false;
        try { job.run(); } catch (Exception e) {
            lastError = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            removed = lastHttp == 401 && lastError.toLowerCase(Locale.ROOT).contains("unknown device") && registered() && !me.optBoolean("isMain") && !me.optString("groupId").isEmpty();
        }
        finally { synchronized (this) { busy = false; } emitState(); }
        if (removed) {   // 2.8.57: removed by the main phone -> same as a remote erase on this (secondary) phone
            log("LOCAL", "/devices/me", 0, 0, 0, 0, "", "", "", "메인 폰이 이 기기를 해제해 받아 둔 API 키와 동기화 자료를 지웁니다");
            if (onWipe != null) { Runnable wipeJob = onWipe; new Thread(wipeJob, "penny-wipe").start(); } else wipeLocal();
        }
    }

    // ---------- device lifecycle ----------
    private void ensureKeys(String name) throws Exception {
        if (me == null) me = new JSONObject();
        if (me.optString("signSeed").isEmpty()) {
            Ed25519Sign.KeyPair kp = Ed25519Sign.KeyPair.newKeyPair();
            byte[] encPriv = X25519.generatePrivateKey();
            me.put("signSeed", b64(kp.getPrivateKey())).put("signPub", b64(kp.getPublicKey())).put("encPriv", b64(encPriv)).put("encPub", b64(X25519.publicFromPrivate(encPriv)));
            me.put("deviceId", ""); // derived by the server's rule once registered
        }
        me.remove("name");   // 2.8.62: no real name is kept here; the server only knows the label
        save();
    }

    private String deviceIdOf(String signPubB64) throws Exception { return hex(sha256(unb64(signPubB64))).substring(0, 32); }

    /** The first phone: creates the group and becomes main. */
    void register(String name) {
        guarded(() -> {
            if (registered()) throw new Exception("이미 중계 서버에 등록되어 있습니다");
            ensureKeys(null);
            String id = deviceIdOf(me.getString("signPub")), pub = me.getString("signPub"), enc = me.getString("encPub");
            long issued = System.currentTimeMillis();
            String cert = b64(sign(utf8(certPayload("self", id, "mobile", pub, enc, issued))));
            JSONObject body = obj("sign_pub", pub, "enc_pub", enc, "kind", "mobile", "name", myLabel(), "cert_issued_at", issued, "cert", cert);
            if (!me.optString("fcmToken").isEmpty()) body.put("fcm_token", me.getString("fcmToken"));
            JSONObject r = call("POST", "/devices/register", body, true, "");
            me.put("deviceId", r.getString("device_id")).put("groupId", r.getString("group_id")).put("isMain", r.optBoolean("is_main", true)).put("status", "active").put("cursor", 0L);
            save();
            refreshDevices();
        });
    }

    /** Another phone/tablet asks the main phone to let it in (group id comes from the main, e.g. shown as text or QR). */
    void join(String groupId, String name) { joinExpect(groupId, name, ""); }

    /** A phone that connected to a PC over the LAN joins the PC's relay group; it remembers who the main of that group must be. */
    void joinExpect(String groupId, String name, String expectMain) {
        guarded(() -> {
            if (registered()) throw new Exception("이미 중계 서버에 등록되어 있습니다");
            if (!groupId.matches("[A-Za-z0-9_-]{8,64}")) throw new Exception("그룹 번호 형식이 올바르지 않습니다");
            ensureKeys(null);
            JSONObject body = obj("group_id", groupId, "sign_pub", me.getString("signPub"), "enc_pub", me.getString("encPub"), "kind", "mobile", "name", myLabel());
            if (!me.optString("fcmToken").isEmpty()) body.put("fcm_token", me.getString("fcmToken"));
            JSONObject r = call("POST", "/devices/request", body, true, "");
            me.put("deviceId", r.getString("device_id")).put("groupId", groupId).put("isMain", false).put("status", r.optString("status", "pending")).put("cursor", 0L).put("expectMain", expectMain == null ? "" : expectMain);
            save();
        });
    }

    void refresh() {
        guarded(() -> {
            if (!registered()) return;
            JSONObject st = call("GET", "/devices/me", null, true, "");
            me.put("status", st.optString("status", me.optString("status", "active"))).put("isMain", st.optBoolean("is_main", me.optBoolean("isMain")));
            if (st.has("group_id")) me.put("groupId", st.getString("group_id"));
            save();
            if ("active".equals(me.optString("status"))) {
                refreshDevices();
                String expect = me.optString("expectMain");
                if (!expect.isEmpty()) {   // the group must be the one of the main phone this device was told about by the PC
                    boolean ok = false;
                    for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && d.optBoolean("is_main") && expect.equals(d.optString("sign_pub"))) ok = true; }
                    if (!ok) { me = null; devices = new JSONArray(); save(); throw new Exception("서버 그룹의 메인 기기가 PC가 알려 준 폰과 달라 연결을 끊었습니다"); }
                }
                migrateLabels();
                syncProfiles();
            }
        });
    }

    private void refreshDevices() throws Exception {
        JSONObject r = call("GET", "/devices", null, true, "");
        JSONArray list = r.optJSONArray("devices");
        devices = list == null ? new JSONArray() : list;
    }

    void approve(String deviceId) {
        guarded(() -> {
            requireMain();
            refreshDevices();
            JSONObject target = findDevice(deviceId);
            if (target == null) throw new Exception("기기를 찾을 수 없습니다");
            long issued = System.currentTimeMillis();
            String payload = certPayload(me.getString("groupId"), deviceId, target.getString("kind"), target.getString("sign_pub"), target.getString("enc_pub"), issued);
            try { call("POST", "/devices/approve", obj("device_id", deviceId, "cert_issued_at", issued, "cert", b64(sign(utf8(payload)))), true, ""); }
            catch (Exception e) { if (lastHttp == 409 || String.valueOf(e.getMessage()).matches("(?is).*(limit|full|한도).*")) throw new Exception("기기 한도(PC 2대 · 모바일 2대)가 찼습니다. 먼저 다른 기기를 해제하세요"); throw e; }
            refreshDevices();
        });
    }

    void revoke(String deviceId) { guarded(() -> { requireMain(); call("POST", "/devices/revoke", obj("device_id", deviceId), true, ""); dropWipePending(deviceId); refreshDevices(); }); }
    /** 2.8.62: the main names a device for the group. The name goes end-to-end encrypted to every active device; the server only ever gets the label. */
    void rename(String deviceId, String name) {
        guarded(() -> {
            requireMain();
            String clean = DeviceNames.clean(name);
            if (clean.isEmpty()) throw new Exception("이름을 입력하세요");
            refreshDevices();
            JSONObject target = findDevice(deviceId);
            if (target == null) throw new Exception("기기를 찾을 수 없습니다");
            java.util.Map<String, DeviceNames.Entry> map = names();
            map.put(deviceId, new DeviceNames.Entry(deviceId, clean, System.currentTimeMillis()));
            putNames(map);
            save();
            syncProfiles();
            String label = DeviceNames.label(deviceId, target.optString("kind"));
            if (!label.equals(target.optString("name"))) call("POST", "/devices/rename", obj("device_id", deviceId, "name", label), true, "");
            refreshDevices();
        });
    }
    void transferMain(String deviceId) {
        guarded(() -> {
            requireMain();
            call("POST", "/devices/main", obj("action", "transfer", "device_id", deviceId), true, "");
            me.put("isMain", false);
            save();
            refreshDevices();
        });
    }

    /** Leave the relay on this phone: the server row goes away when the main revokes it; locally the identity is wiped. */
    void forget() {
        guarded(() -> {
            if (registered() && !me.optBoolean("isMain")) { try { call("POST", "/devices/revoke", obj("device_id", me.getString("deviceId")), true, ""); } catch (Exception ignored) { } }
            me = null;
            devices = new JSONArray();
            save();
        });
    }

    /** True when this phone is alone in the group it created itself (nothing is lost by leaving it), and has left it. */
    boolean leaveSoloGroup() {
        if (!registered()) return true;
        if (!me.optBoolean("isMain")) return false;
        try { refreshDevices(); } catch (Exception e) { return false; }
        for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && !me.optString("deviceId").equals(d.optString("device_id", d.optString("id")))) return false; }
        try { String token = me.optString("fcmToken"); boolean inspect = me.optBoolean("inspect"); me = new JSONObject(); if (!token.isEmpty()) me.put("fcmToken", token); me.put("inspect", inspect); devices = new JSONArray(); save(); } catch (Exception e) { return false; }
        emitState(); return true;
    }

    void setInspect(boolean on) { try { if (me == null) me = new JSONObject(); me.put("inspect", on); save(); } catch (Exception ignored) { } emitState(); }

    void setPushToken(String token) {
        try {
            if (me == null) me = new JSONObject();
            me.put("fcmToken", token == null ? "" : token);
            save();
        } catch (Exception ignored) { }
        if (registered()) guarded(() -> call("POST", "/push-token", obj("fcm_token", token == null || token.isEmpty() ? JSONObject.NULL : token), true, ""));
        else emitState();
    }

    private boolean senderIsMain(String id) {
        for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && id.equals(d.optString("device_id", d.optString("id"))) && d.optBoolean("is_main") && "active".equals(d.optString("status", "active"))) return true; }
        return false;
    }

    /** 2.8.45 kill switch (main only): the device is told, end-to-end encrypted, to erase its API keys and synced data, then removed from the group.
     *  A device that has not been approved yet only gets removed. The relay keeps the erase order until the device fetches it. */
    void kill(String deviceId) {
        guarded(() -> {
            requireMain();
            refreshDevices();
            JSONObject target = findDevice(deviceId);
            if (target == null) throw new Exception("기기를 찾을 수 없습니다");
            if (deviceId.equals(me.getString("deviceId"))) throw new Exception("메인 폰 자신은 킬 스위치 대상이 아닙니다");
            if ("active".equals(target.optString("status", "active")) && !isWipePending(deviceId)) {
                String body = obj("kind", "wipe", "from", "main", "ts", System.currentTimeMillis()).toString();
                call("POST", "/events", obj("to_device", deviceId, "type", "change", "ciphertext", encryptFor(target, "change", body)), true, "(킬 스위치 → " + displayName(target) + ") " + body);
                JSONArray waiting = pendingWipes(); waiting.put(obj("id", deviceId, "name", displayName(target), "ts", System.currentTimeMillis()));
                me.put("wipePending", waiting); save();
                return;   // removed from the group when it answers "wiped" (poll), or by a second press
            }
            call("POST", "/devices/revoke", obj("device_id", deviceId), true, "");
            dropWipePending(deviceId);
            refreshDevices();
        });
    }

    private JSONArray pendingWipes() { JSONArray a = me == null ? null : me.optJSONArray("wipePending"); return a == null ? new JSONArray() : a; }
    private boolean isWipePending(String id) { JSONArray a = pendingWipes(); for (int i = 0; i < a.length(); i++) { JSONObject w = a.optJSONObject(i); if (w != null && id.equals(w.optString("id"))) return true; } return false; }
    private void dropWipePending(String id) throws Exception {
        JSONArray a = pendingWipes(), next = new JSONArray();
        for (int i = 0; i < a.length(); i++) { JSONObject w = a.optJSONObject(i); if (w != null && !id.equals(w.optString("id"))) next.put(w); }
        if (me != null) { me.put("wipePending", next); save(); }
    }

    private void requireMain() throws Exception { if (!registered() || !me.optBoolean("isMain")) throw new Exception("메인 기기에서만 할 수 있습니다"); }

    private JSONObject findDevice(String id) {
        for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && id.equals(d.optString("device_id", d.optString("id")))) return d; }
        return null;
    }

    // ---------- events: end-to-end encrypted ----------
    // blob = base64( 0x01 | ephemeral X25519 public (32) | AES-GCM nonce (12) | ciphertext+tag ); see RELAY-E2E-FORMAT.md
    private byte[] eventKey(byte[] shared, byte[] eph, byte[] recipientEnc) throws Exception {
        byte[] salt = new byte[64];
        System.arraycopy(eph, 0, salt, 0, 32);
        System.arraycopy(recipientEnc, 0, salt, 32, 32);
        return Hkdf.computeHkdf("HmacSha256", shared, salt, utf8("PENNY-EVENT-v1"), 32);
    }

    static byte[] aad(String from, String to, String type) { return utf8("PENNY-EVENT-v1\n" + from + "\n" + to + "\n" + type); }

    String encryptFor(JSONObject recipient, String type, String bodyJson) throws Exception {
        String from = me.getString("deviceId"), to = recipient.optString("device_id", recipient.optString("id"));
        long ts = System.currentTimeMillis();
        String sigText = "PENNY-EVENT-v1\n" + from + "\n" + to + "\n" + type + "\n" + ts + "\n" + bodyJson;
        JSONObject inner = obj("from", from, "type", type, "ts", ts, "body", bodyJson, "sig", b64(sign(utf8(sigText))));
        byte[] recipientEnc = unb64(recipient.getString("enc_pub")), ephPriv = X25519.generatePrivateKey(), eph = X25519.publicFromPrivate(ephPriv);
        byte[] key = eventKey(X25519.computeSharedSecret(ephPriv, recipientEnc), eph, recipientEnc), nonce = new byte[12];
        random.nextBytes(nonce);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        c.updateAAD(aad(from, to, type));
        byte[] ct = c.doFinal(utf8(inner.toString())), out = new byte[1 + 32 + 12 + ct.length];
        out[0] = 1;
        System.arraycopy(eph, 0, out, 1, 32);
        System.arraycopy(nonce, 0, out, 33, 12);
        System.arraycopy(ct, 0, out, 45, ct.length);
        return b64(out);
    }

    private JSONObject decrypt(JSONObject ev) throws Exception {
        byte[] blob = unb64(ev.getString("ciphertext"));
        if (blob.length < 45 + 16 || blob[0] != 1) throw new Exception("unknown format");
        String from = ev.getString("from_device"), type = ev.getString("type"), to = me.getString("deviceId");
        byte[] eph = java.util.Arrays.copyOfRange(blob, 1, 33), nonce = java.util.Arrays.copyOfRange(blob, 33, 45);
        byte[] myEnc = unb64(me.getString("encPub")), key = eventKey(X25519.computeSharedSecret(unb64(me.getString("encPriv")), eph), eph, myEnc);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        c.updateAAD(aad(from, to, type));
        JSONObject inner = new JSONObject(new String(c.doFinal(blob, 45, blob.length - 45), StandardCharsets.UTF_8));
        // the sender signed the content inside the ciphertext: it must be a device of our group whose key the main certified
        if (!from.equals(inner.optString("from"))) throw new Exception("sender mismatch");
        JSONObject sender = findDevice(from);
        if (sender == null) { refreshDevices(); sender = findDevice(from); }
        if (sender == null) throw new Exception("unknown sender");
        String sigText = "PENNY-EVENT-v1\n" + from + "\n" + to + "\n" + type + "\n" + inner.getLong("ts") + "\n" + inner.getString("body");
        new Ed25519Verify(unb64(sender.getString("sign_pub"))).verify(unb64(inner.getString("sig")), utf8(sigText));
        return inner;
    }

    /** Sends one event to every other active device (or to one). The plaintext is kept in the transmission log so the user can see what was sent. */
    void send(String type, String bodyJson, String onlyTo) {
        guarded(() -> {
            if (!registered() || !"active".equals(me.optString("status", "active"))) throw new Exception("먼저 서버에 등록하세요");
            if (!type.equals("change") && !type.equals("alarm")) throw new Exception("bad type");
            if (bodyJson.length() > 40_000) throw new Exception("내용이 너무 깁니다");
            refreshDevices();
            int sent = 0;
            for (int i = 0; i < devices.length(); i++) {
                JSONObject d = devices.getJSONObject(i);
                String id = d.optString("device_id", d.optString("id"));
                if (id.equals(me.getString("deviceId")) || !"active".equals(d.optString("status", "active"))) continue;
                if (onlyTo != null && !onlyTo.isEmpty() && !onlyTo.equals(id)) continue;
                call("POST", "/events", obj("to_device", id, "type", type, "ciphertext", encryptFor(d, type, bodyJson)), true, "(암호화 전 내용 → " + displayName(d) + ") " + bodyJson);
                sent++;
            }
            if (sent == 0) throw new Exception("받을 다른 기기가 없습니다");
        });
    }

    /** Fetches, decrypts and acknowledges what other devices sent; the page receives the plain events. */
    void poll() {
        guarded(() -> {
            if (!registered() || !"active".equals(me.optString("status", "active"))) return;
            JSONArray got = new JSONArray();
            JSONArray ids = new JSONArray();
            int changes = 0;
            boolean wipe = false;
            String wipeFrom = "";
            java.util.List<String> erased = new java.util.ArrayList<>();
            long cursor = me.optLong("cursor");
            for (int round = 0; round < 6; round++) {
                JSONObject r = call("GET", "/events?since=" + cursor + "&limit=50", null, true, "");
                JSONArray list = r.optJSONArray("events");
                if (list == null || list.length() == 0) break;
                for (int i = 0; i < list.length(); i++) {
                    JSONObject ev = list.getJSONObject(i);
                    long id = ev.getLong("id");
                    cursor = Math.max(cursor, id);
                    ids.put(id);
                    try {
                        JSONObject inner = decrypt(ev);
                        if ("change".equals(ev.getString("type"))) {
                            boolean erase = false;
                            try { erase = "wipe".equals(new JSONObject(inner.getString("body")).optString("kind")); } catch (Exception ignored) { }
                            if (erase) { String sender = ev.getString("from_device"); if (senderIsPc(sender) || (!me.optBoolean("isMain") && senderIsMain(sender))) { wipe = true; wipeFrom = sender; } else log("LOCAL", "/events/wipe#" + id, 0, 0, 0, 0, "", "", "", "PC나 메인 폰이 아닌 기기의 초기화 요청을 무시했습니다"); continue; }
                            boolean done = false;
                            try { done = "wiped".equals(new JSONObject(inner.getString("body")).optString("kind")); } catch (Exception ignored) { }
                            if (done) { if (me.optBoolean("isMain") && isWipePending(ev.getString("from_device"))) erased.add(ev.getString("from_device")); continue; }
                            if (applyProfile(ev.getString("from_device"), inner.getString("body"))) continue;   // 2.8.62: device names stay here
                            inboxAdd(obj("id", id, "from", ev.getString("from_device"), "type", "change", "ts", inner.getLong("ts"), "body", inner.getString("body"))); changes++; continue; }
                        JSONObject received = obj("id", id, "from", ev.getString("from_device"), "type", ev.getString("type"), "ts", inner.getLong("ts"), "body", inner.getString("body"));
                        FlowHistory.record(ctx, received);
                        got.put(received);
                    } catch (Exception e) {
                        log("LOCAL", "/events/decrypt#" + id, 0, 0, 0, 0, "", "", "", "이벤트를 풀지 못해 버립니다: " + e.getMessage());
                    }
                }
                if (!r.optBoolean("more")) break;
            }
            if (ids.length() > 0) {
                call("POST", "/events/ack", obj("ids", ids), true, "");
                me.put("cursor", cursor);
                save();
            }
            if (got.length() > 0) listener.event("__relayEvents", got.toString());
            if (changes > 0) listener.event("__relayChanges", "1");
            // 2.8.57: devices that confirmed the erase leave the group now
            for (String gone : erased) { try { call("POST", "/devices/revoke", obj("device_id", gone), true, "(초기화 확인 → 해제)"); dropWipePending(gone); } catch (Exception ignored) { } }
            if (!erased.isEmpty()) { try { refreshDevices(); } catch (Exception ignored) { } }
            try { syncProfiles(); } catch (Exception ignored) { }   // the main passes names it just learned on to the others
            if (wipe) {   // tell the sender it happened, then erase
                try { JSONObject to = findDevice(wipeFrom); if (to != null) { String body = obj("kind", "wiped", "from", "mobile", "ts", System.currentTimeMillis()).toString(); call("POST", "/events", obj("to_device", wipeFrom, "type", "change", "ciphertext", encryptFor(to, "change", body)), true, "(초기화 완료 알림) " + body); } } catch (Exception ignored) { }
                if (onWipe != null) { Runnable job = onWipe; new Thread(job, "penny-wipe").start(); }
            }
        });
    }

    // ---------- 2.8.62 device names: the server holds labels only, real names travel end-to-end encrypted (RELAY-E2E-FORMAT.md "기기 이름") ----------
    private static String idOf(JSONObject d) { return d.optString("device_id", d.optString("id")); }
    private String myLabel() throws Exception { return DeviceNames.label(deviceIdOf(me.getString("signPub")), "mobile"); }

    private java.util.Map<String, DeviceNames.Entry> names() {
        java.util.Map<String, DeviceNames.Entry> map = new java.util.HashMap<>();
        JSONObject o = me == null ? null : me.optJSONObject("names");
        if (o != null) for (java.util.Iterator<String> it = o.keys(); it.hasNext(); ) { String id = it.next(); JSONObject e = o.optJSONObject(id); if (e != null) map.put(id, new DeviceNames.Entry(id, e.optString("name"), e.optLong("ts"))); }
        return map;
    }

    private void putNames(java.util.Map<String, DeviceNames.Entry> map) throws Exception {
        JSONObject o = new JSONObject();
        for (DeviceNames.Entry e : map.values()) o.put(e.device, obj("name", e.name, "ts", e.ts));
        me.put("names", o);
    }

    String displayName(JSONObject d) { return d == null ? "" : DeviceNames.display(names(), idOf(d), d.optString("name")); }

    private String ownDisplay() {
        try { return DeviceNames.display(names(), me.getString("deviceId"), myLabel()); } catch (Exception e) { return ""; }
    }

    /** The device list for the page: the local name in "name", what the server holds in "label". */
    private JSONArray devicesForUi() {
        JSONArray out = new JSONArray();
        java.util.Map<String, DeviceNames.Entry> map = names();
        for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.optJSONObject(i);
            if (d == null) continue;
            try { JSONObject c = new JSONObject(d.toString()); c.put("label", d.optString("name")).put("name", DeviceNames.display(map, idOf(d), d.optString("name"))); out.put(c); } catch (Exception ignored) { }
        }
        return out;
    }

    private static String profileBody(java.util.Collection<DeviceNames.Entry> entries) {
        JSONArray a = new JSONArray();
        for (DeviceNames.Entry e : entries) a.put(obj("device", e.device, "name", e.name, "ts", e.ts));
        return obj("kind", "profile", "names", a).toString();
    }

    /** A received {"kind":"profile"} change, merged by the rules in DeviceNames.merge. True when the body was a profile (it never reaches the page). */
    private boolean applyProfile(String sender, String body) {
        JSONObject b;
        try { b = new JSONObject(body); } catch (Exception e) { return false; }
        if (!"profile".equals(b.optString("kind"))) return false;
        JSONArray a = b.optJSONArray("names");
        java.util.List<DeviceNames.Entry> incoming = new ArrayList<>();
        if (a != null) for (int i = 0; i < a.length(); i++) { JSONObject e = a.optJSONObject(i); if (e != null) incoming.add(new DeviceNames.Entry(e.optString("device"), e.optString("name"), e.optLong("ts"))); }
        java.util.Map<String, DeviceNames.Entry> map = names();
        if (DeviceNames.merge(map, sender, senderIsMain(sender), incoming) > 0) { try { putNames(map); save(); } catch (Exception ignored) { } }
        return true;
    }

    /**
     * Sends this phone's own name (the main phone: its whole name map) to every active device that has not got the current one.
     * profileSent keeps, per device, the newest ts already sent, so a changed name goes out again.
     */
    private void syncProfiles() throws Exception {
        if (!registered() || !"active".equals(me.optString("status", "active"))) return;
        String myId = me.getString("deviceId");
        java.util.Map<String, DeviceNames.Entry> map = names();
        java.util.function.Supplier<String> source = ownName;
        String own = source == null ? "" : DeviceNames.clean(source.get());
        if (!own.isEmpty() && !own.equals(me.optString("ownName"))) {   // this phone's own name is new or was changed in settings
            map.put(myId, new DeviceNames.Entry(myId, own, System.currentTimeMillis()));
            putNames(map);
            me.put("ownName", own);
            save();
        }
        java.util.List<DeviceNames.Entry> payload = new ArrayList<>();
        if (me.optBoolean("isMain")) payload.addAll(map.values());
        else if (map.containsKey(myId)) payload.add(map.get(myId));
        if (payload.isEmpty()) return;
        long version = 0;
        for (DeviceNames.Entry e : payload) version = Math.max(version, e.ts);
        String body = profileBody(payload);
        JSONObject sentTo = me.optJSONObject("profileSent");
        if (sentTo == null) sentTo = new JSONObject();
        boolean changed = false;
        for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.optJSONObject(i);
            if (d == null) continue;
            String id = idOf(d);
            if (id.equals(myId) || !"active".equals(d.optString("status", "active")) || sentTo.optLong(id) >= version) continue;
            try {
                call("POST", "/events", obj("to_device", id, "type", "change", "ciphertext", encryptFor(d, "change", body)), true, "(기기 이름 → " + displayName(d) + ") " + body);
                sentTo.put(id, version);
                changed = true;
            } catch (Exception ignored) { }   // tried again on the next refresh
        }
        if (changed) { me.put("profileSent", sentTo); save(); }
    }

    /**
     * Main phone only: a device whose server name is not its label (registered before 2.8.62) gets its old name copied
     * into the local map and sent to the others end-to-end encrypted; then the server name is replaced by the label.
     */
    private void migrateLabels() throws Exception {
        if (!me.optBoolean("isMain")) return;
        java.util.Map<String, DeviceNames.Entry> map = names();
        JSONObject tried = me.optJSONObject("labelTried");
        if (tried == null) tried = new JSONObject();
        java.util.List<String[]> todo = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.optJSONObject(i);
            if (d == null) continue;
            String id = idOf(d), label = DeviceNames.label(id, d.optString("kind")), old = DeviceNames.clean(d.optString("name"));
            if (id.isEmpty() || label.equals(d.optString("name")) || tried.has(id)) continue;
            if (!old.isEmpty() && !map.containsKey(id)) map.put(id, new DeviceNames.Entry(id, old, now));
            todo.add(new String[]{id, label});
        }
        if (todo.isEmpty()) return;
        putNames(map);
        save();
        syncProfiles();
        for (String[] t : todo) {
            try { call("POST", "/devices/rename", obj("device_id", t[0], "name", t[1]), true, "(서버의 기기 이름을 라벨로 교체)"); tried.put(t[0], now); }
            catch (Exception e) { if (lastHttp >= 400) tried.put(t[0], now); }   // refused: not asked again; no connection: next refresh
        }
        me.put("labelTried", tried);
        save();
        refreshDevices();
    }

    // ---------- changes from other devices wait here until the page applies them ----------
    private synchronized void inboxAdd(JSONObject ev) {
        try { Files.write(new File(root, "inbox.jsonl").toPath(), (ev + "\n").getBytes(StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (Exception ignored) { }
    }

    synchronized JSONArray inboxDrain() {
        JSONArray out = new JSONArray();
        try {
            File f = new File(root, "inbox.jsonl");
            if (!f.isFile()) return out;
            for (String line : Files.readAllLines(f.toPath(), StandardCharsets.UTF_8)) { try { if (out.length() < 200) out.put(new JSONObject(line)); } catch (Exception ignored) { } }
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        } catch (Exception ignored) { }
        return out;
    }

    // ---------- automatic link with a PC that is paired over the LAN ----------
    /** What this (main) phone tells a LAN-paired PC so that it can join the group by itself. */
    JSONObject handshakeInfo() {
        if (!registered() || !me.optBoolean("isMain") || !"active".equals(me.optString("status", "active"))) return null;
        try { return obj("groupId", me.getString("groupId"), "mainSignPub", me.getString("signPub")); } catch (Exception e) { return null; }
    }

    /** Approve exactly the pending device whose id and signing key the PC itself reported over the authenticated LAN link. */
    void approveTrusted(String deviceId, String signPub) {
        for (int i = 0; i < 40 && busy; i++) { try { Thread.sleep(250); } catch (InterruptedException e) { return; } }
        guarded(() -> {
            requireMain();
            refreshDevices();
            JSONObject target = findDevice(deviceId);
            if (target == null) throw new Exception("PC가 서버에 아직 참여 요청을 보내지 않았습니다");
            if (!signPub.equals(target.optString("sign_pub"))) throw new Exception("PC의 서버 키가 LAN으로 받은 키와 달라 승인하지 않았습니다");
            if ("active".equals(target.optString("status"))) return;
            // 2.8.57: up to MAX_PCS PCs per main phone (2.8.45 allowed one).
            int pcs = 0;
            for (int i = 0; i < devices.length(); i++) { JSONObject d = devices.optJSONObject(i); if (d != null && "pc".equals(d.optString("kind")) && "active".equals(d.optString("status", "active")) && !deviceId.equals(d.optString("device_id", d.optString("id")))) pcs++; }
            if (pcs >= MAX_PCS) throw new Exception("PC는 " + MAX_PCS + "대까지 연결할 수 있습니다. 기기 목록에서 먼저 한 대를 해제하세요");
            long issued = System.currentTimeMillis();
            String payload = certPayload(me.getString("groupId"), deviceId, target.getString("kind"), target.getString("sign_pub"), target.getString("enc_pub"), issued);
            call("POST", "/devices/approve", obj("device_id", deviceId, "cert_issued_at", issued, "cert", b64(sign(utf8(payload)))), true, "");
            refreshDevices();
        });
    }

    JSONObject newTestEvent() { return obj("test", UUID.randomUUID().toString().substring(0, 8), "text", "중계 서버 시험 메시지"); }
}
