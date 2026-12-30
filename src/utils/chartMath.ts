export type ChartRangeKey = "1M" | "3M" | "6M" | "YTD" | "1Y" | "5Y" | "10Y" | "MAX";

export const CHART_RANGES: readonly ChartRangeKey[] = [
  "1M",
  "3M",
  "6M",
  "YTD",
  "1Y",
  "5Y",
  "10Y",
  "MAX",
];

export interface ChartCandleLike {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const RANGE_DAYS: Partial<Record<ChartRangeKey, number>> = {
  "1M": 31,
  "3M": 92,
  "6M": 183,
  "1Y": 366,
  "5Y": 1826,
  "10Y": 3652,
};

function normalizeUnixSec(ts: number): number {
  return ts > 1e12 ? Math.floor(ts / 1000) : ts;
}

/**
 * Slices candles by true calendar timestamp (accurate for both 252d equities
 * and 365d 24/7 crypto) and downsamples to <= maxPoints while preserving the final bar.
 */
export function sliceAndDownsampleCandles<T extends ChartCandleLike>(
  candles: T[],
  range: ChartRangeKey,
  maxPoints = 150
): T[] {
  if (!candles || candles.length === 0) return [];
  let subset = candles;

  if (range !== "MAX") {
    const lastSec = normalizeUnixSec(candles[candles.length - 1].timestamp);
    let cutoffSec = 0;
    if (range === "YTD") {
      const lastDate = new Date(lastSec * 1000);
      cutoffSec = Math.floor(Date.UTC(lastDate.getUTCFullYear(), 0, 1) / 1000);
    } else {
      const days = RANGE_DAYS[range] || 366;
      cutoffSec = lastSec - days * 86_400;
    }
    const filtered = candles.filter((c) => normalizeUnixSec(c.timestamp) >= cutoffSec);
    subset = filtered.length >= 2 ? filtered : candles.slice(-Math.min(candles.length, 30));
  }

  if (subset.length <= maxPoints) return subset;
  const step = Math.ceil(subset.length / maxPoints);
  const out: T[] = [];
  for (let i = 0; i < subset.length; i += step) {
    out.push(subset[i]);
  }
  if (out[out.length - 1] !== subset[subset.length - 1]) {
    out.push(subset[subset.length - 1]);
  }
  return out;
}

export interface ChartScaleStats {
  minP: number;
  maxP: number;
  spanP: number;
  maxV: number;
  firstClose: number;
  lastClose: number;
  deltaPct: number;
  isUp: boolean;
}

export function computeChartStats(visible: ChartCandleLike[]): ChartScaleStats {
  if (visible.length === 0) {
    return {
      minP: 0,
      maxP: 1,
      spanP: 1,
      maxV: 1,
      firstClose: 0,
      lastClose: 0,
      deltaPct: 0,
      isUp: true,
    };
  }
  let minP = Infinity;
  let maxP = -Infinity;
  let maxV = 1;
  for (const c of visible) {
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
    if (c.volume > maxV) maxV = c.volume;
  }
  const spanP = Math.max(maxP - minP, Math.abs(maxP) * 0.005, 0.0001);
  const firstClose = visible[0].close;
  const lastClose = visible[visible.length - 1].close;
  const deltaPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  return {
    minP,
    maxP,
    spanP,
    maxV,
    firstClose,
    lastClose,
    deltaPct,
    isUp: deltaPct >= 0,
  };
}

export function projectXToCandleIndex(
  locationX: number,
  plotLeft: number,
  plotWidth: number,
  count: number
): number | null {
  if (count <= 0 || plotWidth <= 0) return null;
  const ratio = Math.max(0, Math.min(1, (locationX - plotLeft) / plotWidth));
  return Math.round(ratio * (count - 1));
}
