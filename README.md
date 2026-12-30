# OxideQuant Mobile — Quiet-Luxury iOS & Android Market Intelligence

<p align="center">
  <a href="https://github.com/zhifanl/oxide-quant-mobile/actions/workflows/ci.yml"><img src="https://github.com/zhifanl/oxide-quant-mobile/actions/workflows/ci.yml/badge.svg" alt="OxideQuant Mobile CI" /></a>
  <a href="https://github.com/zhifanl/oxide-quant-mobile/actions/workflows/pr-review-agent.yml"><img src="https://github.com/zhifanl/oxide-quant-mobile/actions/workflows/pr-review-agent.yml/badge.svg" alt="PR Review Agent" /></a>
  <img src="https://img.shields.io/badge/Expo_SDK-58-000020?logo=expo&logoColor=white" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/TypeScript-6.0_Strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/Shared_Backend-%240.00%2Fmo-10b981" alt="$0.00/mo Shared Backend" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" /></a>
  <a href="https://github.com/zhifanl/oxide-quant"><img src="https://img.shields.io/badge/Companion_Web-oxide--quant-38bdf8" alt="OxideQuant Web Companion" /></a>
</p>

<p align="center">
  <img src="./docs/assets/readme-hero.jpg" alt="OxideQuant Mobile iOS & Android Showcase" width="100%" />
</p>

<p align="center">
  <strong>Streamlined native iOS &amp; Android companion to <a href="https://github.com/zhifanl/oxide-quant">OxideQuant Web</a></strong><br />
  4 Focused Tabs · Full IPO-to-Present Charts · Real-Time Cross-Device Sync · Behavioral Trade Coach · 100% Bilingual EN / 简体中文
</p>

---

## Design Philosophy — "Less is More" Parity with OxideQuant Web

Desktop quantitative terminals carry dense parameter rails and multi-window backtesters that overwhelm mobile screens. **OxideQuant Mobile** delivers full live analytical parity across the **4 high-frequency daily investor workflows**, while intentionally leaving desktop-heavy Quant Lab workflows on [OxideQuant Web](https://github.com/zhifanl/oxide-quant):

| Surface | Mobile Capability (Parity with Web) | Intentionally Left on Desktop Web |
| :--- | :--- | :--- |
| **1. Pulse** | Watchlist + SVG Sparklines + Pre/After-Hours + Earnings/Ex-Div catalysts, all 9 Benchmarks (VIX risk-inverted) & 10Y Treasury Yield / 10Y–2Y spread, Multi-Horizon Sector Rotation Heatmap (**1D · 3D · 5D · 30D · 90D · YTD** + Core 11 / Themes filter + Leader/Laggard bar) | Dense 45-day-lagged 13F tables on Home |
| **2. Research** | Live search across 10,000+ SEC securities, touch/pointer-scrub SVG Price/Volume/Support & Resistance chart (**1M · 3M · 6M · YTD · 1Y · 5Y · 10Y · MAX** full history), Composite Verdict & 52W visual range track, Technical Signal Guide (MACD/RSI/Volume + S/R alerts), Bull/Bear cards, lazy-loaded 10Y Annual/Quarterly XBRL bars + 5Y CAGR, Wall St Analyst consensus + Buy/Hold/Sell breakdown bar, 90D SEC Form 4 Insiders & News sentiment, On-Demand AI Brief | Stat-arb Pairs Z-Score, 10-Factor matrix, Quant Lab backtester |
| **3. Portfolio** | Chronological Adjusted Cost Basis (ACB) multi-lot aggregation (`Buy · Sell · DRIP`), Cost Basis + Unrealized P&L + Session Move KPIs, native SVG Allocation Donut (auto-consolidating >6 positions into Other), synced cloud ledger with always-accessible lot deletion | MCTR risk matrices, Pearson heatmaps, DRIP & Crisis sliders |
| **4. Coach** | **Read-first** synced Discipline Score Ring (`0–100`, Grade `A–F`), Canada ACB / US FIFO toggle, real historical OHLCV K-line enrichment (`market_series`) for FOMO/MAE/MFE/Panic/Zero-Churn Hold metrics, 6 Behavioral Bias Audits with evidence & rules, On-Demand AI Psychology Coach, 1-tap Emotion Tagging, Coach ↔ Portfolio sync bridges, and native CSV import (**Wealthsimple, Questrade, IBKR, Fidelity, Schwab, Robinhood, Webull, Coinbase**) with mandatory **Pre-Save Reconciliation Preview** | Multi-page printable tax ledger |
| **Account Sheet** | PKCE Google / GitHub / Email / Magic-Link / Password-Reset auth, Watchlist Manager, instant **EN / 简体中文** toggle, WCAG AA Obsidian Dark / Daylight Light themes, encrypted on-device Free Gemini Key, server-verified Invite Gate lock, and full 11-table synced data wipe | Redundant workspace preference pages |

---

## Cross-Repo Architecture (`$0.00/mo` Shared Backend)

`oxide-quant-mobile` and [`oxide-quant`](https://github.com/zhifanl/oxide-quant) share the exact same **Cloudflare Edge Rust-WASM Worker** and **Supabase Postgres RLS schema** — watchlists, tax lots, and imported broker trades sync live across iPhone, Android, and desktop web with identical 40-char SHA-256 trade deduplication.

```mermaid
flowchart LR
  Mobile["OxideQuant Mobile\n(iOS · Android · Web\nExpo SDK 58 + TypeScript 6)"]
  Web["OxideQuant Web\n(zhifanl/oxide-quant\nSPA + Rust-WASM)"]
  Edge["Cloudflare Edge Worker\n(oxide-quant.zhifanli2000.workers.dev/api/*\nRust-WASM + Live Feeds + Invite HMAC)"]
  DB["Supabase Auth + Postgres RLS\n(user_preferences · user_watchlists\nportfolio_lots · synced_trades)"]

  Mobile -->|"HTTPS JSON + X-Oxide-Invite-Token"| Edge
  Web -->|"HTTPS JSON + Signed Cookie"| Edge
  Mobile -->|"PKCE + UTF-8 Chunked SecureStore"| DB
  Web -->|"PKCE + RLS Sync"| DB
```

### Security & Native Craft Highlights
- **Zero hardcoded picks & zero plaintext secrets:** Watchlist defaults, ticker search, sector heatmaps, financials, analyst targets, and news are 100% live; invitation passphrases are verified server-side and never bundled in source.
- **Crash-safe UTF-8 Chunked SecureStore (`src/utils/chunkedStorage.ts`):** Splits large JWT sessions strictly under iOS Keychain / Android Keystore's 2,048-byte UTF-8 limit using write-before-delete serialized queues and `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`.
- **Cross-account isolation:** Signing out wipes local holdings, trades, watchlists, and API cache so shared devices never leak across accounts.
- **Store-ready hardening (`app.json`):** Declares iOS Privacy Manifest (`NSPrivacyTracking: false`, `UserDefaults` `CA92.1`), `ITSAppUsesNonExemptEncryption: false`, `android.allowBackup: false`, and `expo-secure-store` `configureAndroidBackup: true`.
- **Zero emojis & bespoke visuals:** 100% custom geometric SVG icons paired with custom Nano Banana artwork (`assets/icon.png`, `assets/invite-hero.jpg`, `assets/coach-banner.jpg`).

---

## Quick Start

### 1. Run Locally for `$0.00` (Expo Go / Simulator / Emulator / Web)

```bash
git clone https://github.com/zhifanl/oxide-quant-mobile.git
cd oxide-quant-mobile
npm install

# Scan QR code on iPhone or Android via Expo Go ($0.00)
npm start

# Or launch directly on simulator / emulator / web preview
npm run ios
npm run android
npm run web
```

> **Optional Self-Hosted Overrides:** Copy [`.env.example`](./.env.example) to `.env.local` if pointing at your own Cloudflare Worker or Supabase project.

### 2. Native OAuth Redirect Checklist (Supabase Dashboard)
To enable 1-click Google, GitHub, Magic Link, and Password Reset deep links back into iOS/Android, verify these URIs are listed under **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs** (kept in sync in [`oxide-quant/supabase/config.toml`](https://github.com/zhifanl/oxide-quant/blob/main/supabase/config.toml)):
- `oxidequant://auth/callback`
- `oxidequant://**`
- `exp://**`
- `http://localhost:8081/**`

### 3. Native iOS / Android Builds (EAS Build)
`eas.json` ships ready-to-use `development`, `preview` (Android APK), and `production` profiles:

```bash
npx eas-cli@latest build --platform ios --profile preview
npx eas-cli@latest build --platform android --profile preview
```

---

## Automated Validation & Quality Gates

Every push and pull request runs two automated GitHub Actions workflows ([`ci.yml`](./.github/workflows/ci.yml) and [`pr-review-agent.yml`](./.github/workflows/pr-review-agent.yml)) enforcing [`AGENTS.md`](./AGENTS.md):

| Command | Gate | What It Verifies |
| :--- | :--- | :--- |
| `npm run typecheck` | TypeScript 6 Strict | `tsc --noEmit` across `app/` and `src/` with zero `as any` or `@ts-ignore` |
| `npm test` | Node Unit Test Suites | Broker CSV SHA-256 parity, chronological ACB portfolio math, calendar chart slicing, UTF-8 chunked SecureStore shrinking cleanup, Supabase row mappers, Edge normalizers, and EN/ZH i18n parity |
| `npm run review:agent` | 10-Point `AGENTS.md` Gate | Zero emojis, zero secrets/passphrases, zero UI vendor jargon, Expo SDK 58 `File.text()` compliance, cross-repo Supabase & Edge API parity, `app.json` security metadata, zero unused i18n keys, and 7 visual assets |
| `npx expo export --platform web --output-dir dist` | Metro Bundle Check | Proves Expo Router routes, TypeScript modules, and Nano Banana assets compile cleanly |

---

## Open-Source Licenses & Attribution

Released under the [MIT License](./LICENSE). Built with [Expo](https://expo.dev), [React Native](https://reactnative.dev), [`react-native-svg`](https://github.com/software-mansion/react-native-svg), and [`@supabase/supabase-js`](https://github.com/supabase/supabase-js).

> **Disclaimer:** OxideQuant Mobile provides quantitative analytics, market telemetry, and behavioral trade diagnostics for informational and educational purposes only. It does not provide personalized investment, legal, or tax advice.
