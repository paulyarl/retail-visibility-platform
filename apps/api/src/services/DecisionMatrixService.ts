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
import {
  getPackageCatalogRow,
  expectedTierForTemplatePackage,
  normalizeTemplatePackageKey,
  isKnownPackage,
} from './TenantPackageTemplateService';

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

export interface ResolvedOffer {
  kind: 'tier' | 'feature' | 'package';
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

export async function listWorkingSet(opts: { includeInactive?: boolean } = {}) {
  const activeOnly = opts.includeInactive ? {} : { is_active: true };
  const [surfaces, modes, cells] = await Promise.all([
    prisma.decision_matrix_surfaces.findMany({
      where: activeOnly,
      orderBy: { sort_order: 'asc' },
    }),
    prisma.decision_matrix_modes.findMany({
      where: activeOnly,
      orderBy: { sort_order: 'asc' },
    }),
    prisma.decision_matrix_cells.findMany({
      orderBy: [{ sort_order: 'asc' }, { slot: 'asc' }],
    }),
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
  surface_key: string; mode_key: string; slot?: number;
  compatibility?: 'compatible' | 'unsupported' | 'hidden';
  package_key?: string | null;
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

  // Package binding wins over a declared tier — the catalog is the
  // authoritative package→tier map, so the stored tier is a denormalized
  // hint kept in sync here (publish re-validates it anyway).
  const packageKey = input.package_key
    ? normalizeTemplatePackageKey(input.package_key)
    : null;
  let tierKey = input.tier_key ?? null;
  if (packageKey) {
    tierKey = (await resolveExpectedTierForPackageSafe(packageKey)) ?? null;
  }

  const slot = input.slot ?? 0;
  const data = {
    compatibility: input.compatibility ?? 'hidden',
    package_key: packageKey,
    tier_key: tierKey,
    feature_key: input.feature_key ?? null,
    cta_label: input.cta_label ?? null,
    cta_href: input.cta_href ?? null,
    evidence: (input.evidence ?? []) as Prisma.InputJsonValue,
    notes: input.notes ?? null,
    sort_order: input.sort_order ?? 0,
  };
  const row = await prisma.decision_matrix_cells.upsert({
    where: { surface_id_mode_id_slot: { surface_id: surface.id, mode_id: mode.id, slot } },
    create: { surface_id: surface.id, mode_id: mode.id, slot, ...data },
    update: { ...data, updated_at: new Date() },
  });
  await audit('cell.upsert', `${input.surface_key}×${input.mode_key}${slot ? `#${slot}` : ''}`, { compatibility: input.compatibility, package_key: packageKey }, actor);
  return { ...row, surface_key: input.surface_key, mode_key: input.mode_key };
}

// ─── Package binding (Slice 6.7 — catalog-aware, code-map fallback) ───────

interface PackageRef {
  key: string;
  known: boolean;
  display_name: string | null;
  expected_tier_key: string | null;
  scope: 'tenant' | 'organization';
  public_key: string | null;
}

/** Org-scope packages for the code-map path when the catalog has no row. */
const ORG_SCOPE_PACKAGES = new Set([
  'get_chain', 'get_franchised',
  'get_chain_bronze', 'get_chain_silver', 'get_chain_gold',
  'get_agency',
]);

async function resolveExpectedTierForPackageSafe(
  packageKey: string,
): Promise<string | null | undefined> {
  const row = await getPackageCatalogRow(packageKey);
  if (row) return row.expected_tier_key;
  return expectedTierForTemplatePackage(packageKey);
}

async function resolvePackageRef(packageKey: string): Promise<PackageRef> {
  const key = normalizeTemplatePackageKey(packageKey);
  const row = await getPackageCatalogRow(key);
  const expected = row
    ? row.expected_tier_key
    : expectedTierForTemplatePackage(key);
  return {
    key,
    known: row !== undefined || expected !== undefined || (await isKnownPackage(key)),
    display_name: row?.display_name ?? null,
    expected_tier_key: expected ?? null,
    scope: row?.scope ?? (ORG_SCOPE_PACKAGES.has(key) ? 'organization' : 'tenant'),
    public_key: row?.public_key ?? null,
  };
}

// ─── Offer resolution (publish-time truth) ────────────────────────────────

async function resolveTierOffer(tierKey: string, nameOverride?: string | null): Promise<ResolvedOffer> {
  const tier = await prisma.subscription_tiers_list.findUnique({
    where: { tier_key: tierKey },
    select: { tier_key: true, display_name: true, price_monthly: true, billing_type: true },
  });
  if (!tier) return { kind: 'tier', ref: tierKey, name: nameOverride ?? tierKey, price_cents: null, billing: null };
  return {
    kind: 'tier',
    ref: tier.tier_key,
    name: nameOverride ?? tier.display_name ?? tier.tier_key,
    price_cents: tier.price_monthly != null ? Math.round(Number(tier.price_monthly) * 100) : null,
    billing: tier.billing_type,
  };
}

async function resolveFeatureOffer(featureKey: string, nameOverride?: string | null): Promise<ResolvedOffer> {
  const feature = await prisma.bsaas_catalog.findUnique({
    where: { feature_key: featureKey },
    select: { feature_key: true, marketing_name: true, price_cents: true, billing_cycle: true, is_active: true },
  });
  if (!feature) return { kind: 'feature', ref: featureKey, name: nameOverride ?? featureKey, price_cents: null, billing: null };
  return {
    kind: 'feature',
    ref: feature.feature_key,
    name: nameOverride ?? feature.marketing_name ?? feature.feature_key,
    price_cents: feature.price_cents,
    billing: feature.billing_cycle,
  };
}

async function resolveOffer(cell: {
  package_key: string | null; tier_key: string | null; feature_key: string | null;
}): Promise<ResolvedOffer | null> {
  if (cell.package_key) {
    const pkg = await resolvePackageRef(cell.package_key);
    // The package is the marketing object — name follows the catalog so a
    // rename propagates on the next publish; the price still comes from the
    // bound tier/feature so the matrix cannot drift from billing truth.
    // Org-scope packages bind the ORGANIZATION's tier (spec §2.4) — an
    // assertion of which org rung applies, not a sellable price — so they
    // stay package offers (sales-assisted, never priced).
    if (pkg.expected_tier_key && pkg.scope !== 'organization') {
      return resolveTierOffer(pkg.expected_tier_key, pkg.display_name);
    }
    if (cell.feature_key) {
      return resolveFeatureOffer(cell.feature_key, pkg.display_name);
    }
    // Tier-null package (org-scope umbrella, sales-assisted): no price, ever.
    return { kind: 'package', ref: pkg.key, name: pkg.display_name ?? pkg.key, price_cents: null, billing: null };
  }
  if (cell.tier_key) return resolveTierOffer(cell.tier_key);
  if (cell.feature_key) return resolveFeatureOffer(cell.feature_key);
  return null;
}

// ─── Publish-time validation (spec 6.4 + 6.7) ─────────────────────────────

/** Fixture tier classes — demoted/pseudo tiers can never be presented as
 *  purchasable on the public matrix (§15.4 invalid-row list). */
const INACTIVE_TIER_KEYS = new Set<string>([
  ...((contract as any).tier_classes?.inactive_legacy ?? []),
  ...((contract as any).tier_classes?.pseudo_tiers ?? []),
]);
/** Active but sales-assisted only — never a self-serve subscription rung. */
const SALES_ASSISTED_TIERS = new Set(['organization', 'enterprise']);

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
    const at = (code: string, message: string) =>
      issues.push({ surface_key: sk, mode_key: mk, code, message });
    if (!surfaceKeys.has(sk)) {
      at('unknown_surface', `Surface '${sk}' is not active`);
      continue;
    }
    const mode = modeByKey.get(mk);
    if (!mode) {
      at('unknown_mode', `Mode '${mk}' is not active`);
      continue;
    }
    if (cell.compatibility !== 'compatible') continue;

    // ── Package binding (the marketing object; catalog is authoritative) ──
    const pkg = cell.package_key ? await resolvePackageRef(cell.package_key) : null;
    if (pkg && !pkg.known) {
      at('unknown_package', `package_key '${cell.package_key}' is not a known catalog package`);
    }
    if (pkg?.known && pkg.scope === 'organization' && mk !== 'assisted') {
      at('org_package_mode', `Org-scope package '${pkg.key}' is sales-assisted — it belongs on the assisted mode`);
    }
    if (pkg?.known && pkg.expected_tier_key && cell.tier_key && cell.tier_key !== pkg.expected_tier_key) {
      at('package_tier_mismatch', `package '${pkg.key}' is bound to '${pkg.expected_tier_key}', not declared tier '${cell.tier_key}'`);
    }

    // The offer's effective tier — the package binding wins over the
    // denormalized tier_key hint when both are present.
    const effectiveTier = pkg?.expected_tier_key ?? cell.tier_key;

    if (!mode.is_operational) {
      at('non_operational_mode', `Mode '${mk}' is not operationally real`);
    }
    if (!effectiveTier && !cell.feature_key && !pkg?.known) {
      at('missing_offer', 'Compatible cell has no package, tier_key, or feature_key');
    }
    if (cell.tier_key && cell.feature_key) {
      at('ambiguous_offer', 'Cell references both tier_key and feature_key — pick one primary path');
    }
    if (effectiveTier) {
      if (INACTIVE_TIER_KEYS.has(effectiveTier)) {
        at('inactive_tier', `tier_key '${effectiveTier}' is an inactive/legacy tier — rebind to the current package ladder`);
      } else {
        const billing = tierBilling.get(effectiveTier);
        if (billing === undefined) {
          at('unknown_tier', `tier_key '${effectiveTier}' not in subscription_tiers_list`);
        } else if (mk === 'free' && billing !== 'none') {
          at('free_mode_paid_tier', `Free-mode cell points at paid tier '${effectiveTier}' (${billing})`);
        } else if (mk === 'subscription' && billing === 'none') {
          at('subscription_mode_free_tier', `Subscription-mode cell points at free tier '${effectiveTier}'`);
        }
        if (mk === 'one_time') {
          at('one_time_mode_tier', 'One-time-mode cell points at a tier — one-time offers are features or packages');
        }
        if (mk === 'subscription' && SALES_ASSISTED_TIERS.has(effectiveTier)) {
          at('sales_assisted_tier', `Tier '${effectiveTier}' is sales-assisted (Talk to us) — it belongs on the assisted mode`);
        }
      }
    }
    if (cell.feature_key) {
      const cycle = featureCycles.get(cell.feature_key);
      if (cycle === undefined) {
        at('unknown_feature', `feature_key '${cell.feature_key}' not in active bsaas_catalog`);
      } else if (mk === 'one_time' && cycle !== 'one_time') {
        at('one_time_mode_recurring_feature', `One-time-mode cell points at '${cell.feature_key}' billed '${cycle}'`);
      } else if (mk === 'subscription' && cycle === 'one_time') {
        at('subscription_mode_one_time_feature', `Subscription-mode cell points at one-time feature '${cell.feature_key}'`);
      }
    }
    if (!cell.cta_label) {
      at('missing_cta', 'Compatible cell has no cta_label');
    }
  }
  return issues;
}

// ─── Publish / rollback ───────────────────────────────────────────────────

/** Working-set cells → published-snapshot cells (shared by publish/preview). */
async function buildPublishedCells(
  cells: Awaited<ReturnType<typeof listWorkingSet>>['cells'],
): Promise<PublishedCell[]> {
  const pkgCache = new Map<string, PackageRef>();
  const publishedCells: PublishedCell[] = [];
  for (const cell of cells) {
    if (cell.compatibility === 'hidden') continue;
    let cta_href = cell.cta_href;
    if (!cta_href && cell.package_key) {
      const pkg = pkgCache.get(cell.package_key) ?? (await resolvePackageRef(cell.package_key));
      pkgCache.set(cell.package_key, pkg);
      // Derived CTA — the signup wire vocab is the package's public_key, so a
      // rename propagates on the next publish. Org/sales-assisted packages
      // (no public_key) route to the Talk-to-us path.
      cta_href = pkg.public_key
        ? `/auth/signup?package=${pkg.public_key}`
        : '/contact?topic=sales';
    }
    publishedCells.push({
      surface_key: cell.surface_key!,
      mode_key: cell.mode_key!,
      slot: cell.slot ?? 0,
      compatibility: cell.compatibility as PublishedCell['compatibility'],
      package_key: cell.package_key,
      tier_key: cell.tier_key,
      feature_key: cell.feature_key,
      cta_label: cell.cta_label,
      cta_href,
      evidence: (cell.evidence ?? []) as unknown[],
      notes: cell.notes,
      sort_order: cell.sort_order,
      offer: cell.compatibility === 'compatible' ? await resolveOffer(cell) : null,
    });
  }
  return publishedCells;
}

export async function publish(actor: string | undefined, notes?: string) {
  const issues = await validateWorkingSet();
  if (issues.length > 0) {
    return { ok: false as const, issues };
  }

  const { surfaces, modes, cells } = await listWorkingSet();
  const publishedCells = await buildPublishedCells(cells);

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

// ─── Preview (Slice 6.7 — diff the would-be snapshot before publishing) ───

export interface PreviewCombo {
  surface_key: string;
  mode_key: string;
  offers: string[]; // resolved offer/display names
}

export interface PreviewDiff {
  added: PreviewCombo[];
  removed: PreviewCombo[];
  changed: Array<{ surface_key: string; mode_key: string; from: string[]; to: string[] }>;
}

function comboOffers(cells: Array<{ compatibility: string; offer: ResolvedOffer | null; cta_label: string | null }>) {
  return cells
    .filter((c) => c.compatibility !== 'hidden')
    .map((c) => c.offer?.name ?? c.cta_label ?? '(unresolved)')
    .sort();
}

function comboSig(cells: Array<{ compatibility: string; offer: ResolvedOffer | null; cta_label: string | null; cta_href: string | null }>) {
  return cells
    .map((c) => `${c.compatibility}:${c.offer?.ref ?? ''}:${c.cta_label ?? ''}:${c.cta_href ?? ''}`)
    .sort()
    .join('|');
}

export async function previewPublish() {
  const issues = await validateWorkingSet();
  const { cells } = await listWorkingSet();
  const nextCells = await buildPublishedCells(cells);
  const current = await getPublicMatrix();

  type AnyCell = {
    surface_key: string; mode_key: string;
    compatibility: string; offer: ResolvedOffer | null;
    cta_label: string | null; cta_href: string | null;
  };
  const group = <T extends { surface_key: string; mode_key: string }>(list: T[]) => {
    const m = new Map<string, T[]>();
    for (const c of list) {
      const k = `${c.surface_key}×${c.mode_key}`;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  };
  const next = group(nextCells);
  const prev = group(current.cells);

  const toCombo = (k: string, list: AnyCell[]) => {
    const [surface_key, mode_key] = k.split('×');
    return { surface_key, mode_key, offers: comboOffers(list) };
  };
  const diff: PreviewDiff = { added: [], removed: [], changed: [] };
  for (const [k, list] of next) {
    const before = prev.get(k);
    if (!before) {
      diff.added.push(toCombo(k, list));
    } else if (comboSig(before) !== comboSig(list)) {
      const [surface_key, mode_key] = k.split('×');
      diff.changed.push({ surface_key, mode_key, from: comboOffers(before), to: comboOffers(list) });
    }
  }
  for (const [k, list] of prev) {
    if (!next.has(k)) diff.removed.push(toCombo(k, list));
  }

  const last = await prisma.decision_matrix_releases.findFirst({
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  return {
    ok: issues.length === 0,
    issues,
    nextVersion: (last?.version ?? 0) + 1,
    currentSource: current.source,
    currentVersion: current.version,
    diff,
    cells: nextCells,
  };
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
    { surface_key: 'presence', mode_key: 'free', slot: 0, compatibility: 'compatible', package_key: 'get_found', tier_key: 'directory_presence', feature_key: null, cta_label: 'Claim your free listing', cta_href: '/directory', evidence: [], notes: null, sort_order: 10, offer: tierOffer('directory_presence') },
    // Get Established — BSaaS design set on directory_presence (D5), not a tier.
    // Lives on the 'website' surface: a designed website is not a storefront.
    // Price mirrors bsaas_catalog.established_storefront ($249 one-time); the
    // published path re-resolves it from the catalog, so this static mirror is
    // the only place the number can drift.
    { surface_key: 'website', mode_key: 'one_time', slot: 0, compatibility: 'compatible', package_key: 'get_established', tier_key: null, feature_key: 'established_storefront', cta_label: 'Get a website', cta_href: '/auth/signup?package=established', evidence: [], notes: null, sort_order: 15, offer: { kind: 'feature', ref: 'established_storefront', name: 'Get Established', price_cents: 24900, billing: 'one_time' } },
    { surface_key: 'products', mode_key: 'subscription', slot: 0, compatibility: 'compatible', package_key: 'get_nearby', tier_key: 'discovery', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=nearby', evidence: [], notes: null, sort_order: 20, offer: tierOffer('discovery') },
    { surface_key: 'storefront', mode_key: 'subscription', slot: 0, compatibility: 'compatible', package_key: 'get_seen', tier_key: 'storefront', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=seen', evidence: [], notes: null, sort_order: 30, offer: tierOffer('storefront') },
    // Get Deposits — the $99 deposit-only commerce rung (its own surface;
    // commerce × subscription already belongs to Get Sales).
    { surface_key: 'deposits', mode_key: 'subscription', slot: 0, compatibility: 'compatible', package_key: 'get_deposits', tier_key: 'deposits', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=deposits', evidence: [], notes: null, sort_order: 35, offer: tierOffer('deposits') },
    { surface_key: 'commerce', mode_key: 'subscription', slot: 0, compatibility: 'compatible', package_key: 'get_sales', tier_key: 'omnichannel', feature_key: null, cta_label: 'Start free trial', cta_href: '/auth/signup?package=sales', evidence: [], notes: null, sort_order: 40, offer: tierOffer('omnichannel') },
    { surface_key: 'scale', mode_key: 'subscription', slot: 0, compatibility: 'compatible', package_key: 'get_scale', tier_key: 'professional', feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 50, offer: tierOffer('professional') },
    // Get Found Chain — the free org gateway (chain_mirrors:
    // chain_directory_presence → directory_presence). Chains are welcome to
    // the free packages: every location gets its listing under one org, no
    // paid Bronze floor. Org-scope, so it lands on the assisted claim path.
    // Raw tier binding — no catalog package maps the free chain gateway.
    { surface_key: 'scale', mode_key: 'free', slot: 0, compatibility: 'compatible', package_key: null, tier_key: 'chain_directory_presence', feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 55, offer: tierOffer('chain_directory_presence') },
    // Get Chain — org-scope package family (spec §2.4 + realignment §3a), no
    // tier_key/feature_key: the org tier lives on organizations_list, the
    // rung is picked by headcount in the sales conversation, pricing is
    // sales-assisted. Bound to the 'get_chain' catalog package (migration 457).
    { surface_key: 'scale', mode_key: 'assisted', slot: 0, compatibility: 'compatible', package_key: 'get_chain', tier_key: null, feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 60, offer: { kind: 'package', ref: 'get_chain', name: 'Get Chain', price_cents: null, billing: null } },
    // Get Franchised — the franchise umbrella above the chain rungs (spec
    // §2.4): same surface and assisted mode, stacked under Get Chain in the
    // shared cell. Org-scope, tier-null, sales-assisted pricing.
    { surface_key: 'scale', mode_key: 'assisted', slot: 1, compatibility: 'compatible', package_key: 'get_franchised', tier_key: null, feature_key: null, cta_label: 'Talk to us', cta_href: '/contact?topic=sales', evidence: [], notes: null, sort_order: 61, offer: { kind: 'package', ref: 'get_franchised', name: 'Get Franchised', price_cents: null, billing: null } },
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
