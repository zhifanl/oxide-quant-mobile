import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { hapticNotify, hapticSelect } from "../utils/haptics";
import { IconLock } from "./Icons";

const INVITE_HERO = require("../../assets/invite-hero.jpg");
const BRAND_ICON = require("../../assets/icon.png");

export function InviteGateModal() {
  const insets = useSafeAreaInsets();
  const { palette, lang, setLang, t, unlockWithInvite } = useApp();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    const clean = code.trim();
    if (!clean) {
      setErrorMsg(t("inviteErrorEmpty"));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await unlockWithInvite(clean);
    setBusy(false);

    if (res.ok) {
      hapticNotify("success");
      setCode("");
    } else {
      hapticNotify("error");
      if (res.error === "network_error") {
        setErrorMsg(t("inviteErrorNetwork"));
      } else if (res.error === "rate_limited") {
        setErrorMsg(
          res.retryAfterSec
            ? `${t("inviteErrorRateLimited")} (${res.retryAfterSec}s)`
            : t("inviteErrorRateLimited")
        );
      } else {
        setErrorMsg(t("inviteErrorInvalid"));
      }
    }
  };

  const isLight = palette.mode === "light";

  return (
    <View style={[styles.backdrop, { backgroundColor: palette.bgCanvas }]}>
      <Image source={INVITE_HERO} style={styles.heroBg} resizeMode="cover" />
      <View
        style={[
          styles.scrim,
          {
            backgroundColor: isLight
              ? "rgba(246, 248, 251, 0.80)"
              : "rgba(9, 12, 17, 0.78)",
          },
        ]}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top, 20) + 12,
              paddingBottom: Math.max(insets.bottom, 20) + 12,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View
            style={[
              styles.card,
              {
                backgroundColor: isLight
                  ? "rgba(255, 255, 255, 0.96)"
                  : "rgba(16, 21, 30, 0.94)",
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <View style={styles.topRow}>
              <View style={[styles.badge, { backgroundColor: palette.accentSoft }]}>
                <IconLock size={12} color={palette.accent} />
                <Text style={[styles.badgeTxt, { color: palette.accent }]}>
                  {t("inviteBadge")}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  hapticSelect();
                  setLang(lang === "en" ? "zh" : "en");
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("a11yLang")}
                style={[styles.langPill, { borderColor: palette.borderStrong }]}
              >
                <Text style={[styles.langTxt, { color: palette.textPrimary }]}>
                  {lang === "en" ? "中文" : "EN"}
                </Text>
              </Pressable>
            </View>

            <View style={styles.brandRow}>
              <Image source={BRAND_ICON} style={styles.icon} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: palette.textPrimary }]}>
                  {t("inviteTitle")}
                </Text>
                <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
                  {t("inviteSubtitle")}
                </Text>
              </View>
            </View>

            <Text style={[styles.label, { color: palette.textSecondary }]}>
              {t("inviteLabel")}
            </Text>
            <TextInput
              value={code}
              onChangeText={(txt) => {
                setCode(txt);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={t("invitePlaceholder")}
              placeholderTextColor={palette.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={handleSubmit}
              style={[
                styles.input,
                {
                  color: palette.textPrimary,
                  backgroundColor: palette.bgElevated,
                  borderColor: errorMsg ? palette.negative : palette.borderStrong,
                },
              ]}
            />

            {errorMsg ? (
              <Text style={[styles.errorTxt, { color: palette.negative }]}>{errorMsg}</Text>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.unlockBtn,
                {
                  backgroundColor: palette.accent,
                  opacity: busy || pressed ? 0.85 : 1,
                },
              ]}
            >
              {busy ? (
                <View style={styles.busyRow}>
                  <ActivityIndicator color={palette.accentText} size="small" />
                  <Text style={[styles.unlockTxt, { color: palette.accentText }]}>
                    {t("inviteVerifying")}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.unlockTxt, { color: palette.accentText }]}>
                  {t("inviteUnlock")}
                </Text>
              )}
            </Pressable>

            <Text style={[styles.footnote, { color: palette.textMuted }]}>
              {t("inviteFootnote")}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
  },
  heroBg: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
    opacity: 0.55,
  },
  scrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 22,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  badgeTxt: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.7,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  langTxt: {
    fontSize: 12,
    fontWeight: "600",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 22,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 15,
  },
  title: {
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  errorTxt: {
    fontSize: 12.5,
    marginTop: 8,
    fontWeight: "500",
  },
  unlockBtn: {
    marginTop: 14,
    borderRadius: RADII.md,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  busyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  unlockTxt: {
    fontSize: 15,
    fontWeight: "700",
  },
  footnote: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 16,
  },
});
