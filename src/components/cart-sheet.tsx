import { activeSymbol } from "@/lib/currency";
import { checkoutCart, createCart, getCart, clearCartItems, voidCartItem } from "@/api/cart";
import { validateCoupon } from "@/api/discount";
import {
  recordCashPayment,
  recordCardPayment,
  recordSplitPayment,
  recordTransferPayment,
} from "@/api/payments";
import { getSaleById } from "@/api/sales";
import { Button } from "@/components/button";
import { ColorPalette, Colors } from "@/constants/theme";
import useCartStore, { CartItem } from "@/hooks/use-cart-store";
import { CartTaxLine, computeCartTax } from "@/lib/cart-tax";
import { useSession } from "@/lib/ctx";
import { useActiveStore } from "@/lib/store-context";
import Lucide from "@react-native-vector-icons/lucide";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut, Layout } from "react-native-reanimated";
import AppBottomSheet from "./bottom-sheet";

import { buildReceiptHtml } from "@/lib/receipt-html";
import type { ReceiptData } from "@/types/payments";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export type PaymentMethod = "cash" | "transfer" | "card" | "split";

export interface PaymentReceipt {
  cash: number;
  transfer: number;
  card: number;
  total: number;
  method: PaymentMethod;
  receiptData?: ReceiptData;
}

interface CartSheetProps {
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Sub-Components (Kept in same file for modularity)
 * ────────────────────────────────────────────────────────────────────────── */

interface CartSuccessViewProps {
  receipt: PaymentReceipt;
  colors: ColorPalette;
  onFinish: () => void;
}

export const CartSuccessView = ({
  receipt,
  colors,
  onFinish,
}: CartSuccessViewProps) => {
  const [hasPrinted, setHasPrinted] = useState(false);

  useEffect(() => {
    if (!receipt.receiptData || hasPrinted) return;
    const timer = setTimeout(() => {
      Print.printAsync({ html: buildReceiptHtml(receipt.receiptData!) }).catch(
        () => {},
      );
      setHasPrinted(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [receipt.receiptData, hasPrinted]);

  const handlePrint = () => {
    if (!receipt.receiptData) return;
    Print.printAsync({ html: buildReceiptHtml(receipt.receiptData) }).catch(
      () => {},
    );
  };

  const handleSavePdf = useCallback(async () => {
    if (!receipt.receiptData) return;
    try {
      const { uri } = await Print.printToFileAsync({
        html: buildReceiptHtml(receipt.receiptData),
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf" });
      }
    } catch {}
  }, [receipt.receiptData]);

  return (
    <View style={styles.successContainer}>
      <View style={styles.successBadge}>
        <Lucide name="check-circle" size={56} color="#10b981" />
      </View>
      <Text style={[styles.successTitle, { color: colors.text }]}>
        Payment Successful!
      </Text>
      <Text style={[styles.successSubtitle, { color: colors.textSecondary }]}>
        Order completed via {receipt.method.toUpperCase()}
      </Text>

      <View
        style={[
          styles.summaryCard,
          {
            backgroundColor: colors.sheet,
            borderColor: colors.backgroundElement,
          },
        ]}
      >
        <View style={styles.summaryRow}>
          <Text style={{ color: colors.textSecondary }}>Total Amount</Text>
          <Text style={[styles.summaryValue, { color: colors.text }]}>
            {activeSymbol()}{receipt.total.toLocaleString()}
          </Text>
        </View>

        {receipt.method === "split" ? (
          <>
            {receipt.cash > 0 && (
              <View style={styles.summaryRow}>
                <Text style={{ color: colors.textSecondary }}>
                  Cash Portion
                </Text>
                <Text style={{ color: colors.text, fontWeight: "600" }}>
                  {activeSymbol()}{receipt.cash.toLocaleString()}
                </Text>
              </View>
            )}
            {receipt.transfer > 0 && (
              <View style={styles.summaryRow}>
                <Text style={{ color: colors.textSecondary }}>
                  Transfer Portion
                </Text>
                <Text style={{ color: colors.text, fontWeight: "600" }}>
                  {activeSymbol()}{receipt.transfer.toLocaleString()}
                </Text>
              </View>
            )}
            {receipt.card > 0 && (
              <View style={styles.summaryRow}>
                <Text style={{ color: colors.textSecondary }}>
                  Card Portion
                </Text>
                <Text style={{ color: colors.text, fontWeight: "600" }}>
                  {activeSymbol()}{receipt.card.toLocaleString()}
                </Text>
              </View>
            )}
          </>
        ) : (
          <View style={styles.summaryRow}>
            <Text style={{ color: colors.textSecondary }}>Paid via</Text>
            <Text style={{ color: colors.text, fontWeight: "600" }}>
              {receipt.method === "cash"
                ? "Full Cash"
                : "Full Transfer"}
            </Text>
          </View>
        )}
      </View>

      {receipt.receiptData && (
        <Button
          fullWidth
          leftIcon={(color) => (
            <Lucide name="printer" size={18} color={color} />
          )}
          onPress={handlePrint}
          style={{ marginBottom: 10 }}
          title="Print Receipt"
          variant="outline"
        />
      )}

      {receipt.receiptData && (
        <Button
          fullWidth
          leftIcon={(color) => (
            <Lucide name="download" size={18} color={color} />
          )}
          onPress={handleSavePdf}
          style={{ marginBottom: 10 }}
          title="Save PDF"
          variant="outline"
        />
      )}

      <Button fullWidth onPress={onFinish} title="Start New Sale" />
    </View>
  );
};

interface CartHeaderProps {
  cartName: string;
  sessionId?: string;
  customerName?: string;
  customerPhone?: string;
  totalItemsCount: number;
  hasItems: boolean;
  colors: ColorPalette;
  onClearCart: () => void;
}

export const CartHeader = ({
  cartName,
  sessionId,
  customerName,
  customerPhone,
  totalItemsCount,
  hasItems,
  colors,
  onClearCart,
}: CartHeaderProps) => {
  return (
    <View style={styles.header}>
      <View style={styles.headerTitleRow}>
        <Lucide name="shopping-bag" size={20} color={colors.text} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>
              Cart
            </Text>
            <Text style={[{ color: colors.text, fontSize: 10 }]}>
              ({sessionId?.toUpperCase() || cartName})
            </Text>
          </View>
          {customerName && (
            <Text
              style={[styles.headerSubtitle, { color: colors.textSecondary }]}
            >
              {customerName}
              {customerPhone ? ` · ${customerPhone}` : ""}
            </Text>
          )}
        </View>
        <View>
          {totalItemsCount > 0 && (
            <View style={styles.itemBadge}>
              <Text style={styles.itemBadgeText}>{totalItemsCount}</Text>
            </View>
          )}
        </View>
        {hasItems && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onClearCart}
            style={styles.clearCartBtn}
          >
            <Lucide name="trash-2" size={16} color={colors.error} />
            <Text style={[styles.clearCartText, { color: colors.error }]}>
              Clear
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

interface CartEmptyStateProps {
  colors: ColorPalette;
}

export const CartEmptyState = ({ colors }: CartEmptyStateProps) => {
  return (
    <View style={styles.emptyContainer}>
      <View
        style={[
          styles.emptyIconBg,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Lucide name="shopping-cart" size={40} color={colors.textSecondary} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>
        Your cart is empty
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
        Add products to process an order
      </Text>
    </View>
  );
};

interface CartItemRowProps {
  item: CartItem;
  colors: ColorPalette;
  onQuantityChange: (newQty: number) => void;
  onRemove: () => void;
  onPriceOverride: (effectivePrice: number) => void;
}

export const CartItemRow = ({
  item,
  colors,
  onQuantityChange,
  onRemove,
  onPriceOverride,
}: CartItemRowProps) => {
  const effectivePrice = item.product.price + (item.extra ?? 0);
  return (
    <View
      style={[
        styles.itemCard,
        {
          borderColor: colors.backgroundElement,
        },
      ]}
    >
      <View style={styles.itemMainInfo}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.itemName, { color: colors.text }]}>
            {item.product.name}
          </Text>
          {item.product.category && (
            <Text
              style={[styles.itemCategory, { color: colors.textSecondary }]}
            >
              {item.product.category.name}
            </Text>
          )}
          <Text style={[styles.itemUnitPrice, { color: colors.textSecondary }]}>
            {activeSymbol()}{item.product.price.toLocaleString()} each
          </Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={onRemove}
          style={styles.removeItemBtn}
        >
          <Lucide name="x" size={18} color={colors.error} />
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        style={styles.itemBottomScroll}
        contentContainerStyle={styles.itemBottomScrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.itemBottomRow}>
        <View style={styles.stepperContainer}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => onQuantityChange(item.quantity - 1)}
            style={[
              styles.stepperBtn,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <Lucide name="minus" size={14} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.stepperQty, { color: colors.text }]}>
            {item.quantity}
          </Text>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => onQuantityChange(item.quantity + 1)}
            disabled={item.quantity >= (item.product.in_stock ?? 0)}
            style={[
              styles.stepperBtn,
              {
                backgroundColor: colors.backgroundElement,
                opacity:
                  item.quantity >= (item.product.in_stock ?? 0) ? 0.4 : 1,
              },
            ]}
          >
            <Lucide name="plus" size={14} color={colors.text} />
          </TouchableOpacity>
        </View>

        <View style={{ alignItems: "flex-end", gap: 0 }}>
          <TextInput
            style={[
              styles.overrideInput,
              {
                backgroundColor: colors.backgroundElement,
                color: colors.text,
                width: 80,
              },
            ]}
            value={effectivePrice.toString()}
            placeholder="Override"
            placeholderTextColor={colors.textSecondary}
            onChangeText={(text) => {
              const v = text.trim();
              const parsed = v === "" ? undefined : parseFloat(v);
              const newEffective = parsed ?? item.product.price;
              onPriceOverride(newEffective);
            }}
            keyboardType="numeric"
          />
        </View>

        <Text
          numberOfLines={1}
          style={[styles.itemTotalPrice, { color: colors.text }]}
        >
          {activeSymbol()}{effectivePrice.toLocaleString()}{" "}
          {item.quantity > 1 && `× ${item.quantity}`}{" "}
          = {activeSymbol()}{(effectivePrice * item.quantity).toLocaleString()}
        </Text>
        </View>
      </ScrollView>
    </View>
  );
};

interface CartItemsListProps {
  items: CartItem[];
  activeCartId: string;
  colors: ColorPalette;
  onUpdateQuantity: (cartId: string, productId: string, qty: number) => void;
  onRemoveItem: (cartId: string, productId: string) => void;
  onPriceOverride: (cartId: string, productId: string, effectivePrice: number) => void;
}

export const CartItemsList = ({
  items,
  activeCartId,
  colors,
  onUpdateQuantity,
  onRemoveItem,
  onPriceOverride,
}: CartItemsListProps) => {
  return (
    <View style={styles.itemsList}>
      {items.map((item) => (
        <CartItemRow
          key={item.product.id}
          item={item}
          colors={colors}
          onQuantityChange={(qty) =>
            onUpdateQuantity(activeCartId, item.product.id, qty)
          }
          onRemove={() => onRemoveItem(activeCartId, item.product.id)}
          onPriceOverride={(extra) =>
            onPriceOverride(activeCartId, item.product.id, extra)
          }
        />
      ))}
    </View>
  );
};

interface CouponInputProps {
  couponCode: string | null;
  discountAmount: number;
  cartSubtotal: number;
  colors: ColorPalette;
  onApply: (code: string) => void;
  onRemove: () => void;
  isValidating: boolean;
}

export const CouponInput = ({
  couponCode,
  discountAmount,
  cartSubtotal,
  colors,
  onApply,
  onRemove,
  isValidating,
}: CouponInputProps) => {
  const [inputCode, setInputCode] = useState("");

  const handleApply = () => {
    if (inputCode.trim()) {
      onApply(inputCode.trim().toUpperCase());
      setInputCode("");
    }
  };

  if (couponCode) {
    return (
      <View
        style={[
          styles.couponApplied,
          { backgroundColor: "#10b98110", borderColor: "#10b98130" },
        ]}
      >
        <View style={styles.couponAppliedLeft}>
          <Lucide name="ticket" size={16} color="#10b981" />
          <View>
            <Text style={[styles.couponCode, { color: "#10b981" }]}>
              {couponCode}
            </Text>
            <Text
              style={[styles.couponDiscount, { color: colors.textSecondary }]}
            >
              -{activeSymbol()}{discountAmount.toLocaleString()} off
            </Text>
          </View>
        </View>
        <TouchableOpacity onPress={onRemove} style={styles.couponRemoveBtn}>
          <Lucide name="x" size={16} color="#ef4444" />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.couponInputRow}>
      <View
        style={[
          styles.couponInputWrapper,
          { backgroundColor: colors.backgroundElement },
        ]}
      >
        <Lucide name="ticket" size={16} color={colors.textSecondary} />
        <TextInput
          placeholder="Enter coupon code"
          placeholderTextColor={colors.textSecondary}
          value={inputCode}
          onChangeText={setInputCode}
          autoCapitalize="characters"
          style={[styles.couponTextInput, { color: colors.text }]}
          onSubmitEditing={handleApply}
          returnKeyType="done"
        />
      </View>
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={handleApply}
        disabled={!inputCode.trim() || isValidating}
        style={[
          styles.couponApplyBtn,
          {
            backgroundColor: inputCode.trim()
              ? "#3b82f6"
              : colors.backgroundElement,
            opacity: inputCode.trim() && !isValidating ? 1 : 0.5,
          },
        ]}
      >
        {isValidating ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text
            style={[
              styles.couponApplyText,
              { color: inputCode.trim() ? "#fff" : colors.textSecondary },
            ]}
          >
            Apply
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
};

interface PaymentMethodTabsProps {
  paymentMethod: PaymentMethod;
  colors: ColorPalette;
  onSelectMethod: (method: PaymentMethod) => void;
}

export const PaymentMethodTabs = ({
  paymentMethod,
  colors,
  onSelectMethod,
}: PaymentMethodTabsProps) => {
  const methods: { key: PaymentMethod; label: string; icon: string }[] = [
    { key: "cash", label: "Cash", icon: "banknote" },
    { key: "transfer", label: "Transfer", icon: "arrow-left-right" },
    { key: "card", label: "Card", icon: "credit-card" },
    { key: "split", label: "Split", icon: "pie-chart" },
  ];

  return (
    <View style={styles.paymentMethodTabs}>
      {methods.map((method) => {
        const isSelected = paymentMethod === method.key;
        return (
          <TouchableOpacity
            key={method.key}
            activeOpacity={0.7}
            onPress={() => onSelectMethod(method.key)}
            style={[
              styles.methodTab,
              {
                backgroundColor: isSelected ? "#2f7df615" : colors.card,
                borderColor: isSelected ? "#2f7df6" : colors.backgroundElement,
              },
            ]}
          >
            <Lucide
              name={method.icon as any}
              size={20}
              color={isSelected ? "#2f7df6" : colors.textSecondary}
            />
            <Text
              style={[
                styles.methodTabText,
                { color: isSelected ? "#2f7df6" : colors.text },
              ]}
            >
              {method.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

interface SplitPaymentBoxProps {
  cashInput: string;
  transferInput: string;
  cardInput: string;
  numCash: number;
  numTransfer: number;
  numCard: number;
  totalPaid: number;
  totalPrice: number;
  isPaidValid: boolean;
  remainingNeeded: number;
  colors: ColorPalette;
  onCashChange: (val: string) => void;
  onTransferChange: (val: string) => void;
  onCardChange: (val: string) => void;
  onSplitEven: () => void;
}

export const SplitPaymentBox = ({
  cashInput,
  transferInput,
  cardInput,
  numCash,
  numTransfer,
  numCard,
  totalPaid,
  totalPrice,
  isPaidValid,
  remainingNeeded,
  colors,
  onCashChange,
  onTransferChange,
  onCardChange,
  onSplitEven,
}: SplitPaymentBoxProps) => {
  return (
    <Animated.View
      entering={FadeIn.duration(240).springify().damping(14).stiffness(120)}
      exiting={FadeOut.duration(160)}
      style={[
        styles.splitBox,
        {
          backgroundColor: colors.card,
          borderColor: colors.backgroundElement,
        },
      ]}
    >
      <View style={styles.splitHeaderRow}>
        <Text style={[styles.splitBoxTitle, { color: colors.text }]}>
          Split Payment Details
        </Text>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={onSplitEven}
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
            value={cashInput}
            onChangeText={onCashChange}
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
            value={transferInput}
            onChangeText={onTransferChange}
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
            value={cardInput}
            onChangeText={onCardChange}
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
          Paid: {activeSymbol()}{numCash.toLocaleString()} (Cash) + ₦
          {numTransfer.toLocaleString()} (Transfer) + {activeSymbol()}{numCard.toLocaleString()} (Card) = {activeSymbol()}{totalPaid.toLocaleString()}
        </Text>
      </View>

      {!isPaidValid && (
        <Text style={[styles.warningText, { color: colors.error }]}>
          {remainingNeeded > 0
            ? `${activeSymbol()}${remainingNeeded.toLocaleString()} remaining to match total ${activeSymbol()}${totalPrice.toLocaleString()}`
            : `Entered amount exceeds total ${activeSymbol()}${totalPrice.toLocaleString()}`}
        </Text>
      )}
    </Animated.View>
  );
};

interface CartSummaryCardProps {
  totalItemsCount: number;
  totalPrice: number;
  discountAmount: number;
  couponCode: string | null;
  /** The taxes the cart's own lines carry, grouped the way a receipt shows. */
  taxBreakdown: CartTaxLine[];
  colors: ColorPalette;
}

export const CartSummaryCard = ({
  totalItemsCount,
  totalPrice,
  discountAmount,
  couponCode,
  taxBreakdown,
  colors,
}: CartSummaryCardProps) => {
  const totalTaxAmount = taxBreakdown.reduce((sum, t) => sum + t.amount, 0);
  const finalTotal = Math.max(0, totalPrice - discountAmount) + totalTaxAmount;

  return (
    <View
      style={[
        styles.summaryCard,
        {
          backgroundColor: colors.sheet,
          borderColor: colors.backgroundElement,
        },
      ]}
    >
      <View style={styles.summaryRow}>
        <Text style={{ color: colors.textSecondary }}>
          Subtotal ({totalItemsCount} items)
        </Text>
        <Text style={{ color: colors.text, fontWeight: "600" }}>
          {activeSymbol()}{totalPrice.toLocaleString()}
        </Text>
      </View>
      {discountAmount > 0 && (
        <View style={styles.summaryRow}>
          <Text style={{ color: colors.textSecondary }}>
            Discount{couponCode ? ` (${couponCode})` : ""}
          </Text>
          <Text style={{ color: "#10b981", fontWeight: "600" }}>
            -{activeSymbol()}{discountAmount.toLocaleString()}
          </Text>
        </View>
      )}
      {taxBreakdown.map((t) => (
        <View key={`${t.name}-${t.rate}`} style={styles.summaryRow}>
          <Text style={{ color: colors.textSecondary }}>
            {t.name} ({t.rate}%)
          </Text>
          <Text style={{ color: colors.text, fontWeight: "600" }}>
            {activeSymbol()}{t.amount.toLocaleString()}
          </Text>
        </View>
      ))}
      <View style={[styles.summaryRow, { marginTop: 8 }]}>
        <Text style={[styles.totalLabel, { color: colors.text }]}>
          Total Due
        </Text>
        <Text style={[styles.totalAmount, { color: colors.text }]}>
          {activeSymbol()}{finalTotal.toLocaleString()}
        </Text>
      </View>
    </View>
  );
};

interface CartCheckoutButtonProps {
  totalPrice: number;
  paymentMethod: PaymentMethod;
  isPaidValid: boolean;
  numCash: number;
  numTransfer: number;
  numCard: number;
  isSubmitting: boolean;
  onCheckout: (method?: "cash" | "transfer" | "card" | "split") => void;
}

const SPLIT_SPRING = { damping: 16, stiffness: 140, mass: 0.8 };

export const CartCheckoutButton = ({
  totalPrice,
  paymentMethod,
  isPaidValid,
  numCash,
  numTransfer,
  numCard,
  isSubmitting,
  onCheckout,
}: CartCheckoutButtonProps) => {
  const isSplit = paymentMethod === "split";

  if (isSplit) {
    return (
      <Animated.View
        entering={FadeIn.duration(200)}
        layout={Layout.springify()
          .damping(SPLIT_SPRING.damping)
          .stiffness(SPLIT_SPRING.stiffness)}
      >
        <Button
          disabled={!isPaidValid || isSubmitting}
          loading={isSubmitting}
          loadingTitle="Processing..."
          fullWidth
          leftIcon={(color) => (
            <Lucide name="check-circle" size={20} color={color} />
          )}
          onPress={() => onCheckout("split")}
          style={{ marginTop: 4 }}
          title={`Record Split: ${activeSymbol()}${totalPrice.toLocaleString()} (Cash: ${activeSymbol()}${numCash.toLocaleString()}, Transfer: ${activeSymbol()}${numTransfer.toLocaleString()}, Card: ${activeSymbol()}${numCard.toLocaleString()})`}
        />
      </Animated.View>
    );
  }

  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      layout={Layout.springify()
        .damping(SPLIT_SPRING.damping)
        .stiffness(SPLIT_SPRING.stiffness)}
    >
      <Button
        disabled={!isPaidValid || isSubmitting}
        loading={isSubmitting}
        loadingTitle="Processing..."
        fullWidth
        leftIcon={(color) => (
          <Lucide name="check-circle" size={20} color={color} />
        )}
        onPress={() => onCheckout()}
        style={{ marginTop: 4 }}
        title={`Pay ${activeSymbol()}${totalPrice.toLocaleString()} • ${paymentMethod.toUpperCase()}`}
      />
    </Animated.View>
  );
};

interface CartPaymentSectionProps {
  totalPrice: number;
  totalItemsCount: number;
  discountAmount: number;
  couponCode: string | null;
  taxBreakdown: CartTaxLine[];
  paymentMethod: PaymentMethod;
  cashInput: string;
  transferInput: string;
  cardInput: string;
  numCash: number;
  numTransfer: number;
  numCard: number;
  totalPaid: number;
  isPaidValid: boolean;
  remainingNeeded: number;
  splitPaidCash: boolean;
  splitPaidTransfer: boolean;
  splitPaidCard: boolean;
  colors: ColorPalette;
  isSubmitting: boolean;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  onCashChange: (val: string) => void;
  onTransferChange: (val: string) => void;
  onCardChange: (val: string) => void;
  onSplitEven: () => void;
  onCheckout: (method?: "cash" | "transfer" | "card" | "split") => void;
}

export const CartPaymentSection = ({
  totalPrice,
  totalItemsCount,
  discountAmount,
  couponCode,
  taxBreakdown,
  paymentMethod,
  cashInput,
  transferInput,
  cardInput,
  numCash,
  numTransfer,
  numCard,
  totalPaid,
  isPaidValid,
  remainingNeeded,
  splitPaidCash,
  splitPaidTransfer,
  splitPaidCard,
  colors,
  isSubmitting,
  onSelectPaymentMethod,
  onCashChange,
  onTransferChange,
  onCardChange,
  onSplitEven,
  onCheckout,
}: CartPaymentSectionProps) => {
  const totalTax = taxBreakdown.reduce((sum, t) => sum + t.amount, 0);
  const finalTotal = Math.max(0, totalPrice - discountAmount) + totalTax;

  return (
    <View style={styles.paymentSection}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>
        Payment Method
      </Text>

      <PaymentMethodTabs
        paymentMethod={paymentMethod}
        colors={colors}
        onSelectMethod={onSelectPaymentMethod}
      />

      {paymentMethod === "split" && (
        <SplitPaymentBox
          cashInput={cashInput}
          transferInput={transferInput}
          cardInput={cardInput}
          numCash={numCash}
          numTransfer={numTransfer}
          numCard={numCard}
          totalPaid={totalPaid}
          totalPrice={finalTotal}
          isPaidValid={isPaidValid}
          remainingNeeded={remainingNeeded}
          colors={colors}
          onCashChange={onCashChange}
          onTransferChange={onTransferChange}
          onCardChange={onCardChange}
          onSplitEven={onSplitEven}
        />
      )}

      <CartSummaryCard
        totalItemsCount={totalItemsCount}
        totalPrice={totalPrice}
        discountAmount={discountAmount}
        couponCode={couponCode}
        taxBreakdown={taxBreakdown}
        colors={colors}
      />

      <CartCheckoutButton
        totalPrice={finalTotal}
        paymentMethod={paymentMethod}
        isPaidValid={isPaidValid}
        numCash={numCash}
        numTransfer={numTransfer}
        numCard={numCard}
        isSubmitting={isSubmitting}
        onCheckout={onCheckout}
      />
    </View>
  );
};

/* ─────────────────────────────────────────────────────────────────────────────
 * Main Container Component
 * ────────────────────────────────────────────────────────────────────────── */

const CartSheet = ({ visible, onVisibleChange }: CartSheetProps) => {
  const scheme = useColorScheme();
  const colors: ColorPalette = Colors[scheme === "dark" ? "dark" : "light"];
  const { user } = useSession();
  const { resolvedStoreId: activeStoreId, stores } = useActiveStore();
  const router = useRouter();
  const queryClient = useQueryClient();

  const carts = useCartStore((s) => s.carts);
  const activeCartId = useCartStore((s) => s.activeCartId);
  const updateQuantityInCart = useCartStore((s) => s.updateQuantityInCart);
  const removeItemFromCart = useCartStore((s) => s.removeItemFromCart);
  const clearCartById = useCartStore((s) => s.clearCartById);
  const removeCart = useCartStore((s) => s.removeCart);
  // Local (offline) carts are disabled for now. Their store methods are
  // commented out in use-cart-store.ts; no cart is created or persisted here.
  // const createLocalCart = useCartStore((s) => s.createLocalCart);
  // const deleteLocalCart = useCartStore((s) => s.deleteLocalCart);
  const updateItemExtra = useCartStore((s) => s.updateItemExtra);
  const setCartCoupon = useCartStore((s) => s.setCartCoupon);
  const clearCartCoupon = useCartStore((s) => s.clearCartCoupon);
  const { error, success, warning, info } = useToast();

  const activeCart = carts.find((c) => c.id === activeCartId);
  const items = activeCart?.items ?? [];
  const cartName = activeCart?.name ?? "Cart";
  const couponCode = activeCart?.couponCode ?? null;
  const discountAmount = activeCart?.discountAmount ?? 0;

  const totalPrice = items.reduce(
    (sum, i) => sum + (i.product.price + (i.extra ?? 0)) * i.quantity,
    0,
  );
  const totalItemsCount = items.reduce((sum, i) => sum + i.quantity, 0);

  // Tax follows the products in the cart, and comes off a discounted base, so
  // the figure the cashier validates against is the one the server will book.
  const taxResult = useMemo(
    () =>
      computeCartTax(
        items.map((i) => ({
          product: { ...i.product, extra: i.extra },
          quantity: i.quantity,
        })),
        discountAmount,
      ),
    [items, discountAmount],
  );
  const finalTotal =
    Math.max(0, totalPrice - discountAmount) + taxResult.totalTax;

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [cashInput, setCashInput] = useState<string>("");
  const [transferInput, setTransferInput] = useState<string>("");
  const [cardInput, setCardInput] = useState<string>("");
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [lastPayment, setLastPayment] = useState<PaymentReceipt | null>(null);
  const [splitPaidCash, setSplitPaidCash] = useState<boolean>(false);
  const [splitPaidTransfer, setSplitPaidTransfer] = useState<boolean>(false);
  const [splitPaidCard, setSplitPaidCard] = useState<boolean>(false);
  const [splitPaidAmount, setSplitPaidAmount] = useState<{
    method: PaymentMethod;
    amount: number;
  } | null>(null);

  const [voidPinVisible, setVoidPinVisible] = useState(false);
  const [voidPin, setVoidPin] = useState("");
  const [voidQty, setVoidQty] = useState("");
  const [pendingVoidItems, setPendingVoidItems] = useState<
    { itemId: string; productId: string; maxQty: number }[]
  >([]);
  const [isSubmittingVoid, setIsSubmittingVoid] = useState(false);
  const voidSubmitInFlight = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync API cart items (with itemId) into Zustand when sheet opens
  useEffect(() => {
    if (!visible || !activeCart || activeCartId.startsWith("cart-")) return;
    getCart(activeCartId)
      .then((apiCart) => {
        const state = useCartStore.getState();
        const cart = state.carts.find((c) => c.id === activeCartId);
        if (!cart) return;
        const merged: CartItem[] = apiCart.items.map((apiItem) => {
          const local = cart.items.find(
            (i) => i.product.id === apiItem.product_id,
          );
          const baseProduct = local?.product ?? {
            id: apiItem.product_id,
            name: apiItem.name,
            price: apiItem.unit_price,
            in_stock: 0,
          };
          return {
            product: {
              ...baseProduct,
              public_id:
                baseProduct.public_id ||
                apiItem.product_public_id ||
                undefined,
            },
            // Keep the cashier's local qty and override: they are what the
            // checkout payload sends, and the server cart does not track them.
            quantity: local?.quantity ?? apiItem.qty,
            itemId: apiItem.id,
            extra: local?.extra ?? apiItem.extra ?? 0,
          };
        });
        // Lines added locally while the server cart was unavailable stay.
        const serverProductIds = new Set(
          apiCart.items.map((apiItem) => apiItem.product_id),
        );
        const localOnly = cart.items.filter(
          (i) => !serverProductIds.has(i.product.id),
        );
        useCartStore.setState((s) => ({
          carts: s.carts.map((c) =>
            c.id === activeCartId
              ? { ...c, items: [...merged, ...localOnly] }
              : c,
          ),
        }));
      })
      .catch(() => {});
  }, [visible, activeCartId]);

  // Coupon validation
  const { mutate: validateCouponCode, isPending: isValidatingCoupon } =
    useMutation({
      mutationFn: (code: string) => validateCoupon(code, totalPrice),
      onSuccess: (result) => {
        if (result.valid) {
          setCartCoupon(
            activeCartId,
            result.code ?? couponCode,
            result.discount_amount,
          );
        } else {
          error("Invalid Coupon", result.message || "This coupon is not valid");
        }
      },
      onError: () => {
        error("Error", "Failed to validate coupon. Please try again.");
      },
    });

  const handleApplyCoupon = (code: string) => {
    validateCouponCode(code);
  };

  const handleRemoveCoupon = () => {
    clearCartCoupon(activeCartId);
  };

  useEffect(() => {
    if (!visible) {
      setIsSuccess(false);
      setPaymentMethod("cash");
      setCashInput("");
      setTransferInput("");
      setCardInput("");
      setSplitPaidCash(false);
      setSplitPaidTransfer(false);
      setSplitPaidCard(false);
      setSplitPaidAmount(null);
    }
  }, [visible]);

  const numCash =
    paymentMethod === "cash"
      ? finalTotal
      : paymentMethod === "split"
        ? parseFloat(cashInput) || 0
        : 0;

  const numTransfer =
    paymentMethod === "transfer"
      ? finalTotal
      : paymentMethod === "split"
        ? parseFloat(transferInput) || 0
        : 0;

  const numCard =
    paymentMethod === "card"
      ? finalTotal
      : paymentMethod === "split"
        ? parseFloat(cardInput) || 0
        : 0;

  const totalPaid = numCash + numTransfer + numCard;
  const isPaidValid = finalTotal > 0 && Math.abs(totalPaid - finalTotal) < 0.01;
  const remainingNeeded = Math.max(0, finalTotal - totalPaid);

  useEffect(() => {
    const allPaid =
      (numCash > 0 ? splitPaidCash : true) &&
      (numTransfer > 0 ? splitPaidTransfer : true) &&
      (numCard > 0 ? splitPaidCard : true);

    if (paymentMethod === "split" && allPaid && !isSuccess) {
      setLastPayment({
        cash: numCash,
        transfer: numTransfer,
        card: numCard,
        total: finalTotal,
        method: "split",
      });
      setIsSuccess(true);
    }
  }, [splitPaidCash, splitPaidTransfer, splitPaidCard, numCard, numCash, numTransfer, paymentMethod, finalTotal, isSuccess]);

  const handleSelectPaymentMethod = (method: PaymentMethod) => {
    setPaymentMethod(method);
    if (method === "split" && finalTotal > 0) {
      const third = Math.round(finalTotal / 3);
      setCashInput(third.toString());
      setTransferInput(third.toString());
      setCardInput(third.toString());
    }
  };

  const handleCashChange = (val: string) => {
    setCashInput(val);
  };

  const handleTransferChange = (val: string) => {
    setTransferInput(val);
  };

  const handleCardChange = (val: string) => {
    setCardInput(val);
  };

  const handleSplitEven = () => {
    const third = Math.round(finalTotal / 3);
    setCashInput(third.toString());
    setTransferInput(third.toString());
    setCardInput(third.toString());
  };

  // Build a PaymentReceipt from a SaleDetail returned by the API.
  function saleToReceipt(
    sale: Awaited<ReturnType<typeof getSaleById>>,
    info: { businessName?: string; storeName?: string; storeAddress?: string } = {},
  ): PaymentReceipt {
    const items = (sale.items ?? []).map((item) => {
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
    });

    const methods = Object.entries(sale.payment_methods ?? {})
      .filter(([, amount]) => amount > 0)
      .map(([method]) => method);
    const paymentMethod = (methods.length > 1 ? "split" : (methods[0] ?? "cash")) as PaymentMethod;

    const cashAmount = (sale.payment_methods?.cash ?? 0) as number;
    const transferAmount = (sale.payment_methods?.transfer ?? 0) as number;
    const cardAmount = (sale.payment_methods?.card ?? 0) as number;

    const receiptData: ReceiptData = {
      receipt_number: sale.sale_number,
      business_name: info.businessName ?? "",
      business_phone: "",
      business_address: "",
      logo_url: "",
      store_name: info.storeName ?? "",
      store_address: info.storeAddress ?? "",
      sale_number: sale.sale_number,
      created_at: sale.created_at ?? new Date().toISOString(),
      customer_name: sale.customer_name ?? null,
      items,
      subtotal: sale.subtotal ?? sale.total,
      discount: sale.discount ?? 0,
      tax: sale.tax ?? 0,
      tax_breakdown: sale.tax_breakdown ?? [],
      total: sale.total,
      amount_paid: sale.amount_paid,
      payment_method: paymentMethod,
    };

    return {
      cash: cashAmount,
      transfer: transferAmount,
      card: cardAmount,
      total: sale.total,
      method: paymentMethod,
      receiptData,
    };
  }

  const handleCheckout = async (method?: "cash" | "transfer" | "card" | "split") => {
    if (!isPaidValid) {
      error("Invalid Payment", `Payment total must equal ${activeSymbol()}${finalTotal.toLocaleString()}`);
      return;
    }
    setIsSubmitting(true);

    const resolvedMethod = method ?? paymentMethod;

    // Online-only checkout — the sync engine is paused on main so offline
    // queueEvent would never reach the server. Show a clear error if offline.
    if (activeCartId.startsWith("local-")) {
      error("Offline Cart", "This cart was created offline. Reload to start a new sale.");
      return;
    }

    const storeId = activeCart?.storeId || activeStoreId || user?.store_id || "";
    if (!storeId) {
      error("No Store", "Select a store before checking out.");
      return;
    }

    const cashAmount = resolvedMethod === "split" ? parseFloat(cashInput) || 0 : 0;
    const transferAmount = resolvedMethod === "split" ? parseFloat(transferInput) || 0 : 0;
    const cardAmount = resolvedMethod === "split" ? parseFloat(cardInput) || 0 : 0;

    if (resolvedMethod === "split") {
      if (cashAmount < 0 || transferAmount < 0 || cardAmount < 0) {
        error("Invalid Split", "Split amounts cannot be negative");
        return;
      }
      // Validate against client total first
      if (Math.abs(cashAmount + transferAmount + cardAmount - finalTotal) > 0.01) {
        error("Invalid Split", `Cash, transfer and card must add up to ${activeSymbol()}${finalTotal.toLocaleString()}`);
        return;
      }
    }

    // Always send the lines the cashier sees: the server prices them from the
    // catalog, but qty and the per-line override only exist on this device.
    // The checkout API accepts either the short public id or the product UUID.
    const saleItems = items.map((line) => ({
      product_public_id: line.product.public_id || line.product.id,
      qty: line.quantity,
      extra: line.extra ?? 0,
    }));

    try {
      const checkout = await checkoutCart(activeCartId, {
        store_id: storeId,
        items: saleItems,
        coupon_code: activeCart?.couponCode ?? undefined,
        payment_method: resolvedMethod === "split" ? "transfer" : resolvedMethod,
      });

      // For split payments, server total may differ from client due to tax calc.
      // If so, proportionally adjust split amounts to match server total.
      let adjustedCash = cashAmount;
      let adjustedTransfer = transferAmount;
      let adjustedCard = cardAmount;

      if (resolvedMethod === "split") {
        const clientSplitTotal = cashAmount + transferAmount + cardAmount;
        if (Math.abs(clientSplitTotal - checkout.total) > 0.01) {
          // Proportionally scale each amount to match server total
          const scale = checkout.total / clientSplitTotal;
          adjustedCash = Math.round(cashAmount * scale * 100) / 100;
          adjustedTransfer = Math.round(transferAmount * scale * 100) / 100;
          adjustedCard = Math.round(cardAmount * scale * 100) / 100;

          // Fix rounding drift: add remainder to cash
          const adjustedSum = adjustedCash + adjustedTransfer + adjustedCard;
          const drift = Math.round((checkout.total - adjustedSum) * 100) / 100;
          if (Math.abs(drift) > 0.01) {
            adjustedCash = Math.round((adjustedCash + drift) * 100) / 100;
          }
        }
      }

      if (resolvedMethod === "split") {
        await recordSplitPayment({
          sale_id: checkout.sale_id,
          splits: { cash: adjustedCash, transfer: adjustedTransfer, card: adjustedCard },
          customer_email: user?.email ?? "",
        });
      } else if (resolvedMethod === "cash") {
        await recordCashPayment({ sale_id: checkout.sale_id, amount: checkout.total });
      } else if (resolvedMethod === "transfer") {
        await recordTransferPayment({ sale_id: checkout.sale_id, amount: checkout.total });
      } else if (resolvedMethod === "card") {
        await recordCardPayment(checkout.sale_id, checkout.total, user?.email ?? "");
      }

      // Fetch the completed sale and build the receipt
      const sale = await getSaleById(checkout.sale_id);
      const storeInfo = stores.find((s) => s.id === storeId);
      const storeName = storeInfo?.name;
      const storeAddress = storeInfo?.address;

      const receipt = saleToReceipt(sale, {
        businessName: "",
        storeName,
        storeAddress,
      });
      setLastPayment(receipt);
      setIsSuccess(true);
    } catch (err: any) {
      error("Payment Failed", err?.message || "Something went wrong");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinishSuccess = async () => {
    const currentCart = useCartStore
      .getState()
      .carts.find((c) => c.id === activeCartId);
    const storeId = currentCart?.storeId || user?.store_id || "";
    removeCart(activeCartId);
    queryClient.invalidateQueries({ queryKey: ["carts"] });
    setIsSuccess(false);

    if (storeId) {
      try {
        const res = await createCart({
          store_id: storeId,
          customer_name: "",
          customer_phone: "",
        });
        useCartStore.setState((state) => ({
          carts: [
            ...state.carts,
            {
              id: res.id,
              name: "New Sale",
              sessionId: res.session_id,
              storeId,
              customerName: "",
              customerPhone: "",
              items: [],
            },
          ],
          activeCartId: res.id,
          storeCartIds: { ...state.storeCartIds, [storeId]: res.id },
        }));
      } catch {}
    }

    onVisibleChange(false);
  };

  const handleRemoveItem = (cartId: string, productId: string) => {
    const item = items.find((i) => i.product.id === productId);
    if (!item) return;
    setPendingVoidItems([
      { itemId: item.itemId ?? "", productId, maxQty: item.quantity },
    ]);
    setVoidPin("");
    setVoidQty("");
    setVoidPinVisible(true);
  };

  const handlePriceOverride = useCallback(
    (cartId: string, productId: string, effectivePrice: number) => {
      const item = items.find((i) => i.product.id === productId);
      const extra = effectivePrice - (item?.product.price ?? 0);
      updateItemExtra(cartId, productId, extra);
    },
    [items, updateItemExtra],
  );

  const handleQuantityChange = (
    cartId: string,
    productId: string,
    newQty: number,
  ) => {
    if (newQty <= 0) {
      const item = items.find((i) => i.product.id === productId);
      if (item) {
        setPendingVoidItems([
          { itemId: item.itemId ?? "", productId, maxQty: item.quantity },
        ]);
        setVoidPin("");
        setVoidQty("");
        setVoidPinVisible(true);
        return;
      }
    }
    updateQuantityInCart(cartId, productId, newQty);
  };

  const handleVoidSubmit = async () => {
    if (
      !voidPin.trim() ||
      pendingVoidItems.length === 0 ||
      voidSubmitInFlight.current
    ) {
      return;
    }
    voidSubmitInFlight.current = true;
    setIsSubmittingVoid(true);

    try {
      const pin = voidPin.trim();
      const isClearAll = pendingVoidItems.length > 1 && !voidQty.trim();

      if (isClearAll) {
        // Bulk clear — single API call
        await clearCartItems(activeCartId, { supervisor_pin: pin });
        clearCartById(activeCartId);
      } else {
        // Single item void (possibly partial qty)
        const voidedQty = voidQty.trim() ? Number(voidQty.trim()) : undefined;
        for (const item of pendingVoidItems) {
          if (item.itemId) {
            await voidCartItem(item.itemId, {
              supervisor_pin: pin,
              qty: voidedQty,
            });
          }
          if (voidedQty && voidedQty < item.maxQty) {
            // Partial void — update qty in Zustand
            useCartStore.setState((s) => ({
              carts: s.carts.map((c) =>
                c.id === activeCartId
                  ? {
                      ...c,
                      items: c.items.map((i) =>
                        i.itemId === item.itemId
                          ? { ...i, quantity: i.quantity - voidedQty }
                          : i,
                      ),
                    }
                  : c,
              ),
            }));
          } else {
            removeItemFromCart(activeCartId, item.productId);
          }
        }
      }

      setPendingVoidItems([]);
      setVoidPin("");
      setVoidQty("");
      setVoidPinVisible(false);

      const remaining =
        useCartStore
          .getState()
          .carts.find((cart) => cart.id === activeCartId)?.items.length ?? 0;
      if (remaining === 0) {
        // The backend closes a cart once its last line is voided. Mirror that
        // locally so the next sale starts a fresh cart instead of scanning
        // into a cart the server will reject as no longer active.
        removeCart(activeCartId);
        void queryClient.invalidateQueries({ queryKey: ["carts"] });
        onVisibleChange(false);
        info("Cart closed", "All items were voided. Start a new sale when ready.");
      }
    } catch (e: any) {
      error("Error", e?.message || "Invalid PIN or void failed");
    } finally {
      voidSubmitInFlight.current = false;
      setIsSubmittingVoid(false);
    }
  };

  const handleClearCart = () => {
    if (items.length === 0) return;
    setPendingVoidItems(
      items
        .filter((i) => i.itemId)
        .map((i) => ({
          itemId: i.itemId!,
          productId: i.product.id,
          maxQty: i.quantity,
        })),
    );
    setVoidPin("");
    setVoidQty("");
    setVoidPinVisible(true);
  };

  return (
    <>
      <AppBottomSheet
        index={1}
        visible={visible}
        onVisibleChange={onVisibleChange}
      >
        <View style={styles.container}>
          {isSuccess && lastPayment ? (
            <CartSuccessView
              receipt={lastPayment}
              colors={colors}
              onFinish={handleFinishSuccess}
            />
          ) : (
            <>
              <CartHeader
                cartName={cartName}
                sessionId={activeCart?.sessionId}
                customerName={activeCart?.customerName}
                customerPhone={activeCart?.customerPhone}
                totalItemsCount={totalItemsCount}
                hasItems={items.length > 0}
                colors={colors}
                onClearCart={handleClearCart}
              />

              {items.length === 0 ? (
                <CartEmptyState colors={colors} />
              ) : (
              <CartItemsList
                items={items}
                activeCartId={activeCartId}
                colors={colors}
                onUpdateQuantity={handleQuantityChange}
                onRemoveItem={handleRemoveItem}
                onPriceOverride={handlePriceOverride}
              />
              )}

              {items.length > 0 && (
                <CouponInput
                  couponCode={couponCode}
                  discountAmount={discountAmount}
                  cartSubtotal={totalPrice}
                  colors={colors}
                  onApply={handleApplyCoupon}
                  onRemove={handleRemoveCoupon}
                  isValidating={isValidatingCoupon}
                />
              )}

              {items.length > 0 && (
                <CartPaymentSection
                  totalPrice={totalPrice}
                  totalItemsCount={totalItemsCount}
                  discountAmount={discountAmount}
                  couponCode={couponCode}
                  taxBreakdown={taxResult.breakdown}
                  paymentMethod={paymentMethod}
                  cashInput={cashInput}
                  transferInput={transferInput}
                  cardInput={cardInput}
                  numCash={numCash}
                  numTransfer={numTransfer}
                  numCard={numCard}
                  totalPaid={totalPaid}
                  isPaidValid={isPaidValid}
                  remainingNeeded={remainingNeeded}
                  splitPaidCash={splitPaidCash}
                  splitPaidTransfer={splitPaidTransfer}
                  splitPaidCard={splitPaidCard}
                  colors={colors}
                  isSubmitting={isSubmitting}
                  onSelectPaymentMethod={handleSelectPaymentMethod}
                  onCashChange={handleCashChange}
                  onTransferChange={handleTransferChange}
                  onCardChange={handleCardChange}
                  onSplitEven={handleSplitEven}
                  onCheckout={handleCheckout}
                />
              )}
            </>
          )}
        </View>
      </AppBottomSheet>

      <AppBottomSheet
        visible={voidPinVisible}
        onVisibleChange={setVoidPinVisible}
        snapPoints={["40%"]}
      >
        <Text style={[styles.voidTitle, { color: colors.text }]}>
          Supervisor PIN Required
        </Text>
        <Text style={[styles.voidSubtitle, { color: colors.textSecondary }]}>
          {pendingVoidItems.length > 1
            ? `Clear all ${pendingVoidItems.length} items from cart?`
            : `Void "${pendingVoidItems[0]?.productId ? items.find((i) => i.product.id === pendingVoidItems[0]?.productId)?.product.name : ""}"`}
        </Text>

        {pendingVoidItems.length === 1 && pendingVoidItems[0].maxQty > 1 && (
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.voidLabel, { color: colors.textSecondary }]}>
              Quantity to void (max {pendingVoidItems[0].maxQty})
            </Text>
            <TextInput
              style={[
                styles.voidPinInput,
                { color: colors.text, borderColor: colors.backgroundElement },
              ]}
              placeholder={`All ${pendingVoidItems[0].maxQty}`}
              placeholderTextColor={colors.textSecondary}
              value={voidQty}
              onChangeText={setVoidQty}
              keyboardType="number-pad"
              maxLength={4}
            />
          </View>
        )}

        <TextInput
          style={[
            styles.voidPinInput,
            { color: colors.text, borderColor: colors.backgroundElement },
          ]}
          placeholder="Enter supervisor PIN"
          placeholderTextColor={colors.textSecondary}
          value={voidPin}
          onChangeText={setVoidPin}
          keyboardType="number-pad"
          maxLength={6}
          secureTextEntry
          autoFocus
        />
        <View style={styles.voidActions}>
          <Pressable
            onPress={() => {
              setVoidPinVisible(false);
              setVoidPin("");
              setVoidQty("");
              setPendingVoidItems([]);
            }}
            disabled={isSubmittingVoid}
            style={[
              styles.voidCancelBtn,
              { borderColor: colors.backgroundElement },
            ]}
          >
            <Text style={[styles.voidCancelText, { color: colors.text }]}>
              Cancel
            </Text>
          </Pressable>
          <Pressable
            onPress={handleVoidSubmit}
            disabled={!voidPin.trim() || isSubmittingVoid}
            style={[
              styles.voidConfirmBtn,
              {
                backgroundColor: !voidPin.trim()
                  ? colors.backgroundElement
                  : "#D32F2F",
              },
            ]}
          >
            {isSubmittingVoid && (
              <ActivityIndicator size="small" color="#fff" />
            )}
            <Text
              style={[
                styles.voidConfirmText,
                !voidPin.trim() && { color: colors.textSecondary },
              ]}
            >
              {isSubmittingVoid ? "Confirming..." : "Confirm"}
            </Text>
          </Pressable>
        </View>
      </AppBottomSheet>
    </>
  );
};

export default CartSheet;

const styles = StyleSheet.create({
  container: {
    width: "100%",
    gap: 16,
    alignSelf: "auto",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 16,
    width: "100%",
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  itemBadge: {
    backgroundColor: "#2f7df6",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  itemBadgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  clearCartBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 6,
  },
  clearCartText: {
    fontSize: 13,
    fontWeight: "600",
  },

  /* Empty State */
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    paddingHorizontal: 16,
    gap: 10,
  },
  emptyIconBg: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  emptySubtitle: {
    fontSize: 14,
  },

  /* Cart Items List */
  itemsList: {
    width: "100%",
    gap: 0,
    borderRadius: 15,
  },
  itemCard: {
    width: "100%",
    borderBottomWidth: 1,
    borderTopWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    gap: 10,
    marginTop: -1,
  },
  itemMainInfo: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  itemName: {
    fontSize: 15,
    fontWeight: "600",
  },
  itemCategory: {
    fontSize: 12,
    marginTop: 2,
  },
  itemUnitPrice: {
    fontSize: 13,
    marginTop: 4,
  },
  removeItemBtn: {
    padding: 4,
  },
  itemBottomScroll: {
    width: "100%",
  },
  itemBottomScrollContent: {
    minWidth: "100%",
  },
  itemBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
    minWidth: "100%",
    gap: 12,
  },
  stepperContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperQty: {
    fontSize: 15,
    fontWeight: "700",
    minWidth: 20,
    textAlign: "center",
  },
  itemTotalPrice: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 0,
  },

  /* Payment Section */
  paymentSection: {
    width: "100%",
    marginTop: 8,
    paddingHorizontal: 8,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  paymentMethodTabs: {
    flexDirection: "row",
    gap: 10,
  },
  methodTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  methodTabText: {
    fontSize: 11,
    fontWeight: "600",
  },

  /* Split Box */
  splitBox: {
    width: "100%",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 15,
    gap: 12,
  },
  splitHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  splitBoxTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  fiftyFiftyBtn: {
    backgroundColor: "#2f7df620",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  fiftyFiftyText: {
    color: "#2f7df6",
    fontSize: 12,
    fontWeight: "700",
  },
  splitInputGroup: {
    flexDirection: "row",
    gap: 10,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
  },
  textInput: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: "600",
  },
  overrideInput: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: "500",
  },
  splitBreakdownRow: {
    paddingTop: 4,
  },
  breakdownText: {
    fontSize: 12,
  },
  warningText: {
    fontSize: 12,
    fontWeight: "600",
  },

  /* Summary Card */
  summaryCard: {
    width: "100%",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 15,
    gap: 6,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: "700",
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: "800",
  },

  splitButtonRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  splitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 25,
    paddingVertical: 14,
  },
  splitButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },

  /* Success View */
  successContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 20,
    paddingHorizontal: 16,
    gap: 16,
  },
  successBadge: {
    marginBottom: 4,
  },
  successTitle: {
    fontSize: 22,
    fontWeight: "800",
  },
  successSubtitle: {
    fontSize: 14,
    marginTop: -8,
  },

  /* Coupon */
  couponInputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 8,
  },
  couponInputWrapper: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  couponTextInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    padding: 0,
  },
  couponApplyBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  couponApplyText: {
    fontSize: 14,
    fontWeight: "700",
  },
  couponApplied: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  couponAppliedLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  couponCode: {
    fontSize: 14,
    fontWeight: "700",
  },
  couponDiscount: {
    fontSize: 12,
  },
  couponRemoveBtn: {
    padding: 4,
  },
  voidTitle: { fontSize: 18, fontWeight: "700" },
  voidSubtitle: { fontSize: 13, marginTop: 4, marginBottom: 16 },
  voidLabel: { fontSize: 12, marginBottom: 6 },
  voidPinInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    letterSpacing: 4,
    textAlign: "center",
  },
  voidActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  voidCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  voidCancelText: { fontSize: 14, fontWeight: "600" },
  voidConfirmBtn: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  voidConfirmText: { color: "#fff", fontSize: 14, fontWeight: "600" },
});
