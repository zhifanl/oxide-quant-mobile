import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  AllocationDonut,
  type AllocationSlice,
} from "../../src/components/AllocationDonut";
import { IconPlus, IconTrash } from "../../src/components/Icons";
import { useApp } from "../../src/store/AppContext";
import { RADII } from "../../src/theme/tokens";
import {
  fmtCompactUsd,
  fmtPct,
  fmtPrice,
  fmtSignedUsd,
  fmtUsd,
} from "../../src/utils/format";

interface AggregatedPosition {
  symbol: string;
  shares: number;
  avgCost: number;
  costBasis: number;
  livePrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPct: number;
  dayChangeUsd: number;
}

export default function PortfolioScreen() {
  const router = useRouter();
  const {
    palette,
    t,
    lots,
    addHoldingLot,
    removeHoldingLot,
    watchlistQuotes,
    pulseLoading,
    refreshPulse,
    activeSymbol,
    setActiveSymbol,
  } = useApp();

  const [formOpen, setFormOpen] = useState(false);
  const [sym, setSym] = useState(activeSymbol || "");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");

  const { positions, totalValue, totalCost, totalUnrealized, totalDayUsd, slices } = useMemo(() => {
    const map = new Map<string, { shares: number; costBasis: number }>();
    // Chronological ACB/average-cost aggregation
    const ordered = [...lots].reverse();
    for (const lot of ordered) {
      const key = lot.symbol.toUpperCase();
      const cur = map.get(key) || { shares: 0, costBasis: 0 };
      if (lot.side === "sell") {
        const avg = cur.shares > 0 ? cur.costBasis / cur.shares : 0;
        const sold = Math.min(cur.shares, lot.shares);
        cur.shares = Math.max(0, cur.shares - sold);
        cur.costBasis = Math.max(0, cur.costBasis - avg * sold);
      } else {
        cur.shares += lot.shares;
        cur.costBasis += lot.shares * lot.cost_per_share;
      }
      map.set(key, cur);
    }

    const posList: AggregatedPosition[] = [];
    for (const [symbol, acc] of map.entries()) {
      if (acc.shares <= 0.00001) continue;
      const q = watchlistQuotes[symbol];
      const avgCost = acc.shares > 0 ? acc.costBasis / acc.shares : 0;
      const livePrice = q?.last ?? avgCost;
      const marketValue = acc.shares * livePrice;
      const unrealizedPnl = marketValue - acc.costBasis;
      const unrealizedPct = acc.costBasis > 0 ? (unrealizedPnl / acc.costBasis) * 100 : 0;
      const dayPct = q?.change_pct ?? 0;
      const prevClose = dayPct > -99 ? livePrice / (1 + dayPct / 100) : livePrice;
      const dayChangeUsd = (livePrice - prevClose) * acc.shares;
      posList.push({
        symbol,
        shares: acc.shares,
        avgCost,
        costBasis: acc.costBasis,
        livePrice,
        marketValue,
        unrealizedPnl,
        unrealizedPct,
        dayChangeUsd,
      });
    }
    posList.sort((a, b) => b.marketValue - a.marketValue);

    const tVal = posList.reduce((s, p) => s + p.marketValue, 0);
    const tCost = posList.reduce((s, p) => s + p.costBasis, 0);
    const tUnr = tVal - tCost;
    const tDay = posList.reduce((s, p) => s + p.dayChangeUsd, 0);
    const sl: AllocationSlice[] = posList.map((p) => ({
      symbol: p.symbol,
      valueUsd: p.marketValue,
      weightPct: tVal > 0 ? (p.marketValue / tVal) * 100 : 0,
    }));

    return {
      positions: posList,
      totalValue: tVal,
      totalCost: tCost,
      totalUnrealized: tUnr,
      totalDayUsd: tDay,
      slices: sl,
    };
  }, [lots, watchlistQuotes]);

  const totalUnrealPct = totalCost > 0 ? (totalUnrealized / totalCost) * 100 : 0;

  const handleSaveLot = async () => {
    const cleanSym = sym.trim().toUpperCase();
    const sh = Number(shares);
    const px = Number(cost);
    if (!cleanSym || !Number.isFinite(sh) || sh <= 0 || !Number.isFinite(px) || px < 0) return;
    await addHoldingLot({
      symbol: cleanSym,
      side,
      shares: sh,
      cost_per_share: px,
      trade_date: new Date().toISOString().slice(0, 10),
    });
    setShares("");
    setCost("");
    setFormOpen(false);
  };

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
      <View style={styles.topRow}>
        <View>
          <Text style={[styles.h1, { color: palette.textPrimary }]}>{t("portTitle")}</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>{t("portSubtitle")}</Text>
        </View>
        <Pressable
          onPress={() => {
            setSym(activeSymbol || "");
            setFormOpen((v) => !v);
          }}
          style={[styles.addBtn, { backgroundColor: palette.accent }]}
        >
          <IconPlus size={15} color={palette.accentText} />
          <Text style={{ color: palette.accentText, fontSize: 12.5, fontWeight: "700" }}>
            {t("portAddLot")}
          </Text>
        </Pressable>
      </View>

      {/* Collapsible Add Lot Card */}
      {formOpen ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.bgSurface, borderColor: palette.accent },
          ]}
        >
          <View style={styles.sideRow}>
            {(["buy", "sell"] as const).map((s) => {
              const active = side === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => setSide(s)}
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
                    {s === "buy" ? t("portSideBuy") : t("portSideSell")}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.inputRow}>
            <TextInput
              value={sym}
              onChangeText={setSym}
              placeholder={t("portSymbol")}
              placeholderTextColor={palette.textMuted}
              autoCapitalize="characters"
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderSubtle,
                  color: palette.textPrimary,
                },
              ]}
            />
            <TextInput
              value={shares}
              onChangeText={setShares}
              placeholder={t("portShares")}
              placeholderTextColor={palette.textMuted}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderSubtle,
                  color: palette.textPrimary,
                },
              ]}
            />
            <TextInput
              value={cost}
              onChangeText={setCost}
              placeholder={t("portAvgCost")}
              placeholderTextColor={palette.textMuted}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderSubtle,
                  color: palette.textPrimary,
                },
              ]}
            />
          </View>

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

      {/* Summary KPI Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
        ]}
      >
        <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
          {t("portTotalValue")}
        </Text>
        <Text style={[styles.bigValue, { color: palette.textPrimary }]}>
          {fmtUsd(totalValue)}
        </Text>

        <View style={styles.kpiRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
              {t("portUnrealized")}
            </Text>
            <Text
              style={[
                styles.kpiVal,
                { color: totalUnrealized >= 0 ? palette.positive : palette.negative },
              ]}
            >
              {fmtSignedUsd(totalUnrealized)} ({fmtPct(totalUnrealPct)})
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
              {t("portDayChange")}
            </Text>
            <Text
              style={[
                styles.kpiVal,
                { color: totalDayUsd >= 0 ? palette.positive : palette.negative },
              ]}
            >
              {fmtSignedUsd(totalDayUsd)}
            </Text>
          </View>
        </View>
      </View>

      {positions.length === 0 ? (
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
          {/* Allocation Donut */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 14 }]}>
              {t("portAllocation")}
            </Text>
            <AllocationDonut
              slices={slices}
              centerLabel={`${positions.length} Assets`}
              centerValue={fmtCompactUsd(totalValue)}
              palette={palette}
            />
          </View>

          {/* Holdings List */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 8 }]}>
              {t("portHoldings")}
            </Text>
            {positions.map((p, idx) => {
              const up = p.unrealizedPnl >= 0;
              return (
                <Pressable
                  key={p.symbol}
                  onPress={() => {
                    setActiveSymbol(p.symbol);
                    router.push("/(tabs)/research");
                  }}
                  style={[
                    styles.holdRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: palette.borderSubtle,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.holdSym, { color: palette.textPrimary }]}>
                      {p.symbol}
                    </Text>
                    <Text style={[styles.holdSub, { color: palette.textSecondary }]}>
                      {p.shares.toFixed(p.shares % 1 === 0 ? 0 : 2)} sh · Avg {fmtPrice(p.avgCost)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[styles.holdVal, { color: palette.textPrimary }]}>
                      {fmtUsd(p.marketValue)}
                    </Text>
                    <Text
                      style={[
                        styles.holdPnl,
                        { color: up ? palette.positive : palette.negative },
                      ]}
                    >
                      {fmtSignedUsd(p.unrealizedPnl)} ({fmtPct(p.unrealizedPct)})
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Compact Recent Tax Lots for Easy Cleanup */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary, marginBottom: 6 }]}>
              Recent Recorded Lots ({lots.length})
            </Text>
            {lots.slice(0, 8).map((lot, idx) => (
              <View
                key={String(lot.id)}
                style={[
                  styles.lotRow,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: palette.borderSubtle,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: "600" }}>
                    {lot.side.toUpperCase()} {lot.symbol} · {lot.shares} @ {fmtPrice(lot.cost_per_share)}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11 }}>{lot.trade_date}</Text>
                </View>
                <Pressable onPress={() => removeHoldingLot(lot.id)} style={{ padding: 6 }}>
                  <IconTrash size={15} color={palette.textMuted} />
                </Pressable>
              </View>
            ))}
          </View>
        </>
      )}

      <Text style={[styles.footnote, { color: palette.textMuted }]}>
        {t("portQuoteNote")}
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
  topRow: {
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
    paddingHorizontal: 13,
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
  kpiLabel: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  bigValue: {
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.8,
    marginTop: 4,
    fontVariant: ["tabular-nums"],
  },
  kpiRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
    gap: 10,
  },
  kpiVal: {
    fontSize: 13.5,
    fontWeight: "700",
    marginTop: 3,
    fontVariant: ["tabular-nums"],
  },
  sideRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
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
    gap: 8,
  },
  input: {
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  formActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  saveBtn: {
    flex: 1.5,
    paddingVertical: 10,
    borderRadius: RADII.md,
    alignItems: "center",
  },
  holdRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
  },
  holdSym: {
    fontSize: 15,
    fontWeight: "700",
  },
  holdSub: {
    fontSize: 12,
    marginTop: 2,
  },
  holdVal: {
    fontSize: 14.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  holdPnl: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  lotRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
  },
  footnote: {
    fontSize: 11,
    textAlign: "center",
  },
});
