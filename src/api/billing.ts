import { formatMoney } from "@/lib/currency";
import { getErrorMessage } from "./auth";
import { apiClient } from "./client";

/** Prefer the backend detail (e.g. "Product limit reached...") over a generic label. */
const fail = (res: any, fallback: string): never => {
  const detail = getErrorMessage(res);
  throw new Error(detail && detail !== "An unknown error occurred" ? detail : fallback);
};

/**
 * Tenant billing endpoints return raw models/lists, while payment-link and
 * upgrade endpoints wrap their payload in `{ message, data }`. Accept both.
 */
const unwrap = <T>(body: any): T =>
  (body && typeof body === "object" && !Array.isArray(body) && "data" in body
    ? body.data
    : body) as T;

export interface Plan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  monthly_price: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  annual_discount_pct: number;
}

export interface MerchantSubscription {
  id: string;
  tenant_id: string;
  plan_id: string;
  pending_plan_id: string | null;
  plan_change_requested_at: string | null;
  status: string;
  billing_interval: string;
  current_period_start: string;
  current_period_end: string;
  next_billing_date: string;
  grace_period_end: string | null;
  auto_debit_enabled: boolean;
  accrued_debt: number;
  debt_cap: number;
  created_at: string;
  updated_at: string;
}

export interface PlanChangeRequest {
  plan_slug: string;
}

export interface BillingInvoice {
  id: string;
  tenant_id: string;
  billing_period_id: string | null;
  invoice_number: string;
  subscription_amount: number;
  transaction_fee_total: number;
  credit_total: number;
  total_amount: number;
  amount_paid: number;
  amount_due: number;
  status: string;
  issued_at: string;
  due_at: string;
  grace_until: string;
  paid_at: string | null;
  auto_debit_attempted: boolean;
  created_at: string;
}

export interface TenantWallet {
  tenant_id: string;
  balance: number;
  currency: string;
  status: string;
  updated_at: string;
}

export interface WalletTransaction {
  id: string;
  tenant_id: string;
  wallet_id: string | null;
  entry_type: string;
  amount: number;
  currency: string;
  reference: string | null;
  invoice_id: string | null;
  gateway_reference: string | null;
  description: string | null;
  created_at: string;
}

export interface BillableTransaction {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  sale_id: string;
  subscription_id: string | null;
  plan_id: string | null;
  pricing_version_id: string | null;
  fee_tier_id: string | null;
  transaction_amount: number;
  transaction_fee: number;
  fee_label_snapshot: string | null;
  currency: string;
  transaction_status: string;
  completed_at: string;
  created_at: string;
}

export interface WalletFundRequest {
  amount: number;
  gateway_reference?: string | null;
  description?: string | null;
}

export interface WalletFundLinkRequest {
  amount: number;
}

export interface WalletFundLinkResponse {
  link: string;
  amount: number;
  intent_id: string;
  tx_ref: string;
}

export interface PendingBillingPayment {
  id: string;
  type: "plan_upgrade" | "billing_settlement" | "wallet_funding";
  provider: "paystack" | "flutterwave";
  amount: number;
  currency: string;
  status: "pending";
  reference: string;
  checkout_url: string | null;
  created_at: string;
}

export interface WalletDebtSettlementResult {
  amount_paid: number | string;
  remaining_debt: number | string;
  wallet_balance: number | string;
  currency: string;
}

export const formatCurrency = (n: number, code?: string | null) =>
  formatMoney(n, code, { decimals: 2 });

const URL = "/billing";
const PRICING_URL = "/pricing";

export async function fetchSubscription() {
  const res = await apiClient.get<MerchantSubscription>(`${URL}/subscription`);
  if (!res.ok) throw new Error("Failed to load subscription");
  return unwrap<MerchantSubscription>(res.data);
}

export async function changePlan(data: PlanChangeRequest) {
  const res = await apiClient.post<MerchantSubscription>(
    `${URL}/subscription/plan`,
    data,
  );
  if (!res.ok) fail(res, "Failed to change plan");
  return unwrap<MerchantSubscription>(res.data);
}

export async function fetchPublicPlans() {
  const res = await apiClient.get<Plan[]>(`${PRICING_URL}/plans`);
  if (!res.ok) throw new Error("Failed to load plans");
  return unwrap<Plan[]>(res.data) ?? [];
}

export async function fetchInvoices() {
  const res = await apiClient.get<BillingInvoice[]>(`${URL}/invoices`);
  if (!res.ok) throw new Error("Failed to load invoices");
  return unwrap<BillingInvoice[]>(res.data) ?? [];
}

/** Returns null when the tenant has no wallet yet (the backend answers 404). */
export async function fetchWallet(): Promise<TenantWallet | null> {
  const res = await apiClient.get<TenantWallet>(`${URL}/wallet`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Failed to load wallet");
  return unwrap<TenantWallet>(res.data) ?? null;
}

export async function fetchWalletTransactions() {
  const res = await apiClient.get<WalletTransaction[]>(
    `${URL}/wallet/transactions`,
  );
  if (!res.ok) throw new Error("Failed to load wallet transactions");
  return unwrap<WalletTransaction[]>(res.data) ?? [];
}

export async function fetchPendingPayments() {
  const res = await apiClient.get<PendingBillingPayment[]>(
    `${URL}/pending-payments`,
  );
  if (!res.ok) throw new Error("Failed to load pending payments");
  return unwrap<PendingBillingPayment[]>(res.data) ?? [];
}

export async function fundWallet(data: WalletFundRequest) {
  const res = await apiClient.post<WalletTransaction>(
    `${URL}/wallet/fund`,
    data,
  );
  if (!res.ok) throw new Error("Failed to fund wallet");
  return unwrap<WalletTransaction>(res.data);
}

export async function createWalletFundingLink(data: WalletFundLinkRequest) {
  const res = await apiClient.post<{ data: WalletFundLinkResponse }>(
    `${URL}/wallet/funding-link`,
    data,
  );
  if (!res.ok) fail(res, "Failed to create funding link");
  return res.data?.data!;
}

export async function fetchBillableTransactions() {
  const res = await apiClient.get<BillableTransaction[]>(
    `${URL}/billable-transactions`,
  );
  if (!res.ok) throw new Error("Failed to load billable transactions");
  return unwrap<BillableTransaction[]>(res.data) ?? [];
}

export async function createBillingSettleLink() {
  const res = await apiClient.post<{
    data: {
      link: string;
      amount: number;
      intent_id: string;
      tx_ref: string;
    };
  }>(`${URL}/wallet/settle-link`);
  if (!res.ok) fail(res, "Failed to create settlement link");
  return res.data?.data!;
}

export async function settleDebtFromWallet(): Promise<WalletDebtSettlementResult> {
  const res = await apiClient.post<WalletDebtSettlementResult>(
    `${URL}/wallet/settle-debt`,
  );
  if (!res.ok) fail(res, "Failed to pay transaction debt from wallet");
  return unwrap<WalletDebtSettlementResult>(res.data);
}

// ── Plan limits & quotas ───────────────────────────────────────────────────

export interface PlanLimit {
  used: number;
  limit: number | null;
}

export interface PlanLimits {
  users: PlanLimit;
  stores: PlanLimit;
  documents: PlanLimit;
  products: PlanLimit;
}

export async function fetchPlanLimits(): Promise<PlanLimits> {
  const res = await apiClient.get<PlanLimits>(`${URL}/limits`);
  if (!res.ok) throw new Error("Failed to load plan limits");
  return unwrap<PlanLimits>(res.data);
}

export interface FeeTier {
  id: string;
  plan_id: string;
  label: string;
  minimum_amount: number;
  maximum_amount: number | null;
  fee_amount: number;
  currency: string;
}

export async function fetchFeeTiers(): Promise<FeeTier[]> {
  const res = await apiClient.get<FeeTier[]>(`${PRICING_URL}/fee-tiers`);
  if (!res.ok) throw new Error("Failed to load fee tiers");
  return unwrap<FeeTier[]>(res.data) ?? [];
}

export async function setAutoDebit(enabled: boolean): Promise<MerchantSubscription> {
  const res = await apiClient.patch<MerchantSubscription>(
    `${URL}/subscription/auto-debit`,
    { auto_debit_enabled: enabled },
  );
  if (!res.ok) throw new Error("Failed to update auto debit");
  return unwrap<MerchantSubscription>(res.data);
}

export interface UpgradeQuote {
  gross: number;
  base_price: number;
  discount_pct: number;
  discount_amount: number;
  credit: number;
  amount_due: number;
  interval: string;
  period_days: number;
  plan_id: string;
  plan_slug: string;
  plan_name: string;
  currency: string;
}

export interface UpgradeResult {
  status: "completed" | "pending" | "scheduled";
  amount?: number;
  link?: string;
  intent_id?: string;
}

export async function fetchUpgradeQuote(
  plan: string,
  interval: string,
): Promise<UpgradeQuote> {
  const res = await apiClient.post<{ data: UpgradeQuote }>(
    `${URL}/subscription/upgrade/quote`,
    { plan, interval },
  );
  if (!res.ok) throw new Error("Failed to load upgrade quote");
  return res.data?.data!;
}

export async function payUpgrade(
  plan: string,
  interval: string,
  paymentMethod: "wallet" | "gateway",
): Promise<UpgradeResult> {
  const res = await apiClient.post<{ data: UpgradeResult }>(
    `${URL}/subscription/upgrade/pay`,
    { plan, interval, payment_method: paymentMethod },
  );
  if (!res.ok) fail(res, "Failed to upgrade plan");
  return res.data?.data!;
}
