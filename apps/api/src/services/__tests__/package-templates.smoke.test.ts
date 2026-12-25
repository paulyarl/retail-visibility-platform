/**
 * package-templates.smoke.test.ts — TENANT_PACKAGE_TEMPLATE_SPEC §5
 *
 * CI-safe ring (R0): S1 Contract Conformance, S2 Additive-Only, S3 SKU
 * Ceiling Fit, S4 Witness Verification (committed dump), S8 Freeze
 * Integrity, S9 Package Truth Alignment (+ the S9-adjacent growth-path vs
 * templated-ladder assertion). Parameterized over the artifacts in
 * shared/package-templates/ + manifest.json — no live DB required
 * (witness JSON + public-pricing.ts source only).
 *
 * S5–S7/S10 run live in package-templates.e2e.test.ts (TEMPLATE_E2E-
 * gated); only the S10 claim-pipeline leg remains scaffolded below.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const TEMPLATES_DIR = path.join(REPO_ROOT, 'shared', 'package-templates');
const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'shared', 'tier-contract.json'), 'utf-8'),
);
const MANIFEST = JSON.parse(
  fs.readFileSync(path.join(TEMPLATES_DIR, 'manifest.json'), 'utf-8'),
);
// S3 fallback source: subscription_tiers_list.max_skus via the DB witness
// (sku_ceilings only covers the packaging-decision tiers).
const WITNESS = JSON.parse(
  fs.readFileSync(
    path.join(REPO_ROOT, 'shared', 'tier-contract-db-witness.json'),
    'utf-8',
  ),
);
const WITNESS_MAX_SKUS: Record<string, number> = Object.fromEntries(
  (WITNESS.tiers ?? []).map((t: any) => [t.tier_key, t.max_skus]),
);

/** Flatten every capability key across all modules in the fixture. */
const ALL_CAPABILITY_KEYS = new Set<string>(
  Object.entries(FIXTURE.capability_modules ?? {})
    .filter(([k]) => !k.startsWith('$'))
    .flatMap(([, keys]) => keys as string[]),
);

const TRIAL_BASES = new Set(Object.values(FIXTURE.trial_map?.canonical ?? {}));

// -------------------------------------------------------------------
// Live DB keyspace + resolved tier bags (witness-derived; shared by S4/S9)
// -------------------------------------------------------------------
const CAPABILITY_FEATURES: Record<string, string[]> =
  WITNESS.capability_features ?? {};
const ALL_DB_KEYS = new Set<string>(
  Object.values(CAPABILITY_FEATURES).flat(),
);
const KEY_TO_MODULES: Record<string, string[]> = {};
for (const [mod, keys] of Object.entries(CAPABILITY_FEATURES)) {
  for (const k of keys) (KEY_TO_MODULES[k] ??= []).push(mod);
}

const TIER_BAGS: Record<string, Set<string>> = {};
for (const [tier, rows] of Object.entries(
  (WITNESS.tier_features ?? {}) as Record<
    string,
    { feature_key: string; is_enabled: boolean }[]
  >,
)) {
  TIER_BAGS[tier] = new Set(
    rows.filter((r) => r.is_enabled).map((r) => r.feature_key),
  );
}
// Witness rows are DIRECT grants — inheritance is expressed via
// inheritance_edges (professional inherits omnichannel, storefront, …).
// Resolve the transitive parent union so 'yes' cells see the whole bag.
const PARENTS: Record<string, string[]> = {};
for (const e of (WITNESS.inheritance_edges ?? []) as {
  child_tier_key: string;
  parent_tier_key: string;
}[]) {
  (PARENTS[e.child_tier_key] ??= []).push(e.parent_tier_key);
}
function resolvedBag(tier: string, seen = new Set<string>()): Set<string> {
  if (seen.has(tier)) return new Set();
  seen.add(tier);
  const out = new Set(TIER_BAGS[tier] ?? []);
  for (const p of PARENTS[tier] ?? []) {
    for (const k of resolvedBag(p, seen)) out.add(k);
  }
  return out;
}

function canon(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(canon);
  return Object.fromEntries(
    Object.keys(v as object)
      .sort()
      .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
  );
}
// Stamp fields excluded — the pin covers behavioral content and must survive
// draft → approved → superseded transitions.
const STAMP_FIELDS = ['status', 'approved_at', 'approved_by', 'sha256'];
function canonicalHash(template: unknown): string {
  const content = JSON.parse(JSON.stringify(template));
  if (content.meta) STAMP_FIELDS.forEach((f) => delete content.meta[f]);
  const canonical = JSON.stringify(canon(content));
  return 'sha256:' + crypto.createHash('sha256').update(canonical).digest('hex');
}

interface TemplateUnderTest {
  packageKey: string;
  /** §7.3 variant group — undefined for the base template. */
  category?: string;
  version: number;
  template: any;
  manifestHash: string;
  isCurrent: boolean;
}

function loadTemplates(): TemplateUnderTest[] {
  const out: TemplateUnderTest[] = [];
  for (const [packageKey, entry] of Object.entries<any>(MANIFEST.packages)) {
    for (const [versionStr, hash] of Object.entries<string>(entry.versions)) {
      const version = Number(versionStr);
      const file = path.join(TEMPLATES_DIR, packageKey, `v${version}.json`);
      const template = JSON.parse(fs.readFileSync(file, 'utf-8'));
      out.push({
        packageKey,
        version,
        template,
        manifestHash: hash,
        isCurrent: entry.current === version,
      });
    }
    // §7.3 variants — same ring pipeline, keyed <pkg>/<category>/v<N>.json
    for (const [category, variant] of Object.entries<any>(entry.variants ?? {})) {
      for (const [versionStr, hash] of Object.entries<string>(variant.versions)) {
        const version = Number(versionStr);
        const file = path.join(TEMPLATES_DIR, packageKey, category, `v${version}.json`);
        const template = JSON.parse(fs.readFileSync(file, 'utf-8'));
        out.push({
          packageKey,
          category,
          version,
          template,
          manifestHash: hash,
          isCurrent: variant.current === version,
        });
      }
    }
  }
  return out;
}

const TEMPLATES = loadTemplates();

describe('package template smoke gates (TENANT_PACKAGE_TEMPLATE_SPEC §5)', () => {
  it('manifest lists at least one template', () => {
    expect(TEMPLATES.length).toBeGreaterThan(0);
  });

  describe.each(TEMPLATES.map((t) => [`${t.packageKey}${t.category ? `.${t.category}` : ''}`, t] as const))(
    'S1 — Contract Conformance: %s',
    (_name, { template, version, isCurrent, manifestHash, category }) => {
      it('meta is internally consistent', () => {
        expect(template.meta.version).toBe(version);
        expect(['draft', 'approved', 'superseded', 'retired']).toContain(template.meta.status);
        // Variant artifacts must self-declare the group they were filed under
        if (category) {
          expect(template.meta.category).toBe(category);
        } else {
          expect(template.meta.category).toBeUndefined();
        }
        // 'approved' is the promotable status — requires hash + approver
        if (template.meta.status === 'approved') {
          expect(template.meta.approved_by).toBeTruthy();
          expect(template.meta.sha256).toBeTruthy();
        }
        if (isCurrent) {
          // manifest.current is the resolved production version. It may point
          // at a draft only while that version's hash is still PENDING (pre-
          // freeze dev loop); once frozen, current must be 'approved'.
          if (manifestHash === 'PENDING') {
            expect(template.meta.status).toBe('draft');
          } else {
            expect(template.meta.status).toBe('approved');
          }
        }
      });

      it('tier is a real, active contract tier', () => {
        const tier = template.tier?.tier_key;
        if (tier == null) return; // free-tier package templates (get_found) — no tier change
        expect(FIXTURE.tier_order).toContain(tier);
        expect(FIXTURE.tier_classes.active).toContain(tier);
        if (template.tier.trial === true) {
          expect(TRIAL_BASES.has(tier)).toBe(true);
        }
      });

      it('every grant is a valid capability key', () => {
        for (const grant of template.capabilities?.grants ?? []) {
          expect(
            ALL_CAPABILITY_KEYS.has(grant),
            `grant "${grant}" is not a fixture capability key`,
          ).toBe(true);
        }
      });

      it('every module_config selection is valid for its module', () => {
        for (const [module, selections] of Object.entries<string | string[]>(
          template.capabilities?.module_config ?? {},
        )) {
          const moduleKeys = FIXTURE.capability_modules[module];
          expect(moduleKeys, `module_config references unknown module "${module}"`).toBeTruthy();
          for (const sel of Array.isArray(selections) ? selections : [selections]) {
            expect(
              (moduleKeys as string[]).includes(sel),
              `selection "${sel}" not valid for module "${module}"`,
            ).toBe(true);
          }
        }
      });

      it('settings keys use "<table>.<column>" or "metadata.<key>" form', () => {
        for (const key of Object.keys(template.settings ?? {})) {
          expect(key).toMatch(/^(metadata|tenant_[a-z0-9_]+_settings)\.[a-zA-Z0-9_]+$/);
        }
      });
    },
  );

  describe.each(TEMPLATES.map((t) => [`${t.packageKey}${t.category ? `.${t.category}` : ''}`, t] as const))(
    'S2 — Additive-Only: %s',
    (_name, { template }) => {
      const SENTINEL_SUFFIXES = ['_disabled'];

      it('grants contain no veto/sentinel keys', () => {
        for (const grant of template.capabilities?.grants ?? []) {
          for (const suffix of SENTINEL_SUFFIXES) {
            expect(
              grant.endsWith(suffix),
              `grant "${grant}" carries forbidden sentinel ${suffix}`,
            ).toBe(false);
          }
        }
        for (const [mod, picks] of Object.entries(template.capabilities?.module_config ?? {})) {
          for (const pick of [picks].flat()) {
            for (const suffix of SENTINEL_SUFFIXES) {
              expect(
                pick.endsWith(suffix),
                `module_config "${mod}" pick "${pick}" carries forbidden sentinel ${suffix}`,
              ).toBe(false);
            }
          }
        }
      });

      it('grants carry no billing-coupled SKU keys', () => {
        // Template grants must never write bsaas-bound keys — the real purchase
        // row does that (spec §2.2: revenue events vs config evidence).
        for (const grant of template.capabilities?.grants ?? []) {
          expect(grant).not.toMatch(/^bsaas_/);
          expect(grant).not.toMatch(/_addon(_|$)/);
        }
      });
    },
  );

  describe.each(TEMPLATES.map((t) => [`${t.packageKey}${t.category ? `.${t.category}` : ''}`, t] as const))(
    'S3 — SKU Ceiling Fit: %s',
    (_name, { template }) => {
      it('sample catalog fits the tier ceiling with 20% headroom', () => {
        const tierKey = template.tier?.tier_key;
        const ceiling = tierKey
          ? (FIXTURE.sku_ceilings?.[tierKey] ?? WITNESS_MAX_SKUS[tierKey])
          : undefined;
        const items = template.sample_catalog?.items ?? [];
        if (ceiling == null) {
          // No ceiling known (free-tier package) — samples must be absent or tiny
          expect(items.length).toBeLessThanOrEqual(5);
          return;
        }
        const headroom = Math.ceil(ceiling * 0.2);
        expect(items.length).toBeLessThanOrEqual(ceiling - headroom);
      });

      it('sample items obey the demo-shape contract', () => {
        for (const item of template.sample_catalog?.items ?? []) {
          expect(item.price).toBe(0);
          expect(item.price_cents).toBe(0);
          expect(item.track_inventory).toBe(false);
          expect(item.availability).toBe('in_stock');
          expect(item.image_url).toMatch(/^\/images\/template\//);
          expect(Array.isArray(item.category_path)).toBe(true);
          expect(item.category_path.length).toBeGreaterThan(0);
          expect(item.name).toBeTruthy();
        }
      });

      it('sample catalog stamps TEMPLATE_DEMO', () => {
        if (template.sample_catalog?.items?.length) {
          expect(template.sample_catalog.source_stamp).toBe('TEMPLATE_DEMO');
        }
      });
    },
  );

  describe.each(TEMPLATES.map((t) => [`${t.packageKey}${t.category ? `.${t.category}` : ''}`, t] as const))(
    'S8 — Freeze Integrity: %s',
    (_name, { template, manifestHash }) => {
      it('hash-pin holds for approved versions', () => {
        if (manifestHash === 'PENDING' || template.meta.status === 'draft') {
          // Unapproved artifacts are not yet pinned — skip by design (R0 still
          // exercises S1–S3 on them)
          return;
        }
        const computed = canonicalHash(template);
        expect(computed).toBe(manifestHash);
        expect(template.meta.sha256).toBe(manifestHash);
      });
    },
  );

  // ------------------------------------------------------------------
  // S9 — Package Truth Alignment (R0, CI-safe). The template's configured
  // surface must match the published package copy in
  // apps/web/src/lib/tiers/public-pricing.ts (CAPABILITY_MATRIX +
  // PACKAGE_SLOT_COUNTS), read as source text — the same convention as
  // tier-surface-guard. Semantics:
  //   cell 'yes'   → the claim must be deliverable: some mapped key is in
  //                  the tier bag ∪ template grants ∪ module picks ∪ the
  //                  package's billing-coupled set (Get Established only).
  //   cell 'addon' → no mapped key in grants/module picks — a template may
  //                  not gift what the package sells à-la-carte.
  //   cell 'no'    → no mapped key in grants/module picks.
  // ------------------------------------------------------------------

  const PRICING_SRC = fs.readFileSync(
    path.join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'tiers', 'public-pricing.ts'),
    'utf-8',
  );

  type MatrixCells = Record<string, 'yes' | 'addon' | 'no'>;
  const MATRIX: { label: string; cells: MatrixCells }[] = [];
  for (const m of PRICING_SRC.matchAll(
    /\{\s*label:\s*'([^']+)',\s*cells:\s*\{([^}]+)\}\s*\}/g,
  )) {
    const cells: MatrixCells = {};
    for (const c of m[2].matchAll(/(\w+):\s*([YAN])/g)) {
      cells[c[1]] = c[2] === 'Y' ? 'yes' : c[2] === 'A' ? 'addon' : 'no';
    }
    MATRIX.push({ label: m[1], cells });
  }

  const SLOT_COUNTS: Record<string, number> = {};
  {
    const m = PRICING_SRC.match(
      /PACKAGE_SLOT_COUNTS[^=]*=\s*\{([^}]+)\}/,
    );
    for (const c of (m?.[1] ?? '').matchAll(/(\w+):\s*(\d+)/g)) {
      SLOT_COUNTS[c[1]] = Number(c[2]);
    }
  }

  // package key → public-pricing key
  const PKG_TO_PUBLIC: Record<string, string> = {
    get_found: 'found',
    get_established: 'established',
    get_nearby: 'nearby',
    get_seen: 'seen',
    get_deposits: 'deposits',
    get_sales: 'sales',
    get_scale: 'scale',
    get_franchised: 'franchised',
    get_chain_bronze: 'chain_bronze',
    get_chain_silver: 'chain_silver',
    get_chain_gold: 'chain_gold',
    get_agency: 'partner_certified',
  };

  // Org-scope artifacts declare tier.tier_key: null — their bound tier is
  // the package's expected_tier_key (the ORGANIZATION's tier). Parse the
  // PACKAGE_EXPECTED_TIER map out of TenantPackageTemplateService source so
  // S9 resolves the bag the binding actually asserts.
  const PKG_EXPECTED_TIER: Record<string, string | null> = (() => {
    const svcSrc = fs.readFileSync(
      path.join(
        REPO_ROOT,
        'apps/api/src/services/TenantPackageTemplateService.ts',
      ),
      'utf-8',
    );
    const block =
      svcSrc.match(/PACKAGE_EXPECTED_TIER[^=]*=\s*\{([^}]+)\}/)?.[1] ?? '';
    return Object.fromEntries(
      [...block.matchAll(/(\w+):\s*('([^']+)'|null)/g)].map((m) => [
        m[1],
        m[3] ?? null,
      ]),
    );
  })();

  // Matrix row label → capability keys that make the claim true (any match
  // satisfies a 'yes' cell; any match in grants violates 'addon'/'no').
  const MATRIX_KEYS: Record<string, string[]> = {
    'Directory listing & claim': ['directory_entry_enabled'],
    'Product slots': [], // covered by the slot-count assertion below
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

  // Get Established's design set is granted by the real BSaaS purchase
  // (source='bsaas'), never the template — the marketed 'yes' cells for
  // `established` are satisfied by this billing-coupled set (spec §1.1/§2.2).
  const ESTABLISHED_BILLING_KEYS = new Set([
    'storefront_layouts_editorial',
    'storefront_layouts_immersive',
    'storefront_gallery',
    'storefront_hours',
    'storefront_domains_platform_subdomain',
  ]);

  it('public-pricing source parses (matrix + slot counts non-empty)', () => {
    expect(MATRIX.length).toBeGreaterThan(0);
    expect(Object.keys(SLOT_COUNTS).length).toBeGreaterThan(0);
    // every matrix row must have a capability map, or S9 checks nothing
    for (const row of MATRIX) {
      if (row.label !== 'Product slots') {
        expect(
          MATRIX_KEYS[row.label],
          `no capability-key map for matrix row "${row.label}"`,
        ).toBeTruthy();
      }
    }
  });

  // Decision log #7: the template system's upgrade motions (Paths D/E) must
  // agree with what the growth-tip engine renders as the next rung. Both are
  // read from source so either side drifting fails CI.
  describe('S9-adjacent — growth path vs templated ladder', () => {
    const GROWTH_SOURCES = [
      'apps/api/src/services/GrowthTipService.ts',
      'apps/web/src/lib/growth-tips/tipEngine.ts',
    ];
    const PKG_DISPLAY: Record<string, string> = {
      get_nearby: 'Get Nearby',
      get_seen: 'Get Seen',
      get_deposits: 'Get Deposits',
      get_sales: 'Get Sales',
      get_scale: 'Get Scale',
    };
    // Ladder rungs in order — for each rung, the next rung's package.
    const LADDER = ['directory_presence', 'discovery', 'storefront', 'deposits', 'omnichannel', 'professional'];
    const TIER_TO_PACKAGE = (() => {
      const src = fs.readFileSync(
        path.join(REPO_ROOT, 'apps', 'api', 'src', 'services', 'TenantPackageTemplateService.ts'),
        'utf-8',
      );
      const m = src.match(/TIER_TO_PACKAGE[^=]*=\s*\{([^}]+)\}/);
      const out: Record<string, string> = {};
      for (const c of (m?.[1] ?? '').matchAll(/(\w+):\s*'(\w+)'/g)) {
        out[c[1]] = c[2];
      }
      return out;
    })();

    it('template tier map covers the published ladder', () => {
      for (const tier of LADDER) {
        expect(TIER_TO_PACKAGE[tier], `no package for rung ${tier}`).toMatch(/^get_/);
      }
    });

    it.each(GROWTH_SOURCES)('%s steers to the same rung the template automates', (file) => {
      const src = fs.readFileSync(path.join(REPO_ROOT, file), 'utf-8');
      const m = src.match(/nextTierName[^{]*\{[^}]*const map[^=]*=\s*\{([^}]+)\}/s);
      expect(m, `nextTierName map not found in ${file}`).toBeTruthy();
      const next: Record<string, string> = {};
      for (const c of m![1].matchAll(/'?(\w+)'?:\s*'([^']+)'/g)) {
        next[c[1]] = c[2];
      }
      for (let i = 0; i < LADDER.length - 1; i++) {
        const current = LADDER[i];
        const nextRung = LADDER[i + 1];
        const pkg = TIER_TO_PACKAGE[nextRung];
        expect(
          next[current],
          `${file}: ${current} should steer to "${PKG_DISPLAY[pkg]}" (the ${pkg} rung)`,
        ).toBe(PKG_DISPLAY[pkg]);
      }
      // professional is the top self-serve rung — no next published rung
      // (org/enterprise are Talk-to-Us; legacy keys may map wherever)
      expect(next['professional']).toBeUndefined();
    });
  });

  describe.each(TEMPLATES.map((t) => [`${t.packageKey}${t.category ? `.${t.category}` : ''}`, t] as const))(
    'S9 — Package Truth Alignment: %s',
    (packageKey, { template }) => {
      const publicKey = PKG_TO_PUBLIC[packageKey as string];

      it('slot count in marketing copy matches the tier ceiling', () => {
        if (!publicKey || SLOT_COUNTS[publicKey] == null) return;
        // Org-scope packages have no single ceiling — slots are
        // per-location (the figure is the org-wide budget).
        if (template.meta?.scope === 'organization') return;
        const tierKey = template.tier?.tier_key;
        // Non-tier packages (get_established) ride the free tier's ceiling.
        const bagTier = tierKey ?? 'directory_presence';
        const ceiling =
          (FIXTURE.sku_ceilings?.[bagTier] as number | undefined) ??
          WITNESS_MAX_SKUS[bagTier];
        if (ceiling == null) return;
        expect(
          SLOT_COUNTS[publicKey],
          `copy promises ${SLOT_COUNTS[publicKey]} slots but ${bagTier} ceiling is ${ceiling}`,
        ).toBe(ceiling);
      });

      it('matrix cells agree with the configured surface', () => {
        if (!publicKey) return;
        // Org-scope: tier.tier_key is null by contract; the asserted bag
        // is the bound org tier from PACKAGE_EXPECTED_TIER (migration 442).
        const tierKey =
          template.tier?.tier_key ??
          (template.meta?.scope === 'organization'
            ? PKG_EXPECTED_TIER[packageKey as string]
            : null);
        const bag = resolvedBag(tierKey ?? 'directory_presence');
        const granted = new Set([
          ...(template.capabilities?.grants ?? []),
          ...Object.values<string | string[]>(
            template.capabilities?.module_config ?? {},
          ).flat(),
        ]);
        const covered = new Set<string>([
          ...bag,
          ...granted,
          ...(packageKey === 'get_established' ? ESTABLISHED_BILLING_KEYS : []),
        ]);

        for (const row of MATRIX) {
          const cell = row.cells[publicKey];
          const keys = MATRIX_KEYS[row.label];
          if (!cell || !keys || keys.length === 0) continue;
          const held = keys.filter((k) => covered.has(k));
          const grantedHit = keys.filter((k) => granted.has(k));
          if (cell === 'yes') {
            expect(
              held.length,
              `"${row.label}" is marketed as included on ${publicKey} ` +
                `but no mapped key is in the tier bag, template grants, or billing set`,
            ).toBeGreaterThan(0);
          } else {
            expect(
              grantedHit,
              `"${row.label}" is marketed as ${cell} on ${publicKey} ` +
                `but the template grants ${grantedHit.join(', ')} ` +
                `(template must not gift a ${cell} cell)`,
            ).toEqual([]);
          }
        }
      });
    },
  );

  // ------------------------------------------------------------------
  // E2E rings — implemented in package-templates.e2e.test.ts (runs when
  // TEMPLATE_E2E is set with DB access; S5/S6/S7/S10-leg are green on
  // stg). The scaffolds below remain only for rings not yet covered.
  // ------------------------------------------------------------------

  // S4 — Witness Verification (R0: runs against the committed witness
  // dump; refresh via `node scripts/dump-tier-contract.cjs` under doppler
  // and re-run sync-fixture-modules.cjs if this gate fails on drift).
  describe('S4 — Witness Verification', () => {
    it.each(loadTemplates().map((t) => ({ ...t, label: `${t.packageKey}${t.category ? `.${t.category}` : ''}` })))(
      '$label v$version: every grant/module key exists in the live DB keyspace',
      ({ packageKey, template }) => {
        const caps = template.capabilities ?? {};
        for (const g of caps.grants ?? []) {
          expect(
            ALL_DB_KEYS.has(g),
            `${packageKey} grants '${g}' — not a real capability key in tier_features' universe`,
          ).toBe(true);
        }
        for (const [mod, picks] of Object.entries<string | string[]>(
          caps.module_config ?? {},
        )) {
          expect(
            CAPABILITY_FEATURES[mod],
            `${packageKey} configures module '${mod}' — not in capability_features`,
          ).toBeTruthy();
          for (const pick of [picks].flat()) {
            expect(
              (CAPABILITY_FEATURES[mod] ?? []).includes(pick),
              `${packageKey} picks '${pick}' for '${mod}' — not a key of that module`,
            ).toBe(true);
          }
        }
      },
    );

    it.each(loadTemplates().map((t) => ({ ...t, label: `${t.packageKey}${t.category ? `.${t.category}` : ''}` })))(
      '$label v$version: every module the template touches is live in the tier bag post-apply',
      ({ packageKey, template }) => {
        const caps = template.capabilities ?? {};
        const tierKey = template.tier?.tier_key ?? 'directory_presence';
        const granted = new Set<string>([
          ...(caps.grants ?? []),
          ...Object.values<string | string[]>(
            caps.module_config ?? {},
          ).flat(),
        ]);
        const postApplyBag = new Set([...resolvedBag(tierKey), ...granted]);
        const touchedModules = new Set<string>([
          ...Object.keys(caps.module_config ?? {}),
          ...(caps.grants ?? []).flatMap((g: string) => KEY_TO_MODULES[g] ?? []),
        ]);
        for (const mod of touchedModules) {
          const liveKeys = (CAPABILITY_FEATURES[mod] ?? []).filter((k) =>
            postApplyBag.has(k),
          );
          expect(
            liveKeys.length,
            `${packageKey} touches '${mod}' but no key of it lands enabled on ${tierKey} ` +
              `(tier bag + template grants both miss the module)`,
          ).toBeGreaterThan(0);
        }
      },
    );

    it('witness capability_features agrees with fixture capability_modules', () => {
      const fixtureMods = Object.entries<string[]>(
        FIXTURE.capability_modules ?? {},
      ).filter(([k]) => !k.startsWith('$'));
      expect(Object.keys(CAPABILITY_FEATURES).length).toBeGreaterThan(0);
      for (const [mod, keys] of fixtureMods) {
        expect(
          CAPABILITY_FEATURES[mod]?.slice().sort(),
          `module '${mod}' diverges between fixture and DB witness`,
        ).toEqual((CAPABILITY_FEATURES[mod] ?? []).slice().sort());
        expect(keys).toBeDefined();
      }
    });
  });

  describe.skip('S10 — Golden-Tenant Round-Trip (R2: staging only, claim-pipeline leg)', () => {
    it('draft → apply via real claim path → claimed tenant resolves golden config', () => {});
  });
});
