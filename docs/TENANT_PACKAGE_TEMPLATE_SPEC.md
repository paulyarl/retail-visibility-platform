# Tenant Package Template Spec

**Status:** Draft — requires operator approval before implementation
**Drafted:** 2026-12-17
**Depends on:** Merchant Communication Pivot (`MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md`, locked decisions D1–D10), tier contract fixture (`shared/tier-contract.json`), seed/claim operational model (`directory-presence-seed-claim` skill)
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
| `get_found` | `directory_presence` | $0 | Free gateway. 5 product slots — the sample catalog must fit inside the claim-incentive ceiling |
| `get_established` | `directory_presence` + Established grants | $249 one-time | Product-free storefront design set. **No sample catalog** — the package has no catalog keys; sample items would violate the package truth |
| `get_nearby` | `discovery` | $29/mo | 75 SKU ceiling; sample catalog ~8–12 items |
| `get_seen` | `storefront` | $49/mo | 200 SKU ceiling; larger sample catalog, storefront layout preconfigured |
| `get_sales` | `omnichannel` | $149/mo | Commerce-enabled template — deposit/full-payment mode defaults, QR ordering config |
| `get_scale` | `professional` | $199/mo | Full keys incl. `storefront_domains_flexible`, GBP review management, social posting |
| `talk_to_us` | `organization` / `enterprise` | unpublished | Deferred — sales-assisted onboarding is human-driven; a template here is Phase 3+ |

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
    "sha256": "…"                  // hash of canonical content, pinned — see §4
  },
  "tier": {
    "tier_key": "discovery",
    "trial": true                  // enter as trial_<base> per D8, or direct
  },
  "capabilities": {
    // ADDITIVE keys only — what the template configures beyond the tier bag.
    // Never subtractive: a template may not veto keys the tier grants.
    "grants": ["design_layouts_pack…"],
    "module_config": {
      // Per-module selection where the module carries mutually exclusive
      // or optimal-choice keys (e.g. which storefront layout, which
      // fulfillment modes). Must resolve against capability_modules.
    }
  },
  "settings": {
    // Tenant settings bundle: storefront layout choice, hours format,
    // directory entry chrome, notification defaults — the converged-on
    // configuration operators currently hand-apply.
  },
  "sample_catalog": {
    "source_stamp": "TEMPLATE_DEMO",
    "items": [
      {
        "name": "…", "price": 0, "category": "…",
        "description": "…", "image_key": "…",   // platform-hosted generic imagery
        "stock": null                            // null = untracked, never POS-mapped
      }
    ]
  }
}
```

### 2.1 Hard rules

1. **Additive only.** A template never removes, vetoes, or disables anything the tier bag grants. If the right configuration requires removing a tier key, the tier bag is wrong — fix the contract, not the template. Enforced by smoke test S2.
2. **No secrets, no accounts.** Templates never carry payment-gateway credentials, POS tokens, or anything tenant-specific. Stripe Connect / Clover remain per-tenant connect flows.
3. **SKU-ceiling fit.** `sample_catalog.items.length` plus headroom guidance must fit the tier's `sku_ceilings` / `max_skus`. A Get Nearby template shipping 40 sample items would consume half the merchant's ceiling — the smoke test fails it.
4. **Provenance-stamped samples.** Every sample item inserts with `source = 'TEMPLATE_DEMO'` (new enum value alongside `API_IMPORT` / `CLOVER_DEMO`). This is what makes "Replace sample catalog" a one-query operation (`DELETE WHERE tenant_id = ? AND source = 'TEMPLATE_DEMO'`) and keeps the demo/real boundary crisp per the Clover lesson: demo rows must never silently mix with real inventory.
5. **Sample items are never POS-mappable.** They carry no external IDs and the sync paths (which key off `clover_item_mappings_list` / equivalent) structurally ignore them — same protection `platformOnly` items already enjoy.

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

### 3.5 Path E — triad selection at claim (automatic)

The claim accept response already embeds the Entry Presence upgrade preview, and the success screen renders the three peer modes — post-pivot realigned to the package model. **A triad pick is a package-intent declaration made at the moment of maximum merchant engagement.** When the claimant selects a mode, the upgrade transaction and the template application are one motion: trial of the chosen tier (D8) plus the package template, applied before they ever see the dashboard empty.

This is the deepest version of the claimed-seed unlock: the merchant goes from "claimed a listing" to "has a configured, sample-populated storefront/directory presence" in the claim flow itself, with zero operator involvement and zero empty-state screens.

Same guardrails as Path D. Sample insertion is justified here without an extra opt-in step — the merchant explicitly chose the package and the samples are visibly labeled as samples — but the open decision in §10.2 governs.

### 3.6 Copy-not-reference, universally

All paths — manual or automatic — copy template content onto the tenant at application time. Tenants never hold a live reference to the template — post-application divergence is expected and fine, and template v4 landing never silently reconfigures existing tenants. Every application writes a `tenant_template_applications` ledger row recording `package_key`, `version`, `source` (`signup` / `claim` / `operator` / `subscription_activation` / `triad_selection`), `applied_by` where applicable, and the actual `diff` written — fill-in semantics mean the diff, not the template, is the truth of what happened.

---

## 4. Versioning and the freeze

### 4.1 Storage model — repo is truth, DB is witness

Templates follow the tier-contract pattern exactly:

- **Source of truth:** versioned JSON artifacts in the repo — `shared/package-templates/<package_key>/v<N>.json`. Reviewable in PRs, diffable, impossible to hot-edit in production.
- **DB materialization:** a publish step (same motion as the contract witness dump, inverted) upserts approved versions into `tenant_package_templates` / `tenant_package_template_versions` so the API can apply them at runtime without a deploy-time file read. The DB is a witness of the repo artifact, never an independent edit surface. Publish is idempotent (insert-if-absent keyed on `(package_key, version)` — immutability means updates are impossible by construction).

### 4.2 Freeze mechanics

- `draft` versions are editable freely (in the repo, on a branch).
- Promotion to `approved` happens through PR review — the human approval gate — plus the smoke gate (§5) passing in CI.
- Once approved, the version's content hash is pinned in a manifest (`shared/package-templates/manifest.json` mapping `package_key → { current: vN, versions: { vN: sha256 } }`). A contract-style test recomputes hashes and **fails CI if any approved version's content changed**. Editing a frozen template is therefore impossible without the failure being loud.
- Changes ship as `v<N+1>` in draft. Promotion flips `current`; the old version becomes `superseded` but remains immutable and applicable (e.g. for diagnosing a tenant configured under it).
- `retired` versions may no longer be applied to new tenants but remain readable.

### 4.3 Why hash-pinning instead of trusting process

The pivot truth-sweep found at least six places where marketing copy had silently diverged from capability truth — with good intentions everywhere. The same will happen to templates if a "frozen" template can be edited with enough motivation. Hash-pinning makes freeze violation a CI failure, not a discipline problem.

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

S4 and S9 are the direct institutional answer to the pivot's drift problem: the template system is where capability truth, marketing copy, and the merchant's day-one reality are forced to agree by test rather than by vigilance.

### 5.1 Stability meaning

"Stability" here means: **a merchant onboarded through any path, on any day, receives exactly the frozen, verified configuration** — and any regression in the platform (a tier bag change, a capability rename, a SKU ceiling adjustment, a sync-path change) that would break the template's promises fails CI before it ships. The template suite is a regression net for the entire onboarding surface.

---

## 6. Sample catalog design

### 6.1 Purpose

Minute-one rendering. A merchant who connects nothing yet still sees a storefront/directory page that looks like a real business — demonstrating value before the first POS sync or manual entry, and giving the "replace samples with your inventory" moment a visible target.

### 6.2 Rules

- **Category-appropriate but generic** — v1 ships one neutral retail sample set per package; category variants are §7.3.
- **Clearly labeled in product UI** as samples (badge), never presented as evidence on public surfaces — consistent with the narrative spec's rule that illustrative shelves must be labeled illustrative.
- **Platform-hosted generic imagery** via `image_key` — no hotlinks, no licensing exposure.
- **`stock: null` untracked** — samples never participate in stock sync, never show false "in stock" signals.
- **Replace affordance** — the dashboard offers "Replace sample catalog" (delete all `TEMPLATE_DEMO` rows) and per-item replacement. When a POS sync first lands real items, the platform *suggests* sample removal but never auto-deletes (the merchant may have edited samples into real products — editing a sample converts its `source` to the merchant-edit value and it becomes real, owned data).
- **Sample items count toward SKU ceilings** — they occupy real slots, which is honest (the merchant sees the ceiling mechanics) and is why S3 headroom matters.

### 6.3 The Clover precedent, applied deliberately

`CLOVER_DEMO` proved both halves of the design: the stamping mechanism works, and uncontrolled demo data is a support incident. The differences here: samples are (a) explicitly visible to the merchant as samples, (b) applied once at a chosen moment, never silently, (c) covered by S6/S7 tests, and (d) never written by any sync path — user-initiated template application is the only writer.

### 6.4 Narrative alignment — `/place/about` copy review (required before Phase 2 ships)

Templates change what a merchant should *expect* at the claim moment, and `/place/about` is the canonical pre-claim system story — the surface that sets those expectations. Today its promise chain is claim → connect → live, where "connect" is framed as work the merchant does from scratch. Once templating is in the pipeline, that framing undersells reality and mis-sets expectations in both directions:

- **Under-promise:** a claimed merchant picking a package doesn't start empty — the storefront/directory presence arrives preconfigured with the package's optimal setup and a labeled sample catalog. "Your store starts assembled, not blank" is a genuinely different expectation than "connect your inventory" as a cold start, and it is a conversion-relevant accelerant: the claim screen can honestly say the heavy lifting is already done.
- **Over-promise risk:** the same copy must not imply the sample catalog *is* their inventory, or that connecting POS/CSV is optional cleanup rather than the core loop. The Found → Claimed → **Connected** → Visible chain still gates on real inventory; samples are scaffolding, labeled as such, and the connective line ("Every paid package starts with connecting your inventory") remains true.

**Required review** (Phase 2 gate, alongside the triad automation landing): sweep `PlaceAboutClient` and the claim success screen copy so that —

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
| Source | `signup` / `claim` / `operator` / `subscription_activation` / `triad_selection` — filterable; the automatic cohorts (Paths D/E) are the acceleration-metric populations |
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
- **One template:** `get_nearby` v1 — the mid-ladder package with a catalog but no commerce complexity
- Signup path wiring (Path A) + **subscription-activation automation (Path D)** — the hook is small and the proof vertical should exercise an automatic path from day one, since that's where the fleet value concentrates

### Phase 2 — ladder completion + claim acceleration

- `get_found`, `get_seen`, `get_sales`, `get_scale` templates
- Post-claim application surface (Path B) + operator dry-run UI (Path C) + **triad-selection automation (Path E)** — the claim-success upgrade transaction applies the template as one motion
- **`/place/about` copy review gate (§6.4)** — expectation-setting sweep ships with or before Path E
- "Replace sample catalog" merchant affordance + sample-editing conversion semantics
- `get_established` template (no catalog; validates the additive-grant model against D5's locked capability set)

### Phase 3 — multiplication

- Category variants: template = (package × category) — restaurant / retail / services sample catalogs and module configs. Variant resolution: category-specific template where one exists, base package template otherwise.
- Analytics: `applied_template` cohort conversion tracking (does templated onboarding measurably accelerate time-to-first-real-product / upgrade).
- `talk_to_us` operator-assisted template, if the sales motion wants it.

### Related migration-alignment debt (flagged during the pivot fit review, 2026-12-17)

The triad → package-ladder rename sweep shipped with this spec's review (identifiers, wire field `mode`→`surfaceKey`, validation bug fix, trial-enum alignment), but one item is **logic debt, not naming debt** and needs its own product decision before templates lean on it:

- **`GrowthTipService` / `apps/web/src/lib/growth-tips/tipEngine.ts` still encode the retired "Entry Presence + Commerce dual triads" growth path** from `PLATFORM_STRATEGY_V3`, with `presence` / `commitment` in their tier-progression lists. Post-pivot those tiers are `inactive_legacy` — any growth tip or next-step nudge that routes a merchant toward them is steering into a dead rung. The correct fix is a product decision (what *is* the canonical growth path now — presumably Get Found → Nearby → Seen → Sales → Scale with the connect ladder as the activation spine), then a rebuild of the progression lists, not a sweep. Interacts with this spec directly: Paths D/E automate template application on exactly these upgrade motions, so the growth-path engine and the template system must agree on what the ladder *is* — otherwise the platform nudges merchants toward one ladder while templating them onto another. **Recommendation: spec the growth-path realignment before Phase 2 ships**, and add the agreed ladder as an S9-adjacent smoke assertion (the template's assumed upgrade path must match the platform's rendered growth path).

### Explicitly out of scope

- **Live inheritance** — template edits never propagate to existing tenants. Re-application is an explicit operator/merchant action.
- **Template marketplace / merchant-authored templates** — platform-curated only.
- **Cross-tenant cloning of a real tenant** — templates are authored artifacts, not snapshots of production tenants. (A "snapshot this tenant to draft-template" operator tool is a possible Phase 3 convenience, but the output enters the same draft → smoke → approve pipeline; nothing skips the gate.)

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
  source text,                         -- signup|claim|operator|subscription_activation|triad_selection
  applied_by text,                     -- user or operator id
  diff jsonb,                          -- what was actually written (fill-in means ≠ template)
  applied_at timestamptz
)
```

`items.source` gains `'TEMPLATE_DEMO'` — check the `items_source` enum/CHECK constraint per the enum-sync discipline rule before writing the migration.

---

## 10. Open decisions for operator

| # | Question | Options |
|---|---|---|
| 1 | Trial entry mode | Template sets tenant directly on base tier vs enters `trial_<base>` per D8 regardless of how signup happened — recommend: always trial for self-serve, direct for operator-applied |
| 2 | Sample catalog default | Opt-in checkbox at onboarding vs opt-out — recommend opt-in for manual paths, per the Clover lesson about surprise data. For automatic paths (D/E) the package choice itself is the consent signal — the triad picker literally shows what the merchant is getting — so samples default on there; either way the sample badge + replace affordance must be unmistakable on first dashboard view |
| 3 | Get Found samples | 5-slot ceiling means samples consume the entire claim-incentive inventory — ship samples at all on free, or config-only template? |
| 4 | Category variant priority | Which vertical first (restaurant / retail / services) when Phase 3 lands |
| 5 | Snapshot-to-draft tool | Build the "snapshot this tenant" operator convenience in Phase 3, or keep templates hand-authored |
