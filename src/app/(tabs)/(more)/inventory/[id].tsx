import { activeSymbol } from "@/lib/currency";
import {
  deleteProduct,
  downloadQrToGallery,
  fetchProductStockSeries,
  getProductById,
} from "@/api/inventory";
import { fetchProductSales } from "@/api/reports";
import { fetchTenantStores } from "@/api/store";
import BarChart from "@/components/charts/BarChart";
import ChartCard from "@/components/charts/ChartCard";
import LineChart from "@/components/charts/LineChart";
import SegmentedToggle, {
  type SegmentedOption,
} from "@/components/charts/SegmentedToggle";
import TransferRequestSheet from "@/components/transfer-request-sheet";
import { Colors } from "@/constants/theme";
import { useApiErrorToast } from "@/hooks/use-api-error-toast";
import { useToast } from "@/hooks/use-toast";
import { fillSalesSeries, fillStockSeries } from "@/lib/charts";
import { formatExpiryDate, isProductExpired } from "@/lib/expiry";
import { useSession } from "@/lib/ctx";
import { StockHistoryItem } from "@/types/product";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function getStockStatus(
  qty: number,
  reorderPoint: number,
): { label: string; color: string } {
  if (qty === 0) return { label: "Out of Stock", color: "#dc2626" };
  if (reorderPoint > 0 && qty <= reorderPoint)
    return { label: "Low Stock", color: "#f59e0b" };
  return { label: "In Stock", color: "#16a34a" };
}

function formatHistoryDate(iso: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function movementLabel(type: string): string {
  switch (type) {
    case "adjustment":
      return "Adjustment";
    case "sale":
      return "Sale";
    case "restock":
      return "Restock";
    case "transfer":
      return "Transfer";
    case "return":
      return "Return";
    default:
      return type;
  }
}

const METRIC_OPTIONS: SegmentedOption<"units" | "revenue">[] = [
  { value: "units", label: "Units" },
  { value: "revenue", label: "Revenue" },
];

const money = (n: number) => `${activeSymbol()}${Math.round(n).toLocaleString()}`;

function isoDayOffset(offsetDays: number): string {
  const day = new Date();
  day.setDate(day.getDate() + offsetDays);
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${month}-${date}`;
}

const ProductDetails = () => {
  const { id, storeId: storeIdParam } = useLocalSearchParams<{
    id: string;
    storeId?: string;
  }>();
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const { user } = useSession();
  const [requestVisible, setRequestVisible] = useState(false);
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();

  const {
    data: storesData,
    isError,
    error,
  } = useQuery({
    queryKey: ["stores"],
    queryFn: fetchTenantStores,
  });

  useApiErrorToast({ isError, error, title: "Couldn't load product" });

  const stores = storesData ?? [];
  const storeId = storeIdParam ?? user?.store_id ?? stores[0]?.id ?? "";

  const { data: product, isPending: isLoadingProduct } = useQuery({
    queryKey: ["product", id, storeId],
    queryFn: () => getProductById(id!, storeId),
    enabled: !!id && !!storeId,
  });

  const [rangeDays, setRangeDays] = useState(30);
  const [salesMetric, setSalesMetric] = useState<"units" | "revenue">("units");

  const rangeTo = isoDayOffset(0);
  const rangeFrom = isoDayOffset(-(rangeDays - 1));

  const { data: salesSeries, isPending: isSalesPending } = useQuery({
    queryKey: ["product-sales", id, storeId, rangeDays],
    queryFn: () => fetchProductSales(storeId, id!, rangeFrom, rangeTo),
    enabled: !!id && !!storeId,
  });

  const { data: stockSeries, isPending: isStockPending } = useQuery({
    queryKey: ["product-stock-series", id, storeId, rangeDays],
    queryFn: () => fetchProductStockSeries(storeId, id!, rangeFrom, rangeTo),
    enabled: !!id && !!storeId,
  });

  const salesPoints = fillSalesSeries(
    rangeFrom,
    rangeTo,
    salesSeries?.items ?? [],
  );
  const stockPoints = fillStockSeries(
    rangeFrom,
    rangeTo,
    stockSeries?.items ?? [],
    product?.qty,
  );
  const salesBars = salesPoints.map((point) => ({
    label: point.label,
    value: salesMetric === "units" ? point.units : point.revenue,
    title: formatHistoryDate(point.date),
    lines:
      salesMetric === "units"
        ? [`${point.units} units`, `${money(point.revenue)} revenue`]
        : [`${money(point.revenue)} revenue`, `${point.units} units`],
  }));
  const stockLine = stockPoints.map((point) => ({
    label: point.label,
    value: point.balance,
    title: formatHistoryDate(point.date),
    lines: [
      `Balance: ${point.balance}`,
      point.qtyChange === 0
        ? "No change that day"
        : `${point.qtyChange > 0 ? "+" : ""}${point.qtyChange} that day`,
    ],
  }));

  const { mutate: downloadQR, isPending: isDownloading } = useMutation({
    mutationFn: async () => {
      if (!product?.qr_url) {
        throw new Error("This product has no QR code yet");
      }
      const { savedToGallery } = await downloadQrToGallery(product.qr_url);
      return { savedToGallery };
    },
    onSuccess: ({ savedToGallery }) => {
      if (savedToGallery) {
        success("QR code saved", "Saved to your gallery");
      } else {
        toastError(
          "Couldn't save to gallery",
          "Gallery permission was denied. Allow access to Photos and try again.",
        );
      }
    },
    onError: (error) => {
      toastError("Couldn't download QR code", error.message);
    },
  });

  // Removing a product is scoped to this store. The catalog product and the
  // other stores keep it, and the quantity is kept so the inventory list can
  // put it back.
  const removeProduct = useMutation({
    mutationFn: () => deleteProduct(storeId, id!),
    onSuccess: () => {
      success("Product removed", "Removed from this store only");
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["product", id, storeId] });
      router.back();
    },
    onError: (error: Error) => {
      toastError("Couldn't remove product", error.message);
    },
  });

  const confirmRemove = () => {
    Alert.alert(
      "Remove product",
      `Remove ${product?.name} from this store?\n\nIt leaves this store only — your other stores and the catalog keep it. The quantity is kept, so you can restore it from the Removed list.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => removeProduct.mutate(),
        },
      ],
    );
  };

  if (isLoadingProduct) {
    return (
      <View
        style={[
          styles.container,
          styles.centered,
          { backgroundColor: colors.background },
        ]}
      >
        <ActivityIndicator color={colors.buttonPrimary} size="large" />
      </View>
    );
  }

  if (!product) {
    return (
      <View
        style={[
          styles.container,
          styles.centered,
          { backgroundColor: colors.background },
        ]}
      >
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          Product not found
        </Text>
      </View>
    );
  }

  const initial = product.name.charAt(0).toUpperCase();
  const priceFormatted = `${activeSymbol()}${product.selling_price.toLocaleString()}`;
  const stockStatus = getStockStatus(product.qty, product.reorder_point);
  const costPrice = product.unit_cost ?? product.cost_price ?? 0;
  const unitsSold = salesSeries?.totals.units_sold ?? 0;
  const profit = unitsSold * (product.selling_price - costPrice);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 20,
          gap: 24,
        }}
      >
        {/* Product Identity Card */}
        <View style={[styles.identityCard, { backgroundColor: colors.card }]}>
          <View
            style={{
              flexDirection: "row",
              gap: 10,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.productName, { color: colors.text }]}>
                {product.name}
              </Text>
              <Text
                style={[styles.productSku, { color: colors.textSecondary }]}
              >
                {product.sku ?? "No SKU"}
              </Text>
            </View>
          </View>
          <Text style={styles.productPrice}>{priceFormatted}</Text>
          <View style={styles.tagRow}>
            <View
              style={[
                styles.tag,
                {
                  backgroundColor:
                    product.status === "active"
                      ? "rgba(22,163,74,0.1)"
                      : "rgba(220,38,38,0.1)",
                },
              ]}
            >
              <Text
                style={[
                  styles.tagText,
                  {
                    color: product.status === "active" ? "#16a34a" : "#dc2626",
                  },
                ]}
              >
                {product.status === "active" ? "Active" : "Inactive"}
              </Text>
            </View>
            <View
              style={[
                styles.tag,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                {product.category ?? "Uncategorized"}
              </Text>
            </View>
            {isProductExpired(product.expiry_date) && (
              <View
                style={[styles.tag, { backgroundColor: "rgba(220,38,38,0.1)" }]}
              >
                <Text style={[styles.tagText, { color: "#dc2626" }]}>
                  Expired
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <Pressable
            style={[
              styles.actionButton,
              { borderColor: colors.backgroundElement },
            ]}
            onPress={() =>
              router.push({
                pathname: "/(tabs)/(more)/inventory/add-product",
                params: {
                  id: product.id,
                  name: product.name,
                  sku: product.sku ?? "",
                  description: product.description ?? "",
                  unit: product.unit ?? "",
                  category_id: product.category_id ?? "",
                  selling_price: String(product.selling_price),
                  // The edit form validates cost and reorder point as
                  // required, and saves in the store that owns this product.
                  cost_price: String(product.cost_price),
                  reorder_point: String(product.reorder_point),
                  store_id: storeId,
                  // Passed as ids so the edit form opens showing the taxes
                  // this product already carries, without a second fetch.
                  tax_ids: (product.taxes ?? [])
                    .filter((t) => t.id)
                    .map((t) => t.id)
                    .join(","),
                  expiry_date: product.expiry_date ?? "",
                  expiry_warning_days:
                    product.expiry_warning_days != null
                      ? String(product.expiry_warning_days)
                      : "",
                  block_sale_after_expiry: String(
                    product.block_sale_after_expiry ?? false,
                  ),
                  auto_calc_tax: String(product.auto_calc_tax ?? false),
                },
              })
            }
          >
            <Lucide name="pencil" size={16} color="#3b82f6" />
            <Text style={styles.actionButtonText}>Edit</Text>
          </Pressable>
          <Pressable
            style={[
              styles.actionButton,
              { borderColor: colors.backgroundElement },
            ]}
            onPress={() => setRequestVisible(true)}
          >
            <Lucide name="send" size={16} color="#3b82f6" />
            <Text style={styles.actionButtonText}>Request</Text>
          </Pressable>
        </View>

        <Pressable
          style={[
            styles.actionButton,
            {
              marginHorizontal: 20,
              borderColor: "rgba(220,38,38,0.35)",
              backgroundColor: "rgba(220,38,38,0.06)",
            },
          ]}
          disabled={removeProduct.isPending}
          onPress={confirmRemove}
        >
          {removeProduct.isPending ? (
            <ActivityIndicator size="small" color="#dc2626" />
          ) : (
            <>
              <Lucide name="package-x" size={16} color="#dc2626" />
              <Text style={[styles.actionButtonText, { color: "#dc2626" }]}>
                Remove from this store
              </Text>
            </>
          )}
        </Pressable>

        <View style={{ paddingHorizontal: 20, gap: 24 }}>
          {/* Stock Info */}
          <View>
            <Text
              style={[styles.sectionLabel, { color: colors.textSecondary }]}
            >
              STOCK
            </Text>
            <View
              style={[styles.detailsCard, { backgroundColor: colors.card }]}
            >
              {(
                [
                  {
                    label: "Available",
                    value: String(product.available),
                    badge: stockStatus.label,
                    badgeColor: stockStatus.color,
                  },
                  { label: "Total Qty", value: String(product.qty) },
                  { label: "Reserved", value: String(product.reserved_qty) },
                  {
                    label: "Reorder Point",
                    value: String(product.reorder_point),
                  },
                  {
                    label: "Cost Price",
                    value: `${activeSymbol()}${(product.unit_cost ?? product.cost_price ?? 0).toLocaleString()}`,
                  },
                  {
                    label: "Profit",
                    value: money(profit),
                  },
                ] as {
                  label: string;
                  value: string;
                  badge?: string;
                  badgeColor?: string;
                }[]
              ).map((row, i, arr) => (
                <View
                  key={row.label}
                  style={[
                    styles.detailRow,
                    i < arr.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.backgroundElement,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.detailLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {row.label}
                  </Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Text style={[styles.detailValue, { color: colors.text }]}>
                      {row.value}
                    </Text>
                    {"badge" in row && row.badge ? (
                      <View
                        style={[
                          styles.tag,
                          { backgroundColor: `${row.badgeColor}18` },
                        ]}
                      >
                        <Text
                          style={[
                            styles.tagText,
                            { color: row.badgeColor, fontSize: 10 },
                          ]}
                        >
                          {row.badge}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* Details */}
          <View>
            <Text
              style={[styles.sectionLabel, { color: colors.textSecondary }]}
            >
              DETAILS
            </Text>
            <View
              style={[styles.detailsCard, { backgroundColor: colors.card }]}
            >
              {[
                {
                  label: "Category",
                  value: product.category ?? "Uncategorized",
                },
                {
                  label: "Status",
                  value: product.status === "active" ? "Active" : "Inactive",
                },
                { label: "SKU", value: product.sku?.slice(0, 15) ?? "N/A" },
                {
                  label: "Expiry",
                  value: product.expiry_date
                    ? `${formatExpiryDate(product.expiry_date)}${
                        isProductExpired(product.expiry_date)
                          ? " (expired)"
                          : ""
                      }`
                    : "Not set",
                },
                {
                  label: "Expiry alert",
                  value:
                    product.expiry_date && product.expiry_warning_days != null
                      ? `${product.expiry_warning_days} day${
                          product.expiry_warning_days === 1 ? "" : "s"
                        } before`
                      : "Not set",
                },
                {
                  label: "After expiry",
                  value: !product.expiry_date
                    ? "Not applicable"
                    : product.block_sale_after_expiry
                      ? "Sales blocked"
                      : "Still sells",
                },
              ].map((row, i, arr) => (
                <View
                  key={row.label}
                  style={[
                    styles.detailRow,
                    i < arr.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.backgroundElement,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.detailLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {row.label}
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.text }]}>
                    {row.value!}
                  </Text>
                </View>
              ))}
              <Pressable
                style={[
                  styles.tag,
                  {
                    backgroundColor: "rgba(59,130,246,0.1)",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    marginVertical: 10,
                    height: 45,
                    alignSelf: "center",
                    width: "95%",
                  },
                ]}
                onPress={() => downloadQR()}
                disabled={isDownloading}
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color="#3b82f6" />
                ) : (
                  <>
                    <Lucide name="qr-code" size={12} color="#3b82f6" />
                    <Text style={[styles.tagText, { color: "#3b82f6" }]}>
                      Download QR Code
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>

          {/* Charts */}
          <View style={styles.chartsSection}>
            <ChartCard
              title="Sales"
              rangeDays={rangeDays}
              onRangeChange={setRangeDays}
              right={
                <SegmentedToggle
                  options={METRIC_OPTIONS}
                  value={salesMetric}
                  onChange={setSalesMetric}
                />
              }
              caption={
                salesSeries ? (
                  <Text
                    style={[
                      styles.chartCaption,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {`${salesSeries.totals.units_sold} units - ${money(salesSeries.totals.revenue)} - last ${rangeDays}d`}
                  </Text>
                ) : null
              }
            >
              <BarChart
                data={salesBars}
                color={colors.buttonPrimary}
                formatValue={
                  salesMetric === "revenue"
                    ? (value) =>
                        value >= 1000
                          ? `${activeSymbol()}${(value / 1000).toFixed(1)}k`
                          : money(value)
                    : undefined
                }
                emptyLabel={
                  isSalesPending ? "Loading..." : "No sales in this period"
                }
              />
            </ChartCard>
            <ChartCard
              title="Stock Level"
              rangeDays={rangeDays}
              onRangeChange={setRangeDays}
              caption={
                stockSeries ? (
                  <Text
                    style={[
                      styles.chartCaption,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {`Balance ${product.qty} - ${
                      stockSeries.totals.qty_change >= 0 ? "+" : ""
                    }${stockSeries.totals.qty_change} in period`}
                  </Text>
                ) : null
              }
            >
              <LineChart
                data={stockLine}
                color={colors.buttonPrimary}
                emptyLabel={
                  isStockPending
                    ? "Loading..."
                    : "No stock movements in this period"
                }
              />
            </ChartCard>
          </View>

          {/* Stock History */}
          <View>
            <Text
              style={[styles.sectionLabel, { color: colors.textSecondary }]}
            >
              STOCK HISTORY
            </Text>
            <View
              style={[styles.historyCard, { backgroundColor: colors.card }]}
            >
              {(product.history ?? []).length === 0 ? (
                <Text
                  style={[
                    styles.emptyText,
                    {
                      color: colors.textSecondary,
                      paddingVertical: 16,
                      textAlign: "center",
                    },
                  ]}
                >
                  No stock history yet
                </Text>
              ) : (
                (product.history ?? []).map(
                  (entry: StockHistoryItem, i: number) => {
                    const isPositive = entry.qty_change > 0;
                    return (
                      <View
                        key={entry.id ?? i}
                        style={[
                          styles.historyRow,
                          i < (product.history?.length ?? 0) - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.backgroundElement,
                          },
                        ]}
                      >
                        <View style={styles.historyLeft}>
                          <Text
                            style={[
                              styles.historyDate,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {formatHistoryDate(entry.created_at)}
                          </Text>
                          <Text
                            style={[
                              styles.historyAction,
                              { color: colors.text },
                            ]}
                          >
                            {movementLabel(entry.movement_type)}
                          </Text>
                          {entry.notes ? (
                            <Text
                              style={[
                                styles.historyNote,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {entry.notes}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.historyRight}>
                          <Text
                            style={[
                              styles.historyQty,
                              { color: isPositive ? "#16a34a" : "#dc2626" },
                            ]}
                          >
                            {isPositive ? "+" : ""}
                            {entry.qty_change}
                          </Text>
                          <Text
                            style={[
                              styles.historyBalance,
                              { color: colors.textSecondary },
                            ]}
                          >
                            Bal: {entry.balance_after}
                          </Text>
                        </View>
                      </View>
                    );
                  },
                )
              )}
            </View>
          </View>
        </View>
      </ScrollView>

      <TransferRequestSheet
        visible={requestVisible}
        onVisibleChange={setRequestVisible}
        currentStoreId={storeId}
        productName={product?.name ?? undefined}
      />
    </View>
  );
};

export default ProductDetails;

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: { fontSize: 16, fontWeight: "500" },
  identityCard: {
    marginHorizontal: 20,
    borderRadius: 16,
    padding: 15,
    gap: 6,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 36,
    backgroundColor: "rgba(59, 130, 246, 0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  avatarText: { fontSize: 28, fontWeight: "700", color: "#3b82f6" },
  productName: { fontSize: 12, fontWeight: "700" },
  productSku: { fontSize: 10, color: "#aaa", textTransform: "uppercase" },
  productPrice: {
    fontSize: 22,
    fontWeight: "800",
    color: "#3b82f6",
    marginTop: 2,
  },
  tagRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  tag: { borderRadius: 100, paddingHorizontal: 12, paddingVertical: 5 },
  tagText: { fontSize: 12, fontWeight: "600" },
  actionRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 10,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 12,
  },
  actionButtonText: { fontSize: 14, fontWeight: "600", color: "#3b82f6" },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: 10,
  },
  detailsCard: { borderRadius: 14, padding: 4 },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  detailLabel: { fontSize: 14 },
  detailValue: { fontSize: 14, fontWeight: "600" },
  historyCard: { borderRadius: 14, padding: 4 },
  historyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  historyLeft: { flex: 1, gap: 2 },
  historyDate: { fontSize: 12 },
  historyAction: { fontSize: 14, fontWeight: "600" },
  historyNote: { fontSize: 11, fontStyle: "italic" },
  historyRight: { alignItems: "flex-end", gap: 2 },
  historyQty: { fontSize: 14, fontWeight: "700" },
  historyBalance: { fontSize: 11 },
  chartsSection: { gap: 16 },
  chartCaption: { fontSize: 12 },
});