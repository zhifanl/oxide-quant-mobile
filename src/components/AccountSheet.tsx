import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  sendMagicSignInOtp,
  sendPasswordResetEmail,
  signInWithEmailPassword,
  signUpWithEmail,
  startNativeOAuth,
} from "../services/supabase";
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { hapticImpact, hapticNotify, hapticSelect } from "../utils/haptics";
import { EntityAvatar } from "./EntityAvatar";
import { IconClose, IconLock, IconRefresh, IconTrash } from "./Icons";

export function AccountSheet() {
  const insets = useSafeAreaInsets();
  const {
    palette,
    lang,
    setLang,
    themeMode,
    setThemeMode,
    t,
    user,
    displayName,
    syncingCloud,
    syncCloudNow,
    signOut,
    wipeAccountData,
    lockInviteGate,
    watchlist,
    addWatchlistSymbol,
    removeWatchlistSymbol,
    geminiKey,
    saveGeminiKey,
    accountSheetOpen,
    setAccountSheetOpen,
  } = useApp();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(
    null
  );
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [newTicker, setNewTicker] = useState("");
  const [keyDraft, setKeyDraft] = useState(geminiKey);
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);

  // Sync keyDraft whenever SecureStore hydrates or wipeAccountData clears geminiKey
  useEffect(() => {
    setKeyDraft(geminiKey);
  }, [geminiKey, accountSheetOpen]);

  const handleOAuth = async (provider: "google" | "github") => {
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      const res = await startNativeOAuth(provider);
      if (!res.ok) {
        const msg =
          res.code === "cancelled"
            ? t("acctOAuthCancelled")
            : res.error || t("acctOAuthFailed");
        setAuthFeedback({ text: msg, tone: "err" });
      } else {
        hapticNotify("success");
      }
    } catch {
      setAuthFeedback({ text: t("acctOAuthFailed"), tone: "err" });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAuth = async (mode: "signin" | "signup") => {
    const cleanEmail = email.trim();
    if (!cleanEmail || password.length < 6) {
      setAuthFeedback({ text: t("acctEmailInvalid"), tone: "err" });
      return;
    }
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      if (mode === "signup") {
        const res = await signUpWithEmail(cleanEmail, password);
        if (res.error) {
          setAuthFeedback({ text: res.error, tone: "err" });
        } else if (res.existingAccount) {
          setAuthFeedback({ text: t("acctExistingAccount"), tone: "err" });
        } else if (res.hasSession) {
          hapticNotify("success");
          setAuthFeedback({ text: t("acctSignedInSynced"), tone: "ok" });
        } else {
          hapticNotify("success");
          setAuthFeedback({ text: t("acctAccountCreated"), tone: "ok" });
        }
      } else {
        const res = await signInWithEmailPassword(cleanEmail, password);
        if (res.error) {
          setAuthFeedback({ text: res.error, tone: "err" });
        } else {
          hapticNotify("success");
          setAuthFeedback({ text: t("acctSignedInSynced"), tone: "ok" });
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailLinkAction = async (kind: "reset" | "magic") => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setAuthFeedback({ text: t("acctEmailOnlyRequired"), tone: "err" });
      return;
    }
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      const res =
        kind === "reset"
          ? await sendPasswordResetEmail(cleanEmail)
          : await sendMagicSignInOtp(cleanEmail);
      if (res.error) {
        setAuthFeedback({ text: res.error, tone: "err" });
      } else {
        hapticNotify("success");
        setAuthFeedback({
          text: kind === "reset" ? t("acctResetSent") : t("acctMagicSent"),
          tone: "ok",
        });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncNow = async () => {
    hapticSelect();
    setSyncFeedback(null);
    const res = await syncCloudNow();
    setSyncFeedback(res.ok ? t("acctSyncSuccess") : t("acctSyncError"));
  };

  const confirmWipe = () => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(t("acctDeleteConfirm"))) {
        wipeAccountData().catch(() => {});
      }
      return;
    }
    Alert.alert(t("acctDeleteData"), t("acctDeleteConfirm"), [
      { text: t("portCancel"), style: "cancel" },
      {
        text: t("acctDeleteData"),
        style: "destructive",
        onPress: () => {
          hapticNotify("warning");
          wipeAccountData().catch(() => {});
        },
      },
    ]);
  };

  const handleAddTicker = () => {
    const clean = newTicker.trim().toUpperCase();
    if (!clean) return;
    hapticSelect();
    addWatchlistSymbol(clean);
    setNewTicker("");
  };

  const handleSaveKey = async () => {
    await saveGeminiKey(keyDraft);
    hapticNotify("success");
    setKeyFeedback(t("acctGeminiSaved"));
  };

  const handleClearKey = async () => {
    setKeyDraft("");
    await saveGeminiKey("");
    hapticImpact("light");
    setKeyFeedback(t("acctGeminiCleared"));
  };

  const primaryName = displayName || user?.email || t("acctVerifiedInvestor");
  const showSecondaryEmail = Boolean(user?.email && primaryName !== user.email);

  return (
    <Modal
      visible={accountSheetOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setAccountSheetOpen(false)}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[
          styles.container,
          { backgroundColor: palette.bgCanvas, paddingTop: Math.max(insets.top, 16) },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
          <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
            {t("accountTitle")}
          </Text>
          <Pressable
            onPress={() => setAccountSheetOpen(false)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("a11yClose")}
            style={styles.closeBtn}
          >
            <IconClose size={20} color={palette.textSecondary} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 24) + 16 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* Identity & Cloud Sync Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            {user ? (
              <>
                <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
                  {t("acctSignedInAs")}
                </Text>
                <Text style={[styles.userEmail, { color: palette.textPrimary }]}>
                  {primaryName}
                </Text>
                {showSecondaryEmail ? (
                  <Text style={[styles.userMeta, { color: palette.textSecondary }]}>
                    {user.email}
                  </Text>
                ) : null}

                <View style={styles.btnRow}>
                  <Pressable
                    onPress={handleSyncNow}
                    disabled={syncingCloud}
                    style={[
                      styles.secondaryBtn,
                      { borderColor: palette.borderStrong, flex: 1 },
                    ]}
                  >
                    {syncingCloud ? (
                      <ActivityIndicator size="small" color={palette.accent} />
                    ) : (
                      <>
                        <IconRefresh size={14} color={palette.accent} />
                        <Text style={[styles.secondaryBtnTxt, { color: palette.accent }]}>
                          {t("acctSyncNow")}
                        </Text>
                      </>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticImpact("light");
                      signOut();
                    }}
                    style={[
                      styles.secondaryBtn,
                      { borderColor: palette.borderStrong, flex: 1 },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnTxt, { color: palette.textPrimary }]}>
                      {t("acctSignOut")}
                    </Text>
                  </Pressable>
                </View>

                {syncFeedback ? (
                  <Text style={[styles.feedbackTxt, { color: palette.accent }]}>
                    {syncFeedback}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                  {t("acctSignInTitle")}
                </Text>
                <Text style={[styles.sectionSub, { color: palette.textSecondary }]}>
                  {t("acctSignInSub")}
                </Text>

                <View style={styles.oauthCol}>
                  <Pressable
                    onPress={() => handleOAuth("google")}
                    disabled={authBusy}
                    style={[
                      styles.oauthBtn,
                      { backgroundColor: palette.bgElevated, borderColor: palette.borderStrong },
                    ]}
                  >
                    <Text style={[styles.oauthTxt, { color: palette.textPrimary }]}>
                      {t("acctGoogle")}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleOAuth("github")}
                    disabled={authBusy}
                    style={[
                      styles.oauthBtn,
                      { backgroundColor: palette.bgElevated, borderColor: palette.borderStrong },
                    ]}
                  >
                    <Text style={[styles.oauthTxt, { color: palette.textPrimary }]}>
                      {t("acctGithub")}
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t("acctEmailLabel")}
                  placeholderTextColor={palette.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={[
                    styles.input,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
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
                      color: palette.textPrimary,
                      backgroundColor: palette.bgElevated,
                      borderColor: palette.borderSubtle,
                    },
                  ]}
                />

                <View style={styles.btnRow}>
                  <Pressable
                    onPress={() => handleEmailAuth("signin")}
                    disabled={authBusy}
                    style={[styles.primaryBtn, { backgroundColor: palette.accent, flex: 1 }]}
                  >
                    {authBusy ? (
                      <ActivityIndicator size="small" color={palette.accentText} />
                    ) : (
                      <Text style={[styles.primaryBtnTxt, { color: palette.accentText }]}>
                        {t("acctSignInBtn")}
                      </Text>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => handleEmailAuth("signup")}
                    disabled={authBusy}
                    style={[
                      styles.secondaryBtn,
                      { borderColor: palette.borderStrong, flex: 1 },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnTxt, { color: palette.textPrimary }]}>
                      {t("acctSignUpBtn")}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.auxLinkRow}>
                  <Pressable onPress={() => handleEmailLinkAction("magic")} disabled={authBusy}>
                    <Text style={[styles.auxLinkTxt, { color: palette.accent }]}>
                      {t("acctMagicBtn")}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => handleEmailLinkAction("reset")} disabled={authBusy}>
                    <Text style={[styles.auxLinkTxt, { color: palette.textSecondary }]}>
                      {t("acctForgotBtn")}
                    </Text>
                  </Pressable>
                </View>

                {authFeedback ? (
                  <Text
                    style={[
                      styles.feedbackTxt,
                      {
                        color:
                          authFeedback.tone === "ok" ? palette.positive : palette.negative,
                      },
                    ]}
                  >
                    {authFeedback.text}
                  </Text>
                ) : null}
              </>
            )}
          </View>

          {/* Preferences (Language & Theme) */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t("acctPreferences")}
            </Text>

            <View style={styles.prefBlock}>
              <Text style={[styles.prefLabel, { color: palette.textSecondary }]}>
                {t("acctLanguage")}
              </Text>
              <View style={styles.segRow}>
                {(["en", "zh"] as const).map((code) => {
                  const active = lang === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => {
                        hapticSelect();
                        setLang(code);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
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
                          fontWeight: active ? "700" : "500",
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

            <View style={styles.prefBlock}>
              <Text style={[styles.prefLabel, { color: palette.textSecondary }]}>
                {t("acctTheme")}
              </Text>
              <View style={styles.segRow}>
                {(["dark", "light"] as const).map((m) => {
                  const active = themeMode === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        hapticSelect();
                        setThemeMode(m);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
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
                          fontWeight: active ? "700" : "500",
                          color: active ? palette.accent : palette.textSecondary,
                        }}
                      >
                        {m === "dark" ? t("acctThemeDark") : t("acctThemeLight")}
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
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t("acctWatchlistTitle")}
            </Text>
            <View style={styles.addRow}>
              <TextInput
                value={newTicker}
                onChangeText={setNewTicker}
                placeholder="NVDA, AAPL, VFIAX..."
                placeholderTextColor={palette.textMuted}
                autoCapitalize="characters"
                returnKeyType="done"
                onSubmitEditing={handleAddTicker}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    marginTop: 0,
                    color: palette.textPrimary,
                    backgroundColor: palette.bgElevated,
                    borderColor: palette.borderSubtle,
                  },
                ]}
              />
              <Pressable
                onPress={handleAddTicker}
                style={[styles.addBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}>
                  {t("acctWatchlistAdd")}
                </Text>
              </Pressable>
            </View>

            <View style={styles.chipWrap}>
              {watchlist.map((sym) => (
                <View
                  key={sym}
                  style={[
                    styles.wlChip,
                    { backgroundColor: palette.bgElevated, borderColor: palette.borderSubtle },
                  ]}
                >
                  <EntityAvatar symbol={sym} size={18} />
                  <Text style={{ color: palette.textPrimary, fontSize: 12.5, fontWeight: "600" }}>
                    {sym}
                  </Text>
                  <Pressable
                    onPress={() => {
                      hapticImpact("light");
                      removeWatchlistSymbol(sym);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`${t("a11yClose")} ${sym}`}
                  >
                    <IconClose size={13} color={palette.textMuted} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>

          {/* Optional Free Gemini AI Key */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t("acctGeminiTitle")}
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textSecondary }]}>
              {t("acctGeminiSub")}
            </Text>
            <View style={styles.addRow}>
              <TextInput
                value={keyDraft}
                onChangeText={(txt) => {
                  setKeyDraft(txt);
                  if (keyFeedback) setKeyFeedback(null);
                }}
                placeholder="AIza..."
                placeholderTextColor={palette.textMuted}
                secureTextEntry
                autoCapitalize="none"
                style={[
                  styles.input,
                  {
                    flex: 1,
                    marginTop: 0,
                    color: palette.textPrimary,
                    backgroundColor: palette.bgElevated,
                    borderColor: palette.borderSubtle,
                  },
                ]}
              />
              <Pressable
                onPress={handleSaveKey}
                style={[styles.addBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.accentText, fontWeight: "700", fontSize: 13 }}>
                  {t("acctGeminiSave")}
                </Text>
              </Pressable>
            </View>
            {geminiKey ? (
              <Pressable onPress={handleClearKey} style={styles.clearKeyBtn}>
                <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: "600" }}>
                  {t("acctGeminiClear")}
                </Text>
              </Pressable>
            ) : null}
            {keyFeedback ? (
              <Text style={[styles.feedbackTxt, { color: palette.positive }]}>{keyFeedback}</Text>
            ) : null}
          </View>

          {/* Security & Data Controls */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
            ]}
          >
            <Pressable
              onPress={() => {
                hapticImpact("medium");
                lockInviteGate();
              }}
              style={[styles.dangerRow, { borderBottomColor: palette.borderSubtle }]}
            >
              <IconLock size={16} color={palette.textSecondary} />
              <Text style={[styles.dangerTxt, { color: palette.textPrimary }]}>
                {t("acctLockApp")}
              </Text>
            </Pressable>

            <Pressable onPress={confirmWipe} style={[styles.dangerRow, { borderBottomWidth: 0 }]}>
              <IconTrash size={16} color={palette.negative} />
              <Text style={[styles.dangerTxt, { color: palette.negative }]}>
                {t("acctDeleteData")}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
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
    padding: 8,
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  sectionSub: {
    fontSize: 12.5,
    marginTop: 3,
    lineHeight: 18,
  },
  userEmail: {
    fontSize: 17,
    fontWeight: "700",
    marginTop: 4,
  },
  userMeta: {
    fontSize: 12.5,
    marginTop: 2,
  },
  oauthCol: {
    gap: 8,
    marginTop: 14,
  },
  oauthBtn: {
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
  },
  oauthTxt: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  input: {
    marginTop: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  primaryBtn: {
    paddingVertical: 12,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnTxt: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  secondaryBtn: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnTxt: {
    fontSize: 13,
    fontWeight: "600",
  },
  auxLinkRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingHorizontal: 2,
  },
  auxLinkTxt: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  feedbackTxt: {
    fontSize: 12.5,
    marginTop: 10,
    lineHeight: 17,
  },
  prefBlock: {
    marginTop: 14,
    gap: 8,
  },
  prefLabel: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  segRow: {
    flexDirection: "row",
    gap: 8,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
  },
  addRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  addBtn: {
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },
  clearKeyBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  wlChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  dangerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dangerTxt: {
    fontSize: 14,
    fontWeight: "600",
  },
});
