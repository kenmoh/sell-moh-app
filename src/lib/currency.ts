/** Currency symbol handling for the mobile app.

Amounts stay in NGN internally — only the symbol changes, matching the web
app. A tenant can choose a symbol via business settings.
*/

export const DEFAULT_CURRENCY = "NGN";

export const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: "₦",
  GHS: "GH₵",
  USD: "$",
  KES: "KSh",
  ZAR: "R",
  UGX: "USh",
  TZS: "TSh",
  XOF: "CFA",
  GBP: "£",
  EUR: "€",
};

export function currencySymbol(code?: string | null): string {
  if (!code) return CURRENCY_SYMBOLS[DEFAULT_CURRENCY];
  const key = code.trim().toUpperCase();
  if (!key) return CURRENCY_SYMBOLS[DEFAULT_CURRENCY];
  return CURRENCY_SYMBOLS[key] ?? `${key} `;
}

export function currencyCode(code?: string | null): string {
  if (!code || !code.trim()) return DEFAULT_CURRENCY;
  return code.trim().toUpperCase();
}

let activeCurrency = DEFAULT_CURRENCY;

/** Set the tenant's active currency once, from the profile provider. */
export function setActiveCurrency(code?: string | null): void {
  activeCurrency = currencyCode(code);
}

/** The active symbol, for inline labels outside the formatting helper. */
export function activeSymbol(): string {
  return currencySymbol(activeCurrency);
}

export interface MoneyOptions {
  grouping?: boolean;
  decimals?: number;
}

/** Format an amount with the chosen currency symbol. No FX conversion. */
export function formatMoney(
  amount: number | string | null | undefined,
  code?: string | null,
  options: MoneyOptions = {},
): string {
  const value = Number(amount ?? 0);
  const safe = Number.isFinite(value) ? value : 0;
  const { grouping = true, decimals } = options;
  const codeToUse = code == null ? activeCurrency : currencyCode(code);
  const number =
    decimals !== undefined
      ? safe.toLocaleString("en-NG", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
          useGrouping: grouping,
        })
      : safe.toLocaleString("en-NG", { useGrouping: grouping });
  return `${currencySymbol(codeToUse)}${number}`;
}
