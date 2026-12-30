import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { DONUT_COLORS, type ThemePalette } from "../theme/tokens";

export interface DonutSlice {
  label: string;
  value: number;
}

interface AllocationDonutProps {
  slices: DonutSlice[];
  centerTitle: string;
  centerLabel: string;
  otherLabel: string;
  palette: ThemePalette;
}

export function AllocationDonut({
  slices,
  centerTitle,
  centerLabel,
  otherLabel,
  palette,
}: AllocationDonutProps) {
  const positive = slices.filter((s) => s.value > 0);
  const total = positive.reduce((acc, s) => acc + s.value, 0);

  // Consolidate tail slices (> 5 items) into a clean "Other" slice so arcs and legend match 100%
  const displaySlices: DonutSlice[] =
    positive.length > 6
      ? [
          ...positive.slice(0, 5),
          {
            label: otherLabel,
            value: positive.slice(5).reduce((sum, s) => sum + s.value, 0),
          },
        ]
      : positive;

  const size = 134;
  const strokeWidth = 16;
  const r = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;

  let offset = 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.ringBox}>
        <Svg width={size} height={size}>
          <Circle
            cx={cx}
            cy={cy}
            r={r}
            stroke={palette.bgElevated}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {total > 0 &&
            displaySlices.map((s, idx) => {
              const frac = s.value / total;
              const segLen = Math.max(0, frac * circ - 2);
              const dashArray = `${segLen} ${circ - segLen}`;
              const curOffset = -offset;
              offset += frac * circ;
              return (
                <Circle
                  key={`${s.label}_${idx}`}
                  cx={cx}
                  cy={cy}
                  r={r}
                  stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dashArray}
                  strokeDashoffset={curOffset}
                  strokeLinecap="butt"
                  fill="none"
                  rotation={-90}
                  origin={`${cx}, ${cy}`}
                />
              );
            })}
        </Svg>
        <View style={styles.center}>
          <Text style={[styles.centerVal, { color: palette.textPrimary }]} numberOfLines={1}>
            {centerTitle}
          </Text>
          <Text style={[styles.centerLbl, { color: palette.textMuted }]} numberOfLines={1}>
            {centerLabel}
          </Text>
        </View>
      </View>

      <View style={styles.legend}>
        {displaySlices.map((s, idx) => {
          const pct = total > 0 ? (s.value / total) * 100 : 0;
          return (
            <View key={`${s.label}_${idx}`} style={styles.legendRow}>
              <View
                style={[styles.dot, { backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }]}
              />
              <Text style={[styles.legendName, { color: palette.textPrimary }]} numberOfLines={1}>
                {s.label}
              </Text>
              <Text style={[styles.legendPct, { color: palette.textSecondary }]}>
                {pct.toFixed(1)}%
              </Text>
            </View>
          );
        })}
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
  ringBox: {
    width: 134,
    height: 134,
    alignItems: "center",
    justifyContent: "center",
  },
  center: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    width: 88,
  },
  centerVal: {
    fontSize: 13.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  centerLbl: {
    fontSize: 10.5,
    marginTop: 2,
  },
  legend: {
    flex: 1,
    gap: 7,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
  },
  legendPct: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
});
