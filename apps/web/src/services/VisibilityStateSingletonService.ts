/**
 * Visibility State Singleton Service
 *
 * Fetches the platform-native visibility-state strip from
 * GET /api/tenants/:tenantId/visibility-state — live operational truth
 * badges (claimed, connected, live, stale, missing) shown on the tenant
 * dashboard adjacent to the plan-summary layer.
 */

import { TenantApiSingleton } from '@/providers/base/TenantApiSingleton';
import { clientLogger } from '@/lib/client-logger';

export type VisibilityStatus = 'ok' | 'warning' | 'inactive' | 'blocked';

export interface VisibilityBadge {
  key: string;
  label: string;
  status: VisibilityStatus;
  detail?: string;
  link?: string;
  as_of?: string;
}

export interface VisibilityStateData {
  tenant_id: string;
  generated_at: string;
  badges: VisibilityBadge[];
}

class VisibilityStateSingletonService extends TenantApiSingleton {
  private static instance: VisibilityStateSingletonService;

  private constructor() {
    super('visibility-state-singleton', { ttl: 30 * 1000 });
  }

  public static getInstance(): VisibilityStateSingletonService {
    if (!VisibilityStateSingletonService.instance) {
      VisibilityStateSingletonService.instance = new VisibilityStateSingletonService();
    }
    return VisibilityStateSingletonService.instance;
  }

  public getServiceCachePatterns(): string[] {
    return ['visibility-state-*'];
  }

  public async invalidateServiceCaches(tenantId?: string): Promise<void> {
    if (tenantId) {
      this.invalidateCache(`visibility-state-${tenantId}`);
    } else {
      this.invalidateCache('visibility-state-*');
    }
  }

  async getVisibilityState(tenantId: string): Promise<VisibilityStateData | null> {
    if (!tenantId) return null;

    try {
      const result = await this.makeDefaultRequest<{ success: boolean; data: VisibilityStateData }>(
        `/api/tenants/${tenantId}/visibility-state`,
        {},
        `visibility-state-${tenantId}`,
        this.cacheTTL,
      );

      if (!result.success) {
        clientLogger.error('[VisibilityStateService] Failed to fetch visibility state:', { detail: (result as any).error });
        return null;
      }

      return (result as any).data?.data ?? null;
    } catch (error) {
      clientLogger.error('[VisibilityStateService] Error fetching visibility state:', { detail: error });
      return null;
    }
  }
}

export const visibilityStateService = VisibilityStateSingletonService.getInstance();
