import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { DONUT_COLORS, type ThemePalette } from "../theme/tokens";

export interface AllocationSlice {
  symbol: string;
  weightPct: number;
  valueUsd: number;
}

interface AllocationDonutProps {
  slices: AllocationSlice[];
  centerLabel: string;
  centerValue: string;
  palette: ThemePalette;
}

export function AllocationDonut({
  slices,
  centerLabel,
  centerValue,
  palette,
}: AllocationDonutProps) {
  const size = 148;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.ringWrap}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={palette.borderSubtle}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {slices.map((s, idx) => {
            const pct = Math.max(0, Math.min(100, s.weightPct));
            const dash = (pct / 100) * circumference;
            const offset = -(cumulativePct / 100) * circumference;
            cumulativePct += pct;
            return (
              <Circle
                key={s.symbol}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={offset}
                fill="none"
                rotation={-90}
                origin={`${size / 2}, ${size / 2}`}
              />
            );
          })}
        </Svg>
        <View style={styles.centerText}>
          <Text style={[styles.centerVal, { color: palette.textPrimary }]} numberOfLines={1}>
            {centerValue}
          </Text>
          <Text style={[styles.centerLbl, { color: palette.textMuted }]} numberOfLines={1}>
            {centerLabel}
          </Text>
        </View>
      </View>

      <View style={styles.legend}>
        {slices.slice(0, 6).map((s, idx) => (
          <View key={s.symbol} style={styles.legendRow}>
            <View
              style={[
                styles.dot,
                { backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] },
              ]}
            />
            <Text style={[styles.legendSym, { color: palette.textPrimary }]} numberOfLines={1}>
              {s.symbol}
            </Text>
            <Text style={[styles.legendPct, { color: palette.textSecondary }]}>
              {s.weightPct.toFixed(1)}%
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  ringWrap: {
    width: 148,
    height: 148,
    alignItems: "center",
    justifyContent: "center",
  },
  centerText: {
    position: "absolute",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  centerVal: {
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  centerLbl: {
    fontSize: 10.5,
    marginTop: 2,
  },
  legend: {
    flex: 1,
    gap: 8,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendSym: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  legendPct: {
    fontSize: 12.5,
    fontVariant: ["tabular-nums"],
  },
});
