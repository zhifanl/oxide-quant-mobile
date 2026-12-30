import { useEffect, useRef } from "react";
import { Animated, type DimensionValue, StyleSheet, type ViewStyle } from "react-native";
import { RADII, type ThemePalette } from "../theme/tokens";

interface SkeletonBlockProps {
  width?: DimensionValue;
  height: number;
  radius?: number;
  palette: ThemePalette;
  style?: ViewStyle;
}

export function SkeletonBlock({
  width = "100%",
  height,
  radius = RADII.md,
  palette,
  style,
}: SkeletonBlockProps) {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        styles.base,
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: palette.bgElevated,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: "hidden",
  },
});
