import { createEmployee, fetchTenantRoles } from "@/api/auth";
import { useLimitErrorToast } from "@/components/quota-indicator";
import { fetchTenantStores } from "@/api/store";
import AppBottomSheet from "@/components/bottom-sheet";
import { Button } from "@/components/button";
import Pill from "@/components/pill";
import AppTextInput from "@/components/text-input";
import { Colors } from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import { CreateEmployee } from "@/types/auth";
import { Lucide } from "@react-native-vector-icons/lucide";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { z } from "zod";

const employeeSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required"),
  email: z.string().trim().email("Enter a valid email"),
  phone: z.string().optional(),
  roles: z.array(z.string()).min(1, "Select at least one role"),
  storeId: z.string().min(1, "Select a store"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type EmployeeField = keyof z.infer<typeof employeeSchema>;

type Props = {
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
};

const AddEmployeeSheet = ({ visible, onVisibleChange }: Props) => {
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [storeId, setStoreId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<EmployeeField, string>>>(
    {},
  );

  const { data: rolesData, isLoading: isLoadingRoles } = useQuery({
    queryKey: ["roles"],
    queryFn: fetchTenantRoles,
    enabled: visible,
  });

  const { data: storesData, isLoading: isLoadingStores } = useQuery({
    queryKey: ["stores"],
    queryFn: fetchTenantStores,
    enabled: visible,
  });

  const toast = useToast();
  const limitError = useLimitErrorToast();

  const { mutate: createEmployeeMutation, isPending } = useMutation({
    mutationFn: (data: CreateEmployee) => createEmployee(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["billing-limits"] });
      onVisibleChange(false);
      reset();
    },
    onError: (error: any) => {
      if (error?.status === 402 || /limit reached/i.test(error?.message ?? "")) {
        limitError(error.message, "User limit reached");
      } else {
        toast.error("Couldn't create employee", error.message);
      }
    },
  });

  const reset = () => {
    setFullName("");
    setEmail("");
    setPhone("");
    setRoles([]);
    setPassword("");
    setStoreId(null);
    setShowPassword(false);
    setErrors({});
  };

  const toggleRole = (roleName: string) => {
    setRoles((prev) =>
      prev.includes(roleName) ? prev.filter((r) => r !== roleName) : [...prev, roleName],
    );
  };

  const handleCreate = () => {
    const result = employeeSchema.safeParse({
      fullName,
      email,
      phone: phone || undefined,
      roles,
      storeId: storeId || "",
      password,
    });

    if (!result.success) {
      const fieldErrors: Partial<Record<EmployeeField, string>> = {};
      result.error.issues.forEach((issue) => {
        const field = issue.path[0] as EmployeeField;
        fieldErrors[field] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    createEmployeeMutation({
      full_name: result.data.fullName,
      email: result.data.email,
      phone: result.data.phone || null,
      roles: result.data.roles,
      password: result.data.password,
      store_id: result.data.storeId,
    });
  };

  const canSubmit = Object.keys(errors).length === 0 && !isPending;

  return (
    <AppBottomSheet
      snapPoints={["75%", "95%"]}
      visible={visible}
      index={1}
      onVisibleChange={onVisibleChange}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Add Employee</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Invite a new team member
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Personal Info */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Personal Info
          </Text>
          <AppTextInput
            placeholder="Full name"
            value={fullName}
            onChangeText={setFullName}
            leftIcon="user"
            autoCapitalize="words"
          />
          {errors.fullName && (
            <Text style={styles.errorText}>{errors.fullName}</Text>
          )}
          <AppTextInput
            placeholder="Email address"
            value={email}
            onChangeText={setEmail}
            leftIcon="mail"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          {errors.email && <Text style={styles.errorText}>{errors.email}</Text>}
          <AppTextInput
            placeholder="Phone (optional)"
            value={phone}
            onChangeText={setPhone}
            leftIcon="phone"
            keyboardType="phone-pad"
          />
        </View>

        {/* Role */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Role
          </Text>

          {isLoadingRoles ? (
            <ActivityIndicator
              color={colors.buttonPrimary}
              style={{ padding: 20 }}
            />
          ) : (
            <View style={styles.roleRow}>
              {rolesData?.map((r) => (
                <Pill
                  key={r.id}
                  label={r.name}
                  active={roles.includes(r.name)}
                  onPress={() => toggleRole(r.name)}
                />
              ))}
            </View>
          )}
          {errors.roles && <Text style={styles.errorText}>{errors.roles}</Text>}
        </View>

        {/* Store */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Store
          </Text>

          {isLoadingStores ? (
            <ActivityIndicator
              color={colors.buttonPrimary}
              style={{ padding: 20 }}
            />
          ) : (
            <View style={styles.roleRow}>
              {storesData?.map((s) => (
                <Pill
                  key={s.id}
                  label={s.name}
                  active={storeId === s.id}
                  onPress={() => setStoreId(storeId === s.id ? null : s.id)}
                />
              ))}
            </View>
          )}
          {errors.storeId && (
            <Text style={styles.errorText}>{errors.storeId}</Text>
          )}
        </View>
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Security
          </Text>
          <AppTextInput
            placeholder="Temporary password"
            value={password}
            onChangeText={setPassword}
            leftIcon="lock"
            secureTextEntry={!showPassword}
            rightIcon={showPassword ? "eye-off" : "eye"}
            onRightIconPress={() => setShowPassword(!showPassword)}
          />
          {errors.password && (
            <Text style={styles.errorText}>{errors.password}</Text>
          )}
        </View>
      </ScrollView>

      <Button
        disabled={!canSubmit}
        fullWidth
        leftIcon={(color) => <Lucide name="user-plus" size={18} color={color} />}
        loading={isPending}
        onPress={handleCreate}
        title="Add Employee"
      />
    </AppBottomSheet>
  );
};

export default AddEmployeeSheet;

const styles = StyleSheet.create({
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
  },
  content: {
    paddingBottom: 16,
  },
  section: {
    gap: 10,
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  roleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  errorText: {
    fontSize: 12,
    color: "#DC2626",
    marginTop: -4,
  },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 50,
    paddingVertical: 16,
  },
  createBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});
