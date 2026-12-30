import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  buildDedupeHash,
  cleanNum,
  mapActionToSide,
  normalizeDateIso,
  parseBrokerageCsvWithPreview,
  parseCsvMatrix,
} from "../src/services/brokerCsv.ts";

test("cleanNum handles currency codes, symbols, accounting parentheses, and invalid values", () => {
  assert.equal(cleanNum("USD 1,234.56"), 1234.56);
  assert.equal(cleanNum("($42.10)"), -42.1);
  assert.equal(cleanNum("CAD 99.50"), 99.5);
  assert.equal(cleanNum("EUR €100.25"), 100.25);
  assert.equal(cleanNum("GBP £55.00"), 55);
  assert.equal(cleanNum("HKD 88.80"), 88.8);
  assert.equal(cleanNum("CNY ¥200"), 200);
  assert.equal(cleanNum("—"), 0);
  assert.equal(cleanNum("-"), 0);
  assert.equal(cleanNum("N/A"), 0);
  assert.equal(cleanNum(""), 0);
  assert.equal(cleanNum(null), 0);
  assert.equal(cleanNum("not-a-number"), 0);
});

test("parseCsvMatrix strips BOM, normalizes CRLF/CR, handles quoted commas and escaped quotes", () => {
  const raw = '\uFEFFDate,Symbol,Notes\r\n2026-10-01,AAPL,"Apple, ""Inc."""\r\n\r\n2026-10-02,MSFT,"Cloud, AI"';
  const matrix = parseCsvMatrix(raw);
  assert.equal(matrix.length, 3);
  assert.deepEqual(matrix[0], ["Date", "Symbol", "Notes"]);
  assert.deepEqual(matrix[1], ["2026-10-01", "AAPL", 'Apple, "Inc."']);
  assert.deepEqual(matrix[2], ["2026-10-02", "MSFT", "Cloud, AI"]);
});

test("mapActionToSide prioritizes Action column, supports broker shorthands, and falls back to Description", () => {
  assert.equal(mapActionToSide("Buy", "Best Buy Co Inc"), "buy");
  assert.equal(mapActionToSide("Sell", "Best Buy Co Inc"), "sell");
  assert.equal(mapActionToSide("B"), "buy");
  assert.equal(mapActionToSide("S"), "sell");
  assert.equal(mapActionToSide("Advanced Trade Buy"), "buy");
  assert.equal(mapActionToSide("Advanced Trade Sell"), "sell");
  assert.equal(mapActionToSide("Dividend", "Apple Inc"), "dividend");
  assert.equal(mapActionToSide("DRIP"), "dividend");
  assert.equal(mapActionToSide("Deposit", "EFT Transfer"), null);
  assert.equal(mapActionToSide("Wire Transfer"), null);
  assert.equal(mapActionToSide("", "Cash withdrawal"), null);

  // Description fallbacks when Action is blank
  assert.equal(mapActionToSide("", "Bought 10 shares"), "buy");
  assert.equal(mapActionToSide("", "Sold 5 shares"), "sell");
  assert.equal(mapActionToSide("", "Quarterly dividend payment"), "dividend");
  assert.equal(mapActionToSide("", "Account maintenance memo"), null);
});

test("normalizeDateIso parses ISO, 2-digit and 4-digit US slash dates, named dates, and rejects invalid dates", () => {
  assert.equal(normalizeDateIso("2026-10-15"), "2026-10-15T16:00:00Z");
  assert.equal(normalizeDateIso("2026-3-5 9:30:15"), "2026-03-05T09:30:15Z");
  assert.equal(normalizeDateIso("11/04/2026 09:35"), "2026-11-04T09:35:00Z");
  assert.equal(normalizeDateIso("1/5/26"), "2026-01-05T16:00:00Z");
  assert.equal(normalizeDateIso("12/31/99"), "1999-12-31T16:00:00Z");
  const named = normalizeDateIso("Oct 15, 2026");
  assert.ok(named && named.startsWith("2026-10-15T"));
  assert.equal(normalizeDateIso("not-a-date"), null);
  assert.equal(normalizeDateIso(""), null);
});

test("parseBrokerageCsvWithPreview returns too_few_rows warning on empty or header-only CSV", () => {
  const empty = parseBrokerageCsvWithPreview("");
  assert.equal(empty.acceptedCount, 0);
  assert.deepEqual(empty.warningItems, [{ code: "too_few_rows" }]);

  const headerOnly = parseBrokerageCsvWithPreview("Date,Symbol,Action,Quantity,Price");
  assert.equal(headerOnly.acceptedCount, 0);
  assert.deepEqual(headerOnly.warningItems, [{ code: "too_few_rows" }]);
});

test("parseBrokerageCsvWithPreview parses Wealthsimple CAD TSX with UTF-8 BOM, null emotion_tag & SHA-256 parity", () => {
  const csv = [
    "\uFEFFTransaction Date,Settlement Date,Account,Transaction,Symbol,Description,Quantity,Price,Currency,Net Amount",
    "2026-10-01,2026-10-02,TFSA,BUY,VFV,Vanguard S&P 500 Index ETF,10,140.25,CAD,-1402.50",
    "2026-10-12,2026-10-13,TFSA,SELL,VFV,Vanguard S&P 500 Index ETF,5,148.10,CAD,740.50",
    "2026-10-15,2026-10-15,TFSA,DEPOSIT,,EFT In,,,CAD,500.00",
  ].join("\n");

  const first = parseBrokerageCsvWithPreview(csv);
  assert.equal(first.detectedBroker, "Wealthsimple");
  assert.equal(first.acceptedCount, 2);
  assert.equal(first.rejectedCount, 1);
  assert.equal(first.trades[0].symbol, "VFV.TO");
  assert.equal(first.trades[0].account_label, "TFSA");
  assert.equal(first.trades[0].emotion_tag, null);
  assert.equal(first.trades[0].dedupe_hash.length, 40);

  // Verify exact SHA-256 hash matches OxideQuant Web brokerImporter.js canonical formula
  const f = first.trades[0];
  const webCanonical = `${f.broker}|${f.account_label}|${f.executed_at}|${f.symbol}|${f.side}|${f.quantity.toFixed(
    6
  )}|${f.price.toFixed(4)}|${f.fee.toFixed(2)}|${f.currency}#0`;
  const webSha40 = crypto.createHash("sha256").update(webCanonical).digest("hex").slice(0, 40);
  assert.equal(f.dedupe_hash, webSha40);

  const existing = new Set(first.trades.map((t) => t.dedupe_hash));
  const second = parseBrokerageCsvWithPreview(csv, existing);
  assert.equal(second.acceptedCount, 0);
  assert.equal(second.duplicateCount, 2);
});

test("parseBrokerageCsvWithPreview detects all remaining supported brokers, warnings, and malformed rows", () => {
  // 1. Questrade: infers CAD for RRSP rows, preserves existing .TO suffix, emits multi_currency warning
  const questrade = [
    "Transaction Date,Activity Type,Account Type,Symbol,Description,Quantity,Price,Net Amount,Currency",
    "2026-10-01,Buy,RRSP,TD.TO,TD Bank,10,80.00,-800.00,CAD",
    "2026-10-02,Buy,RRSP,XEQT,iShares Core,5,32.00,-160.00,",
    "2026-10-03,Buy,Margin,$AAPL,Apple Inc,2,0,-440.00,USD", // price derived from amt / qty
  ].join("\n");
  const qRes = parseBrokerageCsvWithPreview(questrade);
  assert.equal(qRes.detectedBroker, "Questrade");
  assert.equal(qRes.acceptedCount, 3);
  assert.equal(qRes.trades[0].symbol, "TD.TO");
  assert.equal(qRes.trades[1].symbol, "XEQT.TO");
  assert.equal(qRes.trades[1].currency, "CAD");
  assert.equal(qRes.trades[2].symbol, "AAPL");
  assert.equal(qRes.trades[2].price, 220);
  assert.ok(qRes.warningItems.some((w) => w.code === "multi_currency"));

  // 2. IBKR: handles T. Price, Comm/Fee, negative sell qty, twin same-day fills
  const ibkr = [
    "Trade Date,Symbol,Side,Quantity,T. Price,Comm/Fee,Currency,Code",
    "2026-10-10,NVDA,BUY,10,135.00,-1.00,USD,O",
    "2026-10-10,NVDA,BUY,10,135.00,-1.00,USD,O",
    "2026-10-12,NVDA,SELL,-5,145.00,-1.00,USD,C",
  ].join("\n");
  const iRes = parseBrokerageCsvWithPreview(ibkr);
  assert.equal(iRes.detectedBroker, "IBKR");
  assert.equal(iRes.acceptedCount, 3);
  assert.notEqual(iRes.trades[0].dedupe_hash, iRes.trades[1].dedupe_hash);
  assert.equal(iRes.trades[2].quantity, 5);
  assert.equal(iRes.trades[2].fee, 1);

  // 3. Fidelity with preamble rows before the header + rejected malformed rows
  const fidelity = [
    "Brokerage Account Export",
    "Generated 2026-11-01",
    "Run Date,Settlement Date,Action,Symbol,Description,Quantity,Price,Commission",
    "10/05/2026,10/06/2026,Buy,MSFT,Microsoft Corp,4,420.00,0.00",
    "10/06/2026,10/07/2026,Buy,$,Invalid empty symbol,2,50.00,0.00",
    "10/07/2026,10/08/2026,Buy,NVDA,Zero qty rejected,0,100.00,0.00",
  ].join("\n");
  const fRes = parseBrokerageCsvWithPreview(fidelity);
  assert.equal(fRes.detectedBroker, "Fidelity");
  assert.equal(fRes.acceptedCount, 1);
  assert.equal(fRes.rejectedCount, 2);
  assert.equal(fRes.trades[0].account_label, "Personal");

  // 4. Robinhood: Activity Date + Instrument + Dividend with qty=0 using Amount
  const robinhood = [
    "Activity Date,Action,Instrument,Description,Quantity,Price,Amount",
    "10/10/2026,B,SPY,SPDR S&P 500,2,580.00,-1160.00",
    "10/20/2026,DIV,SPY,Quarterly Dividend,0,0,14.50",
  ].join("\n");
  const rRes = parseBrokerageCsvWithPreview(robinhood);
  assert.equal(rRes.detectedBroker, "Robinhood");
  assert.equal(rRes.acceptedCount, 2);
  assert.equal(rRes.trades[1].side, "dividend");
  assert.equal(rRes.trades[1].quantity, 1);
  assert.equal(rRes.trades[1].price, 14.5);

  // 5. Webull: Filled & Avg Price (realistic Webull column order where Filled precedes Filled Time)
  const webull = [
    "Symbol,Side,Filled,Avg Price,Filled Time",
    "QQQ,Buy,3,495.25,2026-10-15 10:00:00",
  ].join("\n");
  const wRes = parseBrokerageCsvWithPreview(webull);
  assert.equal(wRes.detectedBroker, "Webull");
  assert.equal(wRes.acceptedCount, 1);
  assert.equal(wRes.trades[0].price, 495.25);

  // 6. Charles Schwab & Coinbase with sell_only warning
  const schwab = [
    "Date,Action,Symbol,Description,Quantity,Price,Fees & Comm,Amount",
    "11/10/2026,Buy,NVDA,NVIDIA CORP,20,$142.50,$0.00,-$2850.00",
  ].join("\n");
  const sRes = parseBrokerageCsvWithPreview(schwab);
  assert.equal(sRes.detectedBroker, "Charles Schwab");
  assert.equal(sRes.acceptedCount, 1);
  assert.equal(sRes.trades[0].price, 142.5);

  const coinbase = [
    "Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Spot Price at Transaction,Total (inclusive of fees),Fees and/or Spread",
    "2026-11-15T12:00:00Z,Sell,BTC,0.05,USD,95000.00,4775.00,25.00",
  ].join("\n");
  const cRes = parseBrokerageCsvWithPreview(coinbase);
  assert.equal(cRes.detectedBroker, "Coinbase");
  assert.equal(cRes.acceptedCount, 1);
  assert.equal(cRes.trades[0].symbol, "BTC-USD");
  assert.equal(cRes.trades[0].price, 95000);
  assert.equal(cRes.trades[0].fee, 25);
  assert.equal(cRes.warningItems[0]?.code, "sell_only");

  // 7. Generic CSV fallback
  const generic = [
    "Date,Ticker,Side,Shares,Unit Price",
    "2026-10-18,AMD,buy,8,162.40",
  ].join("\n");
  const gRes = parseBrokerageCsvWithPreview(generic);
  assert.equal(gRes.detectedBroker, "Generic CSV");
  assert.equal(gRes.acceptedCount, 1);
  assert.equal(gRes.trades[0].symbol, "AMD");
});

test("buildDedupeHash produces distinct 40-char hashes for twin fills on the same day", () => {
  const base = {
    broker: "IBKR",
    account_label: "Margin",
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    price: 230,
    fee: 1,
    currency: "USD",
    executed_at: "2026-11-01T16:00:00Z",
    emotion_tag: null,
    notes: "",
  };
  const h0 = buildDedupeHash(base, 0);
  const h1 = buildDedupeHash(base, 1);
  assert.equal(h0.length, 40);
  assert.notEqual(h0, h1);
});
