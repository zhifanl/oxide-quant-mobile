import React, { useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import type { XbrlAnnualRow } from "../services/apiClient";
import { RADII, type ThemePalette } from "../theme/tokens";
import { fmtCompactUsd } from "../utils/format";

type MetricKey = "revenue_usd" | "net_income_usd" | "free_cash_flow_usd";

interface FinancialsBarsProps {
  rows: XbrlAnnualRow[];
  palette: ThemePalette;
}

export function FinancialsBars({ rows, palette }: FinancialsBarsProps) {
  const [metric, setMetric] = useState<MetricKey>("revenue_usd");
  const [width, setWidth] = useState(310);

  const recent = rows
    .filter((r) => r[metric] != null)
    .slice(-8);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 60) setWidth(w);
  };

  if (recent.length === 0) {
    return null;
  }

  const maxAbs = Math.max(...recent.map((r) => Math.abs(r[metric] || 0)), 1);
  const chartH = 148;
  const barAreaH = 112;
  const slotW = width / recent.length;
  const barW = Math.min(28, Math.max(10, slotW * 0.56));
  const latest = recent[recent.length - 1];

  return (
    <View>
      <View style={styles.toggleRow}>
        {(
          [
            ["revenue_usd", "Revenue"],
            ["net_income_usd", "Net Income"],
            ["free_cash_flow_usd", "FCF"],
          ] as Array<[MetricKey, string]>
        ).map(([k, lbl]) => {
          const active = metric === k;
          return (
            <Pressable
              key={k}
              onPress={() => setMetric(k)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.accentSoft : "transparent",
                  borderColor: active ? palette.accent : palette.borderSubtle,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: active ? "700" : "500",
                  color: active ? palette.accent : palette.textSecondary,
                }}
              >
                {lbl}
              </Text>
            </Pressable>
          );
        })}
        <Text style={[styles.latestTxt, { color: palette.textPrimary }]}>
          {latest.fiscal_year}: {fmtCompactUsd(latest[metric])}
        </Text>
      </View>

      <View style={{ width: "100%", height: chartH }} onLayout={handleLayout}>
        <Svg width={width} height={chartH}>
          {recent.map((r, i) => {
            const val = r[metric] || 0;
            const h = Math.max(4, (Math.abs(val) / maxAbs) * barAreaH);
            const cx = slotW * i + slotW / 2;
            const bx = cx - barW / 2;
            const by = barAreaH - h + 12;
            const fill =
              val < 0
                ? palette.negative
                : metric === "revenue_usd"
                ? palette.accent
                : palette.positive;
            return (
              <React.Fragment key={r.fiscal_year}>
                <Rect
                  x={bx}
                  y={by}
                  width={barW}
                  height={h}
                  rx={4}
                  fill={fill}
                  fillOpacity={i === recent.length - 1 ? 1 : 0.72}
                />
                <SvgText
                  x={cx}
                  y={chartH - 4}
                  fontSize={10}
                  fill={palette.textMuted}
                  textAnchor="middle"
                >
                  {String(r.fiscal_year).slice(-2)}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  latestTxt: {
    marginLeft: "auto",
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
});
