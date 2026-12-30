import React, { useState } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { type LangCode, tr } from "../i18n/translations";
import type { XbrlFinancialsSummary, XbrlPeriodRow } from "../services/apiClient";
import { RADII, type ThemePalette } from "../theme/tokens";
import { fmtCompactUsd, fmtPct, fmtPrice } from "../utils/format";
import { hapticSelect } from "../utils/haptics";

type MetricKey = "revenue_usd" | "net_income_usd" | "free_cash_flow_usd" | "eps_diluted";
type PeriodMode = "annual" | "quarterly";

interface FinancialsBarsProps {
  annual: XbrlPeriodRow[];
  quarterly?: XbrlPeriodRow[];
  summary?: XbrlFinancialsSummary;
  palette: ThemePalette;
  lang: LangCode;
}

export function FinancialsBars({
  annual,
  quarterly = [],
  summary,
  palette,
  lang,
}: FinancialsBarsProps) {
  const [period, setPeriod] = useState<PeriodMode>(annual.length > 0 ? "annual" : "quarterly");
  const [metric, setMetric] = useState<MetricKey>("revenue_usd");
  const [width, setWidth] = useState(310);

  const sourceRows = period === "quarterly" && quarterly.length > 0 ? quarterly : annual;
  const recent = sourceRows.filter((r) => r[metric] != null).slice(-8);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 60) setWidth(w);
  };

  const maxAbs = Math.max(...recent.map((r) => Math.abs(r[metric] || 0)), 0.0001);
  const chartH = 148;
  const barAreaH = 110;
  const slotW = recent.length > 0 ? width / recent.length : width;
  const barW = Math.min(28, Math.max(10, slotW * 0.56));
  const latest = recent[recent.length - 1];

  const formatMetricValue = (v: number | null | undefined) => {
    if (v == null) return "—";
    return metric === "eps_diluted" ? fmtPrice(v) : fmtCompactUsd(v);
  };

  return (
    <View>
      {/* Annual / Quarterly Toggle + 5Y CAGR Summary */}
      <View style={styles.topMetaRow}>
        {annual.length > 0 && quarterly.length > 0 ? (
          <View style={styles.periodSeg}>
            {(
              [
                ["annual", tr(lang, "resFinAnnual")],
                ["quarterly", tr(lang, "resFinQuarterly")],
              ] as Array<[PeriodMode, string]>
            ).map(([k, lbl]) => {
              const active = period === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => {
                    hapticSelect();
                    setPeriod(k);
                  }}
                  style={[
                    styles.periodBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.bgElevated,
                      borderColor: active ? palette.accent : palette.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: active ? palette.accentText : palette.textSecondary,
                    }}
                  >
                    {lbl}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={styles.cagrRow}>
          {summary?.revenue_cagr_5y_pct != null ? (
            <Text style={[styles.cagrChip, { color: palette.textSecondary }]}>
              {tr(lang, "resFinCagrRev")}:{" "}
              <Text style={{ color: palette.accent, fontWeight: "700" }}>
                {fmtPct(summary.revenue_cagr_5y_pct, 1)}
              </Text>
            </Text>
          ) : null}
          {summary?.fcf_cagr_5y_pct != null ? (
            <Text style={[styles.cagrChip, { color: palette.textSecondary }]}>
              {tr(lang, "resFinCagrFcf")}:{" "}
              <Text style={{ color: palette.positive, fontWeight: "700" }}>
                {fmtPct(summary.fcf_cagr_5y_pct, 1)}
              </Text>
            </Text>
          ) : null}
        </View>
      </View>

      {/* Localized Metric Selector Chips */}
      <View style={styles.toggleRow}>
        {(
          [
            ["revenue_usd", tr(lang, "resFinRevenue")],
            ["net_income_usd", tr(lang, "resFinNetIncome")],
            ["free_cash_flow_usd", tr(lang, "resFinFcf")],
            ["eps_diluted", tr(lang, "resFinEps")],
          ] as Array<[MetricKey, string]>
        ).map(([k, lbl]) => {
          const active = metric === k;
          return (
            <Pressable
              key={k}
              onPress={() => {
                hapticSelect();
                setMetric(k);
              }}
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
        {latest ? (
          <Text style={[styles.latestTxt, { color: palette.textPrimary }]}>
            {latest.fiscal_year}: {formatMetricValue(latest[metric])}
          </Text>
        ) : null}
      </View>

      {recent.length > 0 ? (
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
              const tickLabel =
                r.fiscal_year.length > 4 ? r.fiscal_year.slice(-5) : r.fiscal_year.slice(-2);
              return (
                <React.Fragment key={`${r.fiscal_year}_${i}`}>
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
                    fontSize={9.5}
                    fill={palette.textMuted}
                    textAnchor="middle"
                  >
                    {tickLabel}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  topMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  periodSeg: {
    flexDirection: "row",
    gap: 6,
  },
  periodBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  cagrRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  cagrChip: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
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
