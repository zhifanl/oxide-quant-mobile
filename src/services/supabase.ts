import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config/env";
import type { ParsedTradeFill } from "./brokerCsv";

WebBrowser.maybeCompleteAuthSession();

const CHUNK_SIZE = 1800; // Stays safely beneath iOS/Android SecureStore 2048-byte limit

/**
 * Pure helper to split/recombine strings cleanly into SecureStore-safe chunks.
 * Exported for unit testing.
 */
export function chunkString(raw: string, maxLen = CHUNK_SIZE): string[] {
  if (raw.length <= maxLen) return [raw];
  const parts: string[] = [];
  for (let i = 0; i < raw.length; i += maxLen) {
    parts.push(raw.slice(i, i + maxLen));
  }
  return parts;
}

function sanitizeSecureKey(key: string): string {
  // SecureStore keys allow only alphanumeric, '.', '-', '_'
  return key.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

/**
 * Chunked SecureStore adapter on iOS/Android so full Supabase PKCE JWT sessions
 * never fail the 2048-byte native Keychain/Keystore limit. Falls back to AsyncStorage on Web.
 */
const ChunkedSecureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return AsyncStorage.getItem(key);
    }
    const base = sanitizeSecureKey(key);
    const meta = await SecureStore.getItemAsync(`${base}.__chunks`);
    if (!meta) {
      return SecureStore.getItemAsync(base);
    }
    const count = Number(meta);
    if (!Number.isInteger(count) || count <= 0 || count > 32) {
      return null;
    }
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const piece = await SecureStore.getItemAsync(`${base}.__p${i}`);
      if (piece == null) return null;
      parts.push(piece);
    }
    return parts.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      await AsyncStorage.setItem(key, value);
      return;
    }
    const base = sanitizeSecureKey(key);
    await this.removeItem(key);
    const parts = chunkString(value, CHUNK_SIZE);
    if (parts.length === 1) {
      await SecureStore.setItemAsync(base, parts[0]);
      return;
    }
    await Promise.all(
      parts.map((part, idx) => SecureStore.setItemAsync(`${base}.__p${idx}`, part))
    );
    await SecureStore.setItemAsync(`${base}.__chunks`, String(parts.length));
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      await AsyncStorage.removeItem(key);
      return;
    }
    const base = sanitizeSecureKey(key);
    const meta = await SecureStore.getItemAsync(`${base}.__chunks`);
    await SecureStore.deleteItemAsync(base).catch(() => {});
    if (meta) {
      const count = Number(meta);
      if (Number.isInteger(count) && count > 0 && count <= 32) {
        await Promise.all(
          Array.from({ length: count }, (_, i) =>
            SecureStore.deleteItemAsync(`${base}.__p${i}`).catch(() => {})
          )
        );
      }
      await SecureStore.deleteItemAsync(`${base}.__chunks`).catch(() => {});
    }
  },
};

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: ChunkedSecureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === "web",
    flowType: "pkce",
  },
});

// Single-flight guard so warm + cold deep links never double-exchange the same PKCE code
const exchangedCodes = new Set<string>();
let inFlightExchange: Promise<Session | null> | null = null;

export async function exchangeAuthCodeOnce(code: string): Promise<Session | null> {
  const clean = code.trim();
  if (!clean || exchangedCodes.has(clean)) {
    const { data } = await supabase.auth.getSession();
    return data.session;
  }
  if (inFlightExchange) return inFlightExchange;

  exchangedCodes.add(clean);
  inFlightExchange = supabase.auth
    .exchangeCodeForSession(clean)
    .then(({ data, error }) => {
      if (error) {
        exchangedCodes.delete(clean);
        throw error;
      }
      return data.session;
    })
    .finally(() => {
      inFlightExchange = null;
    });
  return inFlightExchange;
}

export function getOAuthRedirectUri(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/auth/callback`;
  }
  return Linking.createURL("auth/callback");
}

export async function startNativeOAuth(
  provider: "google" | "github"
): Promise<{ ok: boolean; error?: string }> {
  try {
    const redirectTo = getOAuthRedirectUri();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: Platform.OS !== "web",
        queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
      },
    });
    if (error) return { ok: false, error: error.message };
    if (Platform.OS === "web") {
      if (data?.url && typeof window !== "undefined") {
        window.location.assign(data.url);
      }
      return { ok: true };
    }
    if (!data?.url) return { ok: false, error: "Could not obtain OAuth URL." };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === "success" && result.url) {
      const parsed = Linking.parse(result.url);
      const code = typeof parsed.queryParams?.code === "string" ? parsed.queryParams.code : "";
      if (code) {
        await exchangeAuthCodeOnce(code);
        return { ok: true };
      }
    }
    if (result.type === "cancel" || result.type === "dismiss") {
      return { ok: false, error: "Sign-in cancelled." };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface HoldingLot {
  id: string | number;
  symbol: string;
  side: "buy" | "sell" | "drip";
  shares: number;
  cost_per_share: number;
  trade_date: string;
  notes?: string;
}

export interface CloudSyncPayload {
  watchlist: string[];
  lots: HoldingLot[];
  trades: ParsedTradeFill[];
  displayName?: string;
}

export async function pullCloudUserState(user: User): Promise<CloudSyncPayload> {
  const [prefRes, wlRes, lotsRes, tradesRes] = await Promise.all([
    supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("user_watchlists")
      .select("*")
      .eq("user_id", user.id)
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("portfolio_lots")
      .select("*")
      .eq("user_id", user.id)
      .order("trade_date", { ascending: false })
      .limit(500),
    supabase
      .from("synced_trades")
      .select("*")
      .eq("user_id", user.id)
      .order("executed_at", { ascending: false })
      .limit(1500),
  ]);

  const activeWl = (wlRes.data || []).find((w) => w.is_active) || (wlRes.data || [])[0];
  const watchlist: string[] = Array.isArray(activeWl?.symbols)
    ? activeWl.symbols.map((s: unknown) => String(s).trim().toUpperCase()).filter(Boolean)
    : [];

  const lots: HoldingLot[] = (lotsRes.data || []).map((row) => ({
    id: row.id,
    symbol: String(row.symbol || "").toUpperCase(),
    side: row.side === "sell" ? "sell" : row.side === "drip" ? "drip" : "buy",
    shares: Number(row.shares) || 0,
    cost_per_share: Number(row.cost_per_share) || 0,
    trade_date: String(row.trade_date || "").slice(0, 10),
    notes: row.notes || "",
  }));

  const trades: ParsedTradeFill[] = (tradesRes.data || []).map((row) => ({
    id: row.id,
    dedup_hash: String(row.dedup_hash || row.id),
    broker: String(row.broker || "Synced"),
    account: String(row.account_type || row.account || "Main"),
    executed_at: String(row.executed_at || ""),
    side: row.side || "buy",
    symbol: String(row.symbol || "").toUpperCase(),
    quantity: Number(row.quantity) || 0,
    price: Number(row.price) || 0,
    fee: Number(row.fee) || 0,
    currency: String(row.currency || "USD"),
    emotion_tag: row.emotion_tag || "Calm / Planned",
    notes: row.notes || "",
  }));

  return {
    watchlist,
    lots,
    trades,
    displayName: prefRes.data?.display_name || undefined,
  };
}

export async function pushHoldingLotCloud(
  user: User,
  lot: Omit<HoldingLot, "id">
): Promise<HoldingLot | null> {
  const { data, error } = await supabase
    .from("portfolio_lots")
    .insert({
      user_id: user.id,
      symbol: lot.symbol.toUpperCase(),
      side: lot.side,
      shares: lot.shares,
      cost_per_share: lot.cost_per_share,
      trade_date: lot.trade_date,
      notes: lot.notes || "",
    })
    .select("*")
    .single();
  if (error || !data) return null;
  return {
    id: data.id,
    symbol: String(data.symbol).toUpperCase(),
    side: data.side,
    shares: Number(data.shares),
    cost_per_share: Number(data.cost_per_share),
    trade_date: String(data.trade_date).slice(0, 10),
    notes: data.notes || "",
  };
}

export async function deleteHoldingLotCloud(id: string | number): Promise<void> {
  if (typeof id === "number") {
    await supabase.from("portfolio_lots").delete().eq("id", id);
  }
}

export async function pushWatchlistCloud(user: User, symbols: string[]): Promise<void> {
  const clean = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  const { data: existing } = await supabase
    .from("user_watchlists")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .limit(1);
  if (existing && existing[0]?.id) {
    await supabase
      .from("user_watchlists")
      .update({ symbols: clean })
      .eq("id", existing[0].id);
  } else {
    await supabase.from("user_watchlists").insert({
      user_id: user.id,
      name: "Mobile Watchlist",
      symbols: clean,
      is_active: true,
    });
  }
}

export async function pushSyncedTradesCloud(
  user: User,
  trades: ParsedTradeFill[]
): Promise<number> {
  if (trades.length === 0) return 0;
  const rows = trades.slice(0, 1500).map((t) => ({
    user_id: user.id,
    dedup_hash: t.dedup_hash,
    broker: t.broker,
    account_type: t.account,
    executed_at: t.executed_at,
    side: t.side,
    symbol: t.symbol,
    quantity: t.quantity,
    price: t.price,
    fee: t.fee,
    currency: t.currency,
    emotion_tag: t.emotion_tag || "Calm / Planned",
    notes: t.notes || "",
  }));
  const { data } = await supabase
    .from("synced_trades")
    .upsert(rows, { onConflict: "user_id,dedup_hash", ignoreDuplicates: true })
    .select("id");
  return Array.isArray(data) ? data.length : rows.length;
}

/**
 * In-app synced data wipe (required by Apple App Store & Google Play data deletion rules).
 */
export async function clearAllCloudAccountData(user: User): Promise<void> {
  await Promise.all([
    supabase.from("portfolio_lots").delete().eq("user_id", user.id),
    supabase.from("synced_trades").delete().eq("user_id", user.id),
    supabase.from("user_watchlists").delete().eq("user_id", user.id),
    supabase.from("price_alerts").delete().eq("user_id", user.id),
    supabase.from("investment_journal").delete().eq("user_id", user.id),
    supabase.from("saved_valuations").delete().eq("user_id", user.id),
  ]);
}
