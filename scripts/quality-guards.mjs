#!/usr/bin/env node
/**
 * OxideQuant Mobile Quality & Architecture Guard ($0.00 deterministic CI gate).
 */
import fs from "node:fs";
import path from "node:path";

const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
const uiJargonRe = /\b(Supabase Postgres|Cloudflare Worker|Cloudflare KV|Durable Object|public\.[a-z_]+)\b/i;
const secretRe = /\b(service_role|sb_secret_[a-zA-Z0-9_-]{8,}|cfut_[a-zA-Z0-9_-]{8,}|AIza[0-9A-Za-z_-]{25,})\b/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|mjs|json)$/.test(e.name)) out.push(full);
  }
  return out;
}

const files = [...walk("app"), ...walk("src"), "app.json", "package.json"];
const errors = [];

for (const f of files) {
  const txt = fs.readFileSync(f, "utf8");
  if (emojiRe.test(txt)) {
    errors.push(`Unicode emoji found in ${f}`);
  }
  if (secretRe.test(txt)) {
    errors.push(`Potential secret token found in ${f}`);
  }
  if (f.startsWith("app/") || f.startsWith("src/components/") || f.startsWith("src/i18n/")) {
    if (uiJargonRe.test(txt)) {
      errors.push(`Internal infrastructure jargon exposed in UI file ${f}`);
    }
  }
}

const appJson = JSON.parse(fs.readFileSync("app.json", "utf8"));
if (appJson?.expo?.scheme !== "oxidequant") {
  errors.push("app.json expo.scheme must be 'oxidequant'");
}
for (const asset of [
  "assets/icon.png",
  "assets/adaptive-icon.png",
  "assets/splash-icon.png",
  "assets/favicon.png",
  "assets/invite-hero.jpg",
  "assets/coach-banner.jpg",
  "docs/assets/readme-hero.jpg",
]) {
  if (!fs.existsSync(asset) || fs.statSync(asset).size < 1000) {
    errors.push(`Missing or empty visual asset: ${asset}`);
  }
}

if (errors.length > 0) {
  console.error("OxideQuant Mobile Quality Guards FAILED:\n" + errors.map((e) => ` - ${e}`).join("\n"));
  process.exit(1);
}

console.log(`OxideQuant Mobile Quality Guards PASSED (${files.length} files, 0 emojis, 0 secrets, 0 UI jargon leaks, 7 visual assets verified).`);
