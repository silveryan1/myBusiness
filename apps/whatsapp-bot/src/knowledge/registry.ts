import { TEACHER_TENANT } from "./teacher";
import { TenantConfig } from "./types";

const TENANTS: Record<string, TenantConfig> = {
  [TEACHER_TENANT.id]: TEACHER_TENANT,
};

export function getTenantById(tenantId: string): TenantConfig | undefined {
  return TENANTS[tenantId];
}

export function resolveTenantByPhoneNumberId(
  phoneNumberId: string | undefined,
  defaultTenantId: string
): TenantConfig {
  if (phoneNumberId) {
    const match = Object.values(TENANTS).find((t) => t.whatsappPhoneNumberId === phoneNumberId);
    if (match) return match;
  }
  const fallback = TENANTS[defaultTenantId] || TEACHER_TENANT;
  return fallback;
}

export function listTenants(): TenantConfig[] {
  return Object.values(TENANTS);
}
