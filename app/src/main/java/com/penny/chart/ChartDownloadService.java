package com.penny.chart;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.*;

/** Keeps an already started chart download alive while the display is off. */
public final class ChartDownloadService extends Service {
    static volatile boolean alive;
    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;
    private final Handler timer=new Handler(Looper.getMainLooper());
    @Override public void onCreate(){
        super.onCreate();
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("chart-download","차트 자료 받기",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n=new Notification.Builder(this,"chart-download").setSmallIcon(com.penny.chart.R.drawable.ic_penny).setColor(0xFFE5383B).setContentTitle("Penny 차트 자료 받는 중")
            .setContentText("화면이 꺼져도 계속 받습니다 · 앱에서 중단할 수 있습니다").setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).build();
        try{if(Build.VERSION.SDK_INT>=29)startForeground(72,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);else startForeground(72,n);}
        catch(RuntimeException denied){stopSelf();return;}
        cpu=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"Penny:ChartDownload");
        cpu.acquire(6*60*60*1000L);
        WifiManager wm=(WifiManager)getApplicationContext().getSystemService(WIFI_SERVICE);
        if(wm!=null){wifi=wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF,"Penny:ChartDownload");wifi.acquire();}
        alive=true;
        timer.postDelayed(this::stopSelf,6*60*60*1000L-10000);
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){return START_NOT_STICKY;}
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onTaskRemoved(Intent intent){AppLock.clearSession(this);stopSelf();}
    @Override public void onTimeout(int startId,int type){stopSelf();}
    @Override public void onDestroy(){
        alive=false;timer.removeCallbacksAndMessages(null);
        if(cpu!=null&&cpu.isHeld())cpu.release();if(wifi!=null&&wifi.isHeld())wifi.release();
        stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
