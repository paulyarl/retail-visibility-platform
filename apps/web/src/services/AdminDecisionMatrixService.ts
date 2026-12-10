/**
 * Admin Decision Matrix Service (Slice 6.5)
 *
 * Admin CRUD + publish/rollback for the decision matrix control plane via
 * /api/admin/decision-matrix. Mirrors DecisionMatrixService on the API.
 */

import { AdminApiSingleton } from '../providers/base/AdminApiSingleton';

export interface MatrixSurface {
  id: string;
  key: string;
  label: string;
  description: string | null;
  journey_stage: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MatrixMode {
  id: string;
  key: string;
  label: string;
  description: string | null;
  is_operational: boolean;
  fulfillment_kind: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MatrixCell {
  id: string;
  surface_id: string;
  mode_id: string;
  surface_key: string | null;
  mode_key: string | null;
  compatibility: 'compatible' | 'unsupported' | 'hidden';
  tier_key: string | null;
  feature_key: string | null;
  cta_label: string | null;
  cta_href: string | null;
  evidence: unknown[];
  notes: string | null;
  sort_order: number;
}

export interface MatrixRelease {
  id: string;
  version: number;
  status: 'draft' | 'published' | 'superseded' | 'rolled_back';
  published_by: string | null;
  published_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface MatrixAuditEntry {
  id: string;
  actor: string | null;
  action: string;
  entity_key: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface WorkingSet {
  surfaces: MatrixSurface[];
  modes: MatrixMode[];
  cells: MatrixCell[];
  latestRelease: MatrixRelease | null;
}

export interface PublishIssue {
  surface_key: string;
  mode_key: string;
  code: string;
  message: string;
}

class AdminDecisionMatrixService extends AdminApiSingleton {
  private static instance: AdminDecisionMatrixService;

  private constructor() {
    super('AdminDecisionMatrixService');
  }

  static getInstance(): AdminDecisionMatrixService {
    if (!AdminDecisionMatrixService.instance) {
      AdminDecisionMatrixService.instance = new AdminDecisionMatrixService();
    }
    return AdminDecisionMatrixService.instance;
  }

  private async req<T>(path: string, options?: RequestInit, cacheKey?: string): Promise<T> {
    const result = await this.makeDefaultRequest<T>(
      `/api/admin/decision-matrix${path}`,
      options ?? {},
      cacheKey ?? `admin-decision-matrix-${path}-${Date.now()}`,
      options?.method ? 0 : this.cacheTTL,
    );
    if (!result.success) {
      const err: any = new Error(typeof result.error === 'string' ? result.error : 'request_failed');
      err.payload = result.data;
      throw err;
    }
    return result.data as T;
  }

  async getWorkingSet(): Promise<WorkingSet> {
    const data = await this.req<any>('', {}, 'admin-decision-matrix-working');
    return {
      surfaces: data.surfaces ?? [],
      modes: data.modes ?? [],
      cells: data.cells ?? [],
      latestRelease: data.latestRelease ?? null,
    };
  }

  async upsertSurface(input: Partial<MatrixSurface> & { key: string; label: string }) {
    return this.req('/surfaces', { method: 'PUT', body: JSON.stringify(input) });
  }

  async upsertMode(input: Partial<MatrixMode> & { key: string; label: string }) {
    return this.req('/modes', { method: 'PUT', body: JSON.stringify(input) });
  }

  async upsertCell(input: Partial<MatrixCell> & { surface_key: string; mode_key: string }) {
    return this.req('/cells', { method: 'PUT', body: JSON.stringify(input) });
  }

  async publish(notes?: string) {
    return this.req<{ release: MatrixRelease }>('/publish', {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  }

  async listReleases(): Promise<MatrixRelease[]> {
    const data = await this.req<any>('/releases');
    return data.releases ?? [];
  }

  async rollback(version: number) {
    return this.req(`/releases/${version}/rollback`, { method: 'POST', body: '{}' });
  }

  async listAudit(): Promise<MatrixAuditEntry[]> {
    const data = await this.req<any>('/audit');
    return data.entries ?? [];
  }
}

export const adminDecisionMatrixService = AdminDecisionMatrixService.getInstance();
