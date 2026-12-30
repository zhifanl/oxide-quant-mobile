/**
 * OxideQuant Unified Entity Icon Engine (Companies, ETFs, Mutual Funds, Crypto & Institutions).
 *
 * Pure, zero-React-Native-import TypeScript utility maintaining strict parity with Web's
 * `entityIcons.js`:
 * - Zero hardcoded company/fund/institution rosters: resolves logos dynamically from public CDNs
 *   and live SEC metadata.
 * - Deterministic 1-3 character monograms & curated high-contrast dark/light palettes so UI
 *   renders instantaneously with zero layout shift and zero broken images.
 * - Bounded in-memory resolved & failed URL caches (max 500 entries) so scrolling lists and live
 *   price ticks never flicker or re-fetch 404s.
 */

export type EntityIconShape = "squircle" | "circle" | "shield";
export type EntityIconKind = "equity" | "etf" | "fund" | "crypto" | "macro" | "institution";
export type InstitutionPaletteKey =
  | "hedge"
  | "quant"
  | "asset"
  | "pension"
  | "endowment"
  | "bank"
  | "family"
  | "venture";

export interface EntityIconPalette {
  bg: string;
  fg: string;
  border: string;
}

export interface EntityIconSpec {
  cacheKey: string;
  symbol: string;
  kind: EntityIconKind;
  shape: EntityIconShape;
  monogram: string;
  palette: EntityIconPalette;
  lightPalette: EntityIconPalette;
  urls: string[];
  categoryKey?: InstitutionPaletteKey;
}

export interface InstitutionIconInput {
  cik?: string | null;
  name?: string | null;
  institution_name?: string | null;
  categoryLabel?: string | null;
  category_label?: string | null;
  institution_category?: string | null;
  ticker?: string | null;
  symbol?: string | null;
  websiteDomain?: string | null;
  website_domain?: string | null;
  website?: string | null;
}

export const MAX_CACHE_ENTRIES = 500;

const resolvedUrlCache = new Map<string, string>();
const failedUrlSet = new Set<string>();

const TICKER_PALETTES_DARK: readonly EntityIconPalette[] = [
  { bg: "rgba(59, 130, 246, 0.16)", fg: "#60a5fa", border: "rgba(59, 130, 246, 0.34)" },
  { bg: "rgba(16, 185, 129, 0.16)", fg: "#34d399", border: "rgba(16, 185, 129, 0.34)" },
  { bg: "rgba(139, 92, 246, 0.16)", fg: "#a78bfa", border: "rgba(139, 92, 246, 0.34)" },
  { bg: "rgba(245, 158, 11, 0.16)", fg: "#fbbf24", border: "rgba(245, 158, 11, 0.34)" },
  { bg: "rgba(6, 182, 212, 0.16)", fg: "#22d3ee", border: "rgba(6, 182, 212, 0.34)" },
  { bg: "rgba(236, 72, 153, 0.16)", fg: "#f472b6", border: "rgba(236, 72, 153, 0.34)" },
  { bg: "rgba(99, 102, 241, 0.16)", fg: "#818cf8", border: "rgba(99, 102, 241, 0.34)" },
  { bg: "rgba(20, 184, 166, 0.16)", fg: "#2dd4bf", border: "rgba(20, 184, 166, 0.34)" },
];

const TICKER_PALETTES_LIGHT: readonly EntityIconPalette[] = [
  { bg: "rgba(37, 99, 235, 0.10)", fg: "#1d4ed8", border: "rgba(37, 99, 235, 0.28)" },
  { bg: "rgba(4, 120, 87, 0.10)", fg: "#047857", border: "rgba(4, 120, 87, 0.28)" },
  { bg: "rgba(109, 40, 217, 0.10)", fg: "#6d28d9", border: "rgba(109, 40, 217, 0.28)" },
  { bg: "rgba(180, 83, 9, 0.11)", fg: "#92400e", border: "rgba(180, 83, 9, 0.28)" },
  { bg: "rgba(14, 116, 144, 0.10)", fg: "#0e7490", border: "rgba(14, 116, 144, 0.28)" },
  { bg: "rgba(190, 24, 93, 0.10)", fg: "#be185d", border: "rgba(190, 24, 93, 0.28)" },
  { bg: "rgba(67, 56, 202, 0.10)", fg: "#4338ca", border: "rgba(67, 56, 202, 0.28)" },
  { bg: "rgba(15, 118, 110, 0.10)", fg: "#0f766e", border: "rgba(15, 118, 110, 0.28)" },
];

const INSTITUTION_PALETTES_DARK: Readonly<Record<InstitutionPaletteKey, EntityIconPalette>> = {
  hedge: { bg: "rgba(139, 92, 246, 0.18)", fg: "#a78bfa", border: "rgba(139, 92, 246, 0.38)" },
  quant: { bg: "rgba(6, 182, 212, 0.18)", fg: "#22d3ee", border: "rgba(6, 182, 212, 0.38)" },
  asset: { bg: "rgba(59, 130, 246, 0.18)", fg: "#60a5fa", border: "rgba(59, 130, 246, 0.38)" },
  pension: { bg: "rgba(16, 185, 129, 0.18)", fg: "#34d399", border: "rgba(16, 185, 129, 0.38)" },
  endowment: { bg: "rgba(245, 158, 11, 0.18)", fg: "#fbbf24", border: "rgba(245, 158, 11, 0.38)" },
  bank: { bg: "rgba(99, 102, 241, 0.18)", fg: "#818cf8", border: "rgba(99, 102, 241, 0.38)" },
  family: { bg: "rgba(236, 72, 153, 0.18)", fg: "#f472b6", border: "rgba(236, 72, 153, 0.38)" },
  venture: { bg: "rgba(20, 184, 166, 0.18)", fg: "#2dd4bf", border: "rgba(20, 184, 166, 0.38)" },
};

const INSTITUTION_PALETTES_LIGHT: Readonly<Record<InstitutionPaletteKey, EntityIconPalette>> = {
  hedge: { bg: "rgba(109, 40, 217, 0.10)", fg: "#6d28d9", border: "rgba(109, 40, 217, 0.28)" },
  quant: { bg: "rgba(14, 116, 144, 0.10)", fg: "#0e7490", border: "rgba(14, 116, 144, 0.28)" },
  asset: { bg: "rgba(37, 99, 235, 0.10)", fg: "#1d4ed8", border: "rgba(37, 99, 235, 0.28)" },
  pension: { bg: "rgba(4, 120, 87, 0.10)", fg: "#047857", border: "rgba(4, 120, 87, 0.28)" },
  endowment: { bg: "rgba(180, 83, 9, 0.11)", fg: "#92400e", border: "rgba(180, 83, 9, 0.28)" },
  bank: { bg: "rgba(67, 56, 202, 0.10)", fg: "#4338ca", border: "rgba(67, 56, 202, 0.28)" },
  family: { bg: "rgba(190, 24, 93, 0.10)", fg: "#be185d", border: "rgba(190, 24, 93, 0.28)" },
  venture: { bg: "rgba(15, 118, 110, 0.10)", fg: "#0f766e", border: "rgba(15, 118, 110, 0.28)" },
};

const INSTITUTION_STOP_WORDS = new Set([
  "THE",
  "OF",
  "AND",
  "CO",
  "COMPANY",
  "INC",
  "INCORPORATED",
  "CORP",
  "CORPORATION",
  "LLC",
  "LP",
  "LLP",
  "LTD",
  "LIMITED",
  "PLC",
  "SA",
  "AG",
  "NV",
  "NA",
  "CAPITAL",
  "MANAGEMENT",
  "ASSET",
  "ASSETS",
  "ADVISORS",
  "ADVISERS",
  "ADVISORY",
  "PARTNERS",
  "INVESTMENT",
  "INVESTMENTS",
  "FUND",
  "FUNDS",
  "HOLDINGS",
  "HOLDING",
  "GROUP",
  "TRUST",
  "GLOBAL",
  "INTERNATIONAL",
  "FINANCIAL",
  "SERVICES",
  "SECURITIES",
  "WEALTH",
  "PRIVATE",
  "INSTITUTIONAL",
]);

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getCachedIconUrl(cacheKey: string): string | null {
  const key = String(cacheKey || "").trim();
  if (!key) return null;
  const cached = resolvedUrlCache.get(key);
  if (!cached || failedUrlSet.has(cached)) return null;
  return cached;
}

export function rememberResolvedIconUrl(cacheKey: string, url: string): void {
  const key = String(cacheKey || "").trim();
  const cleanUrl = String(url || "").trim();
  if (!key || !cleanUrl) return;
  failedUrlSet.delete(cleanUrl);
  if (resolvedUrlCache.size >= MAX_CACHE_ENTRIES && !resolvedUrlCache.has(key)) {
    const oldest = resolvedUrlCache.keys().next().value;
    if (oldest !== undefined) resolvedUrlCache.delete(oldest);
  }
  resolvedUrlCache.set(key, cleanUrl);
}

export function rememberFailedIconUrl(url: string): void {
  const cleanUrl = String(url || "").trim();
  if (!cleanUrl) return;
  if (failedUrlSet.size >= MAX_CACHE_ENTRIES && !failedUrlSet.has(cleanUrl)) {
    const oldest = failedUrlSet.values().next().value;
    if (oldest !== undefined) failedUrlSet.delete(oldest);
  }
  failedUrlSet.add(cleanUrl);
}

export function isIconUrlFailed(url: string): boolean {
  const cleanUrl = String(url || "").trim();
  return cleanUrl ? failedUrlSet.has(cleanUrl) : false;
}

export function clearEntityIconCaches(): void {
  resolvedUrlCache.clear();
  failedUrlSet.clear();
}

export function isCryptoTicker(rawSymbol?: string | null): boolean {
  const s = String(rawSymbol ?? "").trim().toUpperCase();
  if (!s) return false;
  return (
    s.endsWith("-USD") ||
    s.endsWith("-USDT") ||
    s.endsWith("-USDC") ||
    (s.endsWith("USDT") && s.length > 4) ||
    (s.endsWith("USDC") && s.length > 4)
  );
}

export function isNonLogoSymbol(rawSymbol?: string | null): boolean {
  const s = String(rawSymbol ?? "").trim().toUpperCase();
  if (!s) return true;
  if (s.startsWith("STRESS-")) return true;
  if (s.startsWith("^") || s.startsWith(".") || s.startsWith("@")) return true;
  if (s.includes("=") || /^US\d+[MY]$/.test(s)) return true;
  return false;
}

/**
 * Normalizes a ticker for public equity/ETF/fund logo CDNs:
 * - Converts U.S. share-class dots like `BRK.B`, `BF.B`, `BRK.A` to `BRK-B`, `BF-B`, `BRK-A`.
 * - Preserves international exchange suffixes like `.TO`, `.V`, `.L`, `.HK`.
 */
export function normalizeLogoSymbol(rawSymbol?: string | null): string {
  const s = String(rawSymbol ?? "").trim().toUpperCase();
  if (!s) return "";
  if (/^[A-Z]{1,5}\.[A-C]$/.test(s)) {
    return s.replace(".", "-");
  }
  return s;
}

export function extractCryptoBase(rawSymbol?: string | null): string {
  const s = String(rawSymbol ?? "").trim().toUpperCase();
  if (!s) return "";
  if (s.endsWith("-USD") || s.endsWith("-USDT") || s.endsWith("-USDC")) {
    return s.split("-")[0];
  }
  if ((s.endsWith("USDT") || s.endsWith("USDC")) && s.length > 4) {
    return s.slice(0, -4);
  }
  if (s.endsWith("USD") && s.length > 5) {
    return s.slice(0, -3);
  }
  return s;
}

export function extractInstitutionMonogram(name?: string | null): string {
  const clean = String(name ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .trim();
  if (!clean) return "IF";
  const allWords = clean.split(/\s+/).filter(Boolean);
  const meaningful = allWords.filter((w) => !INSTITUTION_STOP_WORDS.has(w) && w.length >= 2);
  const words = meaningful.length > 0 ? meaningful : allWords;
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`;
  }
  return words[0].slice(0, 2);
}

export function classifyInstitutionPaletteKey(
  categoryLabel?: string | null,
  name?: string | null
): InstitutionPaletteKey {
  const hay = `${categoryLabel ?? ""} ${name ?? ""}`.toLowerCase();
  if (/quant|systematic|algorithm|analytics|market maker|stat\s*arb/i.test(hay)) {
    return "quant";
  }
  if (/pension|sovereign|retirement|teachers|public employees/i.test(hay)) {
    return "pension";
  }
  if (/endowment|foundation|university|college|trustees/i.test(hay)) {
    return "endowment";
  }
  if (/bank|insur|custody|bancorp|trust company|reinsur/i.test(hay)) {
    return "bank";
  }
  if (/family|wealth|private client|multi-family|single-family/i.test(hay)) {
    return "family";
  }
  if (/venture|growth|biotech|healthcare|tech|seed|innovation/i.test(hay)) {
    return "venture";
  }
  if (
    /hedge|activist|long\/short|l\/s|multi-strategy|value|special situations|distressed|macro|event-driven/i.test(
      hay
    )
  ) {
    return "hedge";
  }
  return "asset";
}

export function sanitizeDomain(rawDomain?: string | null): string {
  const raw = String(rawDomain ?? "").trim().toLowerCase();
  if (!raw) return "";
  const stripped = raw
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0]
    .trim();
  if (!stripped || stripped.includes("..")) return "";
  if (!/^[a-z0-9][a-z0-9.-]{2,80}\.[a-z]{2,12}$/.test(stripped)) return "";
  return stripped;
}

/**
 * Computes deterministic icon metadata + ordered free CDN logo candidates for any security.
 */
export function getTickerIconSpec(
  rawSymbol?: string | null,
  sector?: string | null
): EntityIconSpec {
  const sym = String(rawSymbol ?? "").trim().toUpperCase();
  const sectorClean = String(sector ?? "").trim().toLowerCase();
  const crypto =
    isCryptoTicker(sym) || sectorClean === "crypto_spot" || sectorClean === "crypto";
  const nonLogo = !crypto && isNonLogoSymbol(sym);

  let urls: string[] = [];
  let monogram = "OX";
  let kind: EntityIconKind = "equity";

  if (crypto) {
    kind = "crypto";
    const base = extractCryptoBase(sym);
    const lower = base.toLowerCase();
    monogram = base.slice(0, 3) || "CRY";
    if (/^[a-z0-9]{2,10}$/.test(lower)) {
      urls = [
        `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${encodeURIComponent(lower)}.png`,
        `https://assets.coincap.io/assets/icons/${encodeURIComponent(lower)}@2x.png`,
        `https://financialmodelingprep.com/image-stock/${encodeURIComponent(base)}USD.png`,
      ];
    }
  } else if (nonLogo) {
    kind = "macro";
    const cleaned = sym.replace(/^[^A-Z0-9]+/, "");
    monogram = cleaned.slice(0, 3) || "IDX";
  } else {
    const isMutualFund =
      sectorClean === "mutual_fund" ||
      sectorClean === "mutual funds" ||
      (/^[A-Z]{5}$/.test(sym) && sym.endsWith("X"));
    const isEtf =
      sectorClean === "passive_etf" ||
      sectorClean === "fixed_income_commodity" ||
      sectorClean === "etf" ||
      sectorClean === "etfs";
    kind = isMutualFund ? "fund" : isEtf ? "etf" : "equity";
    const logoSym = normalizeLogoSymbol(sym);
    const basePart = logoSym.split(".")[0];
    monogram = basePart.replace(/[^A-Z0-9]/g, "").slice(0, 3) || "EQ";
    if (/^[A-Z0-9.\-]{1,12}$/.test(logoSym)) {
      urls = [
        `https://financialmodelingprep.com/image-stock/${encodeURIComponent(logoSym)}.png`,
        `https://assets.parqet.com/logos/symbol/${encodeURIComponent(logoSym)}?format=png`,
      ];
    }
  }

  const paletteIdx = hashString(sym || "OX") % TICKER_PALETTES_DARK.length;
  return {
    cacheKey: `t:${sym}`,
    symbol: sym,
    kind,
    shape: kind === "crypto" ? "circle" : "squircle",
    monogram,
    palette: TICKER_PALETTES_DARK[paletteIdx],
    lightPalette: TICKER_PALETTES_LIGHT[paletteIdx],
    urls,
  };
}

/**
 * Computes deterministic institutional crest + optional live corporate logo/favicon candidates.
 */
export function getInstitutionIconSpec(inst: InstitutionIconInput = {}): EntityIconSpec {
  const cik = String(inst.cik ?? "").trim();
  const name = String(inst.name ?? inst.institution_name ?? "").trim();
  const categoryLabel = String(
    inst.categoryLabel ?? inst.category_label ?? inst.institution_category ?? ""
  ).trim();
  const ticker = normalizeLogoSymbol(inst.ticker ?? inst.symbol ?? "");
  const domain = sanitizeDomain(
    inst.websiteDomain ?? inst.website_domain ?? inst.website ?? ""
  );

  const urls: string[] = [];
  if (ticker && /^[A-Z0-9.\-]{1,10}$/.test(ticker) && !isNonLogoSymbol(ticker)) {
    urls.push(
      `https://financialmodelingprep.com/image-stock/${encodeURIComponent(ticker)}.png`,
      `https://assets.parqet.com/logos/symbol/${encodeURIComponent(ticker)}?format=png`
    );
  }
  if (domain) {
    urls.push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`);
  }

  const catKey = classifyInstitutionPaletteKey(categoryLabel, name);
  const monogram = extractInstitutionMonogram(name);

  return {
    cacheKey: `i:${cik || name.toUpperCase() || "INST"}`,
    symbol: ticker || monogram,
    kind: "institution",
    shape: "shield",
    categoryKey: catKey,
    monogram,
    palette: INSTITUTION_PALETTES_DARK[catKey],
    lightPalette: INSTITUTION_PALETTES_LIGHT[catKey],
    urls,
  };
}

/**
 * Returns ordered candidate URLs for rendering, prioritizing a previously resolved URL from cache
 * and skipping URLs that already failed during this session.
 */
export function resolveIconCandidates(spec: EntityIconSpec): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const cached = getCachedIconUrl(spec.cacheKey);
  if (cached) {
    seen.add(cached);
    out.push(cached);
  }
  for (const url of spec.urls) {
    if (!url || seen.has(url) || isIconUrlFailed(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}
