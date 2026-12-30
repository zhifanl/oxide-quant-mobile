import { Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountSheet } from "../src/components/AccountSheet";
import { InviteGateModal } from "../src/components/InviteGateModal";
import { TickerSearchModal } from "../src/components/TickerSearchModal";
import { AppProvider, useApp } from "../src/store/AppContext";

function RootShell() {
  const { ready, inviteUnlocked, palette } = useApp();
  const pathname = usePathname();
  const isAuthCallback = pathname === "/auth/callback";

  if (!ready) {
    return (
      <View style={[styles.boot, { backgroundColor: palette.bgCanvas }]}>
        <ActivityIndicator color={palette.accent} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      <StatusBar style={palette.mode === "dark" ? "light" : "dark"} />
      {/* Gate tabs completely while locked (except OAuth/Email callback) so background tabs never mount or leak focus */}
      {inviteUnlocked || isAuthCallback ? (
        <>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: palette.bgCanvas },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
          </Stack>
          <AccountSheet />
          <TickerSearchModal />
        </>
      ) : (
        <InviteGateModal />
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  boot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
