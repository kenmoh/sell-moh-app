import * as Application from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as InAppUpdates from "expo-in-app-updates";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";

import { fetchAppUpdateCheck } from "@/api/app-updates";
import {
  clearForcedRelease,
  readForcedRelease,
  readLastCheckAt,
  readSnooze,
  readStoreRetryAfter,
  snoozeVersion,
  writeForcedRelease,
  writeLastCheckAt,
  writeStoreRetryAfter,
} from "@/lib/app-update-storage";

const DAY_MS = 24 * 60 * 60 * 1_000;
const HOUR_MS = 60 * 60 * 1_000;
const STARTUP_DELAY_MS = 1_200;

export type OptionalRelease = {
  version_name: string;
  version_code: number;
  release_notes: string | null;
};

export type ForcedRelease = OptionalRelease & {
  minimum_version_code: number;
};

type PlayUpdate = {
  storeVersion: number | null;
  updateInProgress: boolean;
};

/** The gate is Android only in this version, and never runs in dev or Expo Go. */
export function isUpdateGateSupported(): boolean {
  if (__DEV__) return false;
  if (Platform.OS !== "android") return false;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return false;
  if (Constants.appOwnership === "expo") return false;
  return true;
}

export function installedVersionCode(): number | null {
  const raw = Application.nativeBuildVersion;
  if (!raw) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isInteger(value) && value > 0 ? value : null;
}

async function checkPlayForUpdate(): Promise<PlayUpdate | null> {
  try {
    const info = await InAppUpdates.checkForUpdate();
    if (!info.updateAvailable && !info.updateInProgress) return null;
    const parsed = Number.parseInt(info.storeVersion ?? "", 10);
    return {
      storeVersion: Number.isInteger(parsed) && parsed > 0 ? parsed : null,
      updateInProgress: info.updateInProgress === true,
    };
  } catch {
    // Sideloaded and preview builds are not Play installs. Fail open.
    return null;
  }
}

export async function openPlayStoreListing(): Promise<void> {
  const packageName = Application.applicationId ?? "com.kenmoh.sellmoh";
  try {
    await Linking.openURL(
      `https://play.google.com/store/apps/details?id=${packageName}`,
    );
  } catch {
    // Nothing else to do if the device has no browser or Play Store.
  }
}

export function useAppUpdateGate() {
  const supported = isUpdateGateSupported();
  const [optionalRelease, setOptionalRelease] = useState<OptionalRelease | null>(null);
  const [forcedRelease, setForcedRelease] = useState<ForcedRelease | null>(null);
  const checkingRef = useRef(false);

  const clearBlock = useCallback(async () => {
    await clearForcedRelease();
    setForcedRelease(null);
  }, []);

  const check = useCallback(async () => {
    if (!supported || checkingRef.current) return;
    const versionCode = installedVersionCode();
    if (versionCode === null) return;

    const now = Date.now();
    const cached = await readForcedRelease();
    const cachedBlocks =
      cached !== null && versionCode < cached.minimum_version_code;

    if (cachedBlocks) {
      setForcedRelease(cached);
    } else if (cached) {
      await clearBlock();
    }

    const lastCheckAt = await readLastCheckAt();
    const cadence = cachedBlocks ? HOUR_MS : DAY_MS;
    if (now - lastCheckAt < cadence) return;

    if ((await readStoreRetryAfter()) > now) return;

    checkingRef.current = true;
    try {
      const result = await fetchAppUpdateCheck(versionCode);

      if (!result.update_available) {
        setOptionalRelease(null);
        await clearBlock();
        await writeLastCheckAt(Date.now());
        return;
      }

      if (result.mandatory) {
        const play = await checkPlayForUpdate();
        const minimum = result.minimum_version_code ?? Number.POSITIVE_INFINITY;
        const playCanSatisfy =
          play !== null &&
          (play.storeVersion !== null
            ? play.storeVersion >= minimum
            : play.updateInProgress);

        if (!playCanSatisfy) {
          // The backend knows about the release but Play has not offered this
          // device a build at or above the minimum yet. Do not block; retry.
          await writeStoreRetryAfter(Date.now() + HOUR_MS);
          return;
        }

        const forced: ForcedRelease = {
          version_name: result.latest_version_name ?? "",
          version_code: result.latest_version_code ?? 0,
          minimum_version_code: result.minimum_version_code ?? minimum,
          release_notes: result.release_notes,
        };
        await writeForcedRelease(forced);
        setForcedRelease(forced);
        setOptionalRelease(null);
        await writeLastCheckAt(Date.now());
        return;
      }

      await clearBlock();
      await writeLastCheckAt(Date.now());
      setOptionalRelease(null);

      const latest = result.latest_version_code;
      if (latest === null) return;
      const play = await checkPlayForUpdate();
      const playCanSatisfy =
        play !== null &&
        (play.storeVersion !== null ? play.storeVersion >= latest : play.updateInProgress);
      if (!playCanSatisfy) return;

      const snooze = await readSnooze();
      if (snooze.until > Date.now() && snooze.versionCode === latest) return;

      setOptionalRelease({
        version_name: result.latest_version_name ?? "",
        version_code: latest,
        release_notes: result.release_notes,
      });
    } catch {
      // Fail open. A cached forced release, already checked against the
      // installed build above, is the only state that keeps blocking.
    } finally {
      checkingRef.current = false;
    }
  }, [clearBlock, supported]);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;

    const hydrate = async () => {
      const cached = await readForcedRelease();
      const versionCode = installedVersionCode();
      if (!cancelled && cached && versionCode !== null && versionCode < cached.minimum_version_code) {
        setForcedRelease(cached);
      } else if (cached) {
        await clearBlock();
      }
    };
    void hydrate();

    const timer = setTimeout(() => {
      void check();
    }, STARTUP_DELAY_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [check, clearBlock, supported]);

  const dismissOptional = useCallback(async () => {
    if (!optionalRelease) return;
    await snoozeVersion(optionalRelease.version_code, Date.now() + DAY_MS);
    setOptionalRelease(null);
  }, [optionalRelease]);

  const startOptionalUpdate = useCallback(async () => {
    if (!optionalRelease) return;
    await snoozeVersion(optionalRelease.version_code, Date.now() + DAY_MS);
    setOptionalRelease(null);
    try {
      const started = await InAppUpdates.startUpdate(false);
      if (!started) await openPlayStoreListing();
    } catch {
      await openPlayStoreListing();
    }
  }, [optionalRelease]);

  const startForcedUpdate = useCallback(async (): Promise<boolean> => {
    try {
      return await InAppUpdates.startUpdate(true);
    } catch {
      return false;
    }
  }, []);

  return {
    optionalRelease,
    forcedRelease,
    dismissOptional,
    startOptionalUpdate,
    startForcedUpdate,
  };
}
