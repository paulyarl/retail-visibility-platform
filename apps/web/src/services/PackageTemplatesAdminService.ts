/**
 * Package Templates Admin Service — TENANT_PACKAGE_TEMPLATE_SPEC §7 cockpit.
 *
 * Extends AdminApiSingleton. The cockpit is read-mostly; the only writes are
 * dry-run (no-op) and apply-with-confirmation (§7.6 guardrail).
 */

import { AdminApiSingleton } from '../providers/base/AdminApiSingleton';

export interface PackageInfo {
  packageKey: string;
  current: number;
  status: string;
}

export interface LedgerRow {
  id: string;
  tenant_id: string;
  tenant_name: string | null;
  tenant_slug: string | null;
  subscription_tier: string | null;
  package_key: string;
  version: number;
  source: string;
  applied_by: string | null;
  diff: {
    capabilities_added?: string[];
    capabilities_skipped?: unknown[];
    settings_written?: Record<string, unknown>;
    settings_skipped?: unknown[];
    sample_items_inserted?: number;
    sample_items_skipped?: unknown[];
    tier_changed?: { from: string; to: string } | null;
  } | null;
  applied_at: string;
  demo_items_remaining: number;
}

export interface LedgerResponse {
  packages: PackageInfo[];
  ledger: LedgerRow[];
  total: number;
}

export interface CoverageRow {
  id: string;
  name: string;
  slug: string | null;
  subscription_tier: string | null;
  subscription_status: string | null;
  created_at: string;
  /** Seed lineage — present only for directory_presence stubs. */
  seed_id: string | null;
  seed_status: string | null;
  seed_batch: string | null;
  campaign_id: string | null;
  listing_slug: string | null;
  listing_published: boolean | null;
  /** Live (unconsumed, unexpired) claim token, when one exists. */
  live_claim_token: string | null;
}

export interface CoverageResponse {
  rows: CoverageRow[];
  byTier: { subscription_tier: string; count: number }[];
  total: number;
}

export interface DistributionRow {
  package_key: string;
  version: number;
  tenants: number;
  latest_applied_at: string;
}

export interface DistributionResponse {
  packages: PackageInfo[];
  distribution: DistributionRow[];
}

export interface TenantTemplateDetail {
  tenantId: string;
  history: {
    id: string;
    package_key: string;
    version: number;
    source: string;
    applied_by: string | null;
    diff: LedgerRow['diff'];
    applied_at: string;
  }[];
  sample_status: {
    demo_items_remaining: number;
    first_real_item_at: string | null;
  };
}

export interface CohortRow {
  package_key: string;
  source: string;
  applications: number;
  samples_inserted: number;
  samples_remaining: number;
  avg_hours_to_first_real: number | null;
  median_hours_to_first_real: number | null;
  tenants_with_real_item: number;
}

export interface AnalyticsResponse {
  cohorts: CohortRow[];
  baseline: {
    tenants: number;
    avg_hours_to_first_item: number | null;
    median_hours_to_first_item: number | null;
    tenants_with_real_item: number;
  } | null;
}

export interface ApplyDiff {
  capabilities_added: string[];
  capabilities_skipped: { key: string; reason: string }[];
  settings_written: Record<string, unknown>;
  settings_skipped: { key: string; reason: string }[];
  sample_items_inserted: number;
  sample_items_inserted_categories: string[];
  sample_items_skipped: { category_path: string[]; reason: string }[];
  tier_changed: { from: string; to: string } | null;
}

export interface ApplyResult {
  diff: ApplyDiff;
  ledgerId?: string;
  warnings: string[];
}

export interface CaptureResponse {
  /** repo-relative artifact path, e.g. shared/package-templates/get_nearby/v2.json */
  file: string;
  manifest_patch: Record<string, unknown>;
  template: Record<string, unknown>;
}

export class PackageTemplatesAdminService extends AdminApiSingleton {
  private static instance: PackageTemplatesAdminService;

  protected constructor() {
    super('package-templates-admin-service', { ttl: 30 * 1000 });
  }

  static getInstance(): PackageTemplatesAdminService {
    if (!PackageTemplatesAdminService.instance) {
      PackageTemplatesAdminService.instance = new PackageTemplatesAdminService();
    }
    return PackageTemplatesAdminService.instance;
  }

  async getLedger(filters: {
    package?: string;
    source?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<LedgerResponse | null> {
    const qs = new URLSearchParams();
    if (filters.package) qs.set('package', filters.package);
    if (filters.source) qs.set('source', filters.source);
    if (filters.limit) qs.set('limit', String(filters.limit));
    if (filters.offset) qs.set('offset', String(filters.offset));
    const response = await this.makeDefaultRequest<LedgerResponse>(
      `/api/admin/package-templates${qs.size ? `?${qs}` : ''}`,
      {},
      `pkg-tpl-ledger-${qs.toString()}`,
      30 * 1000,
    );
    return response?.data ?? null;
  }

  async getCoverage(tier?: string): Promise<CoverageResponse | null> {
    const qs = tier ? `?tier=${encodeURIComponent(tier)}` : '';
    const response = await this.makeDefaultRequest<CoverageResponse>(
      `/api/admin/package-templates/coverage${qs}`,
      {},
      `pkg-tpl-coverage-${tier ?? 'all'}`,
      30 * 1000,
    );
    return response?.data ?? null;
  }

  async getAnalytics(): Promise<AnalyticsResponse | null> {
    const response = await this.makeDefaultRequest<AnalyticsResponse>(
      '/api/admin/package-templates/analytics',
      {},
      'pkg-tpl-analytics',
      30 * 1000,
    );
    return response?.data ?? null;
  }

  async getDistribution(): Promise<DistributionResponse | null> {
    const response = await this.makeDefaultRequest<DistributionResponse>(
      '/api/admin/package-templates/distribution',
      {},
      'pkg-tpl-distribution',
      30 * 1000,
    );
    return response?.data ?? null;
  }

  async getTenantDetail(tenantId: string): Promise<TenantTemplateDetail | null> {
    const response = await this.makeDefaultRequest<TenantTemplateDetail>(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}`,
      {},
      `pkg-tpl-tenant-${tenantId}`,
      30 * 1000,
    );
    return response?.data ?? null;
  }

  async dryRun(tenantId: string, packageKey: string): Promise<ApplyResult | null> {
    const response = await this.makeDefaultRequest<ApplyResult>(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}/dry-run`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ package_key: packageKey }),
      },
    );
    return response?.data ?? null;
  }

  async apply(tenantId: string, packageKey: string, skipSamples = false): Promise<ApplyResult | null> {
    const response = await this.makeDefaultRequest<ApplyResult>(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}/apply`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ package_key: packageKey, skip_samples: skipSamples }),
      },
    );
    this.clearCache?.();
    return response?.data ?? null;
  }

  /** Golden-tenant capture (§2.3): snapshot a reference tenant → draft
   *  artifact JSON + target file path + manifest patch. The repo write is
   *  operator-side — artifacts are committed files. */
  async capture(input: {
    tenant_id: string;
    package_key: string;
    variant?: string;
    include_samples?: boolean;
  }): Promise<CaptureResponse | null> {
    const response = await this.makeDefaultRequest<CaptureResponse>(
      `/api/admin/package-templates/capture`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    return response?.data ?? null;
  }
}

export const packageTemplatesAdminService = PackageTemplatesAdminService.getInstance();
