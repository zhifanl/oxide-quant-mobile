import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session, User } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { STORAGE_KEYS } from "../config/env";
import { type LangCode, type TranslationKey, tr } from "../i18n/translations";
import {
  type MarketPulseResponse,
  type PsychologyAnalysisReport,
  type SectorTrendsResponse,
  type WatchlistQuote,
  analyzeTradingPsychology,
  fetchLiveUniverse,
  fetchMarketPulse,
  fetchSectorTrends,
  fetchWatchlistQuotes,
  verifyInviteCodeServer,
} from "../services/apiClient";
import type { ParsedTradeFill } from "../services/brokerCsv";
import {
  type HoldingLot,
  clearAllCloudAccountData,
  deleteHoldingLotCloud,
  pullCloudUserState,
  pushHoldingLotCloud,
  pushSyncedTradesCloud,
  pushWatchlistCloud,
  supabase,
} from "../services/supabase";
import { DARK_PALETTE, LIGHT_PALETTE, type ThemeMode, type ThemePalette } from "../theme/tokens";

interface AppContextValue {
  ready: boolean;
  inviteUnlocked: boolean;
  unlockWithInvite: (code: string) => Promise<{ ok: boolean; error?: string }>;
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
  syncCloudNow: () => Promise<void>;
  signOut: () => Promise<void>;
  wipeAccountData: () => Promise<void>;

  geminiKey: string;
  saveGeminiKey: (key: string) => Promise<void>;

  activeSymbol: string;
  setActiveSymbol: (sym: string) => void;

  watchlist: string[];
  watchlistQuotes: Record<string, WatchlistQuote>;
  addWatchlistSymbol: (sym: string) => Promise<void>;
  removeWatchlistSymbol: (sym: string) => Promise<void>;
  toggleWatchlistSymbol: (sym: string) => Promise<void>;

  marketPulse: MarketPulseResponse | null;
  sectorTrends: SectorTrendsResponse | null;
  pulseLoading: boolean;
  pulseError: string | null;
  refreshPulse: (force?: boolean) => Promise<void>;

  lots: HoldingLot[];
  addHoldingLot: (lot: Omit<HoldingLot, "id">) => Promise<void>;
  removeHoldingLot: (id: string | number) => Promise<void>;

  syncedTrades: ParsedTradeFill[];
  costBasisMethod: "acb" | "fifo";
  setCostBasisMethod: (m: "acb" | "fifo") => void;
  coachReport: PsychologyAnalysisReport | null;
  coachLoading: boolean;
  coachError: string | null;
  appendImportedTrades: (newTrades: ParsedTradeFill[]) => Promise<void>;
  runCoachAudit: (tradesOverride?: ParsedTradeFill[], methodOverride?: "acb" | "fifo") => Promise<void>;
  clearLocalTrades: () => Promise<void>;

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
  await SecureStore.setItemAsync(key, val);
}

async function readSecureValue(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return AsyncStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function deleteSecureValue(key: string): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key).catch(() => {});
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

  const [marketPulse, setMarketPulse] = useState<MarketPulseResponse | null>(null);
  const [sectorTrends, setSectorTrends] = useState<SectorTrendsResponse | null>(null);
  const [pulseLoading, setPulseLoading] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);

  const [lots, setLots] = useState<HoldingLot[]>([]);
  const [syncedTrades, setSyncedTrades] = useState<ParsedTradeFill[]>([]);
  const [costBasisMethod, setCostBasisMethodState] = useState<"acb" | "fifo">("acb");
  const [coachReport, setCoachReport] = useState<PsychologyAnalysisReport | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);

  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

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
    const clean = key.trim();
    setGeminiKey(clean);
    if (clean) {
      await saveSecureValue(STORAGE_KEYS.GEMINI_BYOK, clean);
    } else {
      await deleteSecureValue(STORAGE_KEYS.GEMINI_BYOK);
    }
  }, []);

  const runCoachAudit = useCallback(
    async (tradesOverride?: ParsedTradeFill[], methodOverride?: "acb" | "fifo") => {
      const targetTrades = tradesOverride ?? syncedTrades;
      const method = methodOverride ?? costBasisMethod;
      if (targetTrades.length === 0) {
        setCoachReport(null);
        setCoachError(null);
        return;
      }
      setCoachLoading(true);
      setCoachError(null);
      try {
        const rep = await analyzeTradingPsychology({
          fills: targetTrades.map((f, idx) => ({
            id: f.dedup_hash || `fill_${idx}`,
            broker: f.broker || "Broker",
            account_label: f.account || "Personal",
            symbol: f.symbol,
            side: f.side,
            quantity: f.quantity,
            price: f.price,
            fee: f.fee,
            currency: f.currency || "USD",
            executed_at: f.executed_at,
            emotion_tag: f.emotion_tag || "Calm / Planned",
            notes: "",
          })),
          lot_method: method,
        });
        setCoachReport(rep);
      } catch (err) {
        setCoachError(err instanceof Error ? err.message : String(err));
      } finally {
        setCoachLoading(false);
      }
    },
    [syncedTrades, costBasisMethod]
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

        const quoteSyms = Array.from(
          new Set([...watchlist, ...lots.map((l) => l.symbol)])
        ).slice(0, 25);
        if (quoteSyms.length > 0) {
          const qRes = await fetchWatchlistQuotes(quoteSyms, true, force);
          setWatchlistQuotes((prev) => ({ ...prev, ...qRes.quotes }));
        }
      } catch (err) {
        setPulseError(err instanceof Error ? err.message : String(err));
      } finally {
        setPulseLoading(false);
      }
    },
    [watchlist, lots]
  );

  const syncCloudNow = useCallback(async () => {
    if (!user) return;
    setSyncingCloud(true);
    try {
      const cloud = await pullCloudUserState(user);
      if (cloud.displayName) setDisplayName(cloud.displayName);
      if (cloud.watchlist.length > 0) {
        setWatchlist(cloud.watchlist);
        AsyncStorage.setItem(STORAGE_KEYS.WATCHLIST, JSON.stringify(cloud.watchlist)).catch(() => {});
      }
      if (cloud.lots.length > 0) {
        setLots(cloud.lots);
        AsyncStorage.setItem(STORAGE_KEYS.HOLDINGS_LOTS, JSON.stringify(cloud.lots)).catch(() => {});
      }
      if (cloud.trades.length > 0) {
        setSyncedTrades(cloud.trades);
        AsyncStorage.setItem(STORAGE_KEYS.SYNCED_TRADES, JSON.stringify(cloud.trades)).catch(() => {});
        runCoachAudit(cloud.trades, costBasisMethod).catch(() => {});
      }
    } catch {
      // Preserve local device state cleanly on transient network issues
    } finally {
      setSyncingCloud(false);
    }
  }, [user, costBasisMethod, runCoachAudit]);

  // Bootstrap persisted settings, invite lock state, dynamic live watchlist, and auth listener
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [
          savedInvite,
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
        if (savedInvite === "1") setInviteUnlocked(true);
        if (savedTheme === "light" || savedTheme === "dark") setThemeModeState(savedTheme);
        if (savedLang === "en" || savedLang === "zh") setLangState(savedLang);
        if (savedSym) setActiveSymbolState(savedSym);
        if (savedKey) setGeminiKey(savedKey);
        if (sessRes.data.session) setSession(sessRes.data.session);

        let initialWl: string[] = [];
        if (savedWl) {
          try {
            const parsed = JSON.parse(savedWl);
            if (Array.isArray(parsed)) initialWl = parsed;
          } catch {}
        }
        if (initialWl.length === 0) {
          // Discover initial watchlist dynamically from live Edge universe (zero hardcoded picks)
          try {
            const uni = await fetchLiveUniverse();
            initialWl = (uni.default_watchlist || uni.instruments.slice(0, 8).map((i) => i.symbol)).slice(
              0,
              8
            );
            if (initialWl[0] && !savedSym) setActiveSymbolState(initialWl[0]);
          } catch {
            initialWl = [];
          }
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
            if (Array.isArray(parsedTrades) && alive) setSyncedTrades(parsedTrades);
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
  }, []);

  // Sync from Supabase whenever a user signs in
  useEffect(() => {
    if (ready && user) {
      syncCloudNow().catch(() => {});
    }
  }, [ready, user?.id]);

  // Fetch initial Pulse & Watchlist quotes once unlocked
  useEffect(() => {
    if (ready && inviteUnlocked) {
      refreshPulse(false).catch(() => {});
    }
  }, [ready, inviteUnlocked, watchlist.length]);

  // Refresh watchlist quotes whenever watchlist or lots symbols change
  useEffect(() => {
    if (!ready || !inviteUnlocked) return;
    const syms = Array.from(new Set([...watchlist, ...lots.map((l) => l.symbol)])).slice(0, 25);
    if (syms.length === 0) return;
    fetchWatchlistQuotes(syms, true, false)
      .then((res) => setWatchlistQuotes((prev) => ({ ...prev, ...res.quotes })))
      .catch(() => {});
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
      await saveSecureValue(STORAGE_KEYS.INVITE_UNLOCKED, "1");
      return { ok: true };
    }
    return { ok: false, error: res.error || "invalid_invite_code" };
  }, []);

  const lockInviteGate = useCallback(async () => {
    setInviteUnlocked(false);
    setAccountSheetOpen(false);
    await deleteSecureValue(STORAGE_KEYS.INVITE_UNLOCKED);
  }, []);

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
      const existingSet = new Set(syncedTrades.map((x) => x.dedup_hash));
      const unique = newTrades.filter((x) => !existingSet.has(x.dedup_hash));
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

  const clearLocalTrades = useCallback(async () => {
    setSyncedTrades([]);
    setCoachReport(null);
    await AsyncStorage.removeItem(STORAGE_KEYS.SYNCED_TRADES);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: "local" });
    setSession(null);
    setDisplayName("");
  }, []);

  const wipeAccountData = useCallback(async () => {
    if (user) {
      await clearAllCloudAccountData(user).catch(() => {});
    }
    setLots([]);
    setSyncedTrades([]);
    setCoachReport(null);
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEYS.HOLDINGS_LOTS),
      AsyncStorage.removeItem(STORAGE_KEYS.SYNCED_TRADES),
      AsyncStorage.removeItem(STORAGE_KEYS.WATCHLIST),
      deleteSecureValue(STORAGE_KEYS.GEMINI_BYOK),
    ]);
    setGeminiKey("");
  }, [user]);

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
      addWatchlistSymbol,
      removeWatchlistSymbol,
      toggleWatchlistSymbol,
      marketPulse,
      sectorTrends,
      pulseLoading,
      pulseError,
      refreshPulse,
      lots,
      addHoldingLot,
      removeHoldingLot,
      syncedTrades,
      costBasisMethod,
      setCostBasisMethod,
      coachReport,
      coachLoading,
      coachError,
      appendImportedTrades,
      runCoachAudit,
      clearLocalTrades,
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
      addWatchlistSymbol,
      removeWatchlistSymbol,
      toggleWatchlistSymbol,
      marketPulse,
      sectorTrends,
      pulseLoading,
      pulseError,
      refreshPulse,
      lots,
      addHoldingLot,
      removeHoldingLot,
      syncedTrades,
      costBasisMethod,
      setCostBasisMethod,
      coachReport,
      coachLoading,
      coachError,
      appendImportedTrades,
      runCoachAudit,
      clearLocalTrades,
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
