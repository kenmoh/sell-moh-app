import { activeSymbol } from "@/lib/currency";
import { fetchBusinessSettings } from "@/api/business";
import { getSaleById, returnSale, voidSale } from "@/api/sales";
import { fetchTenantStores } from "@/api/store";
import AppBottomSheet from "@/components/bottom-sheet";
import { Button } from "@/components/button";
import { Colors, type ColorPalette } from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import { buildReceiptHtml } from "@/lib/receipt-html";
import type { ReceiptData } from "@/types/payments";
import Printer from "@expo/material-symbols/print.xml";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Print from "expo-print";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useColorScheme,
    View,
} from "react-native";

type OrderStatus = "Completed" | "Pending" | "Voided" | "Returned";

const statusMap: Record<string, OrderStatus> = {
  completed: "Completed",
  pending: "Pending",
  partial: "Pending",
  voided: "Voided",
  returned: "Returned",
};

const statusConfig: Record<
  OrderStatus,
  { color: string; bg: string; bgDark: string; icon: string; label: string }
> = {
  Completed: {
    color: "#10b981",
    bg: "rgba(16, 185, 129, 0.08)",
    bgDark: "rgba(16, 185, 129, 0.12)",
    icon: "check-circle-2",
    label: "Completed",
  },
  Pending: {
    color: "#f59e0b",
    bg: "rgba(245, 158, 11, 0.08)",
    bgDark: "rgba(245, 158, 11, 0.12)",
    icon: "clock",
    label: "Pending",
  },
  Voided: {
    color: "#ef4444",
    bg: "rgba(239, 68, 68, 0.08)",
    bgDark: "rgba(239, 68, 68, 0.12)",
    icon: "x-circle",
    label: "Voided",
  },
  Returned: {
    color: "#f97316",
    bg: "rgba(249, 115, 22, 0.08)",
    bgDark: "rgba(249, 115, 22, 0.12)",
    icon: "undo-2",
    label: "Returned",
  },
};

const voidReasons = [
  { label: "Customer request", value: "customer request" },
  { label: "Wrong item or price", value: "wrong item or price" },
  { label: "Bad", value: "bad" },
  { label: "Damage", value: "damage" },
];

function formatDate(iso: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-NG", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

function getPaymentMethod(pm: Record<string, number> | null): string {
  if (!pm) return "Cash";
  if (pm.split) return "Split";
  if (pm.card > 0) return "Card";
  if (pm.transfer > 0) return "Transfer";
  return "Cash";
}

const OrderDetails = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const colors = Colors[isDark ? "dark" : "light"];
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [voidReasonSheetVisible, setVoidReasonSheetVisible] = useState(false);
  const [selectedVoidReason, setSelectedVoidReason] = useState<string | null>(
    null,
  );

  const { data: sale, isLoading } = useQuery({
    queryKey: ["sale-detail", id],
    queryFn: () => getSaleById(id!),
    enabled: !!id,
  });

  const { data: business } = useQuery({
    queryKey: ["business-settings"],
    queryFn: fetchBusinessSettings,
  });

  const { data: stores = [] } = useQuery({
    queryKey: ["stores"],
    queryFn: fetchTenantStores,
  });

  const openVoidReceipt = (s: NonNullable<typeof sale>) => {
    const receiptItems = s.items.map((i) => ({
      product_name: i.product_name,
      qty: i.qty,
      unit_price: i.unit_price,
      discount_pct: i.discount ?? 0,
      tax_rate: i.tax_rate ?? null,
      line_total: i.qty * i.unit_price * (1 - (i.discount ?? 0) / 100),
    }));
    router.push({
      pathname: "/(tabs)/(pos)/receipt",
      params: {
        receiptNumber: `VOID-${s.sale_number}`,
        saleNumber: s.sale_number,
        createdAt: s.created_at ?? new Date().toISOString(),
        customerName: s.customer_name ?? "",
        items: JSON.stringify(receiptItems),
        subtotal: String(s.subtotal),
        discount: String(s.discount),
        tax: String(s.tax),
        taxBreakdown: JSON.stringify(s.tax_breakdown ?? []),
        total: String(s.total),
        amountPaid: String(s.amount_paid),
        paymentMethod: getPaymentMethod(s.payment_methods).toLowerCase(),
        voided: "1",
      },
    });
  };

  const voidMutation = useMutation({
    mutationFn: (reason: string) => voidSale(id!, reason),
    onSuccess: () => {
      setVoidReasonSheetVisible(false);
      setSelectedVoidReason(null);
      queryClient.invalidateQueries({ queryKey: ["sale-detail", id] });
      toast.success("Sale voided — stock restored, cash adjusted");
      if (sale) openVoidReceipt(sale);
    },
    onError: (e: any) => toast.error(e?.message || "Could not void this sale"),
  });

  const handleVoidPress = () => {
    setSelectedVoidReason(null);
    setVoidReasonSheetVisible(true);
  };

  const handleVoidReasonSheetChange = (visible: boolean) => {
    setVoidReasonSheetVisible(visible);
    if (!visible) setSelectedVoidReason(null);
  };

  const returnMutation = useMutation({
    mutationFn: (reason: string) => returnSale(id!, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sale-detail", id] });
      toast.success("Sale returned — stock restored, payment reversed");
    },
    onError: (e: any) =>
      toast.error(e?.message || "Could not return this sale"),
  });

  const confirmReturn = (reason: string) => {
    Alert.alert(
      "Return this sale?",
      "Stock will be restored and the sale journal reversed. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Return Sale",
          style: "destructive",
          onPress: () => returnMutation.mutate(reason),
        },
      ],
    );
  };

  const handleReturnPress = () => {
    Alert.alert("Return Reason", "Select a reason for returning this sale", [
      {
        text: "Customer request",
        onPress: () => confirmReturn("customer request"),
      },
      {
        text: "Damaged or defective",
        onPress: () => confirmReturn("damaged or defective"),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const handlePrint = useCallback(() => {
    if (!sale) return;

    const store = stores.find((s) => s.id === sale.store_id);

    const receipt: ReceiptData = {
      receipt_number: sale.sale_number,
      business_name: business?.name ?? "",
      business_phone: business?.phone ?? "",
      business_address: business?.address ?? "",
      logo_url: business?.logo_url ?? "",
      store_name: store?.name ?? "",
      store_address: store?.address ?? "",
      sale_number: sale.sale_number,
      created_at: sale.created_at ?? new Date().toISOString(),
      customer_name: sale.customer_name ?? null,
      items: (sale.items ?? []).map((item) => {
        const discountPct = item.discount ?? 0;
        const gross = (item.unit_price + (item.extra ?? 0)) * item.qty;
        return {
          product_name: item.product_name,
          qty: item.qty,
          unit_price: item.unit_price,
          discount_pct: discountPct,
          tax_rate: item.tax_rate ?? null,
          line_total: gross * (1 - discountPct / 100),
        };
      }),
      subtotal: sale.subtotal ?? sale.total,
      discount: sale.discount ?? 0,
      tax: sale.tax ?? 0,
      tax_breakdown: sale.tax_breakdown ?? [],
      total: sale.total,
      amount_paid: sale.amount_paid,
      payment_method: getPaymentMethod(sale.payment_methods).toLowerCase(),
      is_void: sale.status === "voided",
    };

    Print.printAsync({ html: buildReceiptHtml(receipt) }).catch(() =>
      toast.error("Could not print this receipt"),
    );
  }, [sale, stores, business, toast]);

  if (isLoading) {
    return (
      <View
        style={[
          styles.loadingContainer,
          { backgroundColor: colors.background },
        ]}
      >
        <ActivityIndicator color={colors.buttonPrimary} size="large" />
      </View>
    );
  }

  if (!sale) {
    return (
      <View
        style={[
          styles.loadingContainer,
          { backgroundColor: colors.background },
        ]}
      >
        <Text style={{ color: colors.textSecondary }}>Sale not found</Text>
      </View>
    );
  }

  const status = statusConfig[statusMap[sale.status] ?? "Pending"];
  const paymentMethod = getPaymentMethod(sale.payment_methods);
  const change = Math.max(0, sale.amount_paid - sale.total);
  const canVoid =
    sale.status !== "completed" &&
    sale.status !== "voided" &&
    sale.status !== "returned";
  const canReturn = sale.status === "partial";

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={process.env.EXPO_OS === "ios" ? "printer.fill" : Printer}
          onPress={handlePrint}
        />
      </Stack.Toolbar>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Status Banner */}
        <View
          style={[
            styles.statusBanner,
            {
              backgroundColor: isDark ? status.bgDark : status.bg,
              borderColor: isDark ? `${status.color}22` : `${status.color}18`,
            },
          ]}
        >
          <View
            style={[
              styles.statusIconCircle,
              { backgroundColor: `${status.color}20` },
            ]}
          >
            <Lucide name={status.icon as any} size={22} color={status.color} />
          </View>
          <View style={styles.statusBannerText}>
            <Text style={[styles.statusLabel, { color: status.color }]}>
              {status.label}
            </Text>
            <Text
              style={[
                styles.statusMeta,
                { color: isDark ? colors.textSecondary : "#6b7280" },
              ]}
            >
              Paid via {paymentMethod} · {formatDate(sale.created_at)}
            </Text>
          </View>
        </View>

        {/* Order Info Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: isDark ? "#262930" : "#eef0f4",
            },
          ]}
        >
          <InfoRow
            label="Order Number"
            value={`#ORD-${sale.sale_number}`}
            valueWeight="700"
            colors={colors}
            isDark={isDark}
          />
          <View
            style={[
              styles.cardDivider,
              { backgroundColor: isDark ? "#22252a" : "#f0f2f5" },
            ]}
          />
          <InfoRow
            label="Customer"
            value={sale.customer_name || "Walk-in Customer"}
            valueWeight="600"
            colors={colors}
            isDark={isDark}
          />
          {sale.customer_phone && (
            <>
              <View
                style={[
                  styles.cardDivider,
                  { backgroundColor: isDark ? "#22252a" : "#f0f2f5" },
                ]}
              />
              <InfoRow
                label="Phone"
                value={sale.customer_phone}
                colors={colors}
                isDark={isDark}
              />
            </>
          )}
        </View>

        {/* Items Ordered */}
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          ITEMS ORDERED
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: isDark ? "#262930" : "#eef0f4",
            },
          ]}
        >
          {sale.items.map((item, index) => (
            <View key={item.product_id + index}>
              {index > 0 && (
                <View
                  style={[
                    styles.cardDivider,
                    { backgroundColor: isDark ? "#22252a" : "#f0f2f5" },
                  ]}
                />
              )}
              <View style={styles.itemRow}>
                <View
                  style={[
                    styles.itemAvatar,
                    {
                      backgroundColor: isDark
                        ? colors.backgroundElement
                        : "#f3f4f6",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.itemAvatarText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {item.product_name.charAt(0).toUpperCase()}
                  </Text>
                </View>

                <View style={styles.itemDetails}>
                  <Text
                    style={[styles.itemName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {item.product_name}
                  </Text>
                  <Text
                    style={[
                      styles.itemUnitPrice,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {activeSymbol()}{item.unit_price.toLocaleString()}
                  </Text>
                </View>

                <View
                  style={[
                    styles.qtyBadge,
                    {
                      backgroundColor: isDark
                        ? colors.backgroundElement
                        : "#f3f4f6",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.qtyBadgeText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    ×{item.qty}
                  </Text>
                </View>

                <Text style={[styles.itemLineTotal, { color: colors.text }]}>
                  {activeSymbol()}{(item.qty * item.unit_price).toLocaleString()}
                </Text>
              </View>
            </View>
          ))}
        </View>

        {/* Summary */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: isDark ? "#262930" : "#eef0f4",
              borderBottomEndRadius: 14,
              borderBottomStartRadius: 14,
            },
          ]}
        >
          <SummaryRow
            label="Subtotal"
            value={`${activeSymbol()}${sale.subtotal.toLocaleString()}`}
            colors={colors}
          />
          {sale.tax > 0 && (
            <SummaryRow
              label="Tax"
              value={`${activeSymbol()}${sale.tax.toLocaleString()}`}
              colors={colors}
            />
          )}
          {sale.discount > 0 && (
            <SummaryRow
              label="Discount"
              value={`-${activeSymbol()}${sale.discount.toLocaleString()}`}
              colors={colors}
            />
          )}

          <View style={styles.dashedSeparatorContainer}>
            <View
              style={[
                styles.dashedSeparator,
                {
                  borderColor: isDark
                    ? "rgba(255,255,255,0.08)"
                    : "rgba(0,0,0,0.08)",
                },
              ]}
            />
          </View>

          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: colors.text }]}>
              Total
            </Text>
            <Text style={[styles.totalValue, { color: "#10b981" }]}>
              {activeSymbol()}{sale.total.toLocaleString()}
            </Text>
          </View>

          {sale.amount_paid > 0 && (
            <>
              <View style={styles.dashedSeparatorContainer}>
                <View
                  style={[
                    styles.dashedSeparator,
                    {
                      borderColor: isDark
                        ? "rgba(255,255,255,0.08)"
                        : "rgba(0,0,0,0.08)",
                    },
                  ]}
                />
              </View>

              <SummaryRow
                label="Amount Paid"
                value={`${activeSymbol()}${sale.amount_paid.toLocaleString()}`}
                colors={colors}
              />
              {change > 0 && (
                <SummaryRow
                  label="Change"
                  value={`${activeSymbol()}${change.toLocaleString()}`}
                  colors={colors}
                  highlight
                />
              )}
            </>
          )}
        </View>

        {(canVoid || canReturn) && (
          <View style={styles.saleActions}>
            {canVoid && (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleVoidPress}
                disabled={voidMutation.isPending}
                style={[
                  styles.voidBtn,
                  styles.saleAction,
                  {
                    borderColor: "#ef4444",
                    backgroundColor: isDark
                      ? "rgba(239, 68, 68, 0.10)"
                      : "rgba(239, 68, 68, 0.06)",
                  },
                ]}
              >
                <Lucide name="x-octagon" size={18} color="#ef4444" />
                <Text style={styles.voidBtnText}>
                  {voidMutation.isPending ? "Voiding…" : "Void Sale"}
                </Text>
              </TouchableOpacity>
            )}

            {canReturn && (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleReturnPress}
                disabled={returnMutation.isPending}
                style={[
                  styles.voidBtn,
                  styles.saleAction,
                  {
                    borderColor: "#f97316",
                    backgroundColor: isDark
                      ? "rgba(249, 115, 22, 0.10)"
                      : "rgba(249, 115, 22, 0.06)",
                  },
                ]}
              >
                <Lucide name="undo-2" size={18} color="#f97316" />
                <Text style={[styles.voidBtnText, { color: "#f97316" }]}>
                  {returnMutation.isPending ? "Returning…" : "Return Sale"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={{ height: 80 }} />
      </ScrollView>

      <AppBottomSheet
        visible={voidReasonSheetVisible}
        onVisibleChange={handleVoidReasonSheetChange}
        snapPoints={["60%"]}
      >
        <Text
          style={{
            color: colors.text,
            fontSize: 18,
            fontWeight: "700",
            marginBottom: 8,
          }}
        >
          {selectedVoidReason ? "Confirm void" : "Void Reason"}
        </Text>
        {selectedVoidReason ? (
          <>
            <Text
              style={{
                color: colors.textSecondary,
                fontSize: 14,
                lineHeight: 20,
                marginBottom: 20,
              }}
            >
              Stock will be returned and the cash entry reversed. This cannot
              be undone.
            </Text>
            <View style={{ gap: 10 }}>
              <Button
                title="Void Sale"
                variant="danger"
                loading={voidMutation.isPending}
                loadingTitle="Voiding..."
                onPress={() => voidMutation.mutate(selectedVoidReason)}
              />
              <Button
                title="Cancel"
                variant="secondary"
                disabled={voidMutation.isPending}
                onPress={() => handleVoidReasonSheetChange(false)}
              />
            </View>
          </>
        ) : (
          <>
            <Text
              style={{
                color: colors.textSecondary,
                fontSize: 14,
                lineHeight: 20,
                marginBottom: 16,
              }}
            >
              Select a reason for voiding this sale.
            </Text>
            <View style={{ gap: 10 }}>
              {voidReasons.map((reason) => (
                <Button
                  key={reason.value}
                  title={reason.label}
                  variant="outline"
                  onPress={() => setSelectedVoidReason(reason.value)}
                />
              ))}
              <Button
                title="Cancel"
                variant="secondary"
                onPress={() => handleVoidReasonSheetChange(false)}
              />
            </View>
          </>
        )}
      </AppBottomSheet>
    </View>
  );
};

const InfoRow = ({
  label,
  value,
  valueWeight = "600",
  colors,
  isDark,
}: {
  label: string;
  value: string;
  valueWeight?: "600" | "700" | "800";
  colors: ColorPalette;
  isDark: boolean;
}) => (
  <View style={styles.infoRow}>
    <Text style={[styles.infoLabel, { color: isDark ? "#9ca3af" : "#6b7280" }]}>
      {label}
    </Text>
    <Text
      style={[
        styles.infoValue,
        { color: colors.text, fontWeight: valueWeight },
      ]}
    >
      {value}
    </Text>
  </View>
);

const SummaryRow = ({
  label,
  value,
  colors,
  highlight,
}: {
  label: string;
  value: string;
  colors: ColorPalette;
  highlight?: boolean;
}) => (
  <View style={styles.summaryRow}>
    <Text
      style={[
        styles.summaryLabel,
        { color: highlight ? colors.text : "#6b7280" },
      ]}
    >
      {label}
    </Text>
    <Text
      style={[
        styles.summaryValue,
        { color: highlight ? "#10b981" : colors.text },
        highlight && { fontWeight: "700" },
      ]}
    >
      {value}
    </Text>
  </View>
);

export default OrderDetails;

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    padding: 16,
    paddingBottom: 16,
    gap: 6,
  },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    // borderRadius: 14,
    borderTopEndRadius: 14,
    borderTopStartRadius: 14,
    padding: 16,
    gap: 14,
    borderWidth: 1,
  },
  statusIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  statusBannerText: {
    flex: 1,
    gap: 3,
  },
  statusLabel: {
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  statusMeta: {
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
  },
  card: {
    // borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 0,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1.2,
    paddingHorizontal: 4,
    paddingTop: 14,
    paddingBottom: 4,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 13,
  },
  infoLabel: {
    fontSize: 14,
    fontWeight: "400",
  },
  infoValue: {
    fontSize: 14,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  itemAvatar: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  itemAvatarText: {
    fontSize: 16,
    fontWeight: "700",
  },
  itemDetails: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.15,
  },
  itemUnitPrice: {
    fontSize: 13,
    fontWeight: "400",
  },
  qtyBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 34,
    alignItems: "center",
  },
  qtyBadgeText: {
    fontSize: 13,
    fontWeight: "600",
  },
  itemLineTotal: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.2,
    minWidth: 70,
    textAlign: "right",
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  summaryLabel: {
    fontSize: 14,
    fontWeight: "400",
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: "600",
  },
  dashedSeparatorContainer: {
    paddingVertical: 8,
  },
  dashedSeparator: {
    borderBottomWidth: 1,
    borderStyle: "dashed",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  totalValue: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  voidBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  saleActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  saleAction: {
    flex: 1,
    minHeight: 52,
  },
  voidBtnText: {
    color: "#ef4444",
    fontSize: 15,
    fontWeight: "700",
  },
});
