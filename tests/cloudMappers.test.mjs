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

test("portfolio_lots mappers align with SQL column cost_basis_per_share and UUID primary keys", () => {
  const uuid = "550e8400-e29b-41d4-a716-446655440000";
  assert.equal(isCloudUuid(uuid), true);
  assert.equal(isCloudUuid("local_1730000000"), false);
  assert.equal(isCloudUuid(12345), false);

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
  assert.equal("cost_per_share" in toDb, false);
});

test("synced_trades mappers align with SQL columns dedupe_hash, account_label, and nullable emotion_tag", () => {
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

  const toDb = mapSyncedTradeToDb("user-1", fromDb);
  assert.equal(toDb.dedupe_hash, hash);
  assert.equal(toDb.account_label, "RRSP");
  assert.equal(toDb.emotion_tag, null);
  assert.equal("dedup_hash" in toDb, false);
  assert.equal("account_type" in toDb, false);
});

test("ALL_USER_CLOUD_TABLES covers all 11 user-owned RLS tables and resolveUserDisplayName falls back to OAuth metadata", () => {
  assert.equal(ALL_USER_CLOUD_TABLES.length, 11);
  assert.ok(ALL_USER_CLOUD_TABLES.includes("user_preferences"));
  assert.ok(ALL_USER_CLOUD_TABLES.includes("user_tracked_institutions"));
  assert.equal(resolveUserDisplayName("Alice", { full_name: "Other" }, "a@b.com"), "Alice");
  assert.equal(resolveUserDisplayName("", { full_name: "Zhifan Li" }, "a@b.com"), "Zhifan Li");
  assert.equal(resolveUserDisplayName(null, {}, "trader@oxide.dev"), "trader");
});
