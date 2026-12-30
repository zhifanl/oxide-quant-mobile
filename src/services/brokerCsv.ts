/**
 * Multi-broker CSV parser & reconciliation previewer for OxideQuant Mobile.
 * Supports Wealthsimple (TFSA/RRSP/FHSA, CAD/USD, TSX .TO), Questrade, IBKR,
 * Fidelity, Charles Schwab, Robinhood, Webull, and Coinbase.
 */

export type TradeSide = "buy" | "sell" | "drip" | "dividend";

export interface ParsedTradeFill {
  id?: string | number;
  dedup_hash: string;
  broker: string;
  account: string;
  executed_at: string;
  side: TradeSide;
  symbol: string;
  quantity: number;
  price: number;
  fee: number;
  currency: string;
  emotion_tag?: string;
  notes?: string;
}

export interface CsvImportPreview {
  detectedBroker: string;
  totalDataRows: number;
  acceptedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  currencies: string[];
  warnings: string[];
  trades: ParsedTradeFill[];
}

export function cleanNum(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  let s = String(raw || "").trim();
  if (!s) return 0;
  // Strip currency codes BEFORE checking accounting parentheses e.g. "GBP (15.25)"
  s = s.replace(/\b(?:USD|CAD|EUR|GBP|CHF|JPY|AUD|HKD|CNY)\b/gi, "").trim();
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    neg = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/[$€£¥,\s]/g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return neg ? -Math.abs(n) : n;
}

export function parseCsvMatrix(rawText: string): string[][] {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

export function mapActionToSide(rawAction: string, rawDescription = ""): TradeSide | null {
  const act = String(rawAction || "").trim().toLowerCase();
  const desc = String(rawDescription || "").trim().toLowerCase();

  // Prioritize explicit Action column so company names like "BEST BUY CO" don't misclassify dividends
  if (act) {
    if (/(reinvest|drip)/.test(act)) return "drip";
    if (/(dividend|div\b|distribution|interest)/.test(act)) return "dividend";
    if (/(^buy\b|^bought|^bto\b|purchase|market buy|limit buy|advance trade buy|convert)/.test(act)) {
      return "buy";
    }
    if (/(^sell\b|^sold|^stc\b|sale|market sell|limit sell|advance trade sell)/.test(act)) {
      return "sell";
    }
    if (/(deposit|withdraw|transfer|contribution|fee|tax|fx|journal|wire)/.test(act)) {
      return null;
    }
  }

  if (desc) {
    if (/(reinvest|drip)/.test(desc)) return "drip";
    if (/(dividend|distribution)/.test(desc)) return "dividend";
    if (/\b(bought|buy)\b/.test(desc)) return "buy";
    if (/\b(sold|sell)\b/.test(desc)) return "sell";
  }
  return null;
}

export function normalizeDateIso(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (slash) {
    const m = slash[1].padStart(2, "0");
    const d = slash[2].padStart(2, "0");
    const y = slash[3].length === 2 ? `20${slash[3]}` : slash[3];
    return `${y}-${m}-${d}`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toISOString().slice(0, 10);
  }
  return "";
}

function detectBrokerFromHeaders(headersLower: string[]): string {
  const joined = headersLower.join("|");
  if (joined.includes("fees & comm") || (joined.includes("action") && joined.includes("date") && joined.includes("amount"))) {
    if (joined.includes("fees & comm")) return "Charles Schwab";
  }
  if (joined.includes("price at transaction") || joined.includes("asset") && joined.includes("transaction type")) {
    return "Coinbase";
  }
  if (joined.includes("transaction") && joined.includes("description") && joined.includes("amount") && joined.includes("balance")) {
    return "Wealthsimple";
  }
  if (joined.includes("activity date") && joined.includes("trans code")) return "Robinhood";
  if (joined.includes("run date") && joined.includes("commission")) return "Fidelity";
  if (joined.includes("filled time") && joined.includes("avg price")) return "Webull";
  if (joined.includes("transaction date") && joined.includes("settlement date") && joined.includes("gross amount")) {
    return "Questrade";
  }
  if (joined.includes("t. price") || joined.includes("comm/fee")) return "IBKR";
  return "Broker CSV";
}

function findHeaderRow(matrix: string[][]): number {
  for (let i = 0; i < Math.min(matrix.length, 25); i++) {
    const low = matrix[i].map((c) => c.toLowerCase());
    const hasDate = low.some((c) => /(date|time|timestamp)/.test(c));
    const hasSymOrDesc = low.some((c) => /(symbol|ticker|asset|instrument|description)/.test(c));
    const hasAction = low.some((c) => /(action|side|type|transaction|trans code|activity)/.test(c));
    if (hasDate && (hasSymOrDesc || hasAction)) return i;
  }
  return 0;
}

function findCol(headers: string[], patterns: RegExp[], exclude?: RegExp): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h) && (!exclude || !exclude.test(h)));
    if (idx >= 0) return idx;
  }
  return -1;
}

function extractSymbolFromDescription(desc: string, currency: string): { symbol: string; qty?: number; price?: number } {
  const s = String(desc || "");
  // Wealthsimple packed pattern: "VFV - Vanguard S&P 500: Bought 10.0000 shares (executed at 2026-01-05)"
  const prefixMatch = s.match(/^([A-Z0-9]{1,6}(?:\.[A-Z]{1,3})?)\s*[-–:]/);
  const qtyMatch = s.match(/(?:bought|sold|reinvested)\s+([\d,.]+)\s*(?:shares?|units?)/i);
  const priceMatch = s.match(/@\s*\$?([\d,.]+)/);
  let sym = prefixMatch ? prefixMatch[1].toUpperCase() : "";
  if (sym && currency.toUpperCase() === "CAD" && !sym.includes(".") && /^[A-Z]{2,5}$/.test(sym)) {
    // Preserve TSX suffix hint when Wealthsimple CAD equity has no suffix
    if (/(VFV|XEQT|VEQT|ZSP|XIU|RY|TD|BNS|BMO|ENB|SHOP|CSU|CNR|CP|BCE|T|SU|CNQ)/.test(sym)) {
      sym = `${sym}.TO`;
    }
  }
  return {
    symbol: sym,
    qty: qtyMatch ? cleanNum(qtyMatch[1]) : undefined,
    price: priceMatch ? cleanNum(priceMatch[1]) : undefined,
  };
}

export function buildDedupHash(
  broker: string,
  account: string,
  date: string,
  side: string,
  symbol: string,
  qty: number,
  price: number,
  twinSeq: number
): string {
  const core = [
    broker.toLowerCase(),
    account.toLowerCase(),
    date,
    side,
    symbol.toUpperCase(),
    qty.toFixed(6),
    price.toFixed(4),
    String(twinSeq),
  ].join("|");
  // Deterministic 32-bit FNV-1a hex digest (runs cleanly on both RN Hermes and Node)
  let h = 2166136261;
  for (let i = 0; i < core.length; i++) {
    h ^= core.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `m_${(h >>> 0).toString(16).padStart(8, "0")}_${date}_${symbol.toUpperCase()}_${twinSeq}`;
}

export function parseBrokerageCsvWithPreview(
  rawText: string,
  existingHashes: Set<string> = new Set()
): CsvImportPreview {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) {
    return {
      detectedBroker: "Unknown",
      totalDataRows: 0,
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: 0,
      currencies: [],
      warnings: ["CSV file has fewer than 2 rows."],
      trades: [],
    };
  }

  const headerIdx = findHeaderRow(matrix);
  const headers = matrix[headerIdx].map((h) => h.toLowerCase());
  const detectedBroker = detectBrokerFromHeaders(headers);

  const cDate = findCol(headers, [/^(trade\s*date|activity\s*date|run\s*date|timestamp|date|filled\s*time)/, /date|time/]);
  const cAction = findCol(headers, [/^(action|transaction\s*type|trans\s*code|side|transaction|type|activity)/]);
  const cSym = findCol(headers, [/^(symbol|ticker|asset|instrument|security)/]);
  const cDesc = findCol(headers, [/description|memo|notes|name/]);
  const cQty = findCol(headers, [/^(quantity|shares|qty|units|filled\s*qty)/, /quantity|shares/]);
  const cPrice = findCol(
    headers,
    [/^(price\s*at\s*transaction|t\.\s*price|avg\s*price|execution\s*price|unit\s*price|price)/, /price/],
    /currency/
  );
  const cAmt = findCol(headers, [/^(net\s*amount|total|amount|gross\s*amount|subtotal)/, /amount|total/]);
  const cFee = findCol(
    headers,
    [/fees?\s*&\s*comm/, /comm\/fee/, /^fees?\b/, /commission|fee/],
    /inclusive/
  );
  const cCurr = findCol(headers, [/^(price\s*currency|currency|curr)/]);
  const cAcct = findCol(headers, [/account/]);

  const trades: ParsedTradeFill[] = [];
  const twinCounter = new Map<string, number>();
  const currencies = new Set<string>();
  const warnings: string[] = [];

  let totalDataRows = 0;
  let duplicateCount = 0;
  let rejectedCount = 0;

  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const cols = matrix[r];
    if (!cols || cols.every((c) => !c)) continue;
    totalDataRows++;

    const rawDate = cDate >= 0 ? cols[cDate] : "";
    const dateIso = normalizeDateIso(rawDate);
    const rawAct = cAction >= 0 ? cols[cAction] : "";
    const rawDesc = cDesc >= 0 ? cols[cDesc] : "";
    const side = mapActionToSide(rawAct, rawDesc);

    if (!dateIso || !side) {
      rejectedCount++;
      continue;
    }

    const currency = (cCurr >= 0 && cols[cCurr] ? cols[cCurr].toUpperCase() : "USD").slice(0, 6);
    const account = (cAcct >= 0 && cols[cAcct] ? cols[cAcct] : "Main").slice(0, 48);

    let symbol = cSym >= 0 ? String(cols[cSym] || "").trim().toUpperCase() : "";
    let qty = cQty >= 0 ? Math.abs(cleanNum(cols[cQty])) : 0;
    let price = cPrice >= 0 ? Math.abs(cleanNum(cols[cPrice])) : 0;
    const amount = cAmt >= 0 ? Math.abs(cleanNum(cols[cAmt])) : 0;
    const fee = cFee >= 0 ? Math.abs(cleanNum(cols[cFee])) : 0;

    if (!symbol && rawDesc) {
      const ext = extractSymbolFromDescription(rawDesc, currency);
      symbol = ext.symbol;
      if (qty === 0 && ext.qty) qty = Math.abs(ext.qty);
      if (price === 0 && ext.price) price = Math.abs(ext.price);
    }

    if (detectedBroker === "Coinbase" && symbol && !symbol.includes("-")) {
      symbol = `${symbol}-USD`;
    }

    if (price === 0 && qty > 0 && amount > 0) {
      price = amount / qty;
    }
    if (side === "dividend" && qty === 0 && amount > 0) {
      qty = 1;
      price = amount;
    }

    if (!symbol || qty <= 0) {
      rejectedCount++;
      continue;
    }

    const twinKey = `${dateIso}|${side}|${symbol}|${qty.toFixed(6)}|${price.toFixed(4)}`;
    const seq = (twinCounter.get(twinKey) || 0) + 1;
    twinCounter.set(twinKey, seq);

    const dedup_hash = buildDedupHash(detectedBroker, account, dateIso, side, symbol, qty, price, seq);
    if (existingHashes.has(dedup_hash)) {
      duplicateCount++;
      continue;
    }

    currencies.add(currency);
    trades.push({
      dedup_hash,
      broker: detectedBroker,
      account,
      executed_at: dateIso,
      side,
      symbol,
      quantity: qty,
      price,
      fee,
      currency,
      emotion_tag: "Calm / Planned",
      notes: rawDesc.slice(0, 120),
    });
  }

  if (currencies.size > 1) {
    warnings.push(
      `Multiple currencies detected (${Array.from(currencies).join(", ")}) — review FX cost basis assumptions.`
    );
  }
  if (trades.length > 0 && trades.every((t) => t.side === "sell")) {
    warnings.push("Only sell fills detected — missing opening buy lots will understate closed round-trips.");
  }

  return {
    detectedBroker,
    totalDataRows,
    acceptedCount: trades.length,
    duplicateCount,
    rejectedCount,
    currencies: Array.from(currencies),
    warnings,
    trades,
  };
}
