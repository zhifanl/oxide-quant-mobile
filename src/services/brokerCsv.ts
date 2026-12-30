import { sha256HexSync } from "../utils/network";

export type TradeSide = "buy" | "sell" | "dividend";

export interface ParsedTradeFill {
  dedupe_hash: string;
  broker: string;
  account_label: string;
  symbol: string;
  side: TradeSide;
  quantity: number;
  price: number;
  fee: number;
  currency: string;
  executed_at: string;
  emotion_tag: string | null;
  notes: string;
}

export type CsvWarningCode = "too_few_rows" | "multi_currency" | "sell_only";

export interface CsvWarningItem {
  code: CsvWarningCode;
  detail?: string;
}

export interface CsvImportPreview {
  detectedBroker: string;
  totalRows: number;
  acceptedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  currencies: string[];
  warningItems: CsvWarningItem[];
  trades: ParsedTradeFill[];
}

export function cleanNum(raw: unknown): number {
  if (raw == null) return 0;
  let s = String(raw).trim();
  if (!s || s === "-" || s === "—" || /^n\/a$/i.test(s)) return 0;
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/^(USD|CAD|EUR|GBP|HKD|CNY)\s*/i, "");
  s = s.replace(/[$€£¥,\s]/g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return neg ? -Math.abs(n) : n;
}

export function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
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
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function mapActionToSide(actionRaw: string, descRaw = ""): TradeSide | null {
  const a = String(actionRaw || "").trim().toLowerCase();
  const d = String(descRaw || "").trim().toLowerCase();

  if (a) {
    if (/\b(div|dividend|reinvest|drip|distribution)\b/.test(a)) return "dividend";
    if (/\b(sell|sold|sld|short|convert sell|advanced trade sell)\b/.test(a) || a === "s") {
      return "sell";
    }
    if (/\b(buy|bought|bot|purchase|convert buy|advanced trade buy)\b/.test(a) || a === "b") {
      return "buy";
    }
  }

  if (/\b(deposit|withdraw|transfer|eft|wire|interest|fee|journal|tax|fx)\b/.test(a || d)) {
    return null;
  }

  if (d) {
    if (/\b(dividend|distribution)\b/.test(d)) return "dividend";
    if (/\b(sold|sell)\b/.test(d)) return "sell";
    if (/\b(bought|buy)\b/.test(d)) return "buy";
  }

  return null;
}

export function normalizeDateIso(raw: string): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;

  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (isoMatch) {
    const [, y, m, d, hh = "16", mm = "00", ss = "00"] = isoMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T${hh.padStart(2, "0")}:${mm}:${ss}Z`;
  }

  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (slashMatch) {
    let [, m, d, y, hh = "16", mm = "00"] = slashMatch;
    if (y.length === 2) y = Number(y) >= 70 ? `19${y}` : `20${y}`;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T${hh.padStart(2, "0")}:${mm}:00Z`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return null;
}

function normalizeSymbol(raw: string, currency: string, broker: string): string {
  let sym = String(raw || "").trim().toUpperCase();
  sym = sym.replace(/^\$/, "").replace(/\s+/g, "");
  if (!sym) return "";
  if (/^[A-Z0-9]{1,5}\.[A-Z]{1,2}$/.test(sym)) return sym;
  if (
    currency === "CAD" &&
    /wealthsimple|questrade/i.test(broker) &&
    /^[A-Z]{1,5}$/.test(sym) &&
    !sym.endsWith(".TO")
  ) {
    return `${sym}.TO`;
  }
  if (/coinbase/i.test(broker) && /^[A-Z]{2,6}$/.test(sym) && !sym.includes("-")) {
    return `${sym}-USD`;
  }
  return sym.slice(0, 20);
}

function detectBroker(headers: string[]): string {
  const joined = headers.map((h) => h.toLowerCase()).join(" | ");
  if (joined.includes("wealthsimple") || (joined.includes("transaction") && joined.includes("settlement date"))) {
    return "Wealthsimple";
  }
  if (joined.includes("questrade") || (joined.includes("activity type") && joined.includes("net amount"))) {
    return "Questrade";
  }
  if (joined.includes("t. price") || joined.includes("comm/fee") || joined.includes("code")) {
    return "IBKR";
  }
  if (joined.includes("spot price at transaction") || joined.includes("quantity transacted")) {
    return "Coinbase";
  }
  if (joined.includes("fees & comm") || (joined.includes("action") && joined.includes("symbol") && joined.includes("amount"))) {
    return "Charles Schwab";
  }
  if (joined.includes("run date") || joined.includes("settlement date")) {
    return "Fidelity";
  }
  if (joined.includes("trans code") || joined.includes("activity date")) {
    return "Robinhood";
  }
  if (joined.includes("filled") && joined.includes("avg price")) {
    return "Webull";
  }
  return "Generic CSV";
}

/**
 * Generates the exact 40-char SHA-256 `dedupe_hash` format used by OxideQuant Web
 * (`web/src/services/brokerImporter.js`) so importing the same broker statement on
 * both Web and Mobile deduplicates seamlessly in `public.synced_trades`.
 */
export function buildDedupeHash(
  fill: Omit<ParsedTradeFill, "dedupe_hash">,
  occurrenceIndex: number
): string {
  const baseSig = [
    fill.broker,
    fill.account_label,
    fill.executed_at,
    fill.symbol,
    fill.side,
    fill.quantity.toFixed(6),
    fill.price.toFixed(4),
    fill.fee.toFixed(2),
    fill.currency,
  ].join("|");
  return sha256HexSync(`${baseSig}#${occurrenceIndex}`).slice(0, 40);
}

export function parseBrokerageCsvWithPreview(
  csvText: string,
  existingHashes: Set<string> = new Set()
): CsvImportPreview {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      detectedBroker: "Generic CSV",
      totalRows: 0,
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: 0,
      currencies: [],
      warningItems: [{ code: "too_few_rows" }],
      trades: [],
    };
  }

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const low = matrix[i].map((c) => c.toLowerCase());
    const hasSym = low.some((c) => /symbol|ticker|asset|instrument/.test(c));
    const hasDate = low.some((c) => /date|time|timestamp/.test(c));
    if (hasSym && hasDate) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = matrix[headerRowIdx];
  const lowHeaders = headers.map((h) => h.toLowerCase().trim());
  const detectedBroker = detectBroker(headers);

  const findCol = (patterns: RegExp[], exclude?: RegExp): number => {
    for (const pat of patterns) {
      const idx = lowHeaders.findIndex((h) => pat.test(h) && (!exclude || !exclude.test(h)));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const colDate = findCol([/transaction date|trade date|activity date|run date|timestamp/, /date|time/]);
  const colSym = findCol([/^symbol$|^ticker$|^asset$/, /symbol|ticker|instrument/]);
  const colAction = findCol(
    [/^action$|^side$|^transaction$|transaction type|activity type|trans code/, /transaction|type/],
    /date/
  );
  const colDesc = findCol([/description|details|notes/]);
  const colQty = findCol([/quantity transacted|^quantity$|^qty$|^shares$|filled/, /qty|quantity|shares/]);
  const colPrice = findCol([/spot price|avg price|t\. price|unit price|^price$/, /price/], /currency/);
  const colAmount = findCol([/total.*inclusive|net amount|^amount$|^total$|proceeds/], /currency/);
  const colFee = findCol([/fees and\/or spread|fees & comm|comm\/fee|^commission$|^fee$|^fees$/], /inclusive|currency/);
  const colCurrency = findCol([/price currency|^currency$|^ccy$/]);
  const colAccount = findCol([/^account$|account type|account name|account number/]);

  const dataRows = matrix.slice(headerRowIdx + 1);
  const trades: ParsedTradeFill[] = [];
  const currencies = new Set<string>();
  const occCounts = new Map<string, number>();
  let duplicateCount = 0;
  let rejectedCount = 0;

  for (const row of dataRows) {
    const rawSym = colSym >= 0 ? row[colSym] : "";
    const rawDate = colDate >= 0 ? row[colDate] : "";
    const rawAction = colAction >= 0 ? row[colAction] : "";
    const rawDesc = colDesc >= 0 ? row[colDesc] : "";

    const isoDate = normalizeDateIso(rawDate);
    const side = mapActionToSide(rawAction, rawDesc);
    if (!isoDate || !side || !rawSym) {
      rejectedCount++;
      continue;
    }

    const currency =
      (colCurrency >= 0 && row[colCurrency] ? row[colCurrency].toUpperCase().slice(0, 8) : "") ||
      (/wealthsimple|questrade/i.test(detectedBroker) && /tfsa|rrsp|fhsa|cad/i.test(row.join(" "))
        ? "CAD"
        : "USD");

    const symbol = normalizeSymbol(rawSym, currency, detectedBroker);
    if (!symbol) {
      rejectedCount++;
      continue;
    }

    const qty = Math.abs(cleanNum(colQty >= 0 ? row[colQty] : 0));
    let price = Math.abs(cleanNum(colPrice >= 0 ? row[colPrice] : 0));
    const amt = Math.abs(cleanNum(colAmount >= 0 ? row[colAmount] : 0));
    const fee = Math.abs(cleanNum(colFee >= 0 ? row[colFee] : 0));

    if (price === 0 && qty > 0 && amt > 0) {
      price = amt / qty;
    }
    if (side !== "dividend" && (qty <= 0 || price <= 0)) {
      rejectedCount++;
      continue;
    }

    const accountLabel =
      (colAccount >= 0 && row[colAccount] ? row[colAccount].trim() : "Personal").slice(0, 64) ||
      "Personal";

    const baseFill: Omit<ParsedTradeFill, "dedupe_hash"> = {
      broker: detectedBroker,
      account_label: accountLabel,
      symbol,
      side,
      quantity: Number((side === "dividend" && qty === 0 ? 1 : qty).toFixed(6)),
      price: Number((side === "dividend" && price === 0 ? amt : price).toFixed(6)),
      fee: Number(fee.toFixed(6)),
      currency,
      executed_at: isoDate,
      emotion_tag: null,
      notes: rawDesc.slice(0, 180),
    };

    const sigKey = `${baseFill.broker}|${baseFill.account_label}|${baseFill.executed_at}|${baseFill.symbol}|${baseFill.side}|${baseFill.quantity.toFixed(6)}|${baseFill.price.toFixed(4)}|${baseFill.fee.toFixed(2)}|${baseFill.currency}`;
    const ord = occCounts.get(sigKey) || 0;
    occCounts.set(sigKey, ord + 1);
    const dedupeHash = buildDedupeHash(baseFill, ord);

    if (existingHashes.has(dedupeHash)) {
      duplicateCount++;
      continue;
    }

    currencies.add(currency);
    trades.push({
      ...baseFill,
      dedupe_hash: dedupeHash,
    });
  }

  const warningItems: CsvWarningItem[] = [];
  if (currencies.size > 1) {
    warningItems.push({
      code: "multi_currency",
      detail: Array.from(currencies).join(", "),
    });
  }
  if (trades.length > 0 && trades.every((t) => t.side === "sell")) {
    warningItems.push({ code: "sell_only" });
  }

  return {
    detectedBroker,
    totalRows: dataRows.length,
    acceptedCount: trades.length,
    duplicateCount,
    rejectedCount,
    currencies: Array.from(currencies),
    warningItems,
    trades,
  };
}
