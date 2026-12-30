export interface PortfolioLotInput {
  id?: string | number;
  symbol: string;
  side: "buy" | "sell" | "drip";
  shares: number;
  cost_per_share: number;
  trade_date: string;
  account_label?: string;
  notes?: string;
}

export interface PortfolioQuoteLike {
  last?: number | null;
  change_pct?: number | null;
}

export interface AggregatedPosition {
  symbol: string;
  shares: number;
  avgCost: number;
  costBasis: number;
  price: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPct: number;
  dayChangeUsd: number;
  dayChangePct: number;
  weightPct: number;
}

export interface PortfolioSummary {
  positions: AggregatedPosition[];
  totalValue: number;
  totalCost: number;
  totalUnrealized: number;
  totalUnrealizedPct: number;
  totalDayChange: number;
}

/**
 * Aggregates tax lots using chronological Adjusted Cost Basis (ACB).
 * Sorts lots ascending by trade_date so backdated or synced Web lots
 * never execute sells ahead of opening buy lots.
 */
export function aggregatePortfolioLots(
  lots: PortfolioLotInput[],
  quotes: Record<string, PortfolioQuoteLike | undefined>
): PortfolioSummary {
  const chronological = [...lots].sort((a, b) => {
    const da = String(a.trade_date || "").slice(0, 10);
    const db = String(b.trade_date || "").slice(0, 10);
    if (da !== db) return da.localeCompare(db);
    // On the same day, apply buys/DRIPs before sells
    const rank = (s: string) => (s === "sell" ? 1 : 0);
    return rank(a.side) - rank(b.side);
  });

  const bySym = new Map<string, { shares: number; costBasis: number }>();

  for (const lot of chronological) {
    const sym = String(lot.symbol || "").trim().toUpperCase();
    const qty = Number(lot.shares);
    const unitCost = Math.max(0, Number(lot.cost_per_share) || 0);
    if (!sym || !Number.isFinite(qty) || qty <= 0) continue;

    const acc = bySym.get(sym) || { shares: 0, costBasis: 0 };
    if (lot.side === "sell") {
      if (acc.shares > 1e-8) {
        const avg = acc.costBasis / acc.shares;
        const sold = Math.min(acc.shares, qty);
        acc.shares -= sold;
        acc.costBasis = Math.max(0, acc.costBasis - avg * sold);
      }
    } else {
      // buy or drip adds shares and cost basis
      acc.shares += qty;
      acc.costBasis += qty * unitCost;
    }
    bySym.set(sym, acc);
  }

  const rawRows: Omit<AggregatedPosition, "weightPct">[] = [];
  for (const [symbol, acc] of bySym.entries()) {
    if (acc.shares <= 1e-5) continue;
    const avgCost = acc.shares > 0 ? acc.costBasis / acc.shares : 0;
    const q = quotes[symbol];
    const price = q?.last != null && Number.isFinite(q.last) ? q.last : avgCost;
    const marketValue = acc.shares * price;
    const unrealizedPnl = marketValue - acc.costBasis;
    const unrealizedPct = acc.costBasis > 0 ? (unrealizedPnl / acc.costBasis) * 100 : 0;
    const dayPct = q?.change_pct != null && Number.isFinite(q.change_pct) ? q.change_pct : 0;
    const prevVal = dayPct > -99 ? marketValue / (1 + dayPct / 100) : marketValue;
    const dayChangeUsd = marketValue - prevVal;

    rawRows.push({
      symbol,
      shares: acc.shares,
      avgCost,
      costBasis: acc.costBasis,
      price,
      marketValue,
      unrealizedPnl,
      unrealizedPct,
      dayChangeUsd,
      dayChangePct: dayPct,
    });
  }

  rawRows.sort((a, b) => b.marketValue - a.marketValue);
  const totalValue = rawRows.reduce((s, r) => s + r.marketValue, 0);
  const totalCost = rawRows.reduce((s, r) => s + r.costBasis, 0);
  const totalUnrealized = totalValue - totalCost;
  const totalUnrealizedPct = totalCost > 0 ? (totalUnrealized / totalCost) * 100 : 0;
  const totalDayChange = rawRows.reduce((s, r) => s + r.dayChangeUsd, 0);

  const positions: AggregatedPosition[] = rawRows.map((r) => ({
    ...r,
    weightPct: totalValue > 0 ? (r.marketValue / totalValue) * 100 : 0,
  }));

  return {
    positions,
    totalValue,
    totalCost,
    totalUnrealized,
    totalUnrealizedPct,
    totalDayChange,
  };
}
