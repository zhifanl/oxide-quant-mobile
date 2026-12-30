import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SparklineSvg } from "../../src/components/SparklineSvg";
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import { fmtPct, fmtPrice, fmtTimeShort } from "../../src/utils/format";

type HorizonKey = "1d" | "5d" | "30d" | "ytd";

export default function PulseScreen() {
  const router = useRouter();
  const {
    palette,
    t,
    watchlist,
    watchlistQuotes,
    marketPulse,
    sectorTrends,
    pulseLoading,
    pulseError,
    refreshPulse,
    setActiveSymbol,
    setAccountSheetOpen,
  } = useApp();

  const [horizon, setHorizon] = useState<HorizonKey>("1d");
  const [showAllSectors, setShowAllSectors] = useState(false);

  const openTicker = (symbol: string) => {
    setActiveSymbol(symbol);
    router.push("/(tabs)/research");
  };

  const rankedSectors = useMemo(() => {
    const base = marketPulse?.sectors || [];
    const trends = sectorTrends?.trends || {};
    const enriched = base.map((sec) => {
      const tr = trends[sec.symbol];
      const val =
        horizon === "1d"
          ? sec.change_pct ?? tr?.ret_1d ?? null
          : horizon === "5d"
          ? tr?.ret_5d ?? null
          : horizon === "30d"
          ? tr?.ret_30d ?? null
          : tr?.ret_ytd ?? null;
      return {
        symbol: sec.symbol,
        name: sec.name,
        last: sec.last ?? tr?.last ?? null,
        movePct: val,
      };
    });
    return enriched.sort((a, b) => (b.movePct ?? -999) - (a.movePct ?? -999));
  }, [marketPulse, sectorTrends, horizon]);

  const upCount = rankedSectors.filter((s) => (s.movePct ?? 0) > 0).length;
  const downCount = rankedSectors.filter((s) => (s.movePct ?? 0) < 0).length;
  const visibleSectors = showAllSectors ? rankedSectors : rankedSectors.slice(0, 12);

  const y10 = marketPulse?.yield_curve?.find((y) => y.tenor === "10Y");
  const spreadBps = marketPulse?.spread_10y_2y_bps;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bgCanvas }}
      contentContainerStyle={styles.body}
      refreshControl={
        <RefreshControl
          refreshing={pulseLoading}
          onRefresh={() => refreshPulse(true)}
          tintColor={palette.accent}
        />
      }
    >
      {/* Hero Summary Row */}
      <View style={styles.heroRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.h1, { color: palette.textPrimary }]}>{t("pulseGreeting")}</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>
            {t("pulseSubtitle")}
          </Text>
        </View>
        {marketPulse?.fetched_at ? (
          <Text style={[styles.tsBadge, { color: palette.textMuted }]}>
            {t("pulseUpdated")} {fmtTimeShort(marketPulse.fetched_at)}
          </Text>
        ) : null}
      </View>

      {pulseError && !marketPulse ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
          ]}
        >
          <Text style={{ color: palette.negative, fontSize: 12.5 }}>{pulseError}</Text>
        </View>
      ) : null}

      {/* Horizontal Benchmarks & Rates Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.benchStrip}
      >
        {(marketPulse?.benchmarks || []).slice(0, 6).map((b) => {
          const pos = (b.change_pct ?? 0) >= 0;
          return (
            <Pressable
              key={b.symbol}
              onPress={() => openTicker(b.inspect_symbol || b.symbol)}
              style={[
                styles.benchPill,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.benchLabel, { color: palette.textSecondary }]} numberOfLines={1}>
                {b.label || b.name || b.symbol}
              </Text>
              <Text style={[styles.benchPrice, { color: palette.textPrimary }]}>
                {fmtPrice(b.last, "")}
              </Text>
              <Text
                style={[
                  styles.benchChg,
                  { color: pos ? palette.positive : palette.negative },
                ]}
              >
                {fmtPct(b.change_pct)}
              </Text>
            </Pressable>
          );
        })}

        {y10 ? (
          <View
            style={[
              styles.benchPill,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.benchLabel, { color: palette.textSecondary }]}>
              {t("pulseYield10Y")}
            </Text>
            <Text style={[styles.benchPrice, { color: palette.textPrimary }]}>
              {y10.yield_pct.toFixed(2)}%
            </Text>
            <Text style={[styles.benchChg, { color: palette.accent }]}>
              {spreadBps != null ? `${t("pulseSpread")} ${spreadBps >= 0 ? "+" : ""}${spreadBps}bp` : "UST"}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Watchlist Section (Watchlist-First Habit) */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
        ]}
      >
        <View style={styles.cardHead}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t("pulseWatchlist")}
          </Text>
          <Pressable onPress={() => setAccountSheetOpen(true)}>
            <Text style={[styles.linkTxt, { color: palette.accent }]}>
              {t("pulseEditWatchlist")}
            </Text>
          </Pressable>
        </View>

        {watchlist.length === 0 ? (
          <Text style={[styles.emptyTxt, { color: palette.textMuted }]}>
            {t("pulseNoWatchlist")}
          </Text>
        ) : (
          watchlist.map((sym, idx) => {
            const q = watchlistQuotes[sym];
            const isUp = (q?.change_pct ?? 0) >= 0;
            const tone = isUp ? palette.positive : palette.negative;
            return (
              <Pressable
                key={sym}
                onPress={() => openTicker(sym)}
                style={[
                  styles.wlRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.borderSubtle },
                ]}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.wlSym, { color: palette.textPrimary }]}>{sym}</Text>
                  <Text
                    style={[styles.wlName, { color: palette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {q?.name || sym}
                  </Text>
                </View>

                <SparklineSvg values={q?.sparkline} color={tone} />

                <View style={styles.wlPriceCol}>
                  <Text style={[styles.wlPrice, { color: palette.textPrimary }]}>
                    {fmtPrice(q?.last)}
                  </Text>
                  <View
                    style={[
                      styles.chgBadge,
                      { backgroundColor: isUp ? palette.positiveSoft : palette.negativeSoft },
                    ]}
                  >
                    <Text style={[styles.chgBadgeTxt, { color: tone }]}>
                      {fmtPct(q?.change_pct)}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
      </View>

      {/* Multi-Horizon Sector Rotation Heatmap */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
        ]}
      >
        <View style={styles.cardHead}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {t("pulseSectorTitle")}
            </Text>
            <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
              {rankedSectors.length} {t("pulseSectors")} · {upCount} {t("pulseUp")} / {downCount}{" "}
              {t("pulseDown")}
            </Text>
          </View>
        </View>

        <View style={styles.horizonRow}>
          {(["1d", "5d", "30d", "ytd"] as HorizonKey[]).map((hz) => {
            const active = horizon === hz;
            return (
              <Pressable
                key={hz}
                onPress={() => setHorizon(hz)}
                style={[
                  styles.hzPill,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.bgElevated,
                    borderColor: active ? palette.accent : palette.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: active ? "700" : "600",
                    color: active ? palette.accent : palette.textSecondary,
                  }}
                >
                  {hz.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {pulseLoading && rankedSectors.length === 0 ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={palette.accent} />
            <Text style={{ color: palette.textSecondary, fontSize: 12.5 }}>{t("pulseLoading")}</Text>
          </View>
        ) : (
          <>
            <View style={styles.sectorGrid}>
              {visibleSectors.map((s) => {
                const mv = s.movePct ?? 0;
                const up = mv >= 0;
                const intensity = Math.min(0.28, 0.08 + Math.abs(mv) * 0.025);
                const bg = up
                  ? `rgba(16, 185, 129, ${intensity.toFixed(2)})`
                  : `rgba(244, 63, 94, ${intensity.toFixed(2)})`;
                return (
                  <Pressable
                    key={s.symbol}
                    onPress={() => openTicker(s.symbol)}
                    style={[
                      styles.sectorTile,
                      {
                        backgroundColor: bg,
                        borderColor: up
                          ? "rgba(16, 185, 129, 0.25)"
                          : "rgba(244, 63, 94, 0.25)",
                      },
                    ]}
                  >
                    <View style={styles.tileTop}>
                      <Text style={[styles.tileSym, { color: palette.textPrimary }]}>
                        {s.symbol}
                      </Text>
                      <Text
                        style={[
                          styles.tileMove,
                          { color: up ? palette.positive : palette.negative },
                        ]}
                      >
                        {fmtPct(s.movePct)}
                      </Text>
                    </View>
                    <Text
                      style={[styles.tileName, { color: palette.textSecondary }]}
                      numberOfLines={1}
                    >
                      {s.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {rankedSectors.length > 12 ? (
              <Pressable
                onPress={() => setShowAllSectors((v) => !v)}
                style={[styles.expandBtn, { borderColor: palette.borderSubtle }]}
              >
                <Text style={{ color: palette.accent, fontSize: 12.5, fontWeight: "600" }}>
                  {showAllSectors
                    ? t("pulseShowTop12")
                    : `${t("pulseViewAll")} ${rankedSectors.length} ${t("pulseSectors")}`}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      <Text style={[styles.footnote, { color: palette.textMuted }]}>
        {t("pulseDelayedNote")}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
  },
  h1: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  tsBadge: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  noticeBox: {
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  benchStrip: {
    gap: 10,
    paddingRight: 4,
  },
  benchPill: {
    width: 122,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  benchLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  benchPrice: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 4,
    fontVariant: ["tabular-nums"],
  },
  benchChg: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 15,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  cardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  linkTxt: {
    fontSize: 13,
    fontWeight: "600",
  },
  emptyTxt: {
    fontSize: 13,
    paddingVertical: 14,
    textAlign: "center",
  },
  wlRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    gap: 10,
  },
  wlSym: {
    fontSize: 15,
    fontWeight: "700",
  },
  wlName: {
    fontSize: 12,
    marginTop: 1,
  },
  wlPriceCol: {
    width: 84,
    alignItems: "flex-end",
  },
  wlPrice: {
    fontSize: 14.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  chgBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.xs,
    marginTop: 3,
  },
  chgBadgeTxt: {
    fontSize: 11.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  horizonRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  hzPill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 28,
  },
  sectorGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sectorTile: {
    width: "48.6%",
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 11,
  },
  tileTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  tileSym: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  tileMove: {
    fontSize: 12.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  tileName: {
    fontSize: 11.5,
    marginTop: 4,
  },
  expandBtn: {
    marginTop: 12,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  footnote: {
    fontSize: 11,
    textAlign: "center",
  },
});
