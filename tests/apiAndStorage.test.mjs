import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildApiUrl, chunkSecretString } from "../src/utils/network.ts";
import {
  normalizeAnalystTargetsResponse,
  normalizeInsiderFlowResponse,
  normalizePsychologyReport,
  normalizeXbrlResponse,
} from "../src/utils/normalizers.ts";

test("buildApiUrl constructs clean Cloudflare Edge API paths", () => {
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

test("chunkSecretString splits large JWT payloads under 2048-byte native SecureStore limit", () => {
  const bigJwt = "a".repeat(5123);
  const parts = chunkSecretString(bigJwt, 1800);
  assert.equal(parts.length, 3);
  assert.ok(parts.every((p) => p.length <= 1800));
  assert.equal(parts.join(""), bigJwt);
});

test("live Edge API normalizers match Cloudflare Worker JSON contracts", () => {
  const xbrl = normalizeXbrlResponse(
    {
      symbol: "AAPL",
      available: true,
      annual: [{ period: "2025", revenue: 400e9, net_income: 100e9, free_cash_flow: 110e9 }],
    },
    "AAPL"
  );
  assert.equal(xbrl.available, true);
  assert.equal(xbrl.annual[0].fiscal_year, "2025");
  assert.equal(xbrl.annual[0].revenue_usd, 400e9);

  const analysts = normalizeAnalystTargetsResponse(
    {
      symbol: "AAPL",
      available: true,
      consensus: "Buy",
      price_targets: { average: 350.33, median: 360, high: 425, low: 250, count: 38 },
      individual_ratings: [{ firm: "J.P. Morgan", rating_new: "Buy", pt_now: 355, date: "2026-12-21" }],
    },
    "AAPL"
  );
  assert.equal(analysts.consensus_rating, "Buy");
  assert.equal(analysts.target_average, 350.33);
  assert.equal(analysts.individual_ratings[0].target_new, 355);

  const insiders = normalizeInsiderFlowResponse(
    {
      symbol: "AAPL",
      summary: { signal_badge: "HEAVY INSIDER SELLING", net_flow_usd_90d: -76469953 },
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
  assert.equal(insiders.transactions[0].insider, "Newstead Jennifer");
  assert.equal(insiders.transactions[0].action, "Open-Market Sale");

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
  assert.equal(coach.closed_round_trips, 1);
  assert.equal(coach.biases[0].score, 85);
  assert.equal(coach.monthly_calendar[0].realized_pnl_usd, 150);
  assert.equal(coach.guardrails.length, 1);
});

test("source tree contains zero plaintext invite passphrases or secret keys", () => {
  const roots = ["app", "src"];
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) files.push(full);
    }
  }
  roots.forEach(walk);
  assert.ok(files.length >= 15);
  for (const f of files) {
    const content = fs.readFileSync(f, "utf8");
    assert.equal(
      content.includes("oxidequant#1"),
      false,
      `Plaintext invite code must never be bundled in ${f}`
    );
    assert.equal(
      /service_role|sb_secret_|cfut_/i.test(content),
      false,
      `Secret token pattern found in ${f}`
    );
  }
});
