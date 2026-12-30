import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDedupHash,
  cleanNum,
  mapActionToSide,
  normalizeDateIso,
  parseBrokerageCsvWithPreview,
} from "../src/services/brokerCsv.ts";

test("cleanNum handles currency codes, symbols, and accounting parentheses", () => {
  assert.equal(cleanNum("$1,234.56"), 1234.56);
  assert.equal(cleanNum("GBP (15.25)"), -15.25);
  assert.equal(cleanNum("CAD 42.50"), 42.5);
  assert.equal(cleanNum("(100.00)"), -100);
  assert.equal(cleanNum(""), 0);
});

test("mapActionToSide prioritizes Action column over company names", () => {
  assert.equal(mapActionToSide("Dividend", "BEST BUY CO INC CASH DIV"), "dividend");
  assert.equal(mapActionToSide("BTO", "NVDA Call"), "buy");
  assert.equal(mapActionToSide("STC", "NVDA Call"), "sell");
  assert.equal(mapActionToSide("Deposit", "EFT Transfer"), null);
});

test("normalizeDateIso parses ISO and US slash dates cleanly", () => {
  assert.equal(normalizeDateIso("2026-12-29T14:30:00Z"), "2026-12-29");
  assert.equal(normalizeDateIso("1/5/2026"), "2026-01-05");
  assert.equal(normalizeDateIso("12/18/26"), "2026-12-18");
});

test("parseBrokerageCsvWithPreview parses Wealthsimple CAD TSX with UTF-8 BOM and deduplicates", () => {
  const csv = [
    "\uFEFFDate,Transaction,Description,Amount,Balance,Currency",
    "2026-05-02,BUY,VFV - Vanguard S&P 500: Bought 10.0000 shares (executed at 2026-05-02),1400.00,5000.00,CAD",
    "2026-06-15,SELL,VFV - Vanguard S&P 500: Sold 5.0000 shares (executed at 2026-06-15),750.00,5750.00,CAD",
    "2026-06-16,DEPOSIT,EFT Deposit,1000.00,6750.00,CAD",
  ].join("\n");

  const first = parseBrokerageCsvWithPreview(csv);
  assert.equal(first.detectedBroker, "Wealthsimple");
  assert.equal(first.acceptedCount, 2);
  assert.equal(first.duplicateCount, 0);
  assert.equal(first.rejectedCount, 1);
  assert.equal(first.trades[0].symbol, "VFV.TO");
  assert.equal(first.trades[0].quantity, 10);
  assert.equal(first.trades[0].price, 140);

  // Re-importing the exact same CSV flags both trades as duplicates
  const existing = new Set(first.trades.map((t) => t.dedup_hash));
  const second = parseBrokerageCsvWithPreview(csv, existing);
  assert.equal(second.acceptedCount, 0);
  assert.equal(second.duplicateCount, 2);
});

test("parseBrokerageCsvWithPreview detects Charles Schwab & modern Coinbase without Price Currency collision", () => {
  const schwab = [
    "Date,Action,Symbol,Description,Quantity,Price,Fees & Comm,Amount",
    "04/10/2026,Buy,AAPL,APPLE INC,5,$190.00,$0.00,-$950.00",
    "04/15/2026,Cash Dividend,BBY,BEST BUY CO INC,,,$0.00,$12.50",
  ].join("\n");
  const sRes = parseBrokerageCsvWithPreview(schwab);
  assert.equal(sRes.detectedBroker, "Charles Schwab");
  assert.equal(sRes.acceptedCount, 2);
  assert.equal(sRes.trades[0].symbol, "AAPL");
  assert.equal(sRes.trades[1].side, "dividend");

  const coinbase = [
    "Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Price at Transaction,Subtotal,Total (inclusive of fees),Fees and/or Spread,Notes",
    "2026-08-01T12:00:00Z,Buy,BTC,0.05,USD,$95000.00,$4750.00,$4775.00,$25.00,Bought 0.05 BTC",
  ].join("\n");
  const cRes = parseBrokerageCsvWithPreview(coinbase);
  assert.equal(cRes.detectedBroker, "Coinbase");
  assert.equal(cRes.acceptedCount, 1);
  assert.equal(cRes.trades[0].symbol, "BTC-USD");
  assert.equal(cRes.trades[0].price, 95000);
  assert.equal(cRes.trades[0].fee, 25);
});

test("buildDedupHash produces distinct hashes for twin fills on the same day", () => {
  const h1 = buildDedupHash("IBKR", "TFSA", "2026-09-01", "buy", "NVDA", 10, 120, 1);
  const h2 = buildDedupHash("IBKR", "TFSA", "2026-09-01", "buy", "NVDA", 10, 120, 2);
  assert.notEqual(h1, h2);
});
