/**
 * DecisionMatrixService — Slice 6 control plane for the public decision matrix.
 *
 * Model (spec §4.3 / §6.0, operator decision 2026-12-16):
 *   surface = what the merchant wants (visibility priority)
 *   mode    = how they obtain/pay (free | one_time | subscription | assisted)
 *
 * Working tables (decision_matrix_surfaces/modes/cells) are the admin draft.
 * `decision_matrix_releases` holds immutable published snapshots; the public
 * endpoint serves the latest 'published' release, or a contract-derived
 * fallback when nothing has been published yet.
 *
 * Prices are resolved at publish time and frozen into the snapshot — cells
 * never store price, so the matrix cannot drift from billing truth.
 *
 * Spec: docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md §15.4, Slice 6.
 */

import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { logger } from '../logger';
import contract from '../../../../shared/tier-contract.json';

// ─── Types ────────────────────────────────────────────────────────────────

export interface MatrixSurface {
  key: string;
  label: string;
  description: string | null;
  journey_stage: string | null;
  sort_order: number;
}

export interface MatrixMode {
  key: string;
  label: string;
  description: string | null;
  is_operational: boolean;
  fulfillment_kind: string | null;
  sort_order: number;
}

export interface MatrixCell {
  surface_key: string;
  mode_key: string;
  compatibility: 'compatible' | 'unsupported' | 'hidden';
  tier_key: string | null;
  feature_key: string | null;
  cta_label: string | null;
  cta_href: string | null;
  evidence: unknown[];
  notes: string | null;
  sort_order: number;
}

export interface ResolvedOffer {
  kind: 'tier' | 'feature';
  ref: string;
  name: string;
  price_cents: number | null;
  billing: string | null; // tier billing_type or bsaas billing_cycle
}

export interface PublishedCell extends MatrixCell {
  offer: ResolvedOffer | null;
}

export interface MatrixSnapshot {
  version: number;
  published_at: string | null;
  source: 'published' | 'contract_fallback';
  surfaces: MatrixSurface[];
  modes: MatrixMode[];
  cells: PublishedCell[];
}

interface ValidationIssue {
  surface_key: string;
  mode_key: string;
  code: string;
  message: string;
}

// ─── Working-set reads (admin) ────────────────────────────────────────────

export async function listWorkingSet() {
  const [surfaces, modes, cells] = await Promise.all([
    prisma.decision_matrix_surfaces.findMany({
      where: { is_active: true },
      orderBy: { sort_order: 'asc' },
    }),
    prisma.decision_matrix_modes.findMany({
      where: { is_active: true },
      orderBy: { sort_order: 'asc' },
    }),
    prisma.decision_matrix_cells.findMany({ orderBy: { sort_order: 'asc' } }),
  ]);

  const surfaceKeyById = new Map(surfaces.map((s) => [s.id, s.key]));
  const modeKeyById = new Map(modes.map((m) => [m.id, m.key]));

  return {
    surfaces,
    modes,
    cells: cells.map((c) => ({
      ...c,
      surface_key: surfaceKeyById.get(c.surface_id) ?? null,
      mode_key: modeKeyById.get(c.mode_id) ?? null,
    })),
  };
}

// ─── Upserts (admin) ──────────────────────────────────────────────────────

export async function upsertSurface(input: {
  key: string; label: string; description?: string | null;
  journey_stage?: string | null; sort_order?: number; is_active?: boolean;
}, actor?: string) {
  const row = await prisma.decision_matrix_surfaces.upsert({
    where: { key: input.key },
    create: {
      key: input.key,
      label: input.label,
      description: input.description ?? null,
      journey_stage: input.journey_stage ?? null,
      sort_order: input.sort_order ?? 0,
      is_active: input.is_active ?? true,
    },
    update: {
      label: input.label,
      description: input.description ?? null,
      journey_stage: input.journey_stage ?? null,
      sort_order: input.sort_order ?? 0,
      is_active: input.is_active ?? true,
      updated_at: new Date(),
    },
  });
  await audit('surface.upsert', input.key, { label: input.label }, actor);
  return row;
}

export async function upsertMode(input: {
  key: string; label: string; description?: string | null;
  is_operational?: boolean; fulfillment_kind?: string | null;
  sort_order?: number; is_active?: boolean;
}, actor?: string) {
  const row = await prisma.decision_matrix_modes.upsert({
    where: { key: input.key },
    create: {
      key: input.key,
      label: input.label,
      description: input.description ?? null,
      is_operational: input.is_operational ?? false,
      fulfillment_kind: input.fulfillment_kind ?? null,
      sort_order: input.sort_order ?? 0,
      is_active: input.is_active ?? true,
    },
    update: {
      label: input.label,
      description: input.description ?? null,
      is_operational: input.is_operational ?? false,
      fulfillment_kind: input.fulfillment_kind ?? null,
      sort_order: input.sort_order ?? 0,
      is_active: input.is_active ?? true,
      updated_at: new Date(),
    },
  });
  await audit('mode.upsert', input.key, { label: input.label, is_operational: input.is_operational }, actor);
  return row;
}

export async function upsertCell(input: {
  surface_key: string; mode_key: string;
  compatibility?: 'compatible' | 'unsupported' | 'hidden';
  tier_key?: string | null; feature_key?: string | null;
  cta_label?: string | null; cta_href?: string | null;
  evidence?: unknown[]; notes?: string | null; sort_order?: number;
}, actor?: string) {
  const [surface, mode] = await Promise.all([
    prisma.decision_matrix_surfaces.findUnique({ where: { key: input.surface_key } }),
    prisma.decision_matrix_modes.findUnique({ where: { key: input.mode_key } }),
  ]);
  if (!surface || !mode) {
    throw Object.assign(new Error('surface_or_mode_not_found'), { statusCode: 404 });
  }

  const row = await prisma.decision_matrix_cells.upsert({
    where: { surface_id_mode_id: { surface_id: surface.id, mode_id: mode.id } },
    create: {
      surface_id: surface.id,
      mode_id: mode.id,
      compatibility: input.compatibility ?? 'hidden',
      tier_key: input.tier_key ?? null,
      feature_key: input.feature_key ?? null,
      cta_label: input.cta_label ?? null,
      cta_href: input.cta_href ?? null,
      evidence: (input.evidence ?? []) as Prisma.InputJsonValue,
      notes: input.notes ?? null,
      sort_order: input.sort_order ?? 0,
    },
    update: {
      compatibility: input.compatibility ?? 'hidden',
      tier_key: input.tier_key ?? null,
      feature_key: input.feature_key ?? null,
      cta_label: input.cta_label ?? null,
      cta_href: input.cta_href ?? null,
      evidence: (input.evidence ?? []) as Prisma.InputJsonValue,
      notes: input.notes ?? null,
      sort_order: input.sort_order ?? 0,
      updated_at: new Date(),
    },
  });
  await audit('cell.upsert', `${input.surface_key}×${input.mode_key}`, { compatibility: input.compatibility }, actor);
  return { ...row, surface_key: input.surface_key, mode_key: input.mode_key };
}

// ─── Offer resolution (publish-time truth) ────────────────────────────────

async function resolveOffer(cell: {
  tier_key: string | null; feature_key: string | null;
}): Promise<ResolvedOffer | null> {
  if (cell.tier_key) {
    const tier = await prisma.subscription_tiers_list.findUnique({
      where: { tier_key: cell.tier_key },
      select: { tier_key: true, display_name: true, price_monthly: true, billing_type: true },
    });
    if (!tier) return { kind: 'tier', ref: cell.tier_key, name: cell.tier_key, price_cents: null, billing: null };
    return {
      kind: 'tier',
      ref: tier.tier_key,
      name: tier.display_name || tier.tier_key,
      price_cents: tier.price_monthly != null ? Math.round(Number(tier.price_monthly) * 100) : null,
      billing: tier.billing_type,
    };
  }
  if (cell.feature_key) {
    const feature = await prisma.bsaas_catalog.findUnique({
      where: { feature_key: cell.feature_key },
      select: { feature_key: true, marketing_name: true, price_cents: true, billing_cycle: true, is_active: true },
    });
    if (!feature) return { kind: 'feature', ref: cell.feature_key, name: cell.feature_key, price_cents: null, billing: null };
    return {
      kind: 'feature',
      ref: feature.feature_key,
      name: feature.marketing_name || feature.feature_key,
      price_cents: feature.price_cents,
      billing: feature.billing_cycle,
    };
  }
  return null;
}

// ─── Publish-time validation (spec 6.4) ───────────────────────────────────

async function validateWorkingSet(): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const { surfaces, modes, cells } = await listWorkingSet();
  const modeByKey = new Map(modes.map((m) => [m.key, m]));
  const surfaceKeys = new Set(surfaces.map((s) => s.key));

  // Truth lookups — one pass each.
  const tierRows = await prisma.subscription_tiers_list.findMany({
    select: { tier_key: true, billing_type: true },
  });
  const tierBilling = new Map(tierRows.map((t) => [t.tier_key, t.billing_type]));
  const featureRows = await prisma.bsaas_catalog.findMany({
    where: { is_active: true },
    select: { feature_key: true, billing_cycle: true },
  });
  const featureCycles = new Map(featureRows.map((f) => [f.feature_key, f.billing_cycle]));

  for (const cell of cells) {
    const sk = cell.surface_key ?? '?';
    const mk = cell.mode_key ?? '?';
    if (!surfaceKeys.has(sk)) {
      issues.push({ surface_key: sk, mode_key: mk, code: 'unknown_surface', message: `Surface '${sk}' is not active` });
      continue;
    }
    const mode = modeByKey.get(mk);
    if (!mode) {
      issues.push({ surface_key: sk, mode_key: mk, code: 'unknown_mode', message: `Mode '${mk}' is not active` });
      continue;
    }
    if (cell.compatibility !== 'compatible') continue;

    if (!mode.is_operational) {
      issues.push({ surface_key: sk, mode_key: mk, code: 'non_operational_mode', message: `Mode '${mk}' is not operationally real` });
    }
    if (!cell.tier_key && !cell.feature_key) {
      issues.push({ surface_key: sk, mode_key: mk, code: 'missing_offer', message: 'Compatible cell has no tier_key or feature_key' });
    }
    if (cell.tier_key && cell.feature_key) {
      issues.push({ surface_key: sk, mode_key: mk, code: 'ambiguous_offer', message: 'Cell references both tier_key and feature_key — pick one primary path' });
    }
    if (cell.tier_key) {
      const billing = tierBilling.get(cell.tier_key);
      if (billing === undefined) {
        issues.push({ surface_key: sk, mode_key: mk, code: 'unknown_tier', message: `tier_key '${cell.tier_key}' not in subscription_tiers_list` });
      } else if (mk === 'free' && billing !== 'none') {
        issues.push({ surface_key: sk, mode_key: mk, code: 'free_mode_paid_tier', message: `Free-mode cell points at paid tier '${cell.tier_key}' (${billing})` });
      } else if (mk === 'subscription' && billing === 'none') {
        issues.push({ surface_key: sk, mode_key: mk, code: 'subscription_mode_free_tier', message: `Subscription-mode cell points at free tier '${cell.tier_key}'` });
      }
    }
    if (cell.feature_key) {
      const cycle = featureCycles.get(cell.feature_key);
      if (cycle === undefined) {
        issues.push({ surface_key: sk, mode_key: mk, code: 'unknown_feature', message: `feature_key '${cell.feature_key}' not in active bsaas_catalog` });
      } else if (mk === 'one_time' && cycle !== 'one_time') {
        issues.push({ surface_key: sk, mode_key: mk, code: 'one_time_mode_recurring_feature', message: `One-time-mode cell points at '${cell.feature_key}' billed '${cycle}'` });
      } else if (mk === 'subscription' && cycle === 'one_time') {
        issues.push({ surface_key: sk, mode_key: mk, code: 'subscription_mode_one_time_feature', message: `Subscription-mode cell points at one-time feature '${cell.feature_key}'` });
      }
    }
    if (cell.compatibility === 'compatible' && !cell.cta_label) {
      issues.push({ surface_key: sk, mode_key: mk, code: 'missing_cta', message: 'Compatible cell has no cta_label' });
    }
  }
  return issues;
}

// ─── Publish / rollback ───────────────────────────────────────────────────

export async function publish(actor: string | undefined, notes?: string) {
  const issues = await validateWorkingSet();
  if (issues.length > 0) {
    return { ok: false as const, issues };
  }

  const { surfaces, modes, cells } = await listWorkingSet();
  const publishedCells: PublishedCell[] = [];
  for (const cell of cells) {
    if (cell.compatibility === 'hidden') continue;
    publishedCells.push({
      surface_key: cell.surface_key!,
      mode_key: cell.mode_key!,
      compatibility: cell.compatibility as PublishedCell['compatibility'],
      tier_key: cell.tier_key,
      feature_key: cell.feature_key,
      cta_label: cell.cta_label,
      cta_href: cell.cta_href,
      evidence: (cell.evidence ?? []) as unknown[],
      notes: cell.notes,
      sort_order: cell.sort_order,
      offer: cell.compatibility === 'compatible' ? await resolveOffer(cell) : null,
    });
  }

  const last = await prisma.decision_matrix_releases.findFirst({
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  const version = (last?.version ?? 0) + 1;
  const snapshot: MatrixSnapshot = {
    version,
    published_at: new Date().toISOString(),
    source: 'published',
    surfaces: surfaces.map(({ id: _id, is_active: _a, created_at: _c, updated_at: _u, ...rest }) => rest),
    modes: modes.map(({ id: _id, is_active: _a, created_at: _c, updated_at: _u, ...rest }) => rest),
    cells: publishedCells,
  };

  const release = await prisma.$transaction(async (tx) => {
    await tx.decision_matrix_releases.updateMany({
      where: { status: 'published' },
      data: { status: 'superseded' },
    });
    return tx.decision_matrix_releases.create({
      data: {
        version,
        status: 'published',
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        validation: { issues: [], checked_at: new Date().toISOString() } as Prisma.InputJsonValue,
        published_by: actor ?? null,
        published_at: new Date(),
        notes: notes ?? null,
      },
    });
  });

  await audit('release.publish', `v${version}`, { cells: publishedCells.length }, actor);
  logger.info('[DecisionMatrix] published release', undefined, { version, actor });
  return { ok: true as const, release };
}

export async function rollback(version: number, actor: string | undefined) {
  const target = await prisma.decision_matrix_releases.findUnique({ where: { version } });
  if (!target || target.status === 'draft') {
    throw Object.assign(new Error('release_not_found'), { statusCode: 404 });
  }
  await prisma.$transaction(async (tx) => {
    await tx.decision_matrix_releases.updateMany({
      where: { status: 'published' },
      data: { status: 'superseded' },
    });
    await tx.decision_matrix_releases.update({
      where: { id: target.id },
      data: { status: 'published' },
    });
  });
  await audit('release.rollback', `v${version}`, {}, actor);
  return { ok: true as const, version };
}

export async function listReleases() {
  return prisma.decision_matrix_releases.findMany({
    orderBy: { version: 'desc' },
    select: {
      id: true, version: true, status: true, published_by: true,
      published_at: true, notes: true, created_at: true,
      validation: true,
    },
  });
}

export async function listAudit(limit = 100) {
  return prisma.decision_matrix_audit.findMany({
    orderBy: { created_at: 'desc' },
    take: limit,
  });
}

// ─── Public read ──────────────────────────────────────────────────────────

export async function getPublicMatrix(): Promise<MatrixSnapshot> {
  const release = await prisma.decision_matrix_releases.findFirst({
    where: { status: 'published' },
    orderBy: { version: 'desc' },
  });
  if (release?.snapshot) {
    return { ...(release.snapshot as unknown as MatrixSnapshot), source: 'published' };
  }
  return buildContractFallback();
}

/**
 * Contract-derived fallback — used only when no release has been published.
 * Offers come from shared/tier-contract.json pricing/display_names plus the
 * §6.0 operational-mode audit; it exposes the full published package ladder
 * (pivot D1/D5, spec §1.2): Get Found free, Get Established one-time, the
 * Get Nearby/Seen/Sales/Scale subscriptions, Get Found Chain free on the
 * scale surface, and the Get Chain + Get Franchised assisted offers —
 * never inventing cells beyond those.
 */
export function buildContractFallback(): MatrixSnapshot {
  const pricing = (contract as any).pricing ?? {};
  const displayNames = (contract as any).display_names ?? {};
  const nameFor = (tier: string) => displayNames[tier] ?? tier;

  const surfaces: MatrixSurface[] = [
    { key: 'presence', label: 'Be findable & correct', description: 'Claimed listing / place page — functional and operational presence.', journey_stage: 'awareness', sort_order: 10 },
    { key: 'products', label: 'Make products visible', description: 'Google visibility, directory discovery, product surfaces — merchandise visibility.', journey_stage: 'consideration', sort_order: 20 },
    { key: 'website', label: 'Own a website', description: 'A designed website, set up once — merchant-controlled surface.', journey_stage: 'decision', sort_order: 25 },
    { key: 'storefront', label: 'Own a storefront', description: 'Platform storefront, subdomain, custom domain — merchant-controlled surface.', journey_stage: 'decision', sort_order: 30 },
    { key: 'deposits', label: 'Take a deposit', description: 'Deposits and reservations — pay part now, the rest at pickup.', journey_stage: 'decision', sort_order: 35 },
    { key: 'commerce', label: 'Sell, reserve, pickup', description: 'Commerce and pickup capabilities — transactional surface.', journey_stage: 'decision', sort_order: 40 },
    { key: 'scale', label: 'Scale locations', description: 'Multi-location organization controls — scale layer.', journey_stage: 'retention', sort_order: 50 },
  ];
  const modes: MatrixMode[] = [
    { key: 'free', label: 'Free', description: 'Claim and correct the record at no cost.', is_operational: true, fulfillment_kind: null, sort_order: 10 },
    { key: 'one_time', label: 'One-time setup', description: 'Bounded deliverables billed once.', is_operational: true, fulfillment_kind: 'self_serve', sort_order: 20 },
    { key: 'subscription', label: 'Subscription / maintained', description: 'Recurring payment for continuously maintained surfaces.', is_operational: true, fulfillment_kind: null, sort_order: 30 },
    { key: 'assisted', label: 'Assisted / done-for-you', description: 'Human-delivered setup and optimization.', is_operational: true, fulfillment_kind: 'human_crm', sort_order: 40 },
  ];
  const tierOffer = (tier: string): ResolvedOffer => ({
    kind: 'tier',
    ref: tier,
    name: nameFor(tier),
    price_cents: typeof pricing[tier] === 'number' ? Math.round(pricing[tier] * 100) : null,
    billing: pricing[tier] === 0 ? 'none' : 'subscription',
  });
  const cells: PublishedCell[] = [
    { surface_key: 'presence', mode_key: 'free', compatibility: 'compatible', tier_key: 'directory_presence', feature_key: null, cta_label: 'Claim your free listing', cta_href: '/directory', evidence: [], notes: null, sort_order: 10, offer: tierOffer('directory_presence') },
    // Get Established — BSaaS design set on directory_presence (D5), not a tier.
    // Lives on the 'website' surface: a designed website is not a storefront.
    // Price mirrors bsaas_catalog.established_storefront ($249 one-time); the
    // published path re-resolves it from the catalog, so this static mirror is
    // the only place the number can drift.
    { surface_key: 'website', mode_key: 'one_time', compatibility: 'compatible', tier_key: null, feature_key: 'established_storefront', cta_label: 'Get a website', cta_href: '/auth/signup?package=established', evidence: [], notes: null, sort_order: 15, offer: { kind: 'feature', ref: 'established_storefront', name: 'Get Established', price_cents: 24900, billing: 'one_time' } },
    { surface_key: 'products', mode_key: 'subscription', compatibility: 'compatible', tier_key: 'discovery', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=nearby', evidence: [], notes: null, sort_order: 20, offer: tierOffer('discovery') },
    { surface_key: 'storefront', mode_key: 'subscription', compatibility: 'compatible', tier_key: 'storefront', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=seen', evidence: [], notes: null, sort_order: 30, offer: tierOffer('storefront') },
    // Get Deposits — the $99 deposit-only commerce rung (its own surface;
    // commerce × subscription already belongs to Get Sales).
    { surface_key: 'deposits', mode_key: 'subscription', compatibility: 'compatible', tier_key: 'deposits', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=deposits', evidence: [], notes: null, sort_order: 35, offer: tierOffer('deposits') },
    { surface_key: 'commerce', mode_key: 'subscription', compatibility: 'compatible', tier_key: 'omnichannel', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=sales', evidence: [], notes: null, sort_order: 40, offer: tierOffer('omnichannel') },
    { surface_key: 'scale', mode_key: 'subscription', compatibility: 'compatible', tier_key: 'professional', feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 50, offer: tierOffer('professional') },
    // Get Found Chain — the free org gateway (chain_mirrors:
    // chain_directory_presence → directory_presence). Chains are welcome to
    // the free packages: every location gets its listing under one org, no
    // paid Bronze floor. Org-scope, so it lands on the assisted claim path.
    { surface_key: 'scale', mode_key: 'free', compatibility: 'compatible', tier_key: 'chain_directory_presence', feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 55, offer: tierOffer('chain_directory_presence') },
    // Get Chain — org-scope package family (spec §2.4 + realignment §3a), no
    // tier_key/feature_key: the org tier lives on organizations_list, the
    // rung is picked by headcount in the sales conversation, pricing is
    // sales-assisted.
    { surface_key: 'scale', mode_key: 'assisted', compatibility: 'compatible', tier_key: null, feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 60, offer: { kind: 'feature', ref: 'get_chain', name: 'Get Chain', price_cents: null, billing: null } },
    // Get Franchised — the franchise umbrella above the chain rungs (spec
    // §2.4): same surface and assisted mode, stacked under Get Chain in the
    // shared cell. Org-scope, tier-null, sales-assisted pricing.
    { surface_key: 'scale', mode_key: 'assisted', compatibility: 'compatible', tier_key: null, feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 61, offer: { kind: 'feature', ref: 'get_franchised', name: 'Get Franchised', price_cents: null, billing: null } },
  ];
  return { version: 0, published_at: null, source: 'contract_fallback', surfaces, modes, cells };
}

// ─── Audit ────────────────────────────────────────────────────────────────

async function audit(action: string, entityKey: string, detail: object, actor?: string) {
  try {
    await prisma.decision_matrix_audit.create({
      data: { actor: actor ?? null, action, entity_key: entityKey, detail: detail as Prisma.InputJsonValue },
    });
  } catch (error) {
    logger.error('[DecisionMatrix] audit write failed', undefined, { error });
  }
}
