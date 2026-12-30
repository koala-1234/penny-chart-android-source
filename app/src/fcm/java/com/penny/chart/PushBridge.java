package com.penny.chart;

import android.content.Context;
import android.util.Log;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

/** Only compiled when app/google-services.json exists (see app/build.gradle.kts). Fetches the FCM token and hands it to the relay link. */
public final class PushBridge {
    private PushBridge() { }

    public static void start(Context context) {
        try {
            if (FirebaseApp.getApps(context).isEmpty()) FirebaseApp.initializeApp(context);
            FirebaseMessaging.getInstance().getToken()
                    .addOnSuccessListener(token -> { if (token != null && !token.isEmpty()) new RelayLink(context, (fn, v) -> { }).setPushToken(token); })
                    .addOnFailureListener(e -> Log.w("PennyPush", "FCM token failed: " + e));
        } catch (Throwable e) {
            Log.w("PennyPush", "FCM start failed: " + e);
        }
    }
}
