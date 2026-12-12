/**
 * Tenant Package Template Service — merchant-facing Path B affordance
 * (TENANT_PACKAGE_TEMPLATE_SPEC §3.2): "Start with the essentials" applies a
 * package template to an existing tenant — fill-in only, up-only tier
 * changes, dry-run preview before the write.
 */

import { TenantApiSingleton } from '@/providers/base/TenantApiSingleton';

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

export interface ApplyTemplateResult {
  success: boolean;
  diff: ApplyDiff;
  ledgerId?: string;
  warnings?: string[];
}

class TenantPackageTemplateService extends TenantApiSingleton {
  private static instance: TenantPackageTemplateService;

  private constructor() {
    super('tenant-package-template-service', { ttl: 0 });
  }

  static getInstance(): TenantPackageTemplateService {
    if (!TenantPackageTemplateService.instance) {
      TenantPackageTemplateService.instance = new TenantPackageTemplateService();
    }
    return TenantPackageTemplateService.instance;
  }

  public getServiceCachePatterns(): string[] {
    return [];
  }

  public async invalidateServiceCaches(): Promise<void> {
    // Apply/preview are uncached mutations — nothing to invalidate.
  }

  async applyTemplate(
    tenantId: string,
    packageKey: string,
    opts: { skipSamples?: boolean; dryRun?: boolean } = {},
  ): Promise<ApplyTemplateResult | { error: string }> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/tenants/${tenantId}/apply-template`,
        {
          method: 'POST',
          body: JSON.stringify({ packageKey, ...opts }),
        },
        undefined,
        0,
      );
      if (!result.success) {
        const error =
          typeof result.error === 'string' ? result.error : 'apply_failed';
        return { error };
      }
      return (result.data?.data ?? result.data) as ApplyTemplateResult;
    } catch (err: any) {
      return { error: err?.message || 'apply_failed' };
    }
  }
}

const tenantPackageTemplateService = TenantPackageTemplateService.getInstance();
export default tenantPackageTemplateService;
