import { BASE_URL } from "@/api/client";

export type AppUpdateCheck = {
  update_available: boolean;
  mandatory: boolean;
  latest_version_name: string | null;
  latest_version_code: number | null;
  minimum_version_code: number | null;
  release_notes: string | null;
};

const REQUEST_TIMEOUT_MS = 5_000;

/**
 * Ask the backend what the active Android release is for this build.
 *
 * The endpoint is public, so this deliberately bypasses the authenticated API
 * client. A slow or failed request must never delay the app.
 */
export async function fetchAppUpdateCheck(versionCode: number): Promise<AppUpdateCheck> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${BASE_URL}/app/updates/check?platform=android&version_code=${versionCode}`,
      {
        signal: controller.signal,
        headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      },
    );
    if (!response.ok) {
      throw new Error(`Update check failed with ${response.status}`);
    }
    const body = (await response.json()) as { data?: AppUpdateCheck } & Partial<AppUpdateCheck>;
    const data = body.data ?? (body as AppUpdateCheck);
    if (typeof data.update_available !== "boolean") {
      throw new Error("Update check returned an unexpected body");
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
