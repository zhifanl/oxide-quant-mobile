import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { exchangeAuthCodeOnce } from "../../src/services/supabase";
import { useApp } from "../../src/store/AppContext";

export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const { palette } = useApp();
  const [status, setStatus] = useState("Completing sign-in...");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (params.error_description) {
          setStatus(String(params.error_description));
        } else if (typeof params.code === "string" && params.code) {
          await exchangeAuthCodeOnce(params.code);
        }
      } catch (err) {
        if (alive) setStatus(err instanceof Error ? err.message : "Sign-in callback error");
      } finally {
        if (alive) {
          setTimeout(() => router.replace("/(tabs)"), 350);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [params.code, params.error_description, router]);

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
