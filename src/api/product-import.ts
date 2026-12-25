import type {
  ProductImportEvent,
  ProductImportRow,
  ProductImportTemplates,
  ProductImportValidation,
} from "@/types/product-import";
import { Platform } from "react-native";
import { fetchWithSession, apiClient } from "./client";
import { getErrorMessage } from "./auth";

const IMPORT_URL = "/inventory";

function storePath(storeId: string) {
  return `${IMPORT_URL}/${encodeURIComponent(storeId)}/products/import`;
}

export async function fetchProductImportTemplates(): Promise<ProductImportTemplates> {
  const response = await apiClient.get<{ data: ProductImportTemplates }>(
    `${IMPORT_URL}/product-import/templates`,
  );

  if (!response.ok) {
    throw new Error(getErrorMessage(response));
  }

  return response.data!.data;
}

export async function previewProductImport(
  storeId: string,
  file: { name: string; uri: string; mimeType?: string; file?: File },
): Promise<ProductImportValidation> {
  const formData = new FormData();
  if (Platform.OS === "web") {
    if (!file.file) {
      throw new Error("This browser could not read the selected file. Choose it again.");
    }
    formData.append("file", file.file, file.name);
  } else {
    formData.append(
      "file",
      {
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? "application/octet-stream",
      } as unknown as Blob,
    );
  }

  const response = await apiClient.post<{ data: ProductImportValidation }>(
    `${storePath(storeId)}/preview`,
    formData,
  );

  if (!response.ok) {
    throw new Error(getErrorMessage(response));
  }

  return response.data!.data;
}

function toRequestRows(rows: ProductImportRow[]) {
  return rows.map(({ source_row, values }) => ({ source_row, ...values }));
}

export async function validateProductImport(
  storeId: string,
  rows: ProductImportRow[],
): Promise<ProductImportValidation> {
  const response = await apiClient.post<{ data: ProductImportValidation }>(
    `${storePath(storeId)}/validate`,
    { rows: toRequestRows(rows) },
  );

  if (!response.ok) {
    throw new Error(getErrorMessage(response));
  }

  return response.data!.data;
}

function responseErrorMessage(body: any, statusText: string) {
  const detail = body?.detail ?? body?.message ?? statusText;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const field = Array.isArray(item?.loc)
          ? item.loc.filter((part: unknown) => part !== "body").join(".")
          : "";
        return field ? `${field}: ${item?.msg ?? item}` : item?.msg ?? String(item);
      })
      .join("\n");
  }
  return "Product import failed. Please try again.";
}

export async function importProductRows(
  storeId: string,
  rows: ProductImportRow[],
  onEvent: (event: ProductImportEvent) => void,
  signal: AbortSignal,
) {
  const response = await fetchWithSession(`${storePath(storeId)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify({ rows: toRequestRows(rows) }),
    signal,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(responseErrorMessage(body, response.statusText));
  }
  if (!response.body) {
    throw new Error("The import response did not include progress data.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  const readLine = (line: string) => {
    if (!line.trim()) return;
    onEvent(JSON.parse(line) as ProductImportEvent);
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      lines.forEach(readLine);
    }
    pending += decoder.decode();
    readLine(pending);
  } finally {
    reader.releaseLock();
  }
}