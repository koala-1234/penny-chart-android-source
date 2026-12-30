package com.penny.chart;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

/**
 * Opens the app with the phone's own fingerprint (or its screen lock). Nothing is stored by the app: the system decides.
 * A cover view hides the screen (and the recent-apps thumbnail) until the check succeeds. It asks again only when the phone's screen
 * stayed off for {@link #RELOCK_MS} (or the app sat untouched in the foreground that long, or it was swiped away from the recent apps).
 * Pulling down the notification shade, switching apps or a short screen-off never locks; the state survives the system killing the process.
 */
final class AppLock {
    private static final long RELOCK_MS = 30 * 60_000;
    private final FragmentActivity activity;
    private final SharedPreferences prefs;
    private final LinearLayout cover;
    private final TextView hint;
    private final Runnable onChange;
    private static long lastInputAt;
    private final android.os.Handler idleHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable idleCheck = () -> { if (enabled() && lastInputAt > 0 && android.os.SystemClock.elapsedRealtime() - lastInputAt >= RELOCK_MS) lock(); };
    void onInput() { if (!locked && !prompting) { lastInputAt=android.os.SystemClock.elapsedRealtime(); idleHandler.removeCallbacks(idleCheck); idleHandler.postDelayed(idleCheck,RELOCK_MS); } }
    private boolean prompting;
    private volatile boolean locked;   // read from the JavaScript bridge thread

    AppLock(FragmentActivity activity, FrameLayout root, Runnable onChange) {
        this.activity = activity;
        this.onChange = onChange;
        this.prefs = activity.getSharedPreferences("applock", Context.MODE_PRIVATE);
        cover = new LinearLayout(activity);
        cover.setOrientation(LinearLayout.VERTICAL);
        cover.setGravity(Gravity.CENTER);
        cover.setBackgroundColor(Color.rgb(16, 20, 28));
        cover.setClickable(true);
        hint = new TextView(activity);
        hint.setTextColor(Color.rgb(155, 168, 187));
        hint.setTextSize(15);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(48, 0, 48, 0);
        hint.setVisibility(View.GONE);
        cover.addView(hint, new LinearLayout.LayoutParams(-2, -2));
        cover.setVisibility(View.GONE);
        root.addView(cover, new FrameLayout.LayoutParams(-1, -1));
        android.content.IntentFilter f = new android.content.IntentFilter(); f.addAction(android.content.Intent.ACTION_SCREEN_OFF); f.addAction(android.content.Intent.ACTION_SCREEN_ON);
        try { activity.registerReceiver(screenReceiver, f); receiverOn = true; } catch (Throwable ignored) { }
    }

    /** Wall-clock time the screen went off (0 = on). The decision is stored, so a killed process still knows. */
    private boolean receiverOn;
    private final android.content.BroadcastReceiver screenReceiver = new android.content.BroadcastReceiver() {
        @Override public void onReceive(Context c, android.content.Intent i) {
            long now = System.currentTimeMillis();
            if (android.content.Intent.ACTION_SCREEN_OFF.equals(i.getAction())) { if (prefs.getLong("offAt", 0) == 0) prefs.edit().putLong("offAt", now).apply(); }
            else settleScreenOff(now);
        }
    };
    /** The screen is on again: was it off long enough to ask for the fingerprint? */
    private void settleScreenOff(long now) {
        long off = prefs.getLong("offAt", 0);
        SharedPreferences.Editor e = prefs.edit();
        if (off > 0 && now - off >= RELOCK_MS) e.putBoolean("mustLock", true);
        e.putLong("offAt", 0).apply();
        e.apply();
    }
    private boolean needsAuth() { return !prefs.getBoolean("authOk", false) || prefs.getBoolean("mustLock", false); }

    private int authenticators() {
        return Build.VERSION.SDK_INT >= 30
                ? BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                : BiometricManager.Authenticators.BIOMETRIC_WEAK;
    }

    /** True when the phone has a fingerprint (or screen lock on Android 11+) that can be used. */
    boolean available() {
        try { return BiometricManager.from(activity).canAuthenticate(authenticators()) == BiometricManager.BIOMETRIC_SUCCESS; } catch (Throwable e) { return false; }
    }

    /** On by default as soon as the phone can do it; the user can switch it off in the settings (after unlocking once). */
    boolean enabled() { return available() && prefs.getBoolean("on", true); }

    boolean isLocked(){return locked;}
    String stateJson() { return "{\"enabled\":" + enabled() + ",\"available\":" + available() + ",\"locked\":" + locked + "}"; }

    /** Settings switch. Both directions ask for the fingerprint, so a stranger cannot switch the lock off. */
    void setEnabled(boolean on) {
        if (on == prefs.getBoolean("on", true) && on == enabled()) { onChange.run(); return; }
        if (!available()) { onChange.run(); return; }
        prompt(ok -> { if (ok) prefs.edit().putBoolean("on", on).apply(); onChange.run(); });
    }

    void onCreate() { if (enabled()) { settleScreenOff(System.currentTimeMillis()); locked = needsAuth(); cover.setVisibility(locked ? View.VISIBLE : View.GONE); } }

    /** Swiped away from the recent apps: ask again next time. */
    static void clearSession(Context c) { c.getSharedPreferences("applock", Context.MODE_PRIVATE).edit().putBoolean("authOk", false).apply(); lastInputAt = 0; }
    void dispose() { idleHandler.removeCallbacksAndMessages(null); if (receiverOn) { try { activity.unregisterReceiver(screenReceiver); } catch (Throwable ignored) { } receiverOn = false; } }
    void onClose() { idleHandler.removeCallbacksAndMessages(null); }   // leaving with Back keeps the session: only the screen-off time, a swipe away or 30 idle minutes lock

    void onPause() {
        if (!enabled()) return;
        idleHandler.removeCallbacks(idleCheck);
    }

    void onResume() {
        if (!enabled()) { cover.setVisibility(View.GONE); locked = false; return; }
        long now = android.os.SystemClock.elapsedRealtime();
        settleScreenOff(System.currentTimeMillis());   // resumed = the screen is on
        if (prompting) return;
        if (locked || needsAuth()) { lock(); } else { cover.setVisibility(View.GONE); idleHandler.removeCallbacks(idleCheck); idleHandler.postDelayed(idleCheck, lastInputAt > 0 ? Math.max(1, RELOCK_MS - (now - lastInputAt)) : RELOCK_MS); }
    }

    private void lock() {
        locked = true;
        cover.setVisibility(View.VISIBLE);
        onChange.run();
        activity.getWindow().getDecorView().post(() -> prompt(ok -> { }));
    }

    interface Result { void done(boolean ok); }

    private void prompt(Result result) {
        if (prompting) return;
        prompting = true;
        BiometricPrompt.PromptInfo.Builder info = new BiometricPrompt.PromptInfo.Builder().setTitle("Penny Chart").setSubtitle("지문 또는 화면 잠금으로 확인합니다")
                .setAllowedAuthenticators(authenticators());
        if (Build.VERSION.SDK_INT < 30) info.setNegativeButtonText("취소");
        BiometricPrompt p = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                prompting = false;
                locked = false;
                prefs.edit().putBoolean("authOk", true).putBoolean("mustLock", false).apply(); lastInputAt=android.os.SystemClock.elapsedRealtime(); idleHandler.postDelayed(idleCheck,RELOCK_MS);
                cover.setVisibility(View.GONE);
                onChange.run();
                if (result != null) result.done(true);
            }
            @Override public void onAuthenticationError(int code, CharSequence message) {
                prompting = false;
                android.util.Log.w("PennyLock", "authentication error " + code + ": " + message + " (locked=" + locked + ")");
                if (result != null) result.done(false);
                if (!locked) return;
                if (code == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL || code == BiometricPrompt.ERROR_NO_BIOMETRICS || code == BiometricPrompt.ERROR_HW_NOT_PRESENT) {
                    // the phone has no screen lock any more, so there is nothing to check against: open, and ask again next time
                    locked = false; cover.setVisibility(View.GONE); hint.setVisibility(View.GONE); onChange.run();
                    android.widget.Toast.makeText(activity, "휴대폰에 화면 잠금이 없어 앱 잠금을 건너뜁니다", android.widget.Toast.LENGTH_LONG).show();
                    return;
                }
                // cancelled (by the person or by the system), sensor busy, too many tries ...: stay covered and let a tap try again. Closing the app here made it shut right after opening on some phones.
                String why = code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_CANCELED || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON ? "인증이 취소되었습니다"
                        : code == BiometricPrompt.ERROR_LOCKOUT || code == BiometricPrompt.ERROR_LOCKOUT_PERMANENT ? "시도 횟수를 넘어 잠시 잠겼습니다" : "인증하지 못했습니다";
                hint.setText(why + "\n\n화면을 눌러 다시 인증하세요");
                hint.setVisibility(View.VISIBLE);
                cover.setOnClickListener(v -> { hint.setVisibility(View.GONE); prompt(null); });
            }
        });
        try { p.authenticate(info.build()); } catch (Throwable e) { prompting = false; if (result != null) result.done(false); }
    }
}
