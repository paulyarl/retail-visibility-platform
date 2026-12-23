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
  variants?: string[];
  /** Per-variant serving version — variant applies compare against their own lineage. */
  variantCurrents?: Record<string, number>;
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
    settings_overridden?: string[];
    settings_skipped?: unknown[];
    sample_items_inserted?: number;
    sample_items_skipped?: unknown[];
    tier_changed?: { from: string; to: string } | null;
    /** §7.3 resolved category variant (absent = base artifact applied). */
    variant?: string;
    /** Org-scope applies record the org id the package was applied under. */
    applied_organization_id?: string;
  } | null;
  applied_at: string;
  demo_items_remaining: number;
  /** Seed status when the tenant is (or was) a directory seed — null for organic tenants. */
  seed_status: string | null;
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
  /** Location liveness — coverage lists pending/inactive too (archived/closed excluded). */
  location_status: string | null;
  primary_category: string | null;
  secondary_categories: string[] | null;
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
  /** Chain membership — org the tenant belongs to (null = standalone). */
  organization_id: string | null;
  organization_name: string | null;
  /** This tenant is flagged as the org's hero location (org-scope packages write here). */
  is_hero: boolean;
  /** The org flags at least one hero location — org-scope apply prerequisite. */
  org_has_hero: boolean;
  /** Other member tenants of the same org (excludes this row). */
  siblings: { id: string; name: string; slug: string | null; subscription_tier: string | null; is_hero: boolean }[];
}

export interface CoverageResponse {
  rows: CoverageRow[];
  byTier: { subscription_tier: string; count: number }[];
  total: number;
}

export interface DistributionRow {
  package_key: string;
  /** Resolved §7.3 category variant (null = base artifact applied). */
  variant?: string | null;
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
  /** Keys a transition overwrote (prior-mint stamped value replaced). */
  settings_overridden?: string[];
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
  /** Serving artifact the apply resolved — variant-aware (§7.3). */
  resolved?: { packageKey: string; variant: string | null; version: number };
}

export interface ComposerVocabulary {
  modules: Record<string, string[]>;
  settingsColumns: string[];
  /** 'table.column' → Postgres udt_name — drives the composer's
   *  per-type value control (bool select, numeric, validated JSON). */
  settingsTypes: Record<string, string>;
  features: string[];
}

export interface RegistryVersion {
  id: string;
  template_id?: string;
  package_key: string;
  category: string;
  version: number;
  status: 'draft' | 'in_review' | 'approved' | 'retired' | 'superseded';
  source: 'authored' | 'captured' | 'imported' | 'copied';
  content?: Record<string, unknown>;
  sha256: string;
  created_by: string | null;
  created_at: string;
  submitted_by: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_note: string | null;
  source_tenant?: string | null;
  /** Set when this version is the env's serving pointer. */
  is_current?: boolean;
}

export interface RegistryDriftRow {
  package_key: string;
  category: string;
  version: number;
  db_sha256: string;
  repo_pin: string | null;
  in_sync: boolean;
}

/** Section-level diff (tier / capabilities / settings / sample_catalog). */
export type RegistryDiff = Record<string, { from: unknown; to: unknown }>;

/** Flat report from the API's TemplateValidationService (S1–S9 rings
 *  fold into errors[]/warnings[] with ring prefixes). */
export interface ValidationReport {
  errors: string[];
  warnings: string[];
}

export interface ExportBundle {
  package_key: string;
  category: string;
  version: number;
  content: Record<string, unknown>;
  sha256: string;
  exported_from: string;
  exported_at: string;
  signature: string;
}

export interface CaptureResponse {
  /** The draft registry row the capture wrote (source='captured'). */
  draft: RegistryVersion;
  /** Fan-out mode: one draft per live category shelf. */
  drafts?: RegistryVersion[];
  categories?: string[];
  /** Capture reconcile — donor grants dropped because the bound tier
   *  already provides them, vetoes their module, or markets them
   *  addon/no on the package's public row. */
  reconcile?: {
    kept: string[];
    droppedInBag: string[];
    droppedVetoed: string[];
    droppedMarketed: string[];
    droppedSentinels: string[];
    trimmedSamples: number;
    droppedPicks: string[];
  };
}

/** Package catalog row (TENANT_PACKAGE_CATALOG_SPEC — migration 431). */
export interface PackageCatalogRow {
  package_key: string;
  display_name: string | null;
  expected_tier_key: string | null;
  scope: 'tenant' | 'organization';
  public_key: string | null;
  auto_apply: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  latest_version: number | null;
  latest_status: string | null;
  serving_version: number | null;
}

export interface PackageTierOption {
  tier_key: string;
  display_name: string | null;
  price_monthly: number | null;
  db_active: boolean;
  tier_class: 'active' | 'inactive_legacy' | 'contract' | 'unknown';
  in_contract: boolean;
}

export interface PackageInput {
  display_name: string;
  package_key?: string;
  expected_tier_key?: string | null;
  scope?: 'tenant' | 'organization';
  public_key?: string | null;
  auto_apply?: boolean;
  notes?: string | null;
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

  async getCoverage(tier?: string, includeUnclaimedSeeds = false): Promise<CoverageResponse | null> {
    const qs = new URLSearchParams();
    if (tier) qs.set('tier', tier);
    if (includeUnclaimedSeeds) qs.set('include_unclaimed', '1');
    const q = qs.size ? `?${qs}` : '';
    const response = await this.makeDefaultRequest<CoverageResponse>(
      `/api/admin/package-templates/coverage${q}`,
      {},
      `pkg-tpl-coverage-${tier ?? 'all'}-${includeUnclaimedSeeds ? 'with-seeds' : 'members'}`,
      30 * 1000,
    );
    return response?.data ?? null;
  }

  /** Any tenant's live category shelves — dsl ∪ queue-snapshot ∪ stub
   *  listing — for capture-variant suggestions on tenants outside the
   *  coverage list (e.g. already-templated enterprise tenants). */
  async getTenantCategories(tenantId: string): Promise<{ primary: string | null; secondaries: string[] } | null> {
    const response = await this.makeDefaultRequest<{ primary: string | null; secondaries: string[] }>(
      `/api/admin/package-templates/tenant-categories?tenant_id=${encodeURIComponent(tenantId)}`,
      {},
      `pkg-tpl-tenant-cats-${tenantId}`,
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

  async dryRun(tenantId: string, packageKey: string, variant?: string): Promise<ApplyResult | null> {
    const response = await this.makeDefaultRequest<ApplyResult>(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}/dry-run`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ package_key: packageKey, ...(variant ? { variant } : {}) }),
      },
    );
    return response?.data ?? null;
  }

  async apply(tenantId: string, packageKey: string, skipSamples = false, variant?: string): Promise<ApplyResult | null> {
    const response = await this.makeDefaultRequest<ApplyResult>(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}/apply`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ package_key: packageKey, skip_samples: skipSamples, ...(variant ? { variant } : {}) }),
      },
    );
    this.clearCache?.();
    return response?.data ?? null;
  }

  /** Golden-tenant capture (§2.3): snapshot a reference tenant → a
   *  status='draft' registry row (source='captured') that enters the
   *  normal submit → approve → publish lifecycle. */
  async capture(input: {
    tenant_id?: string;
    package_key: string;
    variant?: string;
    include_samples?: boolean;
    sample_count?: 5 | 10 | 20 | 40;
    /** Donor's module selections → module_config picks (default on). */
    include_module_picks?: boolean;
    /** Read back every tenant_*_settings column, not just artifact-declared
     *  keys — the look-and-feel clone (default on). */
    include_all_settings?: boolean;
    fan_out?: boolean;
    /** Package→package copy — clone this package's serving/approved
     *  artifact as the draft base (tenant_id then unused). */
    source_package?: string;
    source_variant?: string;
    source_version?: number;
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

  /** Draft-composer vocabulary: module→keys, settings columns, all
   *  feature keys — the real choice-space for authoring artifact JSON. */
  async getVocabulary(): Promise<ComposerVocabulary | null> {
    const response = await this.makeDefaultRequest<ComposerVocabulary>(
      '/api/admin/package-templates/vocabulary',
      { method: 'GET' },
      'pkg-tpl-vocabulary',
      5 * 60 * 1000,
    );
    return response?.data ?? null;
  }

  // ── Registry (platform-registry spec) ─────────────────────────────────

  private post(path: string, body?: unknown) {
    return this.makeDefaultRequest<{ version?: RegistryVersion; draft?: RegistryVersion } & Record<string, unknown>>(
      path,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      },
    );
  }

  async listRegistry(): Promise<RegistryVersion[]> {
    const r = await this.makeDefaultRequest<{ versions: RegistryVersion[] }>(
      '/api/admin/package-templates/registry', {}, 'pkg-tpl-registry', 15 * 1000,
    );
    return r?.data?.versions ?? [];
  }

  async getVersion(id: string): Promise<RegistryVersion | null> {
    const r = await this.makeDefaultRequest<{ version: RegistryVersion }>(
      `/api/admin/package-templates/registry/${encodeURIComponent(id)}`,
    );
    return r?.data?.version ?? null;
  }

  async getDrift(): Promise<RegistryDriftRow[]> {
    const r = await this.makeDefaultRequest<{ drift: RegistryDriftRow[] }>(
      '/api/admin/package-templates/registry/drift', {}, 'pkg-tpl-registry-drift', 15 * 1000,
    );
    return r?.data?.drift ?? [];
  }

  async getRegistryDiff(from: string, to: string): Promise<{ from: { id: string; label: string }; to: { id: string; label: string }; diff: RegistryDiff } | null> {
    const r = await this.makeDefaultRequest<{ from: { id: string; label: string }; to: { id: string; label: string }; diff: RegistryDiff }>(
      `/api/admin/package-templates/registry/diff?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    return r?.data ?? null;
  }

  async createDraft(input: { package_key: string; category?: string; content: Record<string, unknown> }): Promise<RegistryVersion> {
    const r = await this.post('/api/admin/package-templates/registry/drafts', input);
    this.clearCache?.();
    return r!.data!.draft!;
  }

  async updateDraft(id: string, content: Record<string, unknown>): Promise<RegistryVersion> {
    const r = await this.makeDefaultRequest<{ draft: RegistryVersion }>(
      `/api/admin/package-templates/registry/drafts/${encodeURIComponent(id)}`,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) },
    );
    this.clearCache?.();
    return r!.data!.draft;
  }

  async discardDraft(id: string): Promise<void> {
    await this.makeDefaultRequest(
      `/api/admin/package-templates/registry/drafts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    this.clearCache?.();
  }

  async validateVersion(id: string): Promise<ValidationReport | null> {
    const r = await this.post(`/api/admin/package-templates/registry/${encodeURIComponent(id)}/validate`);
    return (r?.data as unknown as ValidationReport) ?? null;
  }

  private async transition(id: string, verb: string, body?: unknown): Promise<RegistryVersion> {
    const r = await this.post(`/api/admin/package-templates/registry/${encodeURIComponent(id)}/${verb}`, body);
    this.clearCache?.();
    return r!.data!.version!;
  }

  submit(id: string) { return this.transition(id, 'submit'); }
  approve(id: string) { return this.transition(id, 'approve'); }
  reject(id: string, note: string) { return this.transition(id, 'reject', { note }); }
  publish(id: string) { return this.transition(id, 'publish'); }
  retire(id: string) { return this.transition(id, 'retire'); }

  async rollback(packageKey: string, input: { category?: string; reason: string; to_version_id?: string }): Promise<RegistryVersion> {
    const r = await this.post(
      `/api/admin/package-templates/registry/${encodeURIComponent(packageKey)}/rollback`, input,
    );
    this.clearCache?.();
    return r!.data!.version!;
  }

  async exportBundle(id: string): Promise<ExportBundle | null> {
    const r = await this.makeDefaultRequest<{ bundle: ExportBundle }>(
      `/api/admin/package-templates/registry/export?id=${encodeURIComponent(id)}`,
    );
    return r?.data?.bundle ?? null;
  }

  async importBundle(bundle: ExportBundle): Promise<RegistryVersion> {
    const r = await this.post('/api/admin/package-templates/registry/import', { bundle });
    this.clearCache?.();
    return r!.data!.version!;
  }

  // ── Package catalog (TENANT_PACKAGE_CATALOG_SPEC) ───────────────────
  async listPackageCatalog(): Promise<PackageCatalogRow[]> {
    const r = await this.makeDefaultRequest<{ packages: PackageCatalogRow[] }>(
      '/api/admin/package-templates/registry/packages', {}, 'pkg-tpl-catalog', 15 * 1000,
    );
    return r?.data?.packages ?? [];
  }

  async listPackageTiers(): Promise<PackageTierOption[]> {
    const r = await this.makeDefaultRequest<{ tiers: PackageTierOption[] }>(
      '/api/admin/package-templates/registry/package-tiers', {}, 'pkg-tpl-tiers', 60 * 1000,
    );
    return r?.data?.tiers ?? [];
  }

  async createPackage(input: PackageInput): Promise<PackageCatalogRow> {
    const r = await this.post('/api/admin/package-templates/registry/packages', input);
    this.clearCache?.();
    const data = r!.data as { package?: PackageCatalogRow; error?: string };
    if (!data?.package) throw new Error(data?.error ?? 'package create failed');
    return data.package;
  }

  async updatePackage(packageKey: string, input: Partial<PackageInput>): Promise<PackageCatalogRow> {
    const r = await this.makeDefaultRequest<{ package?: PackageCatalogRow; error?: string }>(
      `/api/admin/package-templates/registry/packages/${encodeURIComponent(packageKey)}`,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) },
    );
    this.clearCache?.();
    if (!r?.data?.package) throw new Error(r?.data?.error ?? 'package update failed');
    return r.data.package;
  }
}

export const packageTemplatesAdminService = PackageTemplatesAdminService.getInstance();
