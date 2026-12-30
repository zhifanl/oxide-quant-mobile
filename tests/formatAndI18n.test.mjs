import assert from "node:assert/strict";
import test from "node:test";
import { TRANSLATIONS, tr } from "../src/i18n/translations.ts";
import {
  fmtCompactUsd,
  fmtDateShort,
  fmtMultiple,
  fmtPct,
  fmtPrice,
  fmtProfitFactor,
  fmtSignedUsd,
} from "../src/utils/format.ts";

test("formatting utilities handle negative compact USD, profit factor infinity, and locale dates", () => {
  assert.equal(fmtCompactUsd(2_450_000_000), "$2.45B");
  assert.equal(fmtCompactUsd(-15_200_000), "-$15.20M");
  assert.equal(fmtPrice(123.456), "$123.46");
  assert.equal(fmtPrice(null), "—");
  assert.equal(fmtPct(12.345), "+12.35%");
  assert.equal(fmtPct(-4.2), "-4.20%");
  assert.equal(fmtSignedUsd(50), "+$50.00");
  assert.equal(fmtSignedUsd(-12.5), "-$12.50");
  assert.equal(fmtMultiple(24.5), "24.50x");
  assert.equal(fmtProfitFactor(99), "∞");
  assert.equal(fmtProfitFactor(1.85), "1.85x");
  assert.equal(fmtDateShort("2026-10-15T12:00:00Z", "zh"), "2026/10/15");
  assert.match(fmtDateShort("2026-10-15T12:00:00Z", "en"), /Oct/);
});

test("EN and ZH translation dictionaries have 100% key parity, zero emojis, and zero vendor jargon", () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const zhKeys = Object.keys(TRANSLATIONS.zh).sort();
  assert.deepEqual(enKeys, zhKeys, "EN and ZH translation keys must match 1:1");
  assert.ok(enKeys.length >= 160);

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
