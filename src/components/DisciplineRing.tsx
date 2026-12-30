import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { ThemePalette } from "../theme/tokens";
import { clamp } from "../utils/format";

interface DisciplineRingProps {
  score: number;
  grade: string;
  palette: ThemePalette;
}

export function DisciplineRing({ score, grade, palette }: DisciplineRingProps) {
  const safeScore = clamp(Math.round(score || 0), 0, 100);
  const size = 96;
  const strokeWidth = 9;
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (safeScore / 100) * circ;

  const ringColor =
    safeScore >= 80
      ? palette.positive
      : safeScore >= 60
      ? palette.accent
      : safeScore >= 40
      ? palette.warning
      : palette.negative;

  return (
    <View style={styles.wrap}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={palette.borderSubtle}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeDasharray={`${dash} ${circ - dash}`}
          strokeLinecap="round"
          fill="none"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={styles.center}>
        <Text style={[styles.score, { color: palette.textPrimary }]}>{safeScore}</Text>
        <Text style={[styles.grade, { color: ringColor }]}>{grade || "—"}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
  },
  center: {
    position: "absolute",
    alignItems: "center",
  },
  score: {
    fontSize: 22,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  grade: {
    fontSize: 12,
    fontWeight: "700",
    marginTop: -2,
  },
});
