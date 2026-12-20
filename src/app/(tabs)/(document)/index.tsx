import { fetchPlanLimits } from "@/api/billing";
import { createDocument, getDocuments } from "@/api/document";
import AddDocumentSheet from "@/components/add-document-sheet";
import { Button } from "@/components/button";
import Pill from "@/components/pill";
import PillRow from "@/components/pill-row";
import {
  QuotaIndicator,
  useLimitErrorToast,
} from "@/components/quota-indicator";
import SearchInput from "@/components/search-input";
import { Colors } from "@/constants/theme";
import { useApiErrorToast } from "@/hooks/use-api-error-toast";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/ctx";
import { activeSymbol } from "@/lib/currency";
import { useActiveStore } from "@/lib/store-context";
import {
  Document,
  DocumentCreateRequest,
  DocumentType,
} from "@/types/document-types";
import Add from "@expo/material-symbols/add.xml";
import { Lucide } from "@react-native-vector-icons/lucide";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DOC_TYPES: { label: string; value: DocumentType | "all" }[] = [
  { label: "All", value: "all" },
  { label: "Invoice", value: "invoice" },
  { label: "Quote", value: "quote" },
  { label: "Receipt", value: "receipt" },
  { label: "Purchase Order", value: "purchase_order" },
];
const DOCUMENTS_PAGE_SIZE = 20;

const statusConfig: Record<string, { color: string; bg: string }> = {
  draft: { color: "#6B7280", bg: "rgba(107, 114, 128, 0.12)" },
  pending: { color: "#D97706", bg: "rgba(217, 119, 6, 0.12)" },
  payment_pending: { color: "#D97706", bg: "rgba(217, 119, 6, 0.12)" },
  paid: { color: "#059669", bg: "rgba(5, 150, 105, 0.12)" },
  voided: { color: "#DC2626", bg: "rgba(220, 38, 38, 0.12)" },
  sent: { color: "#2563EB", bg: "rgba(37, 99, 235, 0.12)" },
};

const typeConfig: Record<
  DocumentType,
  { icon: string; color: string; bg: string }
> = {
  invoice: {
    icon: "file-text",
    color: "#2563EB",
    bg: "rgba(37, 99, 235, 0.12)",
  },
  quote: { icon: "receipt", color: "#7C3AED", bg: "rgba(124, 58, 237, 0.12)" },
  receipt: {
    icon: "check-circle",
    color: "#059669",
    bg: "rgba(5, 150, 105, 0.12)",
  },
  purchase_order: {
    icon: "shopping-bag",
    color: "#D97706",
    bg: "rgba(217, 119, 6, 0.12)",
  },
};

const formatCurrency = (n: number) =>
  `${activeSymbol()}${n.toLocaleString("en-NG")}`;
const statusLabel = (status: string) =>
  status === "payment_pending" ? "Payment processing" : status;

const DocumentListScreen = () => {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const [search, setSearch] = useState("");
  const [activeType, setActiveType] = useState<DocumentType | "all">("all");
  const [showAddSheet, setShowAddSheet] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useSession();
  const { activeStoreId } = useActiveStore();

  const {
    data: documentPages,
    isPending,
    isRefetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isError,
    error,
  } = useInfiniteQuery({
    queryKey: ["documents", "list", activeType],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      getDocuments({
        doc_type: activeType === "all" ? undefined : activeType,
        page: pageParam,
        page_size: DOCUMENTS_PAGE_SIZE,
      }),
    getNextPageParam: (lastPage, _pages, lastPageParam) => {
      const page = lastPage.page ?? lastPageParam;
      const pageSize = lastPage.page_size ?? DOCUMENTS_PAGE_SIZE;
      if (lastPage.total !== undefined) {
        return page * pageSize < lastPage.total ? page + 1 : undefined;
      }
      return lastPage.data.length === pageSize ? page + 1 : undefined;
    },
  });

  useApiErrorToast({ isError, error, title: "Couldn't load documents" });
  const { data: limits } = useQuery({
    queryKey: ["billing-limits"],
    queryFn: fetchPlanLimits,
  });

  const documents: Document[] = useMemo(
    () => documentPages?.pages.flatMap((page) => page.data) ?? [],
    [documentPages],
  );

  const limitError = useLimitErrorToast();
  const createMutation = useMutation({
    mutationFn: (payload: DocumentCreateRequest) => createDocument(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["billing-limits"] });
      toast.success("Document created", "Document created successfully");
    },
  });

  const handleCreate = async (payload: DocumentCreateRequest) => {
    try {
      await createMutation.mutateAsync({
        ...payload,
        tenant_id: user?.business_id ?? "",
        actor_id: user?.user_id ?? "",
        store_id: activeStoreId ?? undefined,
      });
    } catch (err: any) {
      if (/limit reached/i.test(err?.message ?? "")) {
        limitError(err.message, "Document limit reached");
      } else {
        toast.error(
          "Couldn't create document",
          err?.message ?? "Please try again",
        );
      }
    }
  };

  const filtered = useMemo(() => {
    return documents.filter((doc) => {
      const matchesType = activeType === "all" || doc.doc_type === activeType;
      const matchesSearch =
        !search || doc.doc_number.toLowerCase().includes(search.toLowerCase());
      return matchesType && matchesSearch;
    });
  }, [documents, activeType, search]);

  const renderHeader = () => (
    <Stack.Screen
      options={{
        title: "Documents",
        headerShadowVisible: false,
        headerShown: true,
        //   headerRight: () => (
        //     <Button
        //       leftIcon={(color) => <Lucide name="plus" size={18} color={color} />}
        //       onPress={() => setShowAddSheet(true)}
        //       size="sm"
        //       title="New"
        //     />
        //   ),
      }}
    />
  );

  const renderStickyHeader = () => (
    <View
      style={[
        styles.stickyWrap,
        { backgroundColor: colors.background, gap: 10 },
      ]}
    >
      <SearchInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search documents..."
      />

      <PillRow inset={15}>
        {DOC_TYPES.map((item) => (
          <Pill
            key={item.value}
            label={item.label}
            active={activeType === item.value}
            onPress={() => setActiveType(item.value)}
          />
        ))}
      </PillRow>
      <QuotaIndicator
        used={limits?.documents.used ?? 0}
        limit={limits?.documents.limit}
        label="docs / period"
      />
    </View>
  );

  const renderDoc = ({ item }: { item: Document }) => {
    const type = typeConfig[item.doc_type];
    const status = statusConfig[item.status] || statusConfig.draft;

    return (
      <Pressable
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.backgroundSelected,
          },
        ]}
        onPress={() =>
          router.push({
            pathname: "/(tabs)/(document)/[id]",
            params: {
              id: item.id,
            },
          })
        }
      >
        <View style={styles.cardTop}>
          <View style={[styles.typeBadge, { backgroundColor: type.bg }]}>
            <Lucide name={type.icon as any} size={14} color={type.color} />
            <Text style={[styles.typeText, { color: type.color }]}>
              {item.doc_type.replace("_", " ")}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
            <View
              style={[styles.statusDot, { backgroundColor: status.color }]}
            />
            <Text style={[styles.statusText, { color: status.color }]}>
              {statusLabel(item.status)}
            </Text>
          </View>
        </View>

        <View style={styles.cardMiddle}>
          <Text style={[styles.docNumber, { color: colors.text }]}>
            {item.doc_number}
          </Text>
          <Text style={[styles.total, { color: colors.text }]}>
            {formatCurrency(item.total)}
          </Text>
        </View>
        <View style={styles.cardBottom}>
          <View style={styles.cardMeta}>
            <Lucide name="layers" size={12} color={colors.textSecondary} />
            <Text style={[styles.metaText, { color: colors.textSecondary }]}>
              {item.item_count} {item.item_count === 1 ? "item" : "items"}
            </Text>
          </View>
          <View style={styles.cardMeta}>
            <Lucide name="clock" size={12} color={colors.textSecondary} />
            <Text style={[styles.metaText, { color: colors.textSecondary }]}>
              {new Date(item.created_at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={process.env.EXPO_OS === "ios" ? "plus" : Add}
          onPress={() => setShowAddSheet(true)}
        />
      </Stack.Toolbar>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderDoc}
        ListHeaderComponent={
          <>
            {renderHeader()}
            {renderStickyHeader()}
          </>
        }
        stickyHeaderIndices={[0]}
        showsVerticalScrollIndicator={false}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) {
            void fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        refreshing={isRefetching}
        onRefresh={() => {
          refetch();
        }}
        contentContainerStyle={[
          { paddingBottom: 20, paddingHorizontal: 14 },
          styles.list,
        ]}
        ListEmptyComponent={
          isPending ? (
            <View style={styles.emptyState}>
              <ActivityIndicator color={colors.buttonPrimary} size="large" />
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Lucide
                name="file-x"
                size={48}
                color={colors.backgroundSelected}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No documents found
              </Text>
              <Text
                style={[styles.emptySubtitle, { color: colors.textSecondary }]}
              >
                Try adjusting your filters or create a new document.
              </Text>
              {hasNextPage && (
                <Button
                  fullWidth
                  loading={isFetchingNextPage}
                  onPress={() => void fetchNextPage()}
                  title="Load more documents"
                  variant="secondary"
                />
              )}
            </View>
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator
              color={colors.buttonPrimary}
              style={{ paddingVertical: 20 }}
            />
          ) : undefined
        }
      />

      <AddDocumentSheet
        visible={showAddSheet}
        onVisibleChange={setShowAddSheet}
        onCreate={handleCreate}
      />
    </View>
  );
};

export default DocumentListScreen;

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  addBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  stickyWrap: {
    paddingBottom: 10,
  },
  list: {
    gap: 10,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  typeText: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  cardMiddle: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  docNumber: {
    fontSize: 16,
    fontWeight: "700",
  },
  total: {
    fontSize: 16,
    fontWeight: "700",
  },
  cardBottom: {
    flexDirection: "row",
    gap: 14,
  },
  cardMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    fontSize: 12,
  },
  emptyState: {
    alignItems: "center",
    paddingTop: 80,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
  },
  loadMoreBtn: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  loadMoreBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "600" },
});
