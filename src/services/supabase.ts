import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type EmailOtpType, type Session, type User } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config/env";
import { createChunkedStorage } from "../utils/chunkedStorage";
import {
  ALL_USER_CLOUD_TABLES,
  type HoldingLotRecord,
  isCloudUuid,
  mapPortfolioLotFromDb,
  mapPortfolioLotToDb,
  mapSyncedTradeFromDb,
  mapSyncedTradeToDb,
  resolveUserDisplayName,
} from "../utils/cloudMappers";
import type { ParsedTradeFill } from "./brokerCsv";

WebBrowser.maybeCompleteAuthSession();

export type HoldingLot = HoldingLotRecord;

const KEYCHAIN_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const nativeChunkedStorage = createChunkedStorage({
  getItem: (key) => SecureStore.getItemAsync(key, KEYCHAIN_OPTS),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, KEYCHAIN_OPTS),
  deleteItem: (key) => SecureStore.deleteItemAsync(key, KEYCHAIN_OPTS),
});

const authStorageAdapter =
  Platform.OS === "web"
    ? {
        getItem: (key: string) => AsyncStorage.getItem(key),
        setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
        removeItem: (key: string) => AsyncStorage.removeItem(key),
      }
    : nativeChunkedStorage;

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: authStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === "web",
    flowType: "pkce",
  },
});

// Single-flight PKCE exchange keyed by authorization code (prevents double-exchange races)
const inFlightByCode = new Map<string, Promise<Session | null>>();
const exchangedCodes = new Set<string>();

export async function exchangeAuthCodeOnce(code: string): Promise<Session | null> {
  const clean = code.trim();
  if (!clean) return null;

  const existingFlight = inFlightByCode.get(clean);
  if (existingFlight) {
    return existingFlight;
  }
  if (exchangedCodes.has(clean)) {
    const { data } = await supabase.auth.getSession();
    return data.session;
  }

  const flight = (async () => {
    try {
      const { data, error } = await supabase.auth.exchangeCodeForSession(clean);
      if (error) {
        // On Web, detectSessionInUrl may have already consumed this code concurrently
        const { data: fallback } = await supabase.auth.getSession();
        if (fallback.session) {
          exchangedCodes.add(clean);
          return fallback.session;
        }
        throw error;
      }
      exchangedCodes.add(clean);
      return data.session;
    } finally {
      inFlightByCode.delete(clean);
    }
  })();

  inFlightByCode.set(clean, flight);
  return flight;
}

export async function verifyEmailTokenHash(
  tokenHash: string,
  type: EmailOtpType
): Promise<Session | null> {
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });
  if (error) throw error;
  return data.session;
}

export function getOAuthRedirectUri(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/auth/callback`;
  }
  return Linking.createURL("auth/callback");
}

function parseCallbackUrlParams(rawUrl: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parsed = Linking.parse(rawUrl);
  if (parsed.queryParams) {
    for (const [k, v] of Object.entries(parsed.queryParams)) {
      if (typeof v === "string") out[k] = v;
    }
  }
  const hashIdx = rawUrl.indexOf("#");
  if (hashIdx >= 0) {
    const hashParams = new URLSearchParams(rawUrl.slice(hashIdx + 1));
    hashParams.forEach((v, k) => {
      if (!(k in out)) out[k] = v;
    });
  }
  return out;
}

export async function startNativeOAuth(
  provider: "google" | "github"
): Promise<{ ok: boolean; error?: string; code?: "cancelled" | "oauth_error" | "no_url" }> {
  const redirectTo = getOAuthRedirectUri();

  if (Platform.OS === "web") {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });
    if (error) return { ok: false, error: error.message, code: "oauth_error" };
    return { ok: true };
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data?.url) {
    return { ok: false, error: error?.message, code: "no_url" };
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === "success" && result.url) {
    const params = parseCallbackUrlParams(result.url);
    if (params.error || params.error_description) {
      return {
        ok: false,
        error: params.error_description || params.error,
        code: "oauth_error",
      };
    }
    if (params.code) {
      await exchangeAuthCodeOnce(params.code);
      return { ok: true };
    }
    const { data: sess } = await supabase.auth.getSession();
    if (sess.session) return { ok: true };
    return { ok: false, code: "oauth_error" };
  }
  return { ok: false, code: "cancelled" };
}

export async function signUpWithEmail(
  email: string,
  password: string
): Promise<{
  existingAccount?: boolean;
  hasSession?: boolean;
  error?: string;
}> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: getOAuthRedirectUri() },
  });
  if (error) return { error: error.message };
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { existingAccount: true };
  }
  return { hasSession: Boolean(data.session) };
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<{ error?: string }> {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  return { error: error?.message };
}

export async function sendPasswordResetEmail(email: string): Promise<{ error?: string }> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getOAuthRedirectUri(),
  });
  return { error: error?.message };
}

export async function sendMagicSignInOtp(email: string): Promise<{ error?: string }> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: getOAuthRedirectUri() },
  });
  return { error: error?.message };
}

export interface CloudUserState {
  displayName: string;
  watchlist: string[] | null;
  lots: HoldingLot[] | null;
  trades: ParsedTradeFill[] | null;
  errors: string[];
}

export async function pullCloudUserState(user: User): Promise<CloudUserState> {
  const [prefRes, wlRes, lotsRes, tradesRes] = await Promise.all([
    supabase.from("user_preferences").select("display_name, theme").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("user_watchlists")
      .select("id, name, symbols, is_active")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("portfolio_lots")
      .select("id, symbol, side, shares, cost_basis_per_share, trade_date, account_label, notes")
      .eq("user_id", user.id)
      .order("trade_date", { ascending: false })
      .limit(500),
    supabase
      .from("synced_trades")
      .select(
        "id, dedupe_hash, broker, account_label, symbol, side, quantity, price, fee, currency, executed_at, emotion_tag, notes"
      )
      .eq("user_id", user.id)
      .order("executed_at", { ascending: false })
      .limit(1000),
  ]);

  const errors: string[] = [];
  if (prefRes.error) errors.push(prefRes.error.message);
  if (wlRes.error) errors.push(wlRes.error.message);
  if (lotsRes.error) errors.push(lotsRes.error.message);
  if (tradesRes.error) errors.push(tradesRes.error.message);

  let watchlist: string[] | null = null;
  if (!wlRes.error) {
    const wlRows = wlRes.data || [];
    const activeWl = wlRows.find((r) => r.is_active) || wlRows[0];
    watchlist = Array.isArray(activeWl?.symbols)
      ? activeWl.symbols.map((s: unknown) => String(s || "").trim().toUpperCase()).filter(Boolean)
      : [];
  }

  const lots: HoldingLot[] | null = !lotsRes.error
    ? (lotsRes.data || []).map((row) => mapPortfolioLotFromDb(row as Record<string, unknown>))
    : null;

  const trades: ParsedTradeFill[] | null = !tradesRes.error
    ? (tradesRes.data || []).map((row) => mapSyncedTradeFromDb(row as Record<string, unknown>))
    : null;

  return {
    displayName: resolveUserDisplayName(
      prefRes.data?.display_name,
      user.user_metadata as Record<string, unknown> | undefined,
      user.email
    ),
    watchlist,
    lots,
    trades,
    errors,
  };
}

export async function pushHoldingLotCloud(
  user: User,
  lot: Omit<HoldingLot, "id">
): Promise<HoldingLot | null> {
  const payload = mapPortfolioLotToDb(user.id, lot);
  const { data, error } = await supabase
    .from("portfolio_lots")
    .insert(payload)
    .select("id, symbol, side, shares, cost_basis_per_share, trade_date, account_label, notes")
    .single();
  if (error || !data) return null;
  return mapPortfolioLotFromDb(data as Record<string, unknown>);
}

export async function deleteHoldingLotCloud(id: string | number): Promise<{ error?: string }> {
  if (!isCloudUuid(id)) return {};
  const { error } = await supabase.from("portfolio_lots").delete().eq("id", id);
  return { error: error?.message };
}

export async function pushWatchlistCloud(
  user: User,
  symbols: string[]
): Promise<{ error?: string }> {
  const clean = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))).slice(
    0,
    30
  );
  const { data: existing, error: selErr } = await supabase
    .from("user_watchlists")
    .select("id, is_active")
    .eq("user_id", user.id)
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1);

  if (selErr) return { error: selErr.message };

  if (existing && existing[0]?.id != null) {
    const { error } = await supabase
      .from("user_watchlists")
      .update({ symbols: clean, is_active: true })
      .eq("id", existing[0].id);
    return { error: error?.message };
  }
  const { error } = await supabase.from("user_watchlists").insert({
    user_id: user.id,
    name: "Core Watchlist",
    symbols: clean,
    is_active: true,
  });
  return { error: error?.message };
}

export async function pushSyncedTradesCloud(
  user: User,
  trades: ParsedTradeFill[]
): Promise<{ uploaded: number; error?: string }> {
  if (trades.length === 0) return { uploaded: 0 };
  const rows = trades.slice(0, 1500).map((t) => mapSyncedTradeToDb(user.id, t));
  const CHUNK = 200;
  let uploaded = 0;

  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK);
    const { error } = await supabase.from("synced_trades").upsert(batch, {
      onConflict: "user_id,dedupe_hash",
      ignoreDuplicates: true,
    });
    if (error) return { uploaded, error: error.message };
    uploaded += batch.length;
  }
  return { uploaded };
}

export async function updateTradeEmotionCloud(
  user: User,
  dedupeHash: string,
  emotionTag: string | null
): Promise<{ error?: string }> {
  const { error } = await supabase
    .from("synced_trades")
    .update({ emotion_tag: emotionTag ? emotionTag.slice(0, 32) : null })
    .eq("user_id", user.id)
    .eq("dedupe_hash", dedupeHash);
  return { error: error?.message };
}

export async function clearSyncedTradesCloud(user: User): Promise<{ error?: string }> {
  const { error } = await supabase.from("synced_trades").delete().eq("user_id", user.id);
  return { error: error?.message };
}

export async function clearAllCloudAccountData(user: User): Promise<{ errors: string[] }> {
  const results = await Promise.all(
    ALL_USER_CLOUD_TABLES.map((tbl) => supabase.from(tbl).delete().eq("user_id", user.id))
  );
  const errors: string[] = [];
  for (const res of results) {
    if (res.error) errors.push(res.error.message);
  }
  return { errors };
}
