import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  type AppStateStatus,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { EntityAvatar } from "../../src/components/EntityAvatar";
import { SkeletonBlock } from "../../src/components/SkeletonBlock";
import { SparklineSvg } from "../../src/components/SparklineSvg";
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import { fmtDaysUntil, fmtPct, fmtPrice, fmtTimeShort } from "../../src/utils/format";
import { hapticSelect } from "../../src/utils/haptics";

type HorizonKey = "1d" | "3d" | "5d" | "30d" | "90d" | "ytd";
type SectorScope = "all" | "core" | "themes";

export default function PulseScreen() {
  const router = useRouter();
  const {
    palette,
    lang,
    t,
    watchlist,
    watchlistQuotes,
    equityMarketStatus,
    marketPulse,
    sectorTrends,
    pulseLoading,
    pulseError,
    refreshPulse,
    refreshWatchlistLive,
    setActiveSymbol,
    setAccountSheetOpen,
  } = useApp();

  const [horizon, setHorizon] = useState<HorizonKey>("1d");
  const [scope, setScope] = useState<SectorScope>("all");
  const [showAllSectors, setShowAllSectors] = useState(false);
  const appActiveRef = useRef<boolean>(AppState.currentState === "active");

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const statusRaw = (equityMarketStatus || marketPulse?.market_status || "").toUpperCase();
    const hasCrypto = watchlist.some((s) => /-USD$/i.test(s));
    const delayMs =
      statusRaw === "REG_MKT" || statusRaw === "OPEN"
        ? 15_000
        : statusRaw.includes("PRE") || statusRaw.includes("POST") || statusRaw.includes("AFTER")
        ? 30_000
        : statusRaw === "CLOSED" && !hasCrypto
        ? null
        : 30_000;

    const schedule = () => {
      if (stopped || !appActiveRef.current || delayMs == null) return;
      timer = setTimeout(async () => {
        timer = null;
        if (stopped || !appActiveRef.current) return;
        await refreshWatchlistLive();
        schedule();
      }, delayMs);
    };

    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      const nowActive = next === "active";
      if (nowActive === appActiveRef.current) return;
      appActiveRef.current = nowActive;
      if (nowActive) {
        void refreshWatchlistLive();
        schedule();
      } else if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    });

    schedule();
    return () => {
      stopped = true;
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [equityMarketStatus, marketPulse?.market_status, watchlist, refreshWatchlistLive]);

  const openTicker = (symbol: string) => {
    hapticSelect();
    setActiveSymbol(symbol);
    router.push("/(tabs)/research");
  };

  const rankedSectors = useMemo(() => {
    const base = marketPulse?.sectors || [];
    const trends = sectorTrends?.trends || {};
    const filtered = base.filter((sec) => {
      if (scope === "core") return (sec.group || "").toLowerCase() === "core";
      if (scope === "themes") return (sec.group || "").toLowerCase() !== "core";
      return true;
    });

    const enriched = filtered.map((sec) => {
      const trItem = trends[sec.symbol];
      const val =
        horizon === "1d"
          ? sec.change_pct ?? sec.ret_1d ?? trItem?.ret_1d ?? null
          : horizon === "3d"
          ? trItem?.ret_3d ?? sec.ret_3d ?? null
          : horizon === "5d"
          ? trItem?.ret_5d ?? sec.ret_5d ?? null
          : horizon === "30d"
          ? trItem?.ret_30d ?? sec.ret_30d ?? null
          : horizon === "90d"
          ? trItem?.ret_90d ?? sec.ret_90d ?? null
          : trItem?.ret_ytd ?? sec.ret_ytd ?? null;
      return {
        symbol: sec.symbol,
        name: sec.name,
        last: sec.last ?? trItem?.last ?? null,
        movePct: val,
        trendLabel: trItem?.trend_label ?? sec.trend_label ?? null,
      };
    });
    return enriched.sort((a, b) => (b.movePct ?? -999) - (a.movePct ?? -999));
  }, [marketPulse, sectorTrends, horizon, scope]);

  const upCount = rankedSectors.filter((s) => (s.movePct ?? 0) > 0).length;
  const downCount = rankedSectors.filter((s) => (s.movePct ?? 0) < 0).length;
  const visibleSectors = showAllSectors ? rankedSectors : rankedSectors.slice(0, 12);
  const leader = rankedSectors[0];
  const laggard = rankedSectors.length > 1 ? rankedSectors[rankedSectors.length - 1] : null;

  // Pair tiles into strict 2-column rows so narrow 360px/375px screens never collapse to 1 column
  const sectorRows = useMemo(() => {
    const pairs: Array<typeof visibleSectors> = [];
    for (let i = 0; i < visibleSectors.length; i += 2) {
      pairs.push(visibleSectors.slice(i, i + 2));
    }
    return pairs;
  }, [visibleSectors]);

  const y10 = marketPulse?.yield_curve?.find((y) => y.tenor === "10Y");
  const spreadBps = marketPulse?.spread_10y_2y_bps;

  const horizonOptions: Array<[HorizonKey, string]> = [
    ["1d", t("hz1d")],
    ["3d", t("hz3d")],
    ["5d", t("hz5d")],
    ["30d", t("hz30d")],
    ["90d", t("hz90d")],
    ["ytd", t("hzYtd")],
  ];

  const isLight = palette.mode === "light";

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
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{t("pulseSubtitle")}</Text>
        </View>
        {marketPulse?.fetched_at ? (
          <Text style={[styles.tsBadge, { color: palette.textMuted }]}>
            {t("pulseUpdated")} {fmtTimeShort(marketPulse.fetched_at, lang)}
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
          <Text style={{ color: palette.negative, fontSize: 12.5, flex: 1 }}>{pulseError}</Text>
          <Pressable
            onPress={() => {
              hapticSelect();
              refreshPulse(true);
            }}
            style={[styles.retryChip, { borderColor: palette.negative }]}
          >
            <Text style={{ color: palette.negative, fontSize: 11.5, fontWeight: "700" }}>
              {t("pulseRetry")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Horizontal Benchmarks & Rates Strip (all 9 benchmarks + 10Y Treasury Yield) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.benchStrip}
      >
        {pulseLoading && !marketPulse ? (
          <>
            {[0, 1, 2, 3].map((n) => (
              <SkeletonBlock key={n} width={134} height={78} palette={palette} />
            ))}
          </>
        ) : (
          <>
            {(marketPulse?.benchmarks || []).map((b) => {
              const rawPos = (b.change_pct ?? 0) >= 0;
              // For volatility indexes (VIX), a spike is risk-off (red)
              const tonePos = b.kind === "vol" ? !rawPos : rawPos;
              const benchIconSym = b.inspect_symbol || b.symbol;
              return (
                <Pressable
                  key={b.symbol}
                  onPress={() => openTicker(benchIconSym)}
                  style={[
                    styles.benchPill,
                    { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
                  ]}
                >
                  <View style={styles.benchHeadRow}>
                    <EntityAvatar symbol={benchIconSym} size={20} />
                    <Text
                      style={[styles.benchLabel, { color: palette.textSecondary }]}
                      numberOfLines={1}
                    >
                      {b.label || b.name || b.symbol}
                    </Text>
                  </View>
                  <Text style={[styles.benchPrice, { color: palette.textPrimary }]}>
                    {fmtPrice(b.last, "")}
                  </Text>
                  <Text
                    style={[
                      styles.benchChg,
                      { color: tonePos ? palette.positive : palette.negative },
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
                <View style={styles.benchHeadRow}>
                  <EntityAvatar symbol="US10Y" size={20} />
                  <Text
                    style={[styles.benchLabel, { color: palette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {t("pulseYield10Y")}
                  </Text>
                </View>
                <Text style={[styles.benchPrice, { color: palette.textPrimary }]}>
                  {y10.yield_pct.toFixed(2)}%
                </Text>
                <Text
                  style={[
                    styles.benchChg,
                    {
                      color:
                        spreadBps != null && spreadBps < 0 ? palette.negative : palette.accent,
                    },
                  ]}
                >
                  {spreadBps != null
                    ? `${t("pulseSpread")} ${spreadBps >= 0 ? "+" : ""}${spreadBps}${t("pulseBpsUnit")}`
                    : t("pulseYieldFallback")}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Watchlist Section (Watchlist-First Habit + Extended Hours & Catalyst Chips) */}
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
          <Pressable
            onPress={() => {
              hapticSelect();
              setAccountSheetOpen(true);
            }}
            hitSlop={8}
          >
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
            const hasExt =
              q?.extended_last != null &&
              q?.extended_type &&
              /PRE|POST|AFTER/i.test(q.extended_type);
            const extLabel =
              q?.extended_type && /PRE/i.test(q.extended_type)
                ? t("pulsePreMkt")
                : t("pulseAfterHrs");
            const earnDays = fmtDaysUntil(q?.next_earnings_date);
            const divDays = fmtDaysUntil(q?.div_ex_date);

            return (
              <Pressable
                key={sym}
                onPress={() => openTicker(sym)}
                style={[
                  styles.wlRow,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: palette.borderSubtle,
                  },
                ]}
              >
                <EntityAvatar symbol={sym} size={30} />
                <View style={{ flex: 1, minWidth: 0, paddingRight: 4 }}>
                  <View style={styles.wlSymRow}>
                    <Text style={[styles.wlSym, { color: palette.textPrimary }]} numberOfLines={1}>
                      {sym}
                    </Text>
                    {earnDays != null ? (
                      <Text
                        style={[
                          styles.catalystPill,
                          { color: palette.accent, backgroundColor: palette.accentSoft },
                        ]}
                      >
                        {t("pulseEarnIn")} {earnDays}
                        {t("pulseDaysUnit")}
                      </Text>
                    ) : divDays != null ? (
                      <Text
                        style={[
                          styles.catalystPill,
                          { color: palette.positive, backgroundColor: palette.positiveSoft },
                        ]}
                      >
                        {t("pulseExDivIn")} {divDays}
                        {t("pulseDaysUnit")}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    style={[styles.wlName, { color: palette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {q?.name || sym}
                  </Text>
                </View>

                <SparklineSvg values={q?.sparkline} width={58} color={tone} />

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
                  {hasExt ? (
                    <Text style={[styles.extLine, { color: palette.textMuted }]} numberOfLines={1}>
                      {extLabel} {fmtPrice(q?.extended_last)}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>

      {/* Multi-Horizon Sector Rotation Heatmap (All 6 Horizons + Scope Filter) */}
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

        {/* Scope Filter (All / Core 11 / Themes) */}
        <View style={styles.scopeRow}>
          {(
            [
              ["all", t("pulseScopeAll")],
              ["core", t("pulseScopeCore")],
              ["themes", t("pulseScopeThemes")],
            ] as Array<[SectorScope, string]>
          ).map(([sc, lbl]) => {
            const active = scope === sc;
            return (
              <Pressable
                key={sc}
                onPress={() => {
                  hapticSelect();
                  setScope(sc);
                }}
                style={[
                  styles.scopePill,
                  {
                    backgroundColor: active ? palette.accent : palette.bgElevated,
                    borderColor: active ? palette.accent : palette.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11.5,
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

        {/* 6 Horizons (1D / 3D / 5D / 30D / 90D / YTD) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizonRow}
        >
          {horizonOptions.map(([hz, lbl]) => {
            const active = horizon === hz;
            return (
              <Pressable
                key={hz}
                onPress={() => {
                  hapticSelect();
                  setHorizon(hz);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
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
                  {lbl}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Leader / Laggard 1-Line Summary */}
        {leader && laggard && leader.movePct != null && laggard.movePct != null ? (
          <View
            style={[
              styles.leaderBar,
              { backgroundColor: palette.bgElevated, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.leaderTxt, { color: palette.positive }]} numberOfLines={1}>
              {t("pulseLeader")}: {leader.symbol} {fmtPct(leader.movePct)}
            </Text>
            <Text style={[styles.leaderTxt, { color: palette.negative }]} numberOfLines={1}>
              {t("pulseLaggard")}: {laggard.symbol} {fmtPct(laggard.movePct)}
            </Text>
          </View>
        ) : null}

        {pulseLoading && rankedSectors.length === 0 ? (
          <View style={styles.skeletonGrid}>
            {[0, 1, 2].map((r) => (
              <View key={r} style={styles.pairRow}>
                <SkeletonBlock height={62} palette={palette} style={{ flex: 1 }} />
                <SkeletonBlock height={62} palette={palette} style={{ flex: 1 }} />
              </View>
            ))}
          </View>
        ) : (
          <>
            <View style={styles.sectorList}>
              {sectorRows.map((pair, rIdx) => (
                <View key={rIdx} style={styles.pairRow}>
                  {pair.map((s) => {
                    const mv = s.movePct ?? 0;
                    const up = mv >= 0;
                    const alpha = isLight
                      ? Math.min(0.14, 0.05 + Math.abs(mv) * 0.015)
                      : Math.min(0.24, 0.08 + Math.abs(mv) * 0.022);
                    const bg = up
                      ? `rgba(16, 185, 129, ${alpha.toFixed(2)})`
                      : `rgba(244, 63, 94, ${alpha.toFixed(2)})`;
                    return (
                      <Pressable
                        key={s.symbol}
                        onPress={() => openTicker(s.symbol)}
                        style={[
                          styles.sectorTile,
                          {
                            backgroundColor: bg,
                            borderColor: up
                              ? isLight
                                ? "rgba(4, 120, 87, 0.24)"
                                : "rgba(52, 211, 153, 0.26)"
                              : isLight
                              ? "rgba(190, 18, 60, 0.22)"
                              : "rgba(251, 113, 133, 0.26)",
                          },
                        ]}
                      >
                        <View style={styles.tileTop}>
                          <View style={styles.tileSymWrap}>
                            <EntityAvatar symbol={s.symbol} sector="passive_etf" size={20} />
                            <Text
                              style={[styles.tileSym, { color: palette.textPrimary }]}
                              numberOfLines={1}
                            >
                              {s.symbol}
                            </Text>
                          </View>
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
                  {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
                </View>
              ))}
            </View>

            {rankedSectors.length > 12 ? (
              <Pressable
                onPress={() => {
                  hapticSelect();
                  setShowAllSectors((v) => !v);
                }}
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
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  retryChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  benchStrip: {
    gap: 10,
    paddingRight: 4,
  },
  benchPill: {
    width: 134,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  benchHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  benchLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: "600",
  },
  benchPrice: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 6,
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
  wlSymRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  wlSym: {
    fontSize: 15,
    fontWeight: "700",
  },
  catalystPill: {
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  wlName: {
    fontSize: 12,
    marginTop: 1,
  },
  wlPriceCol: {
    width: 88,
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
  extLine: {
    fontSize: 10,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  scopeRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 8,
  },
  scopePill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  horizonRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 10,
    paddingRight: 4,
  },
  hzPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
  leaderBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    borderWidth: 1,
    marginBottom: 10,
  },
  leaderTxt: {
    fontSize: 11.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    flexShrink: 1,
  },
  skeletonGrid: {
    gap: 8,
  },
  sectorList: {
    gap: 8,
  },
  pairRow: {
    flexDirection: "row",
    gap: 8,
  },
  sectorTile: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 11,
  },
  tileTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 4,
  },
  tileSymWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  tileSym: {
    fontSize: 13.5,
    fontWeight: "700",
    flexShrink: 1,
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
