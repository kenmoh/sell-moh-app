import { Colors } from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";

interface QuotaIndicatorProps {
  used: number;
  limit: number | null | undefined;
  label: string;
}

/** "X / Y users" badge with an upgrade action when the cap is reached. */
export function QuotaIndicator({ used, limit, label }: QuotaIndicatorProps) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  if (limit == null) return null;
  const atCap = used >= limit;

  return (
    <View style={styles.row}>
      <Text style={[styles.text, { color: atCap ? colors.error : colors.textSecondary }]}>
        {used} / {limit} {label}
      </Text>
      {atCap && (
        <Pressable onPress={() => router.push("/(tabs)/(more)/billing")}>
          <Text style={[styles.link, { color: colors.buttonPrimary }]}>Upgrade plan</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Handle a 402 plan-limit response with the app's custom toast + upgrade action. */
export function useLimitErrorToast() {
  const toast = useToast();
  return (problem: string | undefined, fallback: string) => {
    const message = problem || fallback;
    toast.action("Plan limit reached", message, [
      {
        label: "Upgrade plan",
        onPress: () => router.push("/(tabs)/(more)/billing"),
        variant: "solid",
      },
    ], "warning");
  };
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontSize: 12 },
  link: { fontSize: 12, fontWeight: "600" },
});
