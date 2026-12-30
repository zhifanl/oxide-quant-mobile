import { Tabs } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  IconCoach,
  IconPortfolio,
  IconPulse,
  IconResearch,
} from "../../src/components/Icons";
import { TopHeader } from "../../src/components/TopHeader";
import { useApp } from "../../src/store/AppContext";
import { hapticSelect } from "../../src/utils/haptics";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { palette, t } = useApp();

  // Respect edge-to-edge bottom navigation insets on both iOS and Android
  const bottomPad = Math.max(insets.bottom, Platform.OS === "ios" ? 12 : 8);

  return (
    <View style={[styles.shell, { backgroundColor: palette.bgCanvas }]}>
      <TopHeader />
      <Tabs
        screenListeners={{
          tabPress: () => hapticSelect(),
        }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textMuted,
          tabBarStyle: {
            backgroundColor: palette.tabBarBg,
            borderTopColor: palette.tabBarBorder,
            borderTopWidth: StyleSheet.hairlineWidth,
            height: 58 + bottomPad,
            paddingTop: 6,
            paddingBottom: bottomPad,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "600",
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("tabPulse"),
            tabBarIcon: ({ color }) => <IconPulse size={21} color={String(color)} />,
          }}
        />
        <Tabs.Screen
          name="research"
          options={{
            title: t("tabResearch"),
            tabBarIcon: ({ color }) => <IconResearch size={21} color={String(color)} />,
          }}
        />
        <Tabs.Screen
          name="portfolio"
          options={{
            title: t("tabPortfolio"),
            tabBarIcon: ({ color }) => <IconPortfolio size={21} color={String(color)} />,
          }}
        />
        <Tabs.Screen
          name="coach"
          options={{
            title: t("tabCoach"),
            tabBarIcon: ({ color }) => <IconCoach size={21} color={String(color)} />,
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
});
