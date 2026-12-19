import {
  fetchCashierPerformance,
  fetchCustomerInsights,
  fetchDashboard,
  fetchDocumentSummary,
  fetchInventoryAlerts,
  fetchPaymentMethods,
  fetchProfitLoss,
  fetchSalesSummary,
  fetchTopProducts,
} from "@/api/reports";
import SegmentedToggle from "@/components/charts/SegmentedToggle";
import StoreSwitcher from "@/components/store-switcher";
import { Colors } from "@/constants/theme";
import { activeSymbol } from "@/lib/currency";
import { useActiveStore } from "@/lib/store-context";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useQuery } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Period = "7" | "30" | "90";

const PERIOD_OPTIONS: Array<{ value: Period; label: string }> = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];

const ReportsScreen = () => {
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const colors = Colors[isDark ? "dark" : "light"];
  const dividerColor = isDark ? "#282b32" : "#f0f2f5";
  const router = useRouter();
  const { activeStoreId } = useActiveStore();
  const [period, setPeriod] = useState<Period>("30");

  const { fromDate, toDate } = useMemo(() => {
    const now = new Date();
    const from = new Date(now);
    from.setUTCDate(from.getUTCDate() - Number(period) + 1);
    return {
      fromDate: from.toISOString().split("T")[0],
      toDate: now.toISOString().split("T")[0],
    };
  }, [period]);

  const {
    data: dashboard,
    isLoading: isLoadingDash,
    refetch: refetchDash,
  } = useQuery({
    queryKey: ["reports-dashboard", activeStoreId, period],
    queryFn: () => fetchDashboard(Number(period), activeStoreId),
  });

  const {
    data: paymentBreakdown,
    isLoading: isLoadingPay,
    refetch: refetchPay,
  } = useQuery({
    queryKey: ["reports-payment-methods", activeStoreId, period],
    queryFn: () => fetchPaymentMethods(fromDate, toDate, activeStoreId),
  });

  const {
    data: plResult,
    isLoading: isLoadingPL,
    refetch: refetchPL,
  } = useQuery({
    queryKey: ["reports-profit-loss", activeStoreId, period],
    queryFn: () => fetchProfitLoss(fromDate, toDate, activeStoreId),
  });

  const {
    data: inventoryAlerts,
    isLoading: isLoadingInv,
    refetch: refetchInv,
  } = useQuery({
    queryKey: ["reports-inventory-alerts", activeStoreId],
    queryFn: () => fetchInventoryAlerts(activeStoreId),
  });

  const {
    data: salesSummary,
    isLoading: isLoadingSales,
    refetch: refetchSales,
  } = useQuery({
    queryKey: ["reports-sales-summary", activeStoreId, period],
    queryFn: () => fetchSalesSummary(fromDate, toDate, activeStoreId),
  });

  const {
    data: topProducts,
    isLoading: isLoadingProducts,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["reports-top-products", activeStoreId, period],
    queryFn: () => fetchTopProducts(fromDate, toDate, 10, activeStoreId),
  });

  const {
    data: cashierPerf,
    isLoading: isLoadingCashiers,
    refetch: refetchCashiers,
  } = useQuery({
    queryKey: ["reports-cashier-performance", activeStoreId, period],
    queryFn: () => fetchCashierPerformance(fromDate, toDate, 20, activeStoreId),
  });

  const {
    data: customerInsights,
    isLoading: isLoadingCustomers,
    refetch: refetchCustomers,
  } = useQuery({
    queryKey: ["reports-customer-insights", activeStoreId, period],
    queryFn: () => fetchCustomerInsights(fromDate, toDate, activeStoreId),
  });

  const {
    data: docSummary,
    isLoading: isLoadingDocs,
    refetch: refetchDocs,
  } = useQuery({
    queryKey: ["reports-document-summary", activeStoreId, period],
    queryFn: () => fetchDocumentSummary(fromDate, toDate, activeStoreId),
  });

  const isLoading =
    isLoadingDash ||
    isLoadingPay ||
    isLoadingPL ||
    isLoadingInv ||
    isLoadingSales ||
    isLoadingProducts ||
    isLoadingCashiers ||
    isLoadingCustomers ||
    isLoadingDocs;

  const handleRefresh = () => {
    refetchDash();
    refetchPay();
    refetchPL();
    refetchInv();
    refetchSales();
    refetchProducts();
    refetchCashiers();
    refetchCustomers();
    refetchDocs();
  };

  const menuItems = [
    {
      key: "products",
      label: "Top Products",
      icon: "award",
      onPress: () => router.push("/(tabs)/(more)/report/products"),
    },
    {
      key: "cashiers",
      label: "Cashier Performance",
      icon: "users",
      onPress: () => router.push("/(tabs)/(more)/report/cashiers"),
    },
  ];

  if (isLoading) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
        edges={["top", "left", "right"]}
      >
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.buttonPrimary} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View
      style={[styles.container, { backgroundColor: colors.background }]}
      // edges={["top", "left", "right"]}
    >
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Reports",
        }}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={handleRefresh} />
        }
      >
        {/* Header */}
        {/* <View style={styles.headerTitleRow}>
          <View>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              Reports
            </Text>
            <Text
              style={[styles.headerSubtitle, { color: colors.textSecondary }]}
            >
              Last {period} days
            </Text>
          </View>
          <AccountingContextMenu items={menuItems} />
        </View> */}

        {/* Store Filter */}
        <View style={styles.switcherRow}>
          <StoreSwitcher mode="all" />
        </View>

        {/* Period Filter */}
        <View style={styles.periodRow}>
          <SegmentedToggle
            options={PERIOD_OPTIONS}
            value={period}
            onChange={setPeriod}
          />
        </View>

        {/* Dashboard Stats — cards size to their numbers and scroll sideways
            when the row outgrows the screen. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.statsRow}
        >
          <View
            style={[
              styles.statCard,
              {
                backgroundColor: colors.card,
                borderColor: isDark ? "#282b32" : "#eef0f4",
              },
            ]}
          >
            <View
              style={[
                styles.statIcon,
                { backgroundColor: "rgba(16,185,129,0.12)" },
              ]}
            >
              <Lucide name="dollar-sign" size={14} color="#10b981" />
            </View>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              Revenue
            </Text>
            <Text style={[styles.statValue, { color: "#10b981" }]}>
              {activeSymbol()}
              {dashboard?.revenue?.current?.toLocaleString() ?? "0"}
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              {
                backgroundColor: colors.card,
                borderColor: isDark ? "#282b32" : "#eef0f4",
              },
            ]}
          >
            <View
              style={[
                styles.statIcon,
                { backgroundColor: "rgba(59,130,246,0.12)" },
              ]}
            >
              <Lucide name="shopping-bag" size={14} color="#3b82f6" />
            </View>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              Sales
            </Text>
            <Text style={[styles.statValue, { color: "#3b82f6" }]}>
              {dashboard?.sales_count?.current ?? 0}
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              {
                backgroundColor: colors.card,
                borderColor: isDark ? "#282b32" : "#eef0f4",
              },
            ]}
          >
            <View
              style={[
                styles.statIcon,
                { backgroundColor: "rgba(168,85,247,0.12)" },
              ]}
            >
              <Lucide name="trending-up" size={14} color="#a855f7" />
            </View>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              Avg Order
            </Text>
            <Text style={[styles.statValue, { color: "#a855f7" }]}>
              {activeSymbol()}
              {dashboard?.avg_order_value?.current?.toLocaleString() ?? "0"}
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              {
                backgroundColor: colors.card,
                borderColor: isDark ? "#282b32" : "#eef0f4",
              },
            ]}
          >
            <View
              style={[
                styles.statIcon,
                { backgroundColor: "rgba(245,158,11,0.12)" },
              ]}
            >
              <Lucide name="badge-percent" size={14} color="#f59e0b" />
            </View>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              Discount
            </Text>
            <Text style={[styles.statValue, { color: "#f59e0b" }]}>
              {activeSymbol()}
              {salesSummary?.totals?.discount_total?.toLocaleString() ?? "0"}
            </Text>
          </View>
        </ScrollView>

        {/* Payment Breakdown */}
        {paymentBreakdown && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Payment Breakdown
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: isDark ? "#282b32" : "#eef0f4",
                },
              ]}
            >
              {[
                {
                  label: "Cash",
                  amount: paymentBreakdown.cash,
                  color: "#10b981",
                  bg: "rgba(16,185,129,0.12)",
                },
                {
                  label: "Card",
                  amount: paymentBreakdown.card,
                  color: "#3b82f6",
                  bg: "rgba(59,130,246,0.12)",
                },
                {
                  label: "Transfer",
                  amount: paymentBreakdown.transfer,
                  color: "#a855f7",
                  bg: "rgba(168,85,247,0.12)",
                },
              ].map((item) => {
                const pct =
                  paymentBreakdown.total > 0
                    ? (item.amount / paymentBreakdown.total) * 100
                    : 0;
                return (
                  <View key={item.label} style={styles.payItem}>
                    <View style={styles.payItemHeader}>
                      <View
                        style={[styles.payDot, { backgroundColor: item.color }]}
                      />
                      <Text style={[styles.payLabel, { color: colors.text }]}>
                        {item.label}
                      </Text>
                      <Text style={[styles.payAmount, { color: item.color }]}>
                        {activeSymbol()}
                        {item.amount.toLocaleString()}
                      </Text>
                    </View>
                    <View style={[styles.payBar, { backgroundColor: item.bg }]}>
                      <View
                        style={[
                          styles.payBarFill,
                          {
                            width: `${Math.min(pct, 100)}%`,
                            backgroundColor: item.color,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Top Products Preview */}
        {topProducts && topProducts.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Top Products
              </Text>
            </View>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: isDark ? "#282b32" : "#eef0f4",
                },
              ]}
            >
              {topProducts.slice(0, 3).map((product, index) => (
                <View key={product.product_id}>
                  {index > 0 && (
                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: dividerColor },
                      ]}
                    />
                  )}
                  <View style={styles.productItem}>
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor:
                            index < 3
                              ? "rgba(245,158,11,0.12)"
                              : "rgba(59,130,246,0.12)",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          { color: index < 3 ? "#f59e0b" : "#3b82f6" },
                        ]}
                      >
                        #{index + 1}
                      </Text>
                    </View>
                    <View style={styles.productInfo}>
                      <Text
                        style={[styles.productName, { color: colors.text }]}
                      >
                        {product.product_name}
                      </Text>
                      <Text
                        style={[
                          styles.productQty,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {product.qty_sold} sold
                      </Text>
                    </View>
                    <Text style={[styles.productRevenue, { color: "#10b981" }]}>
                      {activeSymbol()}
                      {product.revenue.toLocaleString()}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Profit & Loss */}
        {plResult && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Profit & Loss
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: isDark ? "#282b32" : "#eef0f4",
                },
              ]}
            >
              <View style={styles.plRow}>
                <Text style={[styles.plLabel, { color: colors.textSecondary }]}>
                  Revenue
                </Text>
                <Text style={[styles.plValue, { color: "#10b981" }]}>
                  {activeSymbol()}
                  {plResult.revenue.toLocaleString()}
                </Text>
              </View>
              <View style={styles.plRow}>
                <Text style={[styles.plLabel, { color: colors.textSecondary }]}>
                  Cost of Goods
                </Text>
                <Text style={[styles.plValue, { color: "#ef4444" }]}>
                  {activeSymbol()}
                  {plResult.cost_of_goods.toLocaleString()}
                </Text>
              </View>
              <View
                style={[
                  styles.plRow,
                  styles.plDivider,
                  { borderTopColor: dividerColor },
                ]}
              >
                <Text style={[styles.plLabelBold, { color: colors.text }]}>
                  Gross Profit
                </Text>
                <Text style={[styles.plValueBold, { color: colors.text }]}>
                  {activeSymbol()}
                  {plResult.gross_profit.toLocaleString()}
                </Text>
              </View>
              <View style={styles.plRow}>
                <Text style={[styles.plLabel, { color: colors.textSecondary }]}>
                  Expenses
                </Text>
                <Text style={[styles.plValue, { color: "#ef4444" }]}>
                  {activeSymbol()}
                  {plResult.expenses.toLocaleString()}
                </Text>
              </View>
              <View
                style={[
                  styles.plRow,
                  styles.plDivider,
                  { borderTopColor: dividerColor },
                ]}
              >
                <Text style={[styles.plLabelBold, { color: colors.text }]}>
                  Net Profit
                </Text>
                <Text
                  style={[
                    styles.plValueBold,
                    { color: plResult.net_profit >= 0 ? "#10b981" : "#ef4444" },
                  ]}
                >
                  {activeSymbol()}
                  {plResult.net_profit.toLocaleString()}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Customer Insights Preview */}
        {customerInsights && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Customer Insights
              </Text>
            </View>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: isDark ? "#282b32" : "#eef0f4",
                },
              ]}
            >
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text
                    style={[
                      styles.summaryLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Total
                  </Text>
                  <Text style={[styles.summaryValue, { color: colors.text }]}>
                    {customerInsights.summary.unique_customers}
                  </Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text
                    style={[
                      styles.summaryLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Repeat
                  </Text>
                  <Text style={[styles.summaryValue, { color: "#3b82f6" }]}>
                    {customerInsights.summary.returning_customers}
                  </Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text
                    style={[
                      styles.summaryLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Avg Value
                  </Text>
                  <Text style={[styles.summaryValue, { color: "#10b981" }]}>
                    ₦
                    {customerInsights.summary.avg_customer_value.toLocaleString()}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {/* Document Summary Preview */}
        {docSummary && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Documents
              </Text>
            </View>
            <View style={styles.docGrid}>
              {[
                {
                  label: "Total Docs",
                  value: docSummary.summary.total_documents,
                  icon: "file-text",
                  color: "#3b82f6",
                  bg: "rgba(59,130,246,0.12)",
                },
                {
                  label: "Total Value",
                  value: `${activeSymbol()}${docSummary.summary.total_amount.toLocaleString()}`,
                  icon: "wallet",
                  color: "#a855f7",
                  bg: "rgba(168,85,247,0.12)",
                },
                {
                  label: "Paid",
                  value: docSummary.summary.paid,
                  icon: "check-circle",
                  color: "#10b981",
                  bg: "rgba(16,185,129,0.12)",
                },
                {
                  label: "Overdue",
                  value: docSummary.summary.overdue,
                  icon: "alert-circle",
                  color: "#f59e0b",
                  bg: "rgba(245,158,11,0.12)",
                },
              ].map((item) => (
                <View
                  key={item.label}
                  style={[
                    styles.docCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: isDark ? "#282b32" : "#eef0f4",
                    },
                  ]}
                >
                  <View style={[styles.docIcon, { backgroundColor: item.bg }]}>
                    <Lucide
                      name={item.icon as any}
                      size={16}
                      color={item.color}
                    />
                  </View>
                  <Text style={[styles.docValue, { color: item.color }]}>
                    {item.value}
                  </Text>
                  <Text
                    style={[styles.docLabel, { color: colors.textSecondary }]}
                  >
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Inventory Alerts */}
        {inventoryAlerts && inventoryAlerts.items.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Inventory Alerts
            </Text>
            <View style={styles.alertsRow}>
              <View
                style={[
                  styles.alertStat,
                  {
                    backgroundColor: colors.card,
                    borderColor: isDark ? "#282b32" : "#eef0f4",
                  },
                ]}
              >
                <Text style={[styles.alertStatValue, { color: "#f59e0b" }]}>
                  {inventoryAlerts.summary.low_stock}
                </Text>
                <Text
                  style={[
                    styles.alertStatLabel,
                    { color: colors.textSecondary },
                  ]}
                >
                  Low Stock
                </Text>
              </View>
              <View
                style={[
                  styles.alertStat,
                  {
                    backgroundColor: colors.card,
                    borderColor: isDark ? "#282b32" : "#eef0f4",
                  },
                ]}
              >
                <Text style={[styles.alertStatValue, { color: "#ef4444" }]}>
                  {inventoryAlerts.summary.out_of_stock}
                </Text>
                <Text
                  style={[
                    styles.alertStatLabel,
                    { color: colors.textSecondary },
                  ]}
                >
                  Out of Stock
                </Text>
              </View>
            </View>
            {inventoryAlerts.items.slice(0, 5).map((item) => (
              <View
                key={item.product_id}
                style={[
                  styles.alertItem,
                  {
                    backgroundColor: colors.card,
                    borderColor: isDark ? "#282b32" : "#eef0f4",
                  },
                ]}
              >
                <View
                  style={[
                    styles.alertIcon,
                    {
                      backgroundColor:
                        item.status === "out_of_stock"
                          ? "rgba(239,68,68,0.12)"
                          : "rgba(245,158,11,0.12)",
                    },
                  ]}
                >
                  <Lucide
                    name="alert-triangle"
                    size={14}
                    color={
                      item.status === "out_of_stock" ? "#ef4444" : "#f59e0b"
                    }
                  />
                </View>
                <View style={styles.alertInfo}>
                  <Text style={[styles.alertName, { color: colors.text }]}>
                    {item.product_name}
                  </Text>
                  <Text
                    style={[styles.alertQty, { color: colors.textSecondary }]}
                  >
                    {item.qty} / {item.min_stock_level} min
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

export default ReportsScreen;

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  headerTitle: { fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  switcherRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  periodRow: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  statsRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flexShrink: 0,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    gap: 4,
  },
  statIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  statLabel: { fontSize: 11, fontWeight: "600" },
  statValue: { fontSize: 16, fontWeight: "800" },
  section: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  summaryItem: {
    alignItems: "center",
    flex: 1,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 4,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: "800",
  },
  payItem: { marginBottom: 12 },
  payItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  payDot: { width: 8, height: 8, borderRadius: 4 },
  payLabel: { flex: 1, fontSize: 14, fontWeight: "600" },
  payAmount: { fontSize: 14, fontWeight: "800" },
  payBar: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  payBarFill: { height: "100%", borderRadius: 3 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  productItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: { fontSize: 12, fontWeight: "800" },
  productInfo: { flex: 1 },
  productName: { fontSize: 14, fontWeight: "600" },
  productQty: { fontSize: 12, marginTop: 2 },
  productRevenue: { fontSize: 14, fontWeight: "800" },
  plRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
  },
  plDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  plLabel: { fontSize: 14 },
  plLabelBold: { fontSize: 15, fontWeight: "700" },
  plValue: { fontSize: 14, fontWeight: "700" },
  plValueBold: { fontSize: 15, fontWeight: "800" },
  docGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  docCard: {
    width: "47%",
    flexGrow: 1,
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    gap: 6,
  },
  docIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  docValue: {
    fontSize: 18,
    fontWeight: "800",
  },
  docLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  alertsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  alertStat: {
    flex: 1,
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  alertStatValue: { fontSize: 20, fontWeight: "800" },
  alertStatLabel: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  alertItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  alertIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  alertInfo: { flex: 1 },
  alertName: { fontSize: 14, fontWeight: "600" },
  alertQty: { fontSize: 12, marginTop: 2 },
});
