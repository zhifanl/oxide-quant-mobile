import assert from "node:assert/strict";
import test from "node:test";
import { aggregatePortfolioLots } from "../src/utils/portfolioMath.ts";

test("aggregatePortfolioLots sorts chronologically ascending by trade_date (fixes backdated ACB bugs)", () => {
  // Sell lot appears BEFORE buy lot in array order, but occurred AFTER by date
  const lots = [
    { symbol: "NVDA", side: "sell", shares: 5, cost_per_share: 150, trade_date: "2026-11-20" },
    { symbol: "NVDA", side: "buy", shares: 10, cost_per_share: 100, trade_date: "2026-10-01" },
    { symbol: "NVDA", side: "drip", shares: 2, cost_per_share: 130, trade_date: "2026-11-01" },
  ];
  // Chronological ACB: 10*100 + 2*130 = 1260 over 12 shares (avg 105) -> sell 5 leaves 7 shares @ avg 105 (cost 735)
  const res = aggregatePortfolioLots(lots, {
    NVDA: { last: 140, change_pct: 5 },
  });
  assert.equal(res.positions.length, 1);
  const p = res.positions[0];
  assert.equal(p.shares, 7);
  assert.equal(Number(p.avgCost.toFixed(2)), 105);
  assert.equal(Number(p.costBasis.toFixed(2)), 735);
  assert.equal(Number(p.marketValue.toFixed(2)), 980);
  assert.equal(Number(p.unrealizedPnl.toFixed(2)), 245);
  assert.equal(Number(p.weightPct.toFixed(2)), 100);
  assert.equal(Number(res.totalUnrealizedPct.toFixed(2)), 33.33);
});

test("aggregatePortfolioLots orders buys and DRIPs before sells on the exact same trade_date", () => {
  const lots = [
    { symbol: "tsla", side: "sell", shares: 4, cost_per_share: 260, trade_date: "2026-10-15" },
    { symbol: "TSLA", side: "buy", shares: 10, cost_per_share: 200, trade_date: "2026-10-15" },
    { symbol: "TSLA", side: "drip", shares: 2, cost_per_share: 230, trade_date: "2026-10-15" },
  ];
  // Same-day buy (10*200) + drip (2*230) = 2460 over 12 sh (avg 205), then sell 4 -> 8 sh @ 205
  const res = aggregatePortfolioLots(lots, { TSLA: { last: 250, change_pct: 2 } });
  assert.equal(res.positions.length, 1);
  assert.equal(res.positions[0].shares, 8);
  assert.equal(Number(res.positions[0].avgCost.toFixed(2)), 205);
  assert.equal(Number(res.positions[0].costBasis.toFixed(2)), 1640);
  assert.equal(res.positions[0].marketValue, 2000);
});

test("aggregatePortfolioLots filters closed positions, clamps oversells, and falls back to avgCost without quotes", () => {
  const lots = [
    { symbol: "AAPL", side: "buy", shares: 10, cost_per_share: 200, trade_date: "2026-09-01" },
    { symbol: "AAPL", side: "sell", shares: 15, cost_per_share: 220, trade_date: "2026-10-01" },
    { symbol: "MSFT", side: "buy", shares: 4, cost_per_share: 400, trade_date: "2026-09-15" },
    { symbol: "SPY", side: "buy", shares: 2, cost_per_share: 500, trade_date: "2026-09-20" },
  ];
  const res = aggregatePortfolioLots(lots, {
    SPY: { last: 600, change_pct: -99.5 }, // Tests -99% guard
  });
  assert.equal(res.positions.length, 2);
  const msft = res.positions.find((p) => p.symbol === "MSFT");
  const spy = res.positions.find((p) => p.symbol === "SPY");
  assert.ok(msft && spy);
  assert.equal(msft.price, 400); // Missing quote fallback
  assert.equal(spy.dayChangeUsd, 0); // Guarded extreme -99.5% move
  // Sorted descending by marketValue: MSFT ($1,600) ahead of SPY ($1,200)
  assert.equal(res.positions[0].symbol, "MSFT");
  assert.equal(res.positions[1].symbol, "SPY");
  const weightSum = res.positions.reduce((s, p) => s + p.weightPct, 0);
  assert.ok(Math.abs(weightSum - 100) < 0.001);
});

test("aggregatePortfolioLots handles empty lots, orphan sells, zero-cost lots, and invalid lot/quote fields", () => {
  const empty = aggregatePortfolioLots([], {});
  assert.deepEqual(empty, {
    positions: [],
    totalValue: 0,
    totalCost: 0,
    totalUnrealized: 0,
    totalUnrealizedPct: 0,
    totalDayChange: 0,
  });

  const lots = [
    // Orphan sell with no opening shares should be ignored cleanly
    { symbol: "ORPH", side: "sell", shares: 5, cost_per_share: 100, trade_date: "2026-08-01" },
    // Invalid rows (empty symbol, non-positive shares, NaN shares) skipped
    { symbol: "   ", side: "buy", shares: 5, cost_per_share: 10, trade_date: "2026-08-02" },
    { symbol: "BAD1", side: "buy", shares: 0, cost_per_share: 10, trade_date: "2026-08-02" },
    { symbol: "BAD2", side: "buy", shares: Number.NaN, cost_per_share: 10, trade_date: "2026-08-02" },
    // Zero-cost / negative cost clamped to 0, non-finite quote ignored
    { symbol: "FREE", side: "drip", shares: 3, cost_per_share: -5, trade_date: "" },
  ];
  const res = aggregatePortfolioLots(lots, {
    FREE: { last: Number.NaN, change_pct: Number.POSITIVE_INFINITY },
  });
  assert.equal(res.positions.length, 1);
  const p = res.positions[0];
  assert.equal(p.symbol, "FREE");
  assert.equal(p.costBasis, 0);
  assert.equal(p.price, 0);
  assert.equal(p.unrealizedPct, 0);
  assert.equal(p.dayChangePct, 0);
  assert.equal(p.weightPct, 0);
  assert.equal(res.totalUnrealizedPct, 0);
});
