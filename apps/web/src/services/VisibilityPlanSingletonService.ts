/**
 * Visibility Plan Singleton Service
 *
 * Fetches the tenant-scoped visibility plan from
 * GET /api/tenants/:tenantId/visibility-plan — published decision matrix ×
 * live visibility-state badges × persisted merchant requirements →
 * fit-gap recommendations (spec §15.4 / Slice 6.7).
 */

import { TenantApiSingleton } from '@/providers/base/TenantApiSingleton';
import { clientLogger } from '@/lib/client-logger';

export type RequirementSource = 'merchant_declared' | 'operator_entered' | 'observed';
export type GoalStatus = 'declared' | 'in_progress' | 'satisfied' | 'waived' | 'archived';
export type ModeStrength = 'preferred' | 'acceptable' | 'avoid';

export interface GoalMilestone {
  id: string;
  goal_id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'skipped';
  target_date: string | null;
  sort_order: number;
}

export interface SurfaceGoal {
  id: string;
  tenant_id: string;
  surface_key: string;
  title: string | null;
  status: GoalStatus;
  progress: number;
  weight: number;
  target_date: string | null;
  parent_id: string | null;
  source: RequirementSource;
  provenance: Record<string, unknown>;
  declared_by: string | null;
  milestones: GoalMilestone[];
}

export interface TenantConstraint {
  id: string;
  constraint_key: string;
  constraint_value: string | null;
  note: string | null;
  status: string;
  source: RequirementSource;
}

export interface ModePreference {
  id: string;
  surface_key: string | null;
  mode_key: string;
  strength: ModeStrength;
  status: string;
  source: RequirementSource;
}

export interface RequirementsBundle {
  goals: SurfaceGoal[];
  constraints: TenantConstraint[];
  mode_preferences: ModePreference[];
}

export interface VisibilityBadge {
  key: string;
  label: string;
  status: 'ok' | 'warning' | 'inactive' | 'blocked';
  detail?: string;
  link?: string;
}

export interface PlanOption {
  mode_key: string;
  mode_label: string;
  compatibility: string;
  offer_name: string | null;
  offer_price: string | null;
  cta_label: string | null;
  cta_href: string | null;
  preference: ModeStrength | 'neutral';
  notes: string | null;
}

export interface PlanRecommendation {
  surface_key: string;
  surface_label: string;
  goal_id: string;
  goal_title: string | null;
  goal_status: GoalStatus;
  current_state?: { status: string; detail?: string; link?: string };
  options: PlanOption[];
}

export interface PlanArtifact {
  id: string;
  deliverable_type: string;
  file_name: string;
  status: string;
  visibility_class: string;
  delivered_at: string | null;
  campaign_id: string;
}

export interface VisibilityPlanData {
  tenant_id: string;
  generated_at: string;
  matrix_source: 'published' | 'contract_fallback';
  matrix_version: number | null;
  surfaces: Array<{ key: string; label: string }>;
  badges: VisibilityBadge[];
  artifacts: PlanArtifact[];
  requirements: RequirementsBundle;
  recommendations: PlanRecommendation[];
}

class VisibilityPlanSingletonService extends TenantApiSingleton {
  private static instance: VisibilityPlanSingletonService;

  private constructor() {
    super('visibility-plan-singleton', { ttl: 60 * 1000 });
  }

  public static getInstance(): VisibilityPlanSingletonService {
    if (!VisibilityPlanSingletonService.instance) {
      VisibilityPlanSingletonService.instance = new VisibilityPlanSingletonService();
    }
    return VisibilityPlanSingletonService.instance;
  }

  public getServiceCachePatterns(): string[] {
    return ['visibility-plan-*', 'visibility-state-*'];
  }

  public async invalidateServiceCaches(tenantId?: string): Promise<void> {
    if (tenantId) {
      this.invalidateCache(`visibility-plan-${tenantId}`);
    } else {
      this.invalidateCache('visibility-plan-*');
    }
  }

  async getPlan(tenantId: string): Promise<VisibilityPlanData | null> {
    if (!tenantId) return null;
    try {
      const result = await this.makeDefaultRequest<{ success: boolean; data: VisibilityPlanData }>(
        `/api/tenants/${tenantId}/visibility-plan`,
        {},
        `visibility-plan-${tenantId}`,
        this.cacheTTL,
      );
      if (!result.success) {
        clientLogger.error('[VisibilityPlanService] Failed to fetch plan:', { detail: (result as any).error });
        return null;
      }
      return (result as any).data?.data ?? null;
    } catch (error) {
      clientLogger.error('[VisibilityPlanService] Error fetching plan:', { detail: error });
      return null;
    }
  }

  async declareGoal(
    tenantId: string,
    input: { surface_key: string; title?: string; note?: string },
  ): Promise<{ success: boolean; error?: string; issues?: string[] }> {
    try {
      const result = await this.makeDefaultRequest<{ success: boolean; error?: string; issues?: string[] }>(
        `/api/tenants/${tenantId}/visibility-requirements/goals`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...input, source: 'merchant_declared' }),
        },
        undefined,
        0,
      );
      const ok = result.success && (result as any).data?.success !== false;
      if (ok) await this.invalidateServiceCaches(tenantId);
      return {
        success: ok,
        error: (result as any).data?.error ?? (result as any).error,
        issues: (result as any).data?.issues,
      };
    } catch (error) {
      clientLogger.error('[VisibilityPlanService] Error declaring goal:', { detail: error });
      return { success: false };
    }
  }
}

export const visibilityPlanService = VisibilityPlanSingletonService.getInstance();
