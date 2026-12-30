export interface XbrlAnnualRow {
  fiscal_year: string;
  revenue_usd: number | null;
  net_income_usd: number | null;
  free_cash_flow_usd: number | null;
  eps_diluted?: number | null;
}

export interface XbrlFinancialsResponse {
  symbol: string;
  available: boolean;
  annual: XbrlAnnualRow[];
}

export interface AnalystRatingRow {
  date?: string;
  firm?: string;
  analyst?: string;
  action?: string;
  rating?: string;
  target_prior?: number | null;
  target_new?: number | null;
}

export interface AnalystTargetsResponse {
  symbol: string;
  available: boolean;
  consensus_rating?: string | null;
  analyst_count?: number;
  target_average?: number | null;
  target_median?: number | null;
  target_high?: number | null;
  target_low?: number | null;
  individual_ratings: AnalystRatingRow[];
}

export interface InsiderTxRow {
  date?: string;
  insider?: string;
  role?: string;
  action?: string;
  code?: string;
  shares?: number;
  value_usd?: number | null;
  url?: string;
}

export interface InsiderFlowResponse {
  symbol: string;
  available: boolean;
  net_signal?: string;
  net_flow_usd_90d?: number | null;
  transactions: InsiderTxRow[];
}

export interface PsychologyBiasCard {
  id: string;
  title: string;
  score: number;
  severity: string;
  headline: string;
  detail: string;
  estimated_leak_usd?: number;
  guardrail?: string;
}

export interface PsychologyMonthlyCell {
  month: string;
  trades: number;
  realized_pnl_usd: number;
  win_rate_pct?: number | null;
  buys?: number;
  sells?: number;
}

export interface PsychologyAnalysisReport {
  discipline_score: number;
  grade: string;
  archetype: string;
  summary: string;
  total_fills: number;
  closed_round_trips: number;
  win_rate_pct: number;
  profit_factor: number;
  payoff_ratio: number;
  realized_pnl_usd: number;
  unrealized_pnl_usd: number;
  total_net_pnl_usd: number;
  disposition_hold_ratio: number;
  avg_loser_hold_days: number;
  avg_winner_hold_days: number;
  total_fees_usd: number;
  total_dividends_usd: number;
  biases: PsychologyBiasCard[];
  monthly_calendar: PsychologyMonthlyCell[];
  guardrails: string[];
}

export function normalizeXbrlResponse(
  raw: Record<string, unknown>,
  fallbackSymbol: string
): XbrlFinancialsResponse {
  const annualRaw = Array.isArray(raw?.annual) ? raw.annual : [];
  const annual: XbrlAnnualRow[] = annualRaw
    .map((item) => {
      const row = item as Record<string, unknown>;
      const fy = String(row.period ?? row.fiscal_year ?? "").trim();
      const rev = row.revenue ?? row.revenue_usd;
      const ni = row.net_income ?? row.net_income_usd;
      const fcf = row.free_cash_flow ?? row.free_cash_flow_usd;
      const eps = row.eps_diluted;
      return {
        fiscal_year: fy,
        revenue_usd: typeof rev === "number" && Number.isFinite(rev) ? rev : null,
        net_income_usd: typeof ni === "number" && Number.isFinite(ni) ? ni : null,
        free_cash_flow_usd: typeof fcf === "number" && Number.isFinite(fcf) ? fcf : null,
        eps_diluted: typeof eps === "number" && Number.isFinite(eps) ? eps : null,
      };
    })
    .filter((r) => Boolean(r.fiscal_year));

  return {
    symbol: String(raw?.symbol || fallbackSymbol).toUpperCase(),
    available: Boolean(raw?.available) && annual.length > 0,
    annual,
  };
}

export function normalizeAnalystTargetsResponse(
  raw: Record<string, unknown>,
  fallbackSymbol: string
): AnalystTargetsResponse {
  const pt = (raw?.price_targets || {}) as Record<string, unknown>;
  const avg = (pt.average ?? raw?.target_average ?? null) as number | null;
  const med = (pt.median ?? raw?.target_median ?? null) as number | null;
  const high = (pt.high ?? raw?.target_high ?? null) as number | null;
  const low = (pt.low ?? raw?.target_low ?? null) as number | null;
  const count = Number(pt.count ?? raw?.analyst_count ?? 0) || undefined;
  const consensus = (raw?.consensus ?? raw?.consensus_rating ?? null) as string | null;

  const ratingsRaw = Array.isArray(raw?.individual_ratings) ? raw.individual_ratings : [];
  const individual_ratings: AnalystRatingRow[] = ratingsRaw.map((item) => {
    const r = item as Record<string, unknown>;
    return {
      date: typeof r.date === "string" ? r.date : undefined,
      firm: typeof r.firm === "string" ? r.firm : undefined,
      analyst: typeof r.analyst === "string" ? r.analyst : undefined,
      action: typeof r.action === "string" ? r.action : undefined,
      rating:
        typeof (r.rating_new ?? r.rating) === "string"
          ? String(r.rating_new ?? r.rating)
          : undefined,
      target_prior:
        typeof (r.pt_old ?? r.target_prior) === "number"
          ? Number(r.pt_old ?? r.target_prior)
          : null,
      target_new:
        typeof (r.pt_now ?? r.target_new) === "number" ? Number(r.pt_now ?? r.target_new) : null,
    };
  });

  return {
    symbol: String(raw?.symbol || fallbackSymbol).toUpperCase(),
    available: Boolean(raw?.available ?? avg != null),
    consensus_rating: consensus,
    analyst_count: count,
    target_average: typeof avg === "number" && Number.isFinite(avg) ? avg : null,
    target_median: typeof med === "number" && Number.isFinite(med) ? med : null,
    target_high: typeof high === "number" && Number.isFinite(high) ? high : null,
    target_low: typeof low === "number" && Number.isFinite(low) ? low : null,
    individual_ratings,
  };
}

export function normalizeInsiderFlowResponse(
  raw: Record<string, unknown>,
  fallbackSymbol: string
): InsiderFlowResponse {
  const summary = (raw?.summary || {}) as Record<string, unknown>;
  const txsRaw = Array.isArray(raw?.transactions) ? raw.transactions : [];
  const transactions: InsiderTxRow[] = txsRaw.map((item) => {
    const tx = item as Record<string, unknown>;
    return {
      date: String(tx.transaction_date ?? tx.filing_date ?? tx.date ?? ""),
      insider: String(tx.owner_name ?? tx.insider ?? "Executive"),
      role: typeof tx.role === "string" ? tx.role : undefined,
      action: String(tx.action_label ?? tx.action ?? tx.code ?? "Filing"),
      code: typeof tx.code === "string" ? tx.code : undefined,
      shares: typeof tx.shares === "number" ? tx.shares : undefined,
      value_usd:
        typeof tx.value_usd === "number" && Number.isFinite(tx.value_usd) ? tx.value_usd : null,
      url: typeof tx.url === "string" ? tx.url : undefined,
    };
  });

  return {
    symbol: String(raw?.symbol || fallbackSymbol).toUpperCase(),
    available: transactions.length > 0,
    net_signal:
      typeof (summary.signal_badge ?? raw?.net_signal) === "string"
        ? String(summary.signal_badge ?? raw?.net_signal)
        : undefined,
    net_flow_usd_90d:
      typeof summary.net_flow_usd_90d === "number" ? summary.net_flow_usd_90d : null,
    transactions,
  };
}

export function normalizePsychologyReport(
  raw: Record<string, unknown>
): PsychologyAnalysisReport {
  const s = (raw?.summary && typeof raw.summary === "object"
    ? raw.summary
    : {}) as Record<string, unknown>;

  const biasRaw = Array.isArray(raw?.bias_cards)
    ? raw.bias_cards
    : Array.isArray(raw?.biases)
    ? raw.biases
    : [];
  const biases: PsychologyBiasCard[] = biasRaw.map((item, idx) => {
    const b = item as Record<string, unknown>;
    return {
      id: String(b.id || `bias_${idx}`),
      title: String(b.title || "Behavioral Metric"),
      score: Math.round(Number(b.score_0_to_100 ?? b.score ?? 50)),
      severity: String(b.severity || "watch"),
      headline: String(b.headline_metric ?? b.headline ?? ""),
      detail: String(b.evidence ?? b.detail ?? ""),
      estimated_leak_usd: Number(b.estimated_dollar_impact ?? b.estimated_leak_usd ?? 0),
      guardrail:
        typeof (b.coaching_rule ?? b.guardrail) === "string"
          ? String(b.coaching_rule ?? b.guardrail)
          : undefined,
    };
  });

  const monthsRaw = Array.isArray(raw?.monthly_activity)
    ? raw.monthly_activity
    : Array.isArray(raw?.monthly_calendar)
    ? raw.monthly_calendar
    : [];
  const monthly_calendar: PsychologyMonthlyCell[] = monthsRaw.map((item) => {
    const m = item as Record<string, unknown>;
    return {
      month: String(m.month || ""),
      trades: Number(m.trades || 0),
      realized_pnl_usd: Number(m.net_pnl ?? m.realized_pnl_usd ?? 0),
      win_rate_pct: typeof m.win_rate_pct === "number" ? m.win_rate_pct : null,
      buys: typeof m.buys === "number" ? m.buys : undefined,
      sells: typeof m.sells === "number" ? m.sells : undefined,
    };
  });

  const guardrailsRaw = Array.isArray(raw?.recommended_guardrails)
    ? raw.recommended_guardrails
    : Array.isArray(raw?.guardrails)
    ? raw.guardrails
    : [];

  return {
    discipline_score: Math.round(Number(raw?.discipline_score ?? 0)),
    grade: String(raw?.discipline_grade ?? raw?.grade ?? "—"),
    archetype: String(raw?.trader_archetype ?? raw?.archetype ?? "Audited Profile"),
    summary: String(
      raw?.headline_diagnosis ?? (typeof raw?.summary === "string" ? raw.summary : "")
    ),
    total_fills: Number(s.total_fills ?? raw?.total_fills ?? 0),
    closed_round_trips: Number(s.closed_round_trips ?? raw?.closed_round_trips ?? 0),
    win_rate_pct: Number(s.win_rate_pct ?? raw?.win_rate_pct ?? 0),
    profit_factor: Number(s.profit_factor ?? raw?.profit_factor ?? 0),
    payoff_ratio: Number(s.payoff_ratio ?? raw?.payoff_ratio ?? 0),
    realized_pnl_usd: Number(s.realized_net_pnl ?? raw?.realized_pnl_usd ?? 0),
    unrealized_pnl_usd: Number(s.unrealized_net_pnl ?? raw?.unrealized_pnl_usd ?? 0),
    total_net_pnl_usd: Number(s.total_net_pnl ?? raw?.total_net_pnl_usd ?? 0),
    disposition_hold_ratio: Number(
      s.disposition_hold_ratio ?? raw?.disposition_hold_ratio ?? 1
    ),
    avg_loser_hold_days: Number(s.avg_loser_hold_days ?? raw?.avg_loser_hold_days ?? 0),
    avg_winner_hold_days: Number(s.avg_winner_hold_days ?? raw?.avg_winner_hold_days ?? 0),
    total_fees_usd: Number(s.total_fees_paid ?? raw?.total_fees_usd ?? 0),
    total_dividends_usd: Number(s.total_dividends_usd ?? raw?.total_dividends_usd ?? 0),
    biases,
    monthly_calendar,
    guardrails: guardrailsRaw.map((g) => String(g)).filter(Boolean),
  };
}
