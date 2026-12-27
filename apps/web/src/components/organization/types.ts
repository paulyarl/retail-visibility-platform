import { locationLabels, type LocationGeo } from "../tenants/types";

export interface OrganizationData {
  organizationId: string;
  organizationName: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  /** True when organizations_list.metadata.type === 'agency' (partner program org). */
  isAgency?: boolean;
  /** Agency rung from organizations_list.metadata.agencyTier (certified | growth | strategic). */
  agencyTier?: string | null;
  limits: {
    maxLocations: number;
    maxTotalSKUs: number;
  };
  current: {
    totalLocations: number;
    totalSKUs: number;
  };
  status: {
    locations: 'ok' | 'warning' | 'at_limit';
    skus: 'ok' | 'warning' | 'at_limit';
    overall: 'ok' | 'warning' | 'at_limit';
  };
  locationBreakdown: Array<{
    tenantId: string;
    tenantName: string;
    skuCount: number;
    metadata?: any;
    addressLine1?: string | null;
    city?: string | null;
    state?: string | null;
  }>;
}

/** Same-named chain locations get a "City, ST" suffix (org naming
 *  pattern); the street address is added when name + city still
 *  collide. Keyed by tenantId. Accepts any org-location payload
 *  ({tenantId, tenantName} + geo), not just locationBreakdown. */
export function orgLocationLabels(
  locations: Array<{ tenantId: string; tenantName: string } & LocationGeo>,
): Map<string, string> {
  return locationLabels(
    locations.map((l) => ({ id: l.tenantId, name: l.tenantName, ...l })),
  );
}

export interface BillingCounters {
  organizationId: string;
  organizationName: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  limits: {
    maxLocations: number;
    maxTotalSKUs: number;
  };
  current: {
    totalLocations: number;
    totalSKUs: number;
  };
  status: {
    locations: 'ok' | 'warning' | 'at_limit';
    skus: 'ok' | 'warning' | 'at_limit';
    overall: 'ok' | 'warning' | 'at_limit';
  };
}

export interface TabDef {
  key: string;
  label: string;
  icon: any;
  feature?: string;
}
