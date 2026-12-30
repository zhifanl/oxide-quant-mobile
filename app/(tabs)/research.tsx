import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { EntityAvatar, InstitutionAvatar } from "../../src/components/EntityAvatar";
import { FinancialsBars } from "../../src/components/FinancialsBars";
import { IconPin, IconResearch, IconSpark } from "../../src/components/Icons";
import { InteractiveChart } from "../../src/components/InteractiveChart";
import { SkeletonBlock } from "../../src/components/SkeletonBlock";
import {
  type AiBriefResponse,
  type AnalystTargetsResponse,
  type InsiderFlowResponse,
  type InvestorDossierResponse,
  type XbrlFinancialsResponse,
  fetchAnalystTargets,
  fetchInsiderFlow,
  fetchInvestorDossier,
  fetchOnDemandAiBrief,
  fetchXbrlFinancials,
} from "../../src/services/apiClient";
import {
  formatMobileTickClock,
  isMutualFundTicker,
  useLiveTicker,
} from "../../src/hooks/useLiveTicker";
import { formatLocalizedApiError, useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import {
  fmtCompactCount,
  fmtCompactUsd,
  fmtDateShort,
  fmtMultiple,
  fmtPct,
  fmtPrice,
  fmtSignedUsd,
} from "../../src/utils/format";
import { hapticSelect } from "../../src/utils/haptics";
import { safeHttpsUrl } from "../../src/utils/network";

type ResearchSubTab = "overview" | "financials" | "analysts" | "news";

async function openSecureExternalLink(rawUrl?: string): Promise<void> {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) return;
  await WebBrowser.openBrowserAsync(safe).catch(() => {});
}

export default function ResearchScreen() {
  const router = useRouter();
  const {
    palette,
    lang,
    t,
    activeSymbol,
    watchlist,
    toggleWatchlistSymbol,
    setSearchModalOpen,
    geminiKey,
  } = useApp();

  const [subTab, setSubTab] = useState<ResearchSubTab>("overview");
  const [dossier, setDossier] = useState<InvestorDossierResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [xbrl, setXbrl] = useState<XbrlFinancialsResponse | null>(null);
  const [analysts, setAnalysts] = useState<AnalystTargetsResponse | null>(null);
  const [insiders, setInsiders] = useState<InsiderFlowResponse | null>(null);
  const [auxLoading, setAuxLoading] = useState(false);
  const [auxError, setAuxError] = useState<string | null>(null);

  const [aiBrief, setAiBrief] = useState<AiBriefResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const reqSeqRef = useRef(0);
  const {
    tick: liveTick,
    direction: tickDirection,
    paused: tickerPaused,
    togglePaused: toggleTickerPaused,
    refreshNow: refreshLiveTick,
  } = useLiveTicker(activeSymbol);

  const loadSubTabData = useCallback(
    async (tab: ResearchSubTab, sym: string, force = false) => {
      if (tab === "overview") return;
      setAuxLoading(true);
      setAuxError(null);
      try {
        if (tab === "financials") {
          const r = await fetchXbrlFinancials(sym, force);
          setXbrl(r);
        } else if (tab === "analysts") {
          const r = await fetchAnalystTargets(sym, force);
          setAnalysts(r);
        } else if (tab === "news") {
          const r = await fetchInsiderFlow(sym, force);
          setInsiders(r);
        }
      } catch (err) {
        setAuxError(formatLocalizedApiError(err, lang));
      } finally {
        setAuxLoading(false);
      }
    },
    [lang]
  );

  const loadDossier = useCallback(
    async (force = false) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setError(null);
      if (force) setAiBrief(null);
      try {
        // Request full IPO-to-present candle history (matching Web's 12,000-bar horizon)
        const res = await fetchInvestorDossier(activeSymbol, 12_000, force);
        if (seq !== reqSeqRef.current) return;
        setDossier(res);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(formatLocalizedApiError(err, lang));
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [activeSymbol, lang]
  );

  useEffect(() => {
    setXbrl(null);
    setAnalysts(null);
    setInsiders(null);
    setAuxError(null);
    setAiBrief(null);
    loadDossier(false);
  }, [activeSymbol, loadDossier]);

  useEffect(() => {
    if (subTab === "financials" && !xbrl) {
      loadSubTabData("financials", activeSymbol, false);
    } else if (subTab === "analysts" && !analysts) {
      loadSubTabData("analysts", activeSymbol, false);
    } else if (subTab === "news" && !insiders) {
      loadSubTabData("news", activeSymbol, false);
    }
  }, [subTab, activeSymbol, xbrl, analysts, insiders, loadSubTabData]);

  const handleRefresh = async () => {
    await Promise.all([
      loadDossier(true),
      refreshLiveTick(),
      subTab !== "overview" ? loadSubTabData(subTab, activeSymbol, true) : Promise.resolve(),
    ]);
  };

  const handleGenerateAiBrief = async () => {
    if (!dossier) return;
    hapticSelect();
    setAiLoading(true);
    try {
      const res = await fetchOnDemandAiBrief(
        "investor",
        dossier.symbol,
        {
          last_price: dossier.last_price,
          day_change_pct: dossier.day_change_pct,
          return_20d_pct: dossier.return_20d_pct,
          return_60d_pct: dossier.return_60d_pct,
          return_1y_pct: dossier.return_1y_pct,
          rsi_14: dossier.rsi_14,
          overall_score: dossier.overall_score,
          overall_verdict: dossier.overall_verdict,
          price_zones: dossier.price_zones,
          factor_grades: dossier.factor_grades,
          fundamentals: dossier.fundamentals,
          technical_guide: dossier.technical_guide,
          news_sentiment_label: dossier.news_sentiment_label,
          recent_headlines: (dossier.news_items || []).slice(0, 5).map((n) => n.title),
        },
        lang,
        geminiKey
      );
      setAiBrief(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("no_ai_key_configured")) {
        setAiBrief({
          headline: dossier.overall_verdict
            ? `${dossier.symbol} · ${dossier.overall_verdict}`
            : `${dossier.symbol} · ${t("resAiQuantFallbackTitle")}`,
          summary:
            dossier.headline_thesis ||
            dossier.technical_guide?.overall_summary ||
            `${dossier.symbol} ${fmtPrice(dossier.last_price)} · RSI(14) ${
              dossier.rsi_14 != null ? dossier.rsi_14.toFixed(1) : "—"
            }`,
          bullets: (dossier.bull_case || []).slice(0, 3),
          risks: (dossier.bear_risks || []).slice(0, 2),
          action_plan: dossier.technical_guide?.sr_instruction || t("resAiFallbackHint"),
        });
      } else {
        setAiBrief({ error: t("resAiError") });
      }
    } finally {
      setAiLoading(false);
    }
  };

  const pinned = watchlist.includes(activeSymbol);
  const f = dossier?.fundamentals;
  const tg = dossier?.technical_guide;
  const pz = dossier?.price_zones;

  const livePrice = liveTick?.last ?? dossier?.last_price ?? null;
  const liveChange = liveTick?.change ?? null;
  const liveChangePct = liveTick?.change_pct ?? dossier?.day_change_pct ?? null;
  const liveStatusRaw = (liveTick?.market_status || "").toUpperCase();
  const liveClock = formatMobileTickClock(liveTick?.last_time);
  const liveDotColor = tickerPaused
    ? palette.textMuted
    : liveStatusRaw === "REG_MKT" || liveStatusRaw === "OPEN" || liveStatusRaw === "LIVE_24_7"
    ? palette.positive
    : liveStatusRaw.includes("PRE") || liveStatusRaw.includes("POST") || liveStatusRaw.includes("AFTER")
    ? palette.warning
    : liveStatusRaw === "CLOSED" || isMutualFundTicker(activeSymbol)
    ? palette.textMuted
    : palette.accent;
  const liveStatusText = tickerPaused
    ? t("resPaused")
    : liveStatusRaw === "LIVE_24_7"
    ? liveClock
      ? `${t("resLive247")} · ${liveClock}`
      : t("resLive247")
    : liveStatusRaw === "REG_MKT" || liveStatusRaw === "OPEN"
    ? liveClock
      ? `${t("resLiveTag")} · ${liveClock}`
      : t("resLiveTag")
    : liveStatusRaw.includes("PRE")
    ? liveClock
      ? `${t("preMarket")} · ${liveClock}`
      : t("preMarket")
    : liveStatusRaw.includes("POST") || liveStatusRaw.includes("AFTER")
    ? liveClock
      ? `${t("afterHours")} · ${liveClock}`
      : t("afterHours")
    : isMutualFundTicker(activeSymbol)
    ? t("resDailyNav")
    : liveStatusRaw === "CLOSED"
    ? t("marketClosed")
    : t("resLiveTag");

  const liveCandles = useMemo(() => {
    const base = dossier?.candles || [];
    if (!base.length || liveTick?.last == null || !Number.isFinite(liveTick.last)) return base;
    const last = base[base.length - 1];
    const px = liveTick.last;
    const updated = {
      ...last,
      close: px,
      high: Math.max(last.high, px, liveTick.high ?? px),
      low: Math.min(last.low, px, liveTick.low ?? px),
    };
    return [...base.slice(0, -1), updated];
  }, [dossier?.candles, liveTick]);

  const supportLvl = pz?.support_level ?? tg?.prior_support ?? tg?.support_20d ?? null;
  const resistanceLvl = pz?.resistance_level ?? tg?.prior_resistance ?? tg?.resistance_20d ?? null;

  const hi52 = f?.high_52w ?? dossier?.high_52w ?? null;
  const lo52 = f?.low_52w ?? dossier?.low_52w ?? null;
  const range52wPct =
    dossier?.range_52w_pct != null
      ? Math.max(0, Math.min(100, Math.round(dossier.range_52w_pct)))
      : hi52 && lo52 && hi52 > lo52 && dossier?.last_price
      ? Math.max(0, Math.min(100, Math.round(((dossier.last_price - lo52) / (hi52 - lo52)) * 100)))
      : null;
  const offHigh52wPct =
    hi52 && hi52 > 0 && dossier?.last_price ? ((dossier.last_price - hi52) / hi52) * 100 : null;

  const overviewPairs: Array<Array<[string, string]>> = [
    [
      [t("resMktCap"), f?.market_cap_view || fmtCompactUsd(f?.market_cap_usd)],
      [t("resFwdPe"), fmtMultiple(f?.forward_pe)],
    ],
    [
      [t("resRoe"), f?.roe_pct != null ? `${f.roe_pct.toFixed(1)}%` : "—"],
      [t("resNetMargin"), f?.net_margin_pct != null ? `${f.net_margin_pct.toFixed(1)}%` : "—"],
    ],
    [
      [t("resDivYield"), f?.dividend_yield_pct != null ? `${f.dividend_yield_pct.toFixed(2)}%` : "—"],
      [t("resBeta"), f?.beta != null ? f.beta.toFixed(2) : "—"],
    ],
    [
      [t("resSupport"), fmtPrice(supportLvl)],
      [t("resResistance"), fmtPrice(resistanceLvl)],
    ],
    [
      [t("resRsi"), dossier?.rsi_14 != null ? dossier.rsi_14.toFixed(1) : "—"],
      [t("resRange52w"), range52wPct != null ? `${range52wPct}%` : "—"],
    ],
  ];

  const toneColor = (tone?: string) => {
    const low = (tone || "").toLowerCase();
    if (low.includes("bull") || low.includes("pos") || low.includes("good") || low.includes("buy")) {
      return palette.positive;
    }
    if (low.includes("bear") || low.includes("neg") || low.includes("risk") || low.includes("sell")) {
      return palette.negative;
    }
    if (low.includes("warn") || low.includes("caut")) return palette.warning;
    return palette.accent;
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bgCanvas }}
      contentContainerStyle={styles.body}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={handleRefresh}
          tintColor={palette.accent}
        />
      }
    >
      {/* Ticker Header */}
      <View style={styles.tickerTop}>
        <View style={styles.tickerIdentity}>
          <EntityAvatar
            symbol={activeSymbol}
            sector={f?.sector || dossier?.universe}
            size={40}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.symLine}>
              <Text style={[styles.symTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                {activeSymbol}
              </Text>
              {f?.sector || dossier?.universe ? (
                <Text
                  style={[
                    styles.sectorTag,
                    { color: palette.accent, backgroundColor: palette.accentSoft },
                  ]}
                  numberOfLines={1}
                >
                  {f?.sector || dossier?.universe}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.companyName, { color: palette.textSecondary }]} numberOfLines={1}>
              {dossier?.name || f?.name || activeSymbol}
            </Text>
          </View>
        </View>

        <View style={styles.headActions}>
          <Pressable
            onPress={() => {
              hapticSelect();
              toggleWatchlistSymbol(activeSymbol);
            }}
            hitSlop={6}
            style={[
              styles.chipBtn,
              {
                backgroundColor: pinned ? palette.accentSoft : palette.bgSurface,
                borderColor: pinned ? palette.accent : palette.borderSubtle,
              },
            ]}
          >
            <IconPin
              size={14}
              color={pinned ? palette.accent : palette.textSecondary}
              filled={pinned}
            />
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: pinned ? palette.accent : palette.textSecondary,
              }}
            >
              {pinned ? t("resPinned") : t("resPin")}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticSelect();
              setSearchModalOpen(true);
            }}
            hitSlop={6}
            style={[
              styles.chipBtn,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <IconResearch size={14} color={palette.textSecondary} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: palette.textPrimary }}>
              {t("resSearchBtn")}
            </Text>
          </Pressable>
        </View>
      </View>

      {error ? (
        <View
          style={[
            styles.errorBanner,
            { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
          ]}
        >
          <Text style={{ color: palette.negative, fontSize: 12.5, flex: 1 }}>{error}</Text>
          <Pressable
            onPress={() => {
              hapticSelect();
              loadDossier(true);
            }}
            style={[styles.retryChip, { borderColor: palette.negative }]}
          >
            <Text style={{ color: palette.negative, fontSize: 11.5, fontWeight: "700" }}>
              {t("pulseRetry")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Real-Time Live Ticker Strip */}
      {livePrice != null ? (
        <View style={styles.liveTickerBlock}>
          <View style={styles.livePriceRow}>
            <View
              style={[
                styles.livePriceBadge,
                tickDirection === "up"
                  ? { backgroundColor: palette.positiveSoft }
                  : tickDirection === "down"
                  ? { backgroundColor: palette.negativeSoft }
                  : null,
              ]}
            >
              <Text style={[styles.livePriceVal, { color: palette.textPrimary }]}>
                {fmtPrice(livePrice)}
              </Text>
            </View>
            {liveChangePct != null || liveChange != null ? (
              <Text
                style={[
                  styles.liveChangeVal,
                  {
                    color:
                      (liveChangePct ?? liveChange ?? 0) >= 0
                        ? palette.positive
                        : palette.negative,
                  },
                ]}
              >
                {liveChange != null ? `${fmtSignedUsd(liveChange)} ` : ""}
                {liveChangePct != null ? `(${fmtPct(liveChangePct)})` : ""}
              </Text>
            ) : null}
            <Pressable
              onPress={() => {
                hapticSelect();
                toggleTickerPaused();
              }}
              hitSlop={6}
              style={[
                styles.livePill,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <View style={[styles.liveDot, { backgroundColor: liveDotColor }]} />
              <Text style={[styles.livePillTxt, { color: palette.textSecondary }]}>
                {liveStatusText}
              </Text>
            </Pressable>
          </View>

          {liveTick?.extended_last != null && liveTick?.extended_change_pct != null ? (
            <Text style={[styles.extHoursTxt, { color: palette.textSecondary }]}>
              {liveTick.extended_type === "PRE_MKT"
                ? t("preMarket")
                : liveTick.extended_type === "POST_MKT"
                ? t("afterHours")
                : liveTick.extended_type || t("afterHours")}
              {`: ${fmtPrice(liveTick.extended_last)} (${fmtPct(liveTick.extended_change_pct)})`}
            </Text>
          ) : null}

          {liveTick?.open != null || (liveTick?.low != null && liveTick?.high != null) ? (
            <View style={styles.sessionOhlcRow}>
              {liveTick?.open != null ? (
                <Text style={[styles.sessionOhlcTxt, { color: palette.textMuted }]}>
                  {t("resOpen")}{" "}
                  <Text style={{ color: palette.textPrimary, fontWeight: "600" }}>
                    {fmtPrice(liveTick.open)}
                  </Text>
                </Text>
              ) : null}
              {liveTick?.low != null && liveTick?.high != null ? (
                <Text style={[styles.sessionOhlcTxt, { color: palette.textMuted }]}>
                  {t("resDayRange")}{" "}
                  <Text style={{ color: palette.textPrimary, fontWeight: "600" }}>
                    {`${fmtPrice(liveTick.low)}–${fmtPrice(liveTick.high)}`}
                  </Text>
                </Text>
              ) : null}
              {liveTick?.volume != null && liveTick.volume > 0 ? (
                <Text style={[styles.sessionOhlcTxt, { color: palette.textMuted }]}>
                  {t("resVol")}{" "}
                  <Text style={{ color: palette.textPrimary, fontWeight: "600" }}>
                    {fmtCompactCount(liveTick.volume)}
                  </Text>
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Interactive Price & Volume Chart Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
        ]}
      >
        {loading && !dossier ? (
          <View style={{ gap: 10 }}>
            <SkeletonBlock width="45%" height={30} palette={palette} />
            <SkeletonBlock height={200} palette={palette} />
            <SkeletonBlock height={30} palette={palette} />
          </View>
        ) : (
          <InteractiveChart
            candles={liveCandles}
            supportLevel={supportLvl}
            resistanceLevel={resistanceLvl}
            palette={palette}
            lang={lang}
          />
        )}
      </View>

      {/* Focused 4-Pill Sub-Navigation */}
      <View style={styles.subTabs}>
        {(
          [
            ["overview", t("resOverview")],
            ["financials", t("resFinancials")],
            ["analysts", t("resAnalysts")],
            ["news", t("resNews")],
          ] as Array<[ResearchSubTab, string]>
        ).map(([key, lbl]) => {
          const active = subTab === key;
          return (
            <Pressable
              key={key}
              onPress={() => {
                hapticSelect();
                setSubTab(key);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.subTabBtn,
                {
                  backgroundColor: active ? palette.accent : palette.bgSurface,
                  borderColor: active ? palette.accent : palette.borderSubtle,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 12,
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

      {/* SUB-TAB 1: OVERVIEW */}
      {subTab === "overview" ? (
        <>
          {/* Composite Verdict + Multi-Horizon Returns + Catalysts */}
          {dossier && (dossier.overall_verdict || dossier.return_60d_pct != null) ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              {dossier.overall_verdict ? (
                <View style={styles.verdictRow}>
                  <View
                    style={[
                      styles.scorePill,
                      { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                    ]}
                  >
                    <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "700" }}>
                      {dossier.overall_score != null
                        ? `${Math.round(dossier.overall_score)}/100 · `
                        : ""}
                      {dossier.overall_verdict}
                    </Text>
                  </View>
                </View>
              ) : null}

              {dossier.headline_thesis ? (
                <Text
                  style={{
                    color: palette.textSecondary,
                    fontSize: 12.5,
                    lineHeight: 18,
                    marginTop: 8,
                  }}
                >
                  {dossier.headline_thesis}
                </Text>
              ) : null}

              {/* Multi-Horizon Return Strip */}
              <View style={styles.returnStrip}>
                {(
                  [
                    ["1D", dossier.day_change_pct],
                    ["20D", dossier.return_20d_pct],
                    ["60D", dossier.return_60d_pct],
                    ["1Y", dossier.return_1y_pct],
                  ] as Array<[string, number | undefined]>
                )
                  .filter(([, v]) => v != null)
                  .map(([lbl, val]) => {
                    const up = (val || 0) >= 0;
                    return (
                      <View
                        key={lbl}
                        style={[
                          styles.retChip,
                          {
                            backgroundColor: up ? palette.positiveSoft : palette.negativeSoft,
                          },
                        ]}
                      >
                        <Text style={{ color: palette.textSecondary, fontSize: 10.5, fontWeight: "600" }}>
                          {lbl}
                        </Text>
                        <Text
                          style={{
                            color: up ? palette.positive : palette.negative,
                            fontSize: 12,
                            fontWeight: "700",
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {fmtPct(val)}
                        </Text>
                      </View>
                    );
                  })}
              </View>

              {/* Next Earnings / Ex-Dividend Pills */}
              {f?.next_earnings_date || f?.div_ex_date ? (
                <View style={styles.catalystRow}>
                  {f?.next_earnings_date ? (
                    <Text style={[styles.catBadge, { color: palette.textSecondary }]}>
                      {t("resEarningsNext")}: {f.next_earnings_date}
                    </Text>
                  ) : null}
                  {f?.div_ex_date ? (
                    <Text style={[styles.catBadge, { color: palette.textSecondary }]}>
                      {t("resExDivNext")}: {f.div_ex_date}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {/* 52-Week Visual Range Track */}
              {hi52 != null && lo52 != null && range52wPct != null ? (
                <View style={styles.rangeBox}>
                  <View style={styles.rangeLabels}>
                    <Text style={[styles.rangeCaption, { color: palette.textMuted }]}>
                      {t("resRange52w")}
                    </Text>
                    {offHigh52wPct != null ? (
                      <Text style={[styles.rangeCaption, { color: palette.textSecondary }]}>
                        {fmtPct(offHigh52wPct, 1)} {t("resOffHigh52w")}
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.rangeTrack, { backgroundColor: palette.bgElevated }]}>
                    <View
                      style={[
                        styles.rangeFill,
                        { width: `${range52wPct}%`, backgroundColor: palette.accent },
                      ]}
                    />
                  </View>
                  <View style={styles.rangeLabels}>
                    <Text style={[styles.rangeNum, { color: palette.textSecondary }]}>
                      {fmtPrice(lo52)}
                    </Text>
                    <Text style={[styles.rangeNum, { color: palette.textSecondary }]}>
                      {fmtPrice(hi52)}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Technical Signal Guide Card (Direction + Support/Resistance Callout + MACD/RSI/Volume) */}
          {tg && (tg.overall_direction || tg.sr_headline || (tg.indicator_signals || []).length > 0) ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <View style={styles.techHead}>
                <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                  {t("resTechTitle")}
                </Text>
                {tg.overall_direction ? (
                  <View
                    style={[
                      styles.dirPill,
                      {
                        borderColor: toneColor(tg.overall_tone || tg.overall_direction),
                        backgroundColor: palette.bgElevated,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color: toneColor(tg.overall_tone || tg.overall_direction),
                      }}
                    >
                      {tg.overall_direction}
                    </Text>
                  </View>
                ) : null}
              </View>

              {tg.overall_summary ? (
                <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 6 }}>
                  {tg.overall_summary}
                </Text>
              ) : null}

              {tg.sr_headline || tg.sr_instruction ? (
                <View
                  style={[
                    styles.srBox,
                    {
                      backgroundColor: palette.bgElevated,
                      borderLeftColor: toneColor(tg.sr_tone),
                    },
                  ]}
                >
                  {tg.sr_status_badge ? (
                    <Text
                      style={{
                        color: toneColor(tg.sr_tone),
                        fontSize: 10.5,
                        fontWeight: "700",
                        letterSpacing: 0.4,
                      }}
                    >
                      {tg.sr_status_badge}
                    </Text>
                  ) : null}
                  {tg.sr_headline ? (
                    <Text style={{ color: palette.textPrimary, fontSize: 12.5, fontWeight: "600", marginTop: 2 }}>
                      {tg.sr_headline}
                    </Text>
                  ) : null}
                  {tg.sr_instruction ? (
                    <Text style={{ color: palette.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 3 }}>
                      {tg.sr_instruction}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {Array.isArray(tg.indicator_signals) && tg.indicator_signals.length > 0 ? (
                <View style={[styles.pairList, { marginTop: 10 }]}>
                  {[0, 2]
                    .map((start) => (tg.indicator_signals || []).slice(start, start + 2))
                    .filter((pair) => pair.length > 0)
                    .map((pair, rIdx) => (
                      <View key={rIdx} style={styles.pairRow}>
                        {pair.map((sig, i) => {
                          const tc = toneColor(sig.tone || sig.direction || sig.signal);
                          return (
                            <View
                              key={i}
                              style={[
                                styles.sigChip,
                                {
                                  backgroundColor: palette.bgElevated,
                                  borderColor: palette.borderSubtle,
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  color: palette.textMuted,
                                  fontSize: 10.5,
                                  fontWeight: "600",
                                }}
                                numberOfLines={1}
                              >
                                {sig.label || sig.name || t("resSignalFallback")}
                              </Text>
                              <Text
                                style={{ color: tc, fontSize: 12, fontWeight: "700", marginTop: 2 }}
                                numberOfLines={1}
                              >
                                {sig.signal || sig.direction || String(sig.value ?? "—")}
                              </Text>
                            </View>
                          );
                        })}
                        {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
                      </View>
                    ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Core Fundamentals & Key Levels Grid */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.pairList}>
              {overviewPairs.map((pair, rIdx) => (
                <View key={rIdx} style={styles.pairRow}>
                  {pair.map(([lbl, val]) => (
                    <View
                      key={lbl}
                      style={[styles.metricCell, { borderColor: palette.borderSubtle }]}
                    >
                      <Text style={[styles.metricLbl, { color: palette.textMuted }]}>{lbl}</Text>
                      <Text style={[styles.metricVal, { color: palette.textPrimary }]}>{val}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>

            <Pressable
              onPress={() => {
                hapticSelect();
                router.push({
                  pathname: "/(tabs)/portfolio",
                  params: { add: "1", symbol: activeSymbol },
                });
              }}
              style={[
                styles.secondaryBtn,
                { borderColor: palette.borderStrong, marginTop: 12 },
              ]}
            >
              <Text style={{ color: palette.accent, fontWeight: "600", fontSize: 13 }}>
                {t("resAddLot")} ({activeSymbol})
              </Text>
            </Pressable>
          </View>

          {/* Bull Case & Key Risks */}
          {dossier &&
          ((dossier.bull_case && dossier.bull_case.length > 0) ||
            (dossier.bear_risks && dossier.bear_risks.length > 0)) ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              {dossier.bull_case && dossier.bull_case.length > 0 ? (
                <View style={{ marginBottom: 10 }}>
                  <Text style={[styles.thesisHead, { color: palette.positive }]}>
                    {t("resBullCase")}
                  </Text>
                  {dossier.bull_case.slice(0, 3).map((b, i) => (
                    <Text
                      key={i}
                      style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 4 }}
                    >
                      • {b}
                    </Text>
                  ))}
                </View>
              ) : null}

              {dossier.bear_risks && dossier.bear_risks.length > 0 ? (
                <View>
                  <Text style={[styles.thesisHead, { color: palette.negative }]}>
                    {t("resBearRisks")}
                  </Text>
                  {dossier.bear_risks.slice(0, 3).map((r, i) => (
                    <Text
                      key={i}
                      style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 4 }}
                    >
                      • {r}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* On-Demand AI Research Brief Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.aiHeader}>
              <View style={styles.aiTitleRow}>
                <IconSpark size={16} color={palette.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                    {t("resAiTitle")}
                  </Text>
                  <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
                    {t("resAiSub")}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={handleGenerateAiBrief}
                disabled={aiLoading || !dossier}
                style={[
                  styles.aiBtn,
                  { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                ]}
              >
                {aiLoading ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <ActivityIndicator size="small" color={palette.accent} />
                    <Text style={{ color: palette.accent, fontSize: 11.5, fontWeight: "700" }}>
                      {t("resAiLoading")}
                    </Text>
                  </View>
                ) : (
                  <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "700" }}>
                    {t("resAiRun")}
                  </Text>
                )}
              </Pressable>
            </View>

            {aiBrief?.error ? (
              <Text style={{ color: palette.negative, fontSize: 12.5, marginTop: 10 }}>
                {aiBrief.error}
              </Text>
            ) : aiBrief?.summary || aiBrief?.headline ? (
              <View style={{ marginTop: 10, gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {aiBrief.stance_badge ? (
                    <Text
                      style={[
                        styles.stanceBadge,
                        {
                          color: toneColor(aiBrief.stance_tone),
                          backgroundColor: palette.bgElevated,
                        },
                      ]}
                    >
                      {aiBrief.stance_badge}
                    </Text>
                  ) : null}
                  {aiBrief.headline ? (
                    <Text
                      style={{ color: palette.textPrimary, fontSize: 14, fontWeight: "700", flex: 1 }}
                    >
                      {aiBrief.headline}
                    </Text>
                  ) : null}
                </View>

                {aiBrief.summary ? (
                  <Text style={{ color: palette.textSecondary, fontSize: 13, lineHeight: 19 }}>
                    {aiBrief.summary}
                  </Text>
                ) : null}
                {(aiBrief.bullets || []).slice(0, 4).map((b, i) => (
                  <Text
                    key={`b-${i}`}
                    style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 18 }}
                  >
                    • {b}
                  </Text>
                ))}
                {(aiBrief.risks || []).slice(0, 2).map((r, i) => (
                  <Text
                    key={`r-${i}`}
                    style={{ color: palette.warning, fontSize: 12, lineHeight: 17 }}
                  >
                    • {r}
                  </Text>
                ))}
                {aiBrief.action_plan ? (
                  <Text
                    style={{
                      color: palette.accent,
                      fontSize: 12,
                      lineHeight: 17,
                      marginTop: 4,
                      fontWeight: "600",
                    }}
                  >
                    {aiBrief.action_plan}
                  </Text>
                ) : null}
                {aiBrief.citations && aiBrief.citations.length > 0 ? (
                  <View style={styles.citeWrap}>
                    {aiBrief.citations.slice(0, 6).map((c, i) => (
                      <Text
                        key={i}
                        style={[
                          styles.citeChip,
                          { color: palette.textSecondary, backgroundColor: palette.bgElevated },
                        ]}
                      >
                        {c.label}: {c.value}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>
                {t("resAiConsent")}
              </Text>
            )}
          </View>
        </>
      ) : null}

      {/* SUB-TAB 2: FINANCIALS */}
      {subTab === "financials" ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 10 }]}>
            {t("resFinancialsTitle")}
          </Text>
          {auxLoading ? (
            <SkeletonBlock height={170} palette={palette} />
          ) : auxError ? (
            <View style={styles.retryRow}>
              <Text style={{ color: palette.negative, fontSize: 12.5, flex: 1 }}>{auxError}</Text>
              <Pressable
                onPress={() => loadSubTabData("financials", activeSymbol, true)}
                style={[styles.retryChip, { borderColor: palette.accent }]}
              >
                <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "700" }}>
                  {t("pulseRetry")}
                </Text>
              </Pressable>
            </View>
          ) : xbrl?.available ? (
            <FinancialsBars
              annual={xbrl.annual}
              quarterly={xbrl.quarterly}
              summary={xbrl.summary}
              palette={palette}
              lang={lang}
            />
          ) : (
            <Text style={{ color: palette.textMuted, fontSize: 13, paddingVertical: 18 }}>
              {t("resFinancialsEmpty")}
            </Text>
          )}
        </View>
      ) : null}

      {/* SUB-TAB 3: ANALYST TARGETS */}
      {subTab === "analysts" ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          {auxLoading ? (
            <SkeletonBlock height={180} palette={palette} />
          ) : auxError ? (
            <View style={styles.retryRow}>
              <Text style={{ color: palette.negative, fontSize: 12.5, flex: 1 }}>{auxError}</Text>
              <Pressable
                onPress={() => loadSubTabData("analysts", activeSymbol, true)}
                style={[styles.retryChip, { borderColor: palette.accent }]}
              >
                <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "700" }}>
                  {t("pulseRetry")}
                </Text>
              </Pressable>
            </View>
          ) : analysts?.available && analysts.target_average ? (
            <>
              <View style={styles.pairList}>
                <View style={styles.pairRow}>
                  <View style={[styles.metricCell, { borderColor: palette.borderSubtle }]}>
                    <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                      {t("resAnalystConsensus")}
                    </Text>
                    <Text style={[styles.metricVal, { color: palette.accent }]}>
                      {analysts.consensus_rating || "—"}
                    </Text>
                    {analysts.analyst_count ? (
                      <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 2 }}>
                        {analysts.analyst_count} {t("resAnalystCount")}
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.metricCell, { borderColor: palette.borderSubtle }]}>
                    <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                      {t("resAnalystAvg")}
                    </Text>
                    <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                      {fmtPrice(analysts.target_average)}
                    </Text>
                    {analysts.target_median ? (
                      <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 2 }}>
                        {t("resAnalystMedian")}: {fmtPrice(analysts.target_median)}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.pairRow}>
                  <View style={[styles.metricCell, { borderColor: palette.borderSubtle }]}>
                    <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                      {t("resAnalystHigh")}
                    </Text>
                    <Text style={[styles.metricVal, { color: palette.positive }]}>
                      {fmtPrice(analysts.target_high)}
                    </Text>
                  </View>
                  <View style={[styles.metricCell, { borderColor: palette.borderSubtle }]}>
                    <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                      {t("resAnalystLow")}
                    </Text>
                    <Text style={[styles.metricVal, { color: palette.negative }]}>
                      {fmtPrice(analysts.target_low)}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Stacked Buy / Hold / Sell Breakdown Bar */}
              {analysts.rating_breakdown && analysts.rating_breakdown.count > 0 ? (
                (() => {
                  const rb = analysts.rating_breakdown;
                  const buys = rb.strong_buy + rb.buy;
                  const holds = rb.hold;
                  const sells = rb.sell + rb.strong_sell;
                  const tot = Math.max(1, buys + holds + sells);
                  return (
                    <View style={{ marginTop: 12 }}>
                      <View style={styles.breakdownBar}>
                        {buys > 0 ? (
                          <View
                            style={{
                              flex: buys / tot,
                              backgroundColor: palette.positive,
                              height: "100%",
                            }}
                          />
                        ) : null}
                        {holds > 0 ? (
                          <View
                            style={{
                              flex: holds / tot,
                              backgroundColor: palette.warning,
                              height: "100%",
                            }}
                          />
                        ) : null}
                        {sells > 0 ? (
                          <View
                            style={{
                              flex: sells / tot,
                              backgroundColor: palette.negative,
                              height: "100%",
                            }}
                          />
                        ) : null}
                      </View>
                      <View style={styles.breakdownLegend}>
                        <Text style={{ color: palette.positive, fontSize: 11, fontWeight: "700" }}>
                          {t("resAnalystBuy")} {buys}
                        </Text>
                        <Text style={{ color: palette.warning, fontSize: 11, fontWeight: "700" }}>
                          {t("resAnalystHold")} {holds}
                        </Text>
                        <Text style={{ color: palette.negative, fontSize: 11, fontWeight: "700" }}>
                          {t("resAnalystSell")} {sells}
                        </Text>
                      </View>
                    </View>
                  );
                })()
              ) : null}

              {dossier?.last_price ? (
                <Text
                  style={{
                    color:
                      analysts.target_average >= dossier.last_price
                        ? palette.positive
                        : palette.negative,
                    fontSize: 13,
                    fontWeight: "700",
                    marginTop: 12,
                    marginBottom: 4,
                  }}
                >
                  {t("resAnalystUpside")}:{" "}
                  {fmtPct(
                    ((analysts.target_average - dossier.last_price) / dossier.last_price) * 100
                  )}
                </Text>
              ) : null}

              {(analysts.individual_ratings || []).slice(0, 8).map((r, i) => (
                <View
                  key={i}
                  style={[styles.listRow, { borderTopColor: palette.borderSubtle }]}
                >
                  <InstitutionAvatar
                    institution={{
                      name: r.firm || t("resDeskFallback"),
                      categoryLabel: "bank",
                    }}
                    size={26}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}
                      numberOfLines={1}
                    >
                      {r.firm || t("resDeskFallback")}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                      {fmtDateShort(r.date, lang)} ·{" "}
                      {r.rating || r.action || t("resUpdateFallback")}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: "700" }}>
                      {fmtPrice(r.target_new)}
                    </Text>
                    {r.target_prior != null ? (
                      <Text style={{ color: palette.textMuted, fontSize: 10.5 }}>
                        {fmtPrice(r.target_prior)} →
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </>
          ) : (
            <Text style={{ color: palette.textMuted, fontSize: 13, paddingVertical: 18 }}>
              {t("resAnalystEmpty")}
            </Text>
          )}
        </View>
      ) : null}

      {/* SUB-TAB 4: INSIDERS & NEWS */}
      {subTab === "news" ? (
        <>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.techHead}>
              <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                {t("resInsidersTitle")}
              </Text>
              {insiders?.net_signal ? (
                <Text
                  style={[
                    styles.stanceBadge,
                    {
                      color: toneColor(insiders.signal_tone || insiders.net_signal),
                      backgroundColor: palette.bgElevated,
                    },
                  ]}
                >
                  {insiders.net_signal}
                </Text>
              ) : null}
            </View>

            {insiders &&
            (insiders.open_market_buy_usd_90d != null ||
              insiders.open_market_sell_usd_90d != null) ? (
              <View style={styles.insiderFlowRow}>
                <Text style={{ color: palette.positive, fontSize: 11.5, fontWeight: "700" }}>
                  {t("resInsidersBuy90d")}: {fmtCompactUsd(insiders.open_market_buy_usd_90d || 0)}
                </Text>
                <Text style={{ color: palette.negative, fontSize: 11.5, fontWeight: "700" }}>
                  {t("resInsidersSell90d")}: {fmtCompactUsd(insiders.open_market_sell_usd_90d || 0)}
                </Text>
              </View>
            ) : null}

            {auxLoading ? (
              <SkeletonBlock height={110} palette={palette} style={{ marginTop: 8 }} />
            ) : auxError ? (
              <View style={styles.retryRow}>
                <Text style={{ color: palette.negative, fontSize: 12.5, flex: 1 }}>{auxError}</Text>
                <Pressable
                  onPress={() => loadSubTabData("news", activeSymbol, true)}
                  style={[styles.retryChip, { borderColor: palette.accent }]}
                >
                  <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "700" }}>
                    {t("pulseRetry")}
                  </Text>
                </Pressable>
              </View>
            ) : insiders?.transactions && insiders.transactions.length > 0 ? (
              insiders.transactions.slice(0, 6).map((tx, i) => {
                const isBuy = /buy|purchase/i.test(tx.action || "") || tx.code === "P";
                return (
                  <Pressable
                    key={i}
                    onPress={() => openSecureExternalLink(tx.url)}
                    disabled={!safeHttpsUrl(tx.url)}
                    style={[styles.listRow, { borderTopColor: palette.borderSubtle }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}>
                        {tx.insider || t("resExecFallback")}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 11.5 }} numberOfLines={1}>
                        {fmtDateShort(tx.date, lang)} · {tx.role || t("resOfficerFallback")}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text
                        style={{
                          color: isBuy ? palette.positive : palette.negative,
                          fontSize: 12,
                          fontWeight: "700",
                        }}
                      >
                        {tx.action || t("resFilingFallback")}
                      </Text>
                      <Text style={{ color: palette.textSecondary, fontSize: 11.5 }}>
                        {fmtCompactUsd(tx.value_usd)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            ) : (
              <Text style={{ color: palette.textMuted, fontSize: 12.5, paddingVertical: 10 }}>
                {t("resInsidersEmpty")}
              </Text>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.techHead}>
              <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                {t("resNewsTitle")}
              </Text>
              {dossier?.news_sentiment_label ? (
                <Text
                  style={[
                    styles.stanceBadge,
                    {
                      color: toneColor(dossier.news_sentiment_label),
                      backgroundColor: palette.bgElevated,
                    },
                  ]}
                >
                  {dossier.news_sentiment_label}
                </Text>
              ) : null}
            </View>
            {dossier?.news_items && dossier.news_items.length > 0 ? (
              dossier.news_items.slice(0, 8).map((item, i) => (
                <Pressable
                  key={i}
                  onPress={() => openSecureExternalLink(item.url)}
                  style={[styles.listRow, { borderTopColor: palette.borderSubtle }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: palette.textPrimary,
                        fontSize: 13,
                        lineHeight: 18,
                        fontWeight: "500",
                      }}
                    >
                      {item.title}
                    </Text>
                    <View style={styles.newsMetaRow}>
                      <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                        {item.source || item.publisher || t("resNewsSourceFallback")} ·{" "}
                        {fmtDateShort(item.published_at, lang)}
                      </Text>
                      {item.sentiment_label ? (
                        <Text
                          style={{
                            color: toneColor(item.sentiment_label),
                            fontSize: 10.5,
                            fontWeight: "600",
                          }}
                        >
                          {item.sentiment_label}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              ))
            ) : (
              <Text style={{ color: palette.textMuted, fontSize: 12.5, paddingVertical: 10 }}>
                {t("resNewsEmpty")}
              </Text>
            )}
          </View>
        </>
      ) : null}

      <Text style={[styles.footnote, { color: palette.textMuted }]}>
        {t("resDataDisclaimer")}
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
  tickerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  tickerIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingRight: 4,
  },
  symLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  symTitle: {
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  sectorTag: {
    fontSize: 11,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    overflow: "hidden",
    flexShrink: 1,
  },
  companyName: {
    fontSize: 12.5,
    marginTop: 2,
  },
  headActions: {
    flexDirection: "row",
    gap: 6,
  },
  chipBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  liveTickerBlock: {
    gap: 5,
    marginTop: -2,
  },
  livePriceRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  livePriceBadge: {
    borderRadius: RADII.sm,
    paddingHorizontal: 4,
    paddingVertical: 1,
    marginLeft: -4,
  },
  livePriceVal: {
    fontSize: 26,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.5,
  },
  liveChangeVal: {
    fontSize: 13.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  livePillTxt: {
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  extHoursTxt: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  sessionOhlcRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  sessionOhlcTxt: {
    fontSize: 11.5,
    fontVariant: ["tabular-nums"],
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
  },
  retryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  retryChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 15,
  },
  subTabs: {
    flexDirection: "row",
    gap: 6,
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
  verdictRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  scorePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  returnStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
  },
  retChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.sm,
  },
  catalystRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 10,
  },
  catBadge: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  rangeBox: {
    marginTop: 12,
    gap: 4,
  },
  rangeLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rangeCaption: {
    fontSize: 11,
    fontWeight: "600",
  },
  rangeTrack: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  rangeFill: {
    height: "100%",
    borderRadius: 3,
  },
  rangeNum: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  techHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  dirPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  srBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: RADII.sm,
    borderLeftWidth: 3,
  },
  sigChip: {
    flex: 1,
    padding: 9,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  pairList: {
    gap: 8,
  },
  pairRow: {
    flexDirection: "row",
    gap: 8,
  },
  metricCell: {
    flex: 1,
    padding: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  metricLbl: {
    fontSize: 11,
    fontWeight: "600",
  },
  metricVal: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 3,
    fontVariant: ["tabular-nums"],
  },
  secondaryBtn: {
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  thesisHead: {
    fontSize: 12.5,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  aiHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  aiTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  cardSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  aiBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  stanceBadge: {
    fontSize: 10.5,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  citeWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  citeChip: {
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
    overflow: "hidden",
  },
  breakdownBar: {
    flexDirection: "row",
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  breakdownLegend: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 5,
  },
  insiderFlowRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    marginBottom: 4,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  newsMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
    gap: 8,
  },
  footnote: {
    fontSize: 11,
    textAlign: "center",
  },
});
