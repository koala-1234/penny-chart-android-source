package com.penny.chart;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;

import org.junit.Test;

/** PC pairing only talks to private LAN addresses, keys are never shown in full, and the relay wire format stays the PC's. */
public class SyncSecurityTest {
    @Test public void pairingAcceptsOnlyPrivateLanAddresses() {
        for (String ok : new String[]{"10.0.0.5", "192.168.0.10", "172.16.1.1", "172.31.255.254"}) assertTrue(ok, PcSync.privateHost(ok));
        for (String bad : new String[]{"8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.0.1", "pc.local", "", "10.0.0", "10.0.0.256", "010.0.0.1", "192.168.0.1:443"})
            assertFalse(bad, PcSync.privateHost(bad));
        assertFalse(PcSync.privateHost(null));
        assertEquals(BuildConfig.DEBUG, PcSync.privateHost("127.0.0.1"));   // loopback only in debug builds (tests)
    }
    @Test public void keysAreMasked() {
        assertEquals("", PcSync.mask(""));
        assertEquals("", PcSync.mask(null));
        assertEquals("••••", PcSync.mask("short"));
        assertEquals("••••", PcSync.mask("12345678"));
        assertEquals("••••6789", PcSync.mask("abcdefg-123456789"));
    }
    @Test public void relayFormatMatchesRelayE2eFormatMd() {
        assertEquals("PENNY-CERT-v1\ng\nid\nmobile\nS\nE\n42", RelayLink.certPayload("g", "id", "mobile", "S", "E", 42));
        assertEquals("PENNY-EVENT-v1\nA\nB\nchange", new String(RelayLink.aad("A", "B", "change"), StandardCharsets.UTF_8));
    }
}
