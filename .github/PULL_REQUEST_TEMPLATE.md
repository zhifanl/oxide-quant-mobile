## Summary
<!-- Describe what changed and why. -->

## Cross-Repo & `AGENTS.md` Checklist
- [ ] **Cross-Repo Sync (`zhifanl/oxide-quant`):** Supabase columns (`cost_basis_per_share`, `dedupe_hash`, `account_label`), 40-char SHA-256 dedupe hash, and Edge API payloads (`X-Oxide-Invite-Token`, `market_series`, `limit: 12000`) remain in parity.
- [ ] **Expo SDK 58 & TypeScript:** `npm run typecheck` passes (0 errors), zero `as any`, zero deprecated `expo-file-system` calls (`readAsStringAsync`).
- [ ] **Security & Auth:** Zero plaintext secrets/passphrases, PKCE single-flight preserved, sign-out clears local financial records, `https:` links validated.
- [ ] **Bilingual UX & Zero Emojis:** 100% EN / 简体中文 parity, WCAG AA contrast in Dark & Light modes, zero emojis, zero vendor jargon.
- [ ] **Validation Run:** `npm run typecheck && npm test && npm run review:agent && npx expo export --platform web --output-dir dist` passed locally.
