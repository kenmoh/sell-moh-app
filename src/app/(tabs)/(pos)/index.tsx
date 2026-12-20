import { fetchBusinessSettings } from "@/api/business";
import { addToCart } from "@/api/cart";
import { fetchProducts, fetchTenantCategories } from "@/api/inventory";
import { Button } from "@/components/button";
import Card from "@/components/card";
import CartSheet from "@/components/cart-sheet";
import DraggableCart from "@/components/draggable-cart";
import ExpandableFAB from "@/components/expandable-fab";
import NewCartSheet from "@/components/new-cart-sheet";
import PendingPaymentsSheet from "@/components/pending-payments-sheet";
import Pill from "@/components/pill";
import SearchInput from "@/components/search-input";
import StoreSwitcher from "@/components/store-switcher";
import { ColorPalette, Colors } from "@/constants/theme";
import useCartStore from "@/hooks/use-cart-store";
import { useQuickCreateCart } from "@/hooks/use-quick-create-cart";
import { useToast } from "@/hooks/use-toast";
import { usePendingPayments } from "@/hooks/usePendingPayments";
import { useSession } from "@/lib/ctx";
import { useActiveStore } from "@/lib/store-context";
import { Product } from "@/types/product-types";
import { Lucide } from "@react-native-vector-icons/lucide";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PAGE_SIZE = 20;
const SEARCH_MIN_LENGTH = 3;

const POSScreen = () => {
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const colors: ColorPalette = Colors[isDark ? "dark" : "light"];
  const flatListRef = useRef<FlatList>(null);
  const queryClient = useQueryClient();

  const { resolvedStoreId: activeStoreId } = useActiveStore();
  const { user } = useSession();

  // Owner-managed visibility for cashier tips. The provider already caches
  // business settings under this key, so this shares the same request.
  const { data: businessSettings } = useQuery({
    queryKey: ["business-settings"],
    queryFn: fetchBusinessSettings,
    staleTime: 5 * 60 * 1000,
  });
  const showTips = businessSettings?.show_tips === true;

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("");
  const [pendingSheetVisible, setPendingSheetVisible] = useState(false);
  const [newCartSheetVisible, setNewCartSheetVisible] = useState(false);
  const [cartSheetVisible, setCartSheetVisible] = useState(false);

  const cartTotalItems = useCartStore((s) => s.totalItems());
  const { count: pendingCount } = usePendingPayments();
  const toast = useToast();
  const { mutate: quickCreateCart } = useQuickCreateCart(
    activeStoreId || user?.store_id || "",
    () => setCartSheetVisible(true),
  );

  const handleCreateCartFromToast = () => {
    if (user?.auto_create_cart) {
      quickCreateCart();
    } else {
      setNewCartSheetVisible(true);
    }
  };

  const debounceTimer = useRef<ReturnType<typeof setTimeout>>(null);

  const handleSearchChange = useCallback((text: string) => {
    setSearch(text);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (text.length >= SEARCH_MIN_LENGTH || text.length === 0) {
      debounceTimer.current = setTimeout(() => {
        setDebouncedSearch(text);
      }, 400);
    }
  }, []);

  const handleSearchClear = useCallback(() => {
    setSearch("");
    setDebouncedSearch("");
  }, []);

  const { data: categoriesData } = useQuery({
    queryKey: ["categories", activeStoreId],
    queryFn: () => fetchTenantCategories(activeStoreId),
    enabled: !!activeStoreId,
  });

  useEffect(() => {
    if (activeStoreId) {
      useCartStore.getState().switchStore(activeStoreId);
    }
  }, [activeStoreId]);

  const categories = categoriesData ?? [];

  const {
    data: productsData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPending,
    isRefetching,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["products", debouncedSearch, activeCategory, activeStoreId],
    queryFn: ({ pageParam = 1 }) =>
      fetchProducts(activeStoreId, {
        page: pageParam,
        page_size: PAGE_SIZE,
        search: debouncedSearch || undefined,
        category: activeCategory || undefined,
      }),
    getNextPageParam: (lastPage, allPages) => {
      const loadedItems = allPages.reduce(
        (acc, p) => acc + (p.data?.length ?? 0),
        0,
      );
      return loadedItems < lastPage.total ? allPages.length + 1 : undefined;
    },
    initialPageParam: 1,
    enabled: !!activeStoreId,
  });

  const allProducts = useMemo(
    () =>
      productsData?.pages.flatMap((p) => p.data ?? []).filter(Boolean) ?? [],
    [productsData],
  );

  const mappedProducts: Product[] = useMemo(
    () =>
      allProducts.map((p) => ({
        id: p.id,
        public_id: p.public_id,
        name: p.name,
        description: p.sku ?? "",
        price: p.selling_price,
        in_stock: p.qty,
        reorder_point: p.reorder_point ?? 0,
        expiry_date: p.expiry_date ?? null,
        block_sale_after_expiry: p.block_sale_after_expiry ?? false,
        category: categories.find((c) => c.name === p.category),
        taxes: p.taxes ?? [],
      })),
    [allProducts, categories],
  );

  const carts = useCartStore((s) => s.carts);
  const activeCartId = useCartStore((s) => s.activeCartId);

  const cartQuantities = useMemo(() => {
    const cart = carts.find((c) => c.id === activeCartId);
    const map: Record<string, number> = {};
    for (const item of cart?.items ?? []) {
      map[item.product.id] = (map[item.product.id] ?? 0) + item.quantity;
    }
    return map;
  }, [carts, activeCartId]);

  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const hasActiveFilters = debouncedSearch !== "" || activeCategory !== "";

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top", "left", "right"]}
    >
      <FlatList
        ref={flatListRef}
        data={mappedProducts}
        numColumns={2}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[0]}
        onEndReached={mappedProducts.length > 0 ? handleEndReached : undefined}
        onEndReachedThreshold={0.5}
        refreshing={isRefetching}
        onRefresh={() => {
          refetch();
          queryClient.invalidateQueries({ queryKey: ["carts"] });
        }}
        ListHeaderComponent={
          <View style={{ backgroundColor: colors.background }}>
            {/* Top Branding & Header Row */}
            <View style={styles.headerRow}>
              <View>
                <Text style={[styles.headerTitle, { color: colors.text }]}>
                  Storefront
                </Text>
                <StoreSwitcher mode="store" />
              </View>

              <View style={styles.headerActions}>
                {pendingCount > 0 && (
                  <Pressable
                    onPress={() => setPendingSheetVisible(true)}
                    style={[
                      styles.scanIconButton,
                      {
                        backgroundColor: colors.card,
                        borderColor: isDark ? "#282b32" : "#eef0f4",
                        position: "relative",
                      },
                    ]}
                  >
                    <Lucide name="clock" size={20} color="#f59e0b" />
                    <View
                      style={[
                        styles.pendingBadge,
                        { backgroundColor: "#ef4444" },
                      ]}
                    >
                      <Text style={styles.pendingBadgeText}>
                        {pendingCount}
                      </Text>
                    </View>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => router.push("/(tabs)/(pos)/scan")}
                  style={[
                    styles.scanIconButton,
                    {
                      backgroundColor: colors.card,
                      borderColor: isDark ? "#282b32" : "#eef0f4",
                    },
                  ]}
                >
                  <Lucide name="scan-qr-code" size={20} color="#3b82f6" />
                </Pressable>
                {showTips &&
                  (user?.permissions ?? []).includes("tips:read") && (
                    <Pressable
                      onPress={() => router.push("/(tabs)/(pos)/tips")}
                      style={[
                        styles.scanIconButton,
                        {
                          backgroundColor: colors.card,
                          borderColor: isDark ? "#282b32" : "#eef0f4",
                        },
                      ]}
                    >
                      <Lucide name="gift" size={20} color="#3b82f6" />
                    </Pressable>
                  )}
              </View>
            </View>

            {/* Sticky Search & Category Bar Wrapper */}
            <View
              style={[
                styles.stickyControlsWrapper,
                {
                  backgroundColor: colors.background,
                  borderBottomColor: isDark ? "#22252a" : "#f0f2f5",
                },
              ]}
            >
              {/* Category Pills */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoriesContainer}
              >
                <Pill
                  label="All"
                  active={activeCategory === ""}
                  onPress={() => setActiveCategory("")}
                  color="#3b82f6"
                />
                {categories.map((cat) => (
                  <Pill
                    key={cat.id}
                    label={cat.name}
                    active={cat.id === activeCategory}
                    onPress={() =>
                      setActiveCategory(cat.id === activeCategory ? "" : cat.id)
                    }
                    color="#3b82f6"
                  />
                ))}
              </ScrollView>

              {/* Search Bar */}
              <View style={styles.searchRow}>
                <SearchInput
                  value={search}
                  onChangeText={handleSearchChange}
                  placeholder="Search products..."
                  containerStyle={{ flex: 1 }}
                  onClear={handleSearchClear}
                />
              </View>
            </View>
          </View>
        }
        columnWrapperStyle={styles.columnWrapper}
        renderItem={({ item }) => (
          <Card
            product={item}
            cartQuantity={cartQuantities[item.id] ?? 0}
            onPress={async () => {
              const state = useCartStore.getState();
              const cartId = state.activeCartId;
              // Local (offline) carts are disabled for now. Every sale must
              // use a server cart so checkout can price and record it.
              if (!cartId || cartId.startsWith("local-")) {
                toast.action(
                  "No Cart Active",
                  "Create a cart first before adding products.",
                  [
                    {
                      label: "Create Cart",
                      onPress: handleCreateCartFromToast,
                    },
                    { label: "Dismiss", onPress: () => {} },
                  ],
                  "warning",
                );
                return;
              }
              addToCart(cartId, { product_id: item.id })
                .then((res) => {
                  state.addItemToCart(
                    cartId,
                    {
                      ...item,
                      public_id: item.public_id ?? res.product_public_id,
                    },
                    1,
                    res.id,
                  );
                })
                .catch((error) => {
                  toast.error(
                    "Couldn't add item",
                    error?.message ?? "Please try again.",
                  );
                });
            }}
          />
        )}
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator
              color={colors.buttonPrimary}
              style={{ paddingVertical: 20 }}
            />
          ) : undefined
        }
        ListEmptyComponent={
          isPending ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator color={colors.buttonPrimary} size="large" />
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <View
                style={[
                  styles.emptyIconBadge,
                  { backgroundColor: colors.backgroundElement },
                ]}
              >
                <Lucide
                  name="package-search"
                  size={32}
                  color={colors.textSecondary}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No Products Found
              </Text>
              <Text
                style={[styles.emptySubtitle, { color: colors.textSecondary }]}
              >
                {debouncedSearch
                  ? `No products matching "${debouncedSearch}"`
                  : "No items available."}
              </Text>
              {hasActiveFilters && (
                <Button
                  onPress={() => {
                    setSearch("");
                    setDebouncedSearch("");
                    setActiveCategory("");
                  }}
                  size="sm"
                  title="Reset Catalog"
                />
              )}
            </View>
          )
        }
        contentContainerStyle={{ paddingBottom: 100 }}
      />

      {/* Floating Action Controls */}
      <DraggableCart />
      <ExpandableFAB activeStoreId={activeStoreId} />

      {/* Pending Payments Sheet */}
      <PendingPaymentsSheet
        visible={pendingSheetVisible}
        onVisibleChange={setPendingSheetVisible}
      />

      <CartSheet
        visible={cartSheetVisible}
        onVisibleChange={setCartSheetVisible}
      />

      {/* New Cart Sheet */}
      <NewCartSheet
        visible={newCartSheetVisible}
        onVisibleChange={setNewCartSheetVisible}
        storeId={activeStoreId}
        onCartCreated={() => {}}
      />
    </SafeAreaView>
  );
};

export default POSScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  scanIconButton: {
    width: 42,
    height: 42,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  pendingBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  pendingBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
  },
  stickyControlsWrapper: {
    paddingTop: 4,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  categoriesContainer: {
    paddingHorizontal: 16,
    gap: 8,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 8,
  },
  columnWrapper: {
    paddingHorizontal: 11,
    marginVertical: 4,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
    marginBottom: 18,
  },
  storeSelector: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  sheetHeader: {
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 4,
  },
  sheetSubtitle: {
    fontSize: 14,
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pillText: {
    fontSize: 13,
    fontWeight: "600",
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 20,
  },
});
