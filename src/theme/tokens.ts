export type ThemeMode = "dark" | "light";

export interface ThemePalette {
  mode: ThemeMode;
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  bgGlass: string;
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
  tabBarBg: string;
  tabBarBorder: string;
  chartGrid: string;
  chartLine: string;
  chartFillTop: string;
  chartFillBottom: string;
  statusBarStyle: "light" | "dark";
}

export const DARK_PALETTE: ThemePalette = {
  mode: "dark",
  bgCanvas: "#090c11",
  bgSurface: "#10151e",
  bgElevated: "#161d29",
  bgGlass: "rgba(16, 21, 30, 0.92)",
  borderSubtle: "rgba(148, 163, 184, 0.14)",
  borderStrong: "rgba(148, 163, 184, 0.26)",
  textPrimary: "#f1f5f9",
  textSecondary: "#94a3b8",
  textMuted: "#64748b",
  accent: "#38bdf8",
  accentSoft: "rgba(56, 189, 248, 0.14)",
  accentText: "#090c11",
  positive: "#10b981",
  positiveSoft: "rgba(16, 185, 129, 0.14)",
  negative: "#f43f5e",
  negativeSoft: "rgba(244, 63, 94, 0.14)",
  warning: "#f59e0b",
  warningSoft: "rgba(245, 158, 11, 0.14)",
  tabBarBg: "rgba(11, 15, 22, 0.96)",
  tabBarBorder: "rgba(148, 163, 184, 0.14)",
  chartGrid: "rgba(148, 163, 184, 0.10)",
  chartLine: "#38bdf8",
  chartFillTop: "rgba(56, 189, 248, 0.24)",
  chartFillBottom: "rgba(56, 189, 248, 0.0)",
  statusBarStyle: "light",
};

export const LIGHT_PALETTE: ThemePalette = {
  mode: "light",
  bgCanvas: "#f5f7fb",
  bgSurface: "#ffffff",
  bgElevated: "#eef2f7",
  bgGlass: "rgba(255, 255, 255, 0.94)",
  borderSubtle: "rgba(15, 23, 42, 0.09)",
  borderStrong: "rgba(15, 23, 42, 0.18)",
  textPrimary: "#0f172a",
  textSecondary: "#475569",
  textMuted: "#64748b",
  accent: "#0284c7",
  accentSoft: "rgba(2, 132, 199, 0.12)",
  accentText: "#ffffff",
  positive: "#059669",
  positiveSoft: "rgba(5, 150, 105, 0.12)",
  negative: "#e11d48",
  negativeSoft: "rgba(225, 29, 72, 0.12)",
  warning: "#d97706",
  warningSoft: "rgba(217, 119, 6, 0.12)",
  tabBarBg: "rgba(255, 255, 255, 0.96)",
  tabBarBorder: "rgba(15, 23, 42, 0.10)",
  chartGrid: "rgba(15, 23, 42, 0.07)",
  chartLine: "#0284c7",
  chartFillTop: "rgba(2, 132, 199, 0.20)",
  chartFillBottom: "rgba(2, 132, 199, 0.0)",
  statusBarStyle: "dark",
};

export const RADII = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const SPACING = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
} as const;

export const DONUT_COLORS = [
  "#38bdf8",
  "#10b981",
  "#818cf8",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
  "#a78bfa",
  "#fb7185",
];
