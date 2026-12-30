import assert from "node:assert/strict";
import test from "node:test";
import {
  MarketApiError,
  analyzeTradingPsychology,
  clearMarketCache,
  fetchAnalystTargets,
  fetchCandles,
  fetchInsiderFlow,
  fetchInvestorDossier,
  fetchLiveQuote,
  fetchLiveUniverse,
  fetchMarketPulse,
  fetchOnDemandAiBrief,
  fetchSectorTrends,
  fetchWatchlistQuotes,
  fetchXbrlFinancials,
  lockInviteSessionServer,
  searchLiveSymbols,
  setActiveInviteToken,
  setInviteExpiredHandler,
  verifyInviteCodeServer,
} from "../src/services/apiClient.ts";

function makeResponse(body, { status = 200, headers = {} } = {}) {
  const headerMap = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  const textBody =
    typeof body === "string" ? body : body === undefined ? "" : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headerMap.get(String(name).toLowerCase()) ?? null;
      },
    },
    async text() {
      return textBody;
    },
  };
}

function withMockFetch(handler, fn) {
  const origFetch = globalThis.fetch;
  clearMarketCache();
  setActiveInviteToken(null);
  setInviteExpiredHandler(null);
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = origFetch;
      clearMarketCache();
      setActiveInviteToken(null);
      setInviteExpiredHandler(null);
    });
}

test("MarketApiError stores status, code, retryAfterSec, and inherits Error", () => {
  const defaultErr = new MarketApiError("Upstream failure", 502);
  assert.ok(defaultErr instanceof Error);
  assert.equal(defaultErr.name, "MarketApiError");
  assert.equal(defaultErr.message, "Upstream failure");
  assert.equal(defaultErr.status, 502);
  assert.equal(defaultErr.code, "http_error");
  assert.equal(defaultErr.retryAfterSec, undefined);

  const rlErr = new MarketApiError("RATE_LIMITED:45", 429, "rate_limited", 45);
  assert.equal(rlErr.status, 429);
  assert.equal(rlErr.code, "rate_limited");
  assert.equal(rlErr.retryAfterSec, 45);
});

test("invite token sanitization, X-Oxide-Invite-Token attachment, and 401 invite_required callback", async () => {
  const seenHeaders = [];
  let expiredCalls = 0;

  await withMockFetch(
    async (_url, init) => {
      seenHeaders.push({ ...(init?.headers || {}) });
      if (seenHeaders.length === 1) {
        return makeResponse({ symbol: "NVDA", available: true, last: 145.5 });
      }
      if (seenHeaders.length === 2) {
        return makeResponse({ error: "invite_required" }, { status: 401 });
      }
      if (seenHeaders.length === 3) {
        return makeResponse({ error: "other_auth_error" }, { status: 401 });
      }
      return makeResponse({ symbol: "AAPL", available: true, last: 225 });
    },
    async () => {
      // CRLF and tab characters must be stripped before sending as header
      setActiveInviteToken("  test-token-123\r\n\t ");
      setInviteExpiredHandler(() => {
        expiredCalls += 1;
      });

      const quote = await fetchLiveQuote(" nvda ");
      assert.equal(quote.symbol, "NVDA");
      assert.equal(seenHeaders[0]["X-Oxide-Invite-Token"], "test-token-123");
      assert.equal(seenHeaders[0].Accept, "application/json");
      assert.equal("Content-Type" in seenHeaders[0], false);

      // 401 with invite_required invokes expired handler and throws invite_required
      await assert.rejects(
        () => fetchLiveQuote("NVDA"),
        (err) =>
          err instanceof MarketApiError &&
          err.status === 401 &&
          err.code === "invite_required" &&
          err.message === "INVITE_REQUIRED"
      );
      assert.equal(expiredCalls, 1);

      // 401 with another error code does NOT trigger expired handler
      await assert.rejects(
        () => fetchLiveQuote("NVDA"),
        (err) =>
          err instanceof MarketApiError &&
          err.status === 401 &&
          err.code === "http_error" &&
          err.message === "other_auth_error"
      );
      assert.equal(expiredCalls, 1);

      // Clearing token omits X-Oxide-Invite-Token header
      setActiveInviteToken("  \r\n  ");
      await fetchLiveQuote("AAPL");
      assert.equal("X-Oxide-Invite-Token" in seenHeaders[3], false);
    }
  );
});

test("verifyInviteCodeServer handles empty, valid invite_token/token, 401, 429, and network failures", async () => {
  const calls = [];
  let mode = "invite_token";

  await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      if (mode === "invite_token") {
        return makeResponse({ unlocked: true, invite_token: "srv-tok-001" });
      }
      if (mode === "alt_token") {
        return makeResponse({ unlocked: true, token: "srv-tok-002" });
      }
      if (mode === "rejected_200") {
        return makeResponse({ unlocked: false, error: "expired_code" });
      }
      if (mode === "unauthorized") {
        return makeResponse({ error: "bad_code" }, { status: 401 });
      }
      if (mode === "rate_limited") {
        return makeResponse({ error: "slow_down" }, { status: 429, headers: { "Retry-After": "42" } });
      }
      if (mode === "rate_limited_low") {
        return makeResponse({ error: "slow_down" }, { status: 429, headers: { "Retry-After": "2" } });
      }
      if (mode === "network_fail") {
        throw new TypeError("Failed to fetch");
      }
      return makeResponse({ symbol: "SPY", available: true, last: 590 });
    },
    async () => {
      const emptyRes = await verifyInviteCodeServer("   ");
      assert.deepEqual(emptyRes, { unlocked: false, error: "empty" });
      assert.equal(calls.length, 0);

      mode = "invite_token";
      const ok1 = await verifyInviteCodeServer("  test-code-123  ");
      assert.deepEqual(ok1, { unlocked: true, inviteToken: "srv-tok-001", error: undefined });
      assert.equal(calls[0].init.method, "POST");
      assert.equal(calls[0].init.headers["Content-Type"], "application/json");
      assert.deepEqual(JSON.parse(calls[0].init.body), { code: "test-code-123" });

      // Subsequent request carries the newly activated token
      mode = "quote";
      await fetchLiveQuote("SPY");
      assert.equal(calls[1].init.headers["X-Oxide-Invite-Token"], "srv-tok-001");

      mode = "alt_token";
      const ok2 = await verifyInviteCodeServer("test-code-456");
      assert.deepEqual(ok2, { unlocked: true, inviteToken: "srv-tok-002", error: undefined });

      mode = "rejected_200";
      const rej = await verifyInviteCodeServer("test-code-old");
      assert.deepEqual(rej, { unlocked: false, inviteToken: undefined, error: "expired_code" });

      mode = "unauthorized";
      const bad = await verifyInviteCodeServer("test-code-wrong");
      assert.deepEqual(bad, { unlocked: false, error: "invalid_invite_code" });

      mode = "rate_limited";
      const rl = await verifyInviteCodeServer("test-code-rl");
      assert.deepEqual(rl, { unlocked: false, error: "rate_limited", retryAfterSec: 42 });

      mode = "rate_limited_low";
      const rlMin = await verifyInviteCodeServer("test-code-rl2");
      assert.deepEqual(rlMin, { unlocked: false, error: "rate_limited", retryAfterSec: 5 });

      mode = "network_fail";
      const net = await verifyInviteCodeServer("test-code-net");
      assert.deepEqual(net, { unlocked: false, error: "network_error" });
    }
  );
});

test("lockInviteSessionServer posts to /api/invite/lock and swallows failures cleanly", async () => {
  const calls = [];
  let fail = false;

  await withMockFetch(
    async (url, init) => {
      calls.push({ url, method: init?.method });
      if (fail) throw new Error("offline");
      return makeResponse("", { status: 200 });
    },
    async () => {
      await lockInviteSessionServer();
      assert.equal(calls.length, 1);
      assert.ok(calls[0].url.endsWith("/api/invite/lock"));
      assert.equal(calls[0].method, "POST");

      fail = true;
      await assert.doesNotReject(() => lockInviteSessionServer());
      assert.equal(calls.length, 2);
    }
  );
});

test("fetchJsonWithTimeout handles HTTP errors, malformed JSON, empty bodies, default 429 retry, and abort timeout", async () => {
  let scenario = "invalid_json";

  await withMockFetch(
    async (_url, init) => {
      if (scenario === "invalid_json") {
        return makeResponse("<html>502 Bad Gateway</html>", { status: 502 });
      }
      if (scenario === "message_error") {
        return makeResponse({ message: "Ticker delisted" }, { status: 404 });
      }
      if (scenario === "bare_http_error") {
        return makeResponse({}, { status: 500 });
      }
      if (scenario === "default_429") {
        return makeResponse({ error: "too_many" }, { status: 429 });
      }
      if (scenario === "empty_200") {
        return makeResponse("", { status: 200 });
      }
      if (scenario === "timeout") {
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => {
            const abortErr = new Error("The operation was aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
          });
        });
      }
      return makeResponse({});
    },
    async () => {
      scenario = "invalid_json";
      await assert.rejects(
        () => fetchLiveQuote("NVDA"),
        (err) =>
          err instanceof MarketApiError &&
          err.status === 502 &&
          err.code === "invalid_response" &&
          err.message === "INVALID_JSON_RESPONSE"
      );

      scenario = "message_error";
      await assert.rejects(
        () => fetchLiveQuote("DELIST"),
        (err) =>
          err instanceof MarketApiError &&
          err.status === 404 &&
          err.code === "http_error" &&
          err.message === "Ticker delisted"
      );

      scenario = "bare_http_error";
      await assert.rejects(
        () => fetchLiveQuote("ERR500"),
        (err) =>
          err instanceof MarketApiError &&
          err.status === 500 &&
          err.code === "http_error" &&
          err.message === "HTTP 500"
      );

      scenario = "default_429";
      await assert.rejects(
        () => fetchLiveQuote("RATE"),
        (err) =>
          err instanceof MarketApiError &&
          err.status === 429 &&
          err.code === "rate_limited" &&
          err.retryAfterSec === 30
      );

      scenario = "empty_200";
      const emptyPayload = await fetchLiveQuote("EMPTY");
      assert.deepEqual(emptyPayload, {});

      // Trigger real AbortController timeout callback quickly by clamping timer delay
      scenario = "timeout";
      const origSetTimeout = globalThis.setTimeout;
      globalThis.setTimeout = (cb, _ms, ...args) => origSetTimeout(cb, 15, ...args);
      try {
        await assert.rejects(
          () => fetchLiveQuote("SLOW"),
          (err) => err instanceof Error && err.name === "AbortError"
        );
      } finally {
        globalThis.setTimeout = origSetTimeout;
      }
    }
  );
});

test("cachedRequest enforces TTL hits, in-flight deduplication, force refresh, stale fallback, and clearMarketCache", async () => {
  let fetchCount = 0;
  let shouldFail = false;
  let releasePending;

  await withMockFetch(
    async () => {
      fetchCount += 1;
      if (shouldFail) {
        return makeResponse({ error: "temporary_outage" }, { status: 503 });
      }
      if (fetchCount === 1) {
        return new Promise((resolve) => {
          releasePending = () =>
            resolve(
              makeResponse({
                fetched_at: "2026-10-15T15:00:00Z",
                market_status: "REG_MKT",
                yield_curve: [],
                benchmarks: [],
                sectors: [],
              })
            );
        });
      }
      return makeResponse({
        fetched_at: `2026-10-15T15:0${fetchCount}:00Z`,
        market_status: "POST_MKT",
        yield_curve: [],
        benchmarks: [],
        sectors: [],
      });
    },
    async () => {
      // 1. Concurrent callers deduplicate into a single in-flight fetch
      const p1 = fetchMarketPulse();
      const p2 = fetchMarketPulse();
      assert.equal(fetchCount, 1);
      releasePending();
      const [r1, r2] = await Promise.all([p1, p2]);
      assert.deepEqual(r1, r2);
      assert.equal(r1.market_status, "REG_MKT");

      // 2. Subsequent call within TTL returns cached result without calling fetch
      const r3 = await fetchMarketPulse();
      assert.equal(fetchCount, 1);
      assert.equal(r3.fetched_at, "2026-10-15T15:00:00Z");

      // 3. Force refresh bypasses cache and updates entry
      const r4 = await fetchMarketPulse(true);
      assert.equal(fetchCount, 2);
      assert.equal(r4.market_status, "POST_MKT");

      // 4. Stale-on-error fallback: failed forced refresh returns existing cached payload
      shouldFail = true;
      const r5 = await fetchMarketPulse(true);
      assert.equal(fetchCount, 3);
      assert.equal(r5.fetched_at, r4.fetched_at);

      // 5. After clearMarketCache(), error on cold cache rethrows
      clearMarketCache();
      await assert.rejects(
        () => fetchMarketPulse(),
        (err) => err instanceof MarketApiError && err.status === 503
      );
      assert.equal(fetchCount, 4);
    }
  );
});

test("fetchSectorTrends, fetchLiveUniverse, and searchLiveSymbols hit expected Edge routes", async () => {
  const urls = [];
  let searchShape = "results";

  await withMockFetch(
    async (url) => {
      urls.push(url);
      if (url.includes("/api/sector-trends")) {
        return makeResponse({
          fetched_at: "2026-10-15T16:00:00Z",
          count: 1,
          horizons: ["1d", "5d", "ytd"],
          trends: {
            XLK: {
              symbol: "XLK",
              name: "Technology",
              last: 230,
              ret_1d: 1.1,
              ret_3d: 2.0,
              ret_5d: 3.2,
              ret_30d: 6.4,
              ret_90d: 11.5,
              ret_ytd: 18.2,
            },
          },
        });
      }
      if (url.includes("action=universe")) {
        return makeResponse({
          default_watchlist: ["NVDA", "AAPL"],
          instruments: [{ symbol: "NVDA", name: "NVIDIA Corp" }],
        });
      }
      if (url.includes("action=search")) {
        if (searchShape === "results") {
          return makeResponse({ results: [{ symbol: "MSFT", name: "Microsoft Corp" }] });
        }
        if (searchShape === "instruments") {
          return makeResponse({ instruments: [{ symbol: "AAPL", name: "Apple Inc" }] });
        }
        return makeResponse({});
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
    async () => {
      const sectors = await fetchSectorTrends();
      assert.equal(sectors.count, 1);
      assert.equal(sectors.trends.XLK.name, "Technology");
      // Cached second call
      await fetchSectorTrends();
      assert.equal(urls.filter((u) => u.includes("/api/sector-trends")).length, 1);

      const uni = await fetchLiveUniverse();
      assert.deepEqual(uni.default_watchlist, ["NVDA", "AAPL"]);
      assert.equal(uni.instruments.length, 1);

      assert.deepEqual(await searchLiveSymbols("   "), []);

      searchShape = "results";
      const s1 = await searchLiveSymbols(" msft ");
      assert.equal(s1[0].symbol, "MSFT");

      searchShape = "instruments";
      const s2 = await searchLiveSymbols("aapl");
      assert.equal(s2[0].symbol, "AAPL");

      searchShape = "empty";
      assert.deepEqual(await searchLiveSymbols("zzzz"), []);
    }
  );
});

test("fetchWatchlistQuotes sanitizes/caps 25 symbols and normalizes array, object, and empty responses", async () => {
  const bodies = [];
  let responseMode = "array";

  await withMockFetch(
    async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      if (responseMode === "array") {
        return makeResponse({
          fetched_at: "2026-10-15T16:00:00Z",
          market_status: "REG_MKT",
          quotes: [
            { symbol: "nvda", last: 140, change_pct: 2.5 },
            { last: 99, change_pct: 0 }, // missing symbol skipped
          ],
        });
      }
      if (responseMode === "object") {
        return makeResponse({
          fetched_at: "2026-10-15T16:01:00Z",
          market_status: "POST_MKT",
          quotes: {
            aapl: { last: 225, change_pct: -0.4 },
            msft: { symbol: "msft", last: 430, change_pct: 1.1 },
          },
        });
      }
      return makeResponse({});
    },
    async () => {
      const empty = await fetchWatchlistQuotes(["", "   "]);
      assert.deepEqual(empty, { quotes: {} });
      assert.equal(bodies.length, 0);

      // 30 symbols with duplicates & lowercase -> deduped and capped at 25
      const rawSyms = [
        " nvda ",
        "NVDA",
        ...Array.from({ length: 28 }, (_, i) => `sym${i}`),
      ];
      responseMode = "array";
      const r1 = await fetchWatchlistQuotes(rawSyms, false);
      assert.equal(bodies[0].symbols.length, 25);
      assert.equal(bodies[0].symbols[0], "NVDA");
      assert.equal(bodies[0].include_sparklines, false);
      assert.equal(r1.quotes.NVDA.last, 140);
      assert.equal(Object.keys(r1.quotes).length, 1);

      responseMode = "object";
      const r2 = await fetchWatchlistQuotes(["aapl", "msft"], true);
      assert.equal(bodies[1].include_sparklines, true);
      assert.equal(r2.quotes.AAPL.symbol, "AAPL");
      assert.equal(r2.quotes.MSFT.symbol, "MSFT");
      assert.equal(r2.quotes.MSFT.last, 430);

      responseMode = "missing";
      const r3 = await fetchWatchlistQuotes(["SPY"], true, true);
      assert.deepEqual(r3.quotes, {});
    }
  );
});

test("fetchCandles, fetchInvestorDossier, fetchXbrlFinancials, fetchAnalystTargets, and fetchInsiderFlow", async () => {
  const calls = [];

  await withMockFetch(
    async (url, init) => {
      calls.push({ url, method: init?.method || "GET", body: init?.body ? JSON.parse(init.body) : null });
      if (url.includes("/api/candles")) {
        if (url.includes("symbol=EMPTY")) {
          return makeResponse({ symbol: "EMPTY" });
        }
        return makeResponse({
          symbol: "NVDA",
          candles: [{ timestamp: 1700000000, open: 100, high: 105, low: 98, close: 104, volume: 1000 }],
        });
      }
      if (url.includes("/api/investor/dossier")) {
        return makeResponse({
          symbol: "AAPL",
          last_price: 225.4,
          candles: [{ timestamp: 1700000000, open: 220, high: 226, low: 219, close: 225.4, volume: 5000 }],
        });
      }
      if (url.includes("action=xbrl_financials")) {
        return makeResponse({
          available: true,
          annual: [{ period: "2025", revenue: 390e9, net_income: 95e9, free_cash_flow: 102e9 }],
          quarterly: [],
        });
      }
      if (url.includes("action=analyst_targets")) {
        return makeResponse({
          available: true,
          consensus: "Strong Buy",
          price_targets: { average: 260, median: 265, high: 300, low: 210, count: 35 },
          individual_ratings: [],
        });
      }
      if (url.includes("action=insider_flow")) {
        return makeResponse({
          summary: { signal_badge: "NEUTRAL", open_market_buy_usd_90d: 100_000 },
          transactions: [{ transaction_date: "2026-10-01", owner_name: "Jane Doe", value_usd: 100_000 }],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
    async () => {
      const c1 = await fetchCandles(" nvda ");
      assert.equal(c1.symbol, "NVDA");
      assert.equal(c1.candles.length, 1);
      assert.ok(calls[0].url.includes("timeframe=1d"));
      assert.ok(calls[0].url.includes("limit=2000"));

      const cEmpty = await fetchCandles("empty", "1wk", 500);
      assert.equal(cEmpty.symbol, "EMPTY");
      assert.deepEqual(cEmpty.candles, []);

      const dossier = await fetchInvestorDossier(" aapl ");
      assert.equal(dossier.symbol, "AAPL");
      const dossierCall = calls.find((c) => c.url.includes("/api/investor/dossier"));
      assert.equal(dossierCall.method, "POST");
      assert.deepEqual(dossierCall.body, { symbol: "AAPL", limit: 12_000 });

      const xbrl = await fetchXbrlFinancials(" aapl ");
      assert.equal(xbrl.symbol, "AAPL");
      assert.equal(xbrl.available, true);
      assert.equal(xbrl.annual[0].revenue_usd, 390e9);

      const analysts = await fetchAnalystTargets(" msft ");
      assert.equal(analysts.symbol, "MSFT");
      assert.equal(analysts.target_average, 260);
      assert.equal(analysts.consensus_rating, "Strong Buy");

      const insiders = await fetchInsiderFlow(" nvda ");
      assert.equal(insiders.symbol, "NVDA");
      assert.equal(insiders.available, true);
      assert.equal(insiders.transactions[0].insider, "Jane Doe");
    }
  );
});

test("analyzeTradingPsychology normalizes lot_method, market_series, journal_entries, and response", async () => {
  const bodies = [];

  await withMockFetch(
    async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      return makeResponse({
        discipline_score: 88,
        discipline_grade: "A",
        trader_archetype: "Patient Compounder",
        headline_diagnosis: "Strong process adherence.",
        summary: {
          total_fills: 2,
          closed_round_trips: 1,
          win_rate_pct: 100,
          profit_factor: 4.5,
          realized_net_pnl: 320,
          market_enriched_trades: 1,
        },
        bias_cards: [],
        monthly_activity: [],
        recommended_guardrails: ["Respect stop-loss levels."],
      });
    },
    async () => {
      const sampleFill = {
        broker: "Wealthsimple",
        account_label: "TFSA",
        symbol: "NVDA",
        side: "buy",
        quantity: 5,
        price: 120,
        fee: 0,
        currency: "USD",
        executed_at: "2026-10-01T16:00:00Z",
      };

      const acbReport = await analyzeTradingPsychology({
        fills: [sampleFill],
        lot_method: "acb",
      });
      assert.equal(acbReport.discipline_score, 88);
      assert.equal(acbReport.grade, "A");
      assert.deepEqual(bodies[0].lot_method, "acb");
      assert.deepEqual(bodies[0].market_series, {});
      assert.deepEqual(bodies[0].journal_entries, []);

      await analyzeTradingPsychology({
        fills: [sampleFill],
        lot_method: "fifo",
        market_series: {
          NVDA: [{ timestamp: 1700000000, open: 120, high: 125, low: 119, close: 124, volume: 1000 }],
        },
        journal_entries: [{ date: "2026-10-01", note: "Planned pullback entry" }],
      });
      assert.equal(bodies[1].lot_method, "fifo");
      assert.equal(bodies[1].market_series.NVDA.length, 1);
      assert.equal(bodies[1].journal_entries.length, 1);
    }
  );
});

test("fetchOnDemandAiBrief maps scopes, sanitizes X-Oxide-AI-Key, and normalizes all response variants", async () => {
  const requests = [];
  let respIdx = 0;
  const responses = [
    {
      headline: "NVDA Momentum Intact",
      executive_summary: "Strong AI data-center revenue visibility.",
      stance_badge: "Constructive",
      stance_tone: "positive",
      key_drivers: ["Data center growth", "High gross margin"],
      risk_watchpoints: ["Export controls"],
      action_plan: "Scale on pullbacks toward 20D support.",
      citations: [
        { label: "Fwd P/E", value: "32.4x" },
        { label: "Incomplete", value: "" },
        { label: "", value: "Ignored" },
      ],
      model: "gemini-2.5-flash",
    },
    {
      summary: "Maintain trade sizing discipline.",
      bullets: ["Avoid chasing gap-ups"],
      error: "partial_context",
    },
    {
      headline: 123,
      summary: null,
      bullets: "not-an-array",
      risk_watchpoints: null,
      citations: "not-an-array",
    },
  ];

  await withMockFetch(
    async (_url, init) => {
      requests.push({ headers: { ...(init?.headers || {}) }, body: JSON.parse(init.body) });
      return makeResponse(responses[respIdx++]);
    },
    async () => {
      const r1 = await fetchOnDemandAiBrief(
        "investor",
        "NVDA",
        { last_price: 140 },
        "en",
        "  test-gemini-key-001\r\n "
      );
      assert.equal(requests[0].headers["X-Oxide-AI-Key"], "test-gemini-key-001");
      assert.equal(requests[0].body.scope, "investor");
      assert.equal(requests[0].body.lang, "en");
      assert.equal(r1.headline, "NVDA Momentum Intact");
      assert.equal(r1.summary, "Strong AI data-center revenue visibility.");
      assert.equal(r1.stance_badge, "Constructive");
      assert.equal(r1.stance_tone, "positive");
      assert.deepEqual(r1.bullets, ["Data center growth", "High gross margin"]);
      assert.deepEqual(r1.risks, ["Export controls"]);
      assert.equal(r1.action_plan, "Scale on pullbacks toward 20D support.");
      assert.deepEqual(r1.citations, [{ label: "Fwd P/E", value: "32.4x" }]);
      assert.equal(r1.model, "gemini-2.5-flash");

      // Coach scope maps to "psychology" and omits X-Oxide-AI-Key when blank
      const r2 = await fetchOnDemandAiBrief("coach", "PORTFOLIO", { score: 85 }, "zh", "  \t ");
      assert.equal("X-Oxide-AI-Key" in requests[1].headers, false);
      assert.equal(requests[1].body.scope, "psychology");
      assert.equal(requests[1].body.lang, "zh");
      assert.equal(r2.summary, "Maintain trade sizing discipline.");
      assert.deepEqual(r2.bullets, ["Avoid chasing gap-ups"]);
      assert.deepEqual(r2.risks, []);
      assert.equal(r2.error, "partial_context");

      // Malformed / wrong-typed fields degrade gracefully to undefined / []
      const r3 = await fetchOnDemandAiBrief("investor", "AAPL", {}, "en");
      assert.equal(r3.headline, undefined);
      assert.equal(r3.summary, undefined);
      assert.deepEqual(r3.bullets, []);
      assert.deepEqual(r3.risks, []);
      assert.deepEqual(r3.citations, []);
    }
  );
});
