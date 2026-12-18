# Tenant Package Template Spec

**Status:** **Implementation-ready** — all readiness gaps patched, open decisions resolved with recommendations
**Drafted:** 2026-12-17
**Last updated:** 2026-12-12 (gap patch)
**Depends on:** Merchant Communication Pivot (`MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md`, locked decisions D1–D10), tier contract fixture (`shared/tier-contract.json`), seed/claim operational model (`directory-presence-seed-claim` skill), **`items.source` enum migration** (adds `TEMPLATE_DEMO`)
**Problem it solves:** Every new merchant — self-serve signup or claimed seed — currently starts from a bare tenant row and must manually assemble the configuration that a well-run tenant converges on: the right capability keys for their package, sane settings, and a catalog structure that demonstrates value. Operators know what "good" looks like but cannot transmit it. Meanwhile the pivot truth-sweep proved that copy/config drift is the platform's recurring failure mode — templates that are themselves contract-tested and frozen attack the same drift at the onboarding layer.

---

## 1. Core concept

A **package template** is a versioned, immutable, smoke-tested configuration bundle keyed to a **package** (not a raw tier key). Applying it to a tenant stamps, in one operation:

1. the package's capability key configuration (the optimal keys for the capability modules the package carries),
2. a settings bundle (defaults a well-configured tenant converges on),
3. an optional **sample catalog** — demo-stamped products that make the tenant's surfaces render real content from minute one.

Templates are **frozen when approved**: an approved template version is immutable forever. Any change — one key, one sample product, one setting — is a new version. Onboarding always applies the single `current` approved version.

### 1.1 Why keyed to package, not tier

The pivot established that **packages are not tiers** (D5):

- `directory_presence` / Get Found is a tier.
- **Get Established is not a tier** — it is the free tier *plus* a BSaaS grant bundle (`storefront_layouts` editorial/immersive, `storefront_gallery`, `storefront_hours`, `storefront_domains_platform_subdomain`; no catalog, no checkout, no custom domain).
- Get Nearby/Seen/Sales/Scale are tier-backed packages that may additionally assume add-on SKUs (`design_layouts_pack`, `custom_domain_addon`).

A template keyed to `directory_presence` the tier could not express the difference between a Get Found merchant and a Get Established merchant. Templates are therefore keyed by **package key**, and each template internally declares its tier plus its additive grant/configuration layers.

### 1.2 The template inventory (initial)

| Package key | Tier | Price | Notes |
|---|---|---|---|
| `get_found` | `directory_presence` | $0 | Free gateway. **Config-only — no sample catalog** (§10.3: samples would consume the entire 5-slot claim-incentive inventory) |
| `get_established` | `directory_presence` + Established grants | $249 one-time | Product-free storefront design set. **No sample catalog** — the package has no catalog keys; sample items would violate the package truth |
| `get_nearby` | `discovery` | $29/mo | 75 SKU ceiling; sample catalog ~8–12 items |
| `get_seen` | `storefront` | $49/mo | 200 SKU ceiling; larger sample catalog, storefront layout preconfigured |
| `get_sales` | `omnichannel` | $149/mo | Commerce-enabled template — deposit/full-payment mode defaults, QR ordering config |
| `get_scale` | `professional` | $199/mo | Full keys incl. `storefront_domains_flexible`, GBP review management, social posting |
| `get_franchised` | org-scope (tier null) | chain segment | Organization-scoped package — writes land on the org's **hero tenant**, blinded to member tenants (§2.4). Grants the full `organization_options` module surface so a chain lands the complete org dashboard. Prerequisites: org membership + hero flag |
| `talk_to_us` | `organization` / `enterprise` (tier null) | unpublished | Sales-assisted package — operator-applied via Path C only (never auto). Materializes the full flexible module picks + standard settings; config-only, no samples. Refuses non-organization/enterprise tenants |

One template per package. Category variants (§7.3) are a later multiplication of the same structure, not additional packages.

---

## 2. Template anatomy

A template version is a single JSON document with five sections. Every section is optional except `meta` and `tier`.

```jsonc
{
  "meta": {
    "package_key": "get_nearby",
    "version": 3,
    "status": "approved",          // draft | approved | superseded | retired
    "approved_at": "2026-12-20T…", // set once, never edited
    "approved_by": "operator",
    "sha256": "…",                 // hash of canonical content, pinned — see §4
    "scope": "organization"        // optional, default "tenant" — org-scope applies to the hero tenant (§2.4)
  },
  "tier": {
    "tier_key": "discovery",
    "trial": true                  // enter as trial_<base> per D8, or direct
  },
  "capabilities": {
    // ADDITIVE keys only — what the template configures beyond the tier bag.
    // Never subtractive: a template may not veto keys the tier grants.
    "grants": ["storefront_layouts_editorial", "…"],
    // Capability KEYS only — never BSaaS SKU names. Write path:
    // tenant_feature_purchases rows with source='template' (the resolver
    // already reads tfp; tfp_unique_tenant_feature makes inserts idempotent).
    // Billing-coupled keys (e.g. Get Established's design set) are NOT
    // granted here — the real BSaaS purchase grants those; the template only
    // configures what no payment gate owns.
    "module_config": {
      // Per-module selection where the module carries mutually exclusive
      // or optimal-choice keys (e.g. which storefront layout, which
      // fulfillment modes). Must resolve against capability_modules.
      "storefront_layouts": "editorial",   // classic | editorial | immersive | premium
      "storefront_gallery": "magazine",    // carousel | magazine | on
      "fulfillment_options": ["pickup", "delivery"]  // subset of fulfillment_options module
      // Mechanism: the resolver is KEY-LEVEL (no moduleSelections today) —
      // a selection grants the chosen key (storefront_layouts_editorial)
      // via tfp and records the pick in settings; it does NOT veto siblings.
    }
  },
  "settings": {
    // Tenant settings bundle — keys are explicitly targeted, because there
    // is NO single settings bag: values live in tenant_*_settings tables and
    // tenants.metadata. Format: "<table>.<column>": value.
    "tenant_directory_entry_settings.directory_entry_layout": "editorial",
    "tenant_storefront_options_settings.hours_animated": true,
    "metadata.notification_defaults": { "email": true, "push": false }
  },
  "sample_catalog": {
    "source_stamp": "TEMPLATE_DEMO",
    "items": [
      {
        "name": "…",
        "price": 0, "price_cents": 0,            // both price columns set (see §6.2 note)
        "category_path": ["…"],                  // array column — match semantics below
        "description": "…",
        "image_url": "/images/template/…",       // platform-hosted generic imagery
        "stock": 0,                              // NOT NULL column — stock is irrelevant because…
        "track_inventory": false,                // …untracked + always "in stock" for display
        "availability": "in_stock"
        // POS protection is DERIVED, not flagged: no row is ever created in
        // clover_item_mappings_list (or any POS mapping table) for a sample —
        // the same structural guarantee 'platformOnly' items already enjoy.
      }
    ]
  }
}
```

### 2.1 Hard rules

1. **Additive only.** A template never removes, vetoes, or disables anything the tier bag grants. If the right configuration requires removing a tier key, the tier bag is wrong — fix the contract, not the template. Enforced by smoke test S2.
2. **No secrets, no accounts.** Templates never carry payment-gateway credentials, POS tokens, or anything tenant-specific. Stripe Connect / Clover remain per-tenant connect flows.
3. **SKU-ceiling fit.** `sample_catalog.items.length` plus headroom guidance must fit the tier's `sku_ceilings` / `max_skus`. A Get Nearby template shipping 40 sample items would consume half the merchant's ceiling — the smoke test fails it. **Headroom requirement: ≥20% of ceiling must remain free after sample insertion** (e.g., Get Nearby ceiling 75 → max 60 sample items).
4. **Provenance-stamped samples.** Every sample item inserts with `source = 'TEMPLATE_DEMO'` (new enum value alongside `API_IMPORT` / `CLOVER_DEMO`). This is what makes "Replace sample catalog" a one-query operation (`DELETE WHERE tenant_id = ? AND source = 'TEMPLATE_DEMO'`) and keeps the demo/real boundary crisp per the Clover lesson: demo rows must never silently mix with real inventory.
5. **Sample items are never POS-mappable.** POS protection is derived, not flagged: no row is ever created for a sample in `clover_item_mappings_list` (or any POS mapping table), which is the exact mechanism that makes an item `platformOnly`. They carry `track_inventory = false` and `availability = 'in_stock'` (the `stock` column is `NOT NULL`, so untracked is expressed via the flag, not `stock: null`).
6. **No tier downgrades via template.** A template's `tier.tier_key` must be ≥ the tenant's current tier in `tier_order` (or null for non-tier packages like `get_established`). Templates never move a tenant to a lower tier.
7. **Org-scope prerequisites.** `meta.scope: 'organization'` packages require `tier.tier_key` null and apply only to tenants that are members of an organization flagging a hero location (`metadata.isHeroLocation`) — writes land on the hero, blinded to member tenants (§2.4).

### 2.2 Grant persistence — where capability keys land

`capabilities.grants` are **capability keys** (e.g. `storefront_layouts_editorial`), never SKU names. They persist exactly the way BSaaS purchases do:

- **Write path:** `tenant_feature_purchases` rows — `feature_key` = the capability key, `source = 'template'` (requires the `tfp_source_check` extension, Migration A), `status = 'active'`, `metadata = { package_key, version, applied_path }`.
- **Resolution:** `EffectiveCapabilityResolver` already reads `tenant_feature_purchases` — zero resolver changes needed; template grants are indistinguishable from purchased grants at read time (intentional: the merchant receives the capability, full stop).
- **Idempotency:** `tfp_unique_tenant_feature` (`tenant_id, feature_key`) makes inserts naturally `ON CONFLICT DO NOTHING` — a re-application can never double-grant, and a merchant who already purchased the key keeps their purchase row (fill-in records `already_exists`).
- **Billing-coupled keys are excluded by rule:** keys that a SKU owns (e.g. Get Established's design set via `established_storefront`) are granted by the *real purchase row* (`source='bsaas'`), never by the template — the template configures what no payment gate owns. Smoke S2 asserts no granted key belongs to a billing-coupled SKU for the package's tier. This also keeps audit honest: `source='template'` rows are configuration evidence, `source='bsaas'` rows are revenue events — never blended.

### 2.3 Golden-tenant capture (`captureAsDraft`)

Templates may be hand-authored OR **captured from an existing well-configured tenant** — the operator-curated reference tenant the team converges on. Capture reads the tenant's resolved state and emits a draft artifact:

- **capabilities.grants** — the tenant's active non-tier, non-billing capability keys (`tenant_feature_purchases` rows are inspected; billing-coupled keys are excluded per §2.2 — capture strips them, and S10 asserts the artifact doesn't carry them);
- **settings** — the tenant's `tenant_*_settings` rows + `metadata`, flattened to `"<table>.<column>"` entries (capture records only non-default values — defaults are noise);
- **sample_catalog** — sanitized copies of a curated item subset: prices/stock normalized, `source` restamped `TEMPLATE_DEMO`, `track_inventory=false`, no POS mappings carried (real Clover/Square IDs never survive capture — that is the Clover-mock-fallback lesson applied to authoring);
- **tier** — inferred from the tenant's tier + package declared by the operator (capture can't guess intent).

Capture output is a **draft**, always — env-gated application on local/stg for validation; only PR review + smoke gates promote it to `approved`. A captured draft is exactly as immutable post-approval as a hand-authored one.

### 2.4 Organization-scope packages (chain segment)

A chain is not a tenant — it is an `organizations_list` entity with member `tenants` (`tenant.organization_id`). Org capabilities resolve differently from tenant capabilities: `GET /api/organizations/:orgId/effective-capabilities` reads the **org's tier bag** (`organizations_list.subscription_tier` → `organization_options` module keys) **plus the hero tenant's `org_*` feature purchases** (`tenant_feature_purchases` on the tenant flagged `metadata.isHeroLocation` — org à la carte purchases are already written there).

`meta.scope: 'organization'` marks a package as org-segment configuration. Semantics:

- **Apply target is the hero tenant, blinded to members** — whichever member row the operator dry-runs/applies, `apply()` resolves `tenant.organization_id` → the org's flagged hero and writes all grants/settings/samples/ledger rows there. The once-per-package ledger key therefore dedupes per org automatically.
- **Baseline tier is the org's tier** — the diff computes "already exists" against `organizations_list.subscription_tier`'s bag + the hero's purchases, exactly mirroring runtime org resolution.
- **Prerequisites, enforced at apply/dry-run:** the tenant must be an org member and the org must flag a hero location. Either missing → the apply throws (`no hero, no success for chain`); the cockpit hides the dry-run button for org-scope suggestions when the row lacks `organization_id`/`org_has_hero`.
- **`tier.tier_key` must be null** — the org's tier lives on `organizations_list` and is billing-coupled; a template never moves it. S1 validates this.
- **The stored ledger diff carries `applied_organization_id`** for audit.
- Org-keyed tables (`organization_commerce_settings`, keyed by `organization_id`) remain outside the `tenant_*_settings` settings whitelist — org packages today configure capabilities/features, not org settings tables.

`get_franchised` v1 is the first org-scope package: `module_config.organization_options` picks the complete module surface (all `org_tab_*`, `org_panel_*`, `org_propagation_*`, `org_bot_management`, `org_branding_control`) so a chain lands the full org dashboard envelope regardless of which `chain_*` tier it holds — sentinel keys (`org_enabled`, `org_flexible`, `org_disabled`) stay tier/veto-owned and are never picks.

**Public copy (added 2026-12-18):** `get_franchised` is elevated to platform-wide copy as the parallel chain ladder — `PUBLIC_PACKAGES['franchised']` in `public-pricing.ts` (tier null, "Talk to us" CTA, per-location pricing), `PKG_TO_PUBLIC['get_franchised'] = 'franchised'` in both S9 surfaces, and three org matrix rows (`MATRIX_KEYS` mapped) so S9 package-truth checks the franchised column. The slot check skips org-scope (no single ceiling — the 2500 figure is the org-wide budget, per-location ceilings stay per-tier). It stays out of `package-ladder.ts`/`SurfacePicker` claim rungs — those are tenant-ladder; `?package=franchised` in the signup wizard degrades to `directory_presence` (tier-null fallback), and Path A apply failure is non-blocking.

---

## 3. Application paths — where templates accelerate onboarding

### 3.1 Path A — self-serve signup

`POST /api/auth/onboarding` gains an optional `packageKey` (the signup wizard already persists `packageKey`/`requestedAddons` into `Phase1Data` post-pivot). When present, onboarding resolves the `current` approved template for that package and applies it in the same transaction flow as tenant creation. Absent `packageKey`, behavior is unchanged (bare tenant, today's defaults).

### 3.2 Path B — claimed seed acceleration (the unlock)

A claimed seed is already a tenant in independent standing on the free gateway tier, typically with **zero products** and default-everything configuration. This is the population where templates create the most value — the pivot census counted 177 active `directory_presence` tenants, overwhelmingly claimed-or-unclaimed seeds with no catalog.

Post-claim (or at any later point for an existing tenant), the merchant or operator picks a package and the platform offers **"Start with the essentials"**:

- Applies the package template to the *existing* tenant.
- Existing tenant data always wins: template application is **fill-in only** for settings the tenant has already changed, and sample items are skipped per-category where the tenant already has real items in that category (no duplicate-noise).
- The tenant's existing tier is respected: applying `get_nearby` to a free tenant is the upgrade motion (trial per D8); applying it to an existing `discovery` tenant is pure configuration acceleration with no billing change.

### 3.3 Path C — operator-applied

Admin surface (tenant detail) gets "Apply package template" — operator-selects package, sees a dry-run diff (keys added, settings changed, sample items inserted), confirms. This is the founding-merchant / Launch Pack fulfillment tool: D3's Launch Pack is literally "we set up your store" — the template is the codification of what that setup is, making the $299 deliverable repeatable instead of artisanal.

### 3.4 Path D — subscription activation (automatic)

The strongest signal a merchant can send is paying. When a subscription activates — trial start per D8, or direct paid activation — the template for that tier's package **auto-applies without anyone asking**. Hook points: the subscription state machine in `SubscriptionBillingService` / Stripe webhook handling, at the transition into `trialing` or `active`, post-commit.

Rules:

- **Once per package per tenant.** A tenant activating `discovery` gets the `get_nearby` application exactly once; a webhook redelivery or billing retry never double-writes (idempotency is already guaranteed by fill-in semantics + S6, but the ledger unique-keys it).
- **Upgrades compose.** Nearby → Seen fires the `get_seen` application on the new tier — fill-in means only what the merchant hasn't customized gets written, so an upgrade is accretive acceleration, never a reset. Downgrades/expiry never trigger anything (expired trials revert to Get Found read-only per the pivot; there is nothing to accelerate).
- **Failure is non-blocking.** Template application is acceleration, not a correctness dependency of the purchase. The billing transaction commits regardless; application runs post-commit, and failure logs + alerts (existing `DatabaseTransport` path) and leaves the tenant re-targetable from the cockpit. Never the inverse of the Clover mock-fallback sin: a broken template must degrade to *bare onboarding*, never to fake success.

### 3.5 Path E — package rung selection at claim (automatic)

The claim accept response already embeds the gateway upgrade preview, and the success screen renders the four published package rungs (`GATEWAY_PACKAGE_RUNGS` — the renamed post-pivot successor to the V3.1 triad). **A rung pick is a package-intent declaration made at the moment of maximum merchant engagement.** When the claimant selects a rung, the upgrade transaction and the template application are one motion: trial of the chosen tier (D8) plus the package template, applied before they ever see the dashboard empty.

This is the deepest version of the claimed-seed unlock: the merchant goes from "claimed a listing" to "has a configured, sample-populated storefront/directory presence" in the claim flow itself, with zero operator involvement and zero empty-state screens.

Same guardrails as Path D. Sample insertion is justified here without an extra opt-in step — the merchant explicitly chose the package and the samples are visibly labeled as samples — but the open decision in §10.2 governs.

### 3.6 Copy-not-reference, universally

All paths — manual or automatic — copy template content onto the tenant at application time. Tenants never hold a live reference to the template — post-application divergence is expected and fine, and template v4 landing never silently reconfigures existing tenants. Every application writes a `tenant_template_applications` ledger row recording `package_key`, `version`, `source` (`signup` / `claim` / `operator` / `subscription_activation` / `rung_selection`), `applied_by` where applicable, and the actual `diff` written — fill-in semantics mean the diff, not the template, is the truth of what happened.

---

### 3.7 Service interface contracts (for implementation)

#### `TenantPackageTemplateService` (apps/api/src/services/TenantPackageTemplateService.ts)

```typescript
interface TemplateResolution {
  template: PackageTemplate
  version: number
  sha256: string
  packageKey: string
}

interface ApplyOptions {
  dryRun?: boolean
  source: 'signup' | 'claim' | 'operator' | 'subscription_activation' | 'rung_selection'
  appliedBy?: string  // userId or operatorId
  skipSamples?: boolean  // for opt-in sample decision
}

interface ApplyResult {
  diff: {
    capabilities_added: string[]
    capabilities_skipped: { key: string; reason: 'already_exists' | 'vetoed' | 'not_applicable' }[]
    settings_written: Record<string, any>
    settings_skipped: { key: string; reason: 'tenant_customized' | 'not_applicable' }[]
    sample_items_inserted: number
    sample_items_inserted_categories: string[]   // for S6 verification
    sample_items_skipped: { category_path: string[]; reason: 'real_items_exist' | 'opt_out' }[]
    tier_changed: { from: string; to: string } | null
  }
  ledgerId?: string  // only when dryRun=false
  warnings: string[]
}

interface DryRunResult extends ApplyResult {
  // Same shape as ApplyResult but ledgerId is undefined
}

class TenantPackageTemplateService {
  // Resolve the current approved template for a package
  static resolveCurrent(packageKey: string): Promise<TemplateResolution>

  // Apply template to tenant (fill-in semantics)
  static apply(tenantId: string, packageKey: string, options: ApplyOptions): Promise<ApplyResult>

  // Dry-run: compute diff without writing
  static dryRun(tenantId: string, packageKey: string, options: Omit<ApplyOptions, 'source'> & { source?: ApplyOptions['source'] }): Promise<DryRunResult>

  // Check if tenant already has this package applied (idempotency)
  static hasApplied(tenantId: string, packageKey: string): Promise<boolean>

  // Get application history for a tenant
  static getHistory(tenantId: string): Promise<ApplicationRecord[]>

  // Replace sample catalog (merchant action)
  static replaceSampleCatalog(tenantId: string, packageKey: string): Promise<{ deleted: number }>

  // Convert sample item to real (on merchant edit)
  static convertSampleToReal(itemId: string, merchantEdits: Partial<Item>): Promise<Item>

  // Capture an existing well-configured tenant as a DRAFT template
  // (golden-tenant capture — the smoke-plan round-trip source, §5.3/S10).
  // Emits the template JSON artifact + a draft version row; promotion still
  // goes through the normal draft -> smoke -> approve pipeline (§4.2).
  static captureAsDraft(tenantId: string, packageKey: string, opts?: { includeSampleCatalog?: boolean }): Promise<PackageTemplate>
}
```

#### Application Path API Contracts

**Path A — Self-serve Signup** (`POST /api/auth/onboarding`)
```typescript
// Request body addition:
interface OnboardingRequest {
  // ... existing fields
  packageKey?: 'get_found' | 'get_established' | 'get_nearby' | 'get_seen' | 'get_sales' | 'get_scale'
  requestedAddons?: string[]
}

// Server behavior:
if (packageKey) {
  const template = await TenantPackageTemplateService.resolveCurrent(packageKey)
  // Apply in same transaction as tenant creation
  await TenantPackageTemplateService.apply(newTenantId, packageKey, {
    dryRun: false,
    source: 'signup',
    appliedBy: userId,
    skipSamples: false  // opt-in decision §10.2
  })
}
```

**Path B — Claimed Seed Acceleration** (New endpoint: `POST /api/tenants/:id/apply-template`)
```typescript
// Request:
{ packageKey: string, skipSamples?: boolean }

// Response:
{ diff: ApplyResult['diff'], ledgerId: string }

// Guardrails:
- Requires tenant ownership or platform staff
- Validates tier upgrade path (template.tier.tier_key >= current tier)
- Returns 409 if template would downgrade
```

**Path C — Operator-applied** (Admin endpoint: `POST /api/admin/tenants/:id/apply-template`)
```typescript
// Request:
{ packageKey: string, dryRun?: boolean }

// Dry-run response:
{ diff: DryRunResult['diff'], warnings: string[] }

// Apply response:
{ diff: ApplyResult['diff'], ledgerId: string }

// Operator context:
source = 'operator', appliedBy = adminUserId
```

**Path D — Subscription Activation** (Hook in `SubscriptionBillingService` + Stripe webhook)
```typescript
// In SubscriptionBillingService.updateTenantTier() — post-commit, async:
async function autoApplyTemplate(tenantId: string, oldTier: string, newTier: string, source: 'trial_start' | 'paid_activation') {
  // Resolve trial_* wrappers to base tiers before indexing — tier_order
  // contains no pseudo-tier keys (trial_map.canonical is the map).
  const baseOf = (t: string) => TRIAL_MAP[t] ?? t
  if (tierIndex(baseOf(newTier)) <= tierIndex(baseOf(oldTier))) return  // §3.4: downgrades/expiry never trigger

  const packageKey = tierToPackageKey(baseOf(newTier))  // discovery → 'get_nearby', storefront → 'get_seen', etc.
  if (!packageKey) return  // no template for this tier (org/enterprise → talk_to_us is operator-applied, not auto)

  // Idempotency: check ledger for existing application of this package
  const already = await TenantPackageTemplateService.hasApplied(tenantId, packageKey)
  if (already) return

  // Fire-and-forget (non-blocking)
  TenantPackageTemplateService.apply(tenantId, packageKey, {
    dryRun: false,
    source: 'subscription_activation',
    appliedBy: 'system',
    skipSamples: false
  }).catch(err => {
    logger.error('Auto-template apply failed', { tenantId, packageKey, err })
    // Alert via DatabaseTransport — tenant remains re-targetable from cockpit
  })
}

// Trigger points: D8 trials are NO-CARD (no invoice.payment_succeeded exists) —
// hook trial start at the in-app trial-creation site (trial-setup / subscribe
// with trial period), post-commit. Paid activation: customer.subscription.updated
// webhook (status → active). Both call autoApplyTemplate post-commit.
```

**Path E — Package Rung Selection at Claim** (In `DirectoryClaimService.acceptClaim`)
```typescript
// When claimant selects a rung (tierKey: discovery/storefront/omnichannel/professional):
const packageKey = tierToPackageKey(selectedRungTierKey)  // discovery → 'get_nearby', storefront → 'get_seen', etc.

// Single transaction: claim accept + trial start + template apply
await prisma.$transaction(async (tx) => {
  await acceptClaim(token, customerId, tx)
  await startTrial(tenantId, `trial_${selectedRungTierKey}`, tx)
  // Template apply post-commit (async, non-blocking)
  setImmediate(() => autoApplyTemplate(tenantId, 'directory_presence', selectedRungTierKey, 'trial_start'))
})

// Frontend: claim success screen shows "Your package is being configured" while template applies
```

---

### 3.8 Fill-in semantics algorithm (core logic)

```typescript
// TenantPackageTemplateService.apply() core algorithm:

async function computeDiff(tenantId: string, template: PackageTemplate): Promise<Diff> {
  // 1. Load tenant current state
  const tenant = await prisma.tenants.findUnique({ where: { id: tenantId } })
  // NOTE: no `settings` relation exists — settings live in tenant_*_settings
  // tables + tenants.metadata. Load the tables the template's settings keys
  // target (each "<table>.<column>" key names its own home).
  const currentCaps = await EffectiveCapabilityResolver.resolve(tenantId)
  const currentItems = await prisma.inventory_items.findMany({ where: { tenant_id: tenantId } })

  // 2. Capabilities — additive only
  const capsToAdd = template.capabilities.grants.filter(g => 
    !currentCaps.enabledKeys.has(g) && !isVetoedByTier(g, tenant.subscription_tier)
  )
  const capsSkipped = template.capabilities.grants.filter(g => 
    currentCaps.enabledKeys.has(g) ? 'already_exists' : 
    isVetoedByTier(g, tenant.subscription_tier) ? 'vetoed' : 'not_applicable'
  )

  // 3. Module config — only where module has mutually-exclusive choices
  const moduleConfig = {}
  for (const [module, choice] of Object.entries(template.capabilities.module_config)) {
    if (isMutuallyExclusiveModule(module)) {
      const currentChoice = currentCaps.moduleSelections[module]
      if (!currentChoice || currentChoice === 'default') {
        moduleConfig[module] = choice
      } // else tenant customized → skip
    }
  }

  // 4. Settings — fill-in only (tenant customized wins)
  const settingsToWrite = {}
  const settingsSkipped = []
  for (const [key, value] of Object.entries(template.settings)) {
    const tenantValue = tenant.settings?.[key]
    if (tenantValue === undefined || tenantValue === '' || tenantValue === null) {
      settingsToWrite[key] = value
    } else {
      settingsSkipped.push({ key, reason: 'tenant_customized' })
    }
  }

  // 5. Sample catalog — per-category skip where real items exist
  // category_path is String[] — "same category" = non-empty array overlap
  const realCategories = new Set(
    currentItems.filter(i => i.source !== 'TEMPLATE_DEMO').flatMap(i => i.category_path)
  )
  const overlaps = (item) => item.category_path.some(c => realCategories.has(c))
  const samplesToInsert = template.sample_catalog.items.filter(item => !overlaps(item))
  const samplesSkipped = template.sample_catalog.items.filter(overlaps)
    .map(item => ({ category_path: item.category_path, reason: 'real_items_exist' }))

  // 6. Tier change (only for tier-backed packages, not get_established)
  // trial_* wrappers resolve to base tiers before indexing (tier_order
  // contains no pseudo-tier keys — tierIndex('trial_discovery') is undefined)
  const currentBase = TRIAL_MAP[tenant.subscription_tier] ?? tenant.subscription_tier
  let tierChanged = null
  if (template.tier.tier_key && tierIndex(template.tier.tier_key) > tierIndex(currentBase)) {
    tierChanged = { from: tenant.subscription_tier, to: template.tier.tier_key }
  }

  return {
    capabilities_added: capsToAdd,
    capabilities_skipped: capsSkipped,
    settings_written: settingsToWrite,
    settings_skipped: settingsSkipped,
    sample_items_inserted: samplesToInsert.length,
    sample_items_inserted_categories: samplesToInsert.flatMap(i => i.category_path),
    sample_items_skipped: samplesSkipped,
    tier_changed: tierChanged,
    warnings: generateWarnings(capsSkipped, settingsSkipped, samplesSkipped)
  }
}
```

---

## 4. Versioning and the freeze

### 4.1 Storage model — repo is truth, DB is witness

Templates follow the tier-contract pattern exactly:

- **Source of truth:** versioned JSON artifacts in the repo — `shared/package-templates/<package_key>/v<N>.json`. Reviewable in PRs, diffable, impossible to hot-edit in production.
- **DB materialization:** a publish step (same motion as the contract witness dump, inverted) upserts approved versions into `tenant_package_templates` / `tenant_package_template_versions`. Purpose is **ledger integrity + reporting**, not resolution — application ledger rows reference a materialized `(package_key, version)` and the cockpit/joins read DB rows, but `resolveCurrent` reads the bundled manifest (§4.5): the DB is a witness, never the resolve source. Publish is idempotent (insert-if-absent keyed on `(package_key, version)` — immutability means updates are impossible by construction).

### 4.2 Freeze mechanics

- `draft` versions are editable freely (in the repo, on a branch).
- Promotion to `approved` happens through PR review — the human approval gate — plus the smoke gate (§5) passing in CI.
- Once approved, the version's content hash is pinned in a manifest (`shared/package-templates/manifest.json` mapping `package_key → { current: vN, versions: { vN: sha256 } }`). A contract-style test recomputes hashes and **fails CI if any approved version's content changed**. Editing a frozen template is therefore impossible without the failure being loud.
- Changes ship as `v<N+1>` in draft. Promotion flips `current`; the old version becomes `superseded` but remains immutable and applicable (e.g. for diagnosing a tenant configured under it).
- `retired` versions may no longer be applied to new tenants but remain readable.

### 4.3 Why hash-pinning instead of trusting process

The pivot truth-sweep found at least six places where marketing copy had silently diverged from capability truth — with good intentions everywhere. The same will happen to templates if a "frozen" template can be edited with enough motivation. Hash-pinning makes freeze violation a CI failure, not a discipline problem.

---

### 4.4 Repo artifact structure

```
shared/package-templates/
├── manifest.json                          # Single source of truth for current versions + hashes
├── get_found/
│   ├── v1.json
│   └── v2.json
├── get_established/
│   └── v1.json
├── get_nearby/
│   ├── v1.json
│   └── v2.json
├── get_seen/
│   └── v1.json
├── get_sales/
│   └── v1.json
└── get_scale/
    └── v1.json
```

**`manifest.json` format:**
```jsonc
{
  "version": 1,
  "updated_at": "2026-12-20T14:30:00Z",
  "packages": {
    "get_found": {
      "current": 1,
      "versions": {
        "1": "sha256:abc123…"
      }
    },
    "get_nearby": {
      "current": 2,
      "versions": {
        "1": "sha256:def456…",
        "2": "sha256:ghi789…"
      }
    }
    // ... all packages
  }
}
```

- **Canonical content hash:** SHA-256 of the template JSON with deterministic key ordering (use `JSON.stringify(template, Object.keys(template).sort())`).
- **Manifest update protocol:** When a template is promoted to `approved` via PR, the PR author updates `manifest.json` with the new version + hash. CI verifies the hash matches the file content.
- **Publish script:** `node scripts/publish-package-templates.cjs` — reads `manifest.json`, loads each `current` version's JSON, upserts into `tenant_package_template_versions` keyed on `(package_key, version)`. Idempotent (insert-if-absent). Run after migrations apply.

### 4.5 Template resolution at runtime

`TenantPackageTemplateService.resolveCurrent(packageKey)`:
1. Read `manifest.json` from repo (build-time constant, inlined via `fs.readFileSync` at module load — no runtime FS access).
2. Look up `packages[packageKey].current` → version N.
3. Load `shared/package-templates/<packageKey>/v<N>.json`.
4. Return parsed template + version + hash.

This is a **build-time dependency** — the manifest and template JSONs are bundled into the compiled output. Changing a template requires a deploy (intentional: freeze means runtime immutability).

---

## 5. Smoke test architecture — per-template stability gates

Each template version carries an **extensive smoke test** — one vitest suite per package, generated/parametrized from the template artifact itself so the test cannot drift from the thing it tests. Suites live in `apps/api/src/services/__tests__/package-templates/` and run in the contract-test family alongside `tier-*`.

| # | Gate | What it proves |
|---|---|---|
| S1 | **Contract conformance** | Every capability key in the template resolves against `capability_modules` in the fixture; every granted key is valid for the template's tier or purchasable as an add-on for it; tier key exists in `tier_order` and is in `tier_classes.active` (templates may never target `inactive_legacy` or pseudo tiers) |
| S2 | **Additive-only** | Template contains no veto/disabled keys; no key it configures contradicts the tier bag's negative rules (`no_checkout_below_commitment`, `presence_must_not_inherit`, gateway allowlist — the inheritance negative rules apply to template output exactly as to tier resolution) |
| S3 | **SKU ceiling fit** | Sample catalog size fits the tier ceiling with required headroom; per-item fields satisfy the catalog validation schema (price formats, required fields) |
| S4 | **Witness verification** | Against the DB witness (`tier-contract-db-witness.json`): every module the template assumes is actually granted in the tier's live bag — this is the test that would have caught all six pivot truth-sweep divergences. Template copy/claims about what the package includes must be witness-true |
| S5 | **Application E2E** | Applies the template to a throwaway tenant through the real service-layer path (`TenantPackageTemplateService.apply`) and asserts the resolved state: effective capability resolution returns exactly the expected key set, settings rows exist with template values, sample items exist with `TEMPLATE_DEMO` stamp, SKU count within ceiling |
| S6 | **Fill-in safety** | Applies the template twice (idempotency) and applies it to a tenant with pre-existing conflicting settings/items — asserts tenant data is never overwritten, sample duplication never occurs |
| S7 | **Sample isolation** | Asserts sample items carry no POS mapping keys, do not appear in sync-eligible queries, and the replace operation (`DELETE … WHERE source='TEMPLATE_DEMO'`) removes exactly the sample set and nothing else |
| S8 | **Freeze integrity** | Hash-pin check from §4.2 — approved content is byte-identical to the pinned hash |
| S9 | **Package truth alignment** | The template's configured surface matches the published package copy in `public-pricing.ts` / `PACKAGE_SLOT_COUNTS` — if marketing says "editorial & immersive layouts" are in the package, the template either grants them (Established) or does not claim them. Copy-template divergence fails CI |
| S10 | **Golden-tenant round-trip** | Capture an existing well-configured tenant as a draft template (`captureAsDraft`), apply it to a seed tenant flowing through the real claim pipeline, and assert the claimed tenant resolves to the golden tenant's effective configuration. The flagship E2E: proves templates faithfully encode what "good" looks like AND survive the full claim-path application — the exact motion the 177-tenant acceleration story depends on |

S4 and S9 are the direct institutional answer to the pivot's drift problem: the template system is where capability truth, marketing copy, and the merchant's day-one reality are forced to agree by test rather than by vigilance.

### 5.1 Stability meaning

"Stability" here means: **a merchant onboarded through any path, on any day, receives exactly the frozen, verified configuration** — and any regression in the platform (a tier bag change, a capability rename, a SKU ceiling adjustment, a sync-path change) that would break the template's promises fails CI before it ships. The template suite is a regression net for the entire onboarding surface.

### 5.2 Smoke test contract interfaces (for implementation)

Each smoke test is a parameterized vitest suite generated from the template artifact. The generator lives at `apps/api/scripts/generate-package-template-tests.cjs`.

**S1 — Contract Conformance**
```typescript
// Input: template JSON, tierContractFixture (shared/tier-contract.json)
// Assertions:
expect(template.tier.tier_key).toBeIn(tierContract.tier_order)
expect(template.tier.tier_key).toBeIn(tierContract.tier_classes.active)
// For each grant in template.capabilities.grants:
expect(grant).toBeValidCapabilityKey(tierContract.capability_modules)
// For each module_config entry:
expect(moduleConfigSelection).toBeValidForModule(module, tierContract.capability_modules)
// If template.tier.trial === true:
expect(template.tier.tier_key).toBeIn(tierContract.trial_map.canonical)
```

**S2 — Additive-Only**
```typescript
// Input: template JSON, tierContractFixture
// Get tier bag (resolved via EffectiveCapabilityResolver logic) for template.tier.tier_key
// Assertions:
template.capabilities.grants.forEach(g => expect(g).not.toBeVetoKey())
template.capabilities.grants.forEach(g => expect(g).not.toBeDisabledKey())
// No key in template contradicts negative_rules:
expect(template.output).not.toContainAny(tierContract.key_contract.negative_rules.forbidden)
```

**S3 — SKU Ceiling Fit**
```typescript
// Input: template JSON, tierContractFixture
// sku_ceilings is the packaging-truth map; where a tier is absent, the live
// cap is subscription_tiers_list.max_skus (readable via the DB witness)
const ceiling = tierContract.sku_ceilings[template.tier.tier_key] ?? witnessTiers[template.tier.tier_key].max_skus
const sampleCount = template.sample_catalog?.items?.length ?? 0
const headroom = Math.ceil(ceiling * 0.20)  // 20% minimum headroom
expect(sampleCount).toBeLessThanOrEqual(ceiling - headroom)
// Per-item validation (inventory_items columns — see §2 anatomy):
template.sample_catalog.items.forEach(item => {
  expect(item.price).toBe(0)
  expect(item.price_cents).toBe(0)
  expect(item.track_inventory).toBe(false)
  expect(item.availability).toBe('in_stock')
  expect(item.image_url).toMatch(/^\/images\/template\//)  // platform-hosted convention
})
```

**S4 — Witness Verification**
```typescript
// Input: template JSON, tierContractDBWitness (shared/tier-contract-db-witness.json)
// Load witness bag for template.tier.tier_key
// For each capability module the template references (grants + module_config):
expect(witnessBag.hasModule(module)).toBe(true)
expect(witnessBag.hasKey(module, key)).toBe(true)
// Template claims about package contents must be witness-true
```

**S5 — Application E2E**
```typescript
// Input: template JSON, throws-away tenant factory
const tenant = await createThrowawayTenant({ tier: template.tier.tier_key })
const result = await TenantPackageTemplateService.apply(tenant.id, template.package_key, { dryRun: false, source: 'operator' })
// Assertions:
expect(result.diff.capabilities_added).toEqual(expectedCapabilities)
expect(result.diff.settings_written).toEqual(expectedSettings)
expect(result.diff.sample_items_inserted).toBe(template.sample_catalog.items.length)
// Verify resolved state:
const effective = await EffectiveCapabilityResolver.resolve(tenant.id)
expect(effective.canUseStorefrontLayouts).toMatchTemplate(template)
const items = await prisma.inventory_items.findMany({ where: { tenant_id: tenant.id, source: 'TEMPLATE_DEMO' } })
expect(items).toHaveLength(template.sample_catalog.items.length)
```

**S6 — Fill-in Safety**
```typescript
// Idempotency:
const r1 = await service.apply(tenant.id, pkg)
const r2 = await service.apply(tenant.id, pkg)
expect(r2.diff).toEqual({ capabilities_added: [], settings_written: {}, sample_items_inserted: 0 })

// Pre-existing tenant data wins:
const tenantWithData = await createTenantWithCustomSettings()
const r3 = await service.apply(tenantWithData.id, pkg)
expect(r3.diff.settings_written).not.toContainKeys(tenantWithData.customSettings)
// Sample per-category skip:
const tenantWithRealItems = await createTenantWithRealItemsInCategory('beverages')
const r4 = await service.apply(tenantWithRealItems.id, pkg)
expect(r4.diff.sample_items_inserted_categories).not.toContain('beverages')
expect(r4.diff.sample_items_skipped.some(sk => sk.category_path.includes('beverages'))).toBe(true)
```

**S7 — Sample Isolation**
```typescript
// platformOnly is DERIVED (no POS mapping row) — assert the derivation:
const samples = await prisma.inventory_items.findMany({ where: { source: 'TEMPLATE_DEMO' } })
const sampleIds = samples.map(i => i.id)
const mappings = await prisma.clover_item_mappings_list.findMany({ where: { rvp_item_id: { in: sampleIds } } })
expect(mappings).toHaveLength(0)
samples.forEach(i => {
  expect(i.track_inventory).toBe(false)
  expect(i.availability).toBe('in_stock')
})
// Not in sync-eligible queries (sync keys off the mapping table):
const syncItems = await SyncService.getSyncEligibleItems(tenantId)
expect(syncItems.filter(i => i.source === 'TEMPLATE_DEMO')).toHaveLength(0)
// Replace operation:
await prisma.inventory_items.deleteMany({ where: { tenant_id: tenantId, source: 'TEMPLATE_DEMO' } })
const remaining = await prisma.inventory_items.findMany({ where: { tenant_id: tenantId, source: 'TEMPLATE_DEMO' } })
expect(remaining).toHaveLength(0)
// Verify non-demo items untouched:
const realItems = await prisma.inventory_items.findMany({ where: { tenant_id: tenantId, source: { not: 'TEMPLATE_DEMO' } } })
expect(realItems.length).toBe(originalRealCount)
```

**S8 — Freeze Integrity**
```typescript
// Read manifest.json
// For each package where status === 'approved':
const file = fs.readFileSync(`shared/package-templates/${pkg}/v${version}.json`)
const computed = sha256(JSON.stringify(JSON.parse(file), Object.keys(JSON.parse(file)).sort()))
expect(computed).toBe(manifest.packages[pkg].versions[version])
```

**S10 — Golden-Tenant Round-Trip** (staging-only; needs two real-shaped tenants)
```typescript
// Arrange: a "golden" tenant — operator-curated, the converged-on
// configuration for its package (real capability grants, tuned settings,
// healthy catalog)
const golden = await loadGoldenTenant('tnt_golden_get_nearby')

// Act 1 — capture: produce the draft artifact
const draft = await TenantPackageTemplateService.captureAsDraft(golden.id, 'get_nearby')

// Assert capture fidelity — the artifact is a faithful encoding:
expect(draft.capabilities.grants).toEqual(golden.templateRelevantKeys)   // billing-coupled keys excluded per §2.2
expect(draft.settings).toEqual(golden.settingsBundle)                   // "<table>.<column>" map
expect(draft.sample_catalog.items.length).toBeGreaterThan(0)            // sanitized → TEMPLATE_DEMO-shaped

// Draft artifacts are env-gated: applicable on local/stg for validation,
// NEVER on prd (only 'approved' + 'superseded' apply there — freeze intact)
const seedTenant = await createSeedTenantShaped()  // directory_presence, claimed-path state

// Act 2 — apply through the REAL claim pipeline (Path E motion):
// claim accept → rung pick → trial + template, one motion
const claimResult = await runClaimPipeline(seedTenant, { rungTierKey: 'discovery' })

// Assert — the claimed tenant resolves to the golden configuration:
const effective = await EffectiveCapabilityResolver.resolve(seedTenant.id)
expect(effective.enabledKeys).toContainAll(draft.capabilities.grants)
expect(seedTenant.subscription_tier).toBe('trial_discovery')            // D8 trial entry
const ledgerRow = await prisma.tenant_template_applications.findFirst({
  where: { tenant_id: seedTenant.id, package_key: 'get_nearby' }
})
expect(ledgerRow.source).toBe('rung_selection')
expect(ledgerRow.diff.tier_changed).toEqual({ from: 'directory_presence', to: 'trial_discovery' })
// Sample catalog landed and is labeled/ring-fenced:
const samples = await prisma.inventory_items.findMany({
  where: { tenant_id: seedTenant.id, source: 'TEMPLATE_DEMO' }
})
expect(samples.length).toBe(draft.sample_catalog.items.length)
```

**S9 — Package Truth Alignment**
```typescript
// Input: template JSON, PUBLIC_PACKAGES (public-pricing.ts), PUBLIC_FEATURES, CAPABILITY_MATRIX, PACKAGE_SLOT_COUNTS
// For each feature bullet in PUBLIC_FEATURES[packageKey]:
//   If bullet implies a capability grant → expect template grants it (or it's in tier bag)
//   If bullet says "add-on" → expect CAPABILITY_MATRIX cell === 'addon'
// Slot counts:
expect(PACKAGE_SLOT_COUNTS[packageKey]).toBe(template.tier.tier_key ? tierContract.sku_ceilings[template.tier.tier_key] : 5)
// Capability matrix cells:
CAPABILITY_MATRIX.forEach(row => {
  const cell = row.cells[packageKey]
  if (cell === 'yes') expect(template.grantsTierOrAddon(row.label)).toBe(true)
  if (cell === 'addon') expect(template.grantsAsAddon(row.label)).toBe(true)
})
```

### 5.3 Smoke test execution plan (post-implementation)

The S1–S9 gates above define *what* each test proves. This section defines *when and where* they run, so the path from "code merged" to "template live" is a checklist, not a judgment call.

#### Test rings

| Ring | Environment | Gates | When |
|---|---|---|---|
| **R0 — Static/CI** | vitest in `apps/api/src/services/__tests__/package-templates/` | S1, S2, S3, S8, S9 | Every PR touching `shared/package-templates/` or template code. These need no DB — fixture + witness JSON + template artifacts only. A failed ring-0 gate blocks merge, full stop. |
| **R1 — Local E2E** | Dev DB (`doppler run --config local`) | S4, S5, S6, S7 | Pre-merge on feature branches; throwaway tenants created and deleted in-test. |
| **R2 — Staging E2E** | stg (the workshop per AGENTS.md doctrine — dress everything on stg before prd sees it) | S4–S7 against real staging data + the full path matrix A–E + **S10 golden-tenant round-trip** (the flagship: capture a curated tenant → apply to a seed through the real claim pipeline) | After Phase-1 merge to `staging`, before any template is marked `approved` for publish. Includes a **dry-run sweep**: `dryRun` against a sample of real staging tenants (esp. claimed-seed-shaped ones) to eyeball diffs before any writes. |
| **R3 — Canary** | prd, exactly one operator-selected tenant | S5 result inspection + cockpit verification | First real application post-publish. Operator applies `get_nearby` via Path C to one designated tenant, then verifies: capability resolution, settings, sample items, ledger row, dashboard rendering. |
| **R4 — Soak** | prd, 48–72h post-canary | Watch: error log volume (`application_error_log` — the spam incident tooling exists: `db-rescue.cjs report`), support tickets, POS sync behavior on the canary tenant | Before announcing the path or enabling Path D automation on prd. |

#### Promotion rule — what "approved" means operationally

A template version may be marked `approved` in `manifest.json` only when:

1. R0 gates green in CI for that artifact;
2. R1+R2 E2E green on stg for that artifact;
3. The dry-run sweep produced no unexpected diffs;
4. Human PR sign-off recorded (`approved_by`).

The hash-pin (S8) makes this tamper-evident: an approved artifact that changes fails CI regardless of how it changed.

#### Phase-exit criteria

| Phase | Exit requires |
|---|---|
| Phase 1 | `get_nearby` v1 approved → published; R3 canary clean; R4 soak quiet; Path A + Path D firing correctly on stg (ledger rows present with correct `source`) |
| Phase 2 | All package templates approved; Path E verified end-to-end on stg (claim → rung pick → trial + template → configured dashboard); `/place/about` copy gate (§6.4) signed; GrowthTip rebuild (§10.7) done so the rendered ladder = the templated ladder |
| Phase 3 | Category variant templates pass the same ring pipeline; cohort analytics emitting (time-to-first-real-product measurable) |

#### Regression triggers (post-launch watch)

- Any `application_error_log` signature containing `template` / `package_template` — investigate before next publish.
- POS sync touching or deleting `source = 'TEMPLATE_DEMO'` rows → S7 regression; halt template writes, fix sync filter.
- Witness refresh (re-dump `tier-contract-db-witness.json`) turning S4 red on an approved template → tier bag drifted under a frozen template; that is a contract decision, not a template edit — resolve in the fixture first.
- `tfp_source_check` violations in logs → enum-sync miss; writers emitting a `source` the CHECK doesn't know.

---

## 6. Sample catalog design

### 6.1 Purpose

Minute-one rendering. A merchant who connects nothing yet still sees a storefront/directory page that looks like a real business — demonstrating value before the first POS sync or manual entry, and giving the "replace samples with your inventory" moment a visible target.

### 6.2 Rules

- **Category-appropriate but generic** — v1 ships one neutral retail sample set per package; category variants are §7.3.
- **Clearly labeled in product UI** as samples (badge), never presented as evidence on public surfaces — consistent with the narrative spec's rule that illustrative shelves must be labeled illustrative.
- **Platform-hosted generic imagery** via `image_url` (`/images/template/…` convention) — no hotlinks, no licensing exposure.
- **`track_inventory: false` + `availability: 'in_stock'`** — the `stock` column is `NOT NULL` so untracked is expressed via the flag; samples never participate in stock sync and always render purchasable-looking. (`price: 0`/`price_cents: 0` renders them free — deliberate: a sample that looks buyable is fine, a sample that looks out-of-stock is not.)
- **Replace affordance** — the dashboard offers "Replace sample catalog" (delete all `TEMPLATE_DEMO` rows) and per-item replacement. When a POS sync first lands real items, the platform *suggests* sample removal but never auto-deletes (the merchant may have edited samples into real products — editing a sample converts its `source` to the merchant-edit value and it becomes real, owned data).
- **Sample items count toward SKU ceilings** — they occupy real slots, which is honest (the merchant sees the ceiling mechanics) and is why S3 headroom matters.

### 6.3 The Clover precedent, applied deliberately

`CLOVER_DEMO` proved both halves of the design: the stamping mechanism works, and uncontrolled demo data is a support incident. The differences here: samples are (a) explicitly visible to the merchant as samples, (b) applied once at a chosen moment, never silently, (c) covered by S6/S7 tests, and (d) never written by any sync path — user-initiated template application is the only writer.

### 6.4 Narrative alignment — `/place/about` copy review (required before Phase 2 ships)

Templates change what a merchant should *expect* at the claim moment, and `/place/about` is the canonical pre-claim system story — the surface that sets those expectations. Today its promise chain is claim → connect → live, where "connect" is framed as work the merchant does from scratch. Once templating is in the pipeline, that framing undersells reality and mis-sets expectations in both directions:

- **Under-promise:** a claimed merchant picking a package doesn't start empty — the storefront/directory presence arrives preconfigured with the package's optimal setup and a labeled sample catalog. "Your store starts assembled, not blank" is a genuinely different expectation than "connect your inventory" as a cold start, and it is a conversion-relevant accelerant: the claim screen can honestly say the heavy lifting is already done.
- **Over-promise risk:** the same copy must not imply the sample catalog *is* their inventory, or that connecting POS/CSV is optional cleanup rather than the core loop. The Found → Claimed → **Connected** → Visible chain still gates on real inventory; samples are scaffolding, labeled as such, and the connective line ("Every paid package starts with connecting your inventory") remains true.

**Required review** (Phase 2 gate, alongside the Path E automation landing): sweep `PlaceAboutClient` and the claim success screen copy so that —

1. the post-claim expectation names the assembled-start explicitly ("your package arrives configured — sample products show you how it looks before your real catalog is connected" — final wording through the `NARRATIVE_COPY_APPROVAL_MATRIX` per pivot D7, not written ad hoc here);
2. sample/illustrative labeling language matches whatever the template actually renders (the narrative spec's rule that illustrative shelves must be labeled illustrative applies to product copy describing them, not just the shelf itself);
3. the connect ladder stays the causal spine — templates compress the timeline, they do not remove the Connected stage;
4. banned-phrase lint stays green (the sweep touches files already in the lint's scope list).

This review is cheap precisely because the templates are frozen: copy can make hard promises about day-one state because S1–S9 make that state a tested invariant. That is the accelerant the copy should cash in.

---

## 7. Admin control cockpit

Templates create a fleet-management question the platform has never had to answer: *which tenants are running which configuration, stamped when, by whom, and how far have they drifted since?* The cockpit is the operator surface over `tenant_template_applications` and friends. It lives in the admin settings area (`/settings/admin/package-templates`) and has four views.

### 7.1 Fleet ledger — who got what, when

The primary table: one row per application event.

| Column | Source |
|---|---|
| Tenant (name/slug, linked to tenant detail) | `tenant_template_applications.tenant_id` |
| Package + version | `package_key`, `version` |
| Applied at / applied by | `applied_at`, `applied_by` |
| Source | `signup` / `claim` / `operator` / `subscription_activation` / `rung_selection` — filterable; the automatic cohorts (Paths D/E) are the acceleration-metric populations |
| Items written / skipped | rollup of the stored `diff` jsonb (fill-in semantics means the diff is the truth, not the template) |
| Sample catalog status | live count of remaining `TEMPLATE_DEMO` items for the tenant — see 7.3 |

Filters: package, version, source, date range, "never templated" (anti-join — see 7.2). This is a data table, not a dashboard toy — operators answering "what did this merchant start with?" during support is the primary use.

### 7.2 Coverage view — the acceleration target list

Inverted view: active tenants with **no** template application, segmented by tier. This is the operational answer to "who would benefit most" — headed by the ~177 `directory_presence` population, then bare-config paid tenants. Each row carries a one-click **dry-run** (the Path C diff preview) so the operator can see exactly what applying the package template would write before committing. Bulk operations are deliberately absent in v1 — templating is a per-merchant decision, and the dry-run gate is the safety culture.

### 7.3 Activation signals — did the template work

Per-tenant engagement derivatives, computable from existing data:

- **Sample replacement rate** — `TEMPLATE_DEMO` items remaining vs originally inserted. Full replacement = the merchant connected or built a real catalog; zero replacement after N days = onboarding stall, outreach trigger.
- **Time-to-first-real-product** — first non-demo item creation timestamp minus application timestamp. This is the cohort metric Phase 3 analytics formalizes; the cockpit exposes it per-tenant immediately because the data is free.
- **Divergence summary** — count of template-written settings the tenant has since changed. Divergence is *expected and healthy* (copy-not-reference), but a support agent reading "merchant changed 14 of 18 template settings" knows they're talking to a power user, not a confused one.

### 7.4 Version distribution — fleet staleness

When template v4 ships, tenants onboarded under v2 do not change (copy-not-reference) — but the operator needs to know the distribution. Per package: count of tenant applications by version, with the superseded populations highlighted. Re-application of the current version to a stale tenant is a legitimate operator action (fill-in semantics make it safe — it only writes what the tenant hasn't customized), offered per-tenant with dry-run, never as a bulk silent sweep.

### 7.5 Launch Pack fulfillment console

D3's Launch Pack ($299 "we set up your store") and Managed+ are fulfillment-tracked informally today (the pivot audit found no fulfillment-status machine — delivery is tracked in CRM/outreach). The cockpit does not solve fulfillment tracking generally, but for the template-shaped portion of the deliverable it provides objective evidence: the application ledger row *is* the delivery record for the configuration component, timestamped and diffed. When a fulfillment machine lands, `tenant_template_applications.id` is the natural linkage key.

### 7.6 Guardrails

- Cockpit is read-mostly. The only write actions are dry-run (no-op) and apply-with-confirmation, both going through `TenantPackageTemplateService` — never direct table writes.
- Every cockpit-initiated application writes its ledger row with `source='operator'` and `applied_by` = the admin user, indistinguishable in kind from Path C — because it *is* Path C, just surfaced fleet-wide.
- The cockpit never exposes template *content* editing. Content changes are repo artifacts through the draft → smoke → approve pipeline (§4). Admin UI that edits templates directly would bypass the freeze and the smoke gate — explicitly out of scope.

---

## 8. Phasing

### Phase 1 — foundation + one package (proof vertical)

- Repo artifact layout + manifest + hash-pin test (S8)
- `tenant_package_templates` schema migration + publish script
- `TenantPackageTemplateService` (resolve current, apply with fill-in semantics, dry-run diff)
- Full smoke suite S1–S7 framework
- **One template:** `get_nearby` v1 — the mid-ladder package with a catalog but no commerce complexity; seed it EITHER hand-authored OR via `captureAsDraft` on a golden tenant (§2.3) — capture lands in Phase 1 because the S10 round-trip is the proof
- Signup path wiring (Path A) + **subscription-activation automation (Path D)** — the hook is small and the proof vertical should exercise an automatic path from day one, since that's where the fleet value concentrates

### Phase 2 — ladder completion + claim acceleration

- `get_found`, `get_seen`, `get_sales`, `get_scale` templates
- Post-claim application surface (Path B) + operator dry-run UI (Path C) + **rung-selection automation (Path E)** — the claim-success upgrade transaction applies the template as one motion
- **`/place/about` copy review gate (§6.4)** — expectation-setting sweep ships with or before Path E
- "Replace sample catalog" merchant affordance + sample-editing conversion semantics
- `get_established` template (no catalog; validates the additive-grant model against D5's locked capability set)

### Phase 3 — multiplication

- Category variants: template = (package × category) — restaurant / retail / services sample catalogs and module configs. Variant resolution: category-specific template where one exists, base package template otherwise.
- Analytics: `applied_template` cohort conversion tracking (does templated onboarding measurably accelerate time-to-first-real-product / upgrade).
- `talk_to_us` operator-assisted template — shipped v1 (approved, config-only, Path C on organization/enterprise tenants).

### Related migration-alignment debt (flagged during the pivot fit review, 2026-12-17)

The triad → package-ladder rename sweep shipped with this spec's review (identifiers, wire field `mode`→`surfaceKey`, validation bug fix, trial-enum alignment), but one item is **logic debt, not naming debt** and needs its own product decision before templates lean on it:

- **`GrowthTipService` / `apps/web/src/lib/growth-tips/tipEngine.ts` still encode the retired "Entry Presence + Commerce dual triads" growth path** from `PLATFORM_STRATEGY_V3`, with `presence` / `commitment` in their tier-progression lists. Post-pivot those tiers are `inactive_legacy` — any growth tip or next-step nudge that routes a merchant toward them is steering into a dead rung. The correct fix is a product decision (what *is* the canonical growth path now — **Get Found → Nearby → Seen → Sales → Scale** with the connect ladder as the activation spine), then a rebuild of the progression lists, not a sweep. Interacts with this spec directly: Paths D/E automate template application on exactly these upgrade motions, so the growth-path engine and the template system must agree on what the ladder *is* — otherwise the platform nudges merchants toward one ladder while templating them onto another. **Decision: canonical ladder is Get Found → Nearby → Seen → Sales → Scale.** Rebuild `GrowthTipService` / `tipEngine.ts` before Phase 2. Add S9-adjacent smoke assertion: template's assumed upgrade path = platform's rendered growth path.

### Internal consistency fixes (applied to this spec)

| Issue | Fix Applied |
|---|---|
| **S3 references `tier_limits` but fixture has `sku_ceilings`** | S3 contract updated: fallback for tiers absent from `sku_ceilings` is `subscription_tiers_list.max_skus` read via the DB witness — `tier_limits` is not a fixture field. |
| **`get_established` has `tierKey: null` in public-pricing.ts** | Template anatomy §2: `tier.tier_key` can be `null` for non-tier packages. Fill-in algorithm §3.8 handles `null` → no tier change. Path A/D/E: `get_established` never triggers tier upgrade. |
| **Get Found (directory_presence) SKU ceiling = 5 but samples would consume it** | Decision §10.3: `get_found` template = config-only (no sample catalog). S3 headroom gate: 0 items ≤ 5 * 0.8 = 4 ✓. |
| **Trial entry mode inconsistency across paths** | Decision §10.1: Self-serve (A) = `trial_<base>`; Operator (C) = direct; Auto (D/E) = `trial_<base>` per D8. |
| **Sample default inconsistency** | Decision §10.2: Manual (A/B/C) = opt-in; Auto (D/E) = default-on. |
| **Growth path misalignment** | Decision §10.7: Canonical ladder = Get Found → Nearby → Seen → Sales → Scale. Rebuild `GrowthTipService` / `tipEngine.ts` before Phase 2. |
| **SKU ceiling enforcement vs S3 headroom** | Decision §10.6: Phase 1 = UI only (render badges). S3 validates sample count ≤ ceiling * 0.8. Enforcement is separate backlogged work. |
| **Template `tier.trial` meaning** | Clarified: `trial: true` means "enter as `trial_<base>` per D8" — not "template includes trial". Template itself is tier-agnostic; application path decides trial vs direct. |

### Explicitly out of scope

- **Live inheritance** — template edits never propagate to existing tenants. Re-application is an explicit operator/merchant action.
- **Template marketplace / merchant-authored templates** — platform-curated only.
- **Unreviewed tenant cloning** — `captureAsDraft` (§2.3) snapshots a tenant's *configuration* into a draft artifact, but the draft enters the same draft → smoke → approve pipeline as hand-authored work; nothing skips the gate, and drafts are env-gated (local/stg only, never prd-applicable). Direct tenant→tenant cloning that bypasses the artifact + freeze machinery remains out of scope.

---

## 9. Schema sketch (for the migration author)

```sql
tenant_package_templates (
  id text pk,
  package_key text not null,           -- get_found | get_established | …
  created_at, updated_at
)

tenant_package_template_versions (
  id text pk,
  template_id text fk,
  package_key text not null,
  version int not null,
  status text not null,                -- draft|approved|superseded|retired
  content jsonb not null,              -- the full template document
  sha256 text not null,
  approved_at timestamptz, approved_by text,
  unique (package_key, version)
)
-- one partial unique index enforcing single `current` approved version per package

tenant_template_applications (
  id text pk,
  tenant_id text fk,
  package_key text, version int,
  source text,                         -- signup|claim|operator|subscription_activation|rung_selection
  applied_by text,                     -- user or operator id
  diff jsonb,                          -- what was actually written (fill-in means ≠ template)
  applied_at timestamptz
)
```

`items.source` gains `'TEMPLATE_DEMO'` — check the `items_source` enum/CHECK constraint per the enum-sync discipline rule before writing the migration.

### 9.1 Required migrations (execution order)

**Migration A: `product_source` enum extension + `tfp_source_check` extension** (prerequisites)
```sql
-- inventory_items.source is a Prisma Postgres ENUM (product_source), not a
-- CHECK constraint — extend with ALTER TYPE (idempotent form):
ALTER TYPE product_source ADD VALUE IF NOT EXISTS 'TEMPLATE_DEMO';
-- then: doppler run --config <env> -- pnpm prisma db pull && pnpm prisma:generate

-- The CHECK-constrained column in this feature is the GRANT write path:
-- tenant_feature_purchases.source (tfp_source_check, migration 043) needs
-- 'template' — this IS the drop + re-add discipline case:
ALTER TABLE tenant_feature_purchases DROP CONSTRAINT tfp_source_check;
ALTER TABLE tenant_feature_purchases ADD CONSTRAINT tfp_source_check
  CHECK (source IN ('bsaas','promo','addon','comp','tier_overage','template'));
```

**Migration B: Template tables**
```sql
-- tenant_package_templates
-- ids are app-generated at publish time (lib/id-generator convention —
-- e.g. 'tpt_get_nearby', 'tptv_get_nearby_v2'); no DB-side default function exists
CREATE TABLE tenant_package_templates (
  id text PRIMARY KEY,
  package_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- tenant_package_template_versions
CREATE TABLE tenant_package_template_versions (
  id text PRIMARY KEY,
  template_id text NOT NULL REFERENCES tenant_package_templates(id),
  package_key text NOT NULL,
  version int NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','approved','superseded','retired')),
  content jsonb NOT NULL,
  sha256 text NOT NULL,
  approved_at timestamptz,
  approved_by text,
  UNIQUE (package_key, version)
);

-- Partial unique index: one current approved version per package
CREATE UNIQUE INDEX uq_tptv_current_approved 
  ON tenant_package_template_versions (package_key) 
  WHERE status = 'approved';

-- tenant_template_applications (ledger)
CREATE TABLE tenant_template_applications (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id),
  package_key text NOT NULL,
  version int NOT NULL,
  source text NOT NULL CHECK (source IN ('signup','claim','operator','subscription_activation','rung_selection')),
  applied_by text,  -- user_id or operator_id
  diff jsonb NOT NULL DEFAULT '{}',
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_tapp_tenant ON tenant_template_applications(tenant_id);
CREATE INDEX idx_tapp_package ON tenant_template_applications(package_key);
CREATE INDEX idx_tapp_source ON tenant_template_applications(source);
```

**Migration C: Trigger for `updated_at` on template tables**
```sql
-- Reuse shared update_updated_at_column() function
CREATE TRIGGER trg_tpt_updated_at BEFORE UPDATE ON tenant_package_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_tptv_updated_at BEFORE UPDATE ON tenant_package_template_versions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
```

### 9.2 Enum-sync discipline reminder

Per AGENTS.md enum-sync discipline — this feature has **both** mechanisms, verify each:

- `inventory_items.source` is a **Prisma Postgres enum** (`product_source`): extend via `ALTER TYPE … ADD VALUE IF NOT EXISTS`, then `db pull` + `generate`. Existing values: `MANUAL`, `BARCODE_SCAN`, `BULK_UPLOAD`, `API_IMPORT`, `QUICK_START_WIZARD`, `CLOVER_DEMO`.
- `tenant_feature_purchases.source` is a **CHECK constraint** (`tfp_source_check`): drop + re-add with the full value set including `'template'`, or grant inserts fail `23514 check constraint violated`.

Add a constraint-parity test that parses the effective value sets and asserts every `source` value a writer can emit (`TEMPLATE_DEMO`, `template`, `signup`, …) is a member.

---

## 10. Open decisions for operator — **RESOLVED WITH RECOMMENDATIONS**

| # | Question | Recommendation | Rationale |
|---|---|---|---|
| 1 | **Trial entry mode** | **Always `trial_<base>` for self-serve signup (Path A). Direct tier for operator-applied (Path C).** | Matches D8 "14-day no-card trial" and pivot 0.5.1/0.5.2. Self-serve merchants must experience trial UX; operator-applied is intentional configuration, not a trial. `SubscriptionBillingService` trial setup already uses `trial_<base>` keys. |
| 2 | **Sample catalog default** | **Opt-in for manual paths (A, B, C). Default-on for automatic paths (D, E).** | Clover lesson: surprise data causes support incidents. Manual paths = merchant chooses → explicit consent. Automatic paths = package choice IS the consent signal (the rung picker shows the package). Sample badge + "Replace sample catalog" must be prominent on first dashboard view regardless. |
| 3 | **Get Found samples** | **Config-only template (no sample catalog).** | 5-slot ceiling = claim incentive inventory. Samples would consume all free slots, leaving no room for merchant's real products. `get_found` template = capabilities + settings only. S3 headroom gate enforces this (0 items ≤ 5 * 0.8 = 4). |
| 4 | **Category variant priority** | **Retail → Services → Restaurant** | Retail is the core vertical (largest TAM, most seeded data). Services next (growing). Restaurant last (specialized menu/catalog needs). Phase 3 multiplier: template = (package × category). |
| 5 | **Snapshot-to-draft tool** | **Phase 3: build operator convenience, output enters draft pipeline.** | Hand-authored templates ensure quality. Snapshot tool accelerates variant creation but output must pass smoke gates (S1–S9). No bypass. |
| 6 | **SKU ceiling enforcement timing** | **Phase 1: UI only (render "5 product slots" badge). Enforcement backlogged.** | Per pivot 0.5.3 and AGENTS.md "packaging-truth-first precedent". Zero of 177 free tenants currently exceed 5 → safe to pin ceiling without grandfathering. S3 gate validates sample count ≤ ceiling * 0.8; enforcement is separate. |
| 7 | **Growth path alignment** | **Canonical ladder: Get Found → Nearby → Seen → Sales → Scale. Connect ladder as activation spine.** | Paths D/E automate template application on these exact upgrade motions. `GrowthTipService.tipEngine.ts` must be rebuilt to match before Phase 2. Add S9-adjacent assertion: template's assumed upgrade path = platform's rendered growth path. |

### 10.1 Decisions requiring operator sign-off (before Phase 2)

| # | Decision | Why it blocks Phase 2 |
|---|---|---|
| 1 | **Growth path rebuild** | Paths D/E fire template application on upgrade → if growth tips steer to demoted tiers, platform nudges one ladder while templating another |
| 2 | **`/place/about` copy review (§6.4)** | Gate for Path E (package rung selection at claim) — claim success screen must reflect "store starts assembled" |
| 3 | **Sample badge/Replace UX design** | Merchant-facing affordance for "Replace sample catalog" — must be unmistakable on first dashboard view |

