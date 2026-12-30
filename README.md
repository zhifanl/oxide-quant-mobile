# OxideQuant Mobile — Quiet-Luxury iOS & Android Market Intelligence

<p align="center">
  <img src="./docs/assets/readme-hero.jpg" alt="OxideQuant Mobile iOS & Android Showcase" width="100%" />
</p>

<p align="center">
  <strong>Streamlined native iOS &amp; Android companion to <a href="https://github.com/zhifanl/oxide-quant">OxideQuant</a></strong><br />
  Built with Expo (React Native + Expo Router + TypeScript) · 4 Focused Tabs · Bilingual EN / 简体中文 · <code>$0.00/mo</code> Shared Edge &amp; Sync Backend
</p>

---

## Design Philosophy — "Less is More"

Desktop quantitative terminals carry dozens of dense parameter rails and multi-window backtesters that overwhelm small screens. **OxideQuant Mobile** deliberately cuts desktop bloat (no Quant Lab backtester, no MCTR matrices, no redundant Ideas feed) and focuses on the **4 high-frequency daily investor workflows**:

| Tab | Purpose | What's Included | Intentionally Omitted |
| :--- | :--- | :--- | :--- |
| **1. Pulse** | 15-second morning scan | Live Watchlist + SVG Sparklines, Benchmarks & 10Y Treasury Yield strip, Multi-Horizon Sector Rotation Heatmap (`1D · 5D · 30D · YTD`) | Dense macro tables, 45-day-lagged 13F tables on Home |
| **2. Research** | Instant ticker deep dive | Live search across 10,000+ SEC equities/ETFs/funds/crypto, touch-scrub native SVG Price/Volume/S&R chart (`1M–5Y`), lazy-loaded 10Y XBRL bars, Wall St Analyst Targets, Form 4 Insiders & News, on-demand AI Brief | Stat-arb Pairs Z-Score, duplicated 10-Factor matrices |
| **3. Portfolio** | Holdings & P&L at a glance | Cross-device synced Holdings, Cost Basis, Unrealized P&L & Session Move with quote timestamps, native SVG Allocation Donut, quick Add/Remove Tax Lot | MCTR risk tables, Pearson correlation heatmaps, DRIP & Crisis sliders |
| **4. Coach** | Signature behavioral edge | **Read-first** synced Discipline Score Ring (`0–100`, Grade `A–F`), Canada ACB / US FIFO toggle, 6 Behavioral Bias Audits, Monthly Consistency grid, Pre-Trade Guardrails, plus native CSV import (**Wealthsimple, Questrade, IBKR, Fidelity, Schwab, Robinhood, Webull, Coinbase**) with mandatory **Pre-Save Row Reconciliation Preview** | Manual single-trade clutter |
| **Account Sheet** | Unified settings & sync | PKCE Google / GitHub / Email Sign-In, Watchlist Manager, instant **EN / 简体中文** toggle, Obsidian Dark / Daylight Light themes, encrypted on-device Free Gemini Key, Invitation Gate Lock & In-App Synced Data Deletion | Duplicate workspace preference pages |

---

## Architecture (`$0.00/mo` Shared Backend)

```mermaid
flowchart LR
  Mobile["OxideQuant Mobile\n(iOS · Android · Web\nExpo SDK 58 + TypeScript)"]
  Edge["Cloudflare Edge Worker\n(oxide-quant.zhifanli2000.workers.dev/api/*\nRust-WASM + Live Market Feeds)"]
  Auth["Supabase Auth + Postgres\n(PKCE OAuth + RLS Tables:\nWatchlists · Lots · Synced Trades)"]

  Mobile -->|"HTTPS JSON + Server Invite Verify"| Edge
  Mobile -->|"PKCE + Chunked SecureStore"| Auth
```

- **Zero hardcoded stock picks:** Watchlist defaults, ticker search, sector heatmaps, financials, analyst targets, and news are 100% live from the shared Edge API.
- **Native-safe auth & storage:** Uses Supabase `flowType: "pkce"` with `expo-web-browser`, single-flight code exchange (`app/auth/callback.tsx`), and a **Chunked SecureStore** adapter that splits JWT sessions below iOS/Android's 2,048-byte Keychain/Keystore limit.
- **Zero emojis & bespoke visuals:** 100% crisp geometric vector SVG icons (`src/components/Icons.tsx`) paired with custom Nano Banana editorial visuals (`assets/icon.png`, `assets/invite-hero.jpg`, `assets/coach-banner.jpg`).

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Run on Expo Go (scan QR code on your iPhone or Android phone — $0.00)
npm start

# Or launch directly on simulator / emulator / mobile web preview
npm run ios
npm run android
npm run web
```

### Verification & Tests

```bash
npm run typecheck    # Strict TypeScript check
npm test             # Node unit tests (CSV importer, i18n EN/ZH parity, formatting, storage & security)
npm run lint:guards  # Zero-emoji, zero-secret, zero-jargon & asset presence gate
```

> **Disclaimer:** OxideQuant Mobile provides quantitative analytics, market telemetry, and behavioral trade diagnostics for informational and educational purposes only. It does not provide personalized investment, legal, or tax advice.
