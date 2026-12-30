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

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { palette, t } = useApp();

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bgCanvas }]}>
      <TopHeader />
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: palette.bgCanvas },
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textMuted,
          tabBarStyle: {
            backgroundColor: palette.tabBarBg,
            borderTopColor: palette.tabBarBorder,
            borderTopWidth: StyleSheet.hairlineWidth,
            height: 58 + (Platform.OS === "ios" ? Math.max(insets.bottom, 12) : 8),
            paddingTop: 6,
            paddingBottom: Platform.OS === "ios" ? Math.max(insets.bottom, 12) : 8,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "600",
            letterSpacing: 0.1,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("tabPulse"),
            tabBarIcon: ({ color }) => (
              <IconPulse size={20} color={typeof color === "string" ? color : palette.textMuted} />
            ),
          }}
        />
        <Tabs.Screen
          name="research"
          options={{
            title: t("tabResearch"),
            tabBarIcon: ({ color }) => (
              <IconResearch size={20} color={typeof color === "string" ? color : palette.textMuted} />
            ),
          }}
        />
        <Tabs.Screen
          name="portfolio"
          options={{
            title: t("tabPortfolio"),
            tabBarIcon: ({ color }) => (
              <IconPortfolio size={20} color={typeof color === "string" ? color : palette.textMuted} />
            ),
          }}
        />
        <Tabs.Screen
          name="coach"
          options={{
            title: t("tabCoach"),
            tabBarIcon: ({ color }) => (
              <IconCoach size={20} color={typeof color === "string" ? color : palette.textMuted} />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
});
