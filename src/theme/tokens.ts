export type ThemeMode = "dark" | "light";

export interface ThemePalette {
  mode: ThemeMode;
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  bgOverlay: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  positive: string;
  positiveSoft: string;
  negative: string;
  negativeSoft: string;
  warning: string;
  warningSoft: string;
  chartGrid: string;
  tabBarBg: string;
  tabBarBorder: string;
}

/**
 * Obsidian Dark & Daylight Light palettes — tuned for WCAG AA (>= 4.5:1)
 * contrast across primary, secondary, muted, and semantic badge typography.
 */
export const DARK_PALETTE: ThemePalette = {
  mode: "dark",
  bgCanvas: "#090c11",
  bgSurface: "#10151e",
  bgElevated: "#161d29",
  bgOverlay: "rgba(5, 7, 11, 0.80)",
  borderSubtle: "rgba(148, 163, 184, 0.14)",
  borderStrong: "rgba(148, 163, 184, 0.28)",
  textPrimary: "#f1f5f9",
  textSecondary: "#a8b6c9",
  textMuted: "#8b9bb4",
  accent: "#38bdf8",
  accentSoft: "rgba(56, 189, 248, 0.14)",
  accentText: "#090c11",
  positive: "#34d399",
  positiveSoft: "rgba(52, 211, 153, 0.14)",
  negative: "#fb7185",
  negativeSoft: "rgba(251, 113, 133, 0.14)",
  warning: "#fbbf24",
  warningSoft: "rgba(251, 191, 36, 0.14)",
  chartGrid: "rgba(148, 163, 184, 0.10)",
  tabBarBg: "#0d121a",
  tabBarBorder: "rgba(148, 163, 184, 0.14)",
};

export const LIGHT_PALETTE: ThemePalette = {
  mode: "light",
  bgCanvas: "#f6f8fb",
  bgSurface: "#ffffff",
  bgElevated: "#eef2f7",
  bgOverlay: "rgba(15, 23, 42, 0.48)",
  borderSubtle: "rgba(15, 23, 42, 0.09)",
  borderStrong: "rgba(15, 23, 42, 0.20)",
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#526075",
  accent: "#0369a1",
  accentSoft: "rgba(3, 105, 161, 0.10)",
  accentText: "#ffffff",
  positive: "#047857",
  positiveSoft: "rgba(4, 120, 87, 0.11)",
  negative: "#be123c",
  negativeSoft: "rgba(190, 18, 60, 0.10)",
  warning: "#92400e",
  warningSoft: "rgba(146, 64, 14, 0.11)",
  chartGrid: "rgba(15, 23, 42, 0.07)",
  tabBarBg: "#ffffff",
  tabBarBorder: "rgba(15, 23, 42, 0.09)",
};

export const RADII = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const DONUT_COLORS = [
  "#38bdf8",
  "#10b981",
  "#818cf8",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
  "#f97316",
  "#a78bfa",
] as const;
