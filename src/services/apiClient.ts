import { EDGE_API_BASE } from "../config/env";
import type { LangCode } from "../i18n/translations";
import { buildApiUrl } from "../utils/network";
import {
  type AnalystRatingBreakdown,
  type AnalystRatingRow,
  type AnalystTargetsResponse,
  type InsiderFlowResponse,
  type InsiderTxRow,
  type PsychologyAnalysisReport,
  type PsychologyBiasCard,
  type PsychologyMonthlyCell,
  type XbrlFinancialsResponse,
  type XbrlFinancialsSummary,
  type XbrlPeriodRow,
  normalizeAnalystTargetsResponse,
  normalizeInsiderFlowResponse,
  normalizePsychologyReport,
  normalizeXbrlResponse,
} from "../utils/normalizers";

export type {
  AnalystRatingBreakdown,
  AnalystRatingRow,
  AnalystTargetsResponse,
  InsiderFlowResponse,
  InsiderTxRow,
  PsychologyAnalysisReport,
  PsychologyBiasCard,
  PsychologyMonthlyCell,
  XbrlFinancialsResponse,
  XbrlFinancialsSummary,
  XbrlPeriodRow,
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
  kind?: string;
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
  ret_1d?: number | null;
  ret_3d?: number | null;
  ret_5d?: number | null;
  ret_30d?: number | null;
  ret_90d?: number | null;
  ret_ytd?: number | null;
  trend_code?: string | null;
  trend_label?: string | null;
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
  market_status?: string | null;
  extended_last?: number | null;
  extended_change_pct?: number | null;
  extended_type?: string | null;
  forward_pe?: number | null;
  market_cap_view?: string | null;
  next_earnings_date?: string | null;
  div_ex_date?: string | null;
  range_52w_pct?: number | null;
  sparkline?: number[];
}

export interface LiveQuoteResponse {
  symbol: string;
  available: boolean;
  last?: number | null;
  change?: number | null;
  change_pct?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  prev_close?: number | null;
  volume?: number | null;
  market_status?: string | null;
  last_time?: string | null;
  extended_last?: number | null;
  extended_change?: number | null;
  extended_change_pct?: number | null;
  extended_type?: string | null;
  source?: string | null;
}

export interface CandleBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TechnicalIndicatorSignal {
  name?: string;
  label?: string;
  value?: string | number;
  signal?: string;
  direction?: string;
  tone?: string;
  note?: string;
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
  news_sentiment_label?: string | null;
  candles: CandleBar[];
  price_zones?: {
    support_level?: number | null;
    resistance_level?: number | null;
    accumulation_low?: number | null;
    accumulation_high?: number | null;
    protective_stop?: number | null;
    reward_risk_ratio?: number | null;
  } | null;
  factor_grades?: Array<{
    factor?: string;
    grade?: string;
    score?: number;
  }>;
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
    next_earnings_date?: string | null;
    div_ex_date?: string | null;
  } | null;
  technical_guide?: {
    overall_direction?: string;
    overall_tone?: string;
    overall_summary?: string;
    prior_support?: number | null;
    prior_resistance?: number | null;
    support_20d?: number | null;
    resistance_20d?: number | null;
    sr_status_code?: string;
    sr_status_badge?: string;
    sr_tone?: string;
    sr_headline?: string;
    sr_instruction?: string;
    relative_volume_20d?: number | null;
    up_down_volume_ratio_20d?: number | null;
    macd_line?: number | null;
    macd_signal?: number | null;
    macd_histogram?: number | null;
    indicator_signals?: TechnicalIndicatorSignal[];
  } | null;
  news_items?: Array<{
    title: string;
    source?: string;
    publisher?: string;
    published_at?: string;
    url?: string;
    sentiment_label?: string;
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

export interface AiBriefCitation {
  label: string;
  value: string;
}

export interface AiBriefResponse {
  headline?: string;
  summary?: string;
  stance_badge?: string;
  stance_tone?: string;
  bullets?: string[];
  risks?: string[];
  action_plan?: string;
  citations?: AiBriefCitation[];
  model?: string;
  error?: string;
}

export class MarketApiError extends Error {
  status: number;
  code: "rate_limited" | "invalid_response" | "invite_required" | "http_error";
  retryAfterSec?: number;

  constructor(
    message: string,
    status: number,
    code: "rate_limited" | "invalid_response" | "invite_required" | "http_error" = "http_error",
    retryAfterSec?: number
  ) {
    super(message);
    this.name = "MarketApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

interface CacheEntry<T> {
  ts: number;
  data: T;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
let activeInviteToken: string | null = null;
let inviteExpiredHandler: (() => void) | null = null;

export function setActiveInviteToken(token: string | null): void {
  const clean = (token || "").replace(/[\r\n\t]/g, "").trim();
  activeInviteToken = clean || null;
}

export function setInviteExpiredHandler(handler: (() => void) | null): void {
  inviteExpiredHandler = handler;
}

export function clearMarketCache(): void {
  responseCache.clear();
  inFlightRequests.clear();
}

function apiUrl(path: string, params?: Record<string, string | number | undefined>): string {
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
        ...(activeInviteToken ? { "X-Oxide-Invite-Token": activeInviteToken } : {}),
        ...(options.headers || {}),
      },
    });
    if (resp.status === 429) {
      const retry = Math.max(5, Number(resp.headers.get("Retry-After") || "30"));
      throw new MarketApiError(`RATE_LIMITED:${retry}`, 429, "rate_limited", retry);
    }
    const text = await resp.text();
    let parsed: unknown = {};
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new MarketApiError("INVALID_JSON_RESPONSE", resp.status, "invalid_response");
      }
    }
    if (!resp.ok) {
      const errCode = (parsed as { error?: string })?.error;
      if (resp.status === 401 && errCode === "invite_required") {
        inviteExpiredHandler?.();
        throw new MarketApiError("INVITE_REQUIRED", 401, "invite_required");
      }
      const msg =
        (parsed as { message?: string; error?: string })?.message ||
        errCode ||
        `HTTP ${resp.status}`;
      throw new MarketApiError(msg, resp.status, "http_error");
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
  if (!force) {
    const active = inFlightRequests.get(cacheKey) as Promise<T> | undefined;
    if (active) return active;
  }

  const req = (async () => {
    try {
      const data = await fetcher();
      responseCache.set(cacheKey, { ts: Date.now(), data });
      return data;
    } catch (err) {
      if (existing) return existing.data;
      throw err;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, req);
  return req;
}

export async function verifyInviteCodeServer(
  code: string
): Promise<{ unlocked: boolean; inviteToken?: string; error?: string; retryAfterSec?: number }> {
  const clean = code.trim();
  if (!clean) return { unlocked: false, error: "empty" };
  try {
    const res = await fetchJsonWithTimeout<{
      unlocked: boolean;
      invite_token?: string;
      token?: string;
      error?: string;
    }>(
      apiUrl("/api/invite/verify"),
      {
        method: "POST",
        body: JSON.stringify({ code: clean }),
      },
      10_000
    );
    const token = res?.invite_token || res?.token || undefined;
    if (res?.unlocked && token) {
      setActiveInviteToken(token);
    }
    return { unlocked: Boolean(res?.unlocked), inviteToken: token, error: res?.error };
  } catch (err) {
    if (err instanceof MarketApiError) {
      if (err.status === 401) return { unlocked: false, error: "invalid_invite_code" };
      if (err.status === 429) {
        return { unlocked: false, error: "rate_limited", retryAfterSec: err.retryAfterSec };
      }
    }
    return { unlocked: false, error: "network_error" };
  }
}

export async function lockInviteSessionServer(): Promise<void> {
  await fetchJsonWithTimeout(apiUrl("/api/invite/lock"), { method: "POST" }, 5_000).catch(() => {});
}

export function fetchMarketPulse(force = false): Promise<MarketPulseResponse> {
  return cachedRequest(
    "market_pulse",
    60_000,
    () => fetchJsonWithTimeout<MarketPulseResponse>(apiUrl("/api/market-pulse"), {}, 16_000),
    force
  );
}

export function fetchSectorTrends(force = false): Promise<SectorTrendsResponse> {
  return cachedRequest(
    "sector_trends",
    300_000,
    () => fetchJsonWithTimeout<SectorTrendsResponse>(apiUrl("/api/sector-trends"), {}, 18_000),
    force
  );
}

export function fetchWatchlistQuotes(
  symbols: string[],
  includeSparklines = true,
  force = false
): Promise<{ fetched_at?: string; market_status?: string; quotes: Record<string, WatchlistQuote> }> {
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
        market_status?: string;
        quotes?: Record<string, WatchlistQuote> | WatchlistQuote[];
      }>(
        apiUrl("/api/watchlist-quotes"),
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
      return { fetched_at: raw?.fetched_at, market_status: raw?.market_status, quotes: map };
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
        apiUrl("/api/intel", { action: "universe" }),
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
  }>(apiUrl("/api/intel", { action: "search", q }), {}, 10_000);
  return res?.results || res?.instruments || [];
}

export function fetchLiveQuote(symbol: string): Promise<LiveQuoteResponse> {
  const clean = symbol.trim().toUpperCase();
  return fetchJsonWithTimeout<LiveQuoteResponse>(
    apiUrl("/api/quote", { symbol: clean }),
    {},
    6_000
  );
}

export function fetchCandles(
  symbol: string,
  timeframe = "1d",
  limit = 2000
): Promise<{ symbol: string; candles: CandleBar[] }> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(`candles:${clean}:${timeframe}:${limit}`, 600_000, async () => {
    const raw = await fetchJsonWithTimeout<{ symbol?: string; candles?: CandleBar[] }>(
      apiUrl("/api/candles", { symbol: clean, timeframe, limit }),
      {},
      14_000
    );
    return {
      symbol: clean,
      candles: Array.isArray(raw?.candles) ? raw.candles : [],
    };
  });
}

export function fetchInvestorDossier(
  symbol: string,
  limit = 12_000,
  force = false
): Promise<InvestorDossierResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(
    `dossier:${clean}:${limit}`,
    120_000,
    () =>
      fetchJsonWithTimeout<InvestorDossierResponse>(
        apiUrl("/api/investor/dossier"),
        {
          method: "POST",
          body: JSON.stringify({ symbol: clean, limit }),
        },
        22_000
      ),
    force
  );
}

export function fetchXbrlFinancials(
  symbol: string,
  force = false
): Promise<XbrlFinancialsResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(
    `xbrl:${clean}`,
    600_000,
    async () => {
      const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
        apiUrl("/api/intel", { action: "xbrl_financials", symbol: clean }),
        {},
        15_000
      );
      return normalizeXbrlResponse(raw, clean);
    },
    force
  );
}

export function fetchAnalystTargets(
  symbol: string,
  force = false
): Promise<AnalystTargetsResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(
    `analysts:${clean}`,
    600_000,
    async () => {
      const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
        apiUrl("/api/intel", { action: "analyst_targets", symbol: clean }),
        {},
        15_000
      );
      return normalizeAnalystTargetsResponse(raw, clean);
    },
    force
  );
}

export function fetchInsiderFlow(symbol: string, force = false): Promise<InsiderFlowResponse> {
  const clean = symbol.trim().toUpperCase();
  return cachedRequest(
    `insiders:${clean}`,
    600_000,
    async () => {
      const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
        apiUrl("/api/intel", { action: "insider_flow", symbol: clean }),
        {},
        15_000
      );
      return normalizeInsiderFlowResponse(raw, clean);
    },
    force
  );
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
    apiUrl("/api/psychology/analyze"),
    {
      method: "POST",
      body: JSON.stringify({
        fills: payload.fills,
        lot_method: payload.lot_method === "fifo" ? "fifo" : "acb",
        market_series: payload.market_series || {},
        journal_entries: payload.journal_entries || [],
      }),
    },
    25_000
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
  const cleanKey = (userGeminiKey || "").replace(/[\r\n\t]/g, "").trim();
  if (cleanKey) {
    headers["X-Oxide-AI-Key"] = cleanKey;
  }
  const raw = await fetchJsonWithTimeout<Record<string, unknown>>(
    apiUrl("/api/ai/insight"),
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
  const citationsRaw = Array.isArray(raw.citations) ? raw.citations : [];
  return {
    headline: typeof raw.headline === "string" ? raw.headline : undefined,
    summary:
      typeof (raw.executive_summary ?? raw.summary) === "string"
        ? String(raw.executive_summary ?? raw.summary)
        : undefined,
    stance_badge: typeof raw.stance_badge === "string" ? raw.stance_badge : undefined,
    stance_tone: typeof raw.stance_tone === "string" ? raw.stance_tone : undefined,
    bullets: Array.isArray(raw.key_drivers)
      ? raw.key_drivers.map(String)
      : Array.isArray(raw.bullets)
      ? raw.bullets.map(String)
      : [],
    risks: Array.isArray(raw.risk_watchpoints) ? raw.risk_watchpoints.map(String) : [],
    action_plan: typeof raw.action_plan === "string" ? raw.action_plan : undefined,
    citations: citationsRaw
      .map((c) => {
        const obj = c as Record<string, unknown>;
        return { label: String(obj?.label || ""), value: String(obj?.value || "") };
      })
      .filter((c) => c.label && c.value),
    model: typeof raw.model === "string" ? raw.model : undefined,
    error: typeof raw.error === "string" ? raw.error : undefined,
  };
}
