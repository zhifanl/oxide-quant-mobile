# OxideQuant Mobile — Agent Architecture & Cross-Repo Sync Guide (`AGENTS.md`)

This document defines the non-negotiable architectural invariants, security guardrails, UX standards, and **cross-repo sync contract** between **`zhifanl/oxide-quant-mobile`** (this Expo iOS/Android/Web app) and **`zhifanl/oxide-quant`** (Web frontend, Rust-WASM engine, Cloudflare Edge Worker, and Supabase Postgres migrations).

---

## 1. Repository Layout & Routing

- **Routes (`app/`):** Expo Router file-based routing — NEVER move routes into `src/app/`.
  - `app/_layout.tsx` — SafeArea + `AppProvider` + conditional `InviteGateModal` gating (tabs never mount while locked, except `/auth/callback`).
  - `app/auth/callback.tsx` — Single-flight PKCE `code` exchange and email `token_hash` OTP verifier.
  - `app/(tabs)/_layout.tsx` — 4-tab bottom bar (`Pulse · Research · Portfolio · Coach`) with edge-to-edge safe-area insets and `TopHeader`.
  - `app/(tabs)/index.tsx` — Market Pulse (Watchlist + sparklines + extended hours + catalysts, all 9 benchmarks + 10Y yield, 6-horizon Sector Rotation Heatmap).
  - `app/(tabs)/research.tsx` — Ticker Research (full IPO-to-present `MAX` SVG chart, Verdict + 52W range, Technical Signal Guide, Bull/Bear cards, lazy-loaded 10Y XBRL Financials, Wall St Analysts, 90D Form 4 Insiders & News, On-Demand AI Brief).
  - `app/(tabs)/portfolio.tsx` — Chronological ACB Portfolio (synced holdings, cost basis, allocation donut, Buy/Sell/DRIP lots).
  - `app/(tabs)/coach.tsx` — Behavioral Trade Coach (read-first Discipline Ring, real historical K-line enrichment `market_series`, 6 bias audits, Coach AI Brief, emotion tagging, Coach ↔ Portfolio bridges, native CSV importer with mandatory reconciliation preview).
- **Shared Modules (`src/`):** `components/`, `config/`, `i18n/`, `services/`, `store/`, `theme/`, `utils/`.
- **Required Expo Peer Dependencies (`package.json`):** Keep `expo-constants`, `react-native-screens`, `@expo/metro-runtime`, `react-dom`, and `react-native-web` — required by Expo Router and Metro Web export.

---

## 2. Cross-Repo Sync Contract (`zhifanl/oxide-quant` ↔ `zhifanl/oxide-quant-mobile`)

Both repositories share a single **`$0.00/mo` Cloudflare Edge + Supabase Postgres** backend. Any schema, endpoint, or hash change MUST stay backward-compatible across both repos:

1. **Exact Supabase Table & Column Parity (`src/utils/cloudMappers.ts` ↔ `oxide-quant/supabase/migrations/`):**
   - `public.portfolio_lots`: Primary key `id uuid` (NEVER guard deletes with `typeof id === "number"`), cost column **`cost_basis_per_share`**, `symbol` (`1..16`), `notes` (`<= 240`).
   - `public.synced_trades`: Dedupe column **`dedupe_hash`** (`unique (user_id, dedupe_hash)`), account column **`account_label`** (`<= 64`), `emotion_tag` nullable (`null` for untagged fills, matching Web). Chunk upserts at `200` rows.
   - `public.user_watchlists`: Select/update active watchlist ordered by `is_active DESC, created_at DESC`.
   - `clearAllCloudAccountData`: Must wipe **all 11** user-owned RLS tables (`portfolio_lots`, `synced_trades`, `user_watchlists`, `price_alerts`, `investment_journal`, `saved_valuations`, `user_preferences`, `saved_strategies`, `saved_portfolios`, `paper_broker_accounts`, `user_tracked_institutions`).
2. **Cross-Device CSV Dedupe Hash Parity (`src/services/brokerCsv.ts` ↔ `oxide-quant/web/src/services/brokerImporter.js`):**
   - Both Web and Mobile compute the identical 40-char SHA-256 hex digest over `broker|account_label|executed_at|symbol|side|qty(6)|price(4)|fee(2)|currency#<occIndex>`. Importing the same broker statement on Web and Mobile must never create duplicate trades.
3. **Edge API & Server-Side Invite Auth Parity (`src/services/apiClient.ts` ↔ `oxide-quant/cloudflare/worker.mjs`):**
   - Mobile persists server-issued invite tokens in SecureStore and attaches **`X-Oxide-Invite-Token`** on every `/api/*` request. On `401 invite_required`, Mobile locks the Invite Gate cleanly.
   - `/api/psychology/analyze` MUST receive `{ fills, lot_method, market_series, journal_entries }` with live historical OHLCV bars fetched via `GET /api/candles`.
   - `/api/investor/dossier` requests full history (`limit: 12000`) to power `1M · 3M · 6M · YTD · 1Y · 5Y · 10Y · MAX` charting.
4. **OAuth Deep-Link Redirects (`oxide-quant/supabase/config.toml` + Supabase Dashboard):**
   - `oxidequant://auth/callback`, `oxidequant://**`, `exp://**`, and `http://localhost:8081/**` must stay allowlisted alongside the Web callback URLs.
5. **App Store Compliance (Apple Guideline 3.1.1):**
   - Keep iOS/Android strictly **sign-in only** for any membership entitlement synced from Web — never embed external Stripe checkout links or pricing paywalls inside the native binary.

---

## 3. Four-Domain PR Review Rubric (Enforced in CI)

### A. Architecture, Expo SDK 58 APIs & Cross-Repo Parity
- Strict TypeScript (`tsc --noEmit` = 0 errors), zero `as any`, zero `@ts-ignore` / `@ts-expect-error`, zero `console.log` in `app/` or `src/`.
- Use modern Expo SDK 58 `expo-file-system` class API (`new File(uri).text()`) — NEVER call deprecated top-level `readAsStringAsync` / `writeAsStringAsync` (throws at runtime in SDK 58).
- Honor mobile **"Less is More"**: do not add desktop Quant Lab backtesters, MCTR matrices, DRIP/Crisis sliders, or redundant Ideas feeds.

### B. Security, PKCE Auth & Secure Storage
- Zero hardcoded private keys, service tokens (`service_role`, `sb_secret_`, `cfut_`, `AIza`, `GOCSPX`), or plaintext invite passphrases anywhere in `app/`, `src/`, or `tests/`.
- PKCE `exchangeAuthCodeOnce` must remain single-flight keyed by code with Web double-exchange fallback.
- `ChunkedSecureStorage` must remain UTF-8 byte-bounded (`<= 1800` UTF-8 bytes per chunk), serialized per key, write-before-delete, and bound to `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`.
- Clear local financial state (`lots`, `syncedTrades`, `coachReport`, `watchlist`, `AsyncStorage`, cache) on `signOut()` so shared devices never leak across accounts.
- External links must validate `https:` via `safeHttpsUrl` and open with `WebBrowser.openBrowserAsync`.
- `app.json` must preserve `ios.infoPlist.ITSAppUsesNonExemptEncryption: false`, `ios.privacyManifests`, `android.allowBackup: false`, and `expo-secure-store` `configureAndroidBackup: true`.

### C. Quiet-Luxury UX, Accessibility & 100% Bilingual (`EN / 简体中文`)
- Strictly **zero Unicode emojis** (`\p{Extended_Pictographic}`) across all source files.
- Strictly **zero internal vendor/infrastructure jargon** (`Supabase`, `Postgres`, `Cloudflare`, `RLS`, `edge tier`, `边缘免费`) in user-visible UI strings.
- 100% key parity between `TRANSLATIONS.en` and `TRANSLATIONS.zh` with zero unused keys and zero untranslated UI chrome.
- Maintain WCAG AA (`>= 4.5:1`) contrast across both Obsidian Dark and Daylight Light themes, paired flex rows for 2-column grids (never fragile `48.6%` wrap math), `KeyboardAvoidingView` on all input modals, and tactile haptics on key controls.

### D. `$0.00/mo` Free-Tier Discipline
- In-flight request deduplication + TTL caching in `apiClient.ts`; lazy-load Research sub-tabs (`Financials`, `Analysts`, `Insiders`); on-demand AI Briefs only (never auto-fire AI on page load).
- Zero hardcoded stock/ETF/fund picks — always fetch dynamically from live Edge endpoints.

---

## 4. Required Pre-Merge Verification Commands

```bash
CI=1 npx expo install --check
npm run typecheck
npm run test:coverage   # Enforces >= 90% lines & functions via c8
npm run review:agent
npx expo config --type public --json > /dev/null
npx expo export --platform web --output-dir dist
```
