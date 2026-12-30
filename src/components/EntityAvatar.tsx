import { useCallback, useMemo, useState } from "react";
import {
  Image,
  type ImageLoadEvent,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { useApp } from "../store/AppContext";
import type { ThemeMode } from "../theme/tokens";
import {
  type EntityIconSpec,
  type InstitutionIconInput,
  getCachedIconUrl,
  getInstitutionIconSpec,
  getTickerIconSpec,
  rememberFailedIconUrl,
  rememberResolvedIconUrl,
  resolveIconCandidates,
} from "../utils/entityIcons";

export interface EntityAvatarProps {
  symbol: string;
  sector?: string | null;
  size?: number;
  themeMode?: ThemeMode;
  style?: StyleProp<ViewStyle>;
}

export interface InstitutionAvatarProps {
  institution: InstitutionIconInput;
  size?: number;
  themeMode?: ThemeMode;
  style?: StyleProp<ViewStyle>;
}

interface BaseAvatarProps {
  spec: EntityIconSpec;
  size: number;
  themeMode?: ThemeMode;
  style?: StyleProp<ViewStyle>;
}

interface LoadState {
  cacheKey: string;
  retryTick: number;
  loadedUrl: string | null;
}

function getShapeRadii(shape: EntityIconSpec["shape"], px: number): ViewStyle {
  if (shape === "circle") {
    return { borderRadius: px / 2 };
  }
  if (shape === "shield") {
    const topR = Math.max(4, Math.round(px * 0.28));
    const botR = Math.max(6, Math.round(px * 0.44));
    return {
      borderTopLeftRadius: topR,
      borderTopRightRadius: topR,
      borderBottomLeftRadius: botR,
      borderBottomRightRadius: botR,
    };
  }
  return { borderRadius: Math.max(4, Math.round(px * 0.26)) };
}

function BaseEntityAvatar({ spec, size, themeMode, style }: BaseAvatarProps) {
  const { palette } = useApp();
  const mode = themeMode ?? palette.mode;
  const isLight = mode === "light";

  const px = Math.max(14, Math.min(64, Math.round(size)));
  const fontPx = Math.max(
    8,
    Math.round(px * (spec.monogram.length >= 3 ? 0.3 : spec.monogram.length === 2 ? 0.38 : 0.44))
  );
  const innerPad =
    spec.shape === "circle" ? Math.max(1, Math.round(px * 0.06)) : Math.max(2, Math.round(px * 0.12));
  const imgPx = Math.max(8, px - innerPad * 2 - 2);

  const [loadState, setLoadState] = useState<LoadState>(() => {
    const cached = getCachedIconUrl(spec.cacheKey);
    return {
      cacheKey: spec.cacheKey,
      retryTick: 0,
      loadedUrl: cached,
    };
  });

  const cachedAtRender = getCachedIconUrl(spec.cacheKey);
  const isSameKey = loadState.cacheKey === spec.cacheKey;
  const effectiveTick = isSameKey ? loadState.retryTick : 0;
  const effectiveLoadedUrl = isSameKey ? loadState.loadedUrl : cachedAtRender;

  // Re-evaluate candidate chain when spec changes or after a failure marks a URL as failed
  const candidates = useMemo(() => {
    void effectiveTick;
    return resolveIconCandidates(spec);
  }, [spec, effectiveTick]);

  const currentUrl = candidates[0] ?? null;

  const isLoaded = Boolean(
    currentUrl &&
      (effectiveLoadedUrl === currentUrl || (cachedAtRender === currentUrl && effectiveTick === 0))
  );

  const handleError = useCallback(() => {
    if (!currentUrl) return;
    rememberFailedIconUrl(currentUrl);
    setLoadState((prev) => ({
      cacheKey: spec.cacheKey,
      retryTick: (prev.cacheKey === spec.cacheKey ? prev.retryTick : 0) + 1,
      loadedUrl: null,
    }));
  }, [currentUrl, spec.cacheKey]);

  const handleLoad = useCallback(
    (ev: ImageLoadEvent) => {
      if (!currentUrl) return;
      const src = ev?.nativeEvent?.source;
      if (
        src &&
        typeof src.width === "number" &&
        typeof src.height === "number" &&
        src.width > 0 &&
        src.height > 0 &&
        (src.width <= 1 || src.height <= 1)
      ) {
        handleError();
        return;
      }
      rememberResolvedIconUrl(spec.cacheKey, currentUrl);
      setLoadState((prev) => ({
        cacheKey: spec.cacheKey,
        retryTick: prev.cacheKey === spec.cacheKey ? prev.retryTick : 0,
        loadedUrl: currentUrl,
      }));
    },
    [currentUrl, handleError, spec.cacheKey]
  );

  const activePalette = isLight ? spec.lightPalette : spec.palette;
  const shapeStyle = getShapeRadii(spec.shape, px);
  const loadedBorderColor = isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(148, 163, 184, 0.36)";

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.container,
        shapeStyle,
        {
          width: px,
          height: px,
          backgroundColor: isLoaded ? "#ffffff" : activePalette.bg,
          borderColor: isLoaded ? loadedBorderColor : activePalette.border,
        },
        style,
      ]}
    >
      {!isLoaded ? (
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[
            styles.monogram,
            {
              color: activePalette.fg,
              fontSize: fontPx,
              lineHeight: fontPx + 2,
            },
          ]}
        >
          {spec.monogram}
        </Text>
      ) : null}

      {currentUrl ? (
        <View
          pointerEvents="none"
          style={[
            styles.plate,
            {
              padding: innerPad,
              opacity: isLoaded ? 1 : 0,
            },
          ]}
        >
          <Image
            key={currentUrl}
            source={{ uri: currentUrl }}
            resizeMode="contain"
            onLoad={handleLoad}
            onError={handleError}
            style={{ width: imgPx, height: imgPx }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function EntityAvatar({
  symbol,
  sector,
  size = 28,
  themeMode,
  style,
}: EntityAvatarProps) {
  const spec = useMemo(() => getTickerIconSpec(symbol, sector), [symbol, sector]);
  return <BaseEntityAvatar spec={spec} size={size} themeMode={themeMode} style={style} />;
}

export function InstitutionAvatar({
  institution,
  size = 28,
  themeMode,
  style,
}: InstitutionAvatarProps) {
  const cik = institution.cik ?? "";
  const name = institution.name ?? institution.institution_name ?? "";
  const categoryLabel =
    institution.categoryLabel ??
    institution.category_label ??
    institution.institution_category ??
    "";
  const ticker = institution.ticker ?? institution.symbol ?? "";
  const websiteDomain =
    institution.websiteDomain ?? institution.website_domain ?? institution.website ?? "";

  const spec = useMemo(
    () =>
      getInstitutionIconSpec({
        cik,
        name,
        categoryLabel,
        ticker,
        websiteDomain,
      }),
    [cik, name, categoryLabel, ticker, websiteDomain]
  );
  return <BaseEntityAvatar spec={spec} size={size} themeMode={themeMode} style={style} />;
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    flexShrink: 0,
  },
  monogram: {
    fontWeight: "700",
    letterSpacing: -0.3,
    textAlign: "center",
  },
  plate: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
});
