import assert from "node:assert/strict";
import test from "node:test";
import { TRANSLATIONS, tr } from "../src/i18n/translations.ts";
import { DARK_PALETTE, DONUT_COLORS, LIGHT_PALETTE, RADII } from "../src/theme/tokens.ts";
import {
  clamp,
  fmtCompactCount,
  fmtCompactUsd,
  fmtDateShort,
  fmtDaysUntil,
  fmtMultiple,
  fmtPct,
  fmtPrice,
  fmtProfitFactor,
  fmtSignedUsd,
  fmtTimeShort,
  fmtUsd,
  safeNum,
} from "../src/utils/format.ts";

function hexToRelativeLuminance(hex) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const lumA = hexToRelativeLuminance(hexA);
  const lumB = hexToRelativeLuminance(hexB);
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

test("clamp and safeNum enforce numeric bounds and reject NaN/Infinity/non-numeric inputs", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(25, 0, 10), 10);

  assert.equal(safeNum(42.5), 42.5);
  assert.equal(safeNum(0), 0);
  assert.equal(safeNum(" 123.45 "), 123.45);
  assert.equal(safeNum(""), null);
  assert.equal(safeNum("   "), null);
  assert.equal(safeNum("abc"), null);
  assert.equal(safeNum(Number.NaN), null);
  assert.equal(safeNum(Number.POSITIVE_INFINITY), null);
  assert.equal(safeNum(Number.NEGATIVE_INFINITY), null);
  assert.equal(safeNum(null), null);
  assert.equal(safeNum(undefined), null);
  assert.equal(safeNum({}), null);
});

test("formatting utilities handle all magnitude tiers, signs, prefixes, and invalid edge values", () => {
  // fmtPrice precision tiers: >=1000 (2dp), >=1 (2dp), >=0.01 (4dp), <0.01 (6dp)
  assert.equal(fmtPrice(1234.567), "$1,234.57");
  assert.equal(fmtPrice(123.456), "$123.46");
  assert.equal(fmtPrice(0.12345), "$0.1235");
  assert.equal(fmtPrice(0.0004567), "$0.000457");
  assert.equal(fmtPrice(42.5, ""), "42.50");
  assert.equal(fmtPrice(42.5, "C$"), "C$42.50");
  assert.equal(fmtPrice(null), "—");
  assert.equal(fmtPrice(Number.NaN), "—");
  assert.equal(fmtPrice(Number.POSITIVE_INFINITY), "—");

  // fmtUsd & fmtSignedUsd
  assert.equal(fmtUsd(1234.5), "$1,234.50");
  assert.equal(fmtUsd(-98.1), "-$98.10");
  assert.equal(fmtUsd(0), "$0.00");
  assert.equal(fmtUsd(undefined), "—");

  assert.equal(fmtSignedUsd(50), "+$50.00");
  assert.equal(fmtSignedUsd(-12.5), "-$12.50");
  assert.equal(fmtSignedUsd(0), "$0.00");
  assert.equal(fmtSignedUsd(Number.NaN), "—");

  // fmtCompactUsd across T / B / M / K / base
  assert.equal(fmtCompactUsd(3_250_000_000_000), "$3.25T");
  assert.equal(fmtCompactUsd(2_450_000_000), "$2.45B");
  assert.equal(fmtCompactUsd(-15_200_000), "-$15.20M");
  assert.equal(fmtCompactUsd(12_340), "$12.3K");
  assert.equal(fmtCompactUsd(-425.5), "-$425.50");
  assert.equal(fmtCompactUsd(Number.NEGATIVE_INFINITY), "—");

  // fmtCompactCount across B / M / K / integer / non-positive guards
  assert.equal(fmtCompactCount(1_500_000_000), "1.50B");
  assert.equal(fmtCompactCount(45_200_000), "45.20M");
  assert.equal(fmtCompactCount(8_460), "8.5K");
  assert.equal(fmtCompactCount(420.4), "420");
  assert.equal(fmtCompactCount(0), "—");
  assert.equal(fmtCompactCount(-10), "—");
  assert.equal(fmtCompactCount(null), "—");

  // fmtPct, fmtMultiple, fmtProfitFactor
  assert.equal(fmtPct(12.345), "+12.35%");
  assert.equal(fmtPct(12.345, 1, false), "12.3%");
  assert.equal(fmtPct(0), "0.00%");
  assert.equal(fmtPct(-4.2), "-4.20%");
  assert.equal(fmtPct("bad"), "—");

  assert.equal(fmtMultiple(24.5), "24.50x");
  assert.equal(fmtMultiple(18.25, "%"), "18.25%");
  assert.equal(fmtMultiple(null), "—");

  assert.equal(fmtProfitFactor(99), "∞");
  assert.equal(fmtProfitFactor(90), "∞");
  assert.equal(fmtProfitFactor(1.85), "1.85x");
  assert.equal(fmtProfitFactor(undefined), "—");
});

test("date and time formatters handle Unix sec/ms, locales, invalid inputs, and 45-day catalyst window", () => {
  assert.equal(fmtTimeShort(undefined), "");
  assert.equal(fmtTimeShort("not-a-date"), "");
  assert.ok(fmtTimeShort("2026-10-15T14:30:00Z", "en").length >= 4);
  assert.ok(fmtTimeShort(Date.UTC(2026, 9, 15, 14, 30, 0), "zh").length >= 4);

  assert.equal(fmtDateShort(undefined), "—");
  assert.equal(fmtDateShort("2026-10-15T12:00:00Z", "zh"), "2026/10/15");
  assert.match(fmtDateShort("2026-10-15T12:00:00Z", "en"), /Oct/);
  // Unix seconds vs milliseconds
  assert.equal(fmtDateShort(Math.floor(Date.UTC(2026, 9, 15, 12, 0, 0) / 1000), "zh"), "2026/10/15");
  assert.equal(fmtDateShort(Date.UTC(2026, 9, 15, 12, 0, 0), "zh"), "2026/10/15");
  assert.equal(fmtDateShort("invalid-date-value", "en"), "invalid-da");

  // fmtDaysUntil relative to Date.now()
  assert.equal(fmtDaysUntil(null), null);
  assert.equal(fmtDaysUntil(""), null);
  assert.equal(fmtDaysUntil("not-a-date"), null);

  const inFiveDays = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const days = fmtDaysUntil(`${inFiveDays} (AMC)`);
  assert.ok(days !== null && days >= 4 && days <= 6);

  const pastDate = new Date(Date.now() - 3 * 86_400_000).toISOString();
  assert.equal(fmtDaysUntil(pastDate), null);

  const farFuture = new Date(Date.now() + 60 * 86_400_000).toISOString();
  assert.equal(fmtDaysUntil(farFuture), null);
});

test("EN and ZH translation dictionaries have 100% key parity, English fallback, zero emojis, and zero vendor jargon", () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const zhKeys = Object.keys(TRANSLATIONS.zh).sort();
  assert.deepEqual(enKeys, zhKeys, "EN and ZH translation keys must match 1:1");
  assert.ok(enKeys.length >= 160);

  // Unknown runtime language code degrades cleanly to English
  assert.equal(tr("fr", "tabPulse"), TRANSLATIONS.en.tabPulse);

  const emojiRe = /\p{Extended_Pictographic}/u;
  const jargonRe = /(Supabase|Postgres|Cloudflare|RLS|edge tier|边缘免费)/i;
  for (const k of enKeys) {
    assert.ok(tr("en", k).length > 0, `Empty EN string for ${k}`);
    assert.ok(tr("zh", k).length > 0, `Empty ZH string for ${k}`);
    assert.equal(emojiRe.test(tr("en", k)), false, `Emoji in EN:${k}`);
    assert.equal(emojiRe.test(tr("zh", k)), false, `Emoji in ZH:${k}`);
    assert.equal(jargonRe.test(tr("en", k)), false, `Vendor jargon in EN:${k}`);
    assert.equal(jargonRe.test(tr("zh", k)), false, `Vendor jargon in ZH:${k}`);
  }
});

test("theme tokens define complete Dark/Light palettes meeting WCAG AA (>= 4.5:1) contrast, RADII, and DONUT_COLORS", () => {
  assert.equal(DARK_PALETTE.mode, "dark");
  assert.equal(LIGHT_PALETTE.mode, "light");
  assert.deepEqual(Object.keys(DARK_PALETTE).sort(), Object.keys(LIGHT_PALETTE).sort());

  // Verify WCAG AA (>= 4.5:1) contrast for all foreground typography & semantic colors
  for (const palette of [DARK_PALETTE, LIGHT_PALETTE]) {
    for (const bg of [palette.bgCanvas, palette.bgSurface]) {
      for (const fgKey of [
        "textPrimary",
        "textSecondary",
        "textMuted",
        "accent",
        "positive",
        "negative",
        "warning",
      ]) {
        const ratio = contrastRatio(palette[fgKey], bg);
        assert.ok(
          ratio >= 4.5,
          `${palette.mode} ${fgKey} (${palette[fgKey]}) on ${bg} contrast ${ratio.toFixed(2)} < 4.5`
        );
      }
    }
    const accentBtnContrast = contrastRatio(palette.accentText, palette.accent);
    assert.ok(
      accentBtnContrast >= 4.5,
      `${palette.mode} accentText on accent contrast ${accentBtnContrast.toFixed(2)} < 4.5`
    );
  }

  assert.ok(RADII.xs < RADII.sm && RADII.sm < RADII.md && RADII.md < RADII.lg);
  assert.ok(RADII.lg < RADII.xl && RADII.xl < RADII.pill);

  assert.equal(DONUT_COLORS.length, 8);
  assert.equal(new Set(DONUT_COLORS).size, 8);
  for (const hex of DONUT_COLORS) {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
  }
});
