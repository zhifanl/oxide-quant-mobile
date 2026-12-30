import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_USER_CLOUD_TABLES,
  isCloudUuid,
  mapPortfolioLotFromDb,
  mapPortfolioLotToDb,
  mapSyncedTradeFromDb,
  mapSyncedTradeToDb,
  resolveUserDisplayName,
} from "../src/utils/cloudMappers.ts";

test("portfolio_lots mappers align with SQL column cost_basis_per_share, UUID primary keys, and sanitize defaults", () => {
  const uuid = "550e8400-e29b-41d4-a716-446655440000";
  assert.equal(isCloudUuid(uuid), true);
  assert.equal(isCloudUuid(`  ${uuid.toUpperCase()}  `), true);
  assert.equal(isCloudUuid("local_1730000000"), false);
  assert.equal(isCloudUuid(12345), false);
  assert.equal(isCloudUuid(null), false);

  const fromDb = mapPortfolioLotFromDb({
    id: uuid,
    symbol: "nvda",
    side: "buy",
    shares: "12.5",
    cost_basis_per_share: "135.25",
    trade_date: "2026-10-15",
    account_label: "TFSA",
    notes: "Core position",
  });
  assert.equal(fromDb.id, uuid);
  assert.equal(fromDb.symbol, "NVDA");
  assert.equal(fromDb.cost_per_share, 135.25);

  // Fallback sides (sell, drip, unknown->buy), cost_per_share alias, negative cost clamping, missing defaults
  const sellDb = mapPortfolioLotFromDb({
    symbol: "aapl",
    side: "SELL",
    shares: "bad",
    cost_per_share: -25,
    trade_date: "",
  });
  assert.equal(sellDb.id, undefined);
  assert.equal(sellDb.side, "sell");
  assert.equal(sellDb.shares, 0);
  assert.equal(sellDb.cost_per_share, 0);
  assert.match(sellDb.trade_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(sellDb.account_label, "Core");
  assert.equal(sellDb.notes, "");

  assert.equal(mapPortfolioLotFromDb({ side: "drip" }).side, "drip");
  assert.equal(mapPortfolioLotFromDb({ side: "unknown_side" }).side, "buy");

  const toDb = mapPortfolioLotToDb("user-1", {
    symbol: "aapl_very_long_ticker_name",
    side: "drip",
    shares: 1.5,
    cost_per_share: 220,
    trade_date: "2026-11-01",
    notes: "x".repeat(300),
  });
  assert.equal(toDb.cost_basis_per_share, 220);
  assert.equal(toDb.symbol.length, 16);
  assert.equal(toDb.notes.length, 240);
  assert.equal(toDb.account_label, "Core");
  assert.equal("cost_per_share" in toDb, false);

  // Invalid date & negative numbers clamped on write
  const toDbClamped = mapPortfolioLotToDb("user-2", {
    symbol: " msft ",
    side: "buy",
    shares: -10,
    cost_per_share: Number.NaN,
    trade_date: "11/01/2026",
    account_label: "A".repeat(80),
  });
  assert.equal(toDbClamped.shares, 0);
  assert.equal(toDbClamped.cost_basis_per_share, 0);
  assert.match(toDbClamped.trade_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(toDbClamped.account_label.length, 48);
});

test("synced_trades mappers align with SQL columns dedupe_hash, account_label, nullable emotion_tag, and edge guards", () => {
  const hash = "a".repeat(40);
  const fromDb = mapSyncedTradeFromDb({
    id: "uuid-1",
    dedupe_hash: hash,
    broker: "Wealthsimple",
    account_label: "RRSP",
    symbol: "vfv.to",
    side: "buy",
    quantity: 10,
    price: 140.5,
    fee: 0,
    currency: "cad",
    executed_at: "2026-10-15T16:00:00Z",
    emotion_tag: null,
    notes: "",
  });
  assert.equal(fromDb.dedupe_hash, hash);
  assert.equal(fromDb.account_label, "RRSP");
  assert.equal(fromDb.emotion_tag, null);

  // Fallback id as dedupe_hash, sell/dividend sides, non-empty emotion_tag capped to 32, default broker/account/currency
  const fallbackFromDb = mapSyncedTradeFromDb({
    id: "fallback-row-id",
    side: "dividend",
    symbol: "spy",
    currency: "  ",
    emotion_tag: `  ${"fomo".repeat(12)}  `,
    notes: "n".repeat(400),
  });
  assert.equal(fallbackFromDb.dedupe_hash, "fallback-row-id");
  assert.equal(fallbackFromDb.broker, "Broker");
  assert.equal(fallbackFromDb.account_label, "Personal");
  assert.equal(fallbackFromDb.side, "dividend");
  assert.equal(fallbackFromDb.currency, "USD");
  assert.equal(fallbackFromDb.emotion_tag?.length, 32);
  assert.equal(fallbackFromDb.notes.length, 300);

  assert.equal(mapSyncedTradeFromDb({ side: "sell" }).side, "sell");
  assert.equal(mapSyncedTradeFromDb({ side: "other", emotion_tag: "   " }).emotion_tag, null);

  const toDb = mapSyncedTradeToDb("user-1", fromDb);
  assert.equal(toDb.dedupe_hash, hash);
  assert.equal(toDb.account_label, "RRSP");
  assert.equal(toDb.emotion_tag, null);
  assert.equal("dedup_hash" in toDb, false);
  assert.equal("account_type" in toDb, false);

  // Short dedupe_hash padded to 16 chars, blank broker/account/currency/executed_at defaulted, negatives clamped
  const paddedToDb = mapSyncedTradeToDb("user-2", {
    dedupe_hash: "short",
    broker: "   ",
    account_label: "   ",
    symbol: " nvda ",
    side: "sell",
    quantity: -5,
    price: Number.NaN,
    fee: -2,
    currency: "X",
    executed_at: "",
    emotion_tag: "  calm  ",
    notes: "trimmed",
  });
  assert.equal(paddedToDb.dedupe_hash.length, 16);
  assert.equal(paddedToDb.broker, "Broker");
  assert.equal(paddedToDb.account_label, "Personal");
  assert.equal(paddedToDb.quantity, 0);
  assert.equal(paddedToDb.price, 0);
  assert.equal(paddedToDb.fee, 0);
  assert.equal(paddedToDb.currency, "USD");
  assert.ok(paddedToDb.executed_at.includes("T"));
  assert.equal(paddedToDb.emotion_tag, "calm");
});

test("ALL_USER_CLOUD_TABLES covers all 11 user-owned RLS tables and resolveUserDisplayName handles full fallback chain", () => {
  assert.equal(ALL_USER_CLOUD_TABLES.length, 11);
  assert.ok(ALL_USER_CLOUD_TABLES.includes("user_preferences"));
  assert.ok(ALL_USER_CLOUD_TABLES.includes("user_tracked_institutions"));

  assert.equal(resolveUserDisplayName("  Alice  ", { full_name: "Other" }, "a@b.com"), "Alice");
  assert.equal(resolveUserDisplayName("", { full_name: "Zhifan Li" }, "a@b.com"), "Zhifan Li");
  assert.equal(resolveUserDisplayName(null, { name: "Display Name" }, "a@b.com"), "Display Name");
  assert.equal(resolveUserDisplayName(undefined, { preferred_username: "quant_pro" }, "a@b.com"), "quant_pro");
  assert.equal(resolveUserDisplayName(undefined, { user_name: "gh_trader" }, "a@b.com"), "gh_trader");
  assert.equal(resolveUserDisplayName(null, {}, "trader@oxide.dev"), "trader");
  assert.equal(resolveUserDisplayName(null, null, "no-at-sign"), "");
  assert.equal(resolveUserDisplayName(null, null, null), "");
});
