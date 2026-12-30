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
  const weightSum = res.positions.reduce((s, p) => s + p.weightPct, 0);
  assert.ok(Math.abs(weightSum - 100) < 0.001);
});
