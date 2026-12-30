import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createChunkedStorage, sanitizeStoreKey } from "../src/utils/chunkedStorage.ts";
import {
  buildApiUrl,
  chunkUtf8String,
  safeHttpsUrl,
  sha256HexSync,
  utf8ByteLength,
} from "../src/utils/network.ts";
import {
  normalizeAnalystTargetsResponse,
  normalizeInsiderFlowResponse,
  normalizePsychologyReport,
  normalizeXbrlResponse,
} from "../src/utils/normalizers.ts";

function makeMemoryDriver() {
  const store = new Map();
  return {
    store,
    async getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    async setItem(k, v) {
      store.set(k, v);
    },
    async deleteItem(k) {
      store.delete(k);
    },
  };
}

test("buildApiUrl constructs clean Edge API URLs and drops empty params", () => {
  assert.equal(
    buildApiUrl("https://oxide-quant.zhifanli2000.workers.dev/", "/api/market-pulse"),
    "https://oxide-quant.zhifanli2000.workers.dev/api/market-pulse"
  );
  assert.equal(
    buildApiUrl("https://oxide-quant.zhifanli2000.workers.dev", "api/intel", {
      action: "xbrl_financials",
      symbol: "NVDA",
      empty: "",
    }),
    "https://oxide-quant.zhifanli2000.workers.dev/api/intel?action=xbrl_financials&symbol=NVDA"
  );
});

test("safeHttpsUrl rejects cleartext http, javascript:, and malformed URLs", () => {
  assert.equal(safeHttpsUrl("https://www.sec.gov/Archives/edgar/data/1"), "https://www.sec.gov/Archives/edgar/data/1");
  assert.equal(safeHttpsUrl("http://example.com"), null);
  assert.equal(safeHttpsUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpsUrl("not a url"), null);
  assert.equal(safeHttpsUrl(""), null);
});

test("sha256HexSync matches Node native crypto SHA-256 bit-for-bit (including UTF-8 CJK)", () => {
  const samples = [
    "",
    "Wealthsimple|TFSA|2026-10-15T16:00:00Z|VFV.TO|buy|10.000000|140.2500|0.00|CAD#0",
    "OxideQuant 量化投资测试 12345",
  ];
  for (const s of samples) {
    const expected = crypto.createHash("sha256").update(s, "utf8").digest("hex");
    assert.equal(sha256HexSync(s), expected);
  }
});

test("chunkUtf8String bounds multi-byte CJK payloads strictly below 2048-byte SecureStore limit", () => {
  const cjkSession = "用户资料".repeat(300); // 1,200 chars = 3,600 UTF-8 bytes
  const parts = chunkUtf8String(cjkSession, 1800);
  assert.ok(parts.length >= 2);
  assert.ok(parts.every((p) => utf8ByteLength(p) <= 1800));
  assert.equal(parts.join(""), cjkSession);
});

test("createChunkedStorage handles single-chunk, multi-chunk, shrinking cleanup & corruption recovery", async () => {
  const driver = makeMemoryDriver();
  const storage = createChunkedStorage(driver, 100);
  const key = "sb:auth/session";

  // 1. Write large 3-chunk value
  const big = "x".repeat(260);
  await storage.setItem(key, big);
  assert.equal(await storage.getItem(key), big);
  const safe = sanitizeStoreKey(key);
  assert.equal(driver.store.get(`${safe}.__chunks`), "3");
  assert.equal(driver.store.has(`${safe}.__p2`), true);

  // 2. Shrink to 2 chunks — stale __p2 MUST be purged
  const medium = "y".repeat(140);
  await storage.setItem(key, medium);
  assert.equal(await storage.getItem(key), medium);
  assert.equal(driver.store.get(`${safe}.__chunks`), "2");
  assert.equal(driver.store.has(`${safe}.__p2`), false);

  // 3. Shrink to single small value — all chunk keys MUST be purged
  await storage.setItem(key, "tiny");
  assert.equal(await storage.getItem(key), "tiny");
  assert.equal(driver.store.has(`${safe}.__chunks`), false);
  assert.equal(driver.store.has(`${safe}.__p0`), false);

  // 4. Corruption recovery: missing chunk returns null instead of partial token
  await storage.setItem(key, big);
  driver.store.delete(`${safe}.__p1`);
  assert.equal(await storage.getItem(key), null);

  // 5. removeItem purges everything
  await storage.removeItem(key);
  assert.equal(driver.store.size, 0);
});

test("live Edge API normalizers match Cloudflare Worker JSON contracts", () => {
  const xbrl = normalizeXbrlResponse(
    {
      symbol: "AAPL",
      available: true,
      summary: { revenue_cagr_5y_pct: 8.5, fcf_cagr_5y_pct: 10.2 },
      annual: [{ period: "2025", revenue: 400e9, net_income: 100e9, free_cash_flow: 110e9, eps_diluted: 7.45 }],
      quarterly: [{ period: "2025-Q4", revenue: 115e9, net_income: 31e9, free_cash_flow: 33e9 }],
    },
    "AAPL"
  );
  assert.equal(xbrl.available, true);
  assert.equal(xbrl.annual[0].fiscal_year, "2025");
  assert.equal(xbrl.annual[0].revenue_usd, 400e9);
  assert.equal(xbrl.quarterly.length, 1);
  assert.equal(xbrl.summary?.revenue_cagr_5y_pct, 8.5);

  const analysts = normalizeAnalystTargetsResponse(
    {
      symbol: "AAPL",
      available: true,
      consensus: "Buy",
      consensus_score: 4.2,
      price_targets: { average: 350.33, median: 360, high: 425, low: 250, count: 38 },
      rating_breakdown: { count: 44, strong_buy: 20, buy: 6, hold: 12, sell: 3, strong_sell: 3 },
      individual_ratings: [{ firm: "J.P. Morgan", rating_new: "Buy", pt_old: 330, pt_now: 355, date: "2026-12-21" }],
    },
    "AAPL"
  );
  assert.equal(analysts.consensus_rating, "Buy");
  assert.equal(analysts.target_average, 350.33);
  assert.equal(analysts.rating_breakdown?.strong_buy, 20);
  assert.equal(analysts.individual_ratings[0].target_prior, 330);
  assert.equal(analysts.individual_ratings[0].target_new, 355);

  const insiders = normalizeInsiderFlowResponse(
    {
      symbol: "AAPL",
      summary: {
        signal_badge: "HEAVY INSIDER SELLING",
        open_market_buy_usd_90d: 0,
        open_market_sell_usd_90d: 76469953,
        net_flow_usd_90d: -76469953,
      },
      transactions: [
        {
          transaction_date: "2026-12-22",
          owner_name: "Newstead Jennifer",
          role: "SVP",
          action_label: "Open-Market Sale",
          value_usd: 855699,
        },
      ],
    },
    "AAPL"
  );
  assert.equal(insiders.available, true);
  assert.equal(insiders.open_market_sell_usd_90d, 76469953);
  assert.equal(insiders.transactions[0].insider, "Newstead Jennifer");

  const coach = normalizePsychologyReport({
    discipline_score: 94,
    discipline_grade: "A+",
    trader_archetype: "Disciplined Process Executor",
    headline_diagnosis: "Discipline Score 94/100 (A+)",
    summary: {
      total_fills: 2,
      closed_round_trips: 1,
      win_rate_pct: 100,
      profit_factor: 99,
      realized_net_pnl: 150,
      disposition_hold_ratio: 0.5,
      avg_mfe_capture_pct: 72,
      avg_mae_pct: -3.2,
      zero_churn_hold_pnl: 110,
      churn_alpha_vs_hold_usd: 40,
      market_enriched_trades: 1,
    },
    bias_cards: [
      {
        id: "disposition_effect",
        title: "Disposition Effect",
        severity: "healthy",
        score_0_to_100: 85,
        headline_metric: "Losers 0.0d vs Winners 9.0d",
        estimated_dollar_impact: 0,
      },
    ],
    monthly_activity: [{ month: "2026-10", trades: 2, buys: 1, sells: 1, net_pnl: 150 }],
    recommended_guardrails: ["Maintain pre-trade thesis notes."],
  });
  assert.equal(coach.grade, "A+");
  assert.equal(coach.avg_mfe_capture_pct, 72);
  assert.equal(coach.churn_alpha_vs_hold_usd, 40);
  assert.equal(coach.market_enriched_trades, 1);
  assert.equal(coach.biases[0].score, 85);
});

test("mobile liveTickerMath pauses polling when market is closed or for mutual funds", async () => {
  const { isCryptoTicker, isMutualFundTicker, resolveMobilePollMs } = await import(
    "../src/utils/liveTickerMath.ts"
  );
  assert.equal(isCryptoTicker("BTC-USD"), true);
  assert.equal(isCryptoTicker("NVDA"), false);
  assert.equal(isMutualFundTicker("FXAIX"), true);
  assert.equal(isMutualFundTicker("AAPL"), false);
  assert.equal(resolveMobilePollMs("NVDA", "REG_MKT"), 8_000);
  assert.equal(resolveMobilePollMs("NVDA", "PRE_MKT"), 15_000);
  assert.equal(resolveMobilePollMs("NVDA", "CLOSED"), null);
  assert.equal(resolveMobilePollMs("FXAIX", "REG_MKT"), null);
});

test("source tree contains zero secret tokens or salted plaintext invite passphrases", () => {
  const SALTED_DIGEST = "13a8af6c056369992fd5739031970e1b8434eea02d64baa3a15a02022bfb4121";
  const roots = ["app", "src", "tests"];
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) files.push(full);
    }
  }
  roots.forEach(walk);
  assert.ok(files.length >= 20);
  for (const f of files) {
    if (f === "tests/apiAndStorage.test.mjs") continue;
    const content = fs.readFileSync(f, "utf8");
    assert.equal(
      /(service_role|sb_secret_|cfut_[A-Za-z0-9]{12,}|AIza[0-9A-Za-z\-_]{20,})/i.test(content),
      false,
      `Secret token pattern found in ${f}`
    );
    const literals = content.match(/["'`]([a-zA-Z0-9#_!-]{8,32})["'`]/g) || [];
    for (const rawLit of literals) {
      const val = rawLit.slice(1, -1);
      const digest = crypto
        .createHash("sha256")
        .update(`oxidequant-invite-v1:${val}`)
        .digest("hex");
      assert.notEqual(digest, SALTED_DIGEST, `Plaintext invite passphrase found in ${f}`);
    }
  }
});
