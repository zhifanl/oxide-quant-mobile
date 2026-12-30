import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  buildDedupeHash,
  cleanNum,
  mapActionToSide,
  normalizeDateIso,
  parseBrokerageCsvWithPreview,
} from "../src/services/brokerCsv.ts";

test("cleanNum handles currency codes, symbols, and accounting parentheses", () => {
  assert.equal(cleanNum("USD 1,234.56"), 1234.56);
  assert.equal(cleanNum("($42.10)"), -42.1);
  assert.equal(cleanNum("CAD 99.50"), 99.5);
  assert.equal(cleanNum("—"), 0);
});

test("mapActionToSide prioritizes Action column over company names", () => {
  assert.equal(mapActionToSide("Buy", "Best Buy Co Inc"), "buy");
  assert.equal(mapActionToSide("Sell", "Best Buy Co Inc"), "sell");
  assert.equal(mapActionToSide("Dividend", "Apple Inc"), "dividend");
  assert.equal(mapActionToSide("Deposit", "EFT Transfer"), null);
});

test("normalizeDateIso parses ISO and US slash dates cleanly", () => {
  assert.equal(normalizeDateIso("2026-10-15"), "2026-10-15T16:00:00Z");
  assert.equal(normalizeDateIso("11/04/2026 09:35"), "2026-11-04T09:35:00Z");
  assert.equal(normalizeDateIso(""), null);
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

test("parseBrokerageCsvWithPreview detects Charles Schwab & Coinbase with structured warning codes", () => {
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
