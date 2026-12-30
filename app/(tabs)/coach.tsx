import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useState } from "react";
import {
  ActivityIndicator,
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
import { IconRefresh, IconUpload } from "../../src/components/Icons";
import {
  type CsvImportPreview,
  parseBrokerageCsvWithPreview,
} from "../../src/services/brokerCsv";
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import { fmtSignedUsd, fmtUsd } from "../../src/utils/format";

const COACH_BANNER = require("../../assets/coach-banner.jpg");

export default function CoachScreen() {
  const {
    palette,
    t,
    syncedTrades,
    costBasisMethod,
    setCostBasisMethod,
    coachReport,
    coachLoading,
    coachError,
    appendImportedTrades,
    runCoachAudit,
    clearLocalTrades,
  } = useApp();

  const [preview, setPreview] = useState<CsvImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const handlePickCsv = async () => {
    setImportError(null);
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
        text = await FileSystem.readAsStringAsync(asset.uri);
      }
      const existingHashes = new Set(syncedTrades.map((x) => x.dedup_hash));
      const parsed = parseBrokerageCsvWithPreview(text, existingHashes);
      setPreview(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not read selected CSV file.");
    }
  };

  const confirmImport = async () => {
    if (!preview) return;
    const toImport = preview.trades;
    setPreview(null);
    if (toImport.length > 0) {
      await appendImportedTrades(toImport);
    }
  };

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
      {/* Editorial Header Banner (Nano Banana Prism) */}
      <View
        style={[
          styles.heroBanner,
          { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
        ]}
      >
        <Image source={COACH_BANNER} style={styles.bannerImg} resizeMode="cover" />
        <View style={styles.bannerScrim} />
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
                    onPress={() => setCostBasisMethod(m)}
                    style={[
                      styles.methodBtn,
                      {
                        backgroundColor: active ? "#38bdf8" : "rgba(15, 20, 29, 0.78)",
                        borderColor: active ? "#38bdf8" : "rgba(148, 163, 184, 0.3)",
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "700",
                        color: active ? "#090c11" : "#cbd5e1",
                      }}
                    >
                      {m === "acb" ? t("coachMethodAcb") : t("coachMethodFifo")}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable onPress={handlePickCsv} style={styles.importBtn}>
              <IconUpload size={14} color="#090c11" />
              <Text style={styles.importBtnTxt}>{t("coachImportBtn")}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {importError || coachError ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
          ]}
        >
          <Text style={{ color: palette.negative, fontSize: 12.5 }}>
            {importError || coachError}
          </Text>
        </View>
      ) : null}

      {/* Read-First Synced Results or Clean Empty State */}
      {coachLoading && !coachReport ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.bgSurface,
              borderColor: palette.borderSubtle,
              alignItems: "center",
              paddingVertical: 32,
            },
          ]}
        >
          <ActivityIndicator color={palette.accent} />
        </View>
      ) : coachReport ? (
        <>
          {/* Discipline Ring & Archetype */}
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
                  {coachReport.archetype}
                </Text>
                <Text style={[styles.summaryTxt, { color: palette.textSecondary }]}>
                  {coachReport.summary}
                </Text>
              </View>
            </View>

            <View style={styles.kpiGrid}>
              {[
                [t("coachRoundTrips"), String(coachReport.closed_round_trips)],
                [t("coachWinRate"), `${coachReport.win_rate_pct.toFixed(1)}%`],
                [t("coachProfitFactor"), `${coachReport.profit_factor.toFixed(2)}x`],
                [t("coachNetPnl"), fmtSignedUsd(coachReport.realized_pnl_usd)],
                [t("coachHoldRatio"), `${coachReport.disposition_hold_ratio.toFixed(2)}x`],
                [t("coachFillsAudited"), String(coachReport.total_fills)],
              ].map(([lbl, val]) => (
                <View
                  key={lbl}
                  style={[styles.kpiCell, { borderColor: palette.borderSubtle }]}
                >
                  <Text style={[styles.kpiLbl, { color: palette.textMuted }]}>{lbl}</Text>
                  <Text style={[styles.kpiVal, { color: palette.textPrimary }]}>{val}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* 6 Behavioral Bias Leak Cards */}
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
              <Pressable onPress={() => runCoachAudit()} style={styles.iconAction}>
                <IconRefresh size={14} color={palette.accent} />
              </Pressable>
            </View>

            {(coachReport.biases || []).map((b, idx) => {
              const sevColor =
                b.score >= 80
                  ? palette.positive
                  : b.score >= 55
                  ? palette.warning
                  : palette.negative;
              const sevBg =
                b.score >= 80
                  ? palette.positiveSoft
                  : b.score >= 55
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
                      {b.title}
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
                  {b.estimated_leak_usd != null && Math.abs(b.estimated_leak_usd) > 0.01 ? (
                    <Text style={{ color: palette.negative, fontSize: 12, fontWeight: "600", marginTop: 3 }}>
                      {t("coachEstImpact")}: {fmtUsd(b.estimated_leak_usd)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Monthly Consistency Strip */}
          {coachReport.monthly_calendar && coachReport.monthly_calendar.length > 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 10 }]}>
                {t("coachMonthlyTitle")}
              </Text>
              <View style={styles.monthGrid}>
                {coachReport.monthly_calendar.slice(-6).map((m) => {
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
                      <Text style={{ color: palette.textSecondary, fontSize: 11, fontWeight: "600" }}>
                        {m.month}
                      </Text>
                      <Text
                        style={{
                          color: pos ? palette.positive : palette.negative,
                          fontSize: 13.5,
                          fontWeight: "700",
                          marginTop: 2,
                        }}
                      >
                        {fmtSignedUsd(m.realized_pnl_usd)}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 10.5, marginTop: 2 }}>
                        {m.trades} trd
                        {m.win_rate_pct != null
                          ? ` · WR ${m.win_rate_pct.toFixed(0)}%`
                          : m.buys != null && m.sells != null
                          ? ` · ${m.buys}B / ${m.sells}S`
                          : ""}
                      </Text>
                    </View>
                  );
                })}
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

          <Pressable
            onPress={() => clearLocalTrades()}
            style={[styles.clearBtn, { borderColor: palette.borderSubtle }]}
          >
            <Text style={{ color: palette.textMuted, fontSize: 12.5, fontWeight: "600" }}>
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
          <Text
            style={{
              color: palette.textMuted,
              fontSize: 11.5,
              textAlign: "center",
              lineHeight: 17,
              marginTop: 10,
            }}
          >
            {t("coachSyncHint")}
          </Text>
        </View>
      )}

      <Text style={[styles.footnote, { color: palette.textMuted }]}>
        {t("coachEducationalNote")}
      </Text>

      {/* Mandatory Pre-Save Import Reconciliation Modal */}
      <Modal
        visible={preview != null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreview(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.previewCard,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderStrong },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {t("coachPreviewTitle")}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 12.5, marginTop: 3 }}>
              {t("coachPreviewSub")}
            </Text>

            {preview ? (
              <>
                <View style={styles.previewGrid}>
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

                {preview.warnings.map((w, i) => (
                  <Text
                    key={i}
                    style={{ color: palette.warning, fontSize: 12, marginTop: 8, lineHeight: 17 }}
                  >
                    • {w}
                  </Text>
                ))}

                <View style={styles.previewActions}>
                  <Pressable
                    onPress={() => setPreview(null)}
                    style={[styles.cancelBtn, { borderColor: palette.borderSubtle }]}
                  >
                    <Text style={{ color: palette.textSecondary, fontWeight: "600", fontSize: 13 }}>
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
                    <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}>
                      {t("coachPreviewConfirm")}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </View>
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
    minHeight: 146,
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
    backgroundColor: "rgba(9, 12, 17, 0.62)",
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
    color: "#cbd5e1",
    fontSize: 12.5,
  },
  bannerControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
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
  importBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#38bdf8",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  importBtnTxt: {
    color: "#090c11",
    fontSize: 12,
    fontWeight: "700",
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
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
  },
  kpiCell: {
    width: "48.6%",
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 10,
  },
  kpiLbl: {
    fontSize: 11,
    fontWeight: "600",
  },
  kpiVal: {
    fontSize: 14.5,
    fontWeight: "700",
    marginTop: 3,
    fontVariant: ["tabular-nums"],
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
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  monthCell: {
    width: "48.6%",
    padding: 10,
    borderRadius: RADII.md,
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
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  previewCard: {
    width: "100%",
    maxWidth: 400,
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 18,
  },
  previewGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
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
