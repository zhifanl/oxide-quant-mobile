import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export function hapticSelect(): void {
  if (Platform.OS === "web") return;
  Haptics.selectionAsync().catch(() => {});
}

export function hapticImpact(style: "light" | "medium" = "light"): void {
  if (Platform.OS === "web") return;
  const weight =
    style === "medium"
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Light;
  Haptics.impactAsync(weight).catch(() => {});
}

export function hapticNotify(kind: "success" | "warning" | "error"): void {
  if (Platform.OS === "web") return;
  const type =
    kind === "success"
      ? Haptics.NotificationFeedbackType.Success
      : kind === "warning"
      ? Haptics.NotificationFeedbackType.Warning
      : Haptics.NotificationFeedbackType.Error;
  Haptics.notificationAsync(type).catch(() => {});
}
