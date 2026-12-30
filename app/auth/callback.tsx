import type { EmailOtpType } from "@supabase/supabase-js";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { exchangeAuthCodeOnce, verifyEmailTokenHash } from "../../src/services/supabase";
import { useApp } from "../../src/store/AppContext";

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{
    code?: string;
    token_hash?: string;
    type?: string;
    error_description?: string;
  }>();
  const router = useRouter();
  const { palette, t } = useApp();
  const [status, setStatus] = useState(() => t("callbackCompleting"));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (typeof params.error_description === "string" && params.error_description.trim()) {
          throw new Error(params.error_description);
        }
        if (typeof params.code === "string" && params.code.trim()) {
          await exchangeAuthCodeOnce(params.code);
        } else if (
          typeof params.token_hash === "string" &&
          params.token_hash.trim() &&
          typeof params.type === "string" &&
          VALID_OTP_TYPES.has(params.type as EmailOtpType)
        ) {
          await verifyEmailTokenHash(params.token_hash.trim(), params.type as EmailOtpType);
        }
        if (alive) {
          router.replace("/(tabs)");
        }
      } catch (err) {
        if (alive) {
          setStatus(err instanceof Error && err.message ? err.message : t("callbackError"));
          setTimeout(() => router.replace("/(tabs)"), 1800);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [params.code, params.token_hash, params.type, params.error_description, router, t]);

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bgCanvas }]}>
      <ActivityIndicator color={palette.accent} size="large" />
      <Text style={[styles.txt, { color: palette.textSecondary }]}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },
  txt: {
    fontSize: 14,
    textAlign: "center",
  },
});
