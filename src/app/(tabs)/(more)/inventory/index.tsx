import {
  fetchProducts,
  fetchTenantCategories,
  restoreProduct,
} from "@/api/inventory";
import AdjustStockSheet from "@/components/adjust-stock-sheet";
import InventoryCard, {
  InventoryItem,
  StatusType,
} from "@/components/inventory-card";
import Pill from "@/components/pill";
import SearchInput from "@/components/search-input";
import StoreSwitcher from "@/components/store-switcher";
import {
  ColorPalette,
  Colors,
  Radius,
  Spacing,
  Typography,
} from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import { useActiveStore } from "@/lib/store-context";
import Add from "@expo/material-symbols/add.xml";
import Upload from "@expo/material-symbols/upload_file.xml";
import { Lucide } from "@react-native-vector-icons/lucide";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";

const PAGE_SIZE = 20;
const SEARCH_MIN_LENGTH = 3;

const HeaderNav: React.FC<{
  totalCount: number;
  colors: ColorPalette;
  insetsTop: number;
  activeStoreId: string;
}> = ({ totalCount, colors, insetsTop, activeStoreId }) => (
  <View style={[styles.header, { paddingVertical: 5 }]}>
    <View style={{ flex: 1 }}>
      <StoreSwitcher mode="store" />
    </View>
    <View style={styles.headerRight}>
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/(tabs)/(more)/inventory/stock",
            params: { storeId: activeStoreId },
          })
        }
        style={[
          styles.headerIconButton,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Lucide name="bar-chart-3" size={14} color={colors.textSecondary} />
      </Pressable>
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/(tabs)/(more)/inventory/history",
            params: { storeId: activeStoreId },
          })
        }
        style={[
          styles.headerIconButton,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Lucide name="history" size={14} color={colors.textSecondary} />
      </Pressable>
      <View
        style={[
          styles.countBadge,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Text style={[styles.countText, { color: colors.textSecondary }]}>
          {totalCount}
        </Text>
      </View>
    </View>
  </View>
);

const InventoryStats: React.FC<{
  totalItems: number;
  lowStockCount: number;
  outOfStockCount: number;
  statusFilter: StatusType | "All";
  onToggleFilter: (status: StatusType | "All") => void;
  colors: ColorPalette;
  isDark: boolean;
}> = ({
  totalItems,
  lowStockCount,
  outOfStockCount,
  statusFilter,
  onToggleFilter,
  colors,
  isDark,
}) => (
  <View style={styles.statsSection}>
    <View style={styles.statsRow}>
      {[
        {
          label: "Total",
          value: totalItems,
          filter: "All" as const,
          icon: "layers",
        },
        {
          label: "Low Stock",
          value: lowStockCount,
          filter: "Low" as const,
          icon: "alert-triangle",
        },
        {
          label: "Out of Stock",
          value: outOfStockCount,
          filter: "Out" as const,
          icon: "x-circle",
        },
      ].map((stat) => {
        const isActive = statusFilter === stat.filter;
        return (
          <Pressable
            key={stat.label}
            onPress={() => onToggleFilter(stat.filter)}
            style={[
              styles.statCard,
              {
                backgroundColor: isActive
                  ? stat.filter === "Low"
                    ? "rgba(245,158,11,0.12)"
                    : stat.filter === "Out"
                      ? "rgba(239,68,68,0.12)"
                      : "rgba(59,130,246,0.12)"
                  : colors.card,
                borderColor: isActive
                  ? stat.filter === "Low"
                    ? "#f59e0b"
                    : stat.filter === "Out"
                      ? "#ef4444"
                      : "#3b82f6"
                  : "transparent",
                borderWidth: 1,
              },
            ]}
          >
            <View
              style={[
                styles.statIcon,
                {
                  backgroundColor:
                    stat.filter === "Low"
                      ? "rgba(245,158,11,0.15)"
                      : stat.filter === "Out"
                        ? "rgba(239,68,68,0.15)"
                        : "rgba(59,130,246,0.15)",
                },
              ]}
            >
              <Lucide
                name={stat.icon as any}
                size={14}
                color={
                  stat.filter === "Low"
                    ? "#f59e0b"
                    : stat.filter === "Out"
                      ? "#ef4444"
                      : "#3b82f6"
                }
              />
            </View>
            <Text style={[styles.statValue, { color: colors.text }]}>
              {stat.value}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              {stat.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

const CategoryFilter: React.FC<{
  categoriesList: { id: string; name: string }[];
  activeCategory: string;
  onSelectCategory: (id: string) => void;
  colors: ColorPalette;
}> = ({ categoriesList, activeCategory, onSelectCategory, colors }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={styles.categoriesContainer}
  >
    <Pill
      label="All"
      active={activeCategory === ""}
      onPress={() => onSelectCategory("")}
      color="#2563eb"
    />
    {categoriesList.map((cat) => (
      <Pill
        key={cat.id}
        label={cat.name}
        active={cat.id === activeCategory}
        onPress={() =>
          onSelectCategory(cat.id === activeCategory ? "" : cat.id)
        }
        color="#2563eb"
      />
    ))}
  </ScrollView>
);

const EmptyInventoryState: React.FC<{
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  colors: ColorPalette;
}> = ({ hasActiveFilters, onResetFilters, colors }) => (
  <View style={styles.emptyState}>
    <View
      style={[
        styles.emptyIconCircle,
        { backgroundColor: colors.backgroundElement },
      ]}
    >
      <Lucide name="package-search" size={36} color={colors.textSecondary} />
    </View>
    <Text style={[styles.emptyTitle, { color: colors.text }]}>
      No items found
    </Text>
    <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
      Try adjusting your search or category filters.
    </Text>
    {hasActiveFilters && (
      <Pressable
        onPress={onResetFilters}
        style={[
          styles.resetFilterButton,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Text style={[styles.resetFilterText, { color: colors.text }]}>
          Reset all filters
        </Text>
      </Pressable>
    )}
  </View>
);

type ListItemType =
  | { type: "sticky_header" }
  | { type: "inventory_item"; data: InventoryItem };

const InventoryScreen = () => {
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const colors: ColorPalette = Colors[isDark ? "dark" : "light"];
  const insets = useSafeAreaInsets();
  const flatListRef = useRef<FlatList>(null);

  const { resolvedStoreId: activeStoreId } = useActiveStore();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusType | "All">("All");
  const [adjustSheetVisible, setAdjustSheetVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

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

  // Removed products are kept out of the list above and shown in their own
  // section at the bottom. They keep their quantity, so restoring one puts
  // it back with the count it had.
  const { data: removedProducts } = useQuery({
    queryKey: ["products", "removed", activeStoreId],
    queryFn: () =>
      fetchProducts(activeStoreId, {
        page: 1,
        page_size: 50,
        include_deleted: true,
      }),
    enabled: !!activeStoreId,
  });
  const removedProductList = removedProducts?.data ?? [];

  const toast = useToast();
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: (productId: string) => restoreProduct(activeStoreId, productId),
    onSuccess: () => {
      toast.success("Product restored");
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (error: Error) =>
      toast.error("Could not restore product", error.message),
  });

  const totalFromServer = productsData?.pages?.[0]?.total ?? 0;

  const mappedProducts: InventoryItem[] = useMemo(
    () =>
      allProducts.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku ?? "N/A",
        price: p.selling_price,
        stock: p.qty,
        reorder_point: p.reorder_point ?? 0,
        category: p.category ?? "Uncategorized",
        expiry_date: p.expiry_date ?? null,
        expiry_warning_days: p.expiry_warning_days ?? null,
      })),
    [allProducts],
  );

  const getStatus = (item: InventoryItem): StatusType =>
    item.stock === 0
      ? "Out"
      : item.reorder_point > 0 && item.stock <= item.reorder_point
        ? "Low"
        : "In Stock";

  const filteredByStatus = useMemo(() => {
    if (statusFilter === "All") return mappedProducts;
    return mappedProducts.filter((item) => getStatus(item) === statusFilter);
  }, [mappedProducts, statusFilter]);

  const totalItems = totalFromServer;
  const lowStockCount = mappedProducts.filter(
    (i) => getStatus(i) === "Low",
  ).length;
  const outOfStockCount = mappedProducts.filter(
    (i) => getStatus(i) === "Out",
  ).length;

  const flatListData: ListItemType[] = useMemo(() => {
    const items: ListItemType[] = [{ type: "sticky_header" }];
    filteredByStatus.forEach((item) => {
      items.push({ type: "inventory_item", data: item });
    });
    return items;
  }, [filteredByStatus]);

  const handleCardPress = (item: InventoryItem) => {
    router.push({
      pathname: "/(tabs)/(more)/inventory/[id]",
      params: { id: item.id, storeId: activeStoreId },
    });
  };

  const handleQuickAdjust = (item: InventoryItem) => {
    setSelectedItem(item);
    setAdjustSheetVisible(true);
  };

  const handleResetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setActiveCategory("");
    setStatusFilter("All");
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const hasActiveFilters =
    debouncedSearch !== "" || activeCategory !== "" || statusFilter !== "All";

  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={process.env.EXPO_OS === "ios" ? "plus" : Add}
          onPress={() => router.push("/(more)/inventory/add-product")}
        />

        <Stack.Toolbar.Button
          icon={process.env.EXPO_OS === "ios" ? "arrow.up.doc" : Upload}
          onPress={() => router.push("/(tabs)/(more)/inventory/import")}
        />
      </Stack.Toolbar>
      <FlatList
        ref={flatListRef}
        data={flatListData}
        keyExtractor={(item, index) =>
          item.type === "sticky_header" ? "sticky_header" : item.data.id
        }
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
        onEndReached={
          filteredByStatus.length > 0 ? handleEndReached : undefined
        }
        onEndReachedThreshold={0.5}
        refreshing={isRefetching}
        onRefresh={() => {
          refetch();
        }}
        ListHeaderComponent={
          <View style={{ backgroundColor: colors.background }}>
            <InventoryStats
              totalItems={totalItems}
              lowStockCount={lowStockCount}
              outOfStockCount={outOfStockCount}
              statusFilter={statusFilter}
              onToggleFilter={setStatusFilter}
              colors={colors}
              isDark={isDark}
            />
          </View>
        }
        renderItem={({ item }) => {
          if (item.type === "sticky_header") {
            return (
              <View
                style={[
                  styles.stickyControlsWrapper,
                  {
                    backgroundColor: colors.background,
                    borderBottomColor: isDark ? "#22252a" : "#f0f2f5",
                  },
                ]}
              >
                <CategoryFilter
                  categoriesList={categories}
                  activeCategory={activeCategory}
                  onSelectCategory={setActiveCategory}
                  colors={colors}
                />
                <View style={styles.searchSection}>
                  <SearchInput
                    value={search}
                    onChangeText={handleSearchChange}
                    placeholder="Search by product name or SKU..."
                    onClear={handleSearchClear}
                  />
                </View>
              </View>
            );
          }

          return (
            <InventoryCard
              item={item.data}
              onPress={handleCardPress}
              onQuickAdjust={handleQuickAdjust}
            />
          );
        }}
        ListFooterComponent={
          <View
            style={{
              paddingTop: removedProductList.length > 0 ? 24 : 0,
              gap: 10,
            }}
          >
            {removedProductList.length > 0 && (
              <View style={{ paddingHorizontal: 16, gap: 10 }}>
                <Text
                  style={[styles.sectionLabel, { color: colors.textSecondary }]}
                >
                  REMOVED PRODUCTS
                </Text>
                {removedProductList.map((product) => (
                  <View
                    key={product.id}
                    style={[
                      styles.removedRow,
                      { backgroundColor: colors.card },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[styles.removedName, { color: colors.text }]}
                      >
                        {product.name}
                      </Text>
                      <Text
                        style={[
                          styles.removedMeta,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {product.deleted_at
                          ? `Removed ${new Date(product.deleted_at).toLocaleDateString()}`
                          : "Removed"}
                      </Text>
                    </View>
                    <Pressable
                      style={[
                        styles.restoreButton,
                        { borderColor: colors.backgroundElement },
                      ]}
                      disabled={restore.isPending}
                      onPress={() => restore.mutate(product.id)}
                    >
                      <Lucide
                        name="rotate-ccw"
                        size={14}
                        color={colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.restoreText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Restore
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            {isFetchingNextPage && (
              <ActivityIndicator
                color={colors.buttonPrimary}
                style={{ paddingVertical: 20 }}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          isPending ? (
            <ActivityIndicator
              color={colors.buttonPrimary}
              style={{ paddingVertical: 60 }}
              size="large"
            />
          ) : (
            <EmptyInventoryState
              hasActiveFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
              colors={colors}
            />
          )
        }
        contentContainerStyle={{ paddingBottom: 24 }}
      />

      <AdjustStockSheet
        key={selectedItem?.id ?? "none"}
        visible={adjustSheetVisible}
        onVisibleChange={setAdjustSheetVisible}
        productId={selectedItem?.id ?? ""}
        storeId={activeStoreId}
        unitCost={selectedItem?.price ?? 0}
      />
    </View>
  );
};

export default InventoryScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  importActionWrapper: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  importAction: {
    alignItems: "center",
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: Spacing.two,
    minHeight: 64,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  importActionIcon: {
    alignItems: "center",
    borderRadius: Radius.control,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  importActionCopy: { flex: 1, gap: Spacing.half },
  importActionTitle: { fontSize: Typography.body, fontWeight: "700" },
  importActionSubtitle: {
    fontSize: Typography.caption,
    lineHeight: Typography.captionLine,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerTitle: { fontSize: 22, fontWeight: "800" },
  headerSubtitle: { fontSize: 13, fontWeight: "600", marginTop: 2 },
  storeSelector: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerIconButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  countBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  countText: { fontSize: 13, fontWeight: "600" },
  statsSection: { paddingHorizontal: 16, paddingBottom: 12 },
  statsRow: { flexDirection: "row", gap: 8 },
  statCard: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    alignItems: "center",
    gap: 4,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: { fontSize: 18, fontWeight: "800" },
  statLabel: { fontSize: 11, fontWeight: "500" },
  stickyControlsWrapper: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 10,
  },
  categoriesContainer: {
    paddingHorizontal: 16,
    gap: 8,
    paddingTop: 4,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 12,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 17, fontWeight: "700" },
  emptySubtitle: { fontSize: 14, textAlign: "center", lineHeight: 20 },
  resetFilterButton: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  resetFilterText: { fontSize: 14, fontWeight: "600" },
  sheetHeader: { marginBottom: 16 },
  sheetTitle: { fontSize: 18, fontWeight: "700" },
  sheetSubtitle: { fontSize: 13, marginTop: 4 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  pillText: { fontSize: 14, fontWeight: "600" },
  emptyText: { fontSize: 14, textAlign: "center", paddingVertical: 20 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  removedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    padding: 12,
    opacity: 0.8,
  },
  removedName: { fontSize: 15, fontWeight: "600" },
  removedMeta: { fontSize: 12 },
  restoreButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  restoreText: { fontSize: 13, fontWeight: "600" },
});
