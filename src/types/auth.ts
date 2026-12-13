interface TenantCreate {
  actor_id?: string | null;
  business_name: string;
  business_email: string;
  owner_name: string;
  owner_email: string;
  owner_phone?: string | null;
  owner_password_hash: string;
  tier?: string;
  correlation_id?: string | null;
}

interface TenantResult {
  tenant_id: string;
  slug: string;
  subdomain: string;
  business_name: string;
  tier: string;
  status: string;
  owner_user_id: string;
}

interface TierChange {
  tenant_id: string;
  actor_id?: string | null;
  new_tier: string;
  correlation_id?: string | null;
}

export interface CreateEmployee {
  email: string;
  full_name: string;
  phone?: string | null;
  roles: string[];
  store_id: string | null;
  password: string;
}

/** One row from GET /auth/employees. Mirrors the backend EmployeeListItem. */
export interface Employee {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  /** Comma separated when a user holds more than one role. */
  role: string;
  status: string;
  is_active: boolean;
  store_id: string | null;
  last_login_at: string | null;
  created_at: string | null;
  /** True when the employee was removed. Removed employees keep their row. */
  deleted: boolean;
  /** When the employee was removed, if they were. */
  deleted_at: string | null;
}

export interface EmployeeResponse {
  message: string;
  data: Employee[];
}

/** Fields accepted by PATCH /auth/employees/{id}. */
export interface UpdateEmployee {
  email?: string;
  full_name?: string;
  phone?: string | null;
  roles?: string[];
  /** Explicit null clears the store assignment. */
  store_id?: string | null;
}

/** Single-employee payload returned by create/update. */
export interface EmployeeMutationResponse {
  message: string;
  data: {
    id: string;
    email: string;
    full_name: string | null;
    phone: string | null;
    roles: string[];
    store_id: string | null;
  };
}

interface RoleResponse {
  id: string;
  name: string;
  rank: number;
  description: string | null;
  /** True for the roles every tenant is seeded with; they render read-only. */
  builtin?: boolean;
}

interface PermissionResponse {
  id: string;
  name: string;
  description: string | null;
}

interface UserRoleAssign {
  user_id: string;
  role_name: string;
  actor_id?: string | null;
  correlation_id?: string | null;
}

interface UserRoleRemove {
  user_id: string;
  role_name: string;
  correlation_id?: string | null;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  totp_code?: string;
  device_name?: string;
}

export interface RegisterRequest {
  business_name?: string;
  business_email: string;
  owner_name: string;
  owner_email: string;
  owner_phone?: string;
  password: string;
  confirm_password: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface AuthUser {
  user_id: string;
  business_id: string;
  email: string;
  full_name: string;
  store_id: string | null;
  /** Comma-joined role names, kept for display. */
  role: string;
  /** Every role the user holds. Authoritative; role is its display form. */
  roles?: string[];
  status: string;
  permissions: string[];
  totp_enabled: boolean;
  auto_create_cart: boolean;
  last_login_at: string | null;
  avatar_url: string | null;
}

export interface LoginResponseData {
  tokens: AuthTokens;
  user: AuthUser;
  requires_totp: boolean;
  is_new_user?: boolean;
}

export interface DataMessageResponse<T = unknown> {
  data?: T | null;
  message: string;
}

interface Permission {
  id: string;
  name: string;
  description: string | null;
}

export interface Permissions {
  data: Permission[];
}

export interface CreateRole {
  name: string;
  rank: number;
  description: string | null;
  permission_ids: string[];
}

/**
 * Fields PATCH /auth/roles/{id} actually reads.
 *
 * This used to extend CreateRole, so it demanded permission_ids — which the
 * route ignores. A caller could send a full permission list and reasonably
 * believe it had been saved. Permissions go through
 * PUT /auth/roles/{id}/permissions instead.
 */
export interface UpdateRole {
  id: string;
  name?: string;
  rank?: number;
  description?: string | null;
}

export interface FetchTenantRoles extends RoleResponse {
  permissions: string[];
}
