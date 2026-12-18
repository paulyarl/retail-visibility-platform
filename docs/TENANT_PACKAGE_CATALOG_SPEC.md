# Tenant Package Catalog — Package Authoring as a Platform Operation

Status: implemented (migration 431). Parent specs:
`docs/TENANT_PACKAGE_TEMPLATE_SPEC.md` (artifacts/apply),
`docs/TENANT_PACKAGE_TEMPLATE_PLATFORM_REGISTRY_SPEC.md` (lifecycle/validation).

## 0. Problem statement

Adding or modifying a *package* today is a code change + migration + deploy:

- `PACKAGE_EXPECTED_TIER` (api `TenantPackageTemplateService`) binds
  `get_x → tier_key` — the S1 alignment gate refuses any key not in the map.
- `TIER_TO_PACKAGE` drives Path-D auto-apply on tier flips.
- `PUBLIC_TO_TEMPLATE` maps the public `?package=` wire vocabulary.
- `PKG_TO_PUBLIC` (`TemplateValidationService`) links a package to its
  public-pricing matrix column for S9.
- `tenant_package_templates` rows exist only as `{id, package_key}` shells
  stamped lazily by `createDraft`.

The registry already owns the *version lifecycle* (draft → in_review →
approved → publish). What it lacks is the *package catalog* — the record
that a package exists and what it binds to. This spec moves the catalog to
the DB, following the capability-management pattern
(`/settings/admin/capabilities` — tabbed cockpit + dialog CRUD over admin
routes, no deploys).

## 1. Scope

**In scope — platform operations (no deploy):**

- Create a package: `package_key`, display name, bound tier (or non-tier),
  scope, public vocab key, auto-apply flag.
- Modify catalog metadata: rename, retarget the bound tier, flip scope,
  publish/unpublish the public key, toggle auto-apply.
- Bind to **any existing tier** — including `inactive_legacy` keys
  (`commitment`, `ecommerce`). S1 emits its usual "not in
  tier_classes.active" *warning*, not an error; `trial:true` is legal when
  `trial_map.canonical` has the base (it covers `trial_ecommerce`).

**Out of scope — still contract/deploy work:**

- Creating a new *tier* (fixture-first: tier_order, classes, pricing,
  display names, inheritance edges, trial_map, then the DB migration —
  the get_deposits 428 path). The catalog binds to tiers that exist.
- Publishing a package to the *public ladder* (public-pricing.ts matrix
  row, FeaturesShowcase rungs, GATEWAY_PACKAGE_RUNGS copy). A package with
  no `public_key` stays unpublished — S9 degrades to its standard
  "no public-pricing row" warning, never an error.
- Category-variant sample content beyond what drafts already carry.

## 2. The catalog — `tenant_package_templates` grows teeth

Migration 431 adds catalog columns and seeds the ten known packages:

| column | type | meaning |
|--------|------|---------|
| `display_name` | text | "Get Commerce" — cockpit + future public copy |
| `expected_tier_key` | text, null | the S1 binding; NULL = non-tier package |
| `scope` | text `tenant`\|`organization` | org-scope writes land on the org hero (§2.4) |
| `public_key` | text, null | public vocab key (`?package=`, matrix column); NULL = unpublished |
| `auto_apply` | bool | participate in Path-D tier-flip auto-apply |
| `notes` | text | operator rationale |
| `created_by` / `updated_by` | text | audit |

The four code maps stay as the **committed baseline + offline fallback**
(same dual-read convention as `resolveCurrent` and `contractData`):

- `resolveExpectedTier(pkg)`: catalog row → `PACKAGE_EXPECTED_TIER`.
- `tierToPackage(baseTier)`: first catalog row with
  `expected_tier_key = tier AND auto_apply` → `TIER_TO_PACKAGE`.
- `resolveTemplatePackageKey(wireKey)`: catalog `public_key` lookup →
  `PUBLIC_TO_TEMPLATE`. Onboarding Path A awaits it; the sync
  `normalizeTemplatePackageKey` remains for hot paths/tests.
- `PKG_TO_PUBLIC`: catalog `public_key` → code map. Packages without a
  public key produce the existing "no public-pricing row" warning.

Baseline fidelity is pinned by the smoke suite — the code maps may not
drift from the seeded catalog rows (asserted both directions where a
public key exists).

## 3. Lifecycle interaction

- `createPackage` is an **operator write**, audited, four-eyes exempt (it's
  a pointer, not content — versions still ride draft→review→approve).
- `createDraft` keeps its `ON CONFLICT` upsert of the `tpt_` shell; a
  catalog-created package's row already carries metadata — the upsert must
  not null it out (`DO NOTHING`, not `DO UPDATE`).
- Validation reads the catalog at submit + approve: an operator retargeting
  `expected_tier_key` between draft and approve re-fails S1 loudly — same
  guarantee the code map gave, now live.
- A package with **no approved version** can't be applied
  (`resolveCurrent` → manifest fallback degrades to "package has no
  approved/bundled version" instead of "unknown package" when the catalog
  knows the key).

## 4. API

```
GET   /api/admin/package-templates/registry/packages          — catalog + lifecycle summary
GET   /api/admin/package-templates/registry/package-tiers     — tier select options (DB ∪ fixture, class-flagged)
POST  /api/admin/package-templates/registry/packages          — { display_name, package_key?, expected_tier_key, scope?, public_key?, auto_apply?, notes? }
PATCH /api/admin/package-templates/registry/packages/:key     — modify catalog metadata
```

Route-order note: `registry/packages*` must register before
`registry/:id` or `:id='packages'` shadows it.

`package_key` derives from `display_name` when omitted:
`Get Commerce → get_commerce` (lowercase, non-alnum → `_`, ensure `get_`
prefix; the S1 shape regex already accepts `talk_to_us` separately —
operator-supplied keys may also use it).

`expected_tier_key` must exist in `subscription_tiers_list` **and** the
fixture `tier_order` — a tier outside the contract would fail every
draft's S1 anyway; refuse at the catalog edge with a clear error.

## 5. UI — cockpit Registry tab

`/settings/admin/package-templates` → Registry tab gains a package
catalog strip above the version matrix, mirroring the capability
management pattern (dialog CRUD, paginated table, inactive-tier badges):

- **New package** dialog: display name (auto-slug preview), tier select
  (all tiers; inactive flagged), scope, public key, auto-apply, notes.
  Submit → `POST registry/packages` → optionally jump straight to "new
  draft" seeded with `{tier: {tier_key, trial: true}}`.
- **Edit** on each catalog row → `PATCH`.
- The existing draft modal's `package_key` input becomes a select over
  catalog ∪ manifest keys.

## 6. Acceptance test — Get Commerce

The designed end-to-end proof:

1. Cockpit → New package: `Get Commerce`, tier `ecommerce` (inactive
   legacy — allowed), scope tenant, no public key.
2. Create v1 draft → `tier.tier_key = 'ecommerce'`, `trial: true`.
3. Validate → S1 clean (`ecommerce` ∈ tier_order; inactive → warning only).
4. Submit → approve (four-eyes per env switch) → publish → pointer live.
5. Dry-run apply on a storefront tenant → `tier_changed: storefront →
   trial_ecommerce`, grants diff computable.
6. `GET registry/packages` lists `get_commerce` with serving pointer.

No code touched between steps 1–6.

## 7. Failure modes preserved

- Retargeting `expected_tier_key` while drafts sit in review: next
  validate/approve re-fails S1 (baseline pins only *creation*-time facts).
- Catalog row deleted-by-accident: code map still serves the ten known
  packages; unknown keys degrade to the existing "not in the published
  package map" warning — never a crash.
- `public_key` set on a package with no matrix row: S9 warns (public
  publishing remains deploy work — §1).
