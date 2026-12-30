/**
 * Public runtime endpoints for OxideQuant Mobile.
 * Zero private keys or secret tokens exist in this client bundle.
 */

export const EDGE_API_BASE = (
  process.env.EXPO_PUBLIC_EDGE_API_BASE ||
  "https://oxide-quant.zhifanli2000.workers.dev"
).replace(/\/+$/, "");

export const SUPABASE_URL = (
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  "https://ocelzaeagahhwmreothi.supabase.co"
).replace(/\/+$/, "");

// Public publishable key (RLS-protected on Supabase)
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_TKJzWZz4-zj-gJlORJLEcA_nPpWbArB";

export const APP_SCHEME = "oxidequant";
export const API_CONTRACT_VERSION = "6.8.3";

// Storage keys (never store raw invite passphrases in client source)
export const STORAGE_KEYS = {
  INVITE_UNLOCKED: "oxide_mobile_invite_unlocked_v1",
  INVITE_TOKEN: "oxide_mobile_invite_token_v1",
  THEME_MODE: "oxide_mobile_theme_v1",
  LANGUAGE: "oxide_mobile_lang_v1",
  WATCHLIST: "oxide_mobile_watchlist_v1",
  HOLDINGS_LOTS: "oxide_mobile_lots_v1",
  SYNCED_TRADES: "oxide_mobile_trades_v1",
  GEMINI_BYOK: "oxide_mobile_gemini_key_v1",
  ACTIVE_SYMBOL: "oxide_mobile_active_symbol_v1",
} as const;
