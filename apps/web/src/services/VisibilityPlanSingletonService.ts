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
  modes: Array<{ key: string; label: string }>;
  constraint_keys: string[];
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

  private async mutate<T>(
    tenantId: string,
    path: string,
    method: 'POST' | 'PATCH',
    body: Record<string, unknown>,
  ): Promise<{ success: boolean; data?: T; error?: string; issues?: string[] }> {
    try {
      const result = await this.makeDefaultRequest<{ success: boolean; data?: T; error?: string; issues?: string[] }>(
        `/api/tenants/${tenantId}/visibility-requirements/${path}`,
        {
          method,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        undefined,
        0,
      );
      const payload = (result as any).data;
      const ok = result.success && payload?.success !== false;
      if (ok) await this.invalidateServiceCaches(tenantId);
      return {
        success: ok,
        data: payload?.data,
        error: payload?.error ?? (result as any).error,
        issues: payload?.issues,
      };
    } catch (error) {
      clientLogger.error('[VisibilityPlanService] Mutation failed:', { detail: error });
      return { success: false };
    }
  }

  async declareGoal(
    tenantId: string,
    input: { surface_key: string; title?: string; note?: string },
  ): Promise<{ success: boolean; error?: string; issues?: string[] }> {
    const res = await this.mutate(tenantId, 'goals', 'POST', { ...input, source: 'merchant_declared' });
    return { success: res.success, error: res.error, issues: res.issues };
  }

  async updateGoal(
    tenantId: string,
    goalId: string,
    patch: { status?: GoalStatus; progress?: number; title?: string | null; target_date?: string | null },
  ) {
    return this.mutate(tenantId, `goals/${goalId}`, 'PATCH', patch);
  }

  async archiveGoal(tenantId: string, goalId: string) {
    return this.mutate(tenantId, `goals/${goalId}/archive`, 'POST', {});
  }

  async addMilestone(tenantId: string, goalId: string, input: { title: string; target_date?: string }) {
    return this.mutate(tenantId, `goals/${goalId}/milestones`, 'POST', input);
  }

  async updateMilestone(
    tenantId: string,
    goalId: string,
    milestoneId: string,
    patch: { status?: string; title?: string },
  ) {
    return this.mutate(tenantId, `goals/${goalId}/milestones/${milestoneId}`, 'PATCH', patch);
  }

  async createConstraint(
    tenantId: string,
    input: { constraint_key: string; constraint_value?: string; note?: string },
  ) {
    return this.mutate(tenantId, 'constraints', 'POST', { ...input, source: 'merchant_declared' });
  }

  async archiveConstraint(tenantId: string, id: string) {
    return this.mutate(tenantId, `constraints/${id}`, 'PATCH', { status: 'archived' });
  }

  async createModePreference(
    tenantId: string,
    input: { surface_key?: string | null; mode_key: string; strength?: ModeStrength; note?: string },
  ) {
    return this.mutate(tenantId, 'mode-preferences', 'POST', { ...input, source: 'merchant_declared' });
  }

  async archiveModePreference(tenantId: string, id: string) {
    return this.mutate(tenantId, `mode-preferences/${id}`, 'PATCH', { status: 'archived' });
  }
}

export const visibilityPlanService = VisibilityPlanSingletonService.getInstance();
