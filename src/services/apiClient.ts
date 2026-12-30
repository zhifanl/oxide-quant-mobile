import { EDGE_API_BASE } from "../config/env";
import type { LangCode } from "../i18n/translations";
import { buildApiUrl } from "../utils/network";
import {
  type AnalystRatingRow,
  type AnalystTargetsResponse,
  type InsiderFlowResponse,
  type InsiderTxRow,
  type PsychologyAnalysisReport,
  type PsychologyBiasCard,
  type PsychologyMonthlyCell,
  type XbrlAnnualRow,
  type XbrlFinancialsResponse,
  normalizeAnalystTargetsResponse,
  normalizeInsiderFlowResponse,
  normalizePsychologyReport,
  normalizeXbrlResponse,
} from "../utils/normalizers";

export type {
  AnalystRatingRow,
  AnalystTargetsResponse,
  InsiderFlowResponse,
  InsiderTxRow,
  PsychologyAnalysisReport,
  PsychologyBiasCard,
  PsychologyMonthlyCell,
  XbrlAnnualRow,
  XbrlFinancialsResponse,
};
export {
  normalizeAnalystTargetsResponse,
  normalizeInsiderFlowResponse,
  normalizePsychologyReport,
  normalizeXbrlResponse,
};

export interface BenchmarkQuote {
  symbol: string;
  inspect_symbol?: string;
  label?: string;
  name?: string;
  last: number | null;
  change_pct: number | null;
}

export interface YieldPoint {
  tenor: string;
  symbol: string;
  yield_pct: number;
  change_pct?: number;
}

export interface SectorQuote {
  symbol: string;
  name: string;
  group?: string;
  last: number | null;
  change_pct: number | null;
  range_52w_pct?: number | null;
}

export interface MarketPulseResponse {
  fetched_at: string;
  market_status: string;
  risk_free_rate_pct?: number;
  spread_10y_2y_bps?: number;
  yield_curve: YieldPoint[];
  benchmarks: BenchmarkQuote[];
  sectors: SectorQuote[];
}

export interface SectorTrendItem {
  symbol: string;
  name: string;
  group?: string;
  last: number;
  ret_1d: number | null;
  ret_3d: number | null;
  ret_5d: number | null;
  ret_30d: number | null;
  ret_90d: number | null;
  ret_ytd: number | null;
  range_52w_pct?: number | null;
  trend_code?: string;
  trend_label?: string;
}

export interface SectorTrendsResponse {
  fetched_at: string;
  count: number;
  horizons: string[];
  trends: Record<string, SectorTrendItem>;
}

export interface WatchlistQuote {
  symbol: string;
  name?: string;
  last: number | null;
  change_pct: number | null;
  extended_last?: number | null;
  extended_change_pct?: number | null;
  extended_type?: string | null;
  forward_pe?: number | null;
  market_cap_view?: string | null;
  range_52w_pct?: number | null;
  sparkline?: number[];
}

export interface CandleBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface InvestorDossierResponse {
  symbol: string;
  name?: string;
  universe?: string;
  issuer_or_industry?: string;
  data_source?: string;
  last_price: number;
  day_change_pct?: number;
  return_20d_pct?: number;
  return_60d_pct?: number;
  return_1y_pct?: number;
  rsi_14?: number;
  high_52w?: number | null;
  low_52w?: number | null;
  range_52w_pct?: number | null;
  peg_ratio?: number | null;
  overall_score?: number | null;
  overall_verdict?: string | null;
  headline_thesis?: string | null;
  candles: CandleBar[];
  fundamentals?: {
    name?: string;
    sector?: string;
    industry?: string;
    exchange?: string;
    market_cap_view?: string | null;
    market_cap_usd?: number | null;
    forward_pe?: number | null;
    trailing_pe?: number | null;
    peg_ratio?: number | null;
    roe_pct?: number | null;
    net_margin_pct?: number | null;
    gross_margin_pct?: number | null;
    dividend_yield_pct?: number | null;
    beta?: number | null;
    high_52w?: number | null;
    low_52w?: number | null;
  } | null;
  technical_guide?: {
    overall_direction?: string;
    overall_summary?: string;
    prior_support?: number | null;
    prior_resistance?: number | null;
    support_20d?: number | null;
    resistance_20d?: number | null;
    sr_status_code?: string;
    sr_headline?: string;
    sr_instruction?: string;
    trend_headline?: string;
  } | null;
  news_items?: Array<{
    title: string;
    source?: string;
    publisher?: string;
    published_at?: string;
    url?: string;
  }>;
  bull_case?: string[];
  bear_risks?: string[];
}

export interface UniverseInstrument {
  symbol: string;
  name: string;
  universe?: string;
  issuer_or_industry?: string;
  sector?: string;
}

export interface AiBriefResponse {
  headline?: string;
  summary?: string;
  stance_badge?: string;
  bullets?: string[];
  risks?: string[];
  action_plan?: string;
  model?: string;
  source?: string;
  error?: string;
}

export class EdgeApiError extends Error {
  status: number;
  retryAfterSec?: number;

  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.name = "EdgeApiError";
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

interface CacheEntry<T> {
  ts: number;
  data: T;
}

const responseCache = new Map<string, CacheEntry<unknown>>();

export function clearEdgeCache(): void {
  responseCache.clear();
}

export function buildEdgeUrl(
  path: string,
  params?: Record<string, string | number | undefined>
): string {
  return buildApiUrl(EDGE_API_BASE, path, params);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15_000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
    if (resp.status === 429) {
      const retry = Number(resp.headers.get("Retry-After") || "30");
      throw new EdgeApiError(`Rate limited — retry in ${retry}s`, 429, retry);
    }
    const text = await resp.text();
    let parsed: unknown = {};
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new EdgeApiError("Unexpected non-JSON response from edge", resp.status);
      }
    }
    if (!resp.ok) {
      const msg =
        (parsed as { message?: string; error?: string })?.message ||
        (parsed as { error?: string })?.error ||
        `HTTP ${resp.status}`;
      throw new EdgeApiError(msg, resp.status);
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
  }
}

async function cachedRequest<T>(
  cacheKey: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  force = false
): Promise<T> {
  const existing = responseCache.get(cacheKey) as CacheEntry<T> | undefined;
  const now = Date.now();
  if (!force && existing && now - existing.ts < ttlMs) {
    return existing.data;
  }
  try {
    const data = await fetcher();
    responseCache.set(cacheKey, { ts: now, data });
    return data;
  } catch (err) {
    // Graceful last-known-value fallback when offline or rate-limited
    if (existing) return existing.data;
    throw err;
  }
}

export async function verifyInviteCodeServer(
  code: string
): Promise<{ unlocked: boolean; error?: string; retryAfterSec?: number }> {
  const clean = code.trim();
  if (!clean) return { unlocked: false, error: "empty" };
  try {
    const res = await fetchJsonWithTimeout<{ unlocked: boolean; error?: string }>(
      buildEdgeUrl("/api/invite/verify"),
      {
        method: "POST",
        body: JSON.stringify({ code: clean }),
      },
      10_000
    );
    return { unlocked: Boolean(res?.unlocked), error: res?.error };
  } catch (err) {
    if (err instanceof EdgeApiError) {
      if (err.status === 401) return { unlocked: false, error: "invalid_invite_code" };
      if (err.status === 429) {
        return { unlocked: false, error: "rate_limited", retryAfterSec: err.retryAfterSec };
      }
    }
    return { unlocked: false, error: "network_error" };
  }
}

export function fetchMarketPulse(force = false): Promise<MarketPulseResponse> {
  return cachedRequest(
    "market_pulse",
    60_000,
    () => fetchJsonWithTimeout<MarketPulseResponse>(buildEdgeUrl("/api/market-pulse"), {}, 16_000),
    force
  );
}

export function fetchSectorTrends(force = false): Promise<SectorTrendsResponse> {
  return cachedRequest(
    "sector_trends",
    300_000,
    () => fetchJsonWithTimeout<SectorTrendsResponse>(buildEdgeUrl("/api/sector-trends"), {}, 18_000),
    force
  );
}

export function fetchWatchlistQuotes(
  symbols: string[],
  includeSparklines = true,
  force = false
): Promise<{ fetched_at?: string; quotes: Record<string, WatchlistQuote> }> {
  const clean = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))).slice(
    0,
    25
  );
  if (clean.length === 0) {
    return Promise.resolve({ quotes: {} });
  }
  const key = `wl_quotes:${clean.join(",")}:${includeSparklines ? "1" : "0"}`;
  return cachedRequest(
    key,
    45_000,
    async () => {
      const raw = await fetchJsonWithTimeout<{
        fetched_at?: string;
        quotes?: Record<string, WatchlistQuote> | WatchlistQuote[];
      }>(
        buildEdgeUrl("/api/watchlist-quotes"),
        {
          method: "POST",
          body: JSON.stringify({ symbols: clean, include_sparklines: includeSparklines }),
        },
        16_000
      );
      const map: Record<string, WatchlistQuote> = {};
      if (Array.isArray(raw?.quotes)) {
        for (const q of raw.quotes) {
          if (q?.symbol) map[q.symbol.toUpperCase()] = q;
        }
      } else if (raw?.quotes && typeof raw.quotes === "object") {
        for (const [k, q] of Object.entries(raw.quotes)) {
          map[k.toUpperCase()] = { ...q, symbol: (q?.symbol || k).toUpperCase() };
        }
      }
      return { fetched_at: raw?.fetched_at, quotes: map };
    },
    force
  );
}

export function fetchLiveUniverse(force = false): Promise<{
  default_watchlist?: string[];
  instruments: UniverseInstrument[];
}> {
  return cachedRequest(
    "intel_universe",
    600_000,
    () =>
      fetchJsonWithTimeout<{ default_watchlist?: string[]; instruments: UniverseInstrument[] }>(
        buildEdgeUrl("/api/intel", { action: "universe" }),
        {},
        15_000
      ),
    force
  );
}

export async function searchLiveSymbols(query: string): Promise<UniverseInstrument[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetchJsonWithTimeout<{
    results?: UniverseInstrument[];
    instruments?: UniverseInstrument[];
  }>(buildEdgeUrl("/api/intel", { action: "search", q }), {}, 10_000);
  return res?.results || res?.instruments || [];
}

export function fetchInvestorDossier(
  symbol: string,
  limit = 1260,
  force = false
): Promise<InvestorDossierResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(
    `dossier:${clean}:${limit}`,
    120_000,
    () =>
      fetchJsonWithTimeout<InvestorDossierResponse>(
        buildEdgeUrl("/api/investor/dossier"),
        {
          method: "POST",
          body: JSON.stringify({ symbol: clean, limit }),
        },
        20_000
      ),
    force
  );
}

export function fetchXbrlFinancials(symbol: string): Promise<XbrlFinancialsResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(`xbrl:${clean}`, 600_000, async () => {
    const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
      buildEdgeUrl("/api/intel", { action: "xbrl_financials", symbol: clean }),
      {},
      15_000
    );
    return normalizeXbrlResponse(raw, clean);
  });
}

export function fetchAnalystTargets(symbol: string): Promise<AnalystTargetsResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(`analysts:${clean}`, 600_000, async () => {
    const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
      buildEdgeUrl("/api/intel", { action: "analyst_targets", symbol: clean }),
      {},
      15_000
    );
    return normalizeAnalystTargetsResponse(raw, clean);
  });
}

export function fetchInsiderFlow(symbol: string): Promise<InsiderFlowResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(`insiders:${clean}`, 600_000, async () => {
    const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
      buildEdgeUrl("/api/intel", { action: "insider_flow", symbol: clean }),
      {},
      15_000
    );
    return normalizeInsiderFlowResponse(raw, clean);
  });
}

export async function analyzeTradingPsychology(payload: {
  fills: Array<{
    id?: string;
    broker: string;
    account_label: string;
    symbol: string;
    side: string;
    quantity: number;
    price: number;
    fee: number;
    currency: string;
    executed_at: string;
    emotion_tag?: string | null;
    notes?: string;
  }>;
  lot_method: "acb" | "fifo";
  market_series?: Record<string, CandleBar[]>;
  journal_entries?: Array<Record<string, unknown>>;
}): Promise<PsychologyAnalysisReport> {
  const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
    buildEdgeUrl("/api/psychology/analyze"),
    {
      method: "POST",
      body: JSON.stringify({
        fills: payload.fills,
        lot_method: payload.lot_method === "fifo" ? "fifo" : "acb",
        market_series: payload.market_series || {},
        journal_entries: payload.journal_entries || [],
      }),
    },
    22_000
  );
  return normalizePsychologyReport(raw);
}

export async function fetchOnDemandAiBrief(
  scope: "investor" | "coach",
  symbol: string,
  context: Record<string, unknown>,
  lang: LangCode,
  userGeminiKey?: string
): Promise<AiBriefResponse> {
  const headers: Record<string, string> = {};
  if (userGeminiKey?.trim()) {
    headers["X-Oxide-AI-Key"] = userGeminiKey.trim();
  }
  const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
    buildEdgeUrl("/api/ai/insight"),
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        scope: scope === "coach" ? "psychology" : "investor",
        symbol,
        lang,
        context,
      }),
    },
    25_000
  );
  return {
    headline: typeof raw.headline === "string" ? raw.headline : undefined,
    summary: typeof (raw.executive_summary ?? raw.summary) === "string"
      ? String(raw.executive_summary ?? raw.summary)
      : undefined,
    stance_badge: typeof raw.stance_badge === "string" ? raw.stance_badge : undefined,
    bullets: Array.isArray(raw.key_drivers)
      ? raw.key_drivers.map(String)
      : Array.isArray(raw.bullets)
      ? raw.bullets.map(String)
      : [],
    risks: Array.isArray(raw.risk_watchpoints) ? raw.risk_watchpoints.map(String) : [],
    action_plan: typeof raw.action_plan === "string" ? raw.action_plan : undefined,
    model: typeof raw.model === "string" ? raw.model : undefined,
    error: typeof raw.error === "string" ? raw.error : undefined,
  };
}
