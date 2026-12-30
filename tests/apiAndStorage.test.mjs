import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  API_CONTRACT_VERSION,
  APP_SCHEME,
  EDGE_API_BASE,
  STORAGE_KEYS,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from "../src/config/env.ts";
import { createChunkedStorage, sanitizeStoreKey } from "../src/utils/chunkedStorage.ts";
import {
  EXTENDED_POLL_MS,
  REGULAR_POLL_MS,
  formatMobileTickClock,
  isCryptoTicker,
  isMutualFundTicker,
  resolveMobilePollMs,
} from "../src/utils/liveTickerMath.ts";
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

test("config/env exposes valid public endpoints, scheme, unique storage keys, and honors EXPO_PUBLIC overrides", async () => {
  assert.ok(EDGE_API_BASE.startsWith("https://") && !EDGE_API_BASE.endsWith("/"));
  assert.ok(SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.endsWith("/"));
  assert.ok(SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_"));
  assert.equal(APP_SCHEME, "oxidequant");
  assert.match(API_CONTRACT_VERSION, /^\d+\.\d+\.\d+$/);

  const keyVals = Object.values(STORAGE_KEYS);
  assert.equal(keyVals.length, 9);
  assert.equal(new Set(keyVals).size, 9);
  assert.ok(keyVals.every((k) => typeof k === "string" && k.length > 0));

  const prevEdge = process.env.EXPO_PUBLIC_EDGE_API_BASE;
  const prevDb = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const prevPub = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.EXPO_PUBLIC_EDGE_API_BASE = "https://custom-edge.example.com///";
  process.env.EXPO_PUBLIC_SUPABASE_URL = "https://custom-db.example.com/";
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_custom_test_key";
  try {
    const overridden = await import("../src/config/env.ts?override=1");
    assert.equal(overridden.EDGE_API_BASE, "https://custom-edge.example.com");
    assert.equal(overridden.SUPABASE_URL, "https://custom-db.example.com");
    assert.equal(overridden.SUPABASE_PUBLISHABLE_KEY, "sb_publishable_custom_test_key");
  } finally {
    if (prevEdge === undefined) delete process.env.EXPO_PUBLIC_EDGE_API_BASE;
    else process.env.EXPO_PUBLIC_EDGE_API_BASE = prevEdge;
    if (prevDb === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = prevDb;
    if (prevPub === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevPub;
  }
});

test("buildApiUrl constructs clean Edge API URLs, preserves numeric zero, and drops empty/nullish params", () => {
  assert.equal(
    buildApiUrl("https://oxide-quant.zhifanli2000.workers.dev///", "/api/market-pulse"),
    "https://oxide-quant.zhifanli2000.workers.dev/api/market-pulse"
  );
  assert.equal(
    buildApiUrl("https://oxide-quant.zhifanli2000.workers.dev", "api/intel", {
      action: "xbrl_financials",
      symbol: "NVDA",
      offset: 0,
      empty: "",
      missing: undefined,
    }),
    "https://oxide-quant.zhifanli2000.workers.dev/api/intel?action=xbrl_financials&symbol=NVDA&offset=0"
  );
});

test("safeHttpsUrl rejects cleartext http, ftp, javascript:, empty, non-string, and malformed URLs", () => {
  assert.equal(
    safeHttpsUrl("  https://www.sec.gov/Archives/edgar/data/1  "),
    "https://www.sec.gov/Archives/edgar/data/1"
  );
  assert.equal(safeHttpsUrl("http://example.com"), null);
  assert.equal(safeHttpsUrl("ftp://example.com/file"), null);
  assert.equal(safeHttpsUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpsUrl("not a url"), null);
  assert.equal(safeHttpsUrl("   "), null);
  assert.equal(safeHttpsUrl(""), null);
  assert.equal(safeHttpsUrl(null), null);
  assert.equal(safeHttpsUrl(undefined), null);
});

test("sha256HexSync and utf8ByteLength match Node native crypto/Buffer with and without TextEncoder", () => {
  // Include ASCII, 2-byte Latin/Greek, 3-byte CJK, and 4-byte CJK Ext-B surrogate pair (U+20000)
  const extB = String.fromCodePoint(0x20000);
  const samples = [
    "",
    "Wealthsimple|TFSA|2026-10-15T16:00:00Z|VFV.TO|buy|10.000000|140.2500|0.00|CAD#0",
    `OxideQuant café Ω 量化投资测试 ${extB} 12345`,
    "A".repeat(128), // multi-block SHA-256 input
  ];

  for (const s of samples) {
    const expectedHash = crypto.createHash("sha256").update(s, "utf8").digest("hex");
    const expectedBytes = Buffer.byteLength(s, "utf8");
    assert.equal(sha256HexSync(s), expectedHash);
    assert.equal(utf8ByteLength(s), expectedBytes);
  }

  // Exercise pure-JS UTF-8 fallback when TextEncoder is unavailable (e.g. older Hermes runtimes)
  const OrigTextEncoder = globalThis.TextEncoder;
  globalThis.TextEncoder = undefined;
  try {
    for (const s of samples) {
      const expectedHash = crypto.createHash("sha256").update(s, "utf8").digest("hex");
      const expectedBytes = Buffer.byteLength(s, "utf8");
      assert.equal(utf8ByteLength(s), expectedBytes);
      assert.equal(sha256HexSync(s), expectedHash);
    }
  } finally {
    globalThis.TextEncoder = OrigTextEncoder;
  }
});

test("chunkUtf8String handles empty strings, min byte floor, and multi-byte CJK/surrogate payloads", () => {
  assert.deepEqual(chunkUtf8String(""), [""]);
  // Floor at 64 UTF-8 bytes even if caller passes smaller maxUtf8Bytes
  const smallParts = chunkUtf8String("a".repeat(130), 10);
  assert.equal(smallParts.length, 3);
  assert.equal(smallParts[0].length, 64);
  assert.equal(smallParts[1].length, 64);
  assert.equal(smallParts[2].length, 2);

  const cjkSession = "用户资料".repeat(300); // 1,200 chars = 3,600 UTF-8 bytes
  const parts = chunkUtf8String(cjkSession, 1800);
  assert.ok(parts.length >= 2);
  assert.ok(parts.every((p) => utf8ByteLength(p) <= 1800));
  assert.equal(parts.join(""), cjkSession);
});

test("createChunkedStorage handles multi-chunk lifecycle, corruption, MAX_CHUNKS overflow, and per-key serialization", async () => {
  const driver = makeMemoryDriver();
  const storage = createChunkedStorage(driver, 100);
  const key = "sb:auth/session";
  const safe = sanitizeStoreKey(key);
  assert.equal(safe, "sb_auth_session");

  // 1. Direct write, then grow to multi-chunk (obsolete direct key removed)
  await storage.setItem(key, "short");
  assert.equal(driver.store.get(safe), "short");
  const big = "x".repeat(260);
  await storage.setItem(key, big);
  assert.equal(await storage.getItem(key), big);
  assert.equal(driver.store.has(safe), false);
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

  // 4. Corruption recovery: missing chunk or invalid __chunks header returns null
  await storage.setItem(key, big);
  driver.store.delete(`${safe}.__p1`);
  assert.equal(await storage.getItem(key), null);

  for (const badCount of ["0", "-1", "33", "NaN", "1.5"]) {
    driver.store.set(`${safe}.__chunks`, badCount);
    assert.equal(await storage.getItem(key), null);
  }

  // 5. Payload exceeding MAX_CHUNKS (32) throws cleanly without breaking subsequent serialized writes
  const huge = "z".repeat(100 * 33);
  await assert.rejects(
    () => storage.setItem(key, huge),
    /Value exceeds maximum 32 SecureStore chunks/
  );

  // 6. Concurrent operations on same key execute serially without racing
  await Promise.all([
    storage.setItem(key, "first-val"),
    storage.setItem(key, "second-val"),
  ]);
  assert.equal(await storage.getItem(key), "second-val");

  // 7. removeItem purges direct and chunked keys cleanly, even if driver delete throws
  await storage.setItem(key, big);
  await storage.removeItem(key);
  assert.equal(driver.store.size, 0);

  const flakyDriver = {
    async getItem() {
      throw new Error("read fail");
    },
    async setItem() {},
    async deleteItem() {
      throw new Error("delete fail");
    },
  };
  const flakyStorage = createChunkedStorage(flakyDriver, 100);
  await assert.doesNotReject(() => flakyStorage.removeItem("any-key"));
});

test("live Edge API normalizers handle primary Worker schemas, legacy aliases, and empty/malformed payloads", () => {
  // XBRL: primary schema
  const xbrl = normalizeXbrlResponse(
    {
      symbol: "AAPL",
      available: true,
      summary: { revenue_cagr_5y_pct: 8.5, fcf_cagr_5y_pct: 10.2, latest_cash: 65e9, latest_debt: 95e9 },
      annual: [
        { period: "2025", revenue: 400e9, net_income: 100e9, free_cash_flow: 110e9, eps_diluted: 7.45 },
        { period: "", revenue: 1 }, // blank period filtered out
      ],
      quarterly: [
        { fiscal_year: "2025-Q4", revenue_usd: 115e9, net_income_usd: 31e9, free_cash_flow_usd: Number.NaN },
      ],
    },
    "AAPL"
  );
  assert.equal(xbrl.available, true);
  assert.equal(xbrl.annual.length, 1);
  assert.equal(xbrl.annual[0].fiscal_year, "2025");
  assert.equal(xbrl.annual[0].revenue_usd, 400e9);
  assert.equal(xbrl.annual[0].eps_diluted, 7.45);
  assert.equal(xbrl.quarterly[0].fiscal_year, "2025-Q4");
  assert.equal(xbrl.quarterly[0].free_cash_flow_usd, null);
  assert.equal(xbrl.summary?.latest_cash, 65e9);
  assert.equal(xbrl.summary?.latest_debt, 95e9);

  // XBRL: empty/unavailable fallback
  const xbrlEmpty = normalizeXbrlResponse({ available: true, annual: "bad", quarterly: null }, "msft");
  assert.equal(xbrlEmpty.symbol, "MSFT");
  assert.equal(xbrlEmpty.available, false);
  assert.deepEqual(xbrlEmpty.annual, []);
  assert.equal(xbrlEmpty.summary?.revenue_cagr_5y_pct, null);

  // Analysts: primary nested schema
  const analysts = normalizeAnalystTargetsResponse(
    {
      symbol: "AAPL",
      available: true,
      consensus: "Buy",
      consensus_score: 4.2,
      price_targets: { average: 350.33, median: 360, high: 425, low: 250, count: 38 },
      rating_breakdown: { count: 44, strong_buy: 20, buy: 6, hold: 12, sell: 3, strong_sell: 3 },
      individual_ratings: [
        {
          firm: " J.P. Morgan ",
          analyst: " Samik Chatterjee ",
          action: " Reiterates ",
          rating_new: "Buy",
          pt_old: 330,
          pt_now: 355,
          date: "2026-12-21",
        },
      ],
    },
    "AAPL"
  );
  assert.equal(analysts.consensus_rating, "Buy");
  assert.equal(analysts.consensus_score, 4.2);
  assert.equal(analysts.target_average, 350.33);
  assert.equal(analysts.rating_breakdown?.strong_buy, 20);
  assert.equal(analysts.individual_ratings[0].firm, "J.P. Morgan");
  assert.equal(analysts.individual_ratings[0].analyst, "Samik Chatterjee");
  assert.equal(analysts.individual_ratings[0].target_prior, 330);
  assert.equal(analysts.individual_ratings[0].target_new, 355);

  // Analysts: flat fallback fields & zero-count breakdown
  const analystsFlat = normalizeAnalystTargetsResponse(
    {
      consensus_rating: "Hold",
      consensus_score: Number.NaN,
      analyst_count: 12,
      target_average: 150,
      target_median: Number.POSITIVE_INFINITY,
      target_high: 180,
      target_low: 120,
      rating_breakdown: { count: 0 },
      individual_ratings: [
        { firm: "  ", rating: "Hold", target_prior: 140, target_new: 150 },
        { rating: "   ", target_prior: "bad", target_new: null },
      ],
    },
    "amd"
  );
  assert.equal(analystsFlat.symbol, "AMD");
  assert.equal(analystsFlat.available, true);
  assert.equal(analystsFlat.consensus_score, null);
  assert.equal(analystsFlat.target_median, null);
  assert.equal(analystsFlat.rating_breakdown, null);
  assert.equal(analystsFlat.individual_ratings[0].firm, undefined);
  assert.equal(analystsFlat.individual_ratings[0].rating, "Hold");
  assert.equal(analystsFlat.individual_ratings[0].target_prior, 140);
  assert.equal(analystsFlat.individual_ratings[1].rating, undefined);
  assert.equal(analystsFlat.individual_ratings[1].target_prior, null);

  // Insiders: primary & fallback fields
  const insiders = normalizeInsiderFlowResponse(
    {
      symbol: "AAPL",
      summary: {
        signal_badge: "HEAVY INSIDER SELLING",
        signal_tone: "negative",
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
          code: "S",
          shares: 3500,
          value_usd: 855699,
          url: "https://www.sec.gov/Archives/edgar/data/1",
        },
        {
          filing_date: "2026-12-20",
          insider: "  ",
          action: "Purchase",
          value_usd: Number.NaN,
        },
      ],
    },
    "AAPL"
  );
  assert.equal(insiders.available, true);
  assert.equal(insiders.signal_tone, "negative");
  assert.equal(insiders.open_market_sell_usd_90d, 76469953);
  assert.equal(insiders.transactions[0].insider, "Newstead Jennifer");
  assert.equal(insiders.transactions[0].shares, 3500);
  assert.equal(insiders.transactions[1].date, "2026-12-20");
  assert.equal(insiders.transactions[1].insider, undefined);
  assert.equal(insiders.transactions[1].value_usd, null);

  const insidersEmpty = normalizeInsiderFlowResponse({ net_signal: "QUIET" }, "nvda");
  assert.equal(insidersEmpty.symbol, "NVDA");
  assert.equal(insidersEmpty.available, false);
  assert.equal(insidersEmpty.net_signal, "QUIET");
  assert.equal(insidersEmpty.open_market_buy_usd_90d, null);

  // Psychology report: primary schema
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
      payoff_ratio: 2.4,
      realized_net_pnl: 150,
      unrealized_net_pnl: 40,
      total_net_pnl: 190,
      disposition_hold_ratio: 0.5,
      avg_loser_hold_days: 2,
      avg_winner_hold_days: 4,
      avg_mfe_capture_pct: 72,
      avg_mae_pct: -3.2,
      zero_churn_hold_pnl: 110,
      churn_alpha_vs_hold_usd: 40,
      market_enriched_trades: 1,
      total_fees_paid: 1.5,
      total_dividends_usd: 12,
    },
    bias_cards: [
      {
        id: "disposition_effect",
        title: "Disposition Effect",
        severity: "healthy",
        score_0_to_100: 85,
        headline_metric: "Losers 0.0d vs Winners 9.0d",
        evidence: "Winners held longer than losers.",
        estimated_dollar_impact: 0,
        coaching_rule: "Keep trailing stops.",
      },
    ],
    monthly_activity: [
      { month: "2026-10", trades: 2, buys: 1, sells: 1, net_pnl: 150, win_rate_pct: 100 },
    ],
    recommended_guardrails: ["Maintain pre-trade thesis notes."],
  });
  assert.equal(coach.grade, "A+");
  assert.equal(coach.avg_mfe_capture_pct, 72);
  assert.equal(coach.churn_alpha_vs_hold_usd, 40);
  assert.equal(coach.market_enriched_trades, 1);
  assert.equal(coach.biases[0].score, 85);
  assert.equal(coach.biases[0].guardrail, "Keep trailing stops.");
  assert.equal(coach.monthly_calendar[0].win_rate_pct, 100);

  // Psychology report: legacy/flat schema aliases + empty defaults
  const coachLegacy = normalizePsychologyReport({
    discipline_score: 72,
    grade: "B",
    archetype: "Momentum Trader",
    summary: "Legacy summary string",
    total_fills: 4,
    closed_round_trips: 2,
    win_rate_pct: 50,
    profit_factor: 1.4,
    payoff_ratio: 1.4,
    realized_pnl_usd: 80,
    unrealized_pnl_usd: -10,
    total_net_pnl_usd: 70,
    disposition_hold_ratio: 1.2,
    avg_loser_hold_days: 6,
    avg_winner_hold_days: 5,
    total_fees_usd: 4,
    total_dividends_usd: 0,
    biases: [
      { title: "Overtrading", score: 62, headline: "High churn", detail: "12 fills/week", estimated_leak_usd: 45, guardrail: "Cap daily trades" },
      {},
    ],
    monthly_calendar: [{ month: "2026-09", trades: 4, realized_pnl_usd: 80 }],
    guardrails: ["Wait 15m after open", ""],
  });
  assert.equal(coachLegacy.grade, "B");
  assert.equal(coachLegacy.archetype, "Momentum Trader");
  assert.equal(coachLegacy.summary, "Legacy summary string");
  assert.equal(coachLegacy.realized_pnl_usd, 80);
  assert.equal(coachLegacy.biases[0].id, "bias_0");
  assert.equal(coachLegacy.biases[0].severity, "watch");
  assert.equal(coachLegacy.biases[0].guardrail, "Cap daily trades");
  assert.equal(coachLegacy.biases[1].score, 50);
  assert.equal(coachLegacy.monthly_calendar[0].realized_pnl_usd, 80);
  assert.equal(coachLegacy.monthly_calendar[0].win_rate_pct, null);
  assert.deepEqual(coachLegacy.guardrails, ["Wait 15m after open"]);

  const coachEmpty = normalizePsychologyReport({});
  assert.equal(coachEmpty.discipline_score, 0);
  assert.equal(coachEmpty.grade, "—");
  assert.equal(coachEmpty.disposition_hold_ratio, 1);
  assert.equal(coachEmpty.avg_mfe_capture_pct, null);
  assert.equal(coachEmpty.avg_mae_pct, null);
  assert.deepEqual(coachEmpty.biases, []);
  assert.deepEqual(coachEmpty.monthly_calendar, []);
  assert.deepEqual(coachEmpty.guardrails, []);
});

test("liveTickerMath resolves all market sessions, asset classes, and formats tick clocks safely", () => {
  assert.equal(REGULAR_POLL_MS, 8_000);
  assert.equal(EXTENDED_POLL_MS, 15_000);

  assert.equal(isCryptoTicker("BTC-USD"), true);
  assert.equal(isCryptoTicker(" eth-usdt "), true);
  assert.equal(isCryptoTicker("SOL-USDC"), true);
  assert.equal(isCryptoTicker("NVDA"), false);

  assert.equal(isMutualFundTicker("FXAIX"), true);
  assert.equal(isMutualFundTicker(" vfiax "), true);
  assert.equal(isMutualFundTicker("AAPL"), false);
  assert.equal(isMutualFundTicker("SPXX"), false);
  assert.equal(isMutualFundTicker("GOOGL"), false);

  assert.equal(resolveMobilePollMs("", "REG_MKT"), null);
  assert.equal(resolveMobilePollMs("STRESS-2008", "REG_MKT"), null);
  assert.equal(resolveMobilePollMs("FXAIX", "REG_MKT"), null);
  assert.equal(resolveMobilePollMs("NVDA", "REG_MKT"), REGULAR_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", "open"), REGULAR_POLL_MS);
  assert.equal(resolveMobilePollMs("BTC-USD", "LIVE_24_7"), REGULAR_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", "PRE_MKT"), EXTENDED_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", "POST_MKT"), EXTENDED_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", "PREMARKET_EXT"), EXTENDED_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", "AFTER_POST"), EXTENDED_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", "CLOSED"), null);
  assert.equal(resolveMobilePollMs("NVDA", "UNKNOWN_STATE"), EXTENDED_POLL_MS);
  assert.equal(resolveMobilePollMs("NVDA", null), EXTENDED_POLL_MS);

  // formatMobileTickClock
  assert.equal(formatMobileTickClock(undefined), "");
  assert.equal(formatMobileTickClock(null), "");
  assert.equal(formatMobileTickClock(""), "");
  assert.equal(formatMobileTickClock("not-a-timestamp"), "");

  const sampleIso = "2026-10-15T14:05:09Z";
  const d = new Date(sampleIso);
  const expectedClock = [
    String(d.getHours()).padStart(2, "0"),
    String(d.getMinutes()).padStart(2, "0"),
    String(d.getSeconds()).padStart(2, "0"),
  ].join(":");
  assert.equal(formatMobileTickClock(sampleIso), expectedClock);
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
