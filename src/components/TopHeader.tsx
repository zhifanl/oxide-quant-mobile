import * as Haptics from "expo-haptics";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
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
    setSearchModalOpen,
    setAccountSheetOpen,
  } = useApp();

  const rawMkt = String(marketPulse?.market_status || "").toUpperCase();
  const sessionLabel =
    rawMkt === "REG_MKT"
      ? t("marketOpen")
      : rawMkt === "PRE_MKT"
      ? t("preMarket")
      : rawMkt === "POST_MKT"
      ? t("afterHours")
      : rawMkt === "CLOSED"
      ? t("marketClosed")
      : t("liveFeed");

  const initials = user
    ? (displayName || user.email || "OX").slice(0, 2).toUpperCase()
    : "";

  const tapFeedback = () => {
    if (Platform.OS !== "web") {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: Math.max(insets.top, 10) + 6,
          backgroundColor: palette.bgCanvas,
          borderBottomColor: palette.borderSubtle,
        },
      ]}
    >
      <View style={styles.left}>
        <Image source={BRAND_ICON} style={styles.logo} />
        <View>
          <Text style={[styles.brand, { color: palette.textPrimary }]}>OxideQuant</Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: rawMkt === "CLOSED" ? palette.textMuted : palette.positive },
              ]}
            />
            <Text style={[styles.statusText, { color: palette.textSecondary }]}>
              {sessionLabel}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityLabel="Search tickers"
          onPress={() => {
            tapFeedback();
            setSearchModalOpen(true);
          }}
          style={[
            styles.iconPill,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          <IconResearch size={16} color={palette.textSecondary} />
        </Pressable>

        <Pressable
          accessibilityLabel="Switch language"
          onPress={() => {
            tapFeedback();
            setLang(lang === "en" ? "zh" : "en");
          }}
          style={[
            styles.langPill,
            { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
          ]}
        >
          <Text
            style={[
              styles.langTxt,
              { color: lang === "en" ? palette.accent : palette.textMuted },
            ]}
          >
            EN
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 10 }}>/</Text>
          <Text
            style={[
              styles.langTxt,
              { color: lang === "zh" ? palette.accent : palette.textMuted },
            ]}
          >
            中文
          </Text>
        </Pressable>

        <Pressable
          accessibilityLabel="Open account sheet"
          onPress={() => {
            tapFeedback();
            setAccountSheetOpen(true);
          }}
          style={[
            styles.avatarBtn,
            {
              backgroundColor: user ? palette.accentSoft : palette.bgSurface,
              borderColor: user ? palette.accent : palette.borderSubtle,
            },
          ]}
        >
          {user ? (
            <Text style={[styles.avatarInitials, { color: palette.accent }]}>{initials}</Text>
          ) : (
            <IconUser size={16} color={palette.textSecondary} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logo: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  brand: {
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
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "500",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  langPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 9,
    height: 34,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  langTxt: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  avatarBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    fontSize: 12,
    fontWeight: "700",
  },
});
