import type { LangCode } from "../i18n/translations";

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function safeNum(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function fmtPrice(val: unknown, prefix = "$"): string {
  const n = safeNum(val);
  if (n === null) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  const formatted = n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return prefix ? `${prefix}${formatted}` : formatted;
}

export function fmtUsd(val: unknown): string {
  const n = safeNum(val);
  if (n === null) return "—";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtSignedUsd(val: unknown): string {
  const n = safeNum(val);
  if (n === null) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtCompactUsd(val: unknown): string {
  const n = safeNum(val);
  if (n === null) return "—";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function fmtCompactCount(val: unknown): string {
  const n = safeNum(val);
  if (n === null || n <= 0) return "—";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return Math.round(n).toLocaleString("en-US");
}

export function fmtPct(val: unknown, digits = 2, showPlus = true): string {
  const n = safeNum(val);
  if (n === null) return "—";
  const sign = n > 0 && showPlus ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

export function fmtMultiple(val: unknown, suffix = "x"): string {
  const n = safeNum(val);
  if (n === null) return "—";
  return `${n.toFixed(2)}${suffix}`;
}

export function fmtProfitFactor(val: unknown): string {
  const n = safeNum(val);
  if (n === null) return "—";
  if (n >= 90) return "∞";
  return `${n.toFixed(2)}x`;
}

export function fmtTimeShort(isoOrMs: string | number | undefined, lang: LangCode = "en"): string {
  if (!isoOrMs) return "";
  const d = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(lang === "zh" ? "zh-CN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtDateShort(
  input: string | number | undefined,
  lang: LangCode = "en"
): string {
  if (!input) return "—";
  const d =
    typeof input === "number"
      ? new Date(input > 1e12 ? input : input * 1000)
      : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  if (lang === "zh") {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}/${m}/${day}`;
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "2-digit",
  });
}

export function fmtDaysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const clean = dateStr.replace(/\(.*?\)/g, "").trim();
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return null;
  const diffDays = Math.ceil((d.getTime() - Date.now()) / 86_400_000);
  if (diffDays < 0 || diffDays > 45) return null;
  return diffDays;
}
