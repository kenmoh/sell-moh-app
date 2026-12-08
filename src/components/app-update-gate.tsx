import { Lucide } from "@react-native-vector-icons/lucide";
import { useEffect, useState, type ReactNode } from "react";
import {
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { useTheme } from "@/hooks/use-theme";
import { useOnboarding } from "@/lib/onboarding-context";
import {
  installedVersionCode,
  openPlayStoreListing,
  useAppUpdateGate,
} from "@/lib/use-app-update";

export function AppUpdateGate({ children }: { children: ReactNode }) {
  const colors = useTheme();
  const insets = useSafeAreaInsets();
  const { seen } = useOnboarding();
  const {
    optionalRelease,
    forcedRelease,
    dismissOptional,
    startOptionalUpdate,
    startForcedUpdate,
  } = useAppUpdateGate();

  const [starting, setStarting] = useState(false);
  const [forcedError, setForcedError] = useState(false);
  const installed = installedVersionCode();
  const blocking =
    forcedRelease !== null &&
    installed !== null &&
    installed < forcedRelease.minimum_version_code;

  useEffect(() => {
    if (!blocking) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => subscription.remove();
  }, [blocking]);

  async function updateNow() {
    setStarting(true);
    setForcedError(false);
    const started = await startForcedUpdate();
    setStarting(false);
    if (!started) setForcedError(true);
  }

  if (blocking && forcedRelease) {
    return (
      <View
        style={[
          styles.blocker,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + 24,
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <ScrollView
          contentContainerStyle={styles.blockerContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.blockerIcon, { backgroundColor: "rgba(94,51,203,0.12)" }]}>
            <Lucide name="download" size={34} color={colors.buttonPrimary} />
          </View>
          <Text style={[styles.blockerTitle, { color: colors.text }]}>Update required</Text>
          <Text style={[styles.blockerBody, { color: colors.textSecondary }]}>
            This version of StoreFlow is no longer supported. Install build{" "}
            {forcedRelease.minimum_version_code} or newer from Google Play to keep using the
            app.
          </Text>

          {forcedError ? (
            <Text style={styles.blockerError}>
              Google Play could not start the update. Open the Play Store to install it.
            </Text>
          ) : null}

          <View style={styles.blockerActions}>
            <Button
              title="Update now"
              onPress={updateNow}
              loading={starting}
              loadingTitle="Opening Google Play…"
              fullWidth
            />
            <Button
              title="Open Play Store"
              variant="outline"
              onPress={() => {
                void openPlayStoreListing();
              }}
              fullWidth
            />
          </View>

          <Text style={[styles.blockerFooter, { color: colors.placeholder }]}>
            You are on build {installed ?? "unknown"}.
          </Text>
        </ScrollView>
      </View>
    );
  }

  const showOptional = optionalRelease !== null && seen;

  return (
    <>
      {children}
      <Modal
        visible={showOptional}
        transparent
        animationType="fade"
        onRequestClose={() => {
          void dismissOptional();
        }}
      >
        <Pressable
          style={styles.overlay}
          onPress={() => {
            void dismissOptional();
          }}
        >
          <Pressable
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.backgroundSelected,
              },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.cardHeader}>
              <View
                style={[styles.iconCircle, { backgroundColor: "rgba(94,51,203,0.12)" }]}
              >
                <Lucide name="download" size={20} color={colors.buttonPrimary} />
              </View>
              <View style={styles.headerText}>
                <Text style={[styles.title, { color: colors.text }]}>Update available</Text>
                {optionalRelease?.version_name ? (
                  <Text style={[styles.version, { color: colors.textSecondary }]}>
                    Version {optionalRelease.version_name}
                  </Text>
                ) : null}
              </View>
            </View>

            {optionalRelease?.release_notes ? (
              <ScrollView style={styles.notesScroll} nestedScrollEnabled>
                <Text style={[styles.notes, { color: colors.textSecondary }]}>
                  {optionalRelease.release_notes}
                </Text>
              </ScrollView>
            ) : (
              <Text style={[styles.notes, { color: colors.textSecondary }]}>
                A newer StoreFlow build is ready. Update now to get the latest fixes.
              </Text>
            )}

            <View style={styles.actions}>
              <Button
                title="Later"
                variant="outline"
                onPress={() => {
                  void dismissOptional();
                }}
                style={styles.actionButton}
              />
              <Button
                title="Update now"
                onPress={() => {
                  void startOptionalUpdate();
                }}
                style={styles.actionButton}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  blocker: {
    flex: 1,
    paddingHorizontal: 28,
  },
  blockerContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    maxWidth: 420,
    width: "100%",
    alignSelf: "center",
  },
  blockerIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  blockerTitle: {
    fontSize: 26,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 12,
  },
  blockerBody: {
    fontSize: 15,
    lineHeight: 23,
    textAlign: "center",
    marginBottom: 24,
  },
  blockerError: {
    color: "#ef4444",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 16,
  },
  blockerActions: {
    gap: 12,
    width: "100%",
  },
  blockerFooter: {
    fontSize: 12,
    marginTop: 24,
    textAlign: "center",
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  card: {
    borderRadius: 16,
    padding: 20,
    width: "100%",
    maxWidth: 380,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  headerText: {
    flex: 1,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: "600",
  },
  version: {
    fontSize: 13,
    marginTop: 2,
  },
  notesScroll: {
    maxHeight: 190,
  },
  notes: {
    fontSize: 14,
    lineHeight: 21,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
  },
  actionButton: {
    flex: 1,
  },
});
