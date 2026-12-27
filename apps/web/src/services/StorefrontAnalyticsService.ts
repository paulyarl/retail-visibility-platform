/**
 * Storefront Analytics Service (Frontend Singleton)
 *
 * Fetches the storefront click lane rollup — clicks written by
 * trackStorefrontClick / trackStorefrontProductClick into
 * user_behavior_simple (page_type='storefront', context->>'event'='click').
 * Used by the tenant dashboard StorefrontClicksCard.
 */

import { TenantApiSingleton } from '@/providers/base/TenantApiSingleton';

export interface StorefrontClickLane {
  tenantId: string | null;
  windowDays: number;
  totals: {
    clicks: number;
    sessions: number;
    views: number;
    clickThroughPct: number | null;
  };
  byTarget: Array<{ target: string; clicks: number; sessions: number }>;
  topDetails: Array<{ target: string; detail: string; clicks: number }>;
  topProducts: Array<{ productId: string; name: string | null; clicks: number }>;
  daily: Array<{ day: string; clicks: number }>;
}

class StorefrontAnalyticsServiceClass extends TenantApiSingleton {
  private static instance: StorefrontAnalyticsServiceClass;

  private constructor() {
    super('storefront-analytics-singleton', { ttl: 5 * 60 * 1000 });
  }

  public static getInstance(): StorefrontAnalyticsServiceClass {
    if (!StorefrontAnalyticsServiceClass.instance) {
      StorefrontAnalyticsServiceClass.instance = new StorefrontAnalyticsServiceClass();
    }
    return StorefrontAnalyticsServiceClass.instance;
  }

  public getServiceCachePatterns(): string[] {
    return ['storefront-clicks-*'];
  }

  public async invalidateServiceCaches(tenantId?: string): Promise<void> {
    if (tenantId) {
      this.invalidateCache(`storefront-clicks-${tenantId}`);
    }
  }

  async getStorefrontClicks(
    tenantId: string,
    period: 'day' | 'week' | 'month' | 'quarter' | 'year' = 'month'
  ): Promise<StorefrontClickLane> {
    const result = await this.makeDefaultRequest<StorefrontClickLane>(
      `/api/tenants/${tenantId}/storefront-clicks?period=${period}`,
      {},
      `storefront-clicks-${tenantId}-${period}`,
      this.cacheTTL,
      { context: this.defaultContext, isolation: this.defaultIsolation, tenantId }
    );
    if (!result.success || !result.data) {
      const errMsg = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errMsg || 'Failed to fetch storefront click analytics');
    }
    return result.data;
  }
}

export const storefrontAnalyticsService = StorefrontAnalyticsServiceClass.getInstance();
export default storefrontAnalyticsService;
