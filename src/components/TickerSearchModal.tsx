import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  type UniverseInstrument,
  fetchLiveUniverse,
  searchLiveSymbols,
} from "../services/apiClient";
import { formatLocalizedApiError, useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { hapticSelect } from "../utils/haptics";
import { EntityAvatar } from "./EntityAvatar";
import { IconClose, IconPin, IconResearch } from "./Icons";
import { SkeletonBlock } from "./SkeletonBlock";

export function TickerSearchModal() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    palette,
    lang,
    t,
    searchModalOpen,
    setSearchModalOpen,
    setActiveSymbol,
    watchlist,
    toggleWatchlistSymbol,
  } = useApp();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UniverseInstrument[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);

  useEffect(() => {
    if (!searchModalOpen) return;
    let alive = true;
    const clean = query.trim();
    setLoadError(null);

    if (!clean) {
      setLoading(true);
      fetchLiveUniverse()
        .then((res) => {
          if (alive) setResults((res.instruments || []).slice(0, 24));
        })
        .catch((err) => {
          if (alive) setLoadError(formatLocalizedApiError(err, lang));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
      return () => {
        alive = false;
      };
    }

    const timer = setTimeout(() => {
      setLoading(true);
      searchLiveSymbols(clean)
        .then((list) => {
          if (alive) setResults(list.slice(0, 30));
        })
        .catch((err) => {
          if (alive) setLoadError(formatLocalizedApiError(err, lang));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 220);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, searchModalOpen, retrySeq, lang]);

  const handleSelect = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    hapticSelect();
    setActiveSymbol(clean);
    setSearchModalOpen(false);
    setQuery("");
    router.push("/(tabs)/research");
  };

  const handleSubmit = () => {
    if (results.length > 0 && results[0]?.symbol) {
      handleSelect(results[0].symbol);
      return;
    }
    const clean = query.trim();
    if (/^[A-Za-z0-9.-]{1,14}$/.test(clean)) {
      handleSelect(clean);
    }
  };

  return (
    <Modal
      visible={searchModalOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setSearchModalOpen(false)}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[
          styles.container,
          { backgroundColor: palette.bgCanvas, paddingTop: Math.max(insets.top, 16) },
        ]}
      >
        <View style={[styles.searchHeader, { borderBottomColor: palette.borderSubtle }]}>
          <View
            style={[
              styles.inputWrap,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderStrong },
            ]}
          >
            <IconResearch size={16} color={palette.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("searchPlaceholder")}
              placeholderTextColor={palette.textMuted}
              autoFocus
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={handleSubmit}
              style={[styles.input, { color: palette.textPrimary }]}
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => setQuery("")}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("searchClear")}
                style={styles.clearInline}
              >
                <IconClose size={14} color={palette.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => setSearchModalOpen(false)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("a11yClose")}
            style={styles.closeBtn}
          >
            <IconClose size={20} color={palette.textSecondary} />
          </Pressable>
        </View>

        {loading && results.length === 0 ? (
          <View style={styles.skeletonWrap}>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <SkeletonBlock key={n} height={52} palette={palette} />
            ))}
          </View>
        ) : loadError ? (
          <View style={styles.emptyBox}>
            <Text style={{ color: palette.negative, fontSize: 13, textAlign: "center" }}>
              {loadError}
            </Text>
            <Pressable
              onPress={() => setRetrySeq((s) => s + 1)}
              style={[
                styles.retryBtn,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <Text style={{ color: palette.accent, fontSize: 12.5, fontWeight: "700" }}>
                {t("pulseRetry")}
              </Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item, i) => `${item.symbol}-${i}`}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={[
              styles.listPad,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}
            ListHeaderComponent={
              !query.trim() && watchlist.length > 0 ? (
                <View style={styles.quickSection}>
                  <Text style={[styles.quickTitle, { color: palette.textMuted }]}>
                    {t("pulseWatchlist")}
                  </Text>
                  <View style={styles.quickWrap}>
                    {watchlist.slice(0, 12).map((sym) => (
                      <Pressable
                        key={sym}
                        onPress={() => handleSelect(sym)}
                        style={({ pressed }) => [
                          styles.quickChip,
                          {
                            backgroundColor: pressed ? palette.bgElevated : palette.bgSurface,
                            borderColor: palette.borderSubtle,
                          },
                        ]}
                      >
                        <EntityAvatar symbol={sym} size={18} />
                        <Text style={[styles.quickSym, { color: palette.textPrimary }]}>{sym}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={{ color: palette.textMuted, fontSize: 13, textAlign: "center" }}>
                  {query.trim() ? t("searchNoMatches") : t("searchEmpty")}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const pinned = watchlist.includes(item.symbol.toUpperCase());
              return (
                <Pressable
                  onPress={() => handleSelect(item.symbol)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: pressed ? palette.bgElevated : palette.bgSurface,
                      borderColor: palette.borderSubtle,
                    },
                  ]}
                >
                  <EntityAvatar
                    symbol={item.symbol}
                    sector={item.sector || item.universe}
                    size={30}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.symRow}>
                      <Text style={[styles.sym, { color: palette.textPrimary }]} numberOfLines={1}>
                        {item.symbol}
                      </Text>
                      {item.universe ? (
                        <Text
                          style={[
                            styles.badge,
                            { color: palette.accent, backgroundColor: palette.accentSoft },
                          ]}
                        >
                          {item.universe}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={[styles.name, { color: palette.textSecondary }]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      hapticSelect();
                      toggleWatchlistSymbol(item.symbol);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={pinned ? t("resPinned") : t("resPin")}
                    style={[
                      styles.pinBtn,
                      {
                        borderColor: pinned ? palette.accent : palette.borderSubtle,
                        backgroundColor: pinned ? palette.accentSoft : "transparent",
                      },
                    ]}
                  >
                    <IconPin
                      size={14}
                      color={pinned ? palette.accent : palette.textMuted}
                      filled={pinned}
                    />
                  </Pressable>
                </Pressable>
              );
            }}
          />
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 15,
  },
  clearInline: {
    padding: 4,
  },
  closeBtn: {
    padding: 8,
  },
  skeletonWrap: {
    padding: 16,
    gap: 10,
  },
  emptyBox: {
    padding: 36,
    alignItems: "center",
    gap: 12,
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  listPad: {
    padding: 14,
    gap: 8,
  },
  quickSection: {
    marginBottom: 6,
    gap: 7,
  },
  quickTitle: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    paddingHorizontal: 2,
  },
  quickWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 6,
    paddingRight: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  quickSym: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: 13,
    borderRadius: RADII.md,
    borderWidth: 1,
    gap: 12,
  },
  symRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  sym: {
    fontSize: 15,
    fontWeight: "700",
  },
  badge: {
    fontSize: 10.5,
    fontWeight: "600",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  name: {
    fontSize: 12.5,
    marginTop: 2,
  },
  pinBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
