import assert from "node:assert/strict";
import test from "node:test";
import { TRANSLATIONS, tr } from "../src/i18n/translations.ts";
import {
  clamp,
  fmtCompactUsd,
  fmtMultiple,
  fmtPct,
  fmtPrice,
  fmtSignedUsd,
  fmtUsd,
} from "../src/utils/format.ts";

test("formatting utilities handle negative compact USD, NaN, and precision cleanly", () => {
  assert.equal(fmtCompactUsd(2_450_000_000_000), "$2.45T");
  assert.equal(fmtCompactUsd(-42_500_000), "-$42.5M");
  assert.equal(fmtCompactUsd(Number.NaN), "—");
  assert.equal(fmtPrice(1234.5), "$1,234.50");
  assert.equal(fmtPrice(0.0523), "$0.0523");
  assert.equal(fmtUsd(-12.3), "-$12.30");
  assert.equal(fmtSignedUsd(120.5), "+$120.50");
  assert.equal(fmtSignedUsd(-120.5), "-$120.50");
  assert.equal(fmtPct(3.456), "+3.46%");
  assert.equal(fmtPct(-1.2), "-1.20%");
  assert.equal(fmtMultiple(24.56), "24.6x");
  assert.equal(fmtMultiple(-5), "—");
  assert.equal(clamp(150, 0, 100), 100);
});

test("EN and ZH translation dictionaries have 100% key parity and zero emojis", () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const zhKeys = Object.keys(TRANSLATIONS.zh).sort();
  assert.deepEqual(enKeys, zhKeys);

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  for (const k of enKeys) {
    const enVal = tr("en", k);
    const zhVal = tr("zh", k);
    assert.ok(enVal.length > 0, `Empty EN translation for ${k}`);
    assert.ok(zhVal.length > 0, `Empty ZH translation for ${k}`);
    assert.equal(emojiRe.test(enVal), false, `Emoji found in EN key ${k}`);
    assert.equal(emojiRe.test(zhVal), false, `Emoji found in ZH key ${k}`);
  }
});
