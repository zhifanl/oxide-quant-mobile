import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { startNativeOAuth, supabase } from "../services/supabase";
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { IconClose, IconGitHub, IconGoogle, IconLock, IconTrash } from "./Icons";

export function AccountSheet() {
  const insets = useSafeAreaInsets();
  const {
    palette,
    themeMode,
    setThemeMode,
    lang,
    setLang,
    t,
    user,
    displayName,
    syncingCloud,
    syncCloudNow,
    signOut,
    wipeAccountData,
    watchlist,
    addWatchlistSymbol,
    removeWatchlistSymbol,
    geminiKey,
    saveGeminiKey,
    lockInviteGate,
    accountSheetOpen,
    setAccountSheetOpen,
  } = useApp();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState("");
  const [newTicker, setNewTicker] = useState("");
  const [keyDraft, setKeyDraft] = useState(geminiKey);

  const handleOAuth = async (provider: "google" | "github") => {
    setAuthBusy(true);
    setAuthFeedback("");
    const res = await startNativeOAuth(provider);
    setAuthBusy(false);
    if (!res.ok && res.error) {
      setAuthFeedback(res.error);
    }
  };

  const handleEmailAuth = async (mode: "signin" | "signup") => {
    const cleanEmail = email.trim();
    if (!cleanEmail || password.length < 6) {
      setAuthFeedback("Enter a valid email and password (6+ characters).");
      return;
    }
    setAuthBusy(true);
    setAuthFeedback("");
    try {
      const { error } =
        mode === "signin"
          ? await supabase.auth.signInWithPassword({ email: cleanEmail, password })
          : await supabase.auth.signUp({ email: cleanEmail, password });
      if (error) {
        setAuthFeedback(error.message);
      } else {
        setAuthFeedback(
          mode === "signup"
            ? "Account created — check your email to confirm."
            : "Signed in and syncing across devices."
        );
        setPassword("");
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const confirmWipe = () => {
    Alert.alert(t("acctDeleteData"), t("acctDeleteConfirm"), [
      { text: t("portCancel"), style: "cancel" },
      {
        text: t("acctDeleteData"),
        style: "destructive",
        onPress: () => {
          wipeAccountData().catch(() => {});
        },
      },
    ]);
  };

  return (
    <Modal
      visible={accountSheetOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setAccountSheetOpen(false)}
    >
      <View
        style={[
          styles.root,
          { backgroundColor: palette.bgCanvas, paddingTop: Math.max(insets.top, 14) },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
          <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
            {t("accountTitle")}
          </Text>
          <Pressable
            onPress={() => setAccountSheetOpen(false)}
            style={styles.closeBtn}
            accessibilityLabel="Close account sheet"
          >
            <IconClose size={20} color={palette.textSecondary} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 24) + 12 },
          ]}
        >
          {/* Cloud Auth & Sync Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {user ? t("acctSignedInAs") : t("acctSignInTitle")}
            </Text>
            <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
              {user
                ? `${displayName || user.email || "Verified Investor"} · ${user.email || ""}`
                : t("acctSignInSub")}
            </Text>

            {user ? (
              <View style={styles.rowBtns}>
                <Pressable
                  onPress={() => syncCloudNow()}
                  disabled={syncingCloud}
                  style={[styles.primaryBtn, { backgroundColor: palette.accent, flex: 1 }]}
                >
                  {syncingCloud ? (
                    <ActivityIndicator color={palette.accentText} size="small" />
                  ) : (
                    <Text style={[styles.primaryBtnTxt, { color: palette.accentText }]}>
                      {t("acctSyncNow")}
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => signOut()}
                  style={[
                    styles.outlineBtn,
                    { borderColor: palette.borderStrong, flex: 1 },
                  ]}
                >
                  <Text style={[styles.outlineBtnTxt, { color: palette.textPrimary }]}>
                    {t("acctSignOut")}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.oauthRow}>
                  <Pressable
                    onPress={() => handleOAuth("google")}
                    disabled={authBusy}
                    style={[
                      styles.oauthBtn,
                      { backgroundColor: palette.bgElevated, borderColor: palette.borderSubtle },
                    ]}
                  >
                    <IconGoogle size={16} />
                    <Text style={[styles.oauthTxt, { color: palette.textPrimary }]}>Google</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleOAuth("github")}
                    disabled={authBusy}
                    style={[
                      styles.oauthBtn,
                      { backgroundColor: palette.bgElevated, borderColor: palette.borderSubtle },
                    ]}
                  >
                    <IconGitHub size={16} color={palette.textPrimary} />
                    <Text style={[styles.oauthTxt, { color: palette.textPrimary }]}>GitHub</Text>
                  </Pressable>
                </View>

                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t("acctEmailLabel")}
                  placeholderTextColor={palette.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                      color: palette.textPrimary,
                    },
                  ]}
                />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder={t("acctPasswordLabel")}
                  placeholderTextColor={palette.textMuted}
                  secureTextEntry
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                      color: palette.textPrimary,
                    },
                  ]}
                />
                {authFeedback ? (
                  <Text style={[styles.feedbackTxt, { color: palette.accent }]}>
                    {authFeedback}
                  </Text>
                ) : null}
                <View style={styles.rowBtns}>
                  <Pressable
                    onPress={() => handleEmailAuth("signin")}
                    disabled={authBusy}
                    style={[styles.primaryBtn, { backgroundColor: palette.accent, flex: 1 }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: palette.accentText }]}>
                      {t("acctSignInBtn")}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleEmailAuth("signup")}
                    disabled={authBusy}
                    style={[
                      styles.outlineBtn,
                      { borderColor: palette.borderStrong, flex: 1 },
                    ]}
                  >
                    <Text style={[styles.outlineBtnTxt, { color: palette.textPrimary }]}>
                      {t("acctSignUpBtn")}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>

          {/* Appearance & Language */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {t("acctPreferences")}
            </Text>

            <View style={styles.prefRow}>
              <Text style={[styles.prefLabel, { color: palette.textSecondary }]}>
                {t("acctLanguage")}
              </Text>
              <View style={styles.segRow}>
                {(["en", "zh"] as const).map((code) => {
                  const active = lang === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => setLang(code)}
                      style={[
                        styles.segBtn,
                        {
                          backgroundColor: active ? palette.accentSoft : palette.bgElevated,
                          borderColor: active ? palette.accent : palette.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "600",
                          color: active ? palette.accent : palette.textSecondary,
                        }}
                      >
                        {code === "en" ? "English" : "简体中文"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.prefRow}>
              <Text style={[styles.prefLabel, { color: palette.textSecondary }]}>
                {t("acctTheme")}
              </Text>
              <View style={styles.segRow}>
                {(["dark", "light"] as const).map((mode) => {
                  const active = themeMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setThemeMode(mode)}
                      style={[
                        styles.segBtn,
                        {
                          backgroundColor: active ? palette.accentSoft : palette.bgElevated,
                          borderColor: active ? palette.accent : palette.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "600",
                          color: active ? palette.accent : palette.textSecondary,
                        }}
                      >
                        {mode === "dark" ? t("acctThemeDark") : t("acctThemeLight")}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Watchlist Manager */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {t("acctWatchlistTitle")}
            </Text>
            <View style={styles.addRow}>
              <TextInput
                value={newTicker}
                onChangeText={setNewTicker}
                placeholder="NVDA, SPY, VFV.TO..."
                placeholderTextColor={palette.textMuted}
                autoCapitalize="characters"
                style={[
                  styles.input,
                  {
                    flex: 1,
                    marginTop: 0,
                    backgroundColor: palette.bgElevated,
                    borderColor: palette.borderSubtle,
                    color: palette.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={() => {
                  if (newTicker.trim()) {
                    addWatchlistSymbol(newTicker.trim());
                    setNewTicker("");
                  }
                }}
                style={[styles.smallBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}>
                  {t("acctWatchlistAdd")}
                </Text>
              </Pressable>
            </View>
            <View style={styles.chipsWrap}>
              {watchlist.map((sym) => (
                <Pressable
                  key={sym}
                  onPress={() => removeWatchlistSymbol(sym)}
                  style={[
                    styles.symChip,
                    { backgroundColor: palette.bgElevated, borderColor: palette.borderSubtle },
                  ]}
                >
                  <Text style={{ color: palette.textPrimary, fontSize: 12.5, fontWeight: "600" }}>
                    {sym}
                  </Text>
                  <IconClose size={12} color={palette.textMuted} />
                </Pressable>
              ))}
            </View>
          </View>

          {/* Free Gemini AI Key */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {t("acctGeminiTitle")}
            </Text>
            <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
              {t("acctGeminiSub")}
            </Text>
            <View style={styles.addRow}>
              <TextInput
                value={keyDraft}
                onChangeText={setKeyDraft}
                placeholder="AIza..."
                placeholderTextColor={palette.textMuted}
                secureTextEntry
                autoCapitalize="none"
                style={[
                  styles.input,
                  {
                    flex: 1,
                    marginTop: 0,
                    backgroundColor: palette.bgElevated,
                    borderColor: palette.borderSubtle,
                    color: palette.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={() => saveGeminiKey(keyDraft)}
                style={[styles.smallBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 12.5 }}>
                  {t("acctGeminiSave")}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Security & Data Deletion (Store-Ready Compliance) */}
          <View style={styles.dangerActions}>
            <Pressable
              onPress={() => lockInviteGate()}
              style={[
                styles.actionRowBtn,
                { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
              ]}
            >
              <IconLock size={16} color={palette.textSecondary} />
              <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: "600" }}>
                {t("acctLockApp")}
              </Text>
            </Pressable>

            <Pressable
              onPress={confirmWipe}
              style={[
                styles.actionRowBtn,
                { backgroundColor: palette.negativeSoft, borderColor: palette.negative },
              ]}
            >
              <IconTrash size={16} color={palette.negative} />
              <Text style={{ color: palette.negative, fontSize: 13.5, fontWeight: "600" }}>
                {t("acctDeleteData")}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  closeBtn: {
    padding: 6,
  },
  scrollBody: {
    padding: 16,
    gap: 14,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 16,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  cardSub: {
    fontSize: 12.5,
    marginTop: 3,
    lineHeight: 18,
  },
  oauthRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  oauthBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  oauthTxt: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  input: {
    marginTop: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  feedbackTxt: {
    fontSize: 12.5,
    marginTop: 8,
  },
  rowBtns: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  primaryBtn: {
    paddingVertical: 11,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnTxt: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  outlineBtn: {
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineBtnTxt: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
  prefLabel: {
    fontSize: 13.5,
    fontWeight: "500",
  },
  segRow: {
    flexDirection: "row",
    gap: 8,
  },
  segBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  smallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  symChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  dangerActions: {
    gap: 10,
  },
  actionRowBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
