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
  slot: number;
  compatibility: 'compatible' | 'unsupported' | 'hidden';
  package_key: string | null;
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

// ─── Slice 6.7 — options picklists + publish preview ──────────────────────

export interface PackageOption {
  package_key: string;
  display_name: string | null;
  expected_tier_key: string | null;
  scope: 'tenant' | 'organization';
  public_key: string | null;
  auto_apply: boolean;
}

export interface TierOption {
  tier_key: string;
  display_name: string | null;
  price_monthly: number | null;
  db_active: boolean;
  tier_class: 'active' | 'inactive_legacy' | 'contract' | 'unknown';
  in_contract: boolean;
}

export interface FeatureOption {
  feature_key: string;
  marketing_name: string | null;
  price_cents: number | null;
  billing_cycle: string | null;
}

export interface MatrixOptions {
  packages: PackageOption[];
  tiers: TierOption[];
  features: FeatureOption[];
}

export interface PreviewCombo {
  surface_key: string;
  mode_key: string;
  offers: string[];
}

export interface PublishPreview {
  ok: boolean;
  issues: PublishIssue[];
  nextVersion: number;
  currentSource: 'published' | 'contract_fallback';
  currentVersion: number;
  diff: {
    added: PreviewCombo[];
    removed: PreviewCombo[];
    changed: Array<{ surface_key: string; mode_key: string; from: string[]; to: string[] }>;
  };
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

  async getWorkingSet(includeInactive = false): Promise<WorkingSet> {
    const data = await this.req<any>(
      includeInactive ? '?all=1' : '',
      {},
      `admin-decision-matrix-working-${includeInactive ? 'all' : 'active'}`,
    );
    return {
      surfaces: data.surfaces ?? [],
      modes: data.modes ?? [],
      cells: data.cells ?? [],
      latestRelease: data.latestRelease ?? null,
    };
  }

  async getOptions(): Promise<MatrixOptions> {
    const data = await this.req<any>('/options', {}, 'admin-decision-matrix-options');
    return {
      packages: data.packages ?? [],
      tiers: data.tiers ?? [],
      features: data.features ?? [],
    };
  }

  async preview(): Promise<PublishPreview> {
    return this.req<PublishPreview>('/preview');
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
