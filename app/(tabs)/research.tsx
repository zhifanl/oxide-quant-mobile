import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { FinancialsBars } from "../../src/components/FinancialsBars";
import { IconPin, IconResearch, IconSpark } from "../../src/components/Icons";
import { InteractiveChart } from "../../src/components/InteractiveChart";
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
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import {
  fmtCompactUsd,
  fmtDateShort,
  fmtMultiple,
  fmtPct,
  fmtPrice,
} from "../../src/utils/format";

type ResearchSubTab = "overview" | "financials" | "analysts" | "news";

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

  const [aiBrief, setAiBrief] = useState<AiBriefResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const loadDossier = async (force = false) => {
    setLoading(true);
    setError(null);
    setAiBrief(null);
    try {
      const res = await fetchInvestorDossier(activeSymbol, 1260, force);
      setDossier(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setXbrl(null);
    setAnalysts(null);
    setInsiders(null);
    loadDossier(false);
  }, [activeSymbol]);

  // Lazy-fetch sub-tab data only when the user actually visits that tab (saves edge + mobile bandwidth)
  useEffect(() => {
    let alive = true;
    if (subTab === "financials" && !xbrl) {
      setAuxLoading(true);
      fetchXbrlFinancials(activeSymbol)
        .then((r) => alive && setXbrl(r))
        .catch(() => {})
        .finally(() => alive && setAuxLoading(false));
    } else if (subTab === "analysts" && !analysts) {
      setAuxLoading(true);
      fetchAnalystTargets(activeSymbol)
        .then((r) => alive && setAnalysts(r))
        .catch(() => {})
        .finally(() => alive && setAuxLoading(false));
    } else if (subTab === "news" && !insiders) {
      setAuxLoading(true);
      fetchInsiderFlow(activeSymbol)
        .then((r) => alive && setInsiders(r))
        .catch(() => {})
        .finally(() => alive && setAuxLoading(false));
    }
    return () => {
      alive = false;
    };
  }, [subTab, activeSymbol, xbrl, analysts, insiders]);

  const handleGenerateAiBrief = async () => {
    if (!dossier) return;
    setAiLoading(true);
    try {
      const res = await fetchOnDemandAiBrief(
        "investor",
        dossier.symbol,
        {
          last_price: dossier.last_price,
          return_60d_pct: dossier.return_60d_pct,
          rsi_14: dossier.rsi_14,
          fundamentals: dossier.fundamentals,
          technical_guide: dossier.technical_guide,
        },
        lang,
        geminiKey
      );
      setAiBrief(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate brief";
      if (msg.includes("no_ai_key_configured")) {
        // Deterministic grounded quantitative fallback when no free Gemini key is connected yet
        setAiBrief({
          headline:
            dossier.overall_verdict
              ? `${dossier.symbol} · ${dossier.overall_verdict}`
              : `${dossier.symbol} Quantitative Synthesis`,
          summary:
            dossier.headline_thesis ||
            dossier.technical_guide?.overall_summary ||
            `${dossier.symbol} last traded at ${fmtPrice(dossier.last_price)} with RSI(14) ${
              dossier.rsi_14 != null ? dossier.rsi_14.toFixed(1) : "—"
            }.`,
          bullets: (dossier.bull_case || []).slice(0, 3),
          risks: (dossier.bear_risks || []).slice(0, 2),
          action_plan:
            dossier.technical_guide?.sr_instruction ||
            (lang === "zh"
              ? "在账户设置中连接您的免费 Gemini API 密钥可解锁实时 AI 深度研判。"
              : "Connect your free Gemini API key in Account Settings to unlock live AI commentary."),
        });
      } else {
        setAiBrief({ error: msg });
      }
    } finally {
      setAiLoading(false);
    }
  };

  const pinned = watchlist.includes(activeSymbol);
  const f = dossier?.fundamentals;
  const tg = dossier?.technical_guide;
  const supportLvl = tg?.prior_support ?? tg?.support_20d ?? null;
  const resistanceLvl = tg?.prior_resistance ?? tg?.resistance_20d ?? null;
  const hi52 = f?.high_52w ?? dossier?.high_52w ?? null;
  const lo52 = f?.low_52w ?? dossier?.low_52w ?? null;
  const range52wPct =
    dossier?.range_52w_pct != null
      ? Math.round(dossier.range_52w_pct)
      : hi52 && lo52 && hi52 > lo52 && dossier?.last_price
      ? Math.round(((dossier.last_price - lo52) / (hi52 - lo52)) * 100)
      : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bgCanvas }}
      contentContainerStyle={styles.body}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => loadDossier(true)}
          tintColor={palette.accent}
        />
      }
    >
      {/* Ticker Header */}
      <View style={styles.tickerTop}>
        <View style={{ flex: 1 }}>
          <View style={styles.symLine}>
            <Text style={[styles.symTitle, { color: palette.textPrimary }]}>
              {activeSymbol}
            </Text>
            {f?.sector || dossier?.universe ? (
              <Text
                style={[
                  styles.sectorTag,
                  { color: palette.accent, backgroundColor: palette.accentSoft },
                ]}
              >
                {f?.sector || dossier?.universe}
              </Text>
            ) : null}
          </View>
          <Text style={[styles.companyName, { color: palette.textSecondary }]} numberOfLines={1}>
            {dossier?.name || f?.name || dossier?.data_source || activeSymbol}
          </Text>
        </View>

        <View style={styles.headActions}>
          <Pressable
            onPress={() => toggleWatchlistSymbol(activeSymbol)}
            style={[
              styles.chipBtn,
              {
                backgroundColor: pinned ? palette.accentSoft : palette.bgSurface,
                borderColor: pinned ? palette.accent : palette.borderSubtle,
              },
            ]}
          >
            <IconPin size={14} color={pinned ? palette.accent : palette.textSecondary} filled={pinned} />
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
            onPress={() => setSearchModalOpen(true)}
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
            styles.card,
            { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
          ]}
        >
          <Text style={{ color: palette.negative, fontSize: 12.5 }}>{error}</Text>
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
          <View style={styles.loaderBox}>
            <ActivityIndicator color={palette.accent} />
          </View>
        ) : (
          <InteractiveChart
            candles={dossier?.candles || []}
            support20d={supportLvl}
            resistance20d={resistanceLvl}
            palette={palette}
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
              onPress={() => setSubTab(key)}
              style={[
                styles.subTabBtn,
                {
                  backgroundColor: active ? palette.accent : palette.bgSurface,
                  borderColor: active ? palette.accent : palette.borderSubtle,
                },
              ]}
            >
              <Text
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

      {/* SUB-TAB 1: OVERVIEW (Fundamentals + Key Technicals + On-Demand AI Brief) */}
      {subTab === "overview" ? (
        <>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.metricsGrid}>
              {[
                [t("resMktCap"), f?.market_cap_view || fmtCompactUsd(f?.market_cap_usd)],
                [t("resFwdPe"), fmtMultiple(f?.forward_pe)],
                [t("resRoe"), f?.roe_pct != null ? `${f.roe_pct.toFixed(1)}%` : "—"],
                [t("resNetMargin"), f?.net_margin_pct != null ? `${f.net_margin_pct.toFixed(1)}%` : "—"],
                [t("resDivYield"), f?.dividend_yield_pct != null ? `${f.dividend_yield_pct.toFixed(2)}%` : "—"],
                [t("resBeta"), f?.beta != null ? f.beta.toFixed(2) : "—"],
                [t("resSupport"), fmtPrice(supportLvl)],
                [t("resResistance"), fmtPrice(resistanceLvl)],
                [t("resRsi"), dossier?.rsi_14 != null ? dossier.rsi_14.toFixed(1) : "—"],
                [t("resRange52w"), range52wPct != null ? `${range52wPct}%` : "—"],
              ].map(([lbl, val]) => (
                <View
                  key={lbl}
                  style={[styles.metricCell, { borderColor: palette.borderSubtle }]}
                >
                  <Text style={[styles.metricLbl, { color: palette.textMuted }]}>{lbl}</Text>
                  <Text style={[styles.metricVal, { color: palette.textPrimary }]}>{val}</Text>
                </View>
              ))}
            </View>

            <Pressable
              onPress={() => router.push("/(tabs)/portfolio")}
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

          {/* On-Demand AI Co-Analyst Card (Never Auto-Fires) */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.aiHeader}>
              <View style={styles.aiTitleRow}>
                <IconSpark size={16} color={palette.accent} />
                <View>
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
                style={[styles.aiBtn, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
              >
                {aiLoading ? (
                  <ActivityIndicator size="small" color={palette.accent} />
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
                {aiBrief.headline ? (
                  <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: "700" }}>
                    {aiBrief.headline}
                  </Text>
                ) : null}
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
            <View style={styles.loaderBox}>
              <ActivityIndicator color={palette.accent} />
            </View>
          ) : xbrl?.available && xbrl.annual && xbrl.annual.length > 0 ? (
            <FinancialsBars rows={xbrl.annual} palette={palette} />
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
            <View style={styles.loaderBox}>
              <ActivityIndicator color={palette.accent} />
            </View>
          ) : analysts?.available && analysts.target_average ? (
            <>
              <View style={styles.metricsGrid}>
                <View style={[styles.metricCell, { borderColor: palette.borderSubtle }]}>
                  <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                    {t("resAnalystConsensus")}
                  </Text>
                  <Text style={[styles.metricVal, { color: palette.accent }]}>
                    {analysts.consensus_rating || "—"}
                  </Text>
                </View>
                <View style={[styles.metricCell, { borderColor: palette.borderSubtle }]}>
                  <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                    {t("resAnalystAvg")}
                  </Text>
                  <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                    {fmtPrice(analysts.target_average)}
                  </Text>
                </View>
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

              {dossier?.last_price ? (
                <Text
                  style={{
                    color:
                      analysts.target_average >= dossier.last_price
                        ? palette.positive
                        : palette.negative,
                    fontSize: 13,
                    fontWeight: "600",
                    marginTop: 12,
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
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}>
                      {r.firm || "Research Desk"}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                      {fmtDateShort(r.date)} · {r.rating || r.action || "Update"}
                    </Text>
                  </View>
                  <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: "700" }}>
                    {fmtPrice(r.target_new)}
                  </Text>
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
            <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 6 }]}>
              {t("resInsidersTitle")}
            </Text>
            {auxLoading ? (
              <ActivityIndicator color={palette.accent} style={{ paddingVertical: 14 }} />
            ) : insiders?.transactions && insiders.transactions.length > 0 ? (
              insiders.transactions.slice(0, 6).map((tx, i) => {
                const isBuy = /buy|purchase/i.test(tx.action || "");
                return (
                  <View
                    key={i}
                    style={[styles.listRow, { borderTopColor: palette.borderSubtle }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}>
                        {tx.insider || "Executive"}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                        {fmtDateShort(tx.date)} · {tx.role || "Officer"}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text
                        style={{
                          color: isBuy ? palette.positive : palette.negative,
                          fontSize: 12.5,
                          fontWeight: "700",
                        }}
                      >
                        {tx.action}
                      </Text>
                      <Text style={{ color: palette.textSecondary, fontSize: 11.5 }}>
                        {fmtCompactUsd(tx.value_usd)}
                      </Text>
                    </View>
                  </View>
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
            <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 6 }]}>
              {t("resNewsTitle")}
            </Text>
            {dossier?.news_items && dossier.news_items.length > 0 ? (
              dossier.news_items.slice(0, 8).map((item, i) => (
                <Pressable
                  key={i}
                  onPress={() => {
                    if (item.url && /^https?:\/\//.test(item.url)) {
                      Linking.openURL(item.url).catch(() => {});
                    }
                  }}
                  style={[styles.listRow, { borderTopColor: palette.borderSubtle }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{ color: palette.textPrimary, fontSize: 13, lineHeight: 18, fontWeight: "500" }}
                    >
                      {item.title}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11, marginTop: 3 }}>
                      {item.source || item.publisher || "Market News"} · {fmtDateShort(item.published_at)}
                    </Text>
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
    gap: 10,
  },
  symLine: {
    flexDirection: "row",
    alignItems: "center",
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
  },
  companyName: {
    fontSize: 12.5,
    marginTop: 2,
  },
  headActions: {
    flexDirection: "row",
    gap: 8,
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
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 15,
  },
  loaderBox: {
    height: 150,
    alignItems: "center",
    justifyContent: "center",
  },
  subTabs: {
    flexDirection: "row",
    gap: 6,
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  metricCell: {
    width: "48.6%",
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
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  footnote: {
    fontSize: 11,
    textAlign: "center",
  },
});
