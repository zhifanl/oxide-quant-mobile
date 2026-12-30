import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_CACHE_ENTRIES,
  classifyInstitutionPaletteKey,
  clearEntityIconCaches,
  extractCryptoBase,
  extractInstitutionMonogram,
  getCachedIconUrl,
  getInstitutionIconSpec,
  getTickerIconSpec,
  isCryptoTicker,
  isIconUrlFailed,
  isNonLogoSymbol,
  normalizeLogoSymbol,
  rememberFailedIconUrl,
  rememberResolvedIconUrl,
  resolveIconCandidates,
  sanitizeDomain,
} from "../src/utils/entityIcons.ts";

test("isCryptoTicker and extractCryptoBase handle dashed pairs, stablecoins, and edge inputs", () => {
  assert.equal(isCryptoTicker("BTC-USD"), true);
  assert.equal(isCryptoTicker(" eth-usdt "), true);
  assert.equal(isCryptoTicker("SOL-USDC"), true);
  assert.equal(isCryptoTicker("DOGEUSDT"), true);
  assert.equal(isCryptoTicker("AVAXUSDC"), true);
  assert.equal(isCryptoTicker("USDT"), false);
  assert.equal(isCryptoTicker("USDC"), false);
  assert.equal(isCryptoTicker("AAPL"), false);
  assert.equal(isCryptoTicker(""), false);
  assert.equal(isCryptoTicker(null), false);

  assert.equal(extractCryptoBase("BTC-USD"), "BTC");
  assert.equal(extractCryptoBase("eth-usdt"), "ETH");
  assert.equal(extractCryptoBase("SOL-USDC"), "SOL");
  assert.equal(extractCryptoBase("DOGEUSDT"), "DOGE");
  assert.equal(extractCryptoBase("LINKUSDC"), "LINK");
  assert.equal(extractCryptoBase("BTCUSD"), "BTC");
  assert.equal(extractCryptoBase("SOL"), "SOL");
  assert.equal(extractCryptoBase(""), "");
  assert.equal(extractCryptoBase(undefined), "");
});

test("isNonLogoSymbol flags macro indexes, stress scenarios, yields, FX, and blanks", () => {
  assert.equal(isNonLogoSymbol(""), true);
  assert.equal(isNonLogoSymbol("   "), true);
  assert.equal(isNonLogoSymbol(null), true);
  assert.equal(isNonLogoSymbol("STRESS-2008"), true);
  assert.equal(isNonLogoSymbol("^GSPC"), true);
  assert.equal(isNonLogoSymbol(".VIX"), true);
  assert.equal(isNonLogoSymbol("@GC"), true);
  assert.equal(isNonLogoSymbol("EUR="), true);
  assert.equal(isNonLogoSymbol("GC=F"), true);
  assert.equal(isNonLogoSymbol("US10Y"), true);
  assert.equal(isNonLogoSymbol("US3M"), true);

  assert.equal(isNonLogoSymbol("AAPL"), false);
  assert.equal(isNonLogoSymbol("BRK.B"), false);
  assert.equal(isNonLogoSymbol("SPY"), false);
  assert.equal(isNonLogoSymbol("VFIAX"), false);
});

test("normalizeLogoSymbol converts US share-class dots while preserving international suffixes", () => {
  assert.equal(normalizeLogoSymbol("BRK.B"), "BRK-B");
  assert.equal(normalizeLogoSymbol("brk.a"), "BRK-A");
  assert.equal(normalizeLogoSymbol("BF.B"), "BF-B");
  assert.equal(normalizeLogoSymbol("GOOG.C"), "GOOG-C");

  // International exchange suffixes MUST be preserved
  assert.equal(normalizeLogoSymbol("SHOP.TO"), "SHOP.TO");
  assert.equal(normalizeLogoSymbol("ABC.V"), "ABC.V");
  assert.equal(normalizeLogoSymbol("VOD.L"), "VOD.L");
  assert.equal(normalizeLogoSymbol("0700.HK"), "0700.HK");
  assert.equal(normalizeLogoSymbol("7203.T"), "7203.T");
  assert.equal(normalizeLogoSymbol("  msft  "), "MSFT");
  assert.equal(normalizeLogoSymbol(""), "");
  assert.equal(normalizeLogoSymbol(null), "");
});

test("extractInstitutionMonogram strips corporate stop words and handles single/empty names", () => {
  assert.equal(extractInstitutionMonogram("The Vanguard Group, Inc."), "VA");
  assert.equal(extractInstitutionMonogram("Point Bridge Capital Management LLC"), "PB");
  assert.equal(extractInstitutionMonogram("Northern Star Asset Advisors LP"), "NS");
  assert.equal(extractInstitutionMonogram("Summit Holdings Investment Fund Partners"), "SU");
  assert.equal(extractInstitutionMonogram("A B Capital LLC"), "AB");
  assert.equal(extractInstitutionMonogram("Capital Management Trust"), "CM");
  assert.equal(extractInstitutionMonogram("   "), "IF");
  assert.equal(extractInstitutionMonogram("!!!"), "IF");
  assert.equal(extractInstitutionMonogram(null), "IF");
});

test("classifyInstitutionPaletteKey maps all 8 semantic institution categories", () => {
  assert.equal(classifyInstitutionPaletteKey("Quantitative", "Alpha Lab"), "quant");
  assert.equal(classifyInstitutionPaletteKey("", "Systematic Market Maker LP"), "quant");
  assert.equal(classifyInstitutionPaletteKey("Public Pension", "State Retirement"), "pension");
  assert.equal(classifyInstitutionPaletteKey("University Endowment", "Trustees"), "endowment");
  assert.equal(classifyInstitutionPaletteKey("Commercial Bank", "Bancorp"), "bank");
  assert.equal(classifyInstitutionPaletteKey("Multi-Family Office", "Private Wealth"), "family");
  assert.equal(classifyInstitutionPaletteKey("Venture Growth", "Biotech Innovation"), "venture");
  assert.equal(classifyInstitutionPaletteKey("Long/Short Hedge", "Event-Driven Fund"), "hedge");
  assert.equal(classifyInstitutionPaletteKey("Core Index", "Generic Advisors"), "asset");
  assert.equal(classifyInstitutionPaletteKey(undefined, undefined), "asset");
});

test("sanitizeDomain normalizes URLs and rejects malformed/unsafe hosts", () => {
  assert.equal(sanitizeDomain("https://www.Example.com/about?ref=1#top"), "example.com");
  assert.equal(sanitizeDomain("http://ir.company-site.co.uk/filings"), "ir.company-site.co.uk");
  assert.equal(sanitizeDomain("sub.domain.io"), "sub.domain.io");
  assert.equal(sanitizeDomain(""), "");
  assert.equal(sanitizeDomain(null), "");
  assert.equal(sanitizeDomain("not-a-domain"), "");
  assert.equal(sanitizeDomain("bad..domain.com"), "");
  assert.equal(sanitizeDomain("javascript:alert(1)"), "");
  assert.equal(sanitizeDomain("a.b"), "");
});

test("getTickerIconSpec generates crypto, macro, equity, ETF, and mutual fund specs deterministically", () => {
  const btc = getTickerIconSpec("btc-usd");
  assert.equal(btc.kind, "crypto");
  assert.equal(btc.shape, "circle");
  assert.equal(btc.monogram, "BTC");
  assert.equal(btc.cacheKey, "t:BTC-USD");
  assert.deepEqual(btc.urls, [
    "https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/btc.png",
    "https://assets.coincap.io/assets/icons/btc@2x.png",
    "https://financialmodelingprep.com/image-stock/BTCUSD.png",
  ]);
  assert.ok(btc.palette.bg && btc.palette.fg && btc.palette.border);
  assert.ok(btc.lightPalette.bg && btc.lightPalette.fg && btc.lightPalette.border);

  // Crypto flagged via sector with malformed base falls back cleanly to empty URLs
  const weirdCrypto = getTickerIconSpec("X", "crypto_spot");
  assert.equal(weirdCrypto.kind, "crypto");
  assert.equal(weirdCrypto.shape, "circle");
  assert.deepEqual(weirdCrypto.urls, []);

  // Crypto with empty base fallback monogram
  const emptyCrypto = getTickerIconSpec("-USD");
  assert.equal(emptyCrypto.kind, "crypto");
  assert.equal(emptyCrypto.monogram, "CRY");
  assert.deepEqual(emptyCrypto.urls, []);

  // Macro / non-logo symbols return empty URLs and squircle macro spec
  const spx = getTickerIconSpec("^GSPC");
  assert.equal(spx.kind, "macro");
  assert.equal(spx.shape, "squircle");
  assert.equal(spx.monogram, "GSP");
  assert.deepEqual(spx.urls, []);

  const stress = getTickerIconSpec("STRESS-2008");
  assert.equal(stress.kind, "macro");
  assert.deepEqual(stress.urls, []);

  const emptyMacro = getTickerIconSpec("^");
  assert.equal(emptyMacro.monogram, "IDX");

  const emptyTicker = getTickerIconSpec();
  assert.equal(emptyTicker.kind, "macro");
  assert.equal(emptyTicker.monogram, "IDX");
  assert.deepEqual(emptyTicker.urls, []);

  // Share-class equity normalization
  const brk = getTickerIconSpec("BRK.B");
  assert.equal(brk.kind, "equity");
  assert.equal(brk.shape, "squircle");
  assert.equal(brk.monogram, "BRK");
  assert.deepEqual(brk.urls, [
    "https://financialmodelingprep.com/image-stock/BRK-B.png",
    "https://assets.parqet.com/logos/symbol/BRK-B?format=png",
  ]);

  // ETF & Mutual Fund classification
  const etf = getTickerIconSpec("XLK", "passive_etf");
  assert.equal(etf.kind, "etf");
  assert.equal(etf.shape, "squircle");
  assert.equal(etf.urls.length, 2);

  const bondEtf = getTickerIconSpec("TLT", "fixed_income_commodity");
  assert.equal(bondEtf.kind, "etf");

  const mf = getTickerIconSpec("VFIAX");
  assert.equal(mf.kind, "fund");
  assert.equal(mf.monogram, "VFI");
  assert.equal(mf.urls.length, 2);

  const explicitMf = getTickerIconSpec("FUND1", "mutual_fund");
  assert.equal(explicitMf.kind, "fund");

  // Equity with disallowed CDN chars falls back cleanly with no URLs
  const weirdEq = getTickerIconSpec("FOO$BAR");
  assert.equal(weirdEq.kind, "equity");
  assert.deepEqual(weirdEq.urls, []);

  const punctuationOnly = getTickerIconSpec("---");
  assert.equal(punctuationOnly.monogram, "EQ");

  // Determinism check
  assert.deepEqual(getTickerIconSpec("NVDA"), getTickerIconSpec("nvda"));
});

test("getInstitutionIconSpec supports live SEC ticker, domain favicon, snake_case aliases, and fallbacks", () => {
  const full = getInstitutionIconSpec({
    cik: "0001067983",
    name: "Pacific Ridge Insurance Holdings",
    categoryLabel: "Insurance & Bank",
    ticker: "BRK.B",
    websiteDomain: "https://www.pacificridge.com/investors",
  });
  assert.equal(full.cacheKey, "i:0001067983");
  assert.equal(full.kind, "institution");
  assert.equal(full.shape, "shield");
  assert.equal(full.categoryKey, "bank");
  assert.equal(full.monogram, "PR");
  assert.deepEqual(full.urls, [
    "https://financialmodelingprep.com/image-stock/BRK-B.png",
    "https://assets.parqet.com/logos/symbol/BRK-B?format=png",
    "https://icons.duckduckgo.com/ip3/pacificridge.com.ico",
  ]);

  // Snake_case compatibility + domain-only fallback
  const snake = getInstitutionIconSpec({
    institution_name: "Summit Quant Advisors LP",
    institution_category: "Quantitative",
    website_domain: "summitquant.io",
  });
  assert.equal(snake.cacheKey, "i:SUMMIT QUANT ADVISORS LP");
  assert.equal(snake.categoryKey, "quant");
  assert.equal(snake.monogram, "SQ");
  assert.deepEqual(snake.urls, ["https://icons.duckduckgo.com/ip3/summitquant.io.ico"]);

  // Empty/default input
  const emptyInst = getInstitutionIconSpec();
  assert.equal(emptyInst.cacheKey, "i:INST");
  assert.equal(emptyInst.kind, "institution");
  assert.equal(emptyInst.shape, "shield");
  assert.equal(emptyInst.categoryKey, "asset");
  assert.equal(emptyInst.monogram, "IF");
  assert.deepEqual(emptyInst.urls, []);

  // Non-logo ticker on institution is ignored
  const nonLogoInst = getInstitutionIconSpec({ name: "Macro Desk", ticker: "^GSPC" });
  assert.deepEqual(nonLogoInst.urls, []);
});

test("bounded in-memory caches remember resolved/failed URLs, filter candidates, and evict at MAX_CACHE_ENTRIES", () => {
  clearEntityIconCaches();

  const spec = getTickerIconSpec("AAPL");
  assert.equal(getCachedIconUrl(spec.cacheKey), null);
  assert.equal(getCachedIconUrl(""), null);
  assert.equal(isIconUrlFailed(""), false);

  // Blank calls are no-ops
  rememberResolvedIconUrl("", "https://example.com/a.png");
  rememberResolvedIconUrl(spec.cacheKey, "");
  rememberFailedIconUrl("");
  assert.equal(getCachedIconUrl(spec.cacheKey), null);

  // Candidate resolution prioritizes working cached URL and skips failed URLs
  const [fmpUrl, parqetUrl] = spec.urls;
  assert.deepEqual(resolveIconCandidates(spec), [fmpUrl, parqetUrl]);

  rememberFailedIconUrl(fmpUrl);
  assert.equal(isIconUrlFailed(fmpUrl), true);
  assert.deepEqual(resolveIconCandidates(spec), [parqetUrl]);

  rememberResolvedIconUrl(spec.cacheKey, parqetUrl);
  assert.equal(getCachedIconUrl(spec.cacheKey), parqetUrl);
  assert.deepEqual(resolveIconCandidates(spec), [parqetUrl]);

  // If the resolved URL later fails, getCachedIconUrl returns null and candidate list empties
  rememberFailedIconUrl(parqetUrl);
  assert.equal(getCachedIconUrl(spec.cacheKey), null);
  assert.deepEqual(resolveIconCandidates(spec), []);

  // Re-remembering a previously failed URL clears it from failed set
  rememberResolvedIconUrl(spec.cacheKey, fmpUrl);
  assert.equal(isIconUrlFailed(fmpUrl), false);
  assert.equal(getCachedIconUrl(spec.cacheKey), fmpUrl);
  assert.deepEqual(resolveIconCandidates(spec), [fmpUrl]);

  // Verify bounded eviction at MAX_CACHE_ENTRIES (500) for both resolved and failed caches
  clearEntityIconCaches();
  for (let i = 0; i < MAX_CACHE_ENTRIES + 25; i++) {
    rememberResolvedIconUrl(`t:SYM${i}`, `https://cdn.example.com/${i}.png`);
    rememberFailedIconUrl(`https://bad.example.com/${i}.png`);
  }
  // Oldest entries (0..24) evicted; newest entries retained
  assert.equal(getCachedIconUrl("t:SYM0"), null);
  assert.equal(getCachedIconUrl(`t:SYM${MAX_CACHE_ENTRIES + 24}`), `https://cdn.example.com/${MAX_CACHE_ENTRIES + 24}.png`);
  assert.equal(isIconUrlFailed("https://bad.example.com/0.png"), false);
  assert.equal(isIconUrlFailed(`https://bad.example.com/${MAX_CACHE_ENTRIES + 24}.png`), true);

  clearEntityIconCaches();
  assert.equal(getCachedIconUrl(`t:SYM${MAX_CACHE_ENTRIES + 24}`), null);
  assert.equal(isIconUrlFailed(`https://bad.example.com/${MAX_CACHE_ENTRIES + 24}.png`), false);
});
