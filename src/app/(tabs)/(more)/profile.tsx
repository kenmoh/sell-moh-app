import { deleteAccount, getPinStatus, setSupervisorPin } from "@/api/auth";
import {
  fetchBusinessSettings,
  updateBusinessSettings,
  uploadBusinessLogo,
} from "@/api/business";
import AppBottomSheet from "@/components/bottom-sheet";
import { Button } from "@/components/button";
import { Colors } from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/ctx";
import { currencyCode } from "@/lib/currency";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ProfileScreen = () => {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const { user, signOut } = useSession();
  const canManageBusiness = user?.permissions?.includes("sync:manage") ?? false;
  const queryClient = useQueryClient();
  const toast = useToast();

  const [pinSheetVisible, setPinSheetVisible] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");

  const [bizSheetVisible, setBizSheetVisible] = useState(false);
  const [bizName, setBizName] = useState("");
  const [bizPhone, setBizPhone] = useState("");
  const [bizAddress, setBizAddress] = useState("");
  const [bizCurrency, setBizCurrency] = useState("");

  const [deleteSheetVisible, setDeleteSheetVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [needDeletePassword, setNeedDeletePassword] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      await deleteAccount(deletePassword.trim() || undefined);
      toast.success(
        "Account deleted",
        "Your business and all its data have been removed",
      );
      setDeleteSheetVisible(false);
      await signOut();
      router.replace("/(auth)/sign-in");
    } catch (e: any) {
      if (e?.code === "password_required") {
        setNeedDeletePassword(true);
        toast.error(
          "Confirm with password",
          e?.message || "Enter your password to confirm",
        );
      } else {
        toast.error("Error", e?.message || "Failed to delete account");
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const { data: pinData, error: pinError } = useQuery({
    queryKey: ["pin-status"],
    queryFn: getPinStatus,
  });

  const { data: bizData } = useQuery({
    queryKey: ["business-settings"],
    queryFn: fetchBusinessSettings,
  });

  const { mutate: savePin, isPending: isSavingPin } = useMutation({
    mutationFn: (pin: string) => setSupervisorPin(pin),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pin-status"] });
      setPinSheetVisible(false);
      setPinInput("");
      setPinConfirm("");
      toast.success("Success", "Supervisor PIN updated");
    },
    onError: (e: any) => {
      toast.error("Error", e?.message || "Failed to set PIN");
    },
  });

  const { mutate: saveBiz, isPending: isSavingBiz } = useMutation({
    mutationFn: () =>
      updateBusinessSettings({
        name: bizName.trim() || undefined,
        phone: bizPhone.trim() || undefined,
        address: bizAddress.trim() || undefined,
        currency: currencyCode(bizCurrency),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business-settings"] });
      setBizSheetVisible(false);
      toast.success("Success", "Business profile updated");
    },
    onError: (e: any) => {
      toast.error("Error", e?.message || "Failed to update business profile");
    },
  });

  const initials =
    user?.full_name
      ?.split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "??";

  // Captured once per mount: computing it fresh on every render would make
  // the countdown jitter, and the rule forbids Date.now in render.
  const [nowTs] = useState(() => Date.now());
  const daysUntilExpiry = pinData?.expires_at
    ? Math.max(
        0,
        Math.ceil(
          (new Date(pinData.expires_at).getTime() - nowTs) /
            (1000 * 60 * 60 * 24),
        ),
      )
    : null;

  const handleSavePin = () => {
    if (pinInput.length < 4) {
      toast.warning("Invalid PIN", "PIN must be 4-6 digits");
      return;
    }
    if (pinInput !== pinConfirm) {
      toast.warning("Mismatch", "PINs do not match");
      return;
    }
    savePin(pinInput);
  };

  const openBizSheet = () => {
    setBizName(bizData?.name || "");
    setBizPhone(bizData?.phone || "");
    setBizAddress(bizData?.address || "");
    setBizCurrency(bizData?.currency || "NGN");
    setBizSheetVisible(true);
  };

  const { mutate: uploadLogo, isPending: isUploadingLogo } = useMutation({
    mutationFn: (uri: string) => uploadBusinessLogo(uri),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business-settings"] });
      toast.success("Success", "Logo updated");
    },
    onError: (e: any) => {
      toast.error("Error", e?.message || "Failed to upload logo");
    },
  });

  const handlePickLogo = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      toast.warning("Permission needed", "Please grant photo library access");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      uploadLogo(result.assets[0].uri);
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 10,
      }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingBottom: insets.bottom + 20,
          gap: 16,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Avatar + Name */}
        <View
          style={[
            styles.avatarSection,
            { alignItems: "center", flexDirection: "row" },
          ]}
        >
          <View
            style={[styles.avatar, { backgroundColor: colors.buttonPrimary }]}
          >
            {user?.avatar_url ? (
              <Text style={styles.avatarText}>{initials}</Text>
            ) : (
              <Text style={styles.avatarText}>{initials}</Text>
            )}
          </View>
          <View>
            <Text style={[styles.name, { color: colors.text }]}>
              {user?.full_name || "Unknown User"}
            </Text>
            <View
              style={[
                styles.roleBadge,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <Text style={[styles.roleText, { color: colors.textSecondary }]}>
                {user?.role?.replace("_", " ")?.toUpperCase() || "USER"}
              </Text>
            </View>
          </View>
        </View>

        {/* Account Info */}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            ACCOUNT
          </Text>
          <InfoRow
            icon="mail"
            label="Email"
            value={user?.email}
            colors={colors}
          />
          <InfoRow
            icon="shield"
            label="Status"
            value={user?.status}
            colors={colors}
          />
          <InfoRow
            icon="clock"
            label="Last Login"
            value={
              user?.last_login_at
                ? formatRelativeTime(user.last_login_at)
                : "Never"
            }
            colors={colors}
          />
          <InfoRow
            icon="shopping-cart"
            label="Auto-Create Cart"
            value={user?.auto_create_cart ? "Enabled" : "Disabled"}
            colors={colors}
          />
        </View>

        {/* Business Settings */}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            BUSINESS
          </Text>

          <Pressable
            onPress={handlePickLogo}
            disabled={!canManageBusiness}
            style={styles.logoRow}
          >
            {bizData?.logo_url ? (
              <Image
                source={{ uri: bizData.logo_url }}
                style={styles.logoImage}
              />
            ) : (
              <View
                style={[
                  styles.logoPlaceholder,
                  { backgroundColor: colors.backgroundElement },
                ]}
              >
                {isUploadingLogo ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.textSecondary}
                  />
                ) : (
                  <Lucide
                    name="image-plus"
                    size={24}
                    color={colors.textSecondary}
                  />
                )}
              </View>
            )}
            <View>
              <Text style={[styles.pinLabel, { color: colors.text }]}>
                Business Logo
              </Text>
              <Text style={[styles.pinStatus, { color: colors.textSecondary }]}>
                {isUploadingLogo
                  ? "Uploading..."
                  : canManageBusiness
                    ? "Tap to change"
                    : "View only"}
              </Text>
            </View>
            <Lucide name="chevron-right" size={20} color="#aaa" />
          </Pressable>

          <InfoRow
            icon="building-2"
            label="Name"
            value={bizData?.name}
            colors={colors}
          />
          <InfoRow
            icon="phone"
            label="Phone"
            value={bizData?.phone}
            colors={colors}
          />
          <InfoRow
            icon="map-pin"
            label="Address"
            value={bizData?.address}
            colors={colors}
          />
          <InfoRow
            icon="coins"
            label="Currency"
            value={bizData?.currency || "NGN"}
            colors={colors}
          />

          {canManageBusiness ? (
            <Pressable onPress={openBizSheet} style={styles.pinRow}>
              <View style={styles.pinRowLeft}>
                <Lucide name="pencil" size={16} color="#aaa" />
                <Text
                  style={[styles.pinLabel, { color: colors.buttonPrimary }]}
                >
                  Edit Business Details
                </Text>
              </View>
              <Lucide name="chevron-right" size={20} color="#aaa" />
            </Pressable>
          ) : (
            <View style={styles.pinRow}>
              <View style={styles.pinRowLeft}>
                <Lucide name="lock" size={16} color="#aaa" />
                <Text
                  style={[
                    styles.pinStatus,
                    { color: colors.textSecondary, flex: 1 },
                  ]}
                >
                  Only owners and permitted users can edit
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Security */}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            SECURITY
          </Text>

          <Pressable
            onPress={() => {
              setPinInput("");
              setPinConfirm("");
              setPinSheetVisible(true);
            }}
            style={styles.pinRow}
          >
            <View style={styles.pinRowLeft}>
              <Lucide name="key-round" size={18} color="#aaa" />
              <View>
                <Text style={[styles.pinLabel, { color: colors.text }]}>
                  Supervisor PIN
                </Text>
                <Text
                  style={[
                    styles.pinStatus,
                    { color: pinError ? "#e74c3c" : colors.textSecondary },
                  ]}
                >
                  {pinError
                    ? "Unable to load"
                    : pinData?.has_pin
                      ? daysUntilExpiry !== null
                        ? `Set — expires in ${daysUntilExpiry} days`
                        : "Set"
                      : "Not set"}
                </Text>
              </View>
            </View>
            <Lucide name="chevron-right" size={20} color="#aaa" />
          </Pressable>

          <Pressable
            onPress={() => router.push("/(tabs)/(more)/change-password")}
            style={styles.pinRow}
          >
            <View style={styles.pinRowLeft}>
              <Lucide name="lock" size={18} color="#aaa" />
              <Text style={[styles.pinLabel, { color: colors.text }]}>
                Change Password
              </Text>
            </View>
            <Lucide name="chevron-right" size={20} color="#aaa" />
          </Pressable>
        </View>

        {/* Danger Zone — owners only */}
        {canManageBusiness ? (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              DANGER ZONE
            </Text>

            <Pressable
              onPress={() => {
                setDeletePassword("");
                setNeedDeletePassword(false);
                setDeleteSheetVisible(true);
              }}
              style={styles.pinRow}
            >
              <View style={styles.pinRowLeft}>
                <Lucide name="trash-2" size={18} color="#ef4444" />
                <Text style={[styles.pinLabel, { color: "#ef4444" }]}>
                  Delete Account
                </Text>
              </View>
              <Lucide name="chevron-right" size={20} color="#ef4444" />
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      {/* PIN Sheet */}
      <AppBottomSheet
        visible={pinSheetVisible}
        onVisibleChange={setPinSheetVisible}
        snapPoints={["70%", "85%"]}
        index={0}
      >
        <Text style={[styles.sheetTitle, { color: colors.text }]}>
          {pinData?.has_pin ? "Update Supervisor PIN" : "Set Supervisor PIN"}
        </Text>
        <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
          4-6 digit PIN used for voiding cart items
        </Text>

        <View style={{ gap: 12, marginTop: 16 }}>
          <TextInput
            style={[
              styles.pinInput,
              { color: colors.text, borderColor: colors.backgroundElement },
            ]}
            placeholder="Enter PIN"
            placeholderTextColor={colors.textSecondary}
            value={pinInput}
            onChangeText={setPinInput}
            keyboardType="number-pad"
            maxLength={6}
            secureTextEntry
            autoFocus
          />
          <TextInput
            style={[
              styles.pinInput,
              { color: colors.text, borderColor: colors.backgroundElement },
            ]}
            placeholder="Confirm PIN"
            placeholderTextColor={colors.textSecondary}
            value={pinConfirm}
            onChangeText={setPinConfirm}
            keyboardType="number-pad"
            maxLength={6}
            secureTextEntry
          />

          <Button
            disabled={!pinInput.trim() || !pinConfirm.trim()}
            fullWidth
            loading={isSavingPin}
            onPress={handleSavePin}
            style={{ marginTop: 4 }}
            title="Save PIN"
          />
        </View>
      </AppBottomSheet>

      {/* Business Settings Sheet */}
      <AppBottomSheet
        visible={bizSheetVisible}
        onVisibleChange={setBizSheetVisible}
        snapPoints={["60%", "75"]}
        index={0}
      >
        <Text style={[styles.sheetTitle, { color: colors.text }]}>
          Business Details
        </Text>
        <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
          Update your business name, phone, and address
        </Text>

        <View style={{ gap: 12, marginTop: 16 }}>
          <TextInput
            style={[
              styles.bizInput,
              { color: colors.text, borderColor: colors.backgroundElement },
            ]}
            placeholder="Business Name"
            placeholderTextColor={colors.textSecondary}
            value={bizName}
            onChangeText={setBizName}
          />
          <TextInput
            style={[
              styles.bizInput,
              { color: colors.text, borderColor: colors.backgroundElement },
            ]}
            placeholder="Phone Number"
            placeholderTextColor={colors.textSecondary}
            value={bizPhone}
            onChangeText={setBizPhone}
            keyboardType="phone-pad"
          />
          <TextInput
            style={[
              styles.bizInput,
              { color: colors.text, borderColor: colors.backgroundElement },
            ]}
            placeholder="Business Address"
            placeholderTextColor={colors.textSecondary}
            value={bizAddress}
            onChangeText={setBizAddress}
          />
          <TextInput
            style={[
              styles.bizInput,
              { color: colors.text, borderColor: colors.backgroundElement },
            ]}
            placeholder="Currency code (e.g. NGN, GHS, USD)"
            placeholderTextColor={colors.textSecondary}
            value={bizCurrency}
            onChangeText={setBizCurrency}
            autoCapitalize="characters"
          />

          <Button
            fullWidth
            loading={isSavingBiz}
            onPress={() => saveBiz()}
            style={{ marginTop: 4 }}
            title="Save Changes"
          />
        </View>
      </AppBottomSheet>

      {/* Delete Account Sheet */}
      <AppBottomSheet
        visible={deleteSheetVisible}
        onVisibleChange={setDeleteSheetVisible}
        snapPoints={["55%"]}
        index={0}
      >
        <Text style={[styles.sheetTitle, { color: colors.text }]}>
          Delete Account
        </Text>
        <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
          This permanently deletes your business, every store, product, sale,
          and record. It cannot be undone.
        </Text>

        <View style={{ gap: 12, marginTop: 16 }}>
          {needDeletePassword ? (
            <TextInput
              style={[
                styles.pinInput,
                { color: colors.text, borderColor: colors.backgroundElement },
              ]}
              placeholder="Your password"
              placeholderTextColor={colors.textSecondary}
              value={deletePassword}
              onChangeText={(t) => setDeletePassword(t)}
              secureTextEntry
              autoFocus
            />
          ) : null}

          <Button
            fullWidth
            variant="danger"
            loading={isDeleting}
            onPress={handleDeleteAccount}
            style={{ marginTop: 4 }}
            title="Confirm Deletion"
          />
        </View>
      </AppBottomSheet>
    </View>
  );
};

const InfoRow = ({
  icon,
  label,
  value,
  colors,
}: {
  icon: string;
  label: string;
  value?: string | null;
  colors: any;
}) => (
  <View style={styles.infoRow}>
    <View style={styles.infoRowLeft}>
      <Lucide name={icon as any} size={16} color="#aaa" />
      <Text style={[styles.infoLabel, { color: colors.text }]}>{label}</Text>
    </View>
    <Text style={[styles.infoValue, { color: colors.textSecondary }]}>
      {value || "—"}
    </Text>
  </View>
);

const formatRelativeTime = (iso: string) => {
  try {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  } catch {
    return "—";
  }
};

export default ProfileScreen;

const styles = StyleSheet.create({
  avatarSection: { paddingTop: 16, gap: 8 },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 28, fontWeight: "700" },
  name: { fontSize: 20, fontWeight: "700" },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logoImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  logoPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  roleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  roleText: { fontSize: 11, fontWeight: "600", letterSpacing: 0.5 },
  card: {
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 30,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  infoRowLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  infoLabel: { fontSize: 14 },
  infoValue: { fontSize: 13 },
  pinRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pinRowLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  pinLabel: { fontSize: 14 },
  pinStatus: { fontSize: 12, marginTop: 2 },
  sheetTitle: { fontSize: 18, fontWeight: "700" },
  sheetSubtitle: { fontSize: 13, marginTop: 4 },
  pinInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    letterSpacing: 4,
    textAlign: "center",
  },
  bizInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  saveBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  saveBtnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
});
