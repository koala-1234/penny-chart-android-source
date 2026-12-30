package com.penny.chart;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.lang.reflect.Field;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class LockSessionTests {
    @Test public void screenOffKeepsSessionButThirtyMinutesAndCloseRequireAuthentication()throws Exception{
        Field auth=AppLock.class.getDeclaredField("authenticated"),left=AppLock.class.getDeclaredField("lastInputAt");auth.setAccessible(true);left.setAccessible(true);
        boolean was=auth.getBoolean(null);long before=left.getLong(null);
        try{
            AppLock.clearSession();assertTrue(AppLock.needsAuthentication(1000));
            auth.setBoolean(null,true);left.setLong(null,1000);
            assertFalse(AppLock.needsAuthentication(1000+60000));assertFalse(AppLock.needsAuthentication(1000+29*60000));
            assertTrue(AppLock.needsAuthentication(1000+30*60000));
            AppLock.clearSession();assertTrue(AppLock.needsAuthentication(1001));
        }finally{auth.setBoolean(null,was);left.setLong(null,before);}
    }
}
