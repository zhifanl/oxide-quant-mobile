import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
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
import { useApp } from "../store/AppContext";
import { RADII } from "../theme/tokens";
import { IconClose, IconPin, IconResearch } from "./Icons";

export function TickerSearchModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    palette,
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

  useEffect(() => {
    if (!searchModalOpen) return;
    let alive = true;
    const trimmed = query.trim();

    if (!trimmed) {
      setLoading(true);
      fetchLiveUniverse()
        .then((u) => {
          if (alive) setResults((u.instruments || []).slice(0, 20));
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoading(false);
        });
      return () => {
        alive = false;
      };
    }

    const timer = setTimeout(() => {
      setLoading(true);
      searchLiveSymbols(trimmed)
        .then((items) => {
          if (alive) setResults(items.slice(0, 24));
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 220);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, searchModalOpen]);

  const handleSelect = (symbol: string) => {
    setActiveSymbol(symbol);
    setSearchModalOpen(false);
    setQuery("");
    router.push("/(tabs)/research");
  };

  return (
    <Modal
      visible={searchModalOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setSearchModalOpen(false)}
    >
      <View
        style={[
          styles.container,
          { backgroundColor: palette.bgCanvas, paddingTop: Math.max(insets.top, 14) },
        ]}
      >
        <View style={[styles.searchBar, { borderBottomColor: palette.borderSubtle }]}>
          <View
            style={[
              styles.inputBox,
              { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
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
              onSubmitEditing={() => {
                if (query.trim()) handleSelect(query.trim());
              }}
              style={[styles.input, { color: palette.textPrimary }]}
            />
          </View>
          <Pressable
            onPress={() => setSearchModalOpen(false)}
            style={styles.closeBtn}
            accessibilityLabel="Close search"
          >
            <IconClose size={20} color={palette.textSecondary} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loaderWrap}>
            <ActivityIndicator color={palette.accent} />
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item, idx) => `${item.symbol}_${idx}`}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listPad}
            renderItem={({ item }) => {
              const pinned = watchlist.includes(item.symbol.toUpperCase());
              return (
                <Pressable
                  onPress={() => handleSelect(item.symbol)}
                  style={[
                    styles.row,
                    { backgroundColor: palette.bgSurface, borderColor: palette.borderSubtle },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <View style={styles.symRow}>
                      <Text style={[styles.sym, { color: palette.textPrimary }]}>
                        {item.symbol}
                      </Text>
                      {item.universe ? (
                        <Text
                          style={[
                            styles.tag,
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
                      toggleWatchlistSymbol(item.symbol);
                    }}
                    style={styles.pinBtn}
                  >
                    <IconPin
                      size={17}
                      color={pinned ? palette.accent : palette.textMuted}
                      filled={pinned}
                    />
                  </Pressable>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inputBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
  },
  closeBtn: {
    padding: 6,
  },
  loaderWrap: {
    paddingTop: 40,
    alignItems: "center",
  },
  listPad: {
    padding: 14,
    gap: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  symRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sym: {
    fontSize: 15,
    fontWeight: "700",
  },
  tag: {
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
    padding: 8,
  },
});
