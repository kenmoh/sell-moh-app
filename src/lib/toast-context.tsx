import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastAction {
  label: string;
  onPress: () => void;
  variant?: "ghost" | "solid";
}

export interface ToastOptions {
  title: string;
  message?: string;
  type?: ToastType;
  timeout?: number;
  actions?: ToastAction[];
  sheetOnly?: boolean;
}

interface Toast extends ToastOptions {
  id: string;
  createdAt: number;
}

interface ToastContextValue {
  toasts: Toast[];
  showToast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
  /**
   * Ids of the sheets currently on screen, oldest first. A native sheet is its
   * own window, so the app-level toast layer cannot be trusted to rise above
   * it; the sheet renders errors itself (see SheetErrorBanner). Tracking this
   * lets the app-level container stay quiet while a sheet owns the message,
   * instead of showing the same error twice.
   */
  sheetStack: string[];
  openSheet: (id: string) => void;
  closeSheet: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sheetStack, setSheetStack] = useState<string[]>([]);

  const showToast = useCallback((options: ToastOptions) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const toast: Toast = {
      ...options,
      id,
      type: options.type ?? "info",
      createdAt: Date.now(),
    };
    setToasts((prev) => [...prev, toast]);
    return id;
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const openSheet = useCallback((id: string) => {
    setSheetStack((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const closeSheet = useCallback((id: string) => {
    setSheetStack((prev) => prev.filter((sheetId) => sheetId !== id));
  }, []);

  return (
    <ToastContext.Provider
      value={{
        toasts,
        showToast,
        dismissToast,
        sheetStack,
        openSheet,
        closeSheet,
      }}
    >
      {children}
    </ToastContext.Provider>
  );
};

export const useToastContext = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToastContext must be used within ToastProvider");
  }
  return ctx;
};