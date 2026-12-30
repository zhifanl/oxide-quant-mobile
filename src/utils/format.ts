export function safeNum(val: unknown): number | null {
  if (val == null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function fmtPrice(val: unknown, currency = "$"): string {
  const n = safeNum(val);
  if (n == null) return "—";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000) {
    return `${sign}${currency}${abs.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 1) {
    return `${sign}${currency}${abs.toFixed(2)}`;
  }
  if (abs >= 0.01) {
    return `${sign}${currency}${abs.toFixed(4)}`;
  }
  return `${sign}${currency}${abs.toFixed(6)}`;
}

export function fmtUsd(val: unknown): string {
  const n = safeNum(val);
  if (n == null) return "—";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtSignedUsd(val: unknown): string {
  const n = safeNum(val);
  if (n == null) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtCompactUsd(val: unknown): string {
  const n = safeNum(val);
  if (n == null) return "—";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function fmtPct(val: unknown, digits = 2): string {
  const n = safeNum(val);
  if (n == null) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

export function fmtMultiple(val: unknown, suffix = "x"): string {
  const n = safeNum(val);
  if (n == null || n <= 0) return "—";
  return `${n.toFixed(1)}${suffix}`;
}

export function fmtTimeShort(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function fmtDateShort(isoOrEpoch?: string | number | null): string {
  if (isoOrEpoch == null || isoOrEpoch === "") return "—";
  try {
    const d =
      typeof isoOrEpoch === "number"
        ? new Date(isoOrEpoch > 1e11 ? isoOrEpoch : isoOrEpoch * 1000)
        : new Date(isoOrEpoch);
    if (Number.isNaN(d.getTime())) return String(isoOrEpoch).slice(0, 10);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" });
  } catch {
    return String(isoOrEpoch).slice(0, 10);
  }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
