import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { DisciplineRing } from "../../src/components/DisciplineRing";
import { EntityAvatar } from "../../src/components/EntityAvatar";
import { IconRefresh, IconSpark, IconUpload } from "../../src/components/Icons";
import { SkeletonBlock } from "../../src/components/SkeletonBlock";
import { type AiBriefResponse, fetchOnDemandAiBrief } from "../../src/services/apiClient";
import {
  type CsvImportPreview,
  type CsvWarningItem,
  parseBrokerageCsvWithPreview,
} from "../../src/services/brokerCsv";
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import {
  fmtDateShort,
  fmtProfitFactor,
  fmtSignedUsd,
  fmtUsd,
} from "../../src/utils/format";
import { hapticImpact, hapticNotify, hapticSelect } from "../../src/utils/haptics";

const COACH_BANNER = require("../../assets/coach-banner.jpg");

const EMOTION_PRESETS: Array<{ value: string | null; key: string }> = [
  { value: null, key: "coachEmotionUntagged" },
  { value: "Calm / Planned", key: "coachEmotionCalm" },
  { value: "FOMO / Chasing", key: "coachEmotionFomo" },
  { value: "Revenge / Tilt", key: "coachEmotionTilt" },
  { value: "Fear / Panic", key: "coachEmotionPanic" },
  { value: "Euphoric", key: "coachEmotionEuphoric" },
  { value: "Boredom", key: "coachEmotionBoredom" },
];

export default function CoachScreen() {
  const {
    palette,
    lang,
    t,
    lots,
    syncedTrades,
    costBasisMethod,
    setCostBasisMethod,
    coachReport,
    coachLoading,
    coachEnriching,
    coachError,
    geminiKey,
    appendImportedTrades,
    auditPortfolioLotsAsTrades,
    syncTradesToPortfolio,
    updateTradeEmotion,
    runCoachAudit,
    clearSyncedTrades,
  } = useApp();

  const [preview, setPreview] = useState<CsvImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [aiBrief, setAiBrief] = useState<AiBriefResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const handlePickCsv = async () => {
    setImportError(null);
    setSyncNotice(null);
    hapticSelect();
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/csv", "text/comma-separated-values", "text/plain", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      let text = "";
      if (Platform.OS === "web") {
        const resp = await fetch(asset.uri);
        text = await resp.text();
      } else {
        // Modern Expo SDK 58 FileSystem API (replaces deprecated readAsStringAsync)
        text = await new File(asset.uri).text();
      }
      const existingHashes = new Set(syncedTrades.map((x) => x.dedupe_hash));
      const parsed = parseBrokerageCsvWithPreview(text, existingHashes);
      setPreview(parsed);
    } catch {
      setImportError(t("coachCsvReadError"));
    }
  };

  const confirmImport = async () => {
    if (!preview) return;
    const toImport = preview.trades;
    setPreview(null);
    if (toImport.length > 0) {
      hapticNotify("success");
      await appendImportedTrades(toImport);
    }
  };

  const handleSyncToPortfolio = async () => {
    hapticSelect();
    const added = await syncTradesToPortfolio();
    hapticNotify("success");
    setSyncNotice(`${t("coachSyncedToPortMsg")} (+${added})`);
  };

  const handleClearTrades = () => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(t("coachClearConfirmMsg"))) {
        clearSyncedTrades().catch(() => {});
      }
      return;
    }
    Alert.alert(t("coachClearConfirmTitle"), t("coachClearConfirmMsg"), [
      { text: t("portCancel"), style: "cancel" },
      {
        text: t("coachClearTrades"),
        style: "destructive",
        onPress: () => {
          hapticNotify("warning");
          clearSyncedTrades().catch(() => {});
        },
      },
    ]);
  };

  const handleCoachAiBrief = async () => {
    if (!coachReport) return;
    hapticSelect();
    setAiLoading(true);
    try {
      const res = await fetchOnDemandAiBrief(
        "coach",
        "PORTFOLIO",
        {
          discipline_score: coachReport.discipline_score,
          grade: coachReport.grade,
          archetype: coachReport.archetype,
          closed_round_trips: coachReport.closed_round_trips,
          win_rate_pct: coachReport.win_rate_pct,
          profit_factor: coachReport.profit_factor,
          realized_pnl_usd: coachReport.realized_pnl_usd,
          disposition_hold_ratio: coachReport.disposition_hold_ratio,
          avg_mfe_capture_pct: coachReport.avg_mfe_capture_pct,
          avg_mae_pct: coachReport.avg_mae_pct,
          churn_alpha_vs_hold_usd: coachReport.churn_alpha_vs_hold_usd,
          biases: coachReport.biases.map((b) => ({
            title: b.title,
            score: b.score,
            severity: b.severity,
            headline: b.headline,
            estimated_leak_usd: b.estimated_leak_usd,
          })),
        },
        lang,
        geminiKey
      );
      setAiBrief(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("no_ai_key_configured")) {
        const worst = [...coachReport.biases].sort((a, b) => a.score - b.score).slice(0, 2);
        setAiBrief({
          headline: `${coachReport.grade} · ${coachReport.archetype || t("coachArchetypeFallback")}`,
          summary: coachReport.summary,
          bullets: worst.map((b) => `${b.title}: ${b.headline}`),
          action_plan: coachReport.guardrails[0] || t("resAiFallbackHint"),
        });
      } else {
        setAiBrief({ error: t("resAiError") });
      }
    } finally {
      setAiLoading(false);
    }
  };

  const formatWarning = (w: CsvWarningItem): string => {
    if (w.code === "too_few_rows") return t("coachWarnTooFew");
    if (w.code === "multi_currency") return `${t("coachWarnMultiCcy")} ${w.detail || ""}`.trim();
    return t("coachWarnSellOnly");
  };

  const cycleEmotion = (dedupeHash: string, current: string | null) => {
    hapticImpact("light");
    const curIdx = EMOTION_PRESETS.findIndex((p) => p.value === current);
    const next = EMOTION_PRESETS[(curIdx + 1) % EMOTION_PRESETS.length];
    updateTradeEmotion(dedupeHash, next.value).catch(() => {});
  };

  const emotionLabel = (val: string | null): string => {
    const found = EMOTION_PRESETS.find((p) => p.value === val);
    return found ? t(found.key as Parameters<typeof t>[0]) : val || t("coachEmotionUntagged");
  };

  const isLight = palette.mode === "light";

  const kpiPairs: Array<Array<[string, string]>> = coachReport
    ? [
        [
          [t("coachRoundTrips"), String(coachReport.closed_round_trips)],
          [t("coachWinRate"), `${coachReport.win_rate_pct.toFixed(1)}%`],
        ],
        [
          [t("coachProfitFactor"), fmtProfitFactor(coachReport.profit_factor)],
          [t("coachNetPnl"), fmtSignedUsd(coachReport.realized_pnl_usd)],
        ],
        [
          [t("coachHoldRatio"), `${coachReport.disposition_hold_ratio.toFixed(2)}x`],
          [t("coachFillsAudited"), String(coachReport.total_fills)],
        ],
        [
          [
            t("coachMfeMae"),
            coachReport.avg_mfe_capture_pct != null
              ? `${Math.round(coachReport.avg_mfe_capture_pct)}% / ${(coachReport.avg_mae_pct ?? 0).toFixed(1)}%`
              : "—",
          ],
          [t("coachActiveVsHold"), fmtSignedUsd(coachReport.churn_alpha_vs_hold_usd)],
        ],
      ]
    : [];

  const monthRows: Array<typeof coachReport extends null ? never : NonNullable<typeof coachReport>["monthly_calendar"]> = [];
  if (coachReport?.monthly_calendar?.length) {
    const sliced = coachReport.monthly_calendar.slice(-6);
    for (let i = 0; i < sliced.length; i += 2) {
      monthRows.push(sliced.slice(i, i + 2));
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bgCanvas }}
      contentContainerStyle={styles.body}
      refreshControl={
        <RefreshControl
          refreshing={coachLoading}
          onRefresh={() => runCoachAudit()}
          tintColor={palette.accent}
        />
      }
    >
      {/* Editorial Header Banner (Nano Banana Prism — Adaptive Dark/Light Scrim) */}
      <View
        style={[
          styles.heroBanner,
          { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
        ]}
      >
        <Image source={COACH_BANNER} style={styles.bannerImg} resizeMode="cover" />
        <View
          style={[
            styles.bannerScrim,
            { backgroundColor: isLight ? "rgba(15, 23, 42, 0.72)" : "rgba(9, 12, 17, 0.64)" },
          ]}
        />
        <View style={styles.bannerContent}>
          <Text style={styles.bannerTitle}>{t("coachTitle")}</Text>
          <Text style={styles.bannerSub}>{t("coachSubtitle")}</Text>

          <View style={styles.bannerControls}>
            <View style={styles.methodSeg}>
              {(["acb", "fifo"] as const).map((m) => {
                const active = costBasisMethod === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      hapticSelect();
                      setCostBasisMethod(m);
                    }}
                    style={[
                      styles.methodBtn,
                      {
                        backgroundColor: active ? palette.accent : "rgba(15, 20, 29, 0.80)",
                        borderColor: active ? palette.accent : "rgba(148, 163, 184, 0.36)",
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "700",
                        color: active ? palette.accentText : "#e2e8f0",
                      }}
                    >
                      {m === "acb" ? t("coachMethodAcb") : t("coachMethodFifo")}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.bannerRightBtns}>
              {syncedTrades.length > 0 ? (
                <Pressable onPress={handleSyncToPortfolio} style={styles.syncPortBtn}>
                  <Text style={styles.syncPortTxt}>{t("coachSyncToPortfolio")}</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={handlePickCsv}
                style={[styles.importBtn, { backgroundColor: palette.accent }]}
              >
                <IconUpload size={14} color={palette.accentText} />
                <Text style={[styles.importBtnTxt, { color: palette.accentText }]}>
                  {t("coachImportBtn")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>

      {syncNotice ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: palette.positiveSoft, borderColor: palette.positive },
          ]}
        >
          <Text style={{ color: palette.positive, fontSize: 12.5, fontWeight: "600" }}>
            {syncNotice}
          </Text>
        </View>
      ) : null}

      {importError || coachError ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
          ]}
        >
          <Text style={{ color: palette.negative, fontSize: 12.5, flex: 1 }}>
            {importError || coachError}
          </Text>
          {coachError ? (
            <Pressable
              onPress={() => runCoachAudit()}
              style={[styles.retryChip, { borderColor: palette.negative }]}
            >
              <Text style={{ color: palette.negative, fontSize: 11.5, fontWeight: "700" }}>
                {t("pulseRetry")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Enriching Historical K-lines Indicator */}
      {coachEnriching ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: palette.accentSoft, borderColor: palette.accent },
          ]}
        >
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={{ color: palette.accent, fontSize: 12.5, fontWeight: "600", flex: 1 }}>
            {t("coachEnrichingBars")}
          </Text>
        </View>
      ) : null}

      {/* Read-First Synced Results or Clean Empty State */}
      {coachLoading && !coachReport ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle, gap: 10 },
          ]}
        >
          <SkeletonBlock height={90} palette={palette} />
          <View style={styles.pairRow}>
            <SkeletonBlock height={58} palette={palette} style={{ flex: 1 }} />
            <SkeletonBlock height={58} palette={palette} style={{ flex: 1 }} />
          </View>
        </View>
      ) : coachReport ? (
        <>
          {/* Discipline Ring & KPI Matrix */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.scoreHero}>
              <DisciplineRing
                score={coachReport.discipline_score}
                grade={coachReport.grade}
                palette={palette}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.archetype, { color: palette.textPrimary }]}>
                  {coachReport.archetype || t("coachArchetypeFallback")}
                </Text>
                <Text style={[styles.summaryTxt, { color: palette.textSecondary }]}>
                  {coachReport.summary}
                </Text>
                <Text style={[styles.ohlcvBadge, { color: palette.accent }]}>
                  {t("coachOhlcvVerified")}: {coachReport.market_enriched_trades}/
                  {coachReport.closed_round_trips}
                </Text>
              </View>
            </View>

            <View style={styles.pairList}>
              {kpiPairs.map((pair, rIdx) => (
                <View key={rIdx} style={styles.pairRow}>
                  {pair.map(([lbl, val]) => (
                    <View
                      key={lbl}
                      style={[styles.kpiCell, { borderColor: palette.borderSubtle }]}
                    >
                      <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>{lbl}</Text>
                      <Text style={[styles.kpiVal, { color: palette.textPrimary }]}>{val}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </View>

          {/* On-Demand AI Psychology Coach */}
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
                    {t("coachAiTitle")}
                  </Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11.5, marginTop: 1 }}>
                    {t("coachAiSub")}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={handleCoachAiBrief}
                disabled={aiLoading}
                style={[
                  styles.aiBtn,
                  { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                ]}
              >
                {aiLoading ? (
                  <ActivityIndicator size="small" color={palette.accent} />
                ) : (
                  <Text style={{ color: palette.accent, fontSize: 12, fontWeight: "700" }}>
                    {t("coachAiRun")}
                  </Text>
                )}
              </Pressable>
            </View>

            {aiBrief?.error ? (
              <Text style={{ color: palette.negative, fontSize: 12.5, marginTop: 10 }}>
                {aiBrief.error}
              </Text>
            ) : aiBrief?.headline || aiBrief?.summary ? (
              <View style={{ marginTop: 10, gap: 6 }}>
                {aiBrief.headline ? (
                  <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: "700" }}>
                    {aiBrief.headline}
                  </Text>
                ) : null}
                {aiBrief.summary ? (
                  <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
                    {aiBrief.summary}
                  </Text>
                ) : null}
                {(aiBrief.bullets || []).slice(0, 3).map((b, i) => (
                  <Text
                    key={i}
                    style={{ color: palette.textSecondary, fontSize: 12, lineHeight: 17 }}
                  >
                    • {b}
                  </Text>
                ))}
                {aiBrief.action_plan ? (
                  <Text
                    style={{
                      color: palette.accent,
                      fontSize: 12,
                      fontWeight: "600",
                      lineHeight: 17,
                      marginTop: 3,
                    }}
                  >
                    {aiBrief.action_plan}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* 6 Behavioral Bias Leak Cards (with Evidence & Guardrail) */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={styles.headRow}>
              <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                {t("coachBiasesTitle")}
              </Text>
              <Pressable
                onPress={() => {
                  hapticSelect();
                  runCoachAudit();
                }}
                hitSlop={10}
                style={styles.iconAction}
              >
                <IconRefresh size={15} color={palette.accent} />
              </Pressable>
            </View>

            {(coachReport.biases || []).map((b, idx) => {
              const sev = (b.severity || "").toLowerCase();
              const isHealthy = sev === "healthy" || b.score >= 80;
              const isWatch = !isHealthy && (sev === "watch" || b.score >= 55);
              const sevColor = isHealthy
                ? palette.positive
                : isWatch
                ? palette.warning
                : palette.negative;
              const sevBg = isHealthy
                ? palette.positiveSoft
                : isWatch
                ? palette.warningSoft
                : palette.negativeSoft;
              return (
                <View
                  key={b.id}
                  style={[
                    styles.biasRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: palette.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.biasTop}>
                    <Text style={[styles.biasTitle, { color: palette.textPrimary }]}>
                      {b.title || t("coachBiasFallback")}
                    </Text>
                    <View style={[styles.sevPill, { backgroundColor: sevBg }]}>
                      <Text style={{ color: sevColor, fontSize: 11, fontWeight: "700" }}>
                        {b.score}/100
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: palette.textSecondary, fontSize: 12.5, marginTop: 4 }}>
                    {b.headline}
                  </Text>
                  {b.estimated_leak_usd != null && b.estimated_leak_usd < -1 ? (
                    <Text
                      style={{
                        color: palette.negative,
                        fontSize: 12,
                        fontWeight: "600",
                        marginTop: 3,
                      }}
                    >
                      {t("coachEstImpact")}: {fmtUsd(b.estimated_leak_usd)}
                    </Text>
                  ) : null}
                  {b.detail ? (
                    <Text style={{ color: palette.textMuted, fontSize: 11.5, lineHeight: 16, marginTop: 3 }}>
                      {b.detail}
                    </Text>
                  ) : null}
                  {b.guardrail ? (
                    <Text style={{ color: palette.accent, fontSize: 11.5, lineHeight: 16, marginTop: 4 }}>
                      → {b.guardrail}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Monthly Consistency Strip (Paired 2-Col Rows) */}
          {monthRows.length > 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 10 }]}>
                {t("coachMonthlyTitle")}
              </Text>
              <View style={styles.pairList}>
                {monthRows.map((pair, rIdx) => (
                  <View key={rIdx} style={styles.pairRow}>
                    {pair.map((m) => {
                      const pos = m.realized_pnl_usd >= 0;
                      return (
                        <View
                          key={m.month}
                          style={[
                            styles.monthCell,
                            {
                              backgroundColor: pos ? palette.positiveSoft : palette.negativeSoft,
                              borderColor: palette.borderSubtle,
                            },
                          ]}
                        >
                          <Text
                            style={{ color: palette.textSecondary, fontSize: 11, fontWeight: "600" }}
                          >
                            {m.month}
                          </Text>
                          <Text
                            style={{
                              color: pos ? palette.positive : palette.negative,
                              fontSize: 13.5,
                              fontWeight: "700",
                              marginTop: 2,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {fmtSignedUsd(m.realized_pnl_usd)}
                          </Text>
                          <Text style={{ color: palette.textMuted, fontSize: 10.5, marginTop: 2 }}>
                            {m.trades} {t("coachTradesAbbr")}
                            {m.win_rate_pct != null
                              ? ` · ${t("coachWrAbbr")} ${m.win_rate_pct.toFixed(0)}%`
                              : m.buys != null && m.sells != null
                              ? ` · ${m.buys}/${m.sells}`
                              : ""}
                          </Text>
                        </View>
                      );
                    })}
                    {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Pre-Trade Guardrails */}
          {coachReport.guardrails && coachReport.guardrails.length > 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 8 }]}>
                {t("coachGuardrailsTitle")}
              </Text>
              {coachReport.guardrails.slice(0, 5).map((rule, i) => (
                <Text
                  key={i}
                  style={{
                    color: palette.textSecondary,
                    fontSize: 12.5,
                    lineHeight: 18,
                    marginBottom: 6,
                  }}
                >
                  • {rule}
                </Text>
              ))}
            </View>
          ) : null}

          {/* Recent Fills & 1-Tap Emotion Tagging */}
          {syncedTrades.length > 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 8 }]}>
                {t("coachRecentFills")}
              </Text>
              {syncedTrades.slice(0, 8).map((f, idx) => (
                <View
                  key={f.dedupe_hash || idx}
                  style={[
                    styles.fillRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: palette.borderSubtle,
                    },
                  ]}
                >
                  <EntityAvatar symbol={f.symbol} size={22} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}
                      numberOfLines={1}
                    >
                      {f.side === "sell"
                        ? t("portSideSell")
                        : f.side === "buy"
                        ? t("portSideBuy")
                        : "DIV"}{" "}
                      · {f.symbol} × {f.quantity}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11 }} numberOfLines={1}>
                      {fmtDateShort(f.executed_at, lang)} · {f.account_label} · {fmtUsd(f.price)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => cycleEmotion(f.dedupe_hash, f.emotion_tag)}
                    style={[
                      styles.emoChip,
                      {
                        backgroundColor: f.emotion_tag ? palette.accentSoft : palette.bgElevated,
                        borderColor: f.emotion_tag ? palette.accent : palette.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: f.emotion_tag ? palette.accent : palette.textSecondary,
                        fontSize: 11,
                        fontWeight: "600",
                      }}
                    >
                      {emotionLabel(f.emotion_tag)}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <Pressable
            onPress={handleClearTrades}
            style={[styles.clearBtn, { borderColor: palette.borderSubtle }]}
          >
            <Text style={{ color: palette.negative, fontSize: 12.5, fontWeight: "600" }}>
              {t("coachClearTrades")}
            </Text>
          </Pressable>
        </>
      ) : (
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.bgSurface,
              borderColor: palette.borderSubtle,
              alignItems: "center",
              paddingVertical: 28,
            },
          ]}
        >
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t("coachEmptyTitle")}
          </Text>
          <Text
            style={{
              color: palette.textSecondary,
              fontSize: 13,
              textAlign: "center",
              lineHeight: 19,
              marginTop: 6,
            }}
          >
            {t("coachEmptySub")}
          </Text>
          {lots.length > 0 ? (
            <Pressable
              onPress={() => {
                hapticSelect();
                auditPortfolioLotsAsTrades();
              }}
              style={[
                styles.auditLotsBtn,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <Text style={{ color: palette.accent, fontSize: 13, fontWeight: "700" }}>
                {t("coachAuditLotsBtn")} ({lots.length})
              </Text>
            </Pressable>
          ) : null}
          <Text
            style={{
              color: palette.textMuted,
              fontSize: 11.5,
              textAlign: "center",
              lineHeight: 17,
              marginTop: 12,
            }}
          >
            {t("coachSyncHint")}
          </Text>
        </View>
      )}

      <Text style={[styles.footnote, { color: palette.textMuted }]}>
        {t("coachEducationalNote")}
      </Text>

      {/* Mandatory Pre-Save Import Reconciliation Modal (Scrollable + Backdrop Dismiss) */}
      <Modal
        visible={preview != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreview(null)}
      >
        <Pressable
          style={[styles.modalOverlay, { backgroundColor: palette.bgOverlay }]}
          onPress={() => setPreview(null)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.previewCard,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderStrong },
            ]}
          >
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                {t("coachPreviewTitle")}
              </Text>
              <Text style={{ color: palette.textSecondary, fontSize: 12.5, marginTop: 3 }}>
                {t("coachPreviewSub")}
              </Text>

              {preview ? (
                <>
                  <View style={[styles.pairList, { marginTop: 14 }]}>
                    <View style={styles.pairRow}>
                      <View style={[styles.kpiCell, { borderColor: palette.borderSubtle }]}>
                        <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>
                          {t("coachPreviewBroker")}
                        </Text>
                        <Text style={[styles.kpiVal, { color: palette.accent }]}>
                          {preview.detectedBroker}
                        </Text>
                      </View>
                      <View style={[styles.kpiCell, { borderColor: palette.borderSubtle }]}>
                        <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>
                          {t("coachPreviewAccepted")}
                        </Text>
                        <Text style={[styles.kpiVal, { color: palette.positive }]}>
                          {preview.acceptedCount}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.pairRow}>
                      <View style={[styles.kpiCell, { borderColor: palette.borderSubtle }]}>
                        <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>
                          {t("coachPreviewDupes")}
                        </Text>
                        <Text style={[styles.kpiVal, { color: palette.textSecondary }]}>
                          {preview.duplicateCount}
                        </Text>
                      </View>
                      <View style={[styles.kpiCell, { borderColor: palette.borderSubtle }]}>
                        <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>
                          {t("coachPreviewRejected")}
                        </Text>
                        <Text style={[styles.kpiVal, { color: palette.warning }]}>
                          {preview.rejectedCount}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {preview.warningItems.map((w, i) => (
                    <Text
                      key={i}
                      style={{ color: palette.warning, fontSize: 12, marginTop: 8, lineHeight: 17 }}
                    >
                      • {formatWarning(w)}
                    </Text>
                  ))}

                  <View style={styles.previewActions}>
                    <Pressable
                      onPress={() => setPreview(null)}
                      style={[styles.cancelBtn, { borderColor: palette.borderSubtle }]}
                    >
                      <Text
                        style={{ color: palette.textSecondary, fontWeight: "600", fontSize: 13 }}
                      >
                        {t("coachPreviewCancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={confirmImport}
                      disabled={preview.acceptedCount === 0}
                      style={[
                        styles.confirmBtn,
                        {
                          backgroundColor: palette.accent,
                          opacity: preview.acceptedCount === 0 ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}
                      >
                        {t("coachPreviewConfirm")}
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  heroBanner: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: "hidden",
    minHeight: 152,
  },
  bannerImg: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
  },
  bannerScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  bannerContent: {
    padding: 16,
    justifyContent: "space-between",
    gap: 10,
  },
  bannerTitle: {
    color: "#f8fafc",
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  bannerSub: {
    color: "#e2e8f0",
    fontSize: 12.5,
  },
  bannerControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  methodSeg: {
    flexDirection: "row",
    gap: 6,
  },
  methodBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  bannerRightBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  syncPortBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: "rgba(15, 20, 29, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.36)",
  },
  syncPortTxt: {
    color: "#f8fafc",
    fontSize: 11.5,
    fontWeight: "700",
  },
  importBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  importBtnTxt: {
    fontSize: 12,
    fontWeight: "700",
  },
  noticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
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
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  iconAction: {
    padding: 6,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  scoreHero: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 14,
  },
  archetype: {
    fontSize: 16,
    fontWeight: "700",
  },
  summaryTxt: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 4,
  },
  ohlcvBadge: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 5,
  },
  pairList: {
    gap: 8,
  },
  pairRow: {
    flexDirection: "row",
    gap: 8,
  },
  kpiCell: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 10,
  },
  kpiLbl: {
    fontSize: 11,
    fontWeight: "600",
  },
  kpiVal: {
    fontSize: 14,
    fontWeight: "700",
    marginTop: 3,
    fontVariant: ["tabular-nums"],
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
  aiBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  biasRow: {
    paddingVertical: 11,
  },
  biasTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  biasTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "700",
  },
  sevPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  monthCell: {
    flex: 1,
    padding: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  fillRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    gap: 8,
  },
  emoChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  auditLotsBtn: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  clearBtn: {
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  footnote: {
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },
  modalOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  previewCard: {
    width: "100%",
    maxWidth: 400,
    maxHeight: "84%",
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 18,
  },
  previewActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  confirmBtn: {
    flex: 1.4,
    paddingVertical: 11,
    borderRadius: RADII.md,
    alignItems: "center",
  },
});
