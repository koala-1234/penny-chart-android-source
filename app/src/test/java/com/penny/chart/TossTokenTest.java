package com.penny.chart;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** 2.8.68/2.8.69: what a Toss 401 means when the PC and the phone share one key (only one token lives at a time). */
public class TossTokenTest {
    private static final long NOW = 1_800_000_000_000L, HOUR = 3_600_000L;

    private static int d(boolean newer, boolean token, long expires, boolean background, long reclaimAt, long lastReissue) {
        return StockData.on401(newer, token, NOW, expires, background, reclaimAt, lastReissue);
    }

    @Test public void parallelReadAlreadyReissuedUsesThatToken() {
        assertEquals(StockData.T401_USE_NEWER, d(true, true, NOW + HOUR, false, NOW - 1000, 0));
    }
    @Test public void liveTokenRejectedWithoutOpenMeansThePcTookIt() {
        assertEquals(StockData.T401_YIELD, d(false, true, NOW + HOUR, false, 0, 0));
    }
    @Test public void openingTheAppTakesItBackAtOnce() {
        assertEquals(StockData.T401_TAKE, d(false, true, NOW + HOUR, false, NOW - 5000, NOW - 60_000));
    }
    @Test public void reclaimOnlyCountsForThirtySeconds() {
        assertEquals(StockData.T401_YIELD, d(false, true, NOW + HOUR, false, NOW - StockData.RECLAIM_MS, 0));
        assertEquals(StockData.T401_TAKE, d(false, true, NOW + HOUR, false, NOW - StockData.RECLAIM_MS + 1, 0));
    }
    @Test public void backgroundDownloadsNeverTakeIt() {
        assertEquals(StockData.T401_YIELD, d(false, true, NOW + HOUR, true, NOW - 1000, 0));
    }
    @Test public void expiredTokenIsReissuedOnce() {
        assertEquals(StockData.T401_REISSUE, d(false, true, NOW + 30_000, false, 0, NOW - 11 * 60_000));
        assertEquals(StockData.T401_REISSUE, d(false, false, 0, false, 0, 0));
    }
    @Test public void secondReissueWithinTenMinutesRests() {
        assertEquals(StockData.T401_PAUSE, d(false, false, 0, false, 0, NOW - 60_000));
    }
    @Test public void openOverridesTheRest() {
        assertEquals(StockData.T401_TAKE, d(false, false, 0, false, NOW - 1000, NOW - 60_000));
    }
}
