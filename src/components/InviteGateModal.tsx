import * as Haptics from "expo-haptics";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { IconLock } from "./Icons";

const INVITE_HERO = require("../../assets/invite-hero.jpg");
const BRAND_ICON = require("../../assets/icon.png");

export function InviteGateModal() {
  const insets = useSafeAreaInsets();
  const { palette, lang, setLang, t, unlockWithInvite } = useApp();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async () => {
    const trimmed = code.trim();
    if (!trimmed) {
      setErrorMsg(t("inviteErrorEmpty"));
      return;
    }
    setBusy(true);
    setErrorMsg("");
    const res = await unlockWithInvite(trimmed);
    setBusy(false);
    if (res.ok) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setCode("");
    } else {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setErrorMsg(
        res.error === "network_error" ? t("inviteErrorNetwork") : t("inviteErrorInvalid")
      );
    }
  };

  return (
    <View style={[styles.backdrop, { backgroundColor: palette.bgCanvas }]}>
      <Image source={INVITE_HERO} style={styles.heroBg} resizeMode="cover" />
      <View style={styles.scrim} />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[
          styles.inner,
          { paddingTop: Math.max(insets.top, 20) + 12, paddingBottom: Math.max(insets.bottom, 20) },
        ]}
      >
        <View style={styles.topRow}>
          <View style={styles.brandChip}>
            <Image source={BRAND_ICON} style={styles.icon} />
            <Text style={styles.badgeTxt}>{t("inviteBadge")}</Text>
          </View>
          <Pressable
            onPress={() => setLang(lang === "en" ? "zh" : "en")}
            style={styles.langBtn}
          >
            <Text style={styles.langTxt}>{lang === "en" ? "中文" : "EN"}</Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: "rgba(15, 20, 29, 0.92)",
              borderColor: "rgba(148, 163, 184, 0.22)",
            },
          ]}
        >
          <View style={styles.lockIconCircle}>
            <IconLock size={22} color="#38bdf8" />
          </View>
          <Text style={styles.title}>{t("inviteTitle")}</Text>
          <Text style={styles.subtitle}>{t("inviteSubtitle")}</Text>

          <Text style={styles.fieldLabel}>{t("inviteLabel")}</Text>
          <TextInput
            value={code}
            onChangeText={(v) => {
              setCode(v);
              if (errorMsg) setErrorMsg("");
            }}
            placeholder={t("invitePlaceholder")}
            placeholderTextColor="#64748b"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={handleSubmit}
            style={styles.input}
          />

          {errorMsg ? <Text style={styles.errText}>{errorMsg}</Text> : null}

          <Pressable
            onPress={handleSubmit}
            disabled={busy}
            style={({ pressed }) => [
              styles.submitBtn,
              { opacity: busy ? 0.65 : pressed ? 0.88 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color="#090c11" size="small" />
            ) : (
              <Text style={styles.submitTxt}>{t("inviteUnlock")}</Text>
            )}
          </Pressable>

          <Text style={styles.footnote}>{t("inviteFootnote")}</Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 99,
  },
  heroBg: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
    opacity: 0.72,
  },
  scrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(9, 12, 17, 0.56)",
  },
  inner: {
    flex: 1,
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(15, 20, 29, 0.82)",
    borderColor: "rgba(148, 163, 184, 0.24)",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  icon: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  badgeTxt: {
    color: "#cbd5e1",
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.28)",
    backgroundColor: "rgba(15, 20, 29, 0.82)",
  },
  langTxt: {
    color: "#38bdf8",
    fontSize: 12,
    fontWeight: "700",
  },
  card: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 22,
    marginBottom: 18,
  },
  lockIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(56, 189, 248, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.35)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    color: "#f8fafc",
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: "#94a3b8",
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 18,
  },
  fieldLabel: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "rgba(9, 12, 17, 0.9)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.25)",
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: "#f8fafc",
    fontSize: 15,
  },
  errText: {
    color: "#fb7185",
    fontSize: 12.5,
    marginTop: 8,
    fontWeight: "500",
  },
  submitBtn: {
    marginTop: 14,
    backgroundColor: "#38bdf8",
    borderRadius: RADII.md,
    paddingVertical: 14,
    alignItems: "center",
  },
  submitTxt: {
    color: "#090c11",
    fontSize: 15,
    fontWeight: "700",
  },
  footnote: {
    color: "#64748b",
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 14,
  },
});
