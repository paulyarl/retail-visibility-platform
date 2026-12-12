/**
 * Sample Catalog Service — merchant-facing affordance over package-template
 * sample items (source='TEMPLATE_DEMO'), TENANT_PACKAGE_TEMPLATE_SPEC §6.
 *
 * The samples are scaffolding a template ships with: labeled, never POS-
 * mappable. The merchant replaces them when real inventory is connected,
 * or converts them to real items they curate.
 */

import { TenantApiSingleton } from '@/providers/base/TenantApiSingleton';

export interface SampleCatalogStatus {
  success: boolean;
  demo_items_remaining: number;
  first_real_item_at: string | null;
}

class SampleCatalogService extends TenantApiSingleton {
  private static instance: SampleCatalogService;

  private constructor() {
    super('sample-catalog-service', { ttl: 30 * 1000 });
  }

  static getInstance(): SampleCatalogService {
    if (!SampleCatalogService.instance) {
      SampleCatalogService.instance = new SampleCatalogService();
    }
    return SampleCatalogService.instance;
  }

  public getServiceCachePatterns(): string[] {
    return ['sample-catalog-status'];
  }

  public async invalidateServiceCaches(tenantId?: string): Promise<void> {
    await this.invalidateCachePattern(
      tenantId ? `sample-catalog-status-${tenantId}*` : 'sample-catalog-status*',
    );
  }

  async getStatus(tenantId: string): Promise<SampleCatalogStatus | null> {
    const response = await this.makeDefaultRequest<SampleCatalogStatus>(
      `/api/tenants/${tenantId}/sample-catalog`,
      {},
      `sample-catalog-status-${tenantId}`,
      30 * 1000,
    );
    return response?.data ?? null;
  }

  /** Remove all sample items (merchant connected real inventory). */
  async replace(tenantId: string): Promise<{ deleted: number } | null> {
    const response = await this.makeDefaultRequest<{ success: boolean; deleted: number }>(
      `/api/tenants/${tenantId}/sample-catalog/replace`,
      { method: 'POST' },
    );
    await this.invalidateServiceCaches(tenantId);
    return response?.data ? { deleted: response.data.deleted } : null;
  }

  /** Claim every remaining sample as a real (MANUAL) item. */
  async convertAll(tenantId: string): Promise<{ converted: number } | null> {
    const response = await this.makeDefaultRequest<{ success: boolean; converted: number }>(
      `/api/tenants/${tenantId}/sample-catalog/convert-all`,
      { method: 'POST' },
    );
    await this.invalidateServiceCaches(tenantId);
    return response?.data ? { converted: response.data.converted } : null;
  }

  /** Convert one sample to real, applying the merchant's edits. */
  async convertItem(
    tenantId: string,
    itemId: string,
    edits: Record<string, unknown> = {},
  ): Promise<boolean> {
    const response = await this.makeDefaultRequest<{ success: boolean }>(
      `/api/tenants/${tenantId}/sample-catalog/items/${itemId}/convert`,
      {
        method: 'POST',
        body: JSON.stringify({ edits }),
      },
    );
    await this.invalidateServiceCaches(tenantId);
    return !!response?.data?.success;
  }
}

export const sampleCatalogService = SampleCatalogService.getInstance();
