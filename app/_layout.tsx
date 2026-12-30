import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountSheet } from "../src/components/AccountSheet";
import { InviteGateModal } from "../src/components/InviteGateModal";
import { TickerSearchModal } from "../src/components/TickerSearchModal";
import { AppProvider, useApp } from "../src/store/AppContext";

function RootShell() {
  const { ready, inviteUnlocked, palette } = useApp();

  if (!ready) {
    return (
      <View style={[styles.splash, { backgroundColor: palette.bgCanvas }]}>
        <StatusBar style={palette.statusBarStyle} />
        <ActivityIndicator color={palette.accent} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
      <StatusBar style={palette.statusBarStyle} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bgCanvas } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="auth/callback" />
      </Stack>
      {!inviteUnlocked ? <InviteGateModal /> : null}
      <AccountSheet />
      <TickerSearchModal />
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
  root: { flex: 1 },
  splash: { flex: 1, alignItems: "center", justifyContent: "center" },
});
