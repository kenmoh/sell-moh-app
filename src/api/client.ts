import { ApiResponse, create } from "apisauce";
import type { AxiosRequestConfig } from "axios";
import { fetch as expoFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export const BASE_URL = "https://storeflowapi.servi-pal.com/api/v1";

export const apiClient = create({
  baseURL: BASE_URL,
  headers: { "ngrok-skip-browser-warning": "true" },
});

const SESSION_KEY = "session";

let isRefreshing = false;
let failedQueue: {
  resolve: (token: string) => void;
  reject: (error: any) => void;
}[] = [];

const processQueue = (error: any, token: string | null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token!);
    }
  });
  failedQueue = [];
};

export async function getSessionData(): Promise<{
  accessToken: string;
  refreshToken: string;
} | null> {
  try {
    let raw: string | null;
    if (Platform.OS === "web") {
      raw = localStorage.getItem(SESSION_KEY);
    } else {
      raw = await SecureStore.getItemAsync(SESSION_KEY);
    }
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function storeSessionData(accessToken: string, refreshToken: string) {
  const data = JSON.stringify({ accessToken, refreshToken });
  if (Platform.OS === "web") {
    localStorage.setItem(SESSION_KEY, data);
  } else {
    await SecureStore.setItemAsync(SESSION_KEY, data);
  }
}

async function clearSession() {
  if (Platform.OS === "web") {
    localStorage.removeItem(SESSION_KEY);
  } else {
    await SecureStore.deleteItemAsync(SESSION_KEY);
  }
}

let onLogout: (() => void) | null = null;
let streamRefreshPromise: Promise<string | null> | null = null;

export function setLogoutHandler(handler: () => void) {
  onLogout = handler;
}

async function refreshSessionForStream(refreshToken: string): Promise<string | null> {
  if (!streamRefreshPromise) {
    streamRefreshPromise = (async () => {
      try {
        const response = await expoFetch(`${BASE_URL}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!response.ok) return null;

        const body = await response.json();
        const tokens = body?.data?.tokens;
        if (!tokens?.access_token || !tokens?.refresh_token) return null;

        await storeSessionData(tokens.access_token, tokens.refresh_token);
        return tokens.access_token as string;
      } catch {
        return null;
      }
    })().finally(() => {
      streamRefreshPromise = null;
    });
  }

  return streamRefreshPromise;
}

export async function fetchWithSession(path: string, init: RequestInit) {
  const session = await getSessionData();
  const send = (accessToken?: string) => {
    const headers = new Headers(init.headers);
    headers.set("ngrok-skip-browser-warning", "true");
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    return expoFetch(`${BASE_URL}${path}`, { ...init, headers });
  };

  let response = await send(session?.accessToken);
  if (response.status !== 401 || !session?.refreshToken) return response;

  const accessToken = await refreshSessionForStream(session.refreshToken);
  if (!accessToken) {
    await clearSession();
    onLogout?.();
    return response;
  }

  response = await send(accessToken);
  if (response.status === 401) {
    await clearSession();
    onLogout?.();
  }
  return response;
}

apiClient.addAsyncRequestTransform(async (request) => {
  const session = await getSessionData();
  if (session?.accessToken) {
    request.headers!["Authorization"] = `Bearer ${session.accessToken}`;
  }
});

apiClient.addMonitor((response) => {
  if (response.status === 401) {
    const originalRequest = response.config as AxiosRequestConfig & {
      _retry?: boolean;
    };

    if (originalRequest._retry) {
      clearSession();
      onLogout?.();
      return response;
    }

    if (isRefreshing) {
      return new Promise<ApiResponse<any>>((resolve, reject) => {
        failedQueue.push({
          resolve: (token: string) => {
            if (originalRequest.headers) {
              originalRequest.headers["Authorization"] = `Bearer ${token}`;
            }
            resolve(apiClient! as any);
          },
          reject: (err: any) => reject(err),
        });
      }) as any;
    }

    originalRequest._retry = true;
    isRefreshing = true;

    let settleRefresh: (value: ApiResponse<any>) => void = () => {};
    let rejectRefresh: (err: any) => void = () => {};
    const refreshPromise = new Promise<ApiResponse<any>>((resolve, reject) => {
      settleRefresh = resolve;
      rejectRefresh = reject;
    });

    getSessionData()
      .then((session) => {
        if (!session?.refreshToken) {
          throw new Error("No refresh token");
        }
        return apiClient.post<{
          data: { tokens: { access_token: string; refresh_token: string } };
        }>("/auth/refresh", { refresh_token: session.refreshToken });
      })
      .then(async (res) => {
        if (!res.ok || !res.data?.data?.tokens) {
          throw new Error("Refresh failed");
        }
        const { access_token, refresh_token } = res.data.data.tokens;
        await storeSessionData(access_token, refresh_token);

        processQueue(null, access_token);

        if (originalRequest.headers) {
          originalRequest.headers["Authorization"] = `Bearer ${access_token}`;
        }

        return apiClient.any(originalRequest as any);
      })
      .then(settleRefresh)
      .catch((err) => {
        processQueue(err, null);
        clearSession();
        onLogout?.();
        rejectRefresh(err);
      })
      .finally(() => {
        isRefreshing = false;
      });

    return refreshPromise as any;
  }

  return response;
});
