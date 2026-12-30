import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { hapticSelect } from "../utils/haptics";
import { IconResearch, IconUser } from "./Icons";

const BRAND_ICON = require("../../assets/icon.png");

export function TopHeader() {
  const insets = useSafeAreaInsets();
  const {
    palette,
    lang,
    setLang,
    t,
    user,
    displayName,
    marketPulse,
    equityMarketStatus,
    setAccountSheetOpen,
    setSearchModalOpen,
  } = useApp();

  // Prefer live equity session status when .SPX reports CLOSED during pre/after-hours
  const pulseRaw = (marketPulse?.market_status || "").toUpperCase();
  const eqRaw = (equityMarketStatus || "").toUpperCase();
  const effectiveStatus =
    pulseRaw === "REG_MKT" || pulseRaw === "OPEN"
      ? pulseRaw
      : eqRaw && eqRaw !== "CLOSED"
      ? eqRaw
      : pulseRaw;

  const isOpen = effectiveStatus === "REG_MKT" || effectiveStatus === "OPEN";
  const isPre = effectiveStatus.includes("PRE");
  const isPost = effectiveStatus.includes("POST") || effectiveStatus.includes("AFTER");
  const isClosed = effectiveStatus.includes("CLOS");

  const statusText = isOpen
    ? t("marketOpen")
    : isPre
    ? t("preMarket")
    : isPost
    ? t("afterHours")
    : isClosed
    ? t("marketClosed")
    : t("liveFeed");

  const dotColor = isOpen
    ? palette.positive
    : isPre || isPost
    ? palette.warning
    : palette.textMuted;

  const avatarInitial = (displayName || user?.email || "").trim().charAt(0).toUpperCase();

  const handleToggleLang = () => {
    hapticSelect();
    setLang(lang === "en" ? "zh" : "en");
  };

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, 10) + 6,
          backgroundColor: palette.bgCanvas,
          borderBottomColor: palette.borderSubtle,
        },
      ]}
    >
      <View style={styles.left}>
        <Image source={BRAND_ICON} style={styles.brandIcon} />
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.brandName, { color: palette.textPrimary }]} numberOfLines={1}>
            OxideQuant
          </Text>
          <View style={styles.statusRow}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text style={[styles.statusTxt, { color: palette.textSecondary }]} numberOfLines={1}>
              {statusText}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.right}>
        <Pressable
          onPress={() => {
            hapticSelect();
            setSearchModalOpen(true);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("a11ySearch")}
          style={[
            styles.iconBtn,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          <IconResearch size={17} color={palette.textPrimary} />
        </Pressable>

        <Pressable
          onPress={handleToggleLang}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("a11yLang")}
          style={[
            styles.langBtn,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          <Text style={[styles.langTxt, { color: palette.accent }]}>
            {lang === "en" ? "中文" : "EN"}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticSelect();
            setAccountSheetOpen(true);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("a11yAccount")}
          style={[
            styles.avatarBtn,
            {
              backgroundColor: user ? palette.accentSoft : palette.bgSurface,
              borderColor: user ? palette.accent : palette.borderSubtle,
            },
          ]}
        >
          {avatarInitial ? (
            <Text style={[styles.avatarTxt, { color: palette.accent }]}>{avatarInitial}</Text>
          ) : (
            <IconUser size={16} color={palette.textSecondary} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 1,
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
  },
  brandName: {
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusTxt: {
    fontSize: 11,
    fontWeight: "500",
  },
  right: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  langBtn: {
    height: 36,
    paddingHorizontal: 11,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  langTxt: {
    fontSize: 12,
    fontWeight: "700",
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarTxt: {
    fontSize: 14,
    fontWeight: "700",
  },
});
