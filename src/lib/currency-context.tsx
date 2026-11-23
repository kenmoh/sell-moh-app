import { fetchBusinessSettings } from "@/api/business";
import { useQuery } from "@tanstack/react-query";
import React, { createContext, useContext, useMemo, ReactNode } from "react";
import {
  currencyCode,
  currencySymbol,
  formatMoney,
  MoneyOptions,
  setActiveCurrency,
} from "./currency";

interface CurrencyContextValue {
  currency: string;
  symbol: string;
  money: (amount: number | string | null | undefined, options?: MoneyOptions) => string;
  moneyWith: (
    amount: number | string | null | undefined,
    code?: string | null,
    options?: MoneyOptions,
  ) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const { data: profile } = useQuery({
    queryKey: ["business-settings"],
    queryFn: fetchBusinessSettings,
    staleTime: 5 * 60 * 1000,
  });
  const currency = currencyCode(profile?.currency);
  setActiveCurrency(currency);

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      symbol: currencySymbol(currency),
      money: (amount, options) => formatMoney(amount, currency, options),
      moneyWith: (amount, code, options) => formatMoney(amount, code, options),
    }),
    [currency],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (ctx) return ctx;
  return {
    currency: currencyCode(null),
    symbol: currencySymbol(null),
    money: (amount, options) => formatMoney(amount, null, options),
    moneyWith: (amount, code, options) => formatMoney(amount, code, options),
  };
}
