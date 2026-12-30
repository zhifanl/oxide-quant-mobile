export const REGULAR_POLL_MS = 8_000;
export const EXTENDED_POLL_MS = 15_000;

export function isCryptoTicker(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return s.endsWith("-USD") || s.endsWith("-USDT") || s.endsWith("-USDC");
}

export function isMutualFundTicker(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return /^[A-Z]{5}$/.test(s) && s.endsWith("X");
}

export function resolveMobilePollMs(symbol: string, marketStatus?: string | null): number | null {
  if (!symbol || symbol.startsWith("STRESS-") || isMutualFundTicker(symbol)) return null;
  const st = (marketStatus || "").toUpperCase();
  if (st === "REG_MKT" || st === "OPEN") return REGULAR_POLL_MS;
  if (st === "PRE_MKT" || st === "POST_MKT" || st.includes("PRE") || st.includes("POST")) {
    return EXTENDED_POLL_MS;
  }
  if (st === "CLOSED") return null;
  if (st === "LIVE_24_7") return REGULAR_POLL_MS;
  return EXTENDED_POLL_MS;
}

export function formatMobileTickClock(rawTime?: string | null): string {
  if (!rawTime) return "";
  const d = new Date(rawTime);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
