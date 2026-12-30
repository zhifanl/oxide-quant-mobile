import assert from "node:assert/strict";
import test from "node:test";
import {
  computeChartStats,
  projectXToCandleIndex,
  sliceAndDownsampleCandles,
} from "../src/utils/chartMath.ts";

function makeDailyBars(count, startIso = "2020-01-01T00:00:00Z") {
  const startSec = Math.floor(new Date(startIso).getTime() / 1000);
  return Array.from({ length: count }, (_, i) => ({
    timestamp: startSec + i * 86_400,
    open: 100 + i * 0.1,
    high: 102 + i * 0.1,
    low: 99 + i * 0.1,
    close: 101 + i * 0.1,
    volume: 1_000_000 + i * 100,
  }));
}

test("sliceAndDownsampleCandles supports 1M, YTD, 1Y, MAX and preserves final candle when downsampling", () => {
  const bars = makeDailyBars(2000, "2021-01-01T00:00:00Z"); // ~5.5 calendar years
  const m1 = sliceAndDownsampleCandles(bars, "1M", 150);
  assert.ok(m1.length >= 28 && m1.length <= 33);
  assert.equal(m1[m1.length - 1].timestamp, bars[bars.length - 1].timestamp);

  const ytd = sliceAndDownsampleCandles(bars, "YTD", 150);
  const lastYear = new Date(bars[bars.length - 1].timestamp * 1000).getUTCFullYear();
  assert.ok(ytd.every((b) => new Date(b.timestamp * 1000).getUTCFullYear() === lastYear));

  const max = sliceAndDownsampleCandles(bars, "MAX", 150);
  assert.ok(max.length <= 151);
  assert.equal(max[0].timestamp, bars[0].timestamp);
  assert.equal(max[max.length - 1].timestamp, bars[bars.length - 1].timestamp);
});

test("computeChartStats handles flat prices safely without division by zero", () => {
  const flat = [
    { timestamp: 1700000000, open: 50, high: 50, low: 50, close: 50, volume: 0 },
    { timestamp: 1700086400, open: 50, high: 50, low: 50, close: 50, volume: 0 },
  ];
  const st = computeChartStats(flat);
  assert.ok(st.spanP > 0);
  assert.equal(st.maxV, 1);
  assert.equal(st.deltaPct, 0);
  assert.equal(st.isUp, true);
});

test("projectXToCandleIndex clamps cleanly at plot boundaries", () => {
  assert.equal(projectXToCandleIndex(-50, 4, 300, 100), 0);
  assert.equal(projectXToCandleIndex(400, 4, 300, 100), 99);
  assert.equal(projectXToCandleIndex(154, 4, 300, 101), 50);
  assert.equal(projectXToCandleIndex(10, 4, 300, 0), null);
});
