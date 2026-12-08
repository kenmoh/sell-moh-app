/** Small persisted state for the in app update gate. */

import Storage from "expo-sqlite/kv-store";

const KEYS = {
  lastCheckAt: "app_update.last_check_at",
  snoozedUntil: "app_update.snoozed_until",
  snoozedVersionCode: "app_update.snoozed_version_code",
  forcedRelease: "app_update.forced_release",
  storeRetryAfter: "app_update.store_retry_after",
} as const;

export type CachedForcedRelease = {
  version_name: string;
  version_code: number;
  minimum_version_code: number;
  release_notes: string | null;
};

async function readNumber(key: string): Promise<number> {
  const raw = await Storage.getItemAsync(key);
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

export function readLastCheckAt(): Promise<number> {
  return readNumber(KEYS.lastCheckAt);
}

export function writeLastCheckAt(value: number): Promise<void> {
  return Storage.setItemAsync(KEYS.lastCheckAt, String(value));
}

export function readStoreRetryAfter(): Promise<number> {
  return readNumber(KEYS.storeRetryAfter);
}

export function writeStoreRetryAfter(value: number): Promise<void> {
  return Storage.setItemAsync(KEYS.storeRetryAfter, String(value));
}

export async function readSnooze(): Promise<{
  until: number;
  versionCode: number;
}> {
  const [until, versionCode] = await Promise.all([
    readNumber(KEYS.snoozedUntil),
    readNumber(KEYS.snoozedVersionCode),
  ]);
  return { until, versionCode };
}

export async function snoozeVersion(versionCode: number, until: number): Promise<void> {
  await Promise.all([
    Storage.setItemAsync(KEYS.snoozedUntil, String(until)),
    Storage.setItemAsync(KEYS.snoozedVersionCode, String(versionCode)),
  ]);
}

function isCachedForcedRelease(value: unknown): value is CachedForcedRelease {
  if (!value || typeof value !== "object") return false;
  const release = value as Record<string, unknown>;
  return (
    typeof release.version_name === "string" &&
    Number.isInteger(release.version_code) &&
    Number.isInteger(release.minimum_version_code)
  );
}

export async function readForcedRelease(): Promise<CachedForcedRelease | null> {
  const raw = await Storage.getItemAsync(KEYS.forcedRelease);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isCachedForcedRelease(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeForcedRelease(release: CachedForcedRelease): Promise<void> {
  return Storage.setItemAsync(KEYS.forcedRelease, JSON.stringify(release));
}

export async function clearForcedRelease(): Promise<void> {
  await Storage.removeItemAsync(KEYS.forcedRelease);
}
