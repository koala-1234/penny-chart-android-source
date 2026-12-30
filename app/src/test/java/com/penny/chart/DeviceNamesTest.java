package com.penny.chart;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

public class DeviceNamesTest {
    private static final String PHONE = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    private static final String PC = "ff00aa11bb22cc33dd44ee55ff667788";
    private static final String MAIN = "0c0ffee0000000000000000000000000";

    private static DeviceNames.Entry e(String device, String name, long ts) { return new DeviceNames.Entry(device, name, ts); }

    @Test public void labelFormat() {
        assertEquals("Phone-A1B2", DeviceNames.label(PHONE, "mobile"));
        assertEquals("PC-FF00", DeviceNames.label(PC, "pc"));
        assertEquals("Phone-0C0F", DeviceNames.label(MAIN, ""));
    }

    @Test public void nameCleanup() {
        assertEquals("Galaxy S24", DeviceNames.clean("  Gal\u0000axy\n S24\u007f \t"));
        assertEquals("", DeviceNames.clean(" \u0001\r\n "));
        assertEquals("", DeviceNames.clean(null));
        String longName = new String(new char[70]).replace('\0', 'x');
        assertEquals(64, DeviceNames.clean(longName).length());
        assertEquals("한글 이름", DeviceNames.clean("한글 이름"));
    }

    @Test public void senderMayNameOnlyItself() {
        Map<String, DeviceNames.Entry> map = new HashMap<>();
        int n = DeviceNames.merge(map, PHONE, false, Arrays.asList(e(PHONE, "내 폰", 10), e(PC, "가짜 PC 이름", 10)));
        assertEquals(1, n);
        assertEquals("내 폰", map.get(PHONE).name);
        assertNull(map.get(PC));
    }

    @Test public void mainMayNameAnyDevice() {
        Map<String, DeviceNames.Entry> map = new HashMap<>();
        map.put(PC, e(PC, "사무실 PC", 5));
        int n = DeviceNames.merge(map, MAIN, true, Arrays.asList(e(PHONE, "아이 폰", 20), e(PC, "거실 PC", 30), e(MAIN, "메인", 30)));
        assertEquals(3, n);
        assertEquals("아이 폰", map.get(PHONE).name);
        assertEquals("거실 PC", map.get(PC).name);
        assertEquals(30, map.get(PC).ts);
    }

    @Test public void newerTsWins() {
        Map<String, DeviceNames.Entry> map = new HashMap<>();
        DeviceNames.merge(map, PHONE, false, Collections.singletonList(e(PHONE, "새 이름", 200)));
        assertEquals(0, DeviceNames.merge(map, PHONE, false, Collections.singletonList(e(PHONE, "옛 이름", 100))));
        assertEquals(0, DeviceNames.merge(map, MAIN, true, Collections.singletonList(e(PHONE, "같은 시각", 200))));
        assertEquals("새 이름", map.get(PHONE).name);
        assertEquals(1, DeviceNames.merge(map, MAIN, true, Collections.singletonList(e(PHONE, "메인이 바꾼 이름", 300))));
        assertEquals("메인이 바꾼 이름", map.get(PHONE).name);
    }

    @Test public void emptyOrBrokenEntriesAreSkipped() {
        Map<String, DeviceNames.Entry> map = new HashMap<>();
        int n = DeviceNames.merge(map, MAIN, true, Arrays.asList(e(PHONE, " \n ", 10), e("", "이름", 10), e(PC, "이름", 0), null));
        assertEquals(0, n);
        assertFalse(map.containsKey(PHONE));
        assertEquals(1, DeviceNames.merge(map, PHONE, false, Collections.singletonList(e(PHONE, "  깨끗한\u0007 이름 ", 10))));
        assertEquals("깨끗한 이름", map.get(PHONE).name);
    }

    @Test public void displayPrefersLocalName() {
        Map<String, DeviceNames.Entry> map = new HashMap<>();
        assertEquals("PC-FF00", DeviceNames.display(map, PC, "PC-FF00"));
        map.put(PC, e(PC, "서재 PC", 1));
        assertEquals("서재 PC", DeviceNames.display(map, PC, "PC-FF00"));
    }
}
