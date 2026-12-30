import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AllocationDonut } from "../../src/components/AllocationDonut";
import { EntityAvatar } from "../../src/components/EntityAvatar";
import { IconPlus, IconTrash } from "../../src/components/Icons";
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import {
  fmtCompactUsd,
  fmtDateShort,
  fmtPct,
  fmtPrice,
  fmtSignedUsd,
  fmtUsd,
} from "../../src/utils/format";
import { hapticImpact, hapticNotify, hapticSelect } from "../../src/utils/haptics";
import { aggregatePortfolioLots } from "../../src/utils/portfolioMath";

export default function PortfolioScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ add?: string; symbol?: string }>();
  const {
    palette,
    lang,
    t,
    lots,
    watchlistQuotes,
    pulseLoading,
    refreshPulse,
    addHoldingLot,
    removeHoldingLot,
    setActiveSymbol,
    activeSymbol,
  } = useApp();

  const [formOpen, setFormOpen] = useState(false);
  const [sym, setSym] = useState(activeSymbol || "");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [side, setSide] = useState<"buy" | "sell" | "drip">("buy");
  const [formError, setFormError] = useState<string | null>(null);
  const [showAllLots, setShowAllLots] = useState(false);

  // Support deep-link / quick-add from Research tab (`+ Add Holding (SYM)`)
  useEffect(() => {
    if (params.add === "1") {
      if (typeof params.symbol === "string" && params.symbol.trim()) {
        setSym(params.symbol.trim().toUpperCase());
      }
      setFormOpen(true);
      setFormError(null);
    }
  }, [params.add, params.symbol]);

  const summary = useMemo(
    () => aggregatePortfolioLots(lots, watchlistQuotes),
    [lots, watchlistQuotes]
  );

  const handleSaveLot = async () => {
    const cleanSym = sym.trim().toUpperCase();
    const qty = Number(shares);
    const px = Number(cost);
    if (!cleanSym || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(px) || px < 0) {
      hapticNotify("error");
      setFormError(t("portValidationError"));
      return;
    }
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(tradeDate.trim())
      ? tradeDate.trim()
      : new Date().toISOString().slice(0, 10);

    await addHoldingLot({
      symbol: cleanSym,
      side,
      shares: qty,
      cost_per_share: px,
      trade_date: cleanDate,
    });
    hapticNotify("success");
    setShares("");
    setCost("");
    setFormError(null);
    setFormOpen(false);
  };

  const confirmDeleteLot = (id: string | number) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(t("portDeleteConfirmMsg"))) {
        removeHoldingLot(id).catch(() => {});
      }
      return;
    }
    Alert.alert(t("portDeleteConfirmTitle"), t("portDeleteConfirmMsg"), [
      { text: t("portCancel"), style: "cancel" },
      {
        text: t("portDeleteConfirmBtn"),
        style: "destructive",
        onPress: () => {
          hapticImpact("medium");
          removeHoldingLot(id).catch(() => {});
        },
      },
    ]);
  };

  const sideLabel = (s: "buy" | "sell" | "drip") =>
    s === "sell" ? t("portSideSell") : s === "drip" ? t("portSideDrip") : t("portSideBuy");

  const visibleLots = showAllLots ? lots : lots.slice(0, 8);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: palette.bgCanvas }}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: palette.bgCanvas }}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={pulseLoading}
            onRefresh={() => refreshPulse(true)}
            tintColor={palette.accent}
          />
        }
      >
        {/* Header */}
        <View style={styles.headRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={[styles.h1, { color: palette.textPrimary }]}>{t("portTitle")}</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>{t("portSubtitle")}</Text>
          </View>
          <Pressable
            onPress={() => {
              hapticSelect();
              if (!formOpen && activeSymbol) setSym(activeSymbol);
              setFormOpen((v) => !v);
              setFormError(null);
            }}
            style={[styles.addBtn, { backgroundColor: palette.accent }]}
          >
            <IconPlus size={14} color={palette.accentText} />
            <Text style={{ color: palette.accentText, fontSize: 12.5, fontWeight: "700" }}>
              {t("portAddLot")}
            </Text>
          </Pressable>
        </View>

        {/* Record Lot Form (2 Clean Rows + Date & DRIP Support) */}
        {formOpen ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.accent },
            ]}
          >
            <View style={styles.sideRow}>
              {(["buy", "sell", "drip"] as const).map((s) => {
                const active = side === s;
                return (
                  <Pressable
                    key={s}
                    onPress={() => {
                      hapticSelect();
                      setSide(s);
                    }}
                    style={[
                      styles.sideBtn,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.bgElevated,
                        borderColor: active ? palette.accent : palette.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? palette.accent : palette.textSecondary,
                        fontWeight: "700",
                        fontSize: 12.5,
                      }}
                    >
                      {sideLabel(s)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.inputRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.inputLbl, { color: palette.textMuted }]}>
                  {t("portSymbol")}
                </Text>
                <TextInput
                  value={sym}
                  onChangeText={(txt) => {
                    setSym(txt);
                    if (formError) setFormError(null);
                  }}
                  placeholder="NVDA"
                  placeholderTextColor={palette.textMuted}
                  autoCapitalize="characters"
                  style={[
                    styles.input,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                    },
                  ]}
                />
              </View>
              <View style={{ flex: 1.2 }}>
                <Text style={[styles.inputLbl, { color: palette.textMuted }]}>
                  {t("portTradeDate")}
                </Text>
                <TextInput
                  value={tradeDate}
                  onChangeText={setTradeDate}
                  placeholder="2026-12-30"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.input,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                    },
                  ]}
                />
              </View>
            </View>

            <View style={styles.inputRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.inputLbl, { color: palette.textMuted }]}>
                  {t("portShares")}
                </Text>
                <TextInput
                  value={shares}
                  onChangeText={(txt) => {
                    setShares(txt);
                    if (formError) setFormError(null);
                  }}
                  placeholder="10"
                  placeholderTextColor={palette.textMuted}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                    },
                  ]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.inputLbl, { color: palette.textMuted }]}>
                  {t("portAvgCost")}
                </Text>
                <TextInput
                  value={cost}
                  onChangeText={(txt) => {
                    setCost(txt);
                    if (formError) setFormError(null);
                  }}
                  placeholder="135.00"
                  placeholderTextColor={palette.textMuted}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                    },
                  ]}
                />
              </View>
            </View>

            {formError ? (
              <Text style={{ color: palette.negative, fontSize: 12, marginTop: 8 }}>
                {formError}
              </Text>
            ) : null}

            <View style={styles.formActions}>
              <Pressable
                onPress={() => setFormOpen(false)}
                style={[styles.cancelBtn, { borderColor: palette.borderSubtle }]}
              >
                <Text style={{ color: palette.textSecondary, fontWeight: "600", fontSize: 13 }}>
                  {t("portCancel")}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveLot}
                style={[styles.saveBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}>
                  {t("portSaveLot")}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Summary KPI Card (Value, Cost Basis, Unrealized P&L, Session Move) */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          <Text style={[styles.kpiMainLbl, { color: palette.textSecondary }]}>
            {t("portTotalValue")}
          </Text>
          <Text style={[styles.kpiMainVal, { color: palette.textPrimary }]}>
            {fmtUsd(summary.totalValue)}
          </Text>

          <View style={styles.kpiRow}>
            <View style={[styles.kpiMini, { backgroundColor: palette.bgElevated }]}>
              <Text style={[styles.kpiMiniLbl, { color: palette.textMuted }]}>
                {t("portCostBasis")}
              </Text>
              <Text style={[styles.kpiMiniVal, { color: palette.textPrimary }]}>
                {fmtUsd(summary.totalCost)}
              </Text>
            </View>

            <View style={[styles.kpiMini, { backgroundColor: palette.bgElevated }]}>
              <Text style={[styles.kpiMiniLbl, { color: palette.textMuted }]}>
                {t("portDayChange")}
              </Text>
              <Text
                style={[
                  styles.kpiMiniVal,
                  {
                    color:
                      summary.totalDayChange >= 0 ? palette.positive : palette.negative,
                  },
                ]}
              >
                {fmtSignedUsd(summary.totalDayChange)}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.kpiMini,
              { backgroundColor: palette.bgElevated, marginTop: 8 },
            ]}
          >
            <Text style={[styles.kpiMiniLbl, { color: palette.textMuted }]}>
              {t("portUnrealized")}
            </Text>
            <Text
              style={[
                styles.kpiMiniVal,
                {
                  color:
                    summary.totalUnrealized >= 0 ? palette.positive : palette.negative,
                },
              ]}
            >
              {fmtSignedUsd(summary.totalUnrealized)} ({fmtPct(summary.totalUnrealizedPct)})
            </Text>
          </View>
        </View>

        {summary.positions.length === 0 ? (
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
              {t("portEmptyTitle")}
            </Text>
            <Text
              style={{
                color: palette.textSecondary,
                fontSize: 13,
                textAlign: "center",
                marginTop: 6,
                lineHeight: 19,
              }}
            >
              {t("portEmptySub")}
            </Text>
          </View>
        ) : (
          <>
            {/* Native SVG Asset Allocation Donut */}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 12 }]}>
                {t("portAllocation")}
              </Text>
              <AllocationDonut
                slices={summary.positions.map((p) => ({
                  label: p.symbol,
                  value: p.marketValue,
                }))}
                centerTitle={fmtCompactUsd(summary.totalValue)}
                centerLabel={`${summary.positions.length} ${t("portAssetsCount")}`}
                otherLabel={t("portOtherSlice")}
                palette={palette}
              />
            </View>

            {/* Open Holdings List */}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 6 }]}>
                {t("portHoldings")}
              </Text>
              {summary.positions.map((pos, idx) => {
                const up = pos.unrealizedPnl >= 0;
                return (
                  <Pressable
                    key={pos.symbol}
                    onPress={() => {
                      hapticSelect();
                      setActiveSymbol(pos.symbol);
                      router.push("/(tabs)/research");
                    }}
                    style={[
                      styles.holdingRow,
                      idx > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: palette.borderSubtle,
                      },
                    ]}
                  >
                    <EntityAvatar symbol={pos.symbol} size={30} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[styles.holdSym, { color: palette.textPrimary }]}
                        numberOfLines={1}
                      >
                        {pos.symbol}
                      </Text>
                      <Text
                        style={{ color: palette.textSecondary, fontSize: 12, marginTop: 1 }}
                        numberOfLines={1}
                      >
                        {pos.shares.toFixed(pos.shares % 1 === 0 ? 0 : 3)} {t("portSharesAbbr")} ·{" "}
                        {t("portAvgAbbr")} {fmtPrice(pos.avgCost)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[styles.holdVal, { color: palette.textPrimary }]}>
                        {fmtUsd(pos.marketValue)}
                      </Text>
                      <Text
                        style={{
                          color: up ? palette.positive : palette.negative,
                          fontSize: 12,
                          fontWeight: "600",
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {fmtSignedUsd(pos.unrealizedPnl)} ({fmtPct(pos.unrealizedPct, 1)})
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {/* Recorded Lots Ledger — ALWAYS rendered when lots exist (even for closed/sell-first positions) */}
        {lots.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 6 }]}>
              {t("portRecentLots")} ({lots.length})
            </Text>
            {visibleLots.map((lot, idx) => (
              <View
                key={String(lot.id || idx)}
                style={[
                  styles.lotRow,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: palette.borderSubtle,
                  },
                ]}
              >
                <EntityAvatar symbol={lot.symbol} size={22} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}
                    numberOfLines={1}
                  >
                    {sideLabel(lot.side)} · {lot.symbol} × {lot.shares}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5 }} numberOfLines={1}>
                    {fmtPrice(lot.cost_per_share)} · {fmtDateShort(lot.trade_date, lang)}
                  </Text>
                </View>
                {lot.id != null ? (
                  <Pressable
                    onPress={() => confirmDeleteLot(lot.id!)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t("portDeleteConfirmBtn")}
                    style={styles.trashBtn}
                  >
                    <IconTrash size={15} color={palette.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            ))}

            {lots.length > 8 ? (
              <Pressable
                onPress={() => {
                  hapticSelect();
                  setShowAllLots((v) => !v);
                }}
                style={[styles.expandBtn, { borderColor: palette.borderSubtle }]}
              >
                <Text style={{ color: palette.accent, fontSize: 12.5, fontWeight: "600" }}>
                  {showAllLots ? t("portShowFewerLots") : `${t("portShowAllLots")} (${lots.length})`}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Text style={[styles.footnote, { color: palette.textMuted }]}>
          {t("portQuoteNote")}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  body: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 15,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  sideRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  sideBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  inputRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  inputLbl: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  formActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  saveBtn: {
    flex: 1.4,
    paddingVertical: 10,
    borderRadius: RADII.md,
    alignItems: "center",
  },
  kpiMainLbl: {
    fontSize: 12,
    fontWeight: "600",
  },
  kpiMainVal: {
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.8,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  kpiRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  kpiMini: {
    flex: 1,
    borderRadius: RADII.md,
    padding: 11,
  },
  kpiMiniLbl: {
    fontSize: 11,
    fontWeight: "600",
  },
  kpiMiniVal: {
    fontSize: 14,
    fontWeight: "700",
    marginTop: 3,
    fontVariant: ["tabular-nums"],
  },
  holdingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    gap: 10,
  },
  holdSym: {
    fontSize: 15,
    fontWeight: "700",
  },
  holdVal: {
    fontSize: 14.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  lotRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
    gap: 10,
  },
  trashBtn: {
    padding: 8,
  },
  expandBtn: {
    marginTop: 10,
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
