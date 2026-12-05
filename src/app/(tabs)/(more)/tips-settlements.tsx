import { fetchTipsSummary, listSettlements, listTips, settleTips } from "@/api/tips";
import { Button } from "@/components/button";
import { Colors } from "@/constants/theme";
import { useSession } from "@/lib/ctx";
import { formatMoney } from "@/lib/currency";
import { useCurrency } from "@/lib/currency-context";
import { useToast } from "@/hooks/use-toast";
import type { Tip, TipsSummary } from "@/types/tips";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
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

interface CashierGroup {
  cashier_id: string;
  cashier_name: string;
  amount: number;
  count: number;
  tips: Tip[];
}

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

export default function TipsSettlementsScreen() {
  const { user } = useSession();
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const { currency } = useCurrency();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canRead = (user?.permissions ?? []).includes("tips:read");
  const canSettle = (user?.permissions ?? []).includes("tips:settle");
  const [expandedCashier, setExpandedCashier] = useState<string | null>(null);

  const pendingQuery = useQuery({
    queryKey: ["pending-tips"],
    queryFn: () => listTips({ status: "pending", page_size: 100 }),
    enabled: canRead,
  });

  const settlementsQuery = useQuery({
    queryKey: ["tip-settlements"],
    queryFn: listSettlements,
    enabled: canRead,
  });

  // Summary rows are the only place the API exposes cashier names; use them
  // to label settlement history, which omits cashier_name.
  const summaryQuery = useQuery({
    queryKey: ["tips-summary", "all"],
    queryFn: () => fetchTipsSummary(),
    enabled: canRead,
  });

  const settleMutation = useMutation({
    mutationFn: settleTips,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["pending-tips"] });
      void queryClient.invalidateQueries({ queryKey: ["tip-settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["tips-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["my-tips"] });
      setExpandedCashier(null);
      toast.success("Tips settled", "All pending tips were marked settled.");
    },
    onError: (error: any) => {
      toast.error("Settlement failed", error?.message ?? "Please try again.");
    },
  });

  const tips: Tip[] = pendingQuery.data?.items ?? [];
  const settlements = settlementsQuery.data ?? [];
  const summaries: TipsSummary[] = summaryQuery.data ?? [];

  const nameByCashier = new Map<string, string>();
  for (const row of summaries) {
    nameByCashier.set(row.cashier_id, row.cashier_name ?? "Cashier");
  }

  const groups = new Map<string, CashierGroup>();
  for (const tip of tips) {
    const group = groups.get(tip.cashier_id) ?? {
      cashier_id: tip.cashier_id,
      cashier_name: tip.cashier_name ?? nameByCashier.get(tip.cashier_id) ?? "Cashier",
      amount: 0,
      count: 0,
      tips: [],
    };
    group.amount += tip.amount;
    group.count += 1;
    group.tips.push(tip);
    groups.set(tip.cashier_id, group);
  }
  const groupList = Array.from(groups.values()).sort(
    (a, b) => b.amount - a.amount,
  );

  const confirmSettle = (cashierId: string, cashierName: string) => {
    if (!canSettle) return;
    Alert.alert(
      `Settle tips for ${cashierName}`,
      "This will mark all pending tips for this cashier as settled.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Settle",
          onPress: () => {
            settleMutation.mutate({
              cashier_id: cashierId,
              period_start: new Date(0).toISOString(),
              period_end: new Date().toISOString(),
              note: `POS settlement for ${cashierName}`,
            });
          },
        },
      ],
    );
  };

  const retryAll = () => {
    void pendingQuery.refetch();
    void settlementsQuery.refetch();
    void summaryQuery.refetch();
  };

  if (!canRead) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Stack.Screen
          options={{ title: "Tips & Settlements", headerShown: true }}
        />
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          You need the tips:read permission to view tips.
        </Text>
      </View>
    );
  }

  if (pendingQuery.isPending || settlementsQuery.isPending) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Stack.Screen
          options={{ title: "Tips & Settlements", headerShown: true }}
        />
        <ActivityIndicator size="large" color={colors.buttonPrimary} />
      </View>
    );
  }

  if (pendingQuery.isError || settlementsQuery.isError) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Stack.Screen
          options={{ title: "Tips & Settlements", headerShown: true }}
        />
        <Text style={[styles.errorTitle, { color: colors.text }]}>
          Couldn&apos;t load tips
        </Text>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          Check your connection and try again.
        </Text>
        <Button title="Retry" size="sm" onPress={retryAll} />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <Stack.Screen
        options={{ title: "Tips & Settlements", headerShown: true }}
      />

      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          Cashiers with pending tips
        </Text>
        {groupList.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textSecondary }]}>
            No pending tips to settle.
          </Text>
        ) : (
          groupList.map((group) => {
            const expanded = expandedCashier === group.cashier_id;
            return (
              <View
                key={group.cashier_id}
                style={[
                  styles.group,
                  { borderBottomColor: colors.backgroundElement },
                ]}
              >
                <Pressable
                  onPress={() =>
                    setExpandedCashier(expanded ? null : group.cashier_id)
                  }
                  style={styles.groupRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowName, { color: colors.text }]}>
                      {group.cashier_name}
                    </Text>
                    <Text
                      style={[styles.rowMeta, { color: colors.textSecondary }]}
                    >
                      {group.count} pending tip line
                      {group.count === 1 ? "" : "s"}
                      {expanded ? " · tap to hide" : " · tap to view"}
                    </Text>
                  </View>
                  <View style={styles.groupRight}>
                    <Text style={[styles.rowAmount, { color: colors.text }]}>
                      {formatMoney(group.amount, currency, { decimals: 2 })}
                    </Text>
                    {canSettle ? (
                      <Button
                        size="sm"
                        title="Settle"
                        loading={
                          settleMutation.isPending &&
                          settleMutation.variables?.cashier_id === group.cashier_id
                        }
                        onPress={() =>
                          confirmSettle(group.cashier_id, group.cashier_name)
                        }
                      />
                    ) : null}
                  </View>
                </Pressable>

                {expanded
                  ? group.tips.map((tip) => (
                      <View
                        key={tip.id}
                        style={[
                          styles.tipLine,
                          { backgroundColor: colors.backgroundElement },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.tipName, { color: colors.text }]}
                          >
                            {tip.product_name ?? "Item"}
                          </Text>
                          <Text
                            style={[
                              styles.tipMeta,
                              { color: colors.textSecondary },
                            ]}
                          >
                            Sale {tip.sale_number} · Qty {tip.qty} ·{" "}
                            {safeDate(tip.earned_at)}
                          </Text>
                        </View>
                        <Text style={[styles.tipAmount, { color: colors.text }]}>
                          {formatMoney(tip.amount, currency, { decimals: 2 })}
                        </Text>
                      </View>
                    ))
                  : null}
              </View>
            );
          })
        )}
      </View>

      {settlements.length > 0 ? (
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Settlement history
          </Text>
          {settlements.map((settlement) => (
            <View
              key={settlement.id}
              style={[
                styles.historyRow,
                { borderBottomColor: colors.backgroundElement },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowName, { color: colors.text }]}>
                  {settlement.cashier_name ??
                    nameByCashier.get(settlement.cashier_id) ??
                    "Cashier"}
                </Text>
                <Text style={[styles.rowMeta, { color: colors.textSecondary }]}>
                  {settlement.tip_count} tip
                  {settlement.tip_count === 1 ? "" : "s"} · paid{" "}
                  {safeDate(settlement.paid_at)}
                </Text>
              </View>
              <View style={styles.groupRight}>
                <Text style={[styles.rowAmount, { color: colors.text }]}>
                  {formatMoney(settlement.amount, currency, { decimals: 2 })}
                </Text>
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <Text
                    style={[styles.statusText, { color: colors.textSecondary }]}
                  >
                    {settlement.status}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {!canSettle ? (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          You need the tips:settle permission to settle tips.
        </Text>
      ) : null}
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
  card: { padding: 14, borderRadius: 12, marginBottom: 16 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
  },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  groupRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  groupRight: { alignItems: "flex-end", gap: 6 },
  rowName: { fontSize: 14, fontWeight: "600" },
  rowMeta: { fontSize: 11, marginTop: 2 },
  rowAmount: { fontSize: 14, fontWeight: "700" },
  tipLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
  },
  tipName: { fontSize: 13, fontWeight: "600" },
  tipMeta: { fontSize: 10, marginTop: 1 },
  tipAmount: { fontSize: 13, fontWeight: "700" },
  historyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  statusBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  statusText: { fontSize: 10, fontWeight: "700", textTransform: "capitalize" },
  errorTitle: { fontSize: 16, fontWeight: "700" },
  empty: { fontSize: 14, paddingVertical: 4 },
  hint: { fontSize: 13, marginTop: 4 },
});
