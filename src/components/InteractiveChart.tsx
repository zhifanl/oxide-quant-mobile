import { useMemo, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import type { CandleBar } from "../services/apiClient";
import type { ThemePalette } from "../theme/tokens";
import { RADII } from "../theme/tokens";
import { clamp, fmtDateShort, fmtPct, fmtPrice } from "../utils/format";

type ChartRange = "1M" | "3M" | "6M" | "1Y" | "5Y";

const RANGE_BARS: Record<ChartRange, number> = {
  "1M": 22,
  "3M": 64,
  "6M": 128,
  "1Y": 252,
  "5Y": 1260,
};

interface InteractiveChartProps {
  candles: CandleBar[];
  support20d?: number | null;
  resistance20d?: number | null;
  palette: ThemePalette;
}

export function InteractiveChart({
  candles,
  support20d,
  resistance20d,
  palette,
}: InteractiveChartProps) {
  const [range, setRange] = useState<ChartRange>("6M");
  const [chartWidth, setChartWidth] = useState(320);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const visible = useMemo(() => {
    const count = RANGE_BARS[range];
    const sliced = candles.length > count ? candles.slice(-count) : candles;
    if (sliced.length <= 160) return sliced;
    // Downsample cleanly while always preserving the final bar
    const step = Math.ceil(sliced.length / 150);
    const out: CandleBar[] = [];
    for (let i = 0; i < sliced.length; i += step) {
      out.push(sliced[i]);
    }
    if (out[out.length - 1] !== sliced[sliced.length - 1]) {
      out.push(sliced[sliced.length - 1]);
    }
    return out;
  }, [candles, range]);

  const stats = useMemo(() => {
    if (visible.length < 2) return null;
    const first = visible[0];
    const last = visible[visible.length - 1];
    const closes = visible.map((c) => c.close);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const maxVol = Math.max(...visible.map((c) => c.volume || 0), 1);
    const changePct = first.close > 0 ? ((last.close - first.close) / first.close) * 100 : 0;
    return { first, last, min, max, maxVol, changePct };
  }, [visible]);

  const chartHeight = 196;
  const priceHeight = 152;
  const padX = 6;
  const padY = 12;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 60) setChartWidth(w);
  };

  const updateTouchIndex = (locationX: number) => {
    if (visible.length < 2) return;
    const usable = Math.max(1, chartWidth - padX * 2);
    const ratio = clamp((locationX - padX) / usable, 0, 1);
    setActiveIdx(Math.round(ratio * (visible.length - 1)));
  };

  if (!stats) {
    return (
      <View
        style={[
          styles.emptyWrap,
          { backgroundColor: palette.bgElevated, borderColor: palette.borderSubtle },
        ]}
      >
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>No historical price bars available</Text>
      </View>
    );
  }

  const isUp = stats.changePct >= 0;
  const strokeColor = isUp ? palette.positive : palette.negative;
  const span = stats.max - stats.min || 1;
  const usableW = Math.max(1, chartWidth - padX * 2);
  const xFor = (i: number) => padX + (i / (visible.length - 1)) * usableW;
  const yFor = (val: number) =>
    padY + (1 - (val - stats.min) / span) * (priceHeight - padY * 2);

  const linePath = visible
    .map((b, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(b.close).toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${xFor(visible.length - 1).toFixed(1)},${priceHeight} L${xFor(0).toFixed(1)},${priceHeight} Z`;

  const inspected = activeIdx != null ? visible[activeIdx] : stats.last;
  const inspectedChange =
    stats.first.close > 0 ? ((inspected.close - stats.first.close) / stats.first.close) * 100 : 0;

  const supInRange =
    support20d != null && support20d >= stats.min && support20d <= stats.max;
  const resInRange =
    resistance20d != null && resistance20d >= stats.min && resistance20d <= stats.max;

  return (
    <View>
      <View style={styles.readoutRow}>
        <View>
          <Text style={[styles.readoutPrice, { color: palette.textPrimary }]}>
            {fmtPrice(inspected.close)}
          </Text>
          <Text style={[styles.readoutMeta, { color: palette.textSecondary }]}>
            {fmtDateShort(inspected.timestamp)} · {range}{" "}
            <Text style={{ color: inspectedChange >= 0 ? palette.positive : palette.negative, fontWeight: "600" }}>
              {fmtPct(inspectedChange)}
            </Text>
          </Text>
        </View>
        <View style={styles.hiLoCol}>
          <Text style={[styles.hiLoText, { color: palette.textMuted }]}>
            H {fmtPrice(stats.max)}
          </Text>
          <Text style={[styles.hiLoText, { color: palette.textMuted }]}>
            L {fmtPrice(stats.min)}
          </Text>
        </View>
      </View>

      <View
        style={styles.svgBox}
        onLayout={handleLayout}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => updateTouchIndex(e.nativeEvent.locationX)}
        onResponderMove={(e) => updateTouchIndex(e.nativeEvent.locationX)}
        onResponderRelease={() => setActiveIdx(null)}
      >
        <Svg width={chartWidth} height={chartHeight}>
          <Defs>
            <LinearGradient id="oxAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={strokeColor} stopOpacity={0.24} />
              <Stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
            </LinearGradient>
          </Defs>

          {[0.25, 0.5, 0.75].map((pct) => {
            const gy = padY + pct * (priceHeight - padY * 2);
            return (
              <Line
                key={pct}
                x1={padX}
                x2={chartWidth - padX}
                y1={gy}
                y2={gy}
                stroke={palette.chartGrid}
                strokeWidth={1}
              />
            );
          })}

          {resInRange && resistance20d != null && (
            <Line
              x1={padX}
              x2={chartWidth - padX}
              y1={yFor(resistance20d)}
              y2={yFor(resistance20d)}
              stroke={palette.warning}
              strokeOpacity={0.65}
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          )}

          {supInRange && support20d != null && (
            <Line
              x1={padX}
              x2={chartWidth - padX}
              y1={yFor(support20d)}
              y2={yFor(support20d)}
              stroke={palette.accent}
              strokeOpacity={0.65}
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          )}

          <Path d={areaPath} fill="url(#oxAreaGrad)" />
          <Path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Compact Volume Histogram */}
          {visible.map((b, i) => {
            const barH = Math.max(2, ((b.volume || 0) / stats.maxVol) * 30);
            const barW = Math.max(1.5, usableW / visible.length - 1);
            const bx = xFor(i) - barW / 2;
            const by = chartHeight - barH;
            const upBar = b.close >= b.open;
            return (
              <Rect
                key={i}
                x={bx}
                y={by}
                width={barW}
                height={barH}
                fill={upBar ? palette.positive : palette.negative}
                fillOpacity={0.34}
                rx={1}
              />
            );
          })}

          {activeIdx != null && (
            <>
              <Line
                x1={xFor(activeIdx)}
                x2={xFor(activeIdx)}
                y1={padY}
                y2={priceHeight}
                stroke={palette.textMuted}
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <Circle
                cx={xFor(activeIdx)}
                cy={yFor(visible[activeIdx].close)}
                r={4.5}
                fill={strokeColor}
                stroke={palette.bgSurface}
                strokeWidth={2}
              />
            </>
          )}
        </Svg>
      </View>

      <View style={styles.rangeRow}>
        {(["1M", "3M", "6M", "1Y", "5Y"] as ChartRange[]).map((r) => {
          const active = r === range;
          return (
            <Pressable
              key={r}
              onPress={() => {
                setRange(r);
                setActiveIdx(null);
              }}
              style={[
                styles.rangePill,
                {
                  backgroundColor: active ? palette.accentSoft : "transparent",
                  borderColor: active ? palette.accent : palette.borderSubtle,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: active ? "700" : "500",
                  color: active ? palette.accent : palette.textSecondary,
                }}
              >
                {r}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyWrap: {
    height: 180,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  readoutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginBottom: 8,
  },
  readoutPrice: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  readoutMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  hiLoCol: {
    alignItems: "flex-end",
    gap: 2,
  },
  hiLoText: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  svgBox: {
    width: "100%",
    height: 196,
  },
  rangeRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  rangePill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
});
