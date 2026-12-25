export type ProductImportScalar = string | number | boolean | null;

export interface ProductImportFieldGuide {
  header: string;
  required: boolean;
  type: string;
  default: string;
  accepted_values: string;
}

export interface ProductImportTemplates {
  csv_url: string;
  xlsx_url: string;
  currency_code: string;
  fields: ProductImportFieldGuide[];
}

export interface ProductImportIssue {
  field: string;
  message: string;
}

export interface ProductImportRow {
  source_row: number;
  values: Record<string, ProductImportScalar>;
  issues: ProductImportIssue[];
  status: "ready" | "invalid" | "skipped";
  message?: string | null;
}

export interface ProductImportValidation {
  rows: ProductImportRow[];
  capacity: {
    limit: number | null;
    used: number;
    remaining: number | null;
    requested: number;
  };
  can_import: boolean;
}

export interface ProductImportEvent {
  event: "started" | "creating" | "created" | "skipped" | "failed" | "complete";
  source_row?: number;
  name?: string;
  message?: string;
  issues?: ProductImportIssue[];
  total?: number;
  processed?: number;
  created?: number;
  skipped?: number;
  failed?: number;
}