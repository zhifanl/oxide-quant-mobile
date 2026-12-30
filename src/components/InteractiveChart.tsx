import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { type LangCode, tr } from "../i18n/translations";
import type { CandleBar } from "../services/apiClient";
import { RADII, type ThemePalette } from "../theme/tokens";
import {
  CHART_RANGES,
  type ChartRangeKey,
  computeChartStats,
  projectXToCandleIndex,
  sliceAndDownsampleCandles,
} from "../utils/chartMath";
import { fmtDateShort, fmtPct, fmtPrice } from "../utils/format";
import { hapticSelect } from "../utils/haptics";

interface InteractiveChartProps {
  candles: CandleBar[];
  supportLevel?: number | null;
  resistanceLevel?: number | null;
  palette: ThemePalette;
  lang: LangCode;
}

export function InteractiveChart({
  candles,
  supportLevel,
  resistanceLevel,
  palette,
  lang,
}: InteractiveChartProps) {
  const gradId = `oxArea_${useId().replace(/[^A-Za-z0-9]/g, "")}`;
  const [range, setRange] = useState<ChartRangeKey>("1Y");
  const [chartWidth, setChartWidth] = useState(320);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const lastHapticRef = useRef(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Reset scrub state whenever ticker candles change
  useEffect(() => {
    setActiveIdx(null);
  }, [candles]);

  const visible = useMemo(
    () => sliceAndDownsampleCandles(candles, range, 150),
    [candles, range]
  );

  const stats = useMemo(() => computeChartStats(visible), [visible]);
  const height = 212;
  const priceHeight = 160;
  const volTop = 168;
  const volHeight = 36;
  const padL = 4;
  const padR = 4;
  const plotW = Math.max(40, chartWidth - padL - padR);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 40) setChartWidth(w);
  };

  const updateIndexFromX = (locationX: number) => {
    const idx = projectXToCandleIndex(locationX, padL, plotW, visible.length);
    if (idx === null) return;
    setActiveIdx((prev) => {
      if (prev !== idx) {
        const now = Date.now();
        if (now - lastHapticRef.current > 70) {
          lastHapticRef.current = now;
          hapticSelect();
        }
      }
      return idx;
    });
  };

  const handleResponder = (e: GestureResponderEvent) => {
    updateIndexFromX(e.nativeEvent.locationX);
  };

  const handleWebPointer = (ev: { nativeEvent: { clientX?: number }; currentTarget?: unknown }) => {
    if (Platform.OS !== "web") return;
    const target = ev.currentTarget as { getBoundingClientRect?: () => { left: number } } | undefined;
    const clientX = ev.nativeEvent?.clientX;
    if (typeof clientX === "number" && target?.getBoundingClientRect) {
      const rect = target.getBoundingClientRect();
      updateIndexFromX(clientX - rect.left);
    }
  };

  if (visible.length < 2) {
    return (
      <View style={[styles.emptyChart, { borderColor: palette.borderSubtle }]}>
        <Text style={{ color: palette.textMuted, fontSize: 13 }}>
          {tr(lang, "chartNoBars")}
        </Text>
      </View>
    );
  }

  const lineColor = stats.isUp ? palette.positive : palette.negative;
  const xFor = (i: number) => padL + (i / (visible.length - 1)) * plotW;
  const yFor = (p: number) =>
    10 + (1 - (p - stats.minP) / stats.spanP) * (priceHeight - 20);

  const lineD = visible
    .map((c, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(c.close).toFixed(1)}`)
    .join(" ");
  const areaD = `${lineD} L${xFor(visible.length - 1).toFixed(1)},${priceHeight} L${xFor(0).toFixed(1)},${priceHeight} Z`;

  const safeIdx = activeIdx !== null && activeIdx < visible.length ? activeIdx : null;
  const inspected = safeIdx !== null ? visible[safeIdx] : visible[visible.length - 1];
  const inspectedPct =
    stats.firstClose > 0 ? ((inspected.close - stats.firstClose) / stats.firstClose) * 100 : 0;

  const hasSupport =
    supportLevel != null && supportLevel >= stats.minP && supportLevel <= stats.maxP;
  const hasResistance =
    resistanceLevel != null && resistanceLevel >= stats.minP && resistanceLevel <= stats.maxP;

  const firstBar = candles[0];
  const lastBar = candles[candles.length - 1];

  const webPointerProps =
    Platform.OS === "web"
      ? ({
          onPointerMove: handleWebPointer,
          onPointerDown: handleWebPointer,
          onPointerLeave: () => setActiveIdx(null),
        } as Record<string, unknown>)
      : {};

  return (
    <View>
      {/* Dynamic Price & Scrub Readout */}
      <View style={styles.readoutRow}>
        <View>
          <Text style={[styles.readoutPrice, { color: palette.textPrimary }]}>
            {fmtPrice(inspected.close)}
          </Text>
          <View style={styles.readoutMeta}>
            <Text
              style={[
                styles.readoutDelta,
                { color: inspectedPct >= 0 ? palette.positive : palette.negative },
              ]}
            >
              {fmtPct(inspectedPct)} (
              {range === "MAX"
                ? tr(lang, "chartRangeMax")
                : range === "YTD"
                ? tr(lang, "hzYtd")
                : range}
              )
            </Text>
            <Text style={[styles.readoutDate, { color: palette.textMuted }]}>
              {fmtDateShort(inspected.timestamp, lang)}
            </Text>
          </View>
        </View>
        <View style={styles.ohlcMini}>
          <Text style={[styles.ohlcTxt, { color: palette.textSecondary }]}>
            {tr(lang, "chartHigh")} {fmtPrice(inspected.high)}
          </Text>
          <Text style={[styles.ohlcTxt, { color: palette.textSecondary }]}>
            {tr(lang, "chartLow")} {fmtPrice(inspected.low)}
          </Text>
        </View>
      </View>

      {/* Interactive SVG Canvas (Native touch scrub + Web pointer scrub) */}
      <View
        style={[styles.svgBox, { height }]}
        onLayout={handleLayout}
        onStartShouldSetResponder={(e) => {
          touchStartRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          return true;
        }}
        onMoveShouldSetResponder={(e) => {
          if (!touchStartRef.current) return true;
          const dx = Math.abs(e.nativeEvent.pageX - touchStartRef.current.x);
          const dy = Math.abs(e.nativeEvent.pageY - touchStartRef.current.y);
          return dx >= dy;
        }}
        onResponderGrant={handleResponder}
        onResponderMove={handleResponder}
        onResponderRelease={() => {
          touchStartRef.current = null;
          setActiveIdx(null);
        }}
        onResponderTerminate={() => {
          touchStartRef.current = null;
          setActiveIdx(null);
        }}
        {...webPointerProps}
      >
        <Svg width={chartWidth} height={height}>
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={lineColor} stopOpacity="0.26" />
              <Stop offset="1" stopColor={lineColor} stopOpacity="0.01" />
            </LinearGradient>
          </Defs>

          {[0.25, 0.5, 0.75].map((r) => (
            <Line
              key={r}
              x1={padL}
              x2={chartWidth - padR}
              y1={10 + r * (priceHeight - 20)}
              y2={10 + r * (priceHeight - 20)}
              stroke={palette.chartGrid}
              strokeWidth={1}
            />
          ))}

          {hasSupport && supportLevel != null ? (
            <Line
              x1={padL}
              x2={chartWidth - padR}
              y1={yFor(supportLevel)}
              y2={yFor(supportLevel)}
              stroke={palette.accent}
              strokeOpacity={0.6}
              strokeDasharray="4,4"
              strokeWidth={1.1}
            />
          ) : null}

          {hasResistance && resistanceLevel != null ? (
            <Line
              x1={padL}
              x2={chartWidth - padR}
              y1={yFor(resistanceLevel)}
              y2={yFor(resistanceLevel)}
              stroke={palette.warning}
              strokeOpacity={0.65}
              strokeDasharray="4,4"
              strokeWidth={1.1}
            />
          ) : null}

          <Path d={areaD} fill={`url(#${gradId})`} />
          <Path
            d={lineD}
            fill="none"
            stroke={lineColor}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {visible.map((c, i) => {
            const barW = Math.max(1.2, plotW / visible.length - 1);
            const h = Math.max(1.5, (c.volume / stats.maxV) * volHeight);
            const isGreen = c.close >= c.open;
            return (
              <Rect
                key={i}
                x={xFor(i) - barW / 2}
                y={volTop + (volHeight - h)}
                width={barW}
                height={h}
                rx={1}
                fill={isGreen ? palette.positive : palette.negative}
                fillOpacity={safeIdx === i ? 0.92 : 0.32}
              />
            );
          })}

          {safeIdx !== null ? (
            <>
              <Line
                x1={xFor(safeIdx)}
                x2={xFor(safeIdx)}
                y1={6}
                y2={height - 4}
                stroke={palette.textSecondary}
                strokeOpacity={0.55}
                strokeDasharray="3,3"
                strokeWidth={1}
              />
              <Circle
                cx={xFor(safeIdx)}
                cy={yFor(inspected.close)}
                r={5}
                fill={lineColor}
                stroke={palette.bgSurface}
                strokeWidth={2}
              />
            </>
          ) : null}
        </Svg>
      </View>

      {/* Support / Resistance Legend + Loaded History Span */}
      <View style={styles.legendRow}>
        <View style={styles.legendLeft}>
          {hasSupport && supportLevel != null ? (
            <View style={styles.legendChip}>
              <View style={[styles.dashDot, { backgroundColor: palette.accent }]} />
              <Text style={[styles.legendTxt, { color: palette.textSecondary }]}>
                {tr(lang, "resSupport")} {fmtPrice(supportLevel)}
              </Text>
            </View>
          ) : null}
          {hasResistance && resistanceLevel != null ? (
            <View style={styles.legendChip}>
              <View style={[styles.dashDot, { backgroundColor: palette.warning }]} />
              <Text style={[styles.legendTxt, { color: palette.textSecondary }]}>
                {tr(lang, "resResistance")} {fmtPrice(resistanceLevel)}
              </Text>
            </View>
          ) : null}
        </View>
        {firstBar && lastBar ? (
          <Text style={[styles.spanTxt, { color: palette.textMuted }]}>
            {tr(lang, "chartHistorySpan")}: {fmtDateShort(firstBar.timestamp, lang)} –{" "}
            {fmtDateShort(lastBar.timestamp, lang)}
          </Text>
        ) : null}
      </View>

      {/* Full History Timeframe Pills (1M · 3M · 6M · YTD · 1Y · 5Y · 10Y · MAX) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rangeRow}
      >
        {CHART_RANGES.map((r) => {
          const active = range === r;
          const label = r === "MAX" ? tr(lang, "chartRangeMax") : r === "YTD" ? tr(lang, "hzYtd") : r;
          return (
            <Pressable
              key={r}
              onPress={() => {
                hapticSelect();
                setActiveIdx(null);
                setRange(r);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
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
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyChart: {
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
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.7,
    fontVariant: ["tabular-nums"],
  },
  readoutMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  readoutDelta: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  readoutDate: {
    fontSize: 12,
  },
  ohlcMini: {
    alignItems: "flex-end",
    gap: 2,
  },
  ohlcTxt: {
    fontSize: 11.5,
    fontVariant: ["tabular-nums"],
  },
  svgBox: {
    width: "100%",
  },
  legendRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  legendLeft: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  legendChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  dashDot: {
    width: 10,
    height: 2,
    borderRadius: 1,
  },
  legendTxt: {
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  spanTxt: {
    fontSize: 10.5,
    fontVariant: ["tabular-nums"],
  },
  rangeRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 10,
    paddingRight: 4,
  },
  rangePill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
});
