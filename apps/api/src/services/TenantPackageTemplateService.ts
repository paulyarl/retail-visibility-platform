/**
 * TenantPackageTemplateService — TENANT_PACKAGE_TEMPLATE_SPEC
 *
 * Package templates: versioned, frozen, smoke-tested configuration bundles
 * keyed to a published package (get_nearby / get_seen / …), applied to
 * tenants with fill-in semantics. Sources of truth:
 *   - artifacts: shared/package-templates/<pkg>/v<N>.json + manifest.json
 *   - ledger:    tenant_template_applications (raw SQL — client regen after
 *                migration 400 adds the Prisma models)
 *   - grants:    tenant_feature_purchases rows with source='template'
 *   - samples:   inventory_items rows with source='TEMPLATE_DEMO'
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { generateItemId, generateProductCatId } from '../lib/id-generator';
import { customAlphabet } from 'nanoid';

// ---------------------------------------------------------------------------
// Types (mirror the spec contracts)
// ---------------------------------------------------------------------------

export interface PackageTemplateItem {
  name: string;
  title?: string;
  price: number;
  price_cents: number;
  category_path: string[];
  description?: string;
  image_url?: string;
  stock: number;
  track_inventory: boolean;
  availability: string;
  brand?: string;
  sku?: string;
}

export interface PackageTemplate {
  meta: {
    package_key: string;
    version: number;
    status: 'draft' | 'approved' | 'superseded' | 'retired';
    approved_at: string | null;
    approved_by: string | null;
    sha256: string | null;
    /** §7.3 category variant group (absent on the base template). */
    category?: string;
    /** 'tenant' (default) applies to the tenant row. 'organization' packages
     *  are chain-segment config: writes land on the org's HERO tenant
     *  (org feature resolution reads the hero's org_* purchases), blinded
     *  to member tenants. Prerequisites enforced at apply: the tenant is
     *  an org member and the org flags a hero location. */
    scope?: 'tenant' | 'organization';
    notes?: string;
  };
  tier: { tier_key: string | null; trial: boolean };
  capabilities: {
    grants: string[];
    module_config: Record<string, string | string[]>;
  };
  settings: Record<string, unknown>;
  sample_catalog?: { source_stamp: string; items: PackageTemplateItem[] };
}

export interface TemplateResolution {
  template: PackageTemplate;
  version: number;
  sha256: string;
  packageKey: string;
  /** §7.3 variant group this resolution came from (absent = base template). */
  category?: string;
}

export type TemplateApplySource =
  | 'signup'
  | 'claim'
  | 'operator'
  | 'subscription_activation'
  | 'rung_selection';

export interface ApplyOptions {
  dryRun?: boolean;
  source: TemplateApplySource;
  appliedBy?: string;
  skipSamples?: boolean;
  /** §7.3 operator lock: '__base' forces the base artifact, another key
   *  forces that variant; unset = resolve from tenant.primary_category. */
  variant?: string;
  /** Escape hatch for the unclaimed-seed apply gate — deliberately
   *  pre-claim templating only. Default refuses: seeds are temporary,
   *  claim is the conversion into a platform member. */
  allowUnclaimedSeed?: boolean;
}

export interface ApplyDiff {
  capabilities_added: string[];
  capabilities_skipped: { key: string; reason: 'already_exists' | 'vetoed' | 'not_applicable' }[];
  settings_written: Record<string, unknown>;
  /** Keys overwritten on a transition: the incoming template's value
   *  replaced a value a prior mint of the same package stamped (the
   *  tenant never customized it — receipt-equal ⇒ template-owned). */
  settings_overridden?: string[];
  settings_skipped: { key: string; reason: 'tenant_customized' | 'not_applicable' }[];
  sample_items_inserted: number;
  sample_items_inserted_categories: string[];
  sample_items_skipped: { category_path: string[]; reason: 'real_items_exist' | 'opt_out' }[];
  tier_changed: { from: string; to: string } | null;
}

export interface ApplyResult {
  diff: ApplyDiff;
  ledgerId?: string;
  warnings: string[];
  /** Serving artifact this apply resolved (§7.3 variant-aware). */
  resolved?: { packageKey: string; variant: string | null; version: number };
}

interface Manifest {
  version: number;
  packages: Record<string, {
    current: number;
    versions: Record<string, string>;
    // §7.3 category variants — template = (package × category). Variant
    // artifacts live at <pkg>/<category>/v<N>.json and resolve in place of
    // the base when the tenant's category group matches.
    variants?: Record<string, { current: number; versions: Record<string, string> }>;
  }>;
}

// ---------------------------------------------------------------------------
// Artifact loading — build-time truth (§4.5: bundled, no runtime DB read)
// ---------------------------------------------------------------------------

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const TEMPLATES_DIR = path.join(REPO_ROOT, 'shared', 'package-templates');
const TIER_CONTRACT_PATH = path.join(REPO_ROOT, 'shared', 'tier-contract.json');

let _manifest: Manifest | null = null;
let _tierContract: { trial_map?: { canonical?: Record<string, string> }; tier_order?: string[] } | null = null;

function loadManifest(): Manifest {
  if (!_manifest) {
    _manifest = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, 'manifest.json'), 'utf-8'));
  }
  return _manifest as Manifest;
}

/** The tier contract fixture is canonical — trial_map + tier_order are
 *  derived, never re-declared here (surface_files 'asserted' entry). */
function tierContract() {
  if (!_tierContract) {
    try {
      _tierContract = JSON.parse(fs.readFileSync(TIER_CONTRACT_PATH, 'utf-8'));
    } catch {
      _tierContract = {};
    }
  }
  return _tierContract!;
}

/** trial_<base> → base, from the fixture's canonical map (pseudo tiers aren't in tier_order) */
function baseTier(tierKey: string): string {
  return tierContract().trial_map?.canonical?.[tierKey] ?? tierKey;
}

function tierIndex(tierKey: string): number {
  return (tierContract().tier_order ?? []).indexOf(baseTier(tierKey));
}

/** JSON-value deep equality — settings values are jsonb, so a stamped
 *  receipt and a read-back value compare structurally, not by identity. */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  return (
    ka.length === kb.length &&
    ka.every((k) => deepEqual(
      (a as Record<string, unknown>)[k],
      (b as Record<string, unknown>)[k],
    ))
  );
}

/** tier_key → package_key (published ladder only; organization/enterprise are
 *  sales-assisted — talk_to_us is operator-applied via Path C, never auto) */
const TIER_TO_PACKAGE: Record<string, string> = {
  directory_presence: 'get_found',
  discovery: 'get_nearby',
  storefront: 'get_seen',
  deposits: 'get_deposits',
  omnichannel: 'get_sales',
  professional: 'get_scale',
};

/** talk_to_us is the unpublished sales-assisted package for these tiers. */
const TALK_TO_US_TIERS = new Set(['organization', 'enterprise']);

/**
 * Merchant-facing public package vocabulary (web public-pricing.ts keys) →
 * template package key. The signup wizard carries `?package=nearby` as the
 * public key; the template registry is keyed `get_nearby`. Accept either on
 * the wire so Path A resolves the template instead of silently degrading.
 */
const PUBLIC_TO_TEMPLATE: Record<string, string> = {
  found: 'get_found',
  established: 'get_established',
  nearby: 'get_nearby',
  seen: 'get_seen',
  deposits: 'get_deposits',
  sales: 'get_sales',
  scale: 'get_scale',
  franchised: 'get_franchised',
  chain_bronze: 'get_chain_bronze',
  chain_silver: 'get_chain_silver',
  chain_gold: 'get_chain_gold',
  partner_certified: 'get_agency',
  talk_to_us: 'talk_to_us',
};

/**
 * The tier a template package is allowed to declare (S1 contract). `null`
 * means a non-tier package (org-scope or Get Established) whose template
 * must declare tier.tier_key null.
 */
const PACKAGE_EXPECTED_TIER: Record<string, string | null> = {
  get_found: 'directory_presence',
  get_established: null,
  get_nearby: 'discovery',
  get_seen: 'storefront',
  get_deposits: 'deposits',
  get_sales: 'omnichannel',
  get_scale: 'professional',
  // Org-scope: expected_tier_key asserts the ORGANIZATION's tier
  // (organizations_list.subscription_tier) — S1 amended (migration 442).
  get_franchised: 'organization',
  get_chain_bronze: 'chain_starter',
  get_chain_silver: 'chain_professional',
  get_chain_gold: 'chain_enterprise',
  get_agency: null,
  talk_to_us: null,
};

export function normalizeTemplatePackageKey(packageKey: string): string {
  return PUBLIC_TO_TEMPLATE[packageKey] ?? packageKey;
}

export function expectedTierForTemplatePackage(packageKey: string): string | null | undefined {
  const key = normalizeTemplatePackageKey(packageKey);
  return Object.prototype.hasOwnProperty.call(PACKAGE_EXPECTED_TIER, key)
    ? PACKAGE_EXPECTED_TIER[key]
    : undefined;
}

// ---------------------------------------------------------------------------
// Package catalog (TENANT_PACKAGE_CATALOG_SPEC — migration 431)
//
// The DB catalog is authoritative for the package→tier binding, public
// vocab key, and auto-apply flag; the code maps above are the committed
// baseline + offline fallback (dual-read convention, same as
// resolveCurrent / contractData).
// ---------------------------------------------------------------------------

export interface PackageCatalogRow {
  package_key: string;
  display_name: string | null;
  expected_tier_key: string | null;
  scope: 'tenant' | 'organization';
  public_key: string | null;
  auto_apply: boolean;
  notes: string | null;
  created_by: string | null;
}

/** Raw catalog read — null when the 431 columns/table aren't there yet. */
async function catalogRows(): Promise<PackageCatalogRow[]> {
  return prisma.$queryRawUnsafe<PackageCatalogRow[]>(
    `SELECT package_key, display_name, expected_tier_key, scope, public_key,
            auto_apply, notes, created_by
       FROM tenant_package_templates`,
  ).catch(() => []);
}

/** Single catalog row by package key — undefined when the catalog has no row. */
export async function getPackageCatalogRow(
  packageKey: string,
): Promise<PackageCatalogRow | undefined> {
  const key = normalizeTemplatePackageKey(packageKey);
  return (await catalogRows()).find((r) => r.package_key === key);
}

/** Catalog-aware tier binding: catalog row → code-map baseline. */
export async function resolveExpectedTierForPackage(
  packageKey: string,
): Promise<string | null | undefined> {
  const key = normalizeTemplatePackageKey(packageKey);
  const row = (await catalogRows()).find((r) => r.package_key === key);
  if (row) return row.expected_tier_key;
  return expectedTierForTemplatePackage(key);
}

/** Wire vocab → template key, catalog-aware: public_key → code map → raw. */
export async function resolveTemplatePackageKey(wireKey: string): Promise<string> {
  const row = (await catalogRows()).find((r) => r.public_key === wireKey);
  return row?.package_key ?? normalizeTemplatePackageKey(wireKey);
}

/** Path-D tier→package, catalog-aware: first auto_apply row on the tier. */
export async function resolvePackageForTier(baseTierKey: string): Promise<string | undefined> {
  const row = (await catalogRows()).find(
    (r) => r.expected_tier_key === baseTierKey && r.auto_apply,
  );
  return row?.package_key ?? TIER_TO_PACKAGE[baseTierKey];
}

/** Public vocab key for S9/matrix wiring: catalog → PKG_TO_PUBLIC baseline. */
export async function resolvePublicKeyForPackage(packageKey: string): Promise<string | undefined> {
  const row = (await catalogRows()).find((r) => r.package_key === packageKey);
  if (row?.public_key) return row.public_key;
  return undefined;
}

/** True when the key is a known package (catalog or manifest baseline). */
export async function isKnownPackage(packageKey: string): Promise<boolean> {
  if (loadManifest().packages[packageKey]) return true;
  return (await catalogRows()).some((r) => r.package_key === packageKey);
}

const nanoid = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12);

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

/** primary_category string → variant group (§7.3; retail is the base set) */
const CATEGORY_GROUPS: Record<string, RegExp> = {
  restaurant:
    /\b(restaurant|cafe|coffee|bakery|pizza|food|deli|diner|bistro|taqueria|taco|barbecue|bbq|seafood|sushi|burger|brew|grill|donut|ice cream|juice|winery|brewery|bar\b|pub|kitchen|catering|sandwich|wings|ramen|pho)\b/i,
  services:
    /\b(salon|barber|spa\b|nail|repair|auto\b|clean|laundry|dry clean|plumb|electric|hvac|landscap|lawn|tattoo|groom|fitness|gym|yoga|massage|dental|dentist|medical|clinic|vet|pet\s|legal|law\b|account|tax\b|insurance|real estate|realty|photo|tutor|daycare|child ?care|moving|storage|locksmith|print|sign|tailor|alteration|watch|jewel|optical|hearing|chiro|physical therapy|therapy|counsel|notary|studio|academy|school|class)\b/i,
};

function categoryGroup(primaryCategory: string | null | undefined): string | null {
  if (!primaryCategory) return null;
  for (const [group, re] of Object.entries(CATEGORY_GROUPS)) {
    if (re.test(primaryCategory)) return group;
  }
  return null;
}

/** Shelf display category → variant slot key ('African Grocery Store' →
 *  'african_grocery') — mirrors the web's categorySlug. Variant slots
 *  ARE shelf-category slugs, so a shelf match IS a variant match: new
 *  variants registered as categories auto-resolve with no map edit.
 *  CATEGORY_GROUPS stays as the coarse-group fallback (restaurant/
 *  services are group names, not shelf categories). */
const categorySlotKey = (c: string) =>
  c.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

export class TenantPackageTemplateService {

  /** True if `to` is the same or a higher rung than `from` (trial_* → base). */
  static isSameOrHigherTier(from: string, to: string): boolean {
    return tierIndex(to) >= tierIndex(from);
  }

  /** Tenant's variant resolution key from its full category shelf —
   *  the same shelf the directory/place surfaces union (dsl ∪ seed ∪
   *  prospect-queue ∪ listing). Pass 1: exact shelf-slug match against
   *  the package's known slots (primary first, then secondaries —
   *  specific variants like 'african_grocery' resolve without a
   *  CATEGORY_GROUPS entry). Pass 2: the coarse group regexes as
   *  fallback, gated on the group being an actual slot. */
  private static async tenantCategoryKey(
    tenantId: string,
    known: Set<string>,
  ): Promise<string | null> {
    const { primary, secondaries } = await this.tenantCategories(tenantId);
    const shelf = [primary, ...secondaries].filter((c): c is string => !!c);
    for (const cat of shelf) {
      const slug = categorySlotKey(cat);
      if (slug && known.has(slug)) return slug;
    }
    for (const cat of shelf) {
      const g = categoryGroup(cat);
      if (g && known.has(g)) return g;
    }
    return null;
  }

  /**
   * Org-scope apply target (meta.scope === 'organization'): the tenant must
   * be an org member and the org must flag a hero location
   * (metadata.isHeroLocation). Returns the hero tenant id + the ORG's
   * subscription tier — org capabilities resolve from the org's tier bag
   * plus the hero tenant's org_* feature purchases, so grants are written
   * on the hero and the diff is computed against the org tier.
   */
  private static async orgApplyTarget(
    tenantId: string,
  ): Promise<{ tenantId: string; tier: string; organizationId: string } | null> {
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { organization_id: true },
    });
    if (!tenant?.organization_id) return null;
    const org = await prisma.organizations_list.findUnique({
      where: { id: tenant.organization_id },
      select: { subscription_tier: true },
    });
    if (!org) return null;
    const members = await prisma.tenants.findMany({
      where: { organization_id: tenant.organization_id },
      select: { id: true, metadata: true },
    });
    const hero = members.find(
      (m) => (m.metadata as Record<string, unknown> | null)?.isHeroLocation === true ||
             (m.metadata as Record<string, unknown> | null)?.isHeroLocation === 'true',
    );
    if (!hero) return null;
    return {
      tenantId: hero.id,
      tier: org.subscription_tier ?? 'directory_presence',
      organizationId: tenant.organization_id,
    };
  }

  /** Manifest pin map for the drift card: "pkg[.cat]" → { version → pin }. */
  static manifestPins(): Record<string, Record<string, string>> {
    const manifest = loadManifest();
    const out: Record<string, Record<string, string>> = {};
    for (const [pkg, entry] of Object.entries(manifest.packages)) {
      out[pkg] = { ...entry.versions };
      for (const [cat, variant] of Object.entries(entry.variants ?? {})) {
        out[`${pkg}.${cat}`] = { ...variant.versions };
      }
    }
    return out;
  }

  /**
   * Resolve the serving template — platform-registry spec §6 dual-read:
   * 1. env current pointer → approved version row
   * 2. latest approved version for the slot (pointer missing)
   * 3. bundled manifest artifact (fresh env / not yet seeded)
   */
  static async resolveCurrent(packageKey: string, category?: string | null): Promise<TemplateResolution> {
    const cat = category ?? '';
    const pointed = await prisma.$queryRawUnsafe<
      { id: string; version: number; content: unknown; sha256: string; status: string }[]
    >(
      `SELECT v.id, v.version, v.content, v.sha256, v.status
         FROM tenant_package_template_current c
         JOIN tenant_package_template_versions v ON v.id = c.version_id
        WHERE c.package_key = $1 AND c.category = $2
        LIMIT 1`,
      packageKey, cat,
    ).catch(() => []); // table absent pre-401 → manifest path
    // The pointer is authoritative: serve whatever it references, even if a
    // newer draft's approve() superseded the still-serving row mid-pipeline.
    if (pointed[0] && pointed[0].status !== 'retired') {
      return {
        template: pointed[0].content as PackageTemplate,
        version: pointed[0].version,
        sha256: pointed[0].sha256,
        packageKey,
        ...(cat ? { category: cat } : {}),
      };
    }
    const latest = await prisma.$queryRawUnsafe<
      { id: string; version: number; content: unknown; sha256: string }[]
    >(
      `SELECT id, version, content, sha256
         FROM tenant_package_template_versions
        WHERE package_key = $1 AND category = $2 AND status = 'approved'
        ORDER BY version DESC LIMIT 1`,
      packageKey, cat,
    ).catch(() => []);
    if (latest[0]) {
      return {
        template: latest[0].content as PackageTemplate,
        version: latest[0].version,
        sha256: latest[0].sha256,
        packageKey,
        ...(cat ? { category: cat } : {}),
      };
    }
    // Catalog-known packages without a registry version have no artifact to
    // serve — say that instead of the manifest's "unknown package" (431).
    if (await isKnownPackage(packageKey)) {
      throw new Error(
        `Package ${packageKey} has no approved or bundled version — publish a registry version first`,
      );
    }
    return this.resolveFromManifest(packageKey, category);
  }

  /** Resolve the bundled-manifest template (repo baseline / fresh env). */
  static resolveFromManifest(packageKey: string, category?: string | null): TemplateResolution {
    const manifest = loadManifest();
    const entry = manifest.packages[packageKey];
    if (!entry) {
      throw new Error(`Unknown package template: ${packageKey}`);
    }
    // §7.3 variant resolution — category-specific artifact where one
    // exists, base package template otherwise.
    const variant = category ? entry.variants?.[category] : undefined;
    if (variant) {
      const v = variant.current;
      const file = path.join(TEMPLATES_DIR, packageKey, category!, `v${v}.json`);
      const template = JSON.parse(fs.readFileSync(file, 'utf-8')) as PackageTemplate;
      return {
        template,
        version: v,
        sha256: variant.versions[String(v)] ?? '',
        packageKey,
        category: category!,
      };
    }
    const version = entry.current;
    const file = path.join(TEMPLATES_DIR, packageKey, `v${version}.json`);
    const template = JSON.parse(fs.readFileSync(file, 'utf-8')) as PackageTemplate;
    return {
      template,
      version,
      sha256: entry.versions[String(version)] ?? '',
      packageKey,
    };
  }

  /** Effective feature keys for a tenant: tier bag ∪ active template/purchase grants. */
  private static async effectiveFeatureKeys(tenantId: string, tierKey: string): Promise<Set<string>> {
    const keys = new Set<string>();
    const tierRow = await prisma.subscription_tiers_list.findUnique({
      where: { tier_key: baseTier(tierKey) },
      select: { id: true },
    });
    if (tierRow) {
      const bag = await prisma.tier_features_list.findMany({
        where: { tier_id: tierRow.id, is_enabled: true },
        select: { feature_key: true },
      });
      bag.forEach((f) => keys.add(f.feature_key));
    }
    const purchases = await prisma.tenant_feature_purchases.findMany({
      where: { tenant_id: tenantId, status: 'active' },
      select: { feature_key: true },
    });
    purchases.forEach((p) => keys.add(p.feature_key));
    return keys;
  }

  /**
   * Compute the fill-in diff without writing (dry-run core + apply core).
   */
  private static async computeDiff(
    tenantId: string,
    tenantTier: string,
    template: PackageTemplate,
    skipSamples?: boolean,
    /** Prior mints' settings_written receipts for (tenant, package):
     *  key → stamped values. A current value that still equals a stamped
     *  one is template-owned — a transition may overwrite it. */
    templateOwned?: Map<string, unknown[]>,
  ): Promise<ApplyDiff> {
    const enabledKeys = await this.effectiveFeatureKeys(tenantId, tenantTier);
    // Any tfp row (active or not) blocks a duplicate insert via
    // tfp_unique_tenant_feature — count it as existing so the diff never
    // claims a grant that createMany(skipDuplicates) would silently drop.
    const allPurchaseKeys = new Set(
      (
        await prisma.tenant_feature_purchases.findMany({
          where: { tenant_id: tenantId },
          select: { feature_key: true },
        })
      ).map((p) => p.feature_key),
    );

    // 1. Capability grants — additive only
    const capabilities_added: string[] = [];
    const capabilities_skipped: ApplyDiff['capabilities_skipped'] = [];
    for (const key of template.capabilities?.grants ?? []) {
      if (/_disabled$/.test(key)) {
        capabilities_skipped.push({ key, reason: 'vetoed' });
      } else if (enabledKeys.has(key) || allPurchaseKeys.has(key)) {
        capabilities_skipped.push({ key, reason: 'already_exists' });
      } else {
        capabilities_added.push(key);
      }
    }

    // 1b. Module picks — spec §2: "a selection grants the chosen key via
    // tfp and records the pick in settings; it does NOT veto siblings".
    // Tier-bag keys are defaults, not choices — a module counts as
    // tenant-customized only when the tenant holds a concrete
    // (non-sentinel) purchase/template row in it.
    const moduleConfig = template.capabilities?.module_config ?? {};
    const addedSet = new Set(capabilities_added);
    if (Object.keys(moduleConfig).length > 0) {
      const purchaseKeys = new Set(
        (
          await prisma.tenant_feature_purchases.findMany({
            where: { tenant_id: tenantId, status: 'active' },
            select: { feature_key: true },
          })
        ).map((p) => p.feature_key),
      );
      const moduleMap = await this.moduleKeyMap();
      for (const [mod, picksRaw] of Object.entries(moduleConfig)) {
        const picks = Array.isArray(picksRaw) ? picksRaw : [picksRaw];
        const moduleKeys = moduleMap.get(mod);
        if (!moduleKeys) {
          for (const key of picks) {
            if (!addedSet.has(key)) {
              capabilities_skipped.push({ key, reason: 'not_applicable' });
            }
          }
          continue;
        }
        const tenantChose = [...purchaseKeys].some(
          (k) => moduleKeys.has(k) && !/_flexible$|_disabled$/.test(k),
        );
        for (const key of picks) {
          if (addedSet.has(key)) continue;
          if (/_disabled$/.test(key)) {
            capabilities_skipped.push({ key, reason: 'vetoed' });
          } else if (tenantChose || enabledKeys.has(key) || allPurchaseKeys.has(key)) {
            capabilities_skipped.push({ key, reason: 'already_exists' });
          } else {
            capabilities_added.push(key);
            addedSet.add(key);
          }
        }
      }
    }

    // 2. Settings — "<table>.<column>" fill-in (tenant-customized wins).
    // Exception: a value still equal to a prior mint's stamped value is
    // template-owned — a transition (variant re-wrap or version upgrade)
    // overwrites it instead of skipping.
    const settings_written: Record<string, unknown> = {};
    const settings_overridden: string[] = [];
    const settings_skipped: ApplyDiff['settings_skipped'] = [];
    for (const [key, value] of Object.entries(template.settings ?? {})) {
      const current = await this.readSetting(tenantId, key);
      if (current === undefined || current === null || current === '') {
        settings_written[key] = value;
      } else if (templateOwned?.get(key)?.some((stamped) => deepEqual(stamped, current))) {
        settings_written[key] = value;
        if (!deepEqual(value, current)) settings_overridden.push(key);
      } else {
        settings_skipped.push({ key, reason: 'tenant_customized' });
      }
    }

    // 3. Sample catalog — per-category skip where real items exist
    let sample_items_inserted = 0;
    let sample_items_inserted_categories: string[] = [];
    let sample_items_skipped: ApplyDiff['sample_items_skipped'] = [];
    const items = template.sample_catalog?.items ?? [];
    if (skipSamples || items.length === 0) {
      if (skipSamples && items.length > 0) {
        sample_items_skipped = items.map((i) => ({
          category_path: i.category_path,
          reason: 'opt_out' as const,
        }));
      }
    } else {
      const realPaths = (
        await prisma.inventory_items.findMany({
          where: { tenant_id: tenantId, source: { not: 'TEMPLATE_DEMO' } },
          select: { category_path: true },
        })
      ).flatMap((i) => i.category_path);
      const realCategories = new Set(realPaths);
      const toInsert = items.filter((i) => !i.category_path.some((c) => realCategories.has(c)));
      sample_items_inserted = toInsert.length;
      sample_items_inserted_categories = toInsert.flatMap((i) => i.category_path);
      sample_items_skipped = items
        .filter((i) => i.category_path.some((c) => realCategories.has(c)))
        .map((i) => ({ category_path: i.category_path, reason: 'real_items_exist' as const }));
    }

    // 4. Tier change — only upward, never downgrade (§2.1 rule 6)
    let tier_changed: ApplyDiff['tier_changed'] = null;
    if (template.tier?.tier_key) {
      const to = template.tier.trial ? `trial_${template.tier.tier_key}` : template.tier.tier_key;
      if (tierIndex(template.tier.tier_key) > tierIndex(tenantTier) && to !== tenantTier) {
        tier_changed = { from: tenantTier, to };
      }
    }

    // A key declared in both grants and module_config can be skipped twice —
    // dedupe so the stored diff/cockpit warning counts stay truthful.
    const seenSkipped = new Set<string>();
    const capabilities_skipped_unique = capabilities_skipped.filter((s) => {
      const id = `${s.key}|${s.reason}`;
      if (seenSkipped.has(id)) return false;
      seenSkipped.add(id);
      return true;
    });

    return {
      capabilities_added,
      capabilities_skipped: capabilities_skipped_unique,
      settings_written,
      ...(settings_overridden.length ? { settings_overridden } : {}),
      settings_skipped,
      sample_items_inserted,
      sample_items_inserted_categories,
      sample_items_skipped,
      tier_changed,
    };
  }

  /** Declared §7.3 variant keys for a package — manifest ∪ registry. */
  private static async knownVariantKeys(packageKey: string): Promise<Set<string>> {
    const keys = new Set(Object.keys(loadManifest().packages[packageKey]?.variants ?? {}));
    const rows = await prisma.$queryRawUnsafe<{ category: string }[]>(
      `SELECT DISTINCT category FROM tenant_package_template_versions
        WHERE package_key = $1 AND category <> ''`,
      packageKey,
    ).catch(() => [] as { category: string }[]); // table absent pre-401
    for (const r of rows) keys.add(r.category);
    return keys;
  }

  /** Vocabulary for the draft composer: module → feature keys, every
   *  writable settings column, and all active feature keys (for grants
   *  that may not have a module home). */
  static async composerVocabulary(): Promise<{
    modules: Record<string, string[]>;
    settingsColumns: string[];
    /** 'table.column' → Postgres udt_name — the composer's per-type
     *  value control (bool select, numeric, validated JSON). Surface-
     *  only keys outside the tenant_*_settings family fall back to
     *  'text' (free-form). */
    settingsTypes: Record<string, string>;
    features: string[];
  }> {
    const moduleMap = await this.moduleKeyMap();
    const modules = Object.fromEntries(
      [...moduleMap.entries()].map(([m, keys]) => [m, [...keys].sort()]),
    );
    const features = (
      await prisma.features_list.findMany({
        where: { is_active: true },
        select: { key: true },
        orderBy: { key: 'asc' },
      })
    ).map((f) => f.key);
    const settingsColumns = [
      ...new Set([...this.templateSettingsSurface(), ...(await this.tenantSettingsColumns())]),
    ].sort();
    const types = await this.settingsColumnTypes();
    const settingsTypes = Object.fromEntries(
      settingsColumns.map((c) => [c, types[c] ?? 'text']),
    );
    return { modules, settingsColumns, settingsTypes, features };
  }

  /** 'table.column' → udt_name for the tenant_*_settings family — same
   *  system/secret filters as tenantSettingsColumns. Cached per process:
   *  the column inventory changes only on migration. */
  private static settingsColumnTypesCache?: Record<string, string>;
  private static async settingsColumnTypes(): Promise<Record<string, string>> {
    if (this.settingsColumnTypesCache) return this.settingsColumnTypesCache;
    const rows = await prisma.$queryRawUnsafe<{ key: string; udt: string }[]>(
      `SELECT table_name || '.' || column_name AS key, udt_name AS udt
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name LIKE 'tenant\\_%\\_settings'`,
    );
    const SYSTEM = new Set(['id', 'tenant_id', 'created_at', 'updated_at', 'metadata']);
    const SECRET = /key|secret|token|password|credential|encrypted/i;
    const map: Record<string, string> = {};
    for (const r of rows) {
      const col = r.key.split('.').pop()!;
      if (!SYSTEM.has(col) && !SECRET.test(col)) map[r.key] = r.udt;
    }
    return (this.settingsColumnTypesCache = map);
  }

  /** capability_type key → its feature keys (module → option keyspace). */
  private static moduleKeyMapCache?: Map<string, Set<string>>;
  private static async moduleKeyMap(): Promise<Map<string, Set<string>>> {
    if (this.moduleKeyMapCache) return this.moduleKeyMapCache;
    const links = await prisma.capability_features_list.findMany({
      where: { is_active: true },
      select: {
        capability_type_list: { select: { key: true } },
        features_list: { select: { key: true, is_active: true } },
      },
    });
    const map = new Map<string, Set<string>>();
    for (const l of links) {
      const mod = l.capability_type_list?.key;
      const key = l.features_list?.key;
      if (!mod || !key || l.features_list?.is_active === false) continue;
      (map.get(mod) ?? map.set(mod, new Set()).get(mod)!).add(key);
    }
    this.moduleKeyMapCache = map;
    return map;
  }

  /** Read a "<table>.<column>" or "metadata.<key>" setting. */
  private static async readSetting(tenantId: string, key: string): Promise<unknown> {
    const dot = key.indexOf('.');
    if (dot < 0) return undefined;
    const table = key.slice(0, dot);
    const column = key.slice(dot + 1);
    if (!/^[a-z][a-z0-9_]*$/.test(table) || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(column)) return undefined;

    if (table === 'metadata') {
      const t = await prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { metadata: true },
      });
      return (t?.metadata as Record<string, unknown> | null)?.[column];
    }
    if (!/^tenant_\w+_settings$/.test(table)) return undefined; // whitelist shape
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT "${column}" AS v FROM ${table} WHERE tenant_id = $1 LIMIT 1`,
      tenantId,
    );
    return rows[0]?.v;
  }

  /** Cached information_schema udt_name for a tenant_*_settings column —
   *  typed targets (jsonb, numeric, text[]) need an explicit cast on write:
   *  raw params arrive as text and Postgres refuses the implicit conversion. */
  private static _settingsColumnTypes = new Map<string, string>();

  private static async settingsColumnType(
    table: string,
    column: string,
    client: Prisma.TransactionClient | typeof prisma = prisma,
  ): Promise<string | null> {
    const key = `${table}.${column}`;
    if (!this._settingsColumnTypes.has(key)) {
      const rows = await client.$queryRawUnsafe<{ udt_name: string }[]>(
        `SELECT udt_name FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
        table,
        column,
      );
      this._settingsColumnTypes.set(key, rows[0]?.udt_name ?? '');
    }
    return this._settingsColumnTypes.get(key) || null;
  }

  /** Write a "<table>.<column>" or "metadata.<key>" setting (fill-in caller guarantees absence). */
  private static async writeSetting(
    tenantId: string,
    key: string,
    value: unknown,
    client: Prisma.TransactionClient | typeof prisma = prisma,
  ): Promise<void> {
    const dot = key.indexOf('.');
    const table = key.slice(0, dot);
    const column = key.slice(dot + 1);

    if (table === 'metadata') {
      const t = await client.tenants.findUnique({ where: { id: tenantId }, select: { metadata: true } });
      const metadata = { ...((t?.metadata as Record<string, unknown>) ?? {}), [column]: value };
      await client.tenants.update({
        where: { id: tenantId },
        data: { metadata: metadata as never },
      });
      return;
    }
    if (!/^tenant_\w+_settings$/.test(table)) return;

    const exists = await client.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM ${table} WHERE tenant_id = $1 LIMIT 1`,
      tenantId,
    );
    const udt = await this.settingsColumnType(table, column, client);
    const cast = udt && /^_?[a-z0-9]+$/.test(udt) ? `::${udt}` : '';
    const param =
      value === null || value === undefined
        ? null
        : udt === 'jsonb' || udt === 'json'
          ? JSON.stringify(value)
          : udt?.startsWith('_')
            ? Array.isArray(value)
              ? `{${value.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(',')}}`
              : String(value)
            : value instanceof Date
              ? value.toISOString()
              : String(value);
    if (exists.length > 0) {
      await client.$executeRawUnsafe(
        `UPDATE ${table} SET "${column}" = $2${cast} WHERE tenant_id = $1`,
        tenantId,
        param,
      );
    } else {
      await client.$executeRawUnsafe(
        `INSERT INTO ${table} (id, tenant_id, "${column}") VALUES (gen_random_uuid()::text, $1, $2${cast})`,
        tenantId,
        param,
      );
    }
  }

  /**
   * Apply a package template to a tenant with fill-in semantics.
   * Returns the written diff + ledger id. Idempotent per (tenant, package).
   */
  static async apply(tenantId: string, packageKey: string, options: ApplyOptions): Promise<ApplyResult> {
    // §7.3 variant resolution: explicit operator lock wins; otherwise the
    // tenant's category shelf drives it (slug match → group fallback).
    // An explicit variant must be a declared key — resolveCurrent silently
    // falls back to base on an unknown category, which would silently
    // break the lock.
    const known = await this.knownVariantKeys(packageKey);
    if (options.variant && options.variant !== '__base') {
      if (!known.has(options.variant)) {
        throw new Error(
          `Package ${packageKey} has no '${options.variant}' variant ` +
            `(declared: ${[...known].join(', ') || 'none'})`,
        );
      }
    }
    const category =
      options.variant === undefined
        ? await this.tenantCategoryKey(tenantId, known)
        : options.variant === '__base'
          ? null
          : options.variant;
    const { template, version, category: resolvedVariant } = await this.resolveCurrent(packageKey, category);

    // Env gate (spec §4.5/S10): draft artifacts apply on local/stg only —
    // production requires 'approved' or 'superseded'. Dry-run is always safe.
    const isProd =
      process.env.NODE_ENV === 'production' ||
      (process.env.SENTRY_ENVIRONMENT ?? '').startsWith('prod');
    if (!options.dryRun && isProd && !['approved', 'superseded'].includes(template.meta.status)) {
      throw new Error(
        `Template ${packageKey} v${version} is '${template.meta.status}' — ` +
          `production apply requires an approved version`,
      );
    }

    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { subscription_tier: true },
    });
    if (!tenant) throw new Error(`Store not found: ${tenantId}`);
    const tenantTier = tenant.subscription_tier ?? 'directory_presence';

    // talk_to_us is the unpublished sales-assisted package for the
    // organization/enterprise cohorts — never applied to a lower rung.
    if (
      normalizeTemplatePackageKey(packageKey) === 'talk_to_us' &&
      !TALK_TO_US_TIERS.has(baseTier(tenantTier))
    ) {
      throw new Error(
        `Package talk_to_us targets organization/enterprise — tenant ${tenantId} is on '${tenantTier}'`,
      );
    }

    // Org-scope packages (chain segment): the apply target is the org's
    // hero tenant and the baseline tier is the ORG's subscription tier —
    // org capability resolution reads org tier bag + hero's org_* tfp.
    // "No org membership / no hero → no apply" is the prerequisite gate.
    let targetTenantId = tenantId;
    let targetTier = tenantTier;
    let appliedOrganizationId: string | null = null;
    if (template.meta.scope === 'organization') {
      const target = await this.orgApplyTarget(tenantId);
      if (!target) {
        throw new Error(
          `Package ${packageKey} is organization-scoped — tenant ${tenantId} ` +
            `must belong to an organization that flags a hero location`,
        );
      }
      targetTenantId = target.tenantId;
      targetTier = target.tier;
      appliedOrganizationId = target.organizationId;
    }

    // Unclaimed-seed gate: a seed (draft/published/invited/suppressed) is
    // temporary — claim is the conversion into a platform member, and the
    // fewer platform surfaces an unclaimed seed touches the better. A
    // pre-claim apply would burn the once-per-package ledger row and write
    // TEMPLATE_DEMO items the migration-319 gate forces inactive forever.
    // Dry-run stays open (preview only); allowUnclaimedSeed is the
    // deliberate escape hatch.
    if (!options.dryRun && !options.allowUnclaimedSeed) {
      const unclaimedSeed = await prisma.directory_presence_seeds.findFirst({
        where: { tenant_id: targetTenantId, status: { not: 'claimed' } },
        select: { status: true },
      });
      if (unclaimedSeed) {
        throw new Error(
          `seed_unclaimed: tenant ${targetTenantId} has a seed in status ` +
            `'${unclaimedSeed.status}' — claim converts it into a platform ` +
            `member before templating`,
        );
      }
    }

    // Prior mints' settings receipts — a value still stamped at a mint's
    // written value is template-owned (the tenant never customized it),
    // so a transition may overwrite it rather than skip (§transitions).
    const priorMints = await prisma.$queryRawUnsafe<
      { diff: { settings_written?: Record<string, unknown> } | null }[]
    >(
      `SELECT diff FROM tenant_template_applications
        WHERE tenant_id = $1 AND package_key = $2`,
      targetTenantId,
      packageKey,
    );
    const templateOwned = new Map<string, unknown[]>();
    for (const mint of priorMints) {
      for (const [k, v] of Object.entries(mint.diff?.settings_written ?? {})) {
        const list = templateOwned.get(k) ?? [];
        list.push(v);
        templateOwned.set(k, list);
      }
    }

    const diff = await this.computeDiff(
      targetTenantId,
      targetTier,
      template,
      options.skipSamples,
      templateOwned.size ? templateOwned : undefined,
    );
    const warnings: string[] = [];
    if (diff.capabilities_skipped.length) {
      warnings.push(`${diff.capabilities_skipped.length} grant(s) skipped`);
    }
    if (diff.settings_skipped.length) {
      warnings.push(`${diff.settings_skipped.length} setting(s) kept (tenant customized)`);
    }
    if (diff.settings_overridden?.length) {
      warnings.push(`${diff.settings_overridden.length} setting(s) overwritten (template transition)`);
    }

    const resolved = {
      packageKey,
      variant: resolvedVariant ?? null,
      version,
    };
    if (options.dryRun) {
      return { diff, warnings, resolved };
    }

    // --- writes (one transaction: partial state + no ledger is impossible) ---
    const ledgerDiff = {
      ...diff,
      ...(resolvedVariant ? { variant: resolvedVariant } : {}),
      ...(appliedOrganizationId ? { applied_organization_id: appliedOrganizationId } : {}),
    };
    // Pre-warm the settings column-type cache outside the transaction —
    // each writeSetting would otherwise spend an information_schema
    // round-trip inside the tx window (captured artifacts carry 100+ keys).
    await Promise.all(
      Object.keys(diff.settings_written)
        .map((k) => k.split('.', 2))
        .filter(([t]) => /^tenant_\w+_settings$/.test(t))
        .map(([t, c]) => this.settingsColumnType(t, c)),
    );
    const outcome = await prisma.$transaction(async (tx) => {
      // Idempotency: ledger unique (tenant_id, package_key, variant,
      // version) — migrations 432/433. Distinct variants are separate
      // lineages (restaurant → bakery transitions mint a second row);
      // same lineage re-applies only when the resolved version is newer
      // than the latest mint — version upgrades mint a second row,
      // re-apply at the same or an older (rolled-back) version stays
      // idempotent. Re-checked inside the transaction so a concurrent
      // apply cannot double-write.
      const existing = await tx.$queryRawUnsafe<{ id: string; version: number }[]>(
        `SELECT id, version FROM tenant_template_applications
          WHERE tenant_id = $1 AND package_key = $2
            AND COALESCE(diff->>'variant', '') = $3
          ORDER BY version DESC
          LIMIT 1`,
        targetTenantId,
        packageKey,
        resolvedVariant ?? '',
      );
      if (existing.length > 0 && existing[0].version >= version) {
        return { ledgerId: existing[0].id, already: true };
      }

      // 1. Capability grants → tenant_feature_purchases (source='template')
      if (diff.capabilities_added.length) {
        await tx.tenant_feature_purchases.createMany({
          data: diff.capabilities_added.map((feature_key) => ({
            tenant_id: targetTenantId,
            feature_key,
            source: 'template',
            status: 'active',
            metadata: { package_key: packageKey, version, applied_path: options.source } as never,
          })),
          skipDuplicates: true,
        });
      }

      // 2. Settings writes
      for (const [key, value] of Object.entries(diff.settings_written)) {
        await this.writeSetting(targetTenantId, key, value, tx);
      }

      // 3. Sample items
      if (diff.sample_items_inserted > 0 && template.sample_catalog) {
        const realCats = new Set(diff.sample_items_inserted_categories);
        const toInsert = template.sample_catalog.items.filter((i) =>
          i.category_path.some((c) => realCats.has(c)),
        );
        const now = new Date();
        // Category is two fields on inventory_items: the slug path plus the
        // tenant's directory_category row. Artifacts carry the portable slug;
        // the per-tenant id is resolved here (find-or-create by slug, same as
        // the Clover/quick-start importers).
        const leafSlugs = [...new Set(toInsert
          .map((i) => i.category_path[i.category_path.length - 1])
          .filter((s): s is string => !!s))];
        const categoryIds = new Map<string, string>();
        for (const slug of leafSlugs) {
          const existing = await tx.directory_category.findFirst({
            where: { tenantId: targetTenantId, slug },
          });
          categoryIds.set(slug, existing?.id ?? (await tx.directory_category.create({
            data: {
              id: generateProductCatId(targetTenantId),
              tenantId: targetTenantId,
              name: slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              slug,
              isActive: true,
              updatedAt: now,
            },
          })).id);
        }
        await tx.inventory_items.createMany({
          data: toInsert.map((item) => ({
            id: generateItemId(),
            tenant_id: targetTenantId,
            sku: item.sku ?? `tmpl-${packageKey}-${nanoid(6)}`,
            name: item.name,
            title: item.title ?? item.name,
            brand: item.brand ?? 'Sample',
            price: item.price,
            price_cents: item.price_cents,
            currency: 'USD',
            category_path: item.category_path,
            directory_category_id: categoryIds.get(item.category_path[item.category_path.length - 1]) ?? null,
            description: item.description ?? null,
            image_url: item.image_url ?? null,
            stock: item.stock,
            track_inventory: item.track_inventory,
            availability: item.availability as 'in_stock' | 'out_of_stock' | 'preorder',
            source: 'TEMPLATE_DEMO',
            updated_at: now,
          })),
        });
      }

      // 4. Tier change
      const tierChange = diff.tier_changed;
      if (tierChange) {
        await tx.tenants.update({
          where: { id: targetTenantId },
          data: {
            subscription_tier: tierChange.to,
            ...(tierChange.to.startsWith('trial_')
              ? {
                  subscription_status: 'trial',
                  trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
                }
              : { subscription_status: 'active' }),
            status_changed_at: new Date(),
          },
        });
      }

      // 5. Ledger row — package_key stays the base key (once-per-package);
      // the applied variant is recorded inside the stored diff.
      const ledgerId = `tapp-${nanoid()}`;
      await tx.$executeRawUnsafe(
        `INSERT INTO tenant_template_applications
           (id, tenant_id, package_key, version, source, applied_by, diff)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        ledgerId,
        targetTenantId,
        packageKey,
        version,
        options.source,
        options.appliedBy ?? null,
        JSON.stringify(ledgerDiff),
      );
      return { ledgerId, already: false };
    }, { timeout: 60_000 });

    if (outcome.already) {
      return {
        diff,
        warnings: [
          ...warnings,
          `already applied — ledger row exists for this ${resolvedVariant ? 'variant' : 'base'} lineage`,
        ],
        ledgerId: outcome.ledgerId,
        resolved,
      };
    }
    return { diff, warnings, ledgerId: outcome.ledgerId, resolved };
  }

  /** Dry-run — compute the diff without writing. */
  static async dryRun(tenantId: string, packageKey: string, variant?: string): Promise<ApplyResult> {
    return this.apply(tenantId, packageKey, { dryRun: true, source: 'operator', variant });
  }

  /** Whether this package was already applied to the tenant. */
  static async hasApplied(tenantId: string, packageKey: string): Promise<boolean> {
    const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM tenant_template_applications WHERE tenant_id = $1 AND package_key = $2 LIMIT 1`,
      tenantId,
      packageKey,
    );
    return rows.length > 0;
  }

  /** Application history for a tenant (cockpit/support). */
  static async getHistory(tenantId: string) {
    return prisma.$queryRawUnsafe<
      { id: string; package_key: string; version: number; source: string; applied_by: string | null; diff: unknown; applied_at: Date }[]
    >(
      `SELECT id, package_key, version, source, applied_by, diff, applied_at
         FROM tenant_template_applications WHERE tenant_id = $1 ORDER BY applied_at DESC`,
      tenantId,
    );
  }

  /**
   * Cockpit §7.1 — fleet ledger: one row per application event, joined to the
   * tenant for name/slug, with the live count of remaining TEMPLATE_DEMO
   * items (§7.3 sample-replacement signal) folded in.
   */
  static async fleetLedger(filters: {
    packageKey?: string;
    version?: number;
    source?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<{ rows: Record<string, unknown>[]; total: number }> {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    const add = (clause: string, value: unknown) => {
      params.push(value);
      where.push(clause.replace('?', `$${params.length}`));
    };
    if (filters.packageKey) add('a.package_key = ?', filters.packageKey);
    if (filters.version !== undefined) add('a.version = ?', filters.version);
    if (filters.source) add('a.source = ?', filters.source);
    if (filters.from) add('a.applied_at >= ?::timestamptz', filters.from);
    if (filters.to) add('a.applied_at < ?::timestamptz', filters.to);
    const whereSql = where.join(' AND ');
    const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
    const offset = Math.max(filters.offset ?? 0, 0);

    const totalRows = await prisma.$queryRawUnsafe<{ total: bigint }[]>(
      `SELECT count(*) AS total FROM tenant_template_applications a WHERE ${whereSql}`,
      ...params,
    );
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT a.id, a.tenant_id, a.package_key, a.version, a.source, a.applied_by,
              a.diff, a.applied_at, t.name AS tenant_name, t.slug AS tenant_slug,
              t.subscription_tier,
              (SELECT count(*)::int FROM inventory_items i
                WHERE i.tenant_id = a.tenant_id AND i.source = 'TEMPLATE_DEMO')
                AS demo_items_remaining,
              (SELECT dps.status FROM directory_presence_seeds dps
                WHERE dps.tenant_id = a.tenant_id LIMIT 1) AS seed_status
         FROM tenant_template_applications a
         LEFT JOIN tenants t ON t.id = a.tenant_id
        WHERE ${whereSql}
        ORDER BY a.applied_at DESC
        LIMIT ${limit} OFFSET ${offset}`,
      ...params,
    );
    return { rows, total: Number(totalRows[0]?.total ?? 0) };
  }

  /**
   * Cockpit §7.2 — coverage: tenants with NO application, the
   * acceleration target list. Ledger anti-join, segmented by tier.
   * A template is about the tenant's shape, not location liveness —
   * pending/inactive locations are listed; only archived/closed
   * tombstones are excluded. Unclaimed seeds are also excluded by
   * default — claim is the conversion into a platform member;
   * includeUnclaimedSeeds opts them back in.
   */
  private static readonly COVERAGE_STATUS_CLAUSE =
    `(t.location_status IS NULL OR t.location_status NOT IN ('archived','closed'))
       AND NOT EXISTS (SELECT 1 FROM directory_presence_seeds sp
                        WHERE sp.tenant_id = t.id AND sp.status = 'suppressed')`;
  /** Unclaimed seeds (draft/published/invited) are excluded by default —
   *  claim converts a seed into a platform member, and a template apply
   *  pre-claim wastes the once-per-package ledger row on sample items the
   *  migration-319 gate forces inactive. Opt in via includeUnclaimedSeeds
   *  when the operator wants the pre-claim funnel view. */
  private static readonly COVERAGE_UNCLAIMED_SEED_CLAUSE =
    `NOT EXISTS (SELECT 1 FROM directory_presence_seeds us
                  WHERE us.tenant_id = t.id AND us.status <> 'claimed')`;
  static async coverage(filters: { tier?: string; limit?: number; offset?: number; includeUnclaimedSeeds?: boolean } = {}): Promise<{
    rows: Record<string, unknown>[];
    byTier: { subscription_tier: string; count: number }[];
    total: number;
  }> {
    const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000);
    const offset = Math.max(filters.offset ?? 0, 0);
    const params: unknown[] = [];
    let tierClause = '';
    if (filters.tier) {
      params.push(filters.tier);
      tierClause = `AND t.subscription_tier = $${params.length}`;
    }
    const statusClause = TenantPackageTemplateService.COVERAGE_STATUS_CLAUSE;
    const seedClause = filters.includeUnclaimedSeeds
      ? 'TRUE'
      : TenantPackageTemplateService.COVERAGE_UNCLAIMED_SEED_CLAUSE;
    const antiJoin = `
        FROM tenants t
       WHERE ${statusClause}
         AND ${seedClause}
         AND NOT EXISTS (SELECT 1 FROM tenant_template_applications a
                          WHERE a.tenant_id = t.id)
         ${tierClause}`;
    const byTier = await prisma.$queryRawUnsafe<{ subscription_tier: string; count: bigint }[]>(
      `SELECT t.subscription_tier, count(*) AS count
         FROM tenants t
        WHERE ${statusClause}
          AND ${seedClause}
          AND NOT EXISTS (SELECT 1 FROM tenant_template_applications a
                           WHERE a.tenant_id = t.id)
        GROUP BY t.subscription_tier ORDER BY count DESC`,
    );
    const totalRows = await prisma.$queryRawUnsafe<{ total: bigint }[]>(
      `SELECT count(*) AS total ${antiJoin}`, ...params);
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT t.id, t.name, t.slug, t.subscription_tier, t.subscription_status, t.location_status, t.created_at,
              t.organization_id, o.name AS organization_name,
              COALESCE(t.metadata->>'isHeroLocation','false') = 'true' AS is_hero,
              EXISTS (SELECT 1 FROM tenants hm
                       WHERE hm.organization_id = t.organization_id
                         AND COALESCE(hm.metadata->>'isHeroLocation','false') = 'true') AS org_has_hero,
              (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                        'id', s.id, 'name', s.name, 'slug', s.slug,
                        'subscription_tier', s.subscription_tier,
                        'is_hero', COALESCE(s.metadata->>'isHeroLocation','false') = 'true'
                      ) ORDER BY s.name), '[]'::jsonb)
                 FROM tenants s
                WHERE s.organization_id = t.organization_id
                  AND s.id <> t.id) AS siblings,
              COALESCE(dsl.primary_category, dps.category,
                       (SELECT l3.primary_category FROM directory_listings_list l3
                         WHERE l3.tenant_id = t.id ORDER BY l3.created_at LIMIT 1)) AS primary_category,
              -- Union all three sources — the seed card's secondaries
              -- live on the stub listing (richest); dsl and the
              -- prospect-queue snapshot each carry a subset
              COALESCE(
                (SELECT array_agg(DISTINCT v.val ORDER BY v.val)
                   FROM (SELECT unnest(dsl.secondary_categories) AS val
                         UNION
                         SELECT e.val FROM mkt_prospect_queue q,
                              jsonb_array_elements_text(q.business_snapshot->'secondary_categories') e(val)
                         WHERE q.seed_id = dps.id
                         UNION
                         SELECT unnest(l2.secondary_categories)
                           FROM directory_listings_list l2
                          WHERE l2.tenant_id = t.id) v),
                '{}') AS secondary_categories,
              dps.id AS seed_id, dps.status AS seed_status, dps.seed_batch,
              cl.campaign_id,
              (SELECT l.slug FROM directory_listings_list l
                WHERE l.tenant_id = t.id ORDER BY l.created_at LIMIT 1) AS listing_slug,
              (SELECT l.is_published FROM directory_listings_list l
                WHERE l.tenant_id = t.id ORDER BY l.created_at LIMIT 1) AS listing_published,
              (SELECT dct.token FROM directory_claim_tokens dct
                WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL AND dct.expires_at > now()
                ORDER BY dct.created_at DESC LIMIT 1) AS live_claim_token
         FROM tenants t
         LEFT JOIN organizations_list o ON o.id = t.organization_id
         LEFT JOIN directory_settings_list dsl ON dsl.tenant_id = t.id
         LEFT JOIN directory_presence_seeds dps ON dps.tenant_id = t.id
         LEFT JOIN directory_seed_campaign_links cl
           ON cl.seed_id = dps.id AND cl.link_role = 'primary'
       WHERE ${statusClause}
         AND ${seedClause}
         AND NOT EXISTS (SELECT 1 FROM tenant_template_applications a
                          WHERE a.tenant_id = t.id)
         ${tierClause}
        ORDER BY t.subscription_tier, t.name
        LIMIT ${limit} OFFSET ${offset}`,
      ...params,
    );
    return {
      rows,
      byTier: byTier.map((r) => ({ subscription_tier: r.subscription_tier, count: Number(r.count) })),
      total: Number(totalRows[0]?.total ?? 0),
    };
  }

  /** A tenant's live category shelves for §7.3 slots — same resolution as
   *  the coverage rows: primary (dsl → seed) plus unioned secondaries
   *  (dsl ∪ prospect-queue snapshot ∪ stub listing). */
  static async tenantCategories(
    tenantId: string,
  ): Promise<{ primary: string | null; secondaries: string[] }> {
    const rows = await prisma.$queryRawUnsafe<{ pc: string | null; sc: string[] | null }[]>(
      `SELECT COALESCE(dsl.primary_category, dps.category,
                (SELECT l3.primary_category FROM directory_listings_list l3
                  WHERE l3.tenant_id = t.id ORDER BY l3.created_at LIMIT 1)) AS pc,
              COALESCE(
                (SELECT array_agg(DISTINCT v.val ORDER BY v.val)
                   FROM (SELECT unnest(dsl.secondary_categories) AS val
                         UNION
                         SELECT e.val FROM mkt_prospect_queue q,
                              jsonb_array_elements_text(q.business_snapshot->'secondary_categories') e(val)
                         WHERE q.seed_id = dps.id
                         UNION
                         SELECT unnest(l2.secondary_categories)
                           FROM directory_listings_list l2
                          WHERE l2.tenant_id = t.id) v),
                '{}') AS sc
         FROM tenants t
         LEFT JOIN directory_settings_list dsl ON dsl.tenant_id = t.id
         LEFT JOIN directory_presence_seeds dps ON dps.tenant_id = t.id
        WHERE t.id = $1`,
      tenantId,
    );
    return { primary: rows[0]?.pc ?? null, secondaries: rows[0]?.sc ?? [] };
  }

  /** Cockpit §7.4 — version distribution across the fleet. */
  static async versionDistribution(): Promise<Record<string, unknown>[]> {
    // Variant applies are distinct populations — a base v2 and a
    // category-variant v2 are different artifacts, so group on the
    // resolved variant stored in the ledger diff too.
    return prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT a.package_key, a.diff->>'variant' AS variant, a.version,
              count(*)::int AS tenants,
              max(a.applied_at) AS latest_applied_at
         FROM tenant_template_applications a
        GROUP BY a.package_key, a.diff->>'variant', a.version
        ORDER BY a.package_key, a.diff->>'variant', a.version`,
    );
  }

  /** Cockpit §7.3 — sample-catalog status for one tenant. */
  static async sampleStatus(tenantId: string): Promise<{
    demo_items_remaining: number;
    first_real_item_at: Date | null;
  }> {
    const rows = await prisma.$queryRawUnsafe<
      { demo_items_remaining: bigint; first_real_item_at: Date | null }[]
    >(
      `SELECT
         (SELECT count(*) FROM inventory_items
           WHERE tenant_id = $1 AND source = 'TEMPLATE_DEMO') AS demo_items_remaining,
         (SELECT min(created_at) FROM inventory_items
           WHERE tenant_id = $1 AND source <> 'TEMPLATE_DEMO') AS first_real_item_at`,
      tenantId,
    );
    return {
      demo_items_remaining: Number(rows[0]?.demo_items_remaining ?? 0),
      first_real_item_at: rows[0]?.first_real_item_at ?? null,
    };
  }

  /**
   * Phase 3 cohort analytics (§7.3): does templated onboarding measurably
   * accelerate time-to-first-real-product? Per package × source cohort:
   * applications, samples inserted vs remaining, and median/avg hours from
   * application to the tenant's first non-demo item. Baseline = the
   * never-templated active population measured from tenant creation.
   */
  static async cohortAnalytics(): Promise<{
    cohorts: Record<string, unknown>[];
    baseline: Record<string, unknown> | null;
  }> {
    const cohorts = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT
         a.package_key,
         a.source,
         count(*)::int AS applications,
         sum(coalesce((a.diff->>'sample_items_inserted')::int, 0))::int AS samples_inserted,
         sum(rem.demo_remaining)::int AS samples_remaining,
         round(avg(ttf.hours)::numeric, 1) AS avg_hours_to_first_real,
         round(percentile_cont(0.5) WITHIN GROUP (ORDER BY ttf.hours)::numeric, 1) AS median_hours_to_first_real,
         count(ttf.hours)::int AS tenants_with_real_item
       FROM tenant_template_applications a
       LEFT JOIN LATERAL (
         SELECT EXTRACT(EPOCH FROM (min(i.created_at) - a.applied_at)) / 3600.0 AS hours
           FROM inventory_items i
          WHERE i.tenant_id = a.tenant_id
            AND i.source <> 'TEMPLATE_DEMO'
            AND i.created_at >= a.applied_at
       ) ttf ON true
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS demo_remaining
           FROM inventory_items d
          WHERE d.tenant_id = a.tenant_id AND d.source = 'TEMPLATE_DEMO'
       ) rem ON true
       GROUP BY a.package_key, a.source
       ORDER BY a.package_key, a.source`,
    );
    const baselineRows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT
         count(*)::int AS tenants,
         round(avg(ttf.hours)::numeric, 1) AS avg_hours_to_first_item,
         round(percentile_cont(0.5) WITHIN GROUP (ORDER BY ttf.hours)::numeric, 1) AS median_hours_to_first_item,
         count(ttf.hours)::int AS tenants_with_real_item
       FROM tenants t
       LEFT JOIN LATERAL (
         SELECT EXTRACT(EPOCH FROM (min(i.created_at) - t.created_at)) / 3600.0 AS hours
           FROM inventory_items i
          WHERE i.tenant_id = t.id
            AND i.source <> 'TEMPLATE_DEMO'
            AND i.created_at >= t.created_at
       ) ttf ON true
       WHERE t.location_status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM tenant_template_applications a
            WHERE a.tenant_id = t.id
         )`,
    );
    return { cohorts, baseline: baselineRows[0] ?? null };
  }

  /** Manifest view for the cockpit: every package + its current version + status. */
  static listPackages(): {
    packageKey: string;
    current: number;
    status: string;
    variants: string[];
    variantCurrents: Record<string, number>;
  }[] {
    const manifest = loadManifest();
    const out: {
      packageKey: string;
      current: number;
      status: string;
      variants: string[];
      variantCurrents: Record<string, number>;
    }[] = [];
    for (const [packageKey, entry] of Object.entries(manifest.packages)) {
      let status = 'unpublished';
      try {
        status = this.resolveFromManifest(packageKey).template.meta.status;
      } catch { /* artifact missing — reported as unpublished */ }
      const variantEntries = Object.entries(entry.variants ?? {});
      out.push({
        packageKey,
        current: entry.current,
        status,
        variants: variantEntries.map(([k]) => k),
        variantCurrents: Object.fromEntries(variantEntries.map(([k, v]) => [k, v.current])),
      });
    }
    return out;
  }

  /** Every writable column across tenant_*_settings tables as
   *  "<table>.<column>" keys — system columns (id/tenant_id/timestamps/
   *  metadata) and secret-bearing names excluded. The merchant-config
   *  surface capture reads back for the look-and-feel clone. */
  private static async tenantSettingsColumns(): Promise<string[]> {
    const rows = await prisma.$queryRawUnsafe<{ table_name: string; column_name: string }[]>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name LIKE 'tenant\\_%\\_settings'`,
    );
    const SYSTEM = new Set(['id', 'tenant_id', 'created_at', 'updated_at', 'metadata']);
    const SECRET = /key|secret|token|password|credential|encrypted/i;
    return rows
      .filter((r) => !SYSTEM.has(r.column_name) && !SECRET.test(r.column_name))
      .map((r) => `${r.table_name}.${r.column_name}`);
  }

  /** Merchant action — delete all sample items for the tenant. */
  static async replaceSampleCatalog(tenantId: string): Promise<{ deleted: number }> {
    const result = await prisma.inventory_items.deleteMany({
      where: { tenant_id: tenantId, source: 'TEMPLATE_DEMO' },
    });
    return { deleted: result.count };
  }

  /**
   * Union of settings keys across every artifact on disk (all packages,
   * variants, and drafts) — the columns a template could write, which is the
   * surface captureAsDraft reads back from a reference tenant.
   */
  private static templateSettingsSurface(): string[] {
    const keys = new Set<string>();
    const walk = (dir: string, depth: number) => {
      if (depth > 2 || !fs.existsSync(dir)) return;
      for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        if (fs.statSync(p).isDirectory()) { walk(p, depth + 1); continue; }
        if (!/^v\d+\.json$/.test(name)) continue;
        try {
          const t = JSON.parse(fs.readFileSync(p, 'utf-8')) as PackageTemplate;
          for (const k of Object.keys(t.settings ?? {})) keys.add(k);
        } catch { /* malformed artifact — S1 gate owns that failure */ }
      }
    };
    walk(TEMPLATES_DIR, 0);
    return [...keys];
  }

  /**
   * Where a captured draft would land: next free version for the slot, the
   * repo-relative artifact path, and the manifest patch the operator (or
   * capture script) applies. Read-only — never writes the repo.
   */
  static describeDraftSlot(packageKey: string, variant?: string | null): {
    file: string;
    version: number;
    manifestPatch: Record<string, unknown>;
  } {
    const manifest = loadManifest();
    const entry = manifest.packages[packageKey];
    const slot = variant ? entry?.variants?.[variant] : entry;
    const next = Math.max(0, ...Object.keys(slot?.versions ?? {}).map(Number)) + 1;
    const file = `shared/package-templates/${packageKey}/${variant ? `${variant}/` : ''}v${next}.json`;
    const manifestPatch = variant
      ? { variants: { [variant]: { current: next, versions: { [String(next)]: 'PENDING' } } } }
      : { current: next, versions: { [String(next)]: 'PENDING' } };
    return { file, version: next, manifestPatch };
  }

  /** Editing a sample converts it to merchant-owned data (source → MANUAL). */
  static async convertSampleToReal(itemId: string, merchantEdits: Record<string, unknown>) {
    return prisma.inventory_items.update({
      where: { id: itemId },
      data: { ...merchantEdits, source: 'MANUAL' },
    });
  }

  /**
   * Golden-tenant capture (§2.3): snapshot a tenant's configuration into a
   * draft template artifact. Billing-coupled grants are stripped; settings
   * capture non-default values only; samples are sanitized.
   */
  static async captureAsDraft(
    tenantId: string,
    packageKey: string,
    opts: {
      includeSampleCatalog?: boolean;
      sampleCount?: number;
      /** Donor's module selections → module_config picks (default on —
       *  the artifact convention). Off = everything lands as flat grants. */
      includeModulePicks?: boolean;
      /** Read back every tenant_*_settings column (default on — the
       *  look-and-feel clone). Off = artifact-declared keys only. */
      includeAllSettings?: boolean;
    } = {},
  ): Promise<PackageTemplate> {
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { subscription_tier: true, metadata: true },
    });
    if (!tenant) throw new Error(`Store not found: ${tenantId}`);
    const base = baseTier(tenant.subscription_tier ?? 'directory_presence');
    const normalizedPackageKey = await resolveTemplatePackageKey(packageKey);
    const expectedTier = await resolveExpectedTierForPackage(normalizedPackageKey);
    if (expectedTier === undefined) {
      throw new Error(`Unknown package template: ${packageKey}`);
    }
    if (expectedTier && base !== expectedTier) {
      throw new Error(
        `Package ${normalizedPackageKey} targets tier '${expectedTier}' — ` +
          `tenant ${tenantId} is on '${base}'`,
      );
    }
    if (normalizedPackageKey === 'get_established' && base !== 'directory_presence') {
      throw new Error(
        `Package get_established targets the free directory_presence baseline — ` +
          `tenant ${tenantId} is on '${base}'`,
      );
    }
    if (normalizedPackageKey === 'talk_to_us' && !TALK_TO_US_TIERS.has(base)) {
      throw new Error(
        `Package talk_to_us targets organization/enterprise — tenant ${tenantId} is on '${base}'`,
      );
    }

    // Non-tier, non-billing capability keys → grants
    const purchases = await prisma.tenant_feature_purchases.findMany({
      where: { tenant_id: tenantId, status: 'active', source: { in: ['template', 'comp', 'addon'] } },
      select: { feature_key: true, source: true },
    });
    let grants = purchases.map((p) => p.feature_key);

    // Donor module picks: keys with a capability-module home become
    // module_config selections — the artifact convention (the package's
    // polite per-module choices; apply skips a module the target already
    // configured). Unhomed keys stay flat grants.
    const module_config: Record<string, string[]> = {};
    if (opts.includeModulePicks ?? true) {
      const keyToModule = new Map<string, string>();
      for (const [mod, keys] of await this.moduleKeyMap()) {
        for (const k of keys) keyToModule.set(k, mod);
      }
      grants = grants.filter((k) => {
        const mod = keyToModule.get(k);
        if (!mod) return true;
        (module_config[mod] ??= []).push(k);
        return false;
      });
    }

    // Settings: read back the capture surface for this tenant — every
    // "<table>.<column>" key any artifact can write, plus (default) every
    // tenant_*_settings column so the donor's look-and-feel config
    // (layout sections, QR style, gallery mode…) clones even when no
    // artifact has declared the key yet. Non-null values are captured;
    // null means unconfigured (nothing to transfer). metadata.* keys
    // ride the same surface when templates declare them — the tenant's whole
    // metadata bag is deliberately NOT copied: it carries per-tenant state
    // (stripe ids, pause flags, subdomain stamps) that must never templated.
    const settings: Record<string, unknown> = {};
    const surface = (opts.includeAllSettings ?? true)
      ? [...new Set([...this.templateSettingsSurface(), ...(await this.tenantSettingsColumns())])]
      : this.templateSettingsSurface();
    for (const key of surface) {
      const value = await this.readSetting(tenantId, key);
      if (value !== null && value !== undefined) settings[key] = value;
    }

    const includeSamples = opts.includeSampleCatalog ?? true;
    let sample_catalog: PackageTemplate['sample_catalog'];
    if (includeSamples) {
      // Sample the donor's platform-authored catalog — the items it manages
      // on VisibleShelf. POS-mapped items (clover_item_mappings_list) are the
      // register's catalog, not the donor's; CLOVER_DEMO/TEMPLATE_DEMO rows
      // are overlays and prior samples, never template-worthy products.
      const mappedItemIds = (
        await prisma.clover_item_mappings_list.findMany({
          where: {
            rvp_item_id: { not: null },
            clover_integrations_list: { tenant_id: tenantId },
          },
          select: { rvp_item_id: true },
        })
      ).map((m) => m.rvp_item_id as string);
      const items = await prisma.inventory_items.findMany({
        where: {
          tenant_id: tenantId,
          item_status: 'active',
          source: { notIn: ['CLOVER_DEMO', 'TEMPLATE_DEMO'] },
          ...(mappedItemIds.length > 0 ? { id: { notIn: mappedItemIds } } : {}),
        },
        take: opts.sampleCount ?? 12,
      });
      sample_catalog = {
        source_stamp: 'TEMPLATE_DEMO',
        // S3: demo items are free — donor prices are stripped, and the
        // donor's CDN image_url is dropped (it's not a template asset).
        items: items.map((i) => ({
          name: i.name,
          title: i.title,
          price: 0,
          price_cents: 0,
          category_path: i.category_path,
          description: i.description ?? undefined,
          stock: 0,
          track_inventory: false,
          availability: 'in_stock',
          brand: 'Sample',
        })),
      };
    }

    return {
      meta: {
        package_key: normalizedPackageKey,
        version: 0,
        status: 'draft',
        approved_at: null,
        approved_by: null,
        sha256: null,
        notes: `Captured from tenant ${tenantId}`,
      },
      tier: expectedTier
        ? { tier_key: expectedTier, trial: true }
        : { tier_key: null, trial: false },
      capabilities: { grants, module_config },
      settings,
      sample_catalog,
    };
  }

  /**
   * Path D/E automatic application (§3.4): called post-commit on tier change.
   * Guards: direction (up-only), package mapping, once-per-package. Fire-and-
   * forget by contract — never throws into the billing path.
   */
  static async autoApply(
    tenantId: string,
    oldTier: string,
    newTier: string,
    source: 'subscription_activation' | 'rung_selection' = 'subscription_activation',
  ): Promise<void> {
    try {
      if (tierIndex(newTier) <= tierIndex(oldTier)) return; // downgrades/expiry never trigger
      const packageKey = await resolvePackageForTier(baseTier(newTier));
      if (!packageKey) return;
      if (!(await isKnownPackage(packageKey))) return; // template not published yet
      if (await this.hasApplied(tenantId, packageKey)) return;
      const result = await this.apply(tenantId, packageKey, {
        source,
        appliedBy: 'system',
      });
      logger.info('[PackageTemplate] auto-applied', undefined, {
        tenantId,
        packageKey,
        ledgerId: result.ledgerId,
      });
    } catch (err) {
      // Non-blocking by contract — degradation target is bare onboarding.
      logger.error('[PackageTemplate] auto-apply failed', undefined, {
        tenantId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

export default TenantPackageTemplateService;
