/**
 * TemplateValidationService — the spec §5 contract rings as a callable
 * service (TENANT_PACKAGE_TEMPLATE_PLATFORM_REGISTRY_SPEC §5). Runs at
 * draft submit (blocking) and re-runs at approve (the tier contract may
 * have moved while the draft sat in review).
 *
 * Coverage mirrors package-templates.smoke.test.ts for per-template
 * checks: S1 shape, S2 additive-only, S3 SKU ceiling + sample shape,
 * S4 keyspace/module-liveness (live DB primary, committed witness
 * fallback), S9 matrix + slot-count alignment. Excluded by design: S8
 * hash pinning (the approve endpoint computes the pin), S9-adjacent
 * growth-path adjacency (a repo-source system invariant — stays CI).
 */
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { prisma } from '../prisma';
import { expectedTierForTemplatePackage, resolveExpectedTierForPackage, resolvePublicKeyForPackage } from './TenantPackageTemplateService';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'shared', 'tier-contract.json'), 'utf-8'),
);
const WITNESS = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'shared', 'tier-contract-db-witness.json'), 'utf-8'),
);

const ALL_CAPABILITY_KEYS = new Set<string>(
  Object.entries(FIXTURE.capability_modules ?? {})
    .filter(([k]) => !k.startsWith('$'))
    .flatMap(([, keys]) => keys as string[]),
);
const TRIAL_BASES = new Set(Object.values(FIXTURE.trial_map?.canonical ?? {}));
const WITNESS_MAX_SKUS: Record<string, number> = Object.fromEntries(
  (WITNESS.tiers ?? []).map((t: { tier_key: string; max_skus: number }) => [t.tier_key, t.max_skus]),
);

// ---------------------------------------------------------------------------
// Contract data — live DB primary, committed witness fallback
// ---------------------------------------------------------------------------
interface ContractData {
  capabilityFeatures: Record<string, string[]>; // module key → feature keys
  tierBags: Record<string, Set<string>>;        // direct grants per tier
  parents: Record<string, string[]>;            // inheritance edges child → parents
  maxSkus: Record<string, number>;
  settingsColumns: Set<string> | null;          // "<table>.<column>" — null if probe failed
  live: boolean;
}

let _contract: ContractData | null = null;

async function contractData(): Promise<ContractData> {
  if (_contract) return _contract;
  try {
    const capRows = await prisma.$queryRawUnsafe<{ capability_key: string; feature_key: string }[]>(
      `SELECT ctl.key AS capability_key, fl.key AS feature_key
         FROM capability_features_list cfl
         JOIN capability_type_list ctl ON ctl.id = cfl.capability_type_id
         JOIN features_list fl ON fl.id = cfl.feature_id
        WHERE cfl.is_active = true AND fl.is_active = true AND ctl.is_active = true`,
    );
    const capabilityFeatures: Record<string, string[]> = {};
    for (const r of capRows) (capabilityFeatures[r.capability_key] ??= []).push(r.feature_key);

    const tierRows = await prisma.$queryRawUnsafe<{ tier_key: string; feature_key: string }[]>(
      `SELECT stl.tier_key, tfl.feature_key
         FROM tier_features_list tfl
         JOIN subscription_tiers_list stl ON stl.id = tfl.tier_id
        WHERE tfl.is_enabled = true`,
    );
    const tierBags: Record<string, Set<string>> = {};
    for (const r of tierRows) (tierBags[r.tier_key] ??= new Set()).add(r.feature_key);

    const edgeRows = await prisma.$queryRawUnsafe<{ child_tier_key: string; parent_tier_key: string }[]>(
      `SELECT child_tier_key, parent_tier_key FROM tier_inheritance_edges`,
    );
    const parents: Record<string, string[]> = {};
    for (const e of edgeRows) (parents[e.child_tier_key] ??= []).push(e.parent_tier_key);

    const skuRows = await prisma.$queryRawUnsafe<{ tier_key: string; max_skus: number | null }[]>(
      `SELECT tier_key, max_skus FROM subscription_tiers_list`,
    );
    const maxSkus = Object.fromEntries(
      skuRows.filter((r) => r.max_skus != null).map((r) => [r.tier_key, r.max_skus as number]),
    );

    let settingsColumns: Set<string> | null = null;
    try {
      const colRows = await prisma.$queryRawUnsafe<{ table_name: string; column_name: string }[]>(
        `SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name LIKE 'tenant_%_settings'`,
      );
      settingsColumns = new Set(colRows.map((r) => `${r.table_name}.${r.column_name}`));
    } catch { /* column check skipped when information_schema is unreachable */ }

    _contract = { capabilityFeatures, tierBags, parents, maxSkus, settingsColumns, live: true };
    return _contract;
  } catch {
    // Witness fallback — stale but structurally identical; caller warns.
    const capabilityFeatures = (WITNESS.capability_features ?? {}) as Record<string, string[]>;
    const tierBags: Record<string, Set<string>> = {};
    for (const [tier, rows] of Object.entries(
      (WITNESS.tier_features ?? {}) as Record<string, { feature_key: string; is_enabled: boolean }[]>,
    )) {
      tierBags[tier] = new Set(rows.filter((r) => r.is_enabled).map((r) => r.feature_key));
    }
    const parents: Record<string, string[]> = {};
    for (const e of (WITNESS.inheritance_edges ?? []) as { child_tier_key: string; parent_tier_key: string }[]) {
      (parents[e.child_tier_key] ??= []).push(e.parent_tier_key);
    }
    _contract = { capabilityFeatures, tierBags, parents, maxSkus: WITNESS_MAX_SKUS, settingsColumns: null, live: false };
    return _contract;
  }
}

function resolvedBag(data: ContractData, tier: string, seen = new Set<string>()): Set<string> {
  if (seen.has(tier)) return new Set();
  seen.add(tier);
  const out = new Set(data.tierBags[tier] ?? []);
  for (const p of data.parents[tier] ?? []) {
    for (const k of resolvedBag(data, p, seen)) out.add(k);
  }
  return out;
}

/** Veto check: key X is vetoed on a tier when any underscore-prefix p of X
 *  has `p_disabled` in the resolved bag. Covers module vetoes
 *  (social_commerce_disabled → all social_commerce_* keys), sub-group
 *  vetoes (product_options_creation_disabled) and single-feature vetoes
 *  (directory_entry_whatsapp_disabled). Veto keys are NOT derivable from
 *  the capability-type key — module `social_commerce_options` is vetoed
 *  by `social_commerce_disabled`, `organization_options` by `org_disabled`. */
export function vetoedByBag(key: string, bag: Set<string>): boolean {
  const parts = key.split('_');
  for (let i = 1; i <= parts.length; i++) {
    if (bag.has(`${parts.slice(0, i).join('_')}_disabled`)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// S9 support data — public-pricing matrix (same source-parse convention as
// tier-surface-guard / the smoke suite)
// ---------------------------------------------------------------------------
type MatrixCells = Record<string, 'yes' | 'addon' | 'no'>;

function loadMatrix(): { matrix: { label: string; cells: MatrixCells }[]; slotCounts: Record<string, number> } | null {
  // The matrix lives in the web source tree — absent inside the deployed
  // API image. Return null and let the caller degrade S9 to a warning
  // (same convention as the DB-witness fallback).
  let src: string;
  try {
    src = fs.readFileSync(
      path.join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'tiers', 'public-pricing.ts'),
      'utf-8',
    );
  } catch {
    return null;
  }
  const matrix: { label: string; cells: MatrixCells }[] = [];
  for (const m of src.matchAll(/\{\s*label:\s*'([^']+)',\s*cells:\s*\{([^}]+)\}\s*\}/g)) {
    const cells: MatrixCells = {};
    for (const c of m[2].matchAll(/(\w+):\s*([YAN])/g)) {
      cells[c[1]] = c[2] === 'Y' ? 'yes' : c[2] === 'A' ? 'addon' : 'no';
    }
    matrix.push({ label: m[1], cells });
  }
  const slotCounts: Record<string, number> = {};
  const sm = src.match(/PACKAGE_SLOT_COUNTS[^=]*=\s*\{([^}]+)\}/);
  for (const c of (sm?.[1] ?? '').matchAll(/(\w+):\s*(\d+)/g)) {
    slotCounts[c[1]] = Number(c[2]);
  }
  return { matrix, slotCounts };
}

const PKG_TO_PUBLIC: Record<string, string> = {
  get_found: 'found',
  get_established: 'established',
  get_nearby: 'nearby',
  get_seen: 'seen',
  get_sales: 'sales',
  get_scale: 'scale',
  get_franchised: 'franchised',
  get_chain_bronze: 'chain_bronze',
  get_chain_silver: 'chain_silver',
  get_chain_gold: 'chain_gold',
  get_agency: 'partner_certified',
};

const MATRIX_KEYS: Record<string, string[]> = {
  'Directory listing & claim': ['directory_entry_enabled'],
  'Products synced to Google': [
    'integration_google_merchant_center',
    'integration_google_shopping',
    'integration_gmc_sync',
  ],
  'Designed storefront': [
    'storefront_gallery',
    'storefront_gallery_enabled',
    'storefront_layouts',
    'storefront_hours',
    'storefront_opt_layout',
    'storefront_opt_gallery',
  ],
  'Editorial & immersive layouts': [
    'storefront_layouts_editorial',
    'storefront_layouts_immersive',
  ],
  'Checkout (deposits & payments)': [
    'commerce_enabled',
    'commerce_full_payment',
    'commerce_deposit_only',
    'commerce_flexible',
  ],
  'QR ordering': [
    'storefront_qr_enabled',
    'storefront_qr_on',
    'storefront_qr',
    'storefront_opt_qr_enabled',
    'storefront_opt_qr_on',
  ],
  'Your own domain': [
    'storefront_domains_custom_domain',
    'storefront_domains_flexible',
    'custom_domain',
  ],
  'Google review management + AI': [
    'gbp_management_flexible',
    'gbp_directory_reviews',
    'gbp_ai_response',
    'gbp_managed_service',
  ],
  'Social posting': [
    'social_posting_enabled',
    'social_posting_flexible',
    'social_posting_meta',
    'social_posting_instagram',
    'social_posting_scheduler',
  ],
  'Organization dashboard & locations': [
    'org_enabled',
    'organization_dashboard',
    'org_tab_locations',
  ],
  'Chain branding & propagation': [
    'org_branding_control',
    'org_propagation_products',
    'org_propagation_categories',
    'org_propagation_business_info',
    'org_propagation_settings',
  ],
  'Cross-location team & commerce': [
    'org_tab_team',
    'org_tab_commerce',
    'org_tab_capabilities',
  ],
};

// Get Established's design set is granted by the real BSaaS purchase, never
// the template — billed keys that satisfy marketed 'yes' cells (§1.1/§2.2).
const ESTABLISHED_BILLING_KEYS = new Set([
  'storefront_layouts_editorial',
  'storefront_layouts_immersive',
  'storefront_gallery',
  'storefront_hours',
  'storefront_domains_platform_subdomain',
]);

// _disabled sentinels are veto-injection — subtractive, never additive.
// _flexible is NOT a flat sentinel: premier tiers carry <mod>_flexible
// keys in their bags (get_agency's storefront_domains_flexible pick is
// deliberate); S4 rules it per bound tier — forbidden only where the
// tier doesn't already carry it.
const SENTINEL_SUFFIXES = ['_disabled'];

// ---------------------------------------------------------------------------
// Canonical hash — the S8 pin rule (stamp fields excluded); shared by the
// approve endpoint so registry pins match promote-script/S8 semantics.
// ---------------------------------------------------------------------------
const STAMP_FIELDS = ['status', 'approved_at', 'approved_by', 'sha256'];
function canon(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(canon);
  return Object.fromEntries(
    Object.keys(v as object)
      .sort()
      .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
  );
}
export function canonicalHash(template: unknown): string {
  const content = JSON.parse(JSON.stringify(template));
  if (content.meta) STAMP_FIELDS.forEach((f) => delete content.meta[f]);
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(canon(content))).digest('hex');
}

/** Deterministic serialization for signing — deep key sort at every
 *  level. (The naive `JSON.stringify(obj, keys.sort())` is a recursive
 *  key WHITELIST, not a sort — it silently drops nested content.) */
export function canonicalJson(v: unknown): string {
  return JSON.stringify(canon(v));
}

/** S1 package → tier alignment. null = aligned (or unknown package).
 *  `expectedOverride` lets the async catalog resolver inject the DB binding;
 *  omitted, it reads the committed code-map baseline (guard-test path). */
export function packageTierAlignmentError(
  pkg: string,
  tierKey: string | null,
  expectedOverride?: string | null,
  scope?: string,
): string | null {
  const expectedTier = expectedOverride !== undefined
    ? expectedOverride
    : expectedTierForTemplatePackage(pkg);
  if (expectedTier === undefined) return null;
  if (scope === 'organization') {
    // Org-scope packages (migration 442 semantics): expected_tier_key asserts
    // the ORGANIZATION's tier (organizations_list.subscription_tier — the
    // apply diff baseline), never the artifact's tier.tier_key, which the
    // scope rule above requires null.
    return tierKey != null
      ? `S1: ${pkg} is organization-scoped — tier.tier_key must be null (got "${tierKey}")`
      : null;
  }
  if (expectedTier === null) {
    return tierKey != null
      ? `S1: ${pkg} is a non-tier package — tier.tier_key must be null (got "${tierKey}")`
      : null;
  }
  return tierKey === expectedTier
    ? null
    : `S1: ${pkg} must declare tier.tier_key "${expectedTier}" (got ${tierKey ?? 'null'})`;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
export interface TemplateValidationResult {
  errors: string[];
  warnings: string[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export class TemplateValidationService {
  /**
   * Validate one template artifact's content. `opts.category` asserts the
   * §7.3 self-declaration when the draft targets a variant slot.
   */
  static async validate(
    template: any,
    opts: { category?: string | null } = {},
  ): Promise<TemplateValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const t = template ?? {};
    const pkg = t.meta?.package_key ?? 'unknown';
    const data = await contractData();
    if (!data.live) {
      warnings.push('validated against committed DB witness — live contract probe unavailable');
    }
    const allDbKeys = new Set(Object.values(data.capabilityFeatures).flat());
    const keyToModules: Record<string, string[]> = {};
    for (const [mod, keys] of Object.entries(data.capabilityFeatures)) {
      for (const k of keys) (keyToModules[k] ??= []).push(mod);
    }

    // ── S1 — shape ────────────────────────────────────────────────────
    if (!/^get_[a-z0-9_]+$|^talk_to_us$/.test(pkg)) {
      errors.push(`S1: meta.package_key "${pkg}" is not a package key shape`);
    }
    if (typeof t.meta?.version !== 'number' || t.meta.version < 1) {
      errors.push('S1: meta.version must be a positive integer');
    }
    if (!['draft', 'in_review', 'approved', 'superseded', 'retired'].includes(t.meta?.status)) {
      errors.push(`S1: meta.status "${t.meta?.status}" not in the lifecycle enum`);
    }
    if (opts.category) {
      if (t.meta?.category !== opts.category) {
        errors.push(`S1: variant slot "${opts.category}" requires meta.category to self-declare it`);
      }
    } else if (t.meta?.category !== undefined) {
      errors.push('S1: base package artifact must not declare meta.category');
    }
    const scope = (t.meta as Record<string, unknown> | undefined)?.scope;
    if (scope !== undefined && scope !== 'tenant' && scope !== 'organization') {
      errors.push(`S1: meta.scope "${scope}" not in the scope enum (tenant|organization)`);
    }
    if (scope === 'organization' && (t.tier?.tier_key ?? null) != null) {
      errors.push('S1: organization-scoped packages must declare tier.tier_key null — org tier lives on organizations_list and is never template-moved');
    }

    const tierKey: string | null = t.tier?.tier_key ?? null;
    if (tierKey != null) {
      if (!FIXTURE.tier_order?.includes(tierKey)) {
        errors.push(`S1: tier.tier_key "${tierKey}" is not a contract tier`);
      } else if (!FIXTURE.tier_classes?.active?.includes(tierKey)) {
        warnings.push(`S1: tier "${tierKey}" is not in tier_classes.active`);
      }
      if (t.tier?.trial === true && !TRIAL_BASES.has(tierKey)) {
        errors.push(`S1: tier "${tierKey}" is marked trial but has no trial_map canonical`);
      }
    }

    // Package → tier alignment (the guard that catches a captured draft from
    // a wrong-tier donor, e.g. get_nearby captured off a free tenant).
    // Catalog-aware (431): the DB catalog is authoritative, the code map
    // is the baseline/fallback.
    const expectedTier = await resolveExpectedTierForPackage(pkg);
    if (expectedTier === undefined) {
      warnings.push(`S1: package_key "${pkg}" is not in the published package map — tier alignment unchecked`);
    } else {
      const alignmentError = packageTierAlignmentError(pkg, tierKey, expectedTier, scope as string | undefined);
      if (alignmentError) errors.push(alignmentError);
      // Org-scope binding asserts an org-typed tier — flag a bound tier the
      // contract doesn't know.
      if (scope === 'organization' && expectedTier != null && !FIXTURE.tier_order?.includes(expectedTier)) {
        errors.push(`S1: catalog binds ${pkg} to unknown org tier "${expectedTier}"`);
      }
    }

    const grants: string[] = t.capabilities?.grants ?? [];
    const moduleConfig: Record<string, string | string[]> = t.capabilities?.module_config ?? {};

    for (const g of grants) {
      if (!ALL_CAPABILITY_KEYS.has(g)) {
        warnings.push(`S1: grant "${g}" is not a fixture capability key (may still be DB-valid — see S4)`);
      }
    }
    for (const [mod, sels] of Object.entries(moduleConfig)) {
      const moduleKeys = FIXTURE.capability_modules?.[mod] as string[] | undefined;
      if (!moduleKeys) {
        errors.push(`S1: module_config references unknown module "${mod}"`);
        continue;
      }
      for (const sel of [sels].flat()) {
        if (!moduleKeys.includes(sel)) {
          errors.push(`S1: selection "${sel}" is not valid for module "${mod}"`);
        }
      }
    }

    const settings = (t.settings ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(settings)) {
      if (!/^(metadata|tenant_[a-z0-9_]+_settings)\.[a-zA-Z0-9_]+$/.test(key)) {
        errors.push(`S1: settings key "${key}" is not "<table>.<column>" / "metadata.<key>" form`);
      }
    }

    // ── S2 — additive-only ────────────────────────────────────────────
    for (const g of grants) {
      for (const suffix of SENTINEL_SUFFIXES) {
        if (g.endsWith(suffix)) {
          errors.push(`S2: grant "${g}" carries forbidden sentinel ${suffix}`);
        }
      }
      if (/^bsaas_/.test(g) || /_addon(_|$)/.test(g)) {
        errors.push(`S2: grant "${g}" is billing-coupled — templates never write revenue keys`);
      }
    }
    // Sentinel keys are equally forbidden as module picks — a
    // "mod: ['mod_flexible']" pick grants the premier-tier chooser
    // mechanism through a field S2's grant loop never saw.
    for (const [mod, picks] of Object.entries(moduleConfig)) {
      for (const pick of [picks].flat() as string[]) {
        for (const suffix of SENTINEL_SUFFIXES) {
          if (pick.endsWith(suffix)) {
            errors.push(`S2: module_config "${mod}" pick "${pick}" carries forbidden sentinel ${suffix}`);
          }
        }
      }
    }

    // ── S3 — SKU ceiling + sample shape ───────────────────────────────
    const items: any[] = t.sample_catalog?.items ?? [];
    const bagTier = tierKey ?? 'directory_presence';
    const ceiling =
      (FIXTURE.sku_ceilings?.[bagTier] as number | undefined) ?? data.maxSkus[bagTier];
    if (ceiling == null) {
      if (items.length > 5) {
        errors.push(`S3: ${items.length} samples on a no-ceiling package (must be ≤5)`);
      }
    } else {
      const headroom = Math.ceil(ceiling * 0.2);
      if (items.length > ceiling - headroom) {
        errors.push(`S3: ${items.length} samples exceed ${bagTier} ceiling minus 20% headroom (${ceiling - headroom})`);
      }
    }
    for (const [i, item] of items.entries()) {
      if (item.price !== 0 || item.price_cents !== 0) errors.push(`S3: sample[${i}] must be free (price/price_cents = 0)`);
      if (item.track_inventory !== false) errors.push(`S3: sample[${i}] must have track_inventory=false`);
      if (item.availability !== 'in_stock') errors.push(`S3: sample[${i}] availability must be 'in_stock'`);
      if (!/^\/images\/template\//.test(item.image_url ?? '')) {
        warnings.push(`S3: sample[${i}] image_url should live under /images/template/`);
      }
      if (!Array.isArray(item.category_path) || item.category_path.length === 0) {
        errors.push(`S3: sample[${i}] needs a non-empty category_path`);
      }
      if (!item.name) errors.push(`S3: sample[${i}] has no name`);
    }
    if (items.length > 0 && t.sample_catalog?.source_stamp !== 'TEMPLATE_DEMO') {
      errors.push('S3: sample_catalog.source_stamp must be TEMPLATE_DEMO');
    }

    // ── S4 — live keyspace + module liveness ──────────────────────────
    for (const g of grants) {
      if (!allDbKeys.has(g)) {
        errors.push(`S4: grant "${g}" is not a real capability key in the DB keyspace`);
      }
    }
    for (const [mod, picks] of Object.entries(moduleConfig)) {
      if (!data.capabilityFeatures[mod]) {
        errors.push(`S4: module_config targets "${mod}" — not in capability_features`);
        continue;
      }
      for (const pick of [picks].flat()) {
        if (!data.capabilityFeatures[mod].includes(pick)) {
          errors.push(`S4: pick "${pick}" is not a key of module "${mod}"`);
        }
      }
    }

    // Every module the template touches must land live keys post-apply.
    const granted = new Set<string>([...grants, ...Object.values(moduleConfig).flat()]);
    const postApplyBag = new Set([...resolvedBag(data, bagTier), ...granted]);
    const touchedModules = new Set<string>([
      ...Object.keys(moduleConfig),
      ...grants.flatMap((g) => keyToModules[g] ?? []),
    ]);
    for (const mod of touchedModules) {
      const liveKeys = (data.capabilityFeatures[mod] ?? []).filter((k) => postApplyBag.has(k));
      if (liveKeys.length === 0) {
        errors.push(`S4: touches module "${mod}" but no key of it lands enabled on ${bagTier}`);
      }
    }

    // Bound-tier veto surface — a grant whose module the tier disables
    // would hand the recipient a capability their plan vetoes (the
    // get_scale-donor-into-get_seen leak). Tier-null packages have no
    // single bag — org-scope vetoing resolves at apply time. In-bag
    // grants are redundant noise, not errors.
    if (tierKey) {
      const bag = resolvedBag(data, bagTier);
      for (const g of granted) {
        if (bag.has(g)) {
          warnings.push(`S4: grant "${g}" is already provided by the ${bagTier} tier bag — redundant`);
        } else if (vetoedByBag(g, bag)) {
          errors.push(`S4: grant "${g}" is vetoed on ${bagTier} — a prefix/module _disabled sentinel sits in the tier bag`);
        } else if (g.endsWith('_flexible')) {
          errors.push(`S4: grant "${g}" confers module flexibility the ${bagTier} tier doesn't carry — <mod>_flexible is premier-tier mechanics, not grantable below it`);
        }
      }
    }

    // Billing/provider identifiers must never ride a template — applying
    // one would stamp the donor tenant's payment linkage onto recipients.
    for (const key of Object.keys(settings)) {
      if (/^metadata\.(stripe|braintree|paddle|chargebee|recurly)/i.test(key)) {
        errors.push(`S3: settings target "${key}" — billing identifiers must never be templated`);
      }
    }

    // Settings columns — the probe only runs against the live DB.
    if (data.settingsColumns) {
      for (const key of Object.keys(settings)) {
        if (key.startsWith('metadata.')) continue;
        if (!data.settingsColumns.has(key)) {
          errors.push(`S3: settings target "${key}" — column does not exist`);
        }
      }
    } else {
      warnings.push('S3: settings column existence unchecked (information_schema probe unavailable)');
    }

    // ── S9 — matrix + slot-count alignment ────────────────────────────
    const md = loadMatrix();
    const publicKey = PKG_TO_PUBLIC[pkg] ?? await resolvePublicKeyForPackage(pkg);
    if (!md) {
      warnings.push('S9: public-pricing source unavailable in this runtime — matrix alignment unchecked (CI smoke suite still pins it)');
    } else if (publicKey) {
      const { matrix, slotCounts } = md;
      const slot = slotCounts[publicKey];
      // Org-scope packages have no single ceiling — slots are per-location
      // (the 2500 figure is the org-wide budget, not a tier ceiling).
      const orgScoped = (t.meta as Record<string, unknown> | undefined)?.scope === 'organization';
      if (!orgScoped && slot != null && ceiling != null && slot !== ceiling) {
        errors.push(`S9: copy promises ${slot} slots but ${bagTier} ceiling is ${ceiling}`);
      }
      const covered = new Set<string>([
        ...resolvedBag(data, bagTier),
        ...granted,
        ...(pkg === 'get_established' ? ESTABLISHED_BILLING_KEYS : []),
      ]);
      for (const row of matrix) {
        const cell = row.cells[publicKey];
        const keys = MATRIX_KEYS[row.label];
        if (!cell || !keys || keys.length === 0) continue;
        if (cell === 'yes') {
          if (!keys.some((k) => covered.has(k))) {
            errors.push(
              `S9: "${row.label}" is marketed as included on ${publicKey} but no mapped key is in bag∪grants∪billing set`,
            );
          }
        } else if (keys.some((k) => granted.has(k))) {
          const hit = keys.filter((k) => granted.has(k));
          errors.push(`S9: "${row.label}" is marketed as ${cell} on ${publicKey} but template grants ${hit.join(', ')}`);
        }
      }
    } else {
      warnings.push(`S9: no public-pricing row for "${pkg}" — matrix alignment unchecked`);
    }

    return { errors, warnings };
  }

  /** Resolved tier bag (live contract probe primary, witness fallback) —
   *  shared with the capture reconcile in TemplateRegistryService. */
  static async tierBag(tierKey: string): Promise<Set<string>> {
    return resolvedBag(await contractData(), tierKey);
  }

  /** S3's sample limit for a bound tier: ceiling minus the 20% headroom,
   *  or 5 on a no-ceiling package. null tier → the directory_presence
   *  baseline (same default S3 applies). */
  static async sampleLimit(tierKey: string | null): Promise<number> {
    const bagTier = tierKey ?? 'directory_presence';
    const ceiling =
      (FIXTURE.sku_ceilings?.[bagTier] as number | undefined) ??
      (await contractData()).maxSkus[bagTier];
    return ceiling == null ? 5 : ceiling - Math.ceil(ceiling * 0.2);
  }

  /** Keys the package's public-pricing column markets as addon/no —
   *  granting them fails S9. null when the matrix source is unavailable
   *  in this runtime or the package has no public row. */
  static async marketedExcludedKeys(packageKey: string): Promise<Set<string> | null> {
    const md = loadMatrix();
    const publicKey = PKG_TO_PUBLIC[packageKey] ?? (await resolvePublicKeyForPackage(packageKey));
    if (!md || !publicKey) return null;
    const out = new Set<string>();
    for (const row of md.matrix) {
      const cell = row.cells[publicKey];
      if (cell !== 'addon' && cell !== 'no') continue;
      for (const k of MATRIX_KEYS[row.label] ?? []) out.add(k);
    }
    return out;
  }
}
