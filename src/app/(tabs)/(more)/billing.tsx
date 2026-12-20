import {
  changePlan,
  createBillingSettleLink,
  createWalletFundingLink,
  fetchBillableTransactions,
  fetchFeeTiers,
  fetchInvoices,
  fetchPendingPayments,
  fetchPublicPlans,
  fetchSubscription,
  fetchUpgradeQuote,
  fetchWallet,
  fetchWalletTransactions,
  payUpgrade,
  settleDebtFromWallet,
  setAutoDebit,
  type BillingInvoice,
  type PendingBillingPayment,
} from "@/api/billing";
import { Button } from "@/components/button";
import AppTextInput from "@/components/text-input";
import { Colors } from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import { formatMoney } from "@/lib/currency";
import { useCurrency } from "@/lib/currency-context";
import { Host, Switch } from "@expo/ui";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Same column widths as the Compare Stores table so both fee tables scroll
// and align the same way.
const FEE_TIER_LABEL_WIDTH = 156;
const FEE_TIER_COL_WIDTH = 116;

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function pendingPaymentLabel(type: PendingBillingPayment["type"]): string {
  switch (type) {
    case "plan_upgrade":
      return "Subscription plan upgrade";
    case "billing_settlement":
      return "Transaction debt settlement";
    case "wallet_funding":
      return "Wallet funding";
  }
}

const BillingScreen = () => {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const colors = Colors[isDark ? "dark" : "light"];
  const { currency } = useCurrency();
  const fmt = (amount: number | null | undefined | string) =>
    formatMoney(amount, currency, { decimals: 2 });

  const {
    data: subscription,
    isPending: subPending,
    isError: subError,
  } = useQuery({
    queryKey: ["billing-subscription"],
    queryFn: fetchSubscription,
  });

  const { data: publicPlans } = useQuery({
    queryKey: ["billing-public-plans"],
    queryFn: fetchPublicPlans,
  });

  const { data: invoices, isError: invError } = useQuery({
    queryKey: ["billing-invoices"],
    queryFn: fetchInvoices,
  });

  const { data: wallet, isError: walletError } = useQuery({
    queryKey: ["billing-wallet"],
    queryFn: fetchWallet,
  });

  const { data: walletTxns, isError: txnsError } = useQuery({
    queryKey: ["billing-wallet-transactions"],
    queryFn: fetchWalletTransactions,
  });

  const { data: billables, isError: billablesError } = useQuery({
    queryKey: ["billing-billable-transactions"],
    queryFn: fetchBillableTransactions,
  });

  const {
    data: pendingPayments,
    isPending: pendingPaymentsPending,
    isError: pendingPaymentsError,
    refetch: refetchPendingPayments,
  } = useQuery({
    queryKey: ["billing-pending-payments"],
    queryFn: fetchPendingPayments,
    refetchInterval: 10_000,
  });

  const queryClient = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (
        (previousState === "background" || previousState === "inactive") &&
        nextState === "active"
      ) {
        void queryClient.invalidateQueries({
          queryKey: ["billing-pending-payments"],
        });
        void queryClient.invalidateQueries({
          queryKey: ["billing-subscription"],
        });
        void queryClient.invalidateQueries({ queryKey: ["billing-invoices"] });
        void queryClient.invalidateQueries({ queryKey: ["billing-wallet"] });
        void queryClient.invalidateQueries({
          queryKey: ["billing-wallet-transactions"],
        });
      }
      previousState = nextState;
    });

    return () => subscription.remove();
  }, [queryClient]);

  const { data: feeTiers } = useQuery({
    queryKey: ["pricing-fee-tiers"],
    queryFn: fetchFeeTiers,
  });

  const changePlanMutation = useMutation({
    mutationFn: (slug: string) => changePlan({ plan_slug: slug }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["billing-subscription"],
      });
      void queryClient.invalidateQueries({ queryKey: ["billing-invoices"] });
      toast.success(
        "Plan change scheduled",
        "Takes effect next billing period",
      );
    },
    onError: (error: any) =>
      toast.error("Couldn't change plan", error?.message),
  });

  const fundMutation = useMutation({
    mutationFn: (amount: number) => createWalletFundingLink({ amount }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: ["billing-pending-payments"],
      });
      void Linking.openURL(result.link);
    },
    onError: (error: any) =>
      toast.error("Couldn't start funding", error?.message),
  });

  const linkMutation = useMutation({
    mutationFn: createBillingSettleLink,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["billing-wallet"] });
      void queryClient.invalidateQueries({
        queryKey: ["billing-pending-payments"],
      });
      void Linking.openURL(result.link);
    },
    onError: (error: any) =>
      toast.error("Couldn't create payment link", error?.message),
  });

  const debtSettlementMutation = useMutation({
    mutationFn: settleDebtFromWallet,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: ["billing-subscription"],
      });
      void queryClient.invalidateQueries({ queryKey: ["billing-wallet"] });
      void queryClient.invalidateQueries({
        queryKey: ["billing-wallet-transactions"],
      });
      const remainingDebt = Number(result.remaining_debt);
      toast.success(
        remainingDebt > 0
          ? "Wallet payment applied"
          : "Transaction debt cleared",
        remainingDebt > 0
          ? `${fmt(result.amount_paid)} paid, ${fmt(remainingDebt)} remains`
          : `${fmt(result.amount_paid)} paid from wallet`,
      );
    },
    onError: (error: any) =>
      toast.error("Couldn't pay transaction debt", error?.message),
  });

  const autoDebitMutation = useMutation({
    mutationFn: (enabled: boolean) => setAutoDebit(enabled),
    onSuccess: (_data, enabled) => {
      void queryClient.invalidateQueries({
        queryKey: ["billing-subscription"],
      });
      toast.success("Auto debit", enabled ? "Enabled" : "Disabled");
    },
    onError: (error: any) =>
      toast.error("Couldn't update auto debit", error.message),
  });

  const [selectedPlan, setSelectedPlan] = useState("");
  const [fundAmount, setFundAmount] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [upgradeInterval, setUpgradeInterval] = useState<"monthly" | "annual">(
    "monthly",
  );

  const { data: upgradeQuote } = useQuery({
    queryKey: ["upgrade-quote", selectedPlan, upgradeInterval],
    queryFn: () => fetchUpgradeQuote(selectedPlan, upgradeInterval),
    enabled: !!selectedPlan,
  });

  const upgradeMutation = useMutation({
    mutationFn: (method: "wallet" | "gateway") =>
      payUpgrade(selectedPlan, upgradeInterval, method),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: ["billing-subscription"],
      });
      void queryClient.invalidateQueries({ queryKey: ["billing-wallet"] });
      void queryClient.invalidateQueries({
        queryKey: ["billing-pending-payments"],
      });
      void queryClient.invalidateQueries({ queryKey: ["billing-limits"] });
      if (result.status === "pending" && result.link) {
        void Linking.openURL(result.link);
        toast.info(
          "Payment opened",
          "Your plan activates once payment is confirmed",
        );
      } else if (result.status === "completed") {
        toast.success("Plan upgraded", `Paid ${fmt(result.amount)}`);
      } else {
        toast.success(
          "Plan change scheduled",
          "Takes effect next billing period",
        );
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
  const pendingPaymentList = pendingPayments ?? [];
  const latestWalletTransactions = [...walletList]
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )
    .slice(0, 10);
  const billableList = billables ?? [];
  // The fee list is a long tail; only the most recent sales are useful here.
  const latestBillables = [...billableList]
    .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
    .slice(0, 10);
  const feePlans = publicPlans ?? [];
  const feeBands = feeTiers
    ? Array.from(
        new Map(
          feeTiers.map((t) => [
            `${t.minimum_amount}-${t.maximum_amount ?? "inf"}`,
            t,
          ]),
        ).values(),
      )
    : [];
  const successColor = isDark ? "#34D399" : "#059669";
  const breakdownCardColors = {
    backgroundColor: colors.backgroundElement,
    borderColor: colors.backgroundSelected,
  };
  const breakdownDivider = {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.backgroundSelected,
  };

  const tierBreakdown = billableList.reduce(
    (
      acc: { label: string; count: number; amount: number; fee: number }[],
      b,
    ) => {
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
    [],
  );

  const refreshBillingQueries = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["billing-pending-payments"],
      }),
      queryClient.invalidateQueries({ queryKey: ["billing-subscription"] }),
      queryClient.invalidateQueries({ queryKey: ["billing-public-plans"] }),
      queryClient.invalidateQueries({ queryKey: ["billing-invoices"] }),
      queryClient.invalidateQueries({ queryKey: ["billing-wallet"] }),
      queryClient.invalidateQueries({
        queryKey: ["billing-wallet-transactions"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["billing-billable-transactions"],
      }),
      queryClient.invalidateQueries({ queryKey: ["pricing-fee-tiers"] }),
      queryClient.invalidateQueries({ queryKey: ["upgrade-quote"] }),
    ]);

  const retry = () => {
    void refreshBillingQueries();
  };

  const onRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshBillingQueries();
    } finally {
      setIsRefreshing(false);
    }
  };

  const continuePendingPayment = async (payment: PendingBillingPayment) => {
    if (!payment.checkout_url) return;
    try {
      await Linking.openURL(payment.checkout_url);
    } catch {
      toast.error("Couldn't open payment", "Please try again.");
    }
  };

  if (subError || invError || walletError || txnsError || billablesError) {
    return (
      <View
        style={[styles.stateScreen, { backgroundColor: colors.background }]}
      >
        <Stack.Screen options={{ title: "Billing", headerShown: true }} />
        <Text style={[styles.stateTitle, { color: colors.text }]}>
          Couldn&apos;t load billing
        </Text>
        <Text style={[styles.stateText, { color: colors.textSecondary }]}>
          Check your connection and try again.
        </Text>
        <Button title="Retry" size="sm" onPress={retry} />
      </View>
    );
  }

  if (subPending) {
    return (
      <View
        style={[styles.stateScreen, { backgroundColor: colors.background }]}
      >
        <Stack.Screen options={{ title: "Billing", headerShown: true }} />
        <ActivityIndicator size="large" color={colors.buttonPrimary} />
      </View>
    );
  }

  if (!sub) {
    return (
      <View
        style={[styles.stateScreen, { backgroundColor: colors.background }]}
      >
        <Stack.Screen options={{ title: "Billing", headerShown: true }} />
        <Text style={[styles.stateTitle, { color: colors.text }]}>
          No subscription found
        </Text>
        <Text style={[styles.stateText, { color: colors.textSecondary }]}>
          We couldn&apos;t load your billing subscription.
        </Text>
        <Button title="Retry" size="sm" onPress={retry} />
      </View>
    );
  }

  const unpaidTotal = invList
    .filter((i: BillingInvoice) => i.status !== "paid")
    .reduce(
      (sum: number, i: BillingInvoice) => sum + (Number(i.amount_due) || 0),
      0,
    );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{
        paddingHorizontal: 10,
        paddingBottom: insets.bottom + 24,
      }}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.buttonPrimary}
          colors={[colors.buttonPrimary]}
        />
      }
    >
      <Stack.Screen
        options={{
          title: "Billing",
          headerShown: true,
        }}
      />

      {/* Summary Cards */}
      <View style={styles.summaryCards}>
        <View
          style={[
            styles.card,
            styles.fullWidthCard,
            { backgroundColor: colors.card },
          ]}
        >
          <Text style={styles.label}>Wallet Balance</Text>
          <Text style={[styles.valueBig, { color: colors.text }]}>
            {fmt(wallet?.balance ?? 0)}
          </Text>
          <Text style={styles.meta}>
            {wallet ? (wallet.currency ?? currency) : "No wallet yet"}
          </Text>
          <View style={{ marginTop: 8 }}>
            <AppTextInput
              label="Amount to fund"
              placeholder="0.00"
              keyboardType="numeric"
              value={fundAmount}
              onChangeText={setFundAmount}
            />
          </View>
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
              {fundMutation.isPending ? "Creating link…" : "Fund Wallet"}
            </Text>
          </Pressable>
          {canPay && (
            <Pressable
              onPress={() => linkMutation.mutate()}
              style={[styles.linkRow, { marginTop: 12 }]}
            >
              <Lucide name="alert-circle" size={14} color="#f13636" />
              <Text style={[styles.linkText, { color: "#f13636" }]}>
                {linkMutation.isPending
                  ? "Creating link…"
                  : "Pay Transaction Debt"}
              </Text>
            </Pressable>
          )}
          {canPay && Number(wallet?.balance ?? 0) > 0 && (
            <View style={{ marginTop: 8, gap: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pay transaction debt from wallet"
                disabled={debtSettlementMutation.isPending}
                onPress={() => debtSettlementMutation.mutate()}
                style={[
                  styles.button,
                  debtSettlementMutation.isPending && { opacity: 0.6 },
                ]}
              >
                <Text style={styles.buttonText}>
                  {debtSettlementMutation.isPending
                    ? "Applying wallet balance…"
                    : "Pay debt from wallet"}
                </Text>
              </Pressable>
              <Text style={styles.meta}>
                Up to {fmt(Math.min(Number(wallet?.balance ?? 0), Number(pendingBalance)))} will be applied. Any remaining debt stays due.
              </Text>
            </View>
          )}
        </View>

        <View
          style={[
            styles.card,
            styles.fullWidthCard,
            { backgroundColor: colors.card },
          ]}
        >
          <Text style={styles.label}>Subscription</Text>
          <Text style={[styles.value, { color: colors.text }]}>
            {sub.status}
          </Text>
          <Text style={styles.meta}>
            Plan:{" "}
            {publicPlans?.find((p) => p.id === sub?.plan_id)?.name ??
              sub?.plan_id ??
              "—"}
          </Text>
          <Text style={styles.meta}>
            Next billing: {fmtDate(sub.next_billing_date)}
          </Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Transaction debt: {fmt(pendingBalance)}
          </Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            Transaction debt cap: {fmt(sub.debt_cap)}
          </Text>
          <Text style={styles.meta}>
            Transaction fees still apply to sales. Wallet funds pay fees first;
            unpaid fees add to transaction debt up to its cap.
          </Text>
          <View
            style={[
              styles.linkRow,
              { marginTop: 8, gap: 0, justifyContent: "space-between" },
            ]}
          >
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              Auto debit
            </Text>
            <Host matchContents>
              <Switch
                value={sub.auto_debit_enabled ?? false}
                onValueChange={(v) => autoDebitMutation.mutate(v)}
              />
            </Host>
          </View>
          <Text style={styles.meta}>
            At monthly billing, auto debit pays the subscription invoice first.
            If your wallet covers it, any remainder reduces transaction debt.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={styles.label}>Subscription Due</Text>
          <Text style={[styles.valueBig, { color: "#DC2626" }]}>
            {fmt(unpaidTotal)}
          </Text>
          <Text style={styles.meta}>
            {invList.filter((i) => i.status === "issued").length} unpaid
            subscription invoice(s)
          </Text>
        </View>
      </View>

      {/* Pending Payments */}
      <View
        style={[
          styles.section,
          { backgroundColor: colors.card, paddingHorizontal: 12 },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: colors.text }]}
        >
          Pending Payments
        </Text>
        <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
          We check for updates automatically and when you return to the app.
        </Text>
        {pendingPaymentsPending && pendingPaymentList.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.backgroundElement,
                alignItems: "center",
                gap: 8,
              },
            ]}
          >
            <ActivityIndicator color={colors.buttonPrimary} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Checking for pending payments…
            </Text>
          </View>
        ) : pendingPaymentsError ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.backgroundElement, gap: 8 },
            ]}
          >
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Couldn&apos;t load pending payments.
            </Text>
            <Button
              title="Retry"
              size="sm"
              onPress={() => void refetchPendingPayments()}
            />
          </View>
        ) : pendingPaymentList.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No pending payments. New checkout links will appear here until
              they are confirmed.
            </Text>
          </View>
        ) : (
          pendingPaymentList.map((payment) => (
            <View
              key={payment.id}
              style={[
                styles.invCard,
                {
                  flexDirection: "column",
                  alignItems: "stretch",
                  backgroundColor: colors.backgroundElement,
                  gap: 8,
                },
              ]}
            >
              <View style={styles.invRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    numberOfLines={1}
                    style={[styles.invNumber, { color: colors.text }]}
                  >
                    {pendingPaymentLabel(payment.type)}
                  </Text>
                  <Text style={styles.invMeta}>
                    {payment.provider === "paystack"
                      ? "Paystack"
                      : "Flutterwave"}
                    {" · "}
                    {fmtDate(payment.created_at)}
                  </Text>
                </View>
                <Text style={[styles.invTotal, { color: colors.text }]}>
                  {formatMoney(payment.amount, payment.currency, {
                    decimals: 2,
                  })}
                </Text>
              </View>
              <View style={styles.linkRow}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.invMeta,
                    { color: colors.textSecondary, flex: 1 },
                  ]}
                >
                  Ref: {payment.reference}
                </Text>
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: colors.backgroundSelected },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 10,
                      fontWeight: "700",
                    }}
                  >
                    Pending
                  </Text>
                </View>
              </View>
              {payment.checkout_url ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Continue ${pendingPaymentLabel(payment.type)} payment`}
                  onPress={() => void continuePendingPayment(payment)}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>Continue payment</Text>
                </Pressable>
              ) : (
                <Text style={[styles.invMeta, { color: colors.textSecondary }]}>
                  Checkout link unavailable
                </Text>
              )}
            </View>
          ))
        )}
      </View>

      {/* Plan Change / Upgrade */}
      <View style={[styles.section, { backgroundColor: colors.card }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Change Plan
        </Text>
        <Text style={styles.sectionSub}>
          Upgrade now to activate immediately — pay from your wallet or with a
          card. Downgrades take effect at the next billing period.
        </Text>

        {publicPlans?.length ? (
          <View style={styles.planList}>
            {publicPlans.map((plan) => {
              const active = selectedPlan === plan.slug;
              return (
                <Pressable
                  key={plan.id}
                  onPress={() => setSelectedPlan(plan.slug)}
                  style={[
                    styles.planRow,
                    {
                      borderColor: active
                        ? colors.buttonPrimary
                        : colors.backgroundElement,
                      backgroundColor: active
                        ? colors.backgroundElement
                        : "transparent",
                    },
                  ]}
                >
                  <Text style={[styles.planName, { color: colors.text }]}>
                    {plan.name}
                  </Text>
                  <Text
                    style={[styles.planPrice, { color: colors.textSecondary }]}
                  >
                    {fmt(plan.monthly_price)}/mo
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder="Plan slug — e.g. basic, pro"
            placeholderTextColor={colors.textSecondary}
            value={selectedPlan}
            onChangeText={setSelectedPlan}
          />
        )}

        {!!selectedPlan && (
          <>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              {(["monthly", "annual"] as const).map((interval) => (
                <Pressable
                  key={interval}
                  onPress={() => setUpgradeInterval(interval)}
                  style={[
                    styles.intervalButton,
                    {
                      borderColor:
                        upgradeInterval === interval
                          ? colors.buttonPrimary
                          : colors.backgroundElement,
                    },
                    upgradeInterval === interval && {
                      backgroundColor: colors.buttonPrimary,
                    },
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
              <View
                style={[
                  styles.breakdownCard,
                  breakdownCardColors,
                  { marginTop: 10 },
                ]}
              >
                {upgradeInterval === "annual" && (
                  <>
                    <View style={[styles.breakdownRow, breakdownDivider]}>
                      <Text
                        style={[styles.breakdownLabel, { color: colors.text }]}
                      >
                        12 months at {fmt(upgradeQuote.base_price / 12)}/mo
                      </Text>
                      <Text
                        style={[
                          styles.breakdownValue,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {fmt(upgradeQuote.base_price)}
                      </Text>
                    </View>
                    {upgradeQuote.discount_amount > 0 && (
                      <View style={[styles.breakdownRow, breakdownDivider]}>
                        <Text
                          style={[
                            styles.breakdownLabel,
                            { color: colors.text },
                          ]}
                        >
                          Annual discount ({upgradeQuote.discount_pct}%)
                        </Text>
                        <Text
                          style={[styles.breakdownFee, { color: successColor }]}
                        >
                          −{fmt(upgradeQuote.discount_amount)}
                        </Text>
                      </View>
                    )}
                  </>
                )}
                <View style={[styles.breakdownRow, breakdownDivider]}>
                  <Text style={[styles.breakdownLabel, { color: colors.text }]}>
                    Plan price
                  </Text>
                  <Text
                    style={[
                      styles.breakdownValue,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {fmt(upgradeQuote.gross)}
                  </Text>
                </View>
                {upgradeQuote.credit > 0 && (
                  <View style={[styles.breakdownRow, breakdownDivider]}>
                    <Text
                      style={[styles.breakdownLabel, { color: colors.text }]}
                    >
                      Unused-time credit
                    </Text>
                    <Text
                      style={[styles.breakdownFee, { color: successColor }]}
                    >
                      −{fmt(upgradeQuote.credit)}
                    </Text>
                  </View>
                )}
                <View style={[styles.breakdownRow, { paddingTop: 6 }]}>
                  <Text
                    style={[
                      styles.breakdownLabel,
                      { color: colors.text, fontWeight: "700" },
                    ]}
                  >
                    Amount due
                  </Text>
                  <Text
                    style={[
                      styles.breakdownValue,
                      { color: colors.text, fontWeight: "700" },
                    ]}
                  >
                    {fmt(upgradeQuote.amount_due)}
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
                  style={[
                    styles.button,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: colors.text }]}>
                    Pay from wallet
                  </Text>
                </Pressable>
              </View>
              <View style={{ flex: 1 }}>
                <Pressable
                  onPress={() => upgradeMutation.mutate("gateway")}
                  disabled={upgradeMutation.isPending}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>
                    {upgradeMutation.isPending
                      ? "Processing…"
                      : "Pay with card"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </>
        )}

        <Pressable
          onPress={() => changePlanMutation.mutate(selectedPlan)}
          disabled={changePlanMutation.isPending || !selectedPlan}
          style={[
            styles.button,
            { marginTop: 10, backgroundColor: "transparent" },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.textSecondary }]}>
            {changePlanMutation.isPending
              ? "Scheduling…"
              : "Schedule downgrade for next period"}
          </Text>
        </Pressable>
      </View>

      {/* Invoices */}
      <View
        style={[
          styles.section,
          { paddingHorizontal: 12, paddingVertical: 12 },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Invoices
        </Text>
        {invList.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card }]}>
            <Text style={styles.emptyText}>No invoices yet.</Text>
          </View>
        ) : (
          invList.map((item) => (
            <View
              key={item.id}
              style={[styles.invCard, { backgroundColor: colors.card }]}
            >
              <View style={styles.invRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.invNumber, { color: colors.text }]}>
                    {item.invoice_number}
                  </Text>
                  <Text style={styles.invMeta}>{fmtDate(item.due_at)}</Text>
                </View>
                <View style={styles.invAmounts}>
                  <Text style={[styles.invTotal, { color: colors.text }]}>
                    {fmt(item.total_amount)}
                  </Text>
                  <Text style={styles.invDue}>{fmt(item.amount_due)}</Text>
                </View>
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor:
                        item.status === "paid"
                          ? "rgba(5, 150, 105, 0.12)"
                          : "rgba(217, 119, 6, 0.12)",
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color: item.status === "paid" ? "#059669" : "#D97706",
                    }}
                  >
                    {item.status}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Transaction Fees */}
      <View
        style={[
          styles.section,
          { paddingHorizontal: 12, paddingVertical: 12 },
        ]}
      >
        {billableList.length > 0 && (
          <View
            style={[
              styles.breakdownCard,
              breakdownCardColors,
              { marginBottom: 10 },
            ]}
          >
            <Text
              style={[
                styles.sectionTitle,
                { color: colors.text, fontSize: 13, marginBottom: 10 },
              ]}
            >
              Fee Breakdown by Tier
            </Text>
            {tierBreakdown.map((t, index) => (
              <View
                key={t.label}
                style={[
                  styles.breakdownRow,
                  index < tierBreakdown.length - 1 && breakdownDivider,
                ]}
              >
                <Text style={[styles.breakdownLabel, { color: colors.text }]}>
                  {t.label}
                </Text>
                <View style={styles.breakdownValues}>
                  <Text
                    style={[
                      styles.breakdownValue,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {t.count} sale(s)
                  </Text>
                  <Text style={[styles.breakdownFee, { color: successColor }]}>
                    {fmt(t.fee)}
                  </Text>
                </View>
              </View>
            ))}
            <View style={styles.breakdownRow}>
              <Text
                style={[
                  styles.breakdownLabel,
                  { color: colors.text, fontWeight: "700" },
                ]}
              >
                Total
              </Text>
              <View style={styles.breakdownValues}>
                <Text
                  style={[
                    styles.breakdownValue,
                    { color: colors.text, fontWeight: "700" },
                  ]}
                >
                  {billableList.length} sale(s)
                </Text>
                <Text
                  style={[
                    styles.breakdownFee,
                    { color: successColor, fontWeight: "700" },
                  ]}
                >
                  {fmt(
                    billableList.reduce(
                      (sum, b) => sum + (Number(b.transaction_fee) || 0),
                      0,
                    ),
                  )}
                </Text>
              </View>
            </View>
          </View>
        )}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Transaction Fees
        </Text>
        {billableList.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card }]}>
            <Text style={styles.emptyText}>No billable transactions yet.</Text>
          </View>
        ) : (
          <>
            {latestBillables.map((item) => (
              <View
                key={item.id}
                style={[styles.invCard, { backgroundColor: colors.card }]}
              >
                <View style={styles.invRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.invNumber, { color: colors.text }]}>
                      Sale: {item.sale_id.slice(0, 8)}…
                    </Text>
                    <Text style={styles.invMeta}>
                      {fmtDate(item.completed_at)} ·{" "}
                      {fmt(item.transaction_amount)}
                    </Text>
                  </View>
                  <View style={styles.invAmounts}>
                    <Text style={styles.invFee}>
                      {fmt(item.transaction_fee)}
                    </Text>
                    <Text style={styles.invMeta}>
                      {item.fee_label_snapshot ?? "Standard"}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
            {billableList.length > latestBillables.length && (
              <Text
                style={[
                  styles.invMeta,
                  { textAlign: "center", paddingVertical: 4 },
                ]}
              >
                Showing the latest {latestBillables.length} of{" "}
                {billableList.length} transactions.
              </Text>
            )}
          </>
        )}
      </View>

      {/* Transaction Fee Tiers */}
      {feeBands.length > 0 && (
        <View style={[styles.section, { backgroundColor: colors.card }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Transaction Fee Tiers
          </Text>
          <Text style={[styles.invMeta, { marginBottom: 8 }]}>
            Fee per amount band, by plan
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.feeTierScroll}
          >
            <View
              style={{
                width:
                  FEE_TIER_LABEL_WIDTH + feePlans.length * FEE_TIER_COL_WIDTH,
              }}
            >
              <View
                style={[
                  styles.feeTierHeaderRow,
                  { borderBottomColor: colors.backgroundElement },
                ]}
              >
                <View style={styles.feeTierLabelCell}>
                  <Text
                    style={[
                      styles.feeTierHeaderText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Amount
                  </Text>
                </View>
                {feePlans.map((p) => (
                  <View key={p.id} style={styles.feeTierValueCell}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.feeTierHeaderText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {p.name}
                    </Text>
                  </View>
                ))}
              </View>
              {feeBands.map((tier, index) => (
                <View
                  key={tier.id}
                  style={[
                    styles.feeTierRow,
                    index < feeBands.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.backgroundElement,
                    },
                  ]}
                >
                  <View style={styles.feeTierLabelCell}>
                    <Text
                      style={[styles.breakdownLabel, { color: colors.text }]}
                    >
                      {fmt(tier.minimum_amount)} –{" "}
                      {tier.maximum_amount ? fmt(tier.maximum_amount) : "above"}
                    </Text>
                  </View>
                  {feePlans.map((p) => {
                    const fee = feeTiers?.find(
                      (f) =>
                        f.plan_id === p.id &&
                        f.minimum_amount === tier.minimum_amount,
                    );
                    return (
                      <View key={p.id} style={styles.feeTierValueCell}>
                        <Text
                          style={[
                            styles.breakdownValue,
                            { color: colors.text },
                          ]}
                        >
                          {fee ? fmt(fee.fee_amount) : "—"}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      {/* Wallet Transactions */}
      <View
        style={[
          styles.section,
          { paddingHorizontal: 12, paddingVertical: 12 },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Wallet Transactions
        </Text>
        {walletList.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card }]}>
            <Text style={styles.emptyText}>No wallet transactions yet.</Text>
          </View>
        ) : (
          latestWalletTransactions.map((item) => (
            <View
              key={item.id}
              style={[styles.invCard, { backgroundColor: colors.card }]}
            >
              <View style={styles.invRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.invNumber, { color: colors.text }]}>
                    {item.entry_type.replace("_", " ")}
                  </Text>
                  <Text style={styles.invMeta}>
                    {item.description ?? "—"} · {fmtDate(item.created_at)}
                  </Text>
                </View>
                <View style={styles.invAmounts}>
                  <Text style={[styles.invTotal, { color: colors.text }]}>
                    {fmt(item.amount)}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
};

export default BillingScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  stateScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  stateTitle: { fontSize: 16, fontWeight: "700" },
  stateText: { fontSize: 13, color: "#6b7280", textAlign: "center" },
  summaryCards: {
    width: "100%",
    gap: 10,
    marginBottom: 16,
  },
  fullWidthCard: { width: "100%" },
  card: {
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
    paddingVertical: 16,
    paddingHorizontal: 12,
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

  /* Plan picker */
  planList: { gap: 8 },
  planRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  planName: { fontSize: 14, fontWeight: "600" },
  planPrice: { fontSize: 12, fontWeight: "600" },

  /* Tier Breakdown */
  breakdownCard: {
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
  },
  breakdownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  breakdownLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  breakdownValues: {
    flexDirection: "row",
    gap: 12,
  },
  breakdownValue: {
    fontSize: 13,
    fontWeight: "500",
  },
  breakdownFee: {
    fontSize: 13,
    fontWeight: "600",
  },

  /* Fee tiers — horizontally scrollable like Compare Stores */
  feeTierScroll: {
    paddingRight: 4,
  },
  feeTierHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  feeTierHeaderText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  feeTierRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
  },
  feeTierLabelCell: {
    width: FEE_TIER_LABEL_WIDTH,
    paddingRight: 8,
  },
  feeTierValueCell: {
    width: FEE_TIER_COL_WIDTH,
    paddingLeft: 8,
    alignItems: "flex-end",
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
    gap: 8,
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
  },
  emptyCard: { borderRadius: 10, padding: 16 },
  emptyText: {
    fontSize: 13,
    color: "#6b7280",
    textAlign: "center",
  },
  intervalButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  intervalText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#6b7280",
  },
});
