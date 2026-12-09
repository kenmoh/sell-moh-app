import { fetchMe, setAutoCreateCart } from "@/api/auth";
import LinkItem from "@/components/link-item";
import MoreCard from "@/components/MoreCard";
import { Colors } from "@/constants/theme";
import { useSession } from "@/lib/ctx";
import { Host, Switch } from "@expo/ui";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { useEffect } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const More = () => {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const colors = Colors[scheme ?? "light"];
  const { signOut, user, updateUser } = useSession();
  const isTenantOwner =
    user?.roles?.includes("owner") ??
    user?.role.split(",").some((role) => role.trim().toLowerCase() === "owner");

  const { mutate: setAutoCart } = useMutation({
    mutationFn: setAutoCreateCart,
    // Send the state the cashier chose, not a toggle: a stale stored user or
    // a retried request must not flip the flag back off.
    onMutate: async (enabled) => {
      if (!user) return;
      const prev = { ...user };
      updateUser({ ...user, auto_create_cart: enabled });
      return { prev };
    },
    onError: (_err, _enabled, context) => {
      if (context?.prev) updateUser(context.prev);
    },
  });

  // The stored session can be older than the server (the flag was added
  // later, or changed on another device), so reconcile it when this screen
  // opens instead of showing a switch that lies about the saved value.
  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    staleTime: 30 * 1000,
  });
  useEffect(() => {
    if (!me || !user) return;
    if (me.auto_create_cart !== user.auto_create_cart) {
      updateUser({ ...user, ...me });
    }
  }, [me, user, updateUser]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingHorizontal: 15,
        // paddingTop: insets.top,
        paddingBottom: insets.bottom + 20,
        // gap: 15,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen options={{ title: "Store Settings", headerShown: true }} />
      <MoreCard label="Store">
        {isTenantOwner && (
          <LinkItem
            label="Organization"
            leadingIcon="building-2"
            onPress={() => router.push("/(tabs)/(more)/organization")}
          />
        )}
        <LinkItem
          label="User Profile"
          leadingIcon="user-circle"
          onPress={() => router.push("/(tabs)/(more)/profile")}
        />
        {isTenantOwner && (
          <LinkItem
            label="Employees & Roles"
            leadingIcon="users-round"
            onPress={() => router.push("/(tabs)/(more)/staff-roles")}
          />
        )}
        <LinkItem
          label="Active Sessions"
          leadingIcon="shield"
          onPress={() => router.push("/(tabs)/(more)/sessions")}
        />
        <LinkItem
          label="Stores"
          leadingIcon="store"
          onPress={() => router.push("/(tabs)/(more)/store")}
        />
        <LinkItem
          label="Discounts & Coupons"
          leadingIcon="percent"
          onPress={() => router.push("/(tabs)/(more)/discounts")}
        />
        <LinkItem
          label="Customers"
          leadingIcon="users-round"
          onPress={() => router.push("/(tabs)/(more)/customers")}
        />
      </MoreCard>

      <MoreCard label="Inventory">
        <LinkItem
          label="Inventory"
          leadingIcon={"logs"}
          onPress={() => router.push("/(tabs)/(more)/inventory")}
        />
        <LinkItem
          label="Transfers"
          leadingIcon="arrow-right-left"
          onPress={() => router.push("/(tabs)/(more)/transfers")}
        />
        <LinkItem
          label="Distributions"
          leadingIcon="truck"
          onPress={() => router.push("/(tabs)/(more)/distributions")}
        />
      </MoreCard>

      <MoreCard label="STOREFRONT">
        <View style={styles.settingRow}>
          <View style={styles.settingLeft}>
            <View
              style={[styles.settingIcon, { backgroundColor: "#3b82f615" }]}
            >
              <Lucide name="shopping-cart" size={18} color="#3b82f6" />
            </View>
            <View>
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                Auto-Create Cart
              </Text>
              <Text
                style={[styles.settingHint, { color: colors.textSecondary }]}
              >
                Generate cart without customer info
              </Text>
            </View>
          </View>
          <Host matchContents>
            <Switch
              value={user?.auto_create_cart ?? false}
              onValueChange={(enabled) => setAutoCart(enabled)}
            />
          </Host>
        </View>
      </MoreCard>

      {isTenantOwner && (
        <MoreCard label="Payments & Accounting">
          <LinkItem
            label="Accounting"
            leadingIcon={"scale"}
            onPress={() => router.push("/(tabs)/(more)/accounting")}
          />
          <LinkItem
            label="Tax Settings"
            leadingIcon={"coins"}
            onPress={() => router.push("/(tabs)/(more)/tax-settings")}
          />

          {/* <LinkItem
            label="Settlements"
            leadingIcon={"landmark"}
            onPress={() => router.push("/(tabs)/(more)/settlement")}
          /> */}
          <LinkItem
            label="Billing"
            leadingIcon={"credit-card"}
            onPress={() => router.push("/(tabs)/(more)/billing")}
          />
          <LinkItem
            label="Tips & Settlements"
            leadingIcon={"coins"}
            onPress={() => router.push("/(tabs)/(more)/tips-settlements")}
          />
          <LinkItem
            label="Reports"
            leadingIcon={"bar-chart"}
            onPress={() => router.push("/(tabs)/(more)/report")}
          />
        </MoreCard>
      )}
      {isTenantOwner && (
        <MoreCard label="Logs">
          <LinkItem
            label="Activity Logs"
            leadingIcon={"logs"}
            onPress={() => router.push("/(tabs)/(more)/tenant-activity-logs")}
          />
          <LinkItem
            label="Open Carts"
            leadingIcon={"shopping-cart"}
            onPress={() => router.push("/(tabs)/(more)/open-carts")}
          />
        </MoreCard>
      )}
      <MoreCard label="Account">
        {isTenantOwner && (
          <LinkItem
            label="Notifications"
            leadingIcon="bell"
            onPress={() => router.push("/(tabs)/(more)/notifications")}
          />
        )}

        <LinkItem label="Help & Support" leadingIcon={"circle-question-mark"} />
        <LinkItem label="Log Out" leadingIcon={"log-out"} onPress={signOut} />
      </MoreCard>
    </ScrollView>
  );
};

export default More;

const styles = StyleSheet.create({
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  settingLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  settingLabel: { fontSize: 12, fontWeight: "600" },
  settingHint: { fontSize: 10, marginTop: 2 },
});
