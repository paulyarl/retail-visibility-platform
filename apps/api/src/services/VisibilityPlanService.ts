/**
 * Visibility Plan Service
 *
 * Tenant-scoped visibility plan (parent spec §15.4 / Slice 6.7, decisions in
 * §21 items 15–17): composes the published decision matrix, live
 * visibility-state badges, and persisted merchant requirements into
 * fit-gap recommendations.
 *
 * Provenance rule (spec §1443): requirements are only ever
 * 'merchant_declared' | 'operator_entered' | 'observed' — inferred state is
 * never written as intent. Every row carries a provenance JSONB
 * ({ actor, note, declared_at, evidence_ref? }).
 */

import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { getPublicMatrix, type MatrixSnapshot, type PublishedCell } from './DecisionMatrixService';
import { resolveVisibilityState, type VisibilityBadge } from './VisibilityStateService';

// ====================
// TYPES
// ====================

export type RequirementSource = 'merchant_declared' | 'operator_entered' | 'observed';
export type GoalStatus = 'declared' | 'in_progress' | 'satisfied' | 'waived' | 'archived';
export type ConstraintKey =
  | 'existing_website'
  | 'pos_system'
  | 'budget_posture'
  | 'subscription_aversion'
  | 'other';
export type ModeStrength = 'preferred' | 'acceptable' | 'avoid';

export interface Provenance {
  actor?: string;
  note?: string;
  declared_at: string;
  evidence_ref?: string;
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
  provenance: Provenance;
  declared_by: string | null;
  created_at: string;
  updated_at: string;
  milestones: GoalMilestone[];
}

export interface GoalMilestone {
  id: string;
  goal_id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'skipped';
  target_date: string | null;
  sort_order: number;
}

export interface TenantConstraint {
  id: string;
  tenant_id: string;
  constraint_key: ConstraintKey;
  constraint_value: string | null;
  note: string | null;
  status: 'active' | 'archived';
  source: RequirementSource;
  provenance: Provenance;
  declared_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModePreference {
  id: string;
  tenant_id: string;
  surface_key: string | null;
  mode_key: string;
  strength: ModeStrength;
  note: string | null;
  status: 'active' | 'archived';
  source: RequirementSource;
  provenance: Provenance;
  declared_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequirementsBundle {
  goals: SurfaceGoal[];
  constraints: TenantConstraint[];
  mode_preferences: ModePreference[];
}

export interface PlanRecommendation {
  surface_key: string;
  surface_label: string;
  goal_id: string;
  goal_title: string | null;
  goal_status: GoalStatus;
  /** Live badge state for the matching visibility surface, when one exists. */
  current_state?: { status: VisibilityBadge['status']; detail?: string; link?: string };
  /** Compatible published offers ranked by mode preference. */
  options: Array<{
    mode_key: string;
    mode_label: string;
    compatibility: string;
    offer_name: string | null;
    offer_price: string | null;
    cta_label: string | null;
    cta_href: string | null;
    preference: ModeStrength | 'neutral';
    notes: string | null;
  }>;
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

export interface VisibilityPlan {
  tenant_id: string;
  generated_at: string;
  matrix_source: MatrixSnapshot['source'];
  matrix_version: number | null;
  /** Surface/mode vocabulary for declaration UI — mirrors the matrix. */
  surfaces: Array<{ key: string; label: string }>;
  modes: Array<{ key: string; label: string }>;
  constraint_keys: ConstraintKey[];
  badges: VisibilityBadge[];
  /** Customer-visible deliverables — evidence for state/recommendations. */
  artifacts: PlanArtifact[];
  requirements: RequirementsBundle;
  recommendations: PlanRecommendation[];
}

// ====================
// VALIDATION SETS (vocabulary mirrors decision_matrix_* working tables)
// ====================

const GOAL_STATUSES: GoalStatus[] = ['declared', 'in_progress', 'satisfied', 'waived', 'archived'];
const SOURCES: RequirementSource[] = ['merchant_declared', 'operator_entered', 'observed'];
const CONSTRAINT_KEYS: ConstraintKey[] = [
  'existing_website',
  'pos_system',
  'budget_posture',
  'subscription_aversion',
  'other',
];
const MODE_STRENGTHS: ModeStrength[] = ['preferred', 'acceptable', 'avoid'];
const MILESTONE_STATUSES = ['pending', 'in_progress', 'done', 'skipped'] as const;

/** Matrix surface key → visibility-state badge key (for current_state). */
const SURFACE_TO_BADGE: Record<string, string> = {
  presence: 'presence',
  products: 'catalog',
  storefront: 'storefront',
  commerce: 'payments',
};

// ====================
// ERRORS
// ====================

export class PlanValidationError extends Error {
  constructor(public issues: string[]) {
    super(issues.join('; '));
    this.name = 'PlanValidationError';
  }
}

// ====================
// READS
// ====================

export async function listRequirements(tenantId: string): Promise<RequirementsBundle> {
  const [goals, constraints, prefs] = await Promise.all([
    prisma.tenant_surface_goals.findMany({
      where: { tenant_id: tenantId, status: { not: 'archived' } },
      orderBy: [{ weight: 'desc' }, { created_at: 'asc' }],
      include: { milestones: { orderBy: { sort_order: 'asc' } } },
    }),
    prisma.tenant_constraints.findMany({
      where: { tenant_id: tenantId, status: 'active' },
      orderBy: { created_at: 'asc' },
    }),
    prisma.tenant_mode_preferences.findMany({
      where: { tenant_id: tenantId, status: 'active' },
      orderBy: { created_at: 'asc' },
    }),
  ]);

  return {
    goals: goals.map(serializeGoal),
    constraints: constraints.map(serializeConstraint),
    mode_preferences: prefs.map(serializePref),
  };
}

export async function getVisibilityPlan(tenantId: string): Promise<VisibilityPlan | null> {
  const tenant = await prisma.tenants.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) return null;

  const [requirements, state, matrix, artifacts] = await Promise.all([
    listRequirements(tenantId),
    resolveVisibilityState(tenantId),
    getPublicMatrix(),
    fetchArtifacts(tenantId),
  ]);

  return {
    tenant_id: tenantId,
    generated_at: new Date().toISOString(),
    matrix_source: matrix.source,
    matrix_version: matrix.version ?? null,
    surfaces: matrix.surfaces.map((s) => ({ key: s.key, label: s.label })),
    modes: matrix.modes.map((m) => ({ key: m.key, label: m.label })),
    constraint_keys: CONSTRAINT_KEYS,
    badges: state?.badges ?? [],
    artifacts,
    requirements,
    recommendations: buildRecommendations(requirements, state?.badges ?? [], matrix),
  };
}

/**
 * Customer-visible deliverables for the tenant — the only artifact class
 * allowed to evidence merchant-facing recommendations (spec §15.4:
 * internal/restricted material must not leak into tenant scope).
 */
async function fetchArtifacts(tenantId: string): Promise<PlanArtifact[]> {
  const rows = await prisma.mkt_deliverables_list.findMany({
    where: {
      visibility_class: 'customer',
      mkt_campaigns_list: { tenant_id: tenantId },
    },
    select: {
      id: true,
      deliverable_type: true,
      file_name: true,
      status: true,
      visibility_class: true,
      delivered_at: true,
      campaign_id: true,
    },
    orderBy: { delivered_at: 'desc' },
    take: 10,
  }).catch(() => []);

  return rows.map((r) => ({
    id: r.id,
    deliverable_type: r.deliverable_type,
    file_name: r.file_name,
    status: r.status,
    visibility_class: r.visibility_class,
    delivered_at: r.delivered_at?.toISOString() ?? null,
    campaign_id: r.campaign_id,
  }));
}

// ====================
// WRITES — goals
// ====================

export async function createGoal(
  tenantId: string,
  input: {
    surface_key: string;
    title?: string;
    target_date?: string;
    weight?: number;
    parent_id?: string;
    source: RequirementSource;
    note?: string;
    evidence_ref?: string;
  },
  actor: string | undefined,
): Promise<SurfaceGoal> {
  await assertSurfaceKey(input.surface_key);
  const issues: string[] = [];
  if (input.parent_id) {
    const parent = await prisma.tenant_surface_goals.findFirst({
      where: { id: input.parent_id, tenant_id: tenantId },
    });
    if (!parent) issues.push('parent_id does not reference a goal for this tenant');
  }
  if (input.weight !== undefined && (input.weight < 1 || input.weight > 10)) {
    issues.push('weight must be between 1 and 10');
  }
  if (issues.length) throw new PlanValidationError(issues);

  const row = await prisma.tenant_surface_goals.create({
    data: {
      tenant_id: tenantId,
      surface_key: input.surface_key,
      title: input.title ?? null,
      target_date: input.target_date ? new Date(input.target_date) : null,
      weight: input.weight ?? 1,
      parent_id: input.parent_id ?? null,
      source: input.source,
      provenance: provenanceOf(actor, input.note, input.evidence_ref),
      declared_by: actor ?? null,
    },
    include: { milestones: true },
  });
  return serializeGoal(row);
}

export async function updateGoal(
  tenantId: string,
  goalId: string,
  patch: {
    title?: string | null;
    status?: GoalStatus;
    progress?: number;
    weight?: number;
    target_date?: string | null;
    note?: string;
  },
  actor: string | undefined,
): Promise<SurfaceGoal | null> {
  const existing = await prisma.tenant_surface_goals.findFirst({
    where: { id: goalId, tenant_id: tenantId },
  });
  if (!existing) return null;

  const issues: string[] = [];
  if (patch.status && !GOAL_STATUSES.includes(patch.status)) issues.push(`invalid status '${patch.status}'`);
  if (patch.progress !== undefined && (patch.progress < 0 || patch.progress > 100)) issues.push('progress must be 0–100');
  if (patch.weight !== undefined && (patch.weight < 1 || patch.weight > 10)) issues.push('weight must be 1–10');
  if (issues.length) throw new PlanValidationError(issues);

  const row = await prisma.tenant_surface_goals.update({
    where: { id: goalId },
    data: {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
      ...(patch.weight !== undefined ? { weight: patch.weight } : {}),
      ...(patch.target_date !== undefined
        ? { target_date: patch.target_date ? new Date(patch.target_date) : null }
        : {}),
      updated_at: new Date(),
    },
    include: { milestones: { orderBy: { sort_order: 'asc' } } },
  });
  return serializeGoal(row);
}

export async function archiveGoal(tenantId: string, goalId: string): Promise<boolean> {
  const res = await prisma.tenant_surface_goals.updateMany({
    where: { id: goalId, tenant_id: tenantId },
    data: { status: 'archived', updated_at: new Date() },
  });
  return res.count > 0;
}

export async function addMilestone(
  tenantId: string,
  goalId: string,
  input: { title: string; target_date?: string; sort_order?: number },
): Promise<GoalMilestone | null> {
  const goal = await prisma.tenant_surface_goals.findFirst({
    where: { id: goalId, tenant_id: tenantId },
  });
  if (!goal) return null;
  const row = await prisma.tenant_goal_milestones.create({
    data: {
      goal_id: goalId,
      title: input.title,
      target_date: input.target_date ? new Date(input.target_date) : null,
      sort_order: input.sort_order ?? 0,
    },
  });
  return serializeMilestone(row);
}

export async function updateMilestone(
  tenantId: string,
  goalId: string,
  milestoneId: string,
  patch: { title?: string; status?: string; target_date?: string | null; sort_order?: number },
): Promise<GoalMilestone | null> {
  const goal = await prisma.tenant_surface_goals.findFirst({
    where: { id: goalId, tenant_id: tenantId },
  });
  if (!goal) return null;
  if (patch.status && !MILESTONE_STATUSES.includes(patch.status as any)) {
    throw new PlanValidationError([`invalid milestone status '${patch.status}'`]);
  }
  const res = await prisma.tenant_goal_milestones.updateMany({
    where: { id: milestoneId, goal_id: goalId },
    data: {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.target_date !== undefined
        ? { target_date: patch.target_date ? new Date(patch.target_date) : null }
        : {}),
      ...(patch.sort_order !== undefined ? { sort_order: patch.sort_order } : {}),
      updated_at: new Date(),
    },
  });
  if (res.count === 0) return null;
  const row = await prisma.tenant_goal_milestones.findUnique({ where: { id: milestoneId } });
  return row ? serializeMilestone(row) : null;
}

// ====================
// WRITES — constraints
// ====================

export async function createConstraint(
  tenantId: string,
  input: {
    constraint_key: ConstraintKey;
    constraint_value?: string;
    note?: string;
    source: RequirementSource;
    evidence_ref?: string;
  },
  actor: string | undefined,
): Promise<TenantConstraint> {
  if (!CONSTRAINT_KEYS.includes(input.constraint_key)) {
    throw new PlanValidationError([`invalid constraint_key '${input.constraint_key}'`]);
  }
  const row = await prisma.tenant_constraints.create({
    data: {
      tenant_id: tenantId,
      constraint_key: input.constraint_key,
      constraint_value: input.constraint_value ?? null,
      note: input.note ?? null,
      source: input.source,
      provenance: provenanceOf(actor, input.note, input.evidence_ref),
      declared_by: actor ?? null,
    },
  });
  return serializeConstraint(row);
}

export async function updateConstraint(
  tenantId: string,
  id: string,
  patch: { constraint_value?: string | null; note?: string | null; status?: 'active' | 'archived' },
): Promise<TenantConstraint | null> {
  const existing = await prisma.tenant_constraints.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) return null;
  if (patch.status && !['active', 'archived'].includes(patch.status)) {
    throw new PlanValidationError([`invalid status '${patch.status}'`]);
  }
  const row = await prisma.tenant_constraints.update({
    where: { id },
    data: {
      ...(patch.constraint_value !== undefined ? { constraint_value: patch.constraint_value } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      updated_at: new Date(),
    },
  });
  return serializeConstraint(row);
}

// ====================
// WRITES — mode preferences
// ====================

export async function createModePreference(
  tenantId: string,
  input: {
    surface_key?: string | null;
    mode_key: string;
    strength?: ModeStrength;
    note?: string;
    source: RequirementSource;
    evidence_ref?: string;
  },
  actor: string | undefined,
): Promise<ModePreference> {
  if (input.surface_key) await assertSurfaceKey(input.surface_key);
  await assertModeKey(input.mode_key);
  if (input.strength && !MODE_STRENGTHS.includes(input.strength)) {
    throw new PlanValidationError([`invalid strength '${input.strength}'`]);
  }
  const row = await prisma.tenant_mode_preferences.create({
    data: {
      tenant_id: tenantId,
      surface_key: input.surface_key ?? null,
      mode_key: input.mode_key,
      strength: input.strength ?? 'preferred',
      note: input.note ?? null,
      source: input.source,
      provenance: provenanceOf(actor, input.note, input.evidence_ref),
      declared_by: actor ?? null,
    },
  });
  return serializePref(row);
}

export async function updateModePreference(
  tenantId: string,
  id: string,
  patch: { strength?: ModeStrength; note?: string | null; status?: 'active' | 'archived' },
): Promise<ModePreference | null> {
  const existing = await prisma.tenant_mode_preferences.findFirst({ where: { id, tenant_id: tenantId } });
  if (!existing) return null;
  if (patch.strength && !MODE_STRENGTHS.includes(patch.strength)) {
    throw new PlanValidationError([`invalid strength '${patch.strength}'`]);
  }
  const row = await prisma.tenant_mode_preferences.update({
    where: { id },
    data: {
      ...(patch.strength ? { strength: patch.strength } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      updated_at: new Date(),
    },
  });
  return serializePref(row);
}

// ====================
// RECOMMENDATION ENGINE (v1 — honest, evidence-linked, no invention)
// ====================

function buildRecommendations(
  reqs: RequirementsBundle,
  badges: VisibilityBadge[],
  matrix: MatrixSnapshot,
): PlanRecommendation[] {
  const badgeByKey = new Map(badges.map((b) => [b.key, b]));
  const modeLabel = new Map(matrix.modes.map((m) => [m.key, m.label]));

  // Preference lookup: surface-specific wins over global.
  const prefFor = (surfaceKey: string, modeKey: string): ModeStrength | 'neutral' => {
    const specific = reqs.mode_preferences.find(
      (p) => p.surface_key === surfaceKey && p.mode_key === modeKey,
    );
    const global = reqs.mode_preferences.find((p) => p.surface_key === null && p.mode_key === modeKey);
    return (specific ?? global)?.strength ?? 'neutral';
  };

  const rank = { preferred: 0, neutral: 1, acceptable: 2, avoid: 3 } as const;

  return reqs.goals
    .filter((g) => g.status !== 'satisfied' && g.status !== 'waived' && g.status !== 'archived')
    .map((goal) => {
      const badgeKey = SURFACE_TO_BADGE[goal.surface_key];
      const badge = badgeKey ? badgeByKey.get(badgeKey) : undefined;
      const cells = matrix.cells
        .filter((c) => c.surface_key === goal.surface_key && c.compatibility === 'compatible')
        .map((c) => ({
          mode_key: c.mode_key,
          mode_label: modeLabel.get(c.mode_key) ?? c.mode_key,
          compatibility: c.compatibility,
          offer_name: offerName(c),
          offer_price: offerPrice(c),
          cta_label: c.cta_label,
          cta_href: c.cta_href,
          preference: prefFor(goal.surface_key, c.mode_key),
          notes: c.notes,
        }))
        .sort((a, b) => rank[a.preference] - rank[b.preference]);

      return {
        surface_key: goal.surface_key,
        surface_label: matrix.surfaces.find((s) => s.key === goal.surface_key)?.label ?? goal.surface_key,
        goal_id: goal.id,
        goal_title: goal.title,
        goal_status: goal.status,
        current_state: badge
          ? { status: badge.status, detail: badge.detail, link: badge.link }
          : undefined,
        options: cells,
      };
    });
}

function offerName(cell: PublishedCell): string | null {
  return cell.offer?.name ?? null;
}

function offerPrice(cell: PublishedCell): string | null {
  const o = cell.offer;
  if (!o || o.price_cents == null) return o?.billing === 'none' ? 'Free' : null;
  const dollars = (o.price_cents / 100).toFixed(o.price_cents % 100 === 0 ? 0 : 2);
  if (o.billing === 'subscription') return `$${dollars}/mo`;
  if (o.billing === 'one_time' || o.billing === 'once') return `$${dollars} once`;
  return `$${dollars}`;
}

// ====================
// VALIDATION HELPERS
// ====================

async function assertSurfaceKey(key: string): Promise<void> {
  const row = await prisma.decision_matrix_surfaces.findUnique({ where: { key } });
  if (!row || !row.is_active) {
    throw new PlanValidationError([`unknown or inactive surface_key '${key}'`]);
  }
}

async function assertModeKey(key: string): Promise<void> {
  const row = await prisma.decision_matrix_modes.findUnique({ where: { key } });
  if (!row || !row.is_operational) {
    throw new PlanValidationError([`unknown or non-operational mode_key '${key}'`]);
  }
}

function provenanceOf(actor: string | undefined, note: string | undefined, evidenceRef?: string): Prisma.InputJsonObject {
  return {
    actor,
    note,
    declared_at: new Date().toISOString(),
    ...(evidenceRef ? { evidence_ref: evidenceRef } : {}),
  };
}

// ====================
// SERIALIZERS
// ====================

function serializeGoal(row: any): SurfaceGoal {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    surface_key: row.surface_key,
    title: row.title,
    status: row.status,
    progress: row.progress,
    weight: row.weight,
    target_date: row.target_date ? new Date(row.target_date).toISOString().slice(0, 10) : null,
    parent_id: row.parent_id,
    source: row.source,
    provenance: row.provenance ?? {},
    declared_by: row.declared_by,
    created_at: row.created_at?.toISOString?.() ?? row.created_at,
    updated_at: row.updated_at?.toISOString?.() ?? row.updated_at,
    milestones: (row.milestones ?? []).map(serializeMilestone),
  };
}

function serializeMilestone(row: any): GoalMilestone {
  return {
    id: row.id,
    goal_id: row.goal_id,
    title: row.title,
    status: row.status,
    target_date: row.target_date ? new Date(row.target_date).toISOString().slice(0, 10) : null,
    sort_order: row.sort_order,
  };
}

function serializeConstraint(row: any): TenantConstraint {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    constraint_key: row.constraint_key,
    constraint_value: row.constraint_value,
    note: row.note,
    status: row.status,
    source: row.source,
    provenance: row.provenance ?? {},
    declared_by: row.declared_by,
    created_at: row.created_at?.toISOString?.() ?? row.created_at,
    updated_at: row.updated_at?.toISOString?.() ?? row.updated_at,
  };
}

function serializePref(row: any): ModePreference {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    surface_key: row.surface_key,
    mode_key: row.mode_key,
    strength: row.strength,
    note: row.note,
    status: row.status,
    source: row.source,
    provenance: row.provenance ?? {},
    declared_by: row.declared_by,
    created_at: row.created_at?.toISOString?.() ?? row.created_at,
    updated_at: row.updated_at?.toISOString?.() ?? row.updated_at,
  };
}
