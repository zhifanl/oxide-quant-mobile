export interface HoldingLotRecord {
  id?: string;
  symbol: string;
  side: "buy" | "sell" | "drip";
  shares: number;
  cost_per_share: number;
  trade_date: string;
  account_label?: string;
  notes?: string;
}

export interface SyncedTradeRecord {
  dedupe_hash: string;
  broker: string;
  account_label: string;
  symbol: string;
  side: "buy" | "sell" | "dividend";
  quantity: number;
  price: number;
  fee: number;
  currency: string;
  executed_at: string;
  emotion_tag: string | null;
  notes: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCloudUuid(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id.trim());
}

/**
 * Maps a row from `public.portfolio_lots` (matching `20261230013403_v6_one_stop_hub.sql`).
 */
export function mapPortfolioLotFromDb(row: Record<string, unknown>): HoldingLotRecord {
  const rawSide = String(row.side || "buy").toLowerCase();
  const side: "buy" | "sell" | "drip" =
    rawSide === "sell" || rawSide === "drip" ? rawSide : "buy";
  const cost = Number(row.cost_basis_per_share ?? row.cost_per_share ?? 0);
  return {
    id: row.id != null ? String(row.id) : undefined,
    symbol: String(row.symbol || "").trim().toUpperCase().slice(0, 16),
    side,
    shares: Number(row.shares) || 0,
    cost_per_share: Number.isFinite(cost) && cost >= 0 ? cost : 0,
    trade_date: String(row.trade_date || "").slice(0, 10) || new Date().toISOString().slice(0, 10),
    account_label: String(row.account_label || "Core").slice(0, 48),
    notes: String(row.notes || "").slice(0, 240),
  };
}

/**
 * Formats a Mobile lot into the exact `public.portfolio_lots` insert payload.
 */
export function mapPortfolioLotToDb(userId: string, lot: Omit<HoldingLotRecord, "id">) {
  const cleanSym = String(lot.symbol || "").trim().toUpperCase().slice(0, 16);
  const cleanCost = Math.max(0, Number(lot.cost_per_share) || 0);
  const cleanShares = Math.max(0, Number(lot.shares) || 0);
  const cleanDate =
    /^\d{4}-\d{2}-\d{2}$/.test(String(lot.trade_date || ""))
      ? lot.trade_date
      : new Date().toISOString().slice(0, 10);
  return {
    user_id: userId,
    symbol: cleanSym,
    side: lot.side,
    shares: cleanShares,
    cost_basis_per_share: cleanCost,
    trade_date: cleanDate,
    account_label: String(lot.account_label || "Core").slice(0, 48),
    notes: String(lot.notes || "").slice(0, 240),
  };
}

/**
 * Maps a row from `public.synced_trades` (matching `20261230030000_v61_synced_trades.sql`).
 */
export function mapSyncedTradeFromDb(row: Record<string, unknown>): SyncedTradeRecord {
  const rawSide = String(row.side || "buy").toLowerCase();
  const side: "buy" | "sell" | "dividend" =
    rawSide === "sell" || rawSide === "dividend" ? rawSide : "buy";
  const rawEmotion = typeof row.emotion_tag === "string" ? row.emotion_tag.trim() : "";
  return {
    dedupe_hash: String(row.dedupe_hash || row.id || ""),
    broker: String(row.broker || "Broker").slice(0, 48),
    account_label: String(row.account_label || "Personal").slice(0, 64),
    symbol: String(row.symbol || "").trim().toUpperCase().slice(0, 20),
    side,
    quantity: Number(row.quantity) || 0,
    price: Number(row.price) || 0,
    fee: Number(row.fee) || 0,
    currency: String(row.currency || "USD").trim().toUpperCase().slice(0, 8) || "USD",
    executed_at: String(row.executed_at || ""),
    emotion_tag: rawEmotion ? rawEmotion.slice(0, 32) : null,
    notes: String(row.notes || "").slice(0, 300),
  };
}

/**
 * Formats a Mobile fill into the exact `public.synced_trades` upsert payload.
 */
export function mapSyncedTradeToDb(userId: string, trade: SyncedTradeRecord) {
  const hash = String(trade.dedupe_hash || "").trim();
  const safeHash = hash.length >= 16 ? hash.slice(0, 128) : hash.padEnd(16, "0");
  const rawEmotion = typeof trade.emotion_tag === "string" ? trade.emotion_tag.trim() : "";
  const cleanCurrency = String(trade.currency || "USD").trim().toUpperCase().slice(0, 8);
  return {
    user_id: userId,
    dedupe_hash: safeHash,
    broker: String(trade.broker || "Broker").trim().slice(0, 48) || "Broker",
    account_label: String(trade.account_label || "Personal").trim().slice(0, 64) || "Personal",
    symbol: String(trade.symbol || "").trim().toUpperCase().slice(0, 20),
    side: trade.side,
    quantity: Math.max(0, Number(trade.quantity) || 0),
    price: Math.max(0, Number(trade.price) || 0),
    fee: Math.max(0, Number(trade.fee) || 0),
    currency: cleanCurrency.length >= 2 ? cleanCurrency : "USD",
    executed_at: String(trade.executed_at || new Date().toISOString()),
    emotion_tag: rawEmotion ? rawEmotion.slice(0, 32) : null,
    notes: String(trade.notes || "").slice(0, 300),
  };
}

/**
 * Resolves a human-friendly display name matching Web's cloudSync.js hierarchy.
 */
export function resolveUserDisplayName(
  prefDisplayName: string | null | undefined,
  userMetadata: Record<string, unknown> | null | undefined,
  email?: string | null
): string {
  const pref = typeof prefDisplayName === "string" ? prefDisplayName.trim() : "";
  if (pref) return pref;
  const meta = userMetadata || {};
  for (const key of ["full_name", "name", "preferred_username", "user_name"]) {
    const v = typeof meta[key] === "string" ? String(meta[key]).trim() : "";
    if (v) return v;
  }
  if (email && email.includes("@")) {
    return email.split("@")[0];
  }
  return "";
}

/**
 * All 11 user-owned RLS tables in `oxide-quant/supabase/migrations/`.
 */
export const ALL_USER_CLOUD_TABLES = [
  "portfolio_lots",
  "synced_trades",
  "user_watchlists",
  "price_alerts",
  "investment_journal",
  "saved_valuations",
  "user_preferences",
  "saved_strategies",
  "saved_portfolios",
  "paper_broker_accounts",
  "user_tracked_institutions",
] as const;
