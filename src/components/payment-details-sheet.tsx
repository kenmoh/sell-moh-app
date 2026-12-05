import { activeSymbol } from "@/lib/currency";
import { confirmPayment, recordCardPayment, recordSplitPayment } from "@/api/payments";
import { Button } from "@/components/button";
import { Colors, ColorPalette } from "@/constants/theme";
import { useSession } from "@/lib/ctx";
import { PendingPayment } from "@/types/payments";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  View,
} from "react-native";
import AppBottomSheet from "./bottom-sheet";

interface PaymentDetailsSheetProps {
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
  payment: PendingPayment | null;
}

const METHODS = [
  { key: "cash", label: "Cash", icon: "banknote" },
  { key: "card", label: "Card", icon: "credit-card" },
  { key: "transfer", label: "Transfer", icon: "building-2" },
  { key: "split", label: "Split", icon: "pie-chart" },
] as const;

export default function PaymentDetailsSheet({
  visible,
  onVisibleChange,
  payment,
}: PaymentDetailsSheetProps) {
  const scheme = useColorScheme();
  const colors: ColorPalette = Colors[scheme === "dark" ? "dark" : "light"];
  const [paying, setPaying] = useState(false);
  const [splitInputs, setSplitInputs] = useState<{
    cash: string;
    transfer: string;
    card: string;
  }>({ cash: "", transfer: "", card: "" });
  const [selectedMethod, setSelectedMethod] = useState<string>("cash");
  const queryClient = useQueryClient();
  const { user } = useSession();
  const { error, success } = useToast();

  // Initialize selected method and split inputs when payment changes
  useEffect(() => {
    if (!payment) return;
    setSelectedMethod(payment.method);
    if (payment.method === "split") {
      const third = Math.round(payment.amount / 3);
      setSplitInputs({
        cash: third.toString(),
        transfer: third.toString(),
        card: third.toString(),
      });
    } else {
      setSplitInputs({ cash: "", transfer: "", card: "" });
    }
  }, [payment]);

  // Derived display data using selected method
  const display = useMemo(() => {
    if (!payment) return null;
    return {
      ...payment,
      method: selectedMethod,
    };
  }, [payment, selectedMethod]);

  const numCash = parseFloat(splitInputs.cash) || 0;
  const numTransfer = parseFloat(splitInputs.transfer) || 0;
  const numCard = parseFloat(splitInputs.card) || 0;
  const totalPaid = numCash + numTransfer + numCard;
  const isPaidValid = display?.amount
    ? display.amount > 0 && Math.abs(totalPaid - display.amount) < 0.01
    : false;
  const remainingNeeded = Math.max(0, (display?.amount ?? 0) - totalPaid);
  const isSplit = display?.method === "split";

  const handleSplitChange = (method: "cash" | "transfer" | "card", val: string) => {
    setSplitInputs((prev) => ({ ...prev, [method]: val }));
  };

  const handleSplitEven = () => {
    if (!display) return;
    const amount = display.amount;
    const base = Math.floor(amount / 3);
    const remainder = amount - base * 3;
    // Add remainder to cash to avoid floating point issues
    setSplitInputs({
      cash: (base + remainder).toString(),
      transfer: base.toString(),
      card: base.toString(),
    });
  };

  const handleMethodSelect = (method: string) => {
    setSelectedMethod(method);
    if (method === "split") {
      const amount = display?.amount ?? 0;
      const base = Math.floor(amount / 3);
      const remainder = amount - base * 3;
      setSplitInputs({
        cash: (base + remainder).toString(),
        transfer: base.toString(),
        card: base.toString(),
      });
    } else {
      setSplitInputs({ cash: "", transfer: "", card: "" });
    }
  };

  const handlePayNow = async () => {
    if (!display || paying) return;

    // Single method - record full amount
    if (display.method === "cash" || display.method === "transfer" || display.method === "card") {
      try {
        setPaying(true);

        // If method was switched from original intent, use direct recording
        const originalMethod = payment?.method;
        const switched = originalMethod && originalMethod !== display.method;

        if (display.method === "card" || switched) {
          // For card or any switched method, record directly via split endpoint
          if (display.method === "card" || switched) {
            // Need sale_id - for switched methods, we need to confirm the intent first
            // to create the sale, then record the payment
            if (switched) {
              // Confirm intent first to create sale, then record with new method
              const confirmed = await confirmPayment({ intent_id: display.intent_id });
              await recordSplitPayment({
                sale_id: confirmed.sale_id,
                splits: { [display.method]: display.amount },
                customer_email: user?.email ?? "",
              });
            } else {
              // Card without switch - record directly
              await recordCardPayment(display.sale_id, display.amount, user?.email ?? "");
            }
          }
        } else {
          // Cash/transfer without switch - use confirmPayment
          await confirmPayment({ intent_id: display.intent_id });
        }

        await queryClient.invalidateQueries({ queryKey: ["pending-payments"] });
        success("Success", "Payment confirmed");
        onVisibleChange(false);
      } catch (e: any) {
        error("Error", e.message || "Payment failed");
      } finally {
        setPaying(false);
      }
      return;
    }

    // Split payment - record all three methods
    if (!isPaidValid) {
      error(
        "Invalid Split",
        remainingNeeded > 0
          ? `${activeSymbol()}${remainingNeeded.toLocaleString()} remaining to match total ${activeSymbol()}${display.amount.toLocaleString()}`
          : `Entered amount exceeds total ${activeSymbol()}${display.amount.toLocaleString()}`,
      );
      return;
    }

    try {
      setPaying(true);

      // First confirm the intent to create the sale
      await confirmPayment({ intent_id: display.intent_id });

      // Then record the split payment
      await recordSplitPayment({
        sale_id: display.sale_id,
        splits: {
          cash: numCash > 0 ? numCash : undefined,
          transfer: numTransfer > 0 ? numTransfer : undefined,
          card: numCard > 0 ? numCard : undefined,
        },
        customer_email: user?.email ?? "",
      });

      await queryClient.invalidateQueries({ queryKey: ["pending-payments"] });
      success("Success", "Split payment recorded");
      onVisibleChange(false);
    } catch (e: any) {
      error("Error", e.message || "Payment failed");
    } finally {
      setPaying(false);
    }
  };

  if (!display) return null;

  return (
    <AppBottomSheet
      visible={visible}
      onVisibleChange={onVisibleChange}
      snapPoints={["60%", "85%"]}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>
          {display.sale_number || "Payment Details"}
        </Text>
        <View style={[styles.statusBadge, { backgroundColor: "#FEF3C7" }]}>
          <Text style={[styles.statusText, { color: "#92400E" }]}>Pending</Text>
        </View>
      </View>

      {/* Amount */}
      <View style={[styles.amountCard, { backgroundColor: colors.backgroundElement }]}>
        <Text style={[styles.amountLabel, { color: colors.textSecondary }]}>
          Amount
        </Text>
        <Text style={[styles.amountValue, { color: colors.buttonPrimary }]}>
          {activeSymbol()}{display.amount.toLocaleString()}
        </Text>
      </View>

      {/* Method selector pills - clickable to switch */}
      <View style={styles.methodSection}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          Payment method
        </Text>
        <View style={styles.methodPills}>
          {METHODS.map((m) => {
            const isActive = m.key === selectedMethod;
            return (
              <TouchableOpacity
                key={m.key}
                style={[
                  styles.methodPill,
                  {
                    backgroundColor: isActive
                      ? colors.buttonPrimary
                      : colors.backgroundElement,
                    borderColor: isActive
                      ? colors.buttonPrimary
                      : colors.backgroundSelected,
                  },
                ]}
                onPress={() => handleMethodSelect(m.key)}
                disabled={paying}
              >
                <Lucide
                  name={m.icon as any}
                  size={18}
                  color={isActive ? "#fff" : colors.buttonPrimary}
                />
                <Text
                  style={[
                    styles.methodPillText,
                    { color: isActive ? "#fff" : colors.text },
                  ]}
                >
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Split payment inputs - matches cart split UI */}
      {isSplit && (
        <View style={[styles.splitBox, { backgroundColor: colors.card, borderColor: colors.backgroundElement }]}>
          <View style={styles.splitHeaderRow}>
            <Text style={[styles.splitBoxTitle, { color: colors.text }]}>
              Split Payment Details
            </Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleSplitEven}
              style={styles.fiftyFiftyBtn}
            >
              <Text style={styles.fiftyFiftyText}>Split Even</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.splitInputGroup}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Cash (₦)
              </Text>
              <TextInput
                keyboardType="numeric"
                value={splitInputs.cash}
                onChangeText={(val) => handleSplitChange("cash", val)}
                placeholder="0"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: colors.backgroundElement,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Transfer (₦)
              </Text>
              <TextInput
                keyboardType="numeric"
                value={splitInputs.transfer}
                onChangeText={(val) => handleSplitChange("transfer", val)}
                placeholder="0"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: colors.backgroundElement,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Card (₦)
              </Text>
              <TextInput
                keyboardType="numeric"
                value={splitInputs.card}
                onChangeText={(val) => handleSplitChange("card", val)}
                placeholder="0"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: colors.backgroundElement,
                    color: colors.text,
                  },
                ]}
              />
            </View>
          </View>

          <View style={styles.splitBreakdownRow}>
            <Text style={[styles.breakdownText, { color: colors.textSecondary }]}>
              Paid: {activeSymbol()}{numCash.toLocaleString()} (Cash) + {activeSymbol()}{numTransfer.toLocaleString()} (Transfer) + {activeSymbol()}{numCard.toLocaleString()} (Card) = {activeSymbol()}{totalPaid.toLocaleString()}
            </Text>
          </View>

          {!isPaidValid && (
            <Text style={[styles.warningText, { color: colors.error }]}>
              {remainingNeeded > 0
                ? `${activeSymbol()}${remainingNeeded.toLocaleString()} remaining to match total ${activeSymbol()}${display.amount.toLocaleString()}`
                : `Entered amount exceeds total ${activeSymbol()}${display.amount.toLocaleString()}`}
            </Text>
          )}
        </View>
      )}

      {/* Single method info */}
      {!isSplit && (
        <View style={styles.methodContent}>
          {display.method === "cash" && (
            <View style={[styles.methodInfoCard, { backgroundColor: colors.backgroundElement }]}>
              <Lucide name="banknote" size={32} color={colors.buttonPrimary} />
              <Text style={[styles.methodInfoTitle, { color: colors.text }]}>
                Cash Payment
              </Text>
              <Text style={[styles.methodInfoSubtitle, { color: colors.textSecondary }]}>
                Collect cash from the customer, then confirm below.
              </Text>
            </View>
          )}

          {display.method === "transfer" && (
            <View style={[styles.methodInfoCard, { backgroundColor: colors.backgroundElement }]}>
              <Lucide name="building-2" size={32} color={colors.buttonPrimary} />
              <Text style={[styles.methodInfoTitle, { color: colors.text }]}>
                Bank Transfer
              </Text>
              <Text style={[styles.methodInfoSubtitle, { color: colors.textSecondary }]}>
                Customer transfers to your account. Confirm when received.
              </Text>
            </View>
          )}

          {display.method === "card" && (
            <View style={[styles.methodInfoCard, { backgroundColor: colors.backgroundElement }]}>
              <Lucide name="credit-card" size={32} color={colors.buttonPrimary} />
              <Text style={[styles.methodInfoTitle, { color: colors.text }]}>
                Card Payment
              </Text>
              <Text style={[styles.methodInfoSubtitle, { color: colors.textSecondary }]}>
                Customer paid by card. Confirm when received.
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Confirm button - always shows total amount - matches cart button */}
      <Button
        fullWidth
        leftIcon={(color) => (
          <Lucide name="check-circle" size={18} color={color} />
        )}
        loading={paying}
        loadingTitle="Recording..."
        onPress={handlePayNow}
        title={isSplit
          ? `Record Split: ${activeSymbol()}${display.amount.toLocaleString()} (Cash: ${activeSymbol()}${numCash.toLocaleString()}, Transfer: ${activeSymbol()}${numTransfer.toLocaleString()}, Card: ${activeSymbol()}${numCard.toLocaleString()})`
          : `Confirm ${display.method.charAt(0).toUpperCase() + display.method.slice(1)}: ${activeSymbol()}${display.amount.toLocaleString()}`}
      />
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
  },
  statusBadge: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "600",
  },
  amountCard: {
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  amountLabel: {
    fontSize: 13,
    marginBottom: 4,
  },
  amountValue: {
    fontSize: 24,
    fontWeight: "700",
  },
  methodSection: {
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 13,
    marginBottom: 8,
  },
  methodPills: {
    flexDirection: "row",
    gap: 8,
  },
  methodPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    paddingVertical: 12,
    borderWidth: 1,
  },
  methodPillText: {
    fontSize: 12,
    fontWeight: "500",
  },
  methodContent: {
    gap: 12,
    marginBottom: 16,
  },
  methodInfoCard: {
    borderRadius: 12,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  methodInfoTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  methodInfoSubtitle: {
    fontSize: 13,
    textAlign: "center",
  },
  splitBox: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  splitHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  splitBoxTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  fiftyFiftyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#2f7df615",
  },
  fiftyFiftyText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#2f7df6",
  },
  splitInputGroup: {
    flexDirection: "row",
    gap: 8,
  },
  inputLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  textInput: {
    height: 44,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: "500",
  },
  splitBreakdownRow: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#e0e0e0",
  },
  breakdownText: {
    fontSize: 13,
  },
  warningText: {
    marginTop: 8,
    fontSize: 12,
  },
});