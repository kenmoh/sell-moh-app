import {
  changePlan,
  createBillingSettleLink,
  createWalletFundingLink,
  fetchBillableTransactions,
  fetchFeeTiers,
  fetchInvoices,
  fetchPublicPlans,
  fetchSubscription,
  fetchUpgradeQuote,
  fetchWallet,
  fetchWalletTransactions,
  formatCurrency,
  payUpgrade,
  setAutoDebit,
  type BillingInvoice,
} from "@/api/billing";
import { useToast } from "@/hooks/use-toast";
import { Host, Switch } from "@expo/ui";
import { useCurrency } from "@/lib/currency-context";
import { Colors } from "@/constants/theme";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const BillingScreen = () => {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const colors = Colors[isDark ? "dark" : "light"];

  const {
    data: subscription,
    isError: subError,
  } = useQuery({
    queryKey: ["billing-subscription"],
    queryFn: fetchSubscription,
  });

  const { data: publicPlans } = useQuery({
    queryKey: ["billing-public-plans"],
    queryFn: fetchPublicPlans,
  });

  const {
    data: invoices,
    isError: invError,
  } = useQuery({
    queryKey: ["billing-invoices"],
    queryFn: fetchInvoices,
  });

  const {
    data: wallet,
    isError: walletError,
  } = useQuery({
    queryKey: ["billing-wallet"],
    queryFn: fetchWallet,
  });

  const {
    data: walletTxns,
    isError: txnsError,
  } = useQuery({
    queryKey: ["billing-wallet-transactions"],
    queryFn: fetchWalletTransactions,
  });

  const {
    data: billables,
    isError: billablesError,
  } = useQuery({
    queryKey: ["billing-billable-transactions"],
    queryFn: fetchBillableTransactions,
  });

  const queryClient = useQueryClient();
  const toast = useToast();
  const { currency } = useCurrency();

  const { data: feeTiers } = useQuery({
    queryKey: ["pricing-fee-tiers"],
    queryFn: fetchFeeTiers,
  });

  const changePlanMutation = useMutation({
    mutationFn: (slug: string) => changePlan({ plan_slug: slug }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
      void queryClient.invalidateQueries({ queryKey: ["billing-invoices"] });
    },
  });

  const fundMutation = useMutation({
    mutationFn: (amount: number) => createWalletFundingLink({ amount }),
    onSuccess: (result) => {
      // Open Flutterwave checkout link
      void Linking.openURL(result.link);
    },
  });

  const linkMutation = useMutation({
    mutationFn: createBillingSettleLink,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["billing-wallet"] });
      void Linking.openURL(result.link);
    },
  });

  const autoDebitMutation = useMutation({
    mutationFn: (enabled: boolean) => setAutoDebit(enabled),
    onSuccess: (_data, enabled) => {
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
      toast.success("Auto debit", enabled ? "Enabled" : "Disabled");
    },
    onError: (error: any) => toast.error("Couldn't update auto debit", error.message),
  });

  const [selectedPlan, setSelectedPlan] = useState("");
  const [fundAmount, setFundAmount] = useState("");
  const [upgradeInterval, setUpgradeInterval] = useState<"monthly" | "annual">("monthly");

  const { data: upgradeQuote } = useQuery({
    queryKey: ["upgrade-quote", selectedPlan, upgradeInterval],
    queryFn: () => fetchUpgradeQuote(selectedPlan, upgradeInterval),
    enabled: !!selectedPlan,
  });

  const upgradeMutation = useMutation({
    mutationFn: (method: "wallet" | "gateway") =>
      payUpgrade(selectedPlan, upgradeInterval, method),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
      void queryClient.invalidateQueries({ queryKey: ["billing-wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["billing-limits"] });
      if (result.status === "pending" && result.link) {
        void Linking.openURL(result.link);
        toast.info("Payment opened", "Your plan activates once payment is confirmed");
      } else if (result.status === "completed") {
        toast.success("Plan upgraded", `Paid ${formatCurrency(result.amount, currency)}`);
      } else {
        toast.success("Plan change scheduled", "Takes effect next billing period");
      }
      setSelectedPlan("");
    },
    onError: (error: any) => {
      if (/limit reached/i.test(error?.message ?? "")) {
        toast.error("Plan limit", error.message);
      } else {
        toast.error("Couldn't upgrade plan", error.message);
      }
    },
  });

  const sub = subscription;
  const pendingBalance = sub?.accrued_debt ?? 0;
  const canPay = pendingBalance > 0;

  const invList = invoices ?? [];
  const walletList = walletTxns ?? [];
  const billableList = billables ?? [];

  const tierBreakdown = billableList.reduce(
    (acc: { label: string; count: number; amount: number; fee: number }[], b) => {
      const label = b.fee_label_snapshot ?? "Standard";
      const existing = acc.find((t) => t.label === label);
      if (existing) {
        existing.count += 1;
        existing.amount += b.transaction_amount;
        existing.fee += b.transaction_fee;
      } else {
        acc.push({
          label,
          count: 1,
          amount: b.transaction_amount,
          fee: b.transaction_fee,
        });
      }
      return acc;
    },
    []
  );

  if (
    subError ||
    invError ||
    walletError ||
    txnsError ||
    billablesError
  ) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.buttonPrimary} />
      </View>
    );
  }

  if (!sub) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.buttonPrimary} />
      </View>
    );
  }

  const unpaidTotal = invList
    .filter((i: BillingInvoice) => i.status !== "paid")
    .reduce((sum: number, i: BillingInvoice) => sum + i.amount_due, 0);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingBottom: insets.bottom + 24,
      }}
    >
      <Stack.Screen
        options={{
          title: "Billing",
          headerShown: true,
        }}
      />

      {/* Summary Cards */}
      <View style={styles.row}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={styles.label}>Subscription</Text>
          <Text style={styles.value}>{sub.status}</Text>
          <Text style={styles.meta}>
            Plan:{" "}
            {publicPlans?.find((p) => p.id === sub?.plan_id)?.name ??
              sub?.plan_id}
          </Text>
          <Text style={styles.meta}>
            Next billing:{" "}
            {new Date(sub.next_billing_date).toLocaleDateString("en-NG", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Accrued debt: {formatCurrency(pendingBalance)}
          </Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Debt cap: {formatCurrency(sub.debt_cap, currency)}
          </Text>
          <View style={[styles.linkRow, { marginTop: 8 }]}>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Auto debit
            </Text>
            <Host matchContents>
              <Switch
                value={sub.auto_debit_enabled}
                onValueChange={(v) => autoDebitMutation.mutate(v)}
              />
            </Host>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={styles.label}>Wallet Balance</Text>
          <Text style={styles.valueBig}>
            {formatCurrency(wallet?.balance ?? 0)}
          </Text>
          <Text style={styles.meta}>{wallet?.currency ?? "NGN"}</Text>
          <TextInput
            style={[styles.input, { color: colors.text, marginTop: 8 }]}
            placeholder="Amount to fund"
            keyboardType="numeric"
            value={fundAmount}
            onChangeText={setFundAmount}
          />
          <Pressable
            onPress={() => {
              const amount = Number(fundAmount);
              if (amount > 0) {
                fundMutation.mutate(amount);
                setFundAmount("");
              } else {
                toast.error("Enter an amount", "Enter a valid amount to fund");
              }
            }}
            style={[styles.linkRow, { marginTop: 8 }]}
          >
            <Lucide name="plus" size={14} color={colors.buttonPrimary} />
            <Text style={[styles.linkText, { color: colors.buttonPrimary }]}>
              Fund Wallet
            </Text>
          </Pressable>
          {canPay && (
            <Pressable
              onPress={() => linkMutation.mutate()}
              style={[styles.linkRow, { marginTop: 6 }]}
            >
              <Lucide name="alert-circle" size={14} color="#DC2626" />
              <Text style={[styles.linkText, { color: "#DC2626" }]}>
                Clear Debt
              </Text>
            </Pressable>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={styles.label}>Outstanding</Text>
          <Text style={[styles.valueBig, { color: "#DC2626" }]}>
            {formatCurrency(unpaidTotal)}
          </Text>
          <Text style={styles.meta}>
            {invList.filter((i) => i.status === "issued").length} unpaid
            invoice(s)
          </Text>
        </View>
      </View>

      {/* Plan Change / Upgrade */}
      <View style={[styles.section, { backgroundColor: colors.card }]}>
        <Text style={styles.sectionTitle}>Change Plan</Text>
        <Text style={styles.sectionSub}>
          Upgrade now to activate immediately — pay from your wallet or with a
          card. Downgrades take effect at the next billing period.
        </Text>
        <TextInput
          style={[styles.input, { color: colors.text }]}
          placeholder="Plan slug — e.g. basic, pro"
          value={selectedPlan}
          onChangeText={setSelectedPlan}
        />

        {!!selectedPlan && (
          <>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              {(["monthly", "annual"] as const).map((interval) => (
                <Pressable
                  key={interval}
                  onPress={() => setUpgradeInterval(interval)}
                  style={[
                    styles.intervalButton,
                    upgradeInterval === interval && { backgroundColor: colors.buttonPrimary },
                  ]}
                >
                  <Text
                    style={[
                      styles.intervalText,
                      upgradeInterval === interval && { color: "#fff" },
                    ]}
                  >
                    {interval === "monthly" ? "Monthly" : "Annual"}
                  </Text>
                </Pressable>
              ))}
            </View>

            {upgradeQuote && (
              <View style={[styles.breakdownCard, { marginTop: 10 }]}>
                {upgradeInterval === "annual" && (
                  <>
                    <View style={styles.breakdownRow}>
                      <Text style={styles.breakdownLabel}>
                        12 months at {formatCurrency(upgradeQuote.base_price / 12)}/mo
                      </Text>
                      <Text style={styles.breakdownValue}>
                        {formatCurrency(upgradeQuote.base_price)}
                      </Text>
                    </View>
                    {upgradeQuote.discount_amount > 0 && (
                      <View style={styles.breakdownRow}>
                        <Text style={styles.breakdownLabel}>
                          Annual discount ({upgradeQuote.discount_pct}%)
                        </Text>
                        <Text style={[styles.breakdownFee, { color: "#059669" }]}>
                          −{formatCurrency(upgradeQuote.discount_amount)}
                        </Text>
                      </View>
                    )}
                  </>
                )}
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Plan price</Text>
                  <Text style={styles.breakdownValue}>{formatCurrency(upgradeQuote.gross)}</Text>
                </View>
                {upgradeQuote.credit > 0 && (
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Unused-time credit</Text>
                    <Text style={[styles.breakdownFee, { color: "#059669" }]}>
                      −{formatCurrency(upgradeQuote.credit)}
                    </Text>
                  </View>
                )}
                <View style={[styles.breakdownRow, { borderTopWidth: 1, borderTopColor: colors.backgroundElement, paddingTop: 6 }]}>
                  <Text style={[styles.breakdownLabel, { fontWeight: "700" }]}>Amount due</Text>
                  <Text style={[styles.breakdownValue, { fontWeight: "700" }]}>
                    {formatCurrency(upgradeQuote.amount_due)}
                  </Text>
                </View>
                <Text style={[styles.invMeta, { marginTop: 4 }]}>
                  New {upgradeQuote.period_days}-day period starts immediately.
                </Text>
              </View>
            )}

            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              <View style={{ flex: 1 }}>
                <Pressable
                  onPress={() => upgradeMutation.mutate("wallet")}
                  disabled={upgradeMutation.isPending}
                  style={[styles.button, { backgroundColor: colors.backgroundElement }]}
                >
                  <Text style={[styles.buttonText, { color: colors.text }]}>Pay from wallet</Text>
                </Pressable>
              </View>
              <View style={{ flex: 1 }}>
                <Pressable
                  onPress={() => upgradeMutation.mutate("gateway")}
                  disabled={upgradeMutation.isPending}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>
                    {upgradeMutation.isPending ? "Processing…" : "Pay with card"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </>
        )}

        <Pressable
          onPress={() => changePlanMutation.mutate(selectedPlan)}
          disabled={changePlanMutation.isPending || !selectedPlan}
          style={[styles.button, { marginTop: 10, backgroundColor: "transparent" }]}
        >
          <Text style={[styles.buttonText, { color: colors.textSecondary }]}>
            {changePlanMutation.isPending ? "Scheduling…" : "Schedule downgrade for next period"}
          </Text>
        </Pressable>
      </View>

      {/* Invoices */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Invoices</Text>
        <FlatList
          data={invList}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <View style={[styles.invCard, { backgroundColor: colors.card }]}>
              <View style={styles.invRow}>
                <View>
                  <Text style={styles.invNumber}>{item.invoice_number}</Text>
                  <Text style={styles.invMeta}>
                    {new Date(item.due_at).toLocaleDateString("en-NG", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </Text>
                </View>
                <View style={styles.invAmounts}>
                  <Text style={styles.invTotal}>
                    {formatCurrency(item.total_amount)}
                  </Text>
                  <Text style={styles.invDue}>
                    {formatCurrency(item.amount_due)}
                  </Text>
                </View>
                <View>
                  <Text
                    style={[
                      styles.badge,
                      {
                        backgroundColor:
                          item.status === "paid"
                            ? "rgba(5, 150, 105, 0.12)"
                            : "rgba(217, 119, 6, 0.12)",
                        color:
                          item.status === "paid"
                            ? "#059669"
                            : "#D97706",
                      },
                    ]}
                  >
                    {item.status}
                  </Text>
                </View>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                {invList.length === 0
                  ? "No invoices yet."
                  : "All invoices are settled."}
              </Text>
            </View>
          }
        />
      </View>

      {/* Transaction Fees */}
      <View style={styles.section}>
        {/* Tier breakdown summary */}
        {(billableList.length > 0 && (
          <View style={styles.breakdownCard}>
            <Text style={[styles.sectionTitle, { fontSize: 13, marginBottom: 10 }]}>
              Fee Breakdown by Tier
            </Text>
            {tierBreakdown.map((t) => (
              <View key={t.label} style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>{t.label}</Text>
                <View style={styles.breakdownValues}>
                  <Text style={styles.breakdownValue}>
                    {t.count} sale(s)
                  </Text>
                  <Text style={styles.breakdownFee}>
                    {formatCurrency(t.fee)}
                  </Text>
                </View>
              </View>
            ))}
            <View style={styles.breakdownRow}>
              <Text style={[styles.breakdownLabel, { fontWeight: "700" }]}>
                Total
              </Text>
              <View style={styles.breakdownValues}>
                <Text style={[styles.breakdownValue, { fontWeight: "700" }]}>
                  {billableList.length} sale(s)
                </Text>
                <Text style={[styles.breakdownFee, { fontWeight: "700" }]}>
                  {formatCurrency(
                    billableList.reduce((s, b) => s + b.transaction_fee, 0)
                  )}
                </Text>
              </View>
            </View>
          </View>
        ))}
        <Text style={styles.sectionTitle}>Transaction Fees</Text>
        <FlatList
          data={billableList}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <View style={[styles.invCard, { backgroundColor: colors.card }]}>
              <View style={styles.invRow}>
                <View>
                  <Text style={styles.invNumber}>
                    Sale: {item.sale_id.slice(0, 8)}…
                  </Text>
                  <Text style={styles.invMeta}>
                    {new Date(item.completed_at).toLocaleDateString("en-NG", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </Text>
                </View>
                <View style={styles.invAmounts}>
                  <Text style={styles.invFee}>
                    {formatCurrency(item.transaction_fee)}
                  </Text>
                  <Text style={styles.invMeta}>
                    {item.fee_label_snapshot ?? "Standard"}
                  </Text>
                </View>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                No billable transactions yet.
              </Text>
            </View>
          }
        />
      </View>

      {/* Transaction Fee Tiers */}
      {!!feeTiers?.length && (
        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text style={styles.sectionTitle}>Transaction Fee Tiers</Text>
          <Text style={[styles.invMeta, { marginBottom: 8 }]}>
            Fee per amount band, by plan
          </Text>
          {Array.from(
            new Map(
              feeTiers.map((t) => [`${t.minimum_amount}-${t.maximum_amount ?? "inf"}`, t]),
            ).values(),
          ).map((tier) => (
            <View key={tier.id} style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>
                {formatCurrency(tier.minimum_amount)} –{" "}
                {tier.maximum_amount
                  ? formatCurrency(tier.maximum_amount)
                  : "above"}
              </Text>
              <View style={styles.breakdownValues}>
                {(publicPlans ?? []).map((p) => {
                  const fee = feeTiers.find(
                    (f) => f.plan_id === p.id && f.minimum_amount === tier.minimum_amount,
                  );
                  return (
                    <Text key={p.id} style={styles.breakdownValue}>
                      {p.name}: {fee ? formatCurrency(fee.fee_amount) : "—"}
                    </Text>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Wallet Transactions */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Wallet Transactions</Text>
        <FlatList
          data={walletList}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <View style={[styles.invCard, { backgroundColor: colors.card }]}>
              <View style={styles.invRow}>
                <View>
                  <Text style={styles.invNumber}>
                    {item.entry_type.replace("_", " ")}
                  </Text>
                  <Text style={styles.invMeta}>
                    {item.description ?? "—"}
                  </Text>
                </View>
                <View style={styles.invAmounts}>
                  <Text style={styles.invTotal}>
                    {formatCurrency(item.amount)}
                  </Text>
                </View>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                No wallet transactions yet.
              </Text>
            </View>
          }
        />
      </View>
    </ScrollView>
  );
};

export default BillingScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 16,
  },
  card: {
    flex: 1,
    minWidth: 140,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6b7280",
  },
  value: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 2,
  },
  valueBig: {
    fontSize: 24,
    fontWeight: "800",
    marginTop: 4,
  },
  meta: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 2,
  },
  section: {
    marginTop: 16,
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  sectionSub: {
    fontSize: 11,
    color: "#6b7280",
    marginBottom: 10,
  },

  /* Tier Breakdown */
  breakdownCard: {
    borderRadius: 10,
    padding: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  breakdownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  breakdownLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#374151",
  },
  breakdownValues: {
    flexDirection: "row",
    gap: 12,
  },
  breakdownValue: {
    fontSize: 13,
    fontWeight: "500",
    color: "#6b7280",
  },
  breakdownFee: {
    fontSize: 13,
    fontWeight: "600",
    color: "#059669",
  },
  input: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  button: {
    backgroundColor: "#059669",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 14,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
  },
  linkText: {
    fontSize: 13,
    fontWeight: "600",
  },
  invCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    marginBottom: 6,
  },
  invRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flex: 1,
  },
  invNumber: {
    fontSize: 13,
    fontWeight: "600",
  },
  invMeta: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 2,
  },
  invAmounts: {
    flexDirection: "row",
    gap: 8,
  },
  invTotal: {
    fontSize: 14,
    fontWeight: "700",
  },
  invFee: {
    fontSize: 14,
    fontWeight: "700",
    color: "#059669",
  },
  invDue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#DC2626",
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: "700",
  },
  empty: {
    alignItems: "center",
    paddingVertical: 24,
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    color: "#6b7280",
  },
  intervalButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d1d5db",
  },
  intervalText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#6b7280",
  },
});
