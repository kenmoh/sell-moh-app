import { fetchTipsSummary, listTips } from "@/api/tips";
import { fetchBusinessSettings } from "@/api/business";
import { Button } from "@/components/button";
import { Colors } from "@/constants/theme";
import { useSession } from "@/lib/ctx";
import { formatMoney } from "@/lib/currency";
import { useCurrency } from "@/lib/currency-context";
import type { Tip } from "@/types/tips";
import { useQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";

type StatusFilter = "pending" | "settled" | "all";

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "settled", label: "Settled" },
  { key: "all", label: "All" },
];

function safeDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function MyTipsScreen() {
  const { user } = useSession();
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const { currency } = useCurrency();
  const cashierId = user?.user_id ?? "";
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const { data: businessSettings } = useQuery({
    queryKey: ["business-settings"],
    queryFn: fetchBusinessSettings,
    staleTime: 5 * 60 * 1000,
  });
  const tipsDisabled = businessSettings?.show_tips === false;

  const {
    data: summaries,
    isPending: summaryPending,
    isError: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ["tips-summary", cashierId],
    queryFn: () => fetchTipsSummary(cashierId),
    enabled: !!cashierId && !tipsDisabled,
  });

  const {
    data: tipsData,
    isPending: tipsPending,
    isError: tipsError,
    refetch: refetchTips,
  } = useQuery({
    queryKey: ["my-tips", cashierId, statusFilter],
    queryFn: () =>
      listTips({
        cashier_id: cashierId,
        status: statusFilter === "all" ? undefined : statusFilter,
      }),
    enabled: !!cashierId && !tipsDisabled,
  });

  const summary =
    summaries?.find((row) => row.cashier_id === cashierId) ?? summaries?.[0];
  const tips: Tip[] = tipsData?.items ?? [];

  // Group tip lines by sale, matching the web admin's sale headers.
  const saleGroups = new Map<
    string,
    {
      sale_id: string;
      sale_number: string;
      amount: number;
      count: number;
      tips: Tip[];
    }
  >();
  for (const tip of tips) {
    const group = saleGroups.get(tip.sale_id) ?? {
      sale_id: tip.sale_id,
      sale_number: tip.sale_number,
      amount: 0,
      count: 0,
      tips: [],
    };
    group.amount += tip.amount;
    group.count += 1;
    group.tips.push(tip);
    saleGroups.set(tip.sale_id, group);
  }
  const groups = Array.from(saleGroups.values()).sort(
    (a, b) => b.amount - a.amount,
  );

  const unsettledAmount = summary?.unsettled_amount ?? 0;
  const unsettledCount =
    summary?.unsettled_count ?? tips.filter((tip) => tip.status === "pending").length;

  if (!cashierId) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          Sign in as a cashier to see tips.
        </Text>
      </View>
    );
  }

  if (tipsDisabled) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          Tips are turned off for cashiers by your business owner.
        </Text>
      </View>
    );
  }

  if (summaryPending || tipsPending) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: "My Tips", headerShown: true }} />
        <ActivityIndicator size="large" color={colors.buttonPrimary} />
      </View>
    );
  }

  if (summaryError || tipsError) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: "My Tips", headerShown: true }} />
        <Text style={[styles.errorTitle, { color: colors.text }]}>
          Couldn&apos;t load your tips
        </Text>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          Check your connection and try again.
        </Text>
        <Button
          title="Retry"
          size="sm"
          onPress={() => {
            void refetchSummary();
            void refetchTips();
          }}
        />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <Stack.Screen options={{ title: "My Tips", headerShown: true }} />

      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <View style={styles.summaryRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Unsettled tips
            </Text>
            <Text style={[styles.amount, { color: colors.text }]}>
              {formatMoney(unsettledAmount, currency, { decimals: 2 })}
            </Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              {unsettledCount} pending tip line{unsettledCount === 1 ? "" : "s"}.
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <View style={[styles.badge, { backgroundColor: colors.backgroundElement }]}>
              <Text style={[styles.badgeText, { color: colors.text }]}>
                {summary?.settled_count ?? 0} settled
              </Text>
            </View>
            <Text
              style={[
                styles.hint,
                { color: colors.textSecondary, marginTop: 4 },
              ]}
            >
              {formatMoney(summary?.settled_amount ?? 0, currency, {
                decimals: 2,
              })}{" "}
              paid out
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.filters}>
        {FILTERS.map((filter) => {
          const active = statusFilter === filter.key;
          return (
            <Pressable
              key={filter.key}
              onPress={() => setStatusFilter(filter.key)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: active
                    ? colors.buttonPrimary
                    : colors.backgroundElement,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: active ? "#ffffff" : colors.textSecondary },
                ]}
              >
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {groups.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          No tips
          {statusFilter !== "all" ? ` with status "${statusFilter}"` : ""}.
        </Text>
      ) : (
        groups.map((group) => (
          <View
            key={group.sale_id}
            style={[styles.saleCard, { backgroundColor: colors.card }]}
          >
            <View style={[styles.saleHeader, { borderBottomColor: colors.backgroundElement }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.saleTitle, { color: colors.text }]}>
                  Sale #{group.sale_number}
                </Text>
                <Text style={[styles.saleMeta, { color: colors.textSecondary }]}>
                  {group.count} tip line{group.count === 1 ? "" : "s"} ·{" "}
                  {formatMoney(group.amount, currency, { decimals: 2 })}
                </Text>
              </View>
            </View>

            {group.tips.map((tip, index) => (
              <View
                key={tip.id}
                style={[
                  styles.tipRow,
                  index < group.tips.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.backgroundElement,
                  },
                ]}
              >
                <View style={styles.tipBody}>
                  <Text style={[styles.tipName, { color: colors.text }]}>
                    {tip.product_name ?? "Item"}
                  </Text>
                  <Text style={[styles.tipMeta, { color: colors.textSecondary }]}>
                    Qty {tip.qty} · earned {safeDate(tip.earned_at)}
                  </Text>
                </View>
                <View style={styles.tipRight}>
                  <Text style={[styles.tipAmount, { color: colors.text }]}>
                    {formatMoney(tip.amount, currency, { decimals: 2 })}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      {
                        backgroundColor:
                          tip.status === "settled"
                            ? "rgba(5, 150, 105, 0.12)"
                            : tip.status === "voided"
                              ? "rgba(220, 38, 38, 0.12)"
                              : "rgba(217, 119, 6, 0.12)",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        {
                          color:
                            tip.status === "settled"
                              ? "#059669"
                              : tip.status === "voided"
                                ? "#DC2626"
                                : "#D97706",
                        },
                      ]}
                    >
                      {tip.status}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
        ))
      )}

      <Text style={[styles.footer, { color: colors.textSecondary }]}>
        Tips are settled by the business owner from the Settlements page.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  card: { padding: 16, borderRadius: 12, marginBottom: 16 },
  summaryRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  label: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  amount: { fontSize: 26, fontWeight: "800", marginTop: 4 },
  hint: { fontSize: 12, marginTop: 4 },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  filters: { flexDirection: "row", gap: 8, marginBottom: 12 },
  filterPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  filterText: { fontSize: 12, fontWeight: "700" },
  saleCard: { borderRadius: 12, marginBottom: 12, overflow: "hidden" },
  saleHeader: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  saleTitle: { fontSize: 14, fontWeight: "700" },
  saleMeta: { fontSize: 11, marginTop: 2 },
  tipRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tipBody: { flex: 1 },
  tipName: { fontSize: 14, fontWeight: "600" },
  tipMeta: { fontSize: 11, marginTop: 2 },
  tipRight: { alignItems: "flex-end", gap: 4 },
  tipAmount: { fontSize: 14, fontWeight: "700" },
  statusBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  statusText: { fontSize: 10, fontWeight: "700", textTransform: "capitalize" },
  errorTitle: { fontSize: 16, fontWeight: "700" },
  empty: { fontSize: 14, paddingVertical: 8 },
  footer: { fontSize: 12, marginTop: 8 },
});
