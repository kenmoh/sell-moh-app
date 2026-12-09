export interface BusinessSettings {
  name: string | null;
  phone: string | null;
  address: string | null;
  currency: string | null;
  logo_url: string | null;
  allow_price_override: boolean | null;
  show_tips: boolean | null;
  settings: Record<string, unknown>;
  // Additional fields matching web BusinessProfile
  business_description: string | null;
  email: string | null;
  account_number: string | null;
  account_name: string | null;
  bank_name: string | null;
}

export interface BusinessUpdate {
  name?: string;
  phone?: string;
  address?: string;
  currency?: string;
  logo_url?: string;
  allow_price_override?: boolean;
  show_tips?: boolean;
  settings?: Record<string, unknown>;
  // Additional fields matching web BusinessProfile
  business_description?: string;
  email?: string;
  account_number?: string;
  account_name?: string;
  bank_name?: string;
}
