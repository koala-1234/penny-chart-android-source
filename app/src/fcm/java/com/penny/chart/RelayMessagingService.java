package com.penny.chart;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.app.PendingIntent;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Content-free pushes from the relay ({t:new_event|device_request|device_approved}). The phone fetches the encrypted events itself,
 * decrypts them locally and shows alarms as notifications; the push itself carries no market data.
 */
public final class RelayMessagingService extends FirebaseMessagingService {
    @Override public void onNewToken(String token) {
        new RelayLink(this, (fn, v) -> { }).setPushToken(token);
    }

    @Override public void onMessageReceived(RemoteMessage message) {
        final Context context = getApplicationContext();
        final StringBuilder collected = new StringBuilder();
        RelayLink link = new RelayLink(context, (fn, v) -> { if ("__relayEvents".equals(fn)) collected.append(v); });
        if ("device_request".equals(message.getData().get("t")) || "device_approved".equals(message.getData().get("t"))) { link.refresh(); return; }
        link.poll();   // runs on this worker thread; FCM allows ~20 s
        if (collected.length() == 0) return;
        try {
            JSONArray events = new JSONArray(collected.toString());
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel("price", "Penny 가격 알림", NotificationManager.IMPORTANCE_DEFAULT));   // the same channel as the phone's own price alerts
            for (int i = 0; i < events.length(); i++) {
                JSONObject ev = events.getJSONObject(i);
                if (!"alarm".equals(ev.optString("type"))) continue;
                JSONObject body = new JSONObject(ev.optString("body", "{}"));
                Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                Notification n = new Notification.Builder(context, "price").setSmallIcon(R.drawable.ic_penny)
                        .setContentTitle(body.optString("title", "Penny 알람")).setContentText(body.optString("text", "")).setStyle(new Notification.BigTextStyle().bigText(body.optString("text", ""))).setContentIntent(pi).setAutoCancel(true).build();
                nm.notify((int) (ev.optLong("id") & 0x7fffffff), n);
            }
        } catch (Exception ignored) { }
    }
}
