import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session, User } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { STORAGE_KEYS } from "../config/env";
import { type LangCode, type TranslationKey, tr } from "../i18n/translations";
import {
  type CandleBar,
  MarketApiError,
  type MarketPulseResponse,
  type PsychologyAnalysisReport,
  type SectorTrendsResponse,
  type WatchlistQuote,
  analyzeTradingPsychology,
  clearMarketCache,
  fetchCandles,
  fetchLiveUniverse,
  fetchMarketPulse,
  fetchSectorTrends,
  fetchWatchlistQuotes,
  lockInviteSessionServer,
  setActiveInviteToken,
  setInviteExpiredHandler,
  verifyInviteCodeServer,
} from "../services/apiClient";
import { type ParsedTradeFill, buildDedupeHash } from "../services/brokerCsv";
import {
  type HoldingLot,
  clearAllCloudAccountData,
  clearSyncedTradesCloud,
  deleteHoldingLotCloud,
  pullCloudUserState,
  pushHoldingLotCloud,
  pushSyncedTradesCloud,
  pushWatchlistCloud,
  supabase,
  updateTradeEmotionCloud,
} from "../services/supabase";
import { DARK_PALETTE, LIGHT_PALETTE, type ThemeMode, type ThemePalette } from "../theme/tokens";

const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30-day invite session TTL matching server cookie
const KEYCHAIN_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

interface AppContextValue {
  ready: boolean;
  inviteUnlocked: boolean;
  unlockWithInvite: (
    code: string
  ) => Promise<{ ok: boolean; error?: string; retryAfterSec?: number }>;
  lockInviteGate: () => Promise<void>;

  themeMode: ThemeMode;
  palette: ThemePalette;
  setThemeMode: (mode: ThemeMode) => void;

  lang: LangCode;
  setLang: (lang: LangCode) => void;
  t: (key: TranslationKey) => string;

  session: Session | null;
  user: User | null;
  displayName: string;
  syncingCloud: boolean;
  syncCloudNow: () => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  wipeAccountData: () => Promise<{ ok: boolean; error?: string }>;

  geminiKey: string;
  saveGeminiKey: (key: string) => Promise<void>;

  activeSymbol: string;
  setActiveSymbol: (sym: string) => void;

  watchlist: string[];
  watchlistQuotes: Record<string, WatchlistQuote>;
  equityMarketStatus: string | null;
  addWatchlistSymbol: (sym: string) => Promise<void>;
  removeWatchlistSymbol: (sym: string) => Promise<void>;
  toggleWatchlistSymbol: (sym: string) => Promise<void>;

  marketPulse: MarketPulseResponse | null;
  sectorTrends: SectorTrendsResponse | null;
  pulseLoading: boolean;
  pulseError: string | null;
  refreshPulse: (force?: boolean) => Promise<void>;
  refreshWatchlistLive: () => Promise<void>;

  lots: HoldingLot[];
  addHoldingLot: (lot: Omit<HoldingLot, "id">) => Promise<void>;
  removeHoldingLot: (id: string | number) => Promise<void>;
  syncTradesToPortfolio: () => Promise<number>;

  syncedTrades: ParsedTradeFill[];
  costBasisMethod: "acb" | "fifo";
  setCostBasisMethod: (m: "acb" | "fifo") => void;
  coachReport: PsychologyAnalysisReport | null;
  coachLoading: boolean;
  coachEnriching: boolean;
  coachError: string | null;
  appendImportedTrades: (newTrades: ParsedTradeFill[]) => Promise<void>;
  auditPortfolioLotsAsTrades: () => Promise<void>;
  updateTradeEmotion: (dedupeHash: string, emotion: string | null) => Promise<void>;
  runCoachAudit: (
    tradesOverride?: ParsedTradeFill[],
    methodOverride?: "acb" | "fifo"
  ) => Promise<void>;
  clearSyncedTrades: () => Promise<void>;

  accountSheetOpen: boolean;
  setAccountSheetOpen: (open: boolean) => void;
  searchModalOpen: boolean;
  setSearchModalOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

async function saveSecureValue(key: string, val: string): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.setItem(key, val);
    return;
  }
  await SecureStore.setItemAsync(key, val, KEYCHAIN_OPTS);
}

async function readSecureValue(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return AsyncStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key, KEYCHAIN_OPTS);
}

async function deleteSecureValue(key: string): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key, KEYCHAIN_OPTS).catch(() => {});
}

function isInviteTokenFresh(raw: string | null): boolean {
  if (!raw) return false;
  if (raw === "1") return true; // Seamless upgrade for existing unlocked devices
  const ts = Number(raw);
  return Number.isFinite(ts) && ts > 0 && Date.now() - ts < INVITE_TTL_MS;
}

export function formatLocalizedApiError(err: unknown, lang: LangCode): string {
  if (err instanceof MarketApiError) {
    if (err.code === "rate_limited") return tr(lang, "errRateLimited");
    if (err.code === "invalid_response") return tr(lang, "errInvalidResponse");
  }
  return tr(lang, "errRequestFailed");
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [inviteUnlocked, setInviteUnlocked] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>("dark");
  const [lang, setLangState] = useState<LangCode>("en");

  const [session, setSession] = useState<Session | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [geminiKey, setGeminiKey] = useState("");

  const [activeSymbol, setActiveSymbolState] = useState("SPY");
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [watchlistQuotes, setWatchlistQuotes] = useState<Record<string, WatchlistQuote>>({});
  const [equityMarketStatus, setEquityMarketStatus] = useState<string | null>(null);

  const [marketPulse, setMarketPulse] = useState<MarketPulseResponse | null>(null);
  const [sectorTrends, setSectorTrends] = useState<SectorTrendsResponse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);

  const [lots, setLots] = useState<HoldingLot[]>([]);
  const [syncedTrades, setSyncedTrades] = useState<ParsedTradeFill[]>([]);
  const [costBasisMethod, setCostBasisMethodState] = useState<"acb" | "fifo">("acb");
  const [coachReport, setCoachReport] = useState<PsychologyAnalysisReport | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachEnriching, setCoachEnriching] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);

  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  const coachReqSeqRef = useRef(0);
  const hasSavedWatchlistRef = useRef(false);
  const user = session?.user ?? null;
  const palette = themeMode === "light" ? LIGHT_PALETTE : DARK_PALETTE;
  const t = useCallback((key: TranslationKey) => tr(lang, key), [lang]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    AsyncStorage.setItem(STORAGE_KEYS.THEME_MODE, mode).catch(() => {});
  }, []);

  const setLang = useCallback((next: LangCode) => {
    setLangState(next);
    AsyncStorage.setItem(STORAGE_KEYS.LANGUAGE, next).catch(() => {});
  }, []);

  const setActiveSymbol = useCallback((sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setActiveSymbolState(clean);
    AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_SYMBOL, clean).catch(() => {});
  }, []);

  const saveGeminiKey = useCallback(async (key: string) => {
    const clean = key.replace(/[\r\n\t]/g, "").trim();
    setGeminiKey(clean);
    if (clean) {
      await saveSecureValue(STORAGE_KEYS.GEMINI_BYOK, clean);
    } else {
      await deleteSecureValue(STORAGE_KEYS.GEMINI_BYOK);
    }
  }, []);

  const loadDefaultUniverseWatchlist = useCallback(async (): Promise<string[]> => {
    try {
      const uni = await fetchLiveUniverse();
      return (uni.default_watchlist || uni.instruments.slice(0, 8).map((i) => i.symbol)).slice(0, 8);
    } catch {
      return [];
    }
  }, []);

  /**
   * Runs the full behavioral psychology audit with live historical OHLCV bar enrichment
   * (`market_series`) in bounded batches of 4, matching OxideQuant Web parity so
   * FOMO RSI(14), MAE/MFE Capture, +30D Panic Regret, and Zero-Churn Hold are exact.
   */
  const runCoachAudit = useCallback(
    async (tradesOverride?: ParsedTradeFill[], methodOverride?: "acb" | "fifo") => {
      const targetTrades = tradesOverride ?? syncedTrades;
      const method = methodOverride ?? costBasisMethod;
      const reqId = ++coachReqSeqRef.current;

      if (targetTrades.length === 0) {
        setCoachReport(null);
        setCoachError(null);
        setCoachLoading(false);
        setCoachEnriching(false);
        return;
      }

      setCoachLoading(true);
      setCoachError(null);
      setCoachEnriching(true);

      try {
        // Fetch historical candles for up to 24 unique non-dividend symbols in batches of 4
        const uniqueSyms = Array.from(
          new Set(
            targetTrades
              .filter((f) => f.side !== "dividend" && f.symbol)
              .map((f) => f.symbol.trim().toUpperCase())
          )
        ).slice(0, 24);

        const marketSeries: Record<string, CandleBar[]> = {};
        const BATCH = 4;
        for (let i = 0; i < uniqueSyms.length; i += BATCH) {
          if (reqId !== coachReqSeqRef.current) return;
          const slice = uniqueSyms.slice(i, i + BATCH);
          const settled = await Promise.all(
            slice.map((sym) => fetchCandles(sym, "1d", 2000).catch(() => ({ symbol: sym, candles: [] })))
          );
          for (const item of settled) {
            if (item.candles.length >= 10) {
              marketSeries[item.symbol] = item.candles;
            }
          }
        }

        if (reqId !== coachReqSeqRef.current) return;
        setCoachEnriching(false);

        const rep = await analyzeTradingPsychology({
          fills: targetTrades.map((f, idx) => ({
            id: f.dedupe_hash || `fill_${idx}`,
            broker: f.broker || "Broker",
            account_label: f.account_label || "Personal",
            symbol: f.symbol,
            side: f.side,
            quantity: f.quantity,
            price: f.price,
            fee: f.fee,
            currency: f.currency || "USD",
            executed_at: f.executed_at,
            emotion_tag: f.emotion_tag,
            notes: f.notes || "",
          })),
          lot_method: method,
          market_series: marketSeries,
        });

        if (reqId !== coachReqSeqRef.current) return;
        setCoachReport(rep);
      } catch (err) {
        if (reqId !== coachReqSeqRef.current) return;
        setCoachError(formatLocalizedApiError(err, lang));
      } finally {
        if (reqId === coachReqSeqRef.current) {
          setCoachLoading(false);
          setCoachEnriching(false);
        }
      }
    },
    [syncedTrades, costBasisMethod, lang]
  );

  const setCostBasisMethod = useCallback(
    (m: "acb" | "fifo") => {
      setCostBasisMethodState(m);
      if (syncedTrades.length > 0) {
        runCoachAudit(syncedTrades, m).catch(() => {});
      }
    },
    [syncedTrades, runCoachAudit]
  );

  const refreshPulse = useCallback(
    async (force = false) => {
      setPulseLoading(true);
      setPulseError(null);
      try {
        const [pulseRes, trendsRes] = await Promise.all([
          fetchMarketPulse(force),
          fetchSectorTrends(force).catch(() => null),
        ]);
        setMarketPulse(pulseRes);
        if (trendsRes) setSectorTrends(trendsRes);

        const wlSyms = watchlist.slice(0, 25);
        const lotOnlySyms = Array.from(
          new Set(lots.map((l) => l.symbol.trim().toUpperCase()).filter((s) => !wlSyms.includes(s)))
        ).slice(0, 25);

        const [wlQ, lotQ] = await Promise.all([
          wlSyms.length > 0 ? fetchWatchlistQuotes(wlSyms, true, force).catch(() => null) : null,
          lotOnlySyms.length > 0 ? fetchWatchlistQuotes(lotOnlySyms, false, force).catch(() => null) : null,
        ]);

        if (wlQ?.market_status) {
          setEquityMarketStatus(wlQ.market_status);
        }
        if (wlQ || lotQ) {
          setWatchlistQuotes((prev) => ({
            ...prev,
            ...(wlQ?.quotes || {}),
            ...(lotQ?.quotes || {}),
          }));
        }
      } catch (err) {
        setPulseError(formatLocalizedApiError(err, lang));
      } finally {
        setPulseLoading(false);
      }
    },
    [watchlist, lots, lang]
  );

  const refreshWatchlistLive = useCallback(async () => {
    const wlSyms = watchlist.slice(0, 25);
    if (!wlSyms.length) return;
    try {
      const wlQ = await fetchWatchlistQuotes(wlSyms, false, true);
      if (wlQ?.market_status) {
        setEquityMarketStatus(wlQ.market_status);
      }
      if (wlQ?.quotes) {
        setWatchlistQuotes((prev) => {
          const merged: Record<string, WatchlistQuote> = { ...prev };
          for (const [sym, q] of Object.entries(wlQ.quotes)) {
            const old = prev[sym];
            merged[sym] = {
              ...(old || {}),
              ...q,
              sparkline: q.sparkline?.length ? q.sparkline : old?.sparkline,
            };
          }
          return merged;
        });
      }
    } catch {
      // Non-fatal background tick
    }
  }, [watchlist]);

  const syncCloudNow = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!user) return { ok: false };
    setSyncingCloud(true);
    try {
      const cloud = await pullCloudUserState(user);
      setDisplayName(cloud.displayName);

      if (cloud.watchlist !== null) {
        if (cloud.watchlist.length > 0) {
          setWatchlist(cloud.watchlist);
          await AsyncStorage.setItem(STORAGE_KEYS.WATCHLIST, JSON.stringify(cloud.watchlist));
        }
      }
      if (cloud.lots !== null) {
        setLots(cloud.lots);
        await AsyncStorage.setItem(STORAGE_KEYS.HOLDINGS_LOTS, JSON.stringify(cloud.lots));
      }
      if (cloud.trades !== null) {
        setSyncedTrades(cloud.trades);
        await AsyncStorage.setItem(STORAGE_KEYS.SYNCED_TRADES, JSON.stringify(cloud.trades));
        if (cloud.trades.length > 0 && inviteUnlocked) {
          runCoachAudit(cloud.trades, costBasisMethod).catch(() => {});
        } else if (cloud.trades.length === 0) {
          setCoachReport(null);
        }
      }
      if (cloud.errors.length > 0) {
        return { ok: false, error: cloud.errors[0] };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Sync failed" };
    } finally {
      setSyncingCloud(false);
    }
  }, [user, costBasisMethod, inviteUnlocked, runCoachAudit]);

  // Bootstrap persisted preferences, invite session TTL, dynamic live watchlist, and auth listener
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [
          savedInvite,
          savedInviteToken,
          savedTheme,
          savedLang,
          savedSym,
          savedWl,
          savedLots,
          savedTrades,
          savedKey,
          sessRes,
        ] = await Promise.all([
          readSecureValue(STORAGE_KEYS.INVITE_UNLOCKED),
          readSecureValue(STORAGE_KEYS.INVITE_TOKEN),
          AsyncStorage.getItem(STORAGE_KEYS.THEME_MODE),
          AsyncStorage.getItem(STORAGE_KEYS.LANGUAGE),
          AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_SYMBOL),
          AsyncStorage.getItem(STORAGE_KEYS.WATCHLIST),
          AsyncStorage.getItem(STORAGE_KEYS.HOLDINGS_LOTS),
          AsyncStorage.getItem(STORAGE_KEYS.SYNCED_TRADES),
          readSecureValue(STORAGE_KEYS.GEMINI_BYOK),
          supabase.auth.getSession(),
        ]);

        if (!alive) return;
        if (savedInviteToken) setActiveInviteToken(savedInviteToken);
        if (isInviteTokenFresh(savedInvite)) setInviteUnlocked(true);
        if (savedTheme === "light" || savedTheme === "dark") setThemeModeState(savedTheme);
        if (savedLang === "en" || savedLang === "zh") setLangState(savedLang);
        if (savedSym) setActiveSymbolState(savedSym);
        if (savedKey) setGeminiKey(savedKey);
        if (sessRes.data.session) setSession(sessRes.data.session);

        let initialWl: string[] = [];
        if (savedWl) {
          try {
            const parsed = JSON.parse(savedWl);
            if (Array.isArray(parsed) && parsed.length > 0) {
              initialWl = parsed;
              hasSavedWatchlistRef.current = true;
            }
          } catch {}
        }
        if (alive && initialWl.length > 0) setWatchlist(initialWl);

        if (savedLots) {
          try {
            const parsedLots = JSON.parse(savedLots);
            if (Array.isArray(parsedLots) && alive) setLots(parsedLots);
          } catch {}
        }
        if (savedTrades) {
          try {
            const parsedTrades = JSON.parse(savedTrades);
            if (Array.isArray(parsedTrades) && alive) {
              // Normalize legacy cached fields cleanly on upgrade
              const migrated: ParsedTradeFill[] = parsedTrades.map((row: Record<string, unknown>) => ({
                dedupe_hash: String(row.dedupe_hash ?? row.dedup_hash ?? ""),
                broker: String(row.broker ?? "Broker"),
                account_label: String(row.account_label ?? row.account ?? "Personal"),
                symbol: String(row.symbol ?? "").toUpperCase(),
                side:
                  row.side === "sell" || row.side === "dividend" ? row.side : "buy",
                quantity: Number(row.quantity) || 0,
                price: Number(row.price) || 0,
                fee: Number(row.fee) || 0,
                currency: String(row.currency ?? "USD"),
                executed_at: String(row.executed_at ?? ""),
                emotion_tag: typeof row.emotion_tag === "string" && row.emotion_tag ? row.emotion_tag : null,
                notes: String(row.notes ?? ""),
              }));
              setSyncedTrades(migrated);
            }
          } catch {}
        }
      } finally {
        if (alive) setReady(true);
      }
    })();

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      alive = false;
      authSub.subscription.unsubscribe();
    };
  }, [loadDefaultUniverseWatchlist]);

  // Sync from cloud whenever a user signs in
  useEffect(() => {
    if (ready && user) {
      syncCloudNow().catch(() => {});
    }
  }, [ready, user?.id]);

  // Populate dynamic live default watchlist ONLY after invite gate is unlocked (avoids pre-unlock 401 on /api/intel)
  useEffect(() => {
    if (!ready || !inviteUnlocked || watchlist.length > 0 || hasSavedWatchlistRef.current) {
      return;
    }
    let alive = true;
    loadDefaultUniverseWatchlist()
      .then((defaults) => {
        if (!alive || defaults.length === 0) return;
        setWatchlist(defaults);
        setActiveSymbolState((cur) => (cur === "SPY" ? defaults[0] : cur));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ready, inviteUnlocked, watchlist.length, loadDefaultUniverseWatchlist]);

  // Fetch initial Pulse & Watchlist quotes once unlocked
  useEffect(() => {
    if (ready && inviteUnlocked) {
      refreshPulse(false).catch(() => {});
    }
  }, [ready, inviteUnlocked, watchlist.length]);

  // Fetch watchlist & portfolio lot quotes independently (never starving holdings past 25)
  useEffect(() => {
    if (!ready || !inviteUnlocked) return;
    const wlSyms = watchlist.slice(0, 25);
    const lotSyms = Array.from(
      new Set(lots.map((l) => l.symbol.trim().toUpperCase()).filter((s) => !wlSyms.includes(s)))
    ).slice(0, 25);

    if (wlSyms.length > 0) {
      fetchWatchlistQuotes(wlSyms, true, false)
        .then((res) => {
          if (res.market_status) setEquityMarketStatus(res.market_status);
          setWatchlistQuotes((prev) => ({ ...prev, ...res.quotes }));
        })
        .catch(() => {});
    }
    if (lotSyms.length > 0) {
      fetchWatchlistQuotes(lotSyms, false, false)
        .then((res) => setWatchlistQuotes((prev) => ({ ...prev, ...res.quotes })))
        .catch(() => {});
    }
  }, [ready, inviteUnlocked, watchlist, lots]);

  // Auto-run read-first Coach audit when synced trades load
  useEffect(() => {
    if (ready && inviteUnlocked && syncedTrades.length > 0 && !coachReport && !coachLoading) {
      runCoachAudit(syncedTrades, costBasisMethod).catch(() => {});
    }
  }, [ready, inviteUnlocked, syncedTrades.length]);

  const unlockWithInvite = useCallback(async (code: string) => {
    const res = await verifyInviteCodeServer(code);
    if (res.unlocked) {
      setInviteUnlocked(true);
      await saveSecureValue(STORAGE_KEYS.INVITE_UNLOCKED, String(Date.now()));
      if (res.inviteToken) {
        setActiveInviteToken(res.inviteToken);
        await saveSecureValue(STORAGE_KEYS.INVITE_TOKEN, res.inviteToken);
      }
      return { ok: true };
    }
    return {
      ok: false,
      error: res.error || "invalid_invite_code",
      retryAfterSec: res.retryAfterSec,
    };
  }, []);

  const lockInviteGate = useCallback(async () => {
    coachReqSeqRef.current += 1;
    setInviteUnlocked(false);
    setAccountSheetOpen(false);
    setActiveInviteToken(null);
    clearMarketCache();
    await Promise.all([
      deleteSecureValue(STORAGE_KEYS.INVITE_UNLOCKED),
      deleteSecureValue(STORAGE_KEYS.INVITE_TOKEN),
      lockInviteSessionServer(),
    ]);
  }, []);

  useEffect(() => {
    setInviteExpiredHandler(() => {
      lockInviteGate().catch(() => {});
    });
    return () => setInviteExpiredHandler(null);
  }, [lockInviteGate]);

  const addWatchlistSymbol = useCallback(
    async (sym: string) => {
      const clean = sym.trim().toUpperCase();
      if (!clean) return;
      const next = Array.from(new Set([clean, ...watchlist])).slice(0, 20);
      setWatchlist(next);
      await AsyncStorage.setItem(STORAGE_KEYS.WATCHLIST, JSON.stringify(next));
      if (user) pushWatchlistCloud(user, next).catch(() => {});
    },
    [watchlist, user]
  );

  const removeWatchlistSymbol = useCallback(
    async (sym: string) => {
      const clean = sym.trim().toUpperCase();
      const next = watchlist.filter((s) => s !== clean);
      setWatchlist(next);
      await AsyncStorage.setItem(STORAGE_KEYS.WATCHLIST, JSON.stringify(next));
      if (user) pushWatchlistCloud(user, next).catch(() => {});
    },
    [watchlist, user]
  );

  const toggleWatchlistSymbol = useCallback(
    async (sym: string) => {
      const clean = sym.trim().toUpperCase();
      if (watchlist.includes(clean)) {
        await removeWatchlistSymbol(clean);
      } else {
        await addWatchlistSymbol(clean);
      }
    },
    [watchlist, addWatchlistSymbol, removeWatchlistSymbol]
  );

  const addHoldingLot = useCallback(
    async (lot: Omit<HoldingLot, "id">) => {
      let saved: HoldingLot = { ...lot, id: `local_${Date.now()}` };
      if (user) {
        const cloudSaved = await pushHoldingLotCloud(user, lot).catch(() => null);
        if (cloudSaved) saved = cloudSaved;
      }
      const next = [saved, ...lots];
      setLots(next);
      await AsyncStorage.setItem(STORAGE_KEYS.HOLDINGS_LOTS, JSON.stringify(next));
    },
    [lots, user]
  );

  const removeHoldingLot = useCallback(
    async (id: string | number) => {
      const next = lots.filter((l) => l.id !== id);
      setLots(next);
      await AsyncStorage.setItem(STORAGE_KEYS.HOLDINGS_LOTS, JSON.stringify(next));
      if (user) deleteHoldingLotCloud(id).catch(() => {});
    },
    [lots, user]
  );

  const appendImportedTrades = useCallback(
    async (newTrades: ParsedTradeFill[]) => {
      if (newTrades.length === 0) return;
      const existingSet = new Set(syncedTrades.map((x) => x.dedupe_hash));
      const unique = newTrades.filter((x) => !existingSet.has(x.dedupe_hash));
      const merged = [...unique, ...syncedTrades].sort((a, b) =>
        b.executed_at.localeCompare(a.executed_at)
      );
      setSyncedTrades(merged);
      await AsyncStorage.setItem(STORAGE_KEYS.SYNCED_TRADES, JSON.stringify(merged));
      if (user && unique.length > 0) {
        pushSyncedTradesCloud(user, unique).catch(() => {});
      }
      await runCoachAudit(merged, costBasisMethod);
    },
    [syncedTrades, user, costBasisMethod, runCoachAudit]
  );

  const syncTradesToPortfolio = useCallback(async (): Promise<number> => {
    const existingSig = new Set(
      lots.map(
        (l) =>
          `${l.symbol}|${l.side}|${Number(l.shares).toFixed(4)}|${Number(l.cost_per_share).toFixed(2)}|${l.trade_date.slice(0, 10)}`
      )
    );
    const toAdd: Array<Omit<HoldingLot, "id">> = [];
    for (const f of syncedTrades) {
      if (f.side === "dividend") continue;
      const dt = f.executed_at.slice(0, 10);
      const sig = `${f.symbol}|${f.side}|${f.quantity.toFixed(4)}|${f.price.toFixed(2)}|${dt}`;
      if (existingSig.has(sig)) continue;
      existingSig.add(sig);
      toAdd.push({
        symbol: f.symbol,
        side: f.side,
        shares: f.quantity,
        cost_per_share: f.price,
        trade_date: dt,
        account_label: f.account_label || f.broker || "Synced",
        notes: `${f.broker} import`.slice(0, 240),
      });
    }
    if (toAdd.length === 0) return 0;

    const created: HoldingLot[] = [];
    for (const item of toAdd.slice(0, 150)) {
      let saved: HoldingLot = { ...item, id: `local_${Date.now()}_${created.length}` };
      if (user) {
        const cloudSaved = await pushHoldingLotCloud(user, item).catch(() => null);
        if (cloudSaved) saved = cloudSaved;
      }
      created.push(saved);
    }
    const next = [...created, ...lots];
    setLots(next);
    await AsyncStorage.setItem(STORAGE_KEYS.HOLDINGS_LOTS, JSON.stringify(next));
    return created.length;
  }, [syncedTrades, lots, user]);

  const auditPortfolioLotsAsTrades = useCallback(async () => {
    if (lots.length === 0) return;
    const occ = new Map<string, number>();
    const converted: ParsedTradeFill[] = lots.map((l) => {
      const base: Omit<ParsedTradeFill, "dedupe_hash"> = {
        broker: "Portfolio Ledger",
        account_label: l.account_label || "Core",
        symbol: l.symbol.toUpperCase(),
        side: l.side === "sell" ? "sell" : "buy",
        quantity: l.shares,
        price: l.cost_per_share,
        fee: 0,
        currency: "USD",
        executed_at: `${l.trade_date.slice(0, 10)}T16:00:00Z`,
        emotion_tag: null,
        notes: l.notes || "",
      };
      const k = `${base.symbol}|${base.side}|${base.executed_at}|${base.quantity}`;
      const ord = occ.get(k) || 0;
      occ.set(k, ord + 1);
      return { ...base, dedupe_hash: buildDedupeHash(base, ord) };
    });
    await appendImportedTrades(converted);
  }, [lots, appendImportedTrades]);

  const updateTradeEmotion = useCallback(
    async (dedupeHash: string, emotion: string | null) => {
      const next = syncedTrades.map((f) =>
        f.dedupe_hash === dedupeHash ? { ...f, emotion_tag: emotion } : f
      );
      setSyncedTrades(next);
      await AsyncStorage.setItem(STORAGE_KEYS.SYNCED_TRADES, JSON.stringify(next));
      if (user) {
        updateTradeEmotionCloud(user, dedupeHash, emotion).catch(() => {});
      }
      runCoachAudit(next, costBasisMethod).catch(() => {});
    },
    [syncedTrades, user, costBasisMethod, runCoachAudit]
  );

  const clearSyncedTrades = useCallback(async () => {
    setSyncedTrades([]);
    setCoachReport(null);
    await AsyncStorage.removeItem(STORAGE_KEYS.SYNCED_TRADES);
    if (user) {
      await clearSyncedTradesCloud(user).catch(() => {});
    }
  }, [user]);

  /**
   * Sign out cleanly with strict cross-account local isolation so a subsequent
   * account on a shared device never sees or uploads the prior user's records.
   */
  const signOut = useCallback(async () => {
    coachReqSeqRef.current += 1;
    hasSavedWatchlistRef.current = false;
    await supabase.auth.signOut({ scope: "local" });
    clearMarketCache();
    setSession(null);
    setDisplayName("");
    setLots([]);
    setSyncedTrades([]);
    setCoachReport(null);
    setCoachError(null);
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.HOLDINGS_LOTS),
      AsyncStorage.removeItem(STORAGE_KEYS.SYNCED_TRADES),
      AsyncStorage.removeItem(STORAGE_KEYS.WATCHLIST),
    ]);
    if (inviteUnlocked) {
      const defaults = await loadDefaultUniverseWatchlist();
      setWatchlist(defaults);
    } else {
      setWatchlist([]);
    }
  }, [inviteUnlocked, loadDefaultUniverseWatchlist]);

  const wipeAccountData = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    coachReqSeqRef.current += 1;
    hasSavedWatchlistRef.current = false;
    let cloudErr: string | undefined;
    if (user) {
      const res = await clearAllCloudAccountData(user).catch((e) => ({
        errors: [e instanceof Error ? e.message : "Cloud delete failed"],
      }));
      if (res.errors.length > 0) cloudErr = res.errors[0];
    }
    clearMarketCache();
    setLots([]);
    setSyncedTrades([]);
    setCoachReport(null);
    setDisplayName("");
    setGeminiKey("");
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.HOLDINGS_LOTS),
      AsyncStorage.removeItem(STORAGE_KEYS.SYNCED_TRADES),
      AsyncStorage.removeItem(STORAGE_KEYS.WATCHLIST),
      deleteSecureValue(STORAGE_KEYS.GEMINI_BYOK),
    ]);
    if (inviteUnlocked) {
      const defaults = await loadDefaultUniverseWatchlist();
      setWatchlist(defaults);
    } else {
      setWatchlist([]);
    }
    return cloudErr ? { ok: false, error: cloudErr } : { ok: true };
  }, [user, inviteUnlocked, loadDefaultUniverseWatchlist]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      inviteUnlocked,
      unlockWithInvite,
      lockInviteGate,
      themeMode,
      palette,
      setThemeMode,
      lang,
      setLang,
      t,
      session,
      user,
      displayName,
      syncingCloud,
      syncCloudNow,
      signOut,
      wipeAccountData,
      geminiKey,
      saveGeminiKey,
      activeSymbol,
      setActiveSymbol,
      watchlist,
      watchlistQuotes,
      equityMarketStatus,
      addWatchlistSymbol,
      removeWatchlistSymbol,
      toggleWatchlistSymbol,
      marketPulse,
      sectorTrends,
      pulseLoading,
      pulseError,
      refreshPulse,
      refreshWatchlistLive,
      lots,
      addHoldingLot,
      removeHoldingLot,
      syncTradesToPortfolio,
      syncedTrades,
      costBasisMethod,
      setCostBasisMethod,
      coachReport,
      coachLoading,
      coachEnriching,
      coachError,
      appendImportedTrades,
      auditPortfolioLotsAsTrades,
      updateTradeEmotion,
      runCoachAudit,
      clearSyncedTrades,
      accountSheetOpen,
      setAccountSheetOpen,
      searchModalOpen,
      setSearchModalOpen,
    }),
    [
      ready,
      inviteUnlocked,
      unlockWithInvite,
      lockInviteGate,
      themeMode,
      palette,
      setThemeMode,
      lang,
      setLang,
      t,
      session,
      user,
      displayName,
      syncingCloud,
      syncCloudNow,
      signOut,
      wipeAccountData,
      geminiKey,
      saveGeminiKey,
      activeSymbol,
      setActiveSymbol,
      watchlist,
      watchlistQuotes,
      equityMarketStatus,
      addWatchlistSymbol,
      removeWatchlistSymbol,
      toggleWatchlistSymbol,
      marketPulse,
      sectorTrends,
      pulseLoading,
      pulseError,
      refreshPulse,
      refreshWatchlistLive,
      lots,
      addHoldingLot,
      removeHoldingLot,
      syncTradesToPortfolio,
      syncedTrades,
      costBasisMethod,
      setCostBasisMethod,
      coachReport,
      coachLoading,
      coachEnriching,
      coachError,
      appendImportedTrades,
      auditPortfolioLotsAsTrades,
      updateTradeEmotion,
      runCoachAudit,
      clearSyncedTrades,
      accountSheetOpen,
      searchModalOpen,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
