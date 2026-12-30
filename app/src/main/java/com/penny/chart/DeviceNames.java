package com.penny.chart;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 2.8.62: device names without the relay server. The server only holds a label (Phone-XXXX / PC-XXXX);
 * real display names travel end-to-end encrypted as {"kind":"profile","names":[{device,name,ts}]} change events.
 * Pure Java (no Android, no org.json) so the rules are covered by plain JVM unit tests.
 */
final class DeviceNames {
    private DeviceNames() { }

    static final int MAX_NAME = 64;

    static final class Entry {
        final String device, name;
        final long ts;
        Entry(String device, String name, long ts) { this.device = device == null ? "" : device; this.name = name == null ? "" : name; this.ts = ts; }
    }

    /** The only name the server ever gets: "Phone-XXXX" or "PC-XXXX", XXXX = first 4 characters of the device id, upper case. */
    static String label(String deviceId, String kind) {
        String id = deviceId == null ? "" : deviceId;
        return ("pc".equals(kind) ? "PC-" : "Phone-") + (id.length() > 4 ? id.substring(0, 4) : id).toUpperCase(Locale.ROOT);
    }

    /** Control characters out, trimmed, at most 64 characters. "" means: skip this name. */
    static String clean(String n) {
        String s = n == null ? "" : n.replaceAll("[\\u0000-\\u001f\\u007f]", "").trim();
        return s.length() > MAX_NAME ? s.substring(0, MAX_NAME) : s;
    }

    /**
     * Merges the entries one sender sent. A sender may only name itself, the main device may name any device;
     * per device the entry with the larger ts is kept. Returns how many entries changed the map.
     */
    static int merge(Map<String, Entry> map, String sender, boolean senderIsMain, List<Entry> incoming) {
        int changed = 0;
        if (sender == null || sender.isEmpty() || incoming == null) return 0;
        for (Entry e : incoming) {
            if (e == null || e.device.isEmpty() || e.ts <= 0) continue;
            if (!senderIsMain && !e.device.equals(sender)) continue;
            String name = clean(e.name);
            if (name.isEmpty()) continue;
            Entry old = map.get(e.device);
            if (old != null && old.ts >= e.ts) continue;
            map.put(e.device, new Entry(e.device, name, e.ts));
            changed++;
        }
        return changed;
    }

    /** Local name if known, otherwise what the server holds (usually the label). */
    static String display(Map<String, Entry> map, String deviceId, String serverName) {
        Entry e = deviceId == null ? null : map.get(deviceId);
        if (e != null && !e.name.isEmpty()) return e.name;
        return serverName == null ? "" : serverName;
    }
}
