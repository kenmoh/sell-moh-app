import { fetchTenantRoles, updateEmployee } from "@/api/auth";
import { fetchTenantStores } from "@/api/store";
import AppBottomSheet from "@/components/bottom-sheet";
import { Button } from "@/components/button";
import Pill from "@/components/pill";
import AppTextInput from "@/components/text-input";
import { Colors } from "@/constants/theme";
import { useToast } from "@/hooks/use-toast";
import type { Employee } from "@/types/auth";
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
  storeId: z.string().nullable(),
});

type EmployeeField = keyof z.infer<typeof employeeSchema>;

type Props = {
  employee: Employee;
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
};

const rolesOf = (employee: Employee) =>
  employee.role
    .split(",")
    .map((role) => role.trim())
    .filter(Boolean);

/**
 * Edit an employee's profile, store, and role assignments.
 *
 * This is the tenant-facing counterpart to AddEmployeeSheet: the owner or a
 * manager with employees:update can correct a name or email without deleting
 * and recreating the account. Roles are sent as the full set because the
 * backend replaces assignments when the list is present.
 */
const EditEmployeeSheet = ({ employee, visible, onVisibleChange }: Props) => {
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(employee.full_name ?? "");
  const [email, setEmail] = useState(employee.email);
  const [phone, setPhone] = useState(employee.phone ?? "");
  const [roles, setRoles] = useState<string[]>(rolesOf(employee));
  const [storeId, setStoreId] = useState<string | null>(employee.store_id);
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

  const { mutate: saveEmployee, isPending } = useMutation({
    mutationFn: (data: {
      fullName: string;
      email: string;
      phone?: string;
      roles: string[];
      storeId: string | null;
    }) =>
      updateEmployee(employee.id, {
        full_name: data.fullName,
        email: data.email,
        phone: data.phone || null,
        roles: data.roles,
        store_id: data.storeId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      queryClient.invalidateQueries({
        queryKey: ["employee-roles", employee.id],
      });
      toast.success("Employee updated");
      onVisibleChange(false);
    },
    onError: (error: any) => {
      toast.error("Couldn't update employee", error.message);
    },
  });

  const toggleRole = (roleName: string) => {
    setRoles((prev) =>
      prev.includes(roleName)
        ? prev.filter((r) => r !== roleName)
        : [...prev, roleName],
    );
  };

  const handleSave = () => {
    const result = employeeSchema.safeParse({
      fullName,
      email,
      phone: phone || undefined,
      roles,
      storeId,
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
    saveEmployee(result.data);
  };

  return (
    <AppBottomSheet
      snapPoints={["75%", "95%"]}
      visible={visible}
      index={1}
      onVisibleChange={onVisibleChange}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Edit Employee</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Update {employee.full_name?.trim() || employee.email}&apos;s details
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Personal Info
          </Text>
          <AppTextInput
            placeholder="Full name"
            value={fullName}
            onChangeText={(value) => {
              setFullName(value);
              setErrors((current) => ({ ...current, fullName: undefined }));
            }}
            leftIcon="user"
            autoCapitalize="words"
          />
          {errors.fullName && (
            <Text style={styles.errorText}>{errors.fullName}</Text>
          )}
          <AppTextInput
            placeholder="Email address"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setErrors((current) => ({ ...current, email: undefined }));
            }}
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

        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            Roles
          </Text>

          {isLoadingRoles ? (
            <ActivityIndicator
              color={colors.buttonPrimary}
              style={{ padding: 20 }}
            />
          ) : (
            <View style={styles.roleRow}>
              {rolesData?.map((role) => (
                <Pill
                  key={role.id}
                  label={role.name}
                  active={roles.includes(role.name)}
                  onPress={() => toggleRole(role.name)}
                />
              ))}
            </View>
          )}
          {errors.roles && <Text style={styles.errorText}>{errors.roles}</Text>}
        </View>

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
              {storesData?.map((store) => (
                <Pill
                  key={store.id}
                  label={store.name}
                  active={storeId === store.id}
                  onPress={() => setStoreId(storeId === store.id ? null : store.id)}
                />
              ))}
            </View>
          )}
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            {storeId
              ? "Tap the selected store again to leave this employee unassigned."
              : "No store assigned. Tap a store to scope this employee to it."}
          </Text>
        </View>
      </ScrollView>

      <Button
        fullWidth
        leftIcon={(color) => <Lucide name="check" size={18} color={color} />}
        loading={isPending}
        onPress={handleSave}
        title="Save changes"
      />
    </AppBottomSheet>
  );
};

export default EditEmployeeSheet;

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
  hint: {
    fontSize: 11,
    lineHeight: 16,
  },
  errorText: {
    fontSize: 12,
    color: "#DC2626",
    marginTop: -4,
  },
});
