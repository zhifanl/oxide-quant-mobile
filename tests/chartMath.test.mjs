import assert from "node:assert/strict";
import test from "node:test";
import {
  CHART_RANGES,
  computeChartStats,
  projectXToCandleIndex,
  sliceAndDownsampleCandles,
} from "../src/utils/chartMath.ts";

function makeDailyBars(count, startIso = "2020-01-01T00:00:00Z", inMs = false) {
  const startSec = Math.floor(new Date(startIso).getTime() / 1000);
  const mult = inMs ? 1000 : 1;
  return Array.from({ length: count }, (_, i) => ({
    timestamp: (startSec + i * 86_400) * mult,
    open: 100 + i * 0.1,
    high: 102 + i * 0.1,
    low: 99 + i * 0.1,
    close: 101 + i * 0.1,
    volume: 1_000_000 + i * 100,
  }));
}

test("sliceAndDownsampleCandles supports all 8 CHART_RANGES, ms timestamps, fallback slice, and exact final bar", () => {
  assert.deepEqual(CHART_RANGES, ["1M", "3M", "6M", "YTD", "1Y", "5Y", "10Y", "MAX"]);
  assert.deepEqual(sliceAndDownsampleCandles([], "1Y"), []);

  const bars = makeDailyBars(2000, "2021-01-01T00:00:00Z"); // ~5.5 calendar years
  const m1 = sliceAndDownsampleCandles(bars, "1M", 150);
  assert.ok(m1.length >= 28 && m1.length <= 33);
  assert.equal(m1[m1.length - 1].timestamp, bars[bars.length - 1].timestamp);

  const m3 = sliceAndDownsampleCandles(bars, "3M", 150);
  const m6 = sliceAndDownsampleCandles(bars, "6M", 150);
  const y1 = sliceAndDownsampleCandles(bars, "1Y", 150);
  const y5 = sliceAndDownsampleCandles(bars, "5Y", 150);
  const y10 = sliceAndDownsampleCandles(bars, "10Y", 150);
  assert.ok(m3[0].timestamp < m1[0].timestamp);
  assert.ok(m6[0].timestamp < m3[0].timestamp);
  assert.ok(y1[0].timestamp < m6[0].timestamp);
  assert.ok(y5[0].timestamp < y1[0].timestamp);
  assert.ok(y10[0].timestamp <= y5[0].timestamp);
  assert.ok(m6.length <= 151);
  assert.ok(y1.length <= 151);
  assert.ok(y5.length <= 151);

  const ytd = sliceAndDownsampleCandles(bars, "YTD", 150);
  const lastYear = new Date(bars[bars.length - 1].timestamp * 1000).getUTCFullYear();
  assert.ok(ytd.every((b) => new Date(b.timestamp * 1000).getUTCFullYear() === lastYear));

  const max = sliceAndDownsampleCandles(bars, "MAX", 150);
  assert.ok(max.length <= 151);
  assert.equal(max[0].timestamp, bars[0].timestamp);
  assert.equal(max[max.length - 1].timestamp, bars[bars.length - 1].timestamp);

  // Millisecond timestamps produce identical slicing length to Unix seconds
  const msBars = makeDailyBars(400, "2025-01-01T00:00:00Z", true);
  const ms1M = sliceAndDownsampleCandles(msBars, "1M", 150);
  assert.ok(ms1M.length >= 28 && ms1M.length <= 33);

  // Sparse gap where fewer than 2 bars fall in 1M window falls back to trailing <= 30 bars
  const sparse = [
    ...makeDailyBars(40, "2020-01-01T00:00:00Z"),
    {
      timestamp: Math.floor(new Date("2026-10-15T00:00:00Z").getTime() / 1000),
      open: 200,
      high: 205,
      low: 198,
      close: 202,
      volume: 500_000,
    },
  ];
  const fallback = sliceAndDownsampleCandles(sparse, "1M", 150);
  assert.equal(fallback.length, 30);
  assert.equal(fallback[fallback.length - 1].close, 202);

  // Downsampling when last index is an exact multiple of step does not duplicate final bar
  const exactStepBars = makeDailyBars(5); // length 5, maxPoints 3 -> step 2 -> indices 0,2,4
  const exactOut = sliceAndDownsampleCandles(exactStepBars, "MAX", 3);
  assert.equal(exactOut.length, 3);
  assert.equal(exactOut[2].timestamp, exactStepBars[4].timestamp);
});

test("computeChartStats handles empty arrays, flat prices, zero firstClose, and downtrends", () => {
  const empty = computeChartStats([]);
  assert.deepEqual(empty, {
    minP: 0,
    maxP: 1,
    spanP: 1,
    maxV: 1,
    firstClose: 0,
    lastClose: 0,
    deltaPct: 0,
    isUp: true,
  });

  const flat = [
    { timestamp: 1700000000, open: 50, high: 50, low: 50, close: 50, volume: 0 },
    { timestamp: 1700086400, open: 50, high: 50, low: 50, close: 50, volume: 0 },
  ];
  const st = computeChartStats(flat);
  assert.ok(st.spanP > 0);
  assert.equal(st.maxV, 1);
  assert.equal(st.deltaPct, 0);
  assert.equal(st.isUp, true);

  const down = [
    { timestamp: 1700000000, open: 100, high: 105, low: 98, close: 100, volume: 2000 },
    { timestamp: 1700086400, open: 95, high: 97, low: 78, close: 80, volume: 5000 },
  ];
  const downSt = computeChartStats(down);
  assert.equal(downSt.minP, 78);
  assert.equal(downSt.maxP, 105);
  assert.equal(downSt.spanP, 27);
  assert.equal(downSt.maxV, 5000);
  assert.equal(downSt.deltaPct, -20);
  assert.equal(downSt.isUp, false);

  const zeroStart = [
    { timestamp: 1700000000, open: 0, high: 0, low: 0, close: 0, volume: 10 },
    { timestamp: 1700086400, open: 1, high: 2, low: 0.5, close: 1.5, volume: 20 },
  ];
  assert.equal(computeChartStats(zeroStart).deltaPct, 0);
});

test("projectXToCandleIndex clamps cleanly at plot boundaries and rejects invalid dimensions", () => {
  assert.equal(projectXToCandleIndex(-50, 4, 300, 100), 0);
  assert.equal(projectXToCandleIndex(400, 4, 300, 100), 99);
  assert.equal(projectXToCandleIndex(154, 4, 300, 101), 50);
  assert.equal(projectXToCandleIndex(10, 4, 300, 1), 0);
  assert.equal(projectXToCandleIndex(10, 4, 300, 0), null);
  assert.equal(projectXToCandleIndex(10, 4, 0, 100), null);
  assert.equal(projectXToCandleIndex(10, 4, -10, 100), null);
});
