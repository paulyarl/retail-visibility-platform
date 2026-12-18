# Tenant Package Templates — Platform-Native Registry (Future State)

**Status:** Design draft — not yet scheduled
**Drafted:** 2026-12-19
**Last updated:** 2026-12-12 (cohesiveness patch post-migration 400)
**Extends:** `TENANT_PACKAGE_TEMPLATE_SPEC.md` (v1, implemented — migration 400 applied)
**Problem it solves:** v1's authoring-to-publish pipeline is **terminal-centric**: capture, promote (hash-pin), and publish require an operator to run repo scripts under Doppler (`publish-package-templates.cjs`, `doppler run --config prd -- node scripts/...`). That is correct for a founder-operator, but **wrong for an enterprise platform** where distributed operators follow SOPs entirely inside admin surfaces — **no repo checkout, no Doppler, no shell, no manual terminal commands**. This spec moves the template lifecycle into the platform: **the DB registry becomes the authoritative source for serving; the Registry tab becomes the only surface an operator needs. Zero terminal commands for any operator workflow.**

---

## 1. Design decision

### 1.1 The registry inverts

v1: repo artifacts (`shared/package-templates/`) are the source of truth; the DB (`tenant_package_template_versions`) is a downstream witness materialized by a publish script.

Future state: **the DB registry is authoritative for resolution.** Repo artifacts are demoted to two surviving roles:

1. **Bootstrap baseline** — a fresh environment seeds its registry from the bundled artifacts (what `publish-package-templates.cjs` does today, absorbed into boot/migration).
2. **Contract anchor** — the smoke suite keeps testing the bundled baseline so the *shape* of a valid template stays code-pinned (S1–S9 run unchanged against the repo layer).

Serving never reads the repo at runtime. `resolveCurrent` resolves the DB registry first (`status='approved'`), and falls back to the bundled artifact only when the registry has no row for the package (fresh env before seeding — the transition is therefore zero-downtime and reversible).

### 1.2 Why not "API commits to git" (or any repo-centric path)

An alternative keeps the repo authoritative and has the API write it via GitHub App (branch + PR). Rejected as the primary path:

- **Serving would still block on git merge + deploy** — a platform operator cannot ship a template fix during a merchant call.
- **Git writes create a second, weaker review channel** outside the platform's own audit model.
- **The schema already carries everything the registry needs** (`content` jsonb, `status`, `sha256`, one-approved-per-package index, `approved_by/at`) — migration 400 anticipated this state; v1 simply used it as a witness.

A **repo-sync export** (§9) survives as an optional nicety: periodically or on-demand emit the DB-current set as artifact files + manifest for repo commit, keeping the code snapshot honest — **never required for serving, never a blocker for an operator.**

**The terminal-command problem this spec eliminates:**
| v1 Operator Task | Terminal Command Required | Future Spec Path |
|------------------|---------------------------|------------------|
| Promote draft to approved | `git commit + push + PR review + merge` | Registry tab → "Approve" button (four-eyes enforced server-side) |
| Publish to stg/prd | `doppler run --config stg -- node scripts/publish-package-templates.cjs` | Registry tab → "Publish" button (confirm-with-hash modal) |
| Rollback bad publish | `doppler run --config prd -- node scripts/publish-package-templates.cjs` (with old version) | Registry tab → "Rollback" button (reason required) |
| Cross-env promote | Download bundle from stg → upload to prd via terminal | Registry tab → "Export" / "Import" (signed bundle, UI-only) |
| Capture golden tenant | `npx tsx scripts/capture-golden-tenant.ts` (local script) | Registry tab → "Capture" button → draft row in registry |

**Result:** Zero terminal commands for any operator workflow. All lifecycle transitions are UI-driven, audited, and enforce SOP controls (four-eyes, confirm-with-hash) in the platform layer.

---

## 2. Lifecycle state machine

```
                ┌─────────────┐   submit    ┌───────────┐
   capture ───▶ │    draft    │ ──────────▶ │ in_review │
   authored ──▶ │ (editable)  │ ◀────────── └─────┬─────┘
                └──────┬──────┘   reject          │ approve (≠ author, validation green)
                       │ delete                   ▼
                       ▼                    ┌───────────┐   publish    ┌────────────┐
                    (discard)               │ approved  │ ───────────▶ │  serving   │
                                            │ (frozen,  │              │ (current=  │
                                            │  pinned)  │              │  this env) │
                                            └───────────┘              └─────┬──────┘
                                                  ▲                          │ newer version
                                                  │ rollback (re-serve)      │ approved/published
                                                  └──────────────────────────┘
                                             (old version → 'superseded', never edited)
```

- `draft` is the only mutable state. Editing an approved version is impossible — the v1 immutability rule holds.
- `in_review` is new (v1 had no review state — review happened implicitly in the repo diff).
- `serving` is a pointer, not a status: per package × category, exactly one version is `current` on **this environment's** registry. Statuses stay `draft | in_review | approved | superseded | retired`; "published" = the env's current pointer.
- Supersede/retire never delete content — the ledger's stored diffs reference version numbers forever.

---

## 3. Roles and SOP matrix

Existing middleware roles map onto the workflow (`isPlatformUser` = staff read tier; `isPlatformAdmin` = admin):

| Action | Role gate | Additional rule |
|---|---|---|
| View registry, drafts, diffs, ledger | `requirePlatformUser` | — |
| Capture a tenant → draft | `requirePlatformUser` | writes `created_by` |
| Author/edit draft content | `requirePlatformUser` | `created_by` stamps; edits append `edit_events` |
| Submit draft for review | `requirePlatformUser` | validation suite must pass at submit |
| **Approve** | `requirePlatformAdmin` | **four-eyes: approver ≠ author** (server-enforced, gated by the platform switch — §15) |
| Reject (→ draft with note) | `requirePlatformAdmin` | `rejection_note` required |
| Publish to **stg** registry | `requirePlatformAdmin` | — |
| Publish to **prd** registry | `requirePlatformAdmin` | confirm modal shows sha256 + diff vs current prd version |
| Rollback current pointer | `requirePlatformAdmin` | audit event; reason required |
| Retire version | `requirePlatformAdmin` | never the current version |

Every transition writes an audit event (`package_template_<verb>`) with actor — the existing `audit()` channel — and the version row records `created_by`, `submitted_by`, `approved_by` separately. The four-eyes rule is the core SOP control: **the person who assembled the draft cannot approve it.** In production posture it is non-negotiable; during implementation/testing phases an operator can relax it via the platform governance switch (§15) — relaxed approvals are permanently stamped `four_eyes_waived` in the hashed content.

---

## 4. Schema deltas (migration 401 — additive on top of migration 400)

Migration 400 (v1) created the baseline registry tables with these fields:
- `tenant_package_template_versions`: `package_key`, `version`, `status` (`draft|approved|superseded|retired`), `content`, `sha256`, `approved_at`, `approved_by`
- `tenant_template_applications`: ledger with `tenant_id`, `package_key`, `version`, `source`, `applied_by`, `diff`, `applied_at`
- `tenant_package_templates`: parent table with `package_key` unique
- `tfp_source_check` extended with `'template'`, `product_source` enum extended with `'TEMPLATE_DEMO'`

**This spec's DB-authoritative model requires the following additive changes (migration 401):**

```sql
-- ---------------------------------------------------------------
-- 401A — Version columns for lifecycle + variants
-- ---------------------------------------------------------------
ALTER TABLE tenant_package_template_versions
  ADD COLUMN category       text NOT NULL DEFAULT '',          -- §7.3 variant ('' = base package)
  ADD COLUMN created_by     text,                              -- author (capture or editor)
  ADD COLUMN source         text NOT NULL DEFAULT 'authored',  -- 'authored' | 'captured'
  ADD COLUMN source_tenant  text,                              -- capture provenance (tenant id)
  ADD COLUMN submitted_by   text,
  ADD COLUMN submitted_at   timestamptz,
  ADD COLUMN rejection_note text;

-- Widen status CHECK to include 'in_review'
ALTER TABLE tenant_package_template_versions
  DROP CONSTRAINT IF EXISTS tenant_package_template_versions_status_check;
ALTER TABLE tenant_package_template_versions
  ADD CONSTRAINT tenant_package_template_versions_status_check
    CHECK (status IN ('draft','in_review','approved','superseded','retired'));

-- ---------------------------------------------------------------
-- 401B — Unique indexes for category variants (replaces v1's
--        package-only constraints — the 400 UNIQUE (package_key,
--        version) must drop or variant v1s collide with base v1)
-- ---------------------------------------------------------------
ALTER TABLE tenant_package_template_versions
  DROP CONSTRAINT IF EXISTS tenant_package_template_versions_package_key_version_key;
DROP INDEX IF EXISTS uq_tptv_current_approved;
CREATE UNIQUE INDEX uq_tptv_pkg_cat_ver
  ON tenant_package_template_versions (package_key, category, version);
CREATE UNIQUE INDEX uq_tptv_current_approved
  ON tenant_package_template_versions (package_key, category)
  WHERE status = 'approved';

-- ---------------------------------------------------------------
-- 401C — Serving pointer table (decouples 'current' from version rows)
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_package_template_current (
  package_key text NOT NULL,
  category    text NOT NULL DEFAULT '',
  version_id  text NOT NULL REFERENCES tenant_package_template_versions(id),
  set_by      text NOT NULL,
  set_at      timestamptz NOT NULL DEFAULT now(),
  reason      text,                       -- 'publish' | 'rollback:<note>' | 'initial_seed'
  PRIMARY KEY (package_key, category)
);

-- Optional: pointer audit trail
CREATE TABLE IF NOT EXISTS tenant_package_template_current_history (
  id          text PRIMARY KEY,
  package_key text NOT NULL,
  category    text NOT NULL DEFAULT '',
  version_id  text NOT NULL REFERENCES tenant_package_template_versions(id),
  set_by      text NOT NULL,
  set_at      timestamptz NOT NULL DEFAULT now(),
  reason      text,
  action      text NOT NULL               -- 'publish' | 'rollback' | 'initial_seed'
);

-- ---------------------------------------------------------------
-- 401D — Seed the initial current pointers from v1's approved versions
-- ---------------------------------------------------------------
-- Run AFTER 401A-C, idempotent:
INSERT INTO tenant_package_template_current (package_key, category, version_id, set_by, reason)
SELECT v.package_key, v.category, v.id, 'migration_401', 'initial_seed'
FROM tenant_package_template_versions v
WHERE v.status = 'approved'
ON CONFLICT (package_key, category) DO NOTHING;
```

No changes to `tenant_template_applications` — the ledger already stores `package_key`, `version`, and the full applied diff.

---

## 5. Server-side validation — the rings become a service

v1's contract lives in `package-templates.smoke.test.ts` (S1–S4, S8, S9) — CI-only. A platform-native lifecycle must run the same gates **at submit/approve time**, because a draft's author may never see CI.

Extract the ring checks into `TemplateValidationService.validate(content) → { errors, warnings }`:

- **S1 shape** — required meta/sections, key patterns, sample-item fields
- **S2 grant hygiene** — no billing-coupled keys, additive-only (grants not already in the target tier's resolved bag)
- **S3 settings columns** — every `"<table>.<column>"` target exists (`information_schema` probe — the table whitelist + column existence check moves server-side)
- **S4 key existence** — every grant/module pick exists in `capability_features_list`
- **S9 matrix alignment** — capability-matrix `yes` cells covered by bag∪grants∪billing-coupled; `addon`/`no` cells not gifted; slot counts respected
- **Ceilings** — sample count fits the tier's `max_skus`
- **Variant contract** — `meta.category` self-declaration matches the slot

`validate` runs on **submit** (blocking) and re-runs on **approve** (defense in depth — the tier contract may have moved while the draft sat in review). Failures return the structured error list the UI renders inline.

The smoke suite keeps running the same logic in CI against bundled artifacts — one shared implementation (`shared/` or `apps/api` module the test imports), two call sites.

---

## 6. Resolution order

```ts
resolveCurrent(packageKey, category?):
  1. DB: join tenant_package_template_current → versions
     where package_key=? and category=?                          → serve
     (pointer is authoritative regardless of the pointed row's status —
      a still-serving version stays live while it is 'superseded'
      mid-pipeline; see §15)
  2. DB: latest status='approved' for (package_key, category)   → serve (pointer missing but an approved row exists)
  3. Repo: bundled artifact via manifest (current version)      → serve (fresh env / not yet migrated)
  4. throw unknown_package
```

- The fallback keeps every existing apply path working the day the code ships — nothing changes until the registry is seeded, then the DB silently takes over.
- Drafts are **never** served from the registry in prd; stg keeps its test lane exactly as today (env-gated draft apply against the bundled artifact for pre-approval verification).
- `variant` marker in the stored ledger diff is unchanged.

---

## 7. API surface (extends `/api/admin/package-templates`)

```
GET    /registry                          — all packages × categories × versions with status + serving pointer
GET    /registry/:packageKey/versions/:n  — version detail (content + meta + provenance)
GET    /registry/diff?from=&to=           — content diff between two versions (for review + rollback preview)
POST   /capture                           — EXISTS (v1): now also writes status='draft' row (source='captured')
POST   /registry/drafts                   — author a draft directly (JSON editor path)
PATCH  /registry/drafts/:id               — edit draft content (re-validates; not allowed once submitted)
POST   /registry/:id/submit               — draft → in_review (runs validation; blocking)
POST   /registry/:id/approve              — in_review → approved + sha256 pin (admin, ≠ author, re-validates)
POST   /registry/:id/reject               — in_review → draft + rejection_note
POST   /registry/:id/publish              — set env current pointer → this version (admin; confirm-with-hash)
POST   /registry/:packageKey/rollback     — move pointer to a prior version + reason
POST   /registry/:id/retire               — approved → retired (non-current only)
GET    /registry/export?package_key=&version=  — signed export bundle (§8)
POST   /registry/import                   — import signed bundle (§8; hash must match payload)
GET    /registry/drift                    — DB-current vs bundled-manifest comparison (§10)
GET    /tenant-categories?tenant_id=      — a tenant's live category shelves (§16.1); capture-modal lookup
POST   /capture  { …, fan_out: true }     — one draft per category shelf (§16.3) instead of a single variant
```

All writes audit. Reads are `requirePlatformUser`; transitions are `requirePlatformAdmin` with the four-eyes check inside `approve` (`row.created_by !== actor`, gated by the §15 platform switch).

---

## 8. Cross-env publish

stg and prd are separate Supabase orgs — no shared table. Two transports, in order of preference:

1. **v1 — signed bundle, file-free**: `GET /registry/export` returns `{ content, sha256, package_key, category, version, exported_from, exported_at, signature }` where `signature = HMAC(canonical payload, TEMPLATE_BUNDLE_SECRET)` (a new env var present on both envs). The operator downloads the bundle on stg and uploads it via `POST /registry/import` on prd — the import verifies the signature and hash, lands the version as `approved` (pin preserved — **the prd publish never re-hashes or re-approves**), then sets the prd current pointer. Fully UI-driven, no repo involvement.
2. **v2 — env-to-env push**: `POST /registry/:id/publish { target: 'prd' }` → stg's API calls prd's `/registry/import` directly with a service token. Same signed payload; the operator never downloads anything. Requires a service-auth mechanism between envs — worth it only if publish frequency justifies it.

Rejected: git as transport (defeats the purpose), direct DB-to-DB (cross-org credentials have no business existing).

---

## 9. Repo-sync (optional, keeps the baseline honest)

The bundled artifacts drift from the DB registry over time. Two acceptable resolutions:

- **Scheduled export**: a `sync-registry-to-repo.ts` script (or `GET /registry/export-all`) emits the current approved set as artifact files + manifest — an operator (or CI job) commits it periodically. The smoke suite then continuously re-verifies the *serving* set, closing the loop.
- **Or accept the drift** and treat repo artifacts as boot-time seed only, with the Registry tab's drift card (§10) as the standing comparison.

Either way the contract-test layer never weakens: it pins the *shape and baseline*, the registry owns *serving*.

---

## 10. Cockpit surface — fifth tab: "Registry"

```
┌ Registry ────────────────────────────────────────────────────────┐
│ Package      Serving   Drafts   In review   Approved history      │
│ get_found    v1 ●      —        —           v1                    │
│ get_nearby   v1 ●      v2 (you) v3 (sam)    v1                    │
│  └ services  v1 ●      —        —           v1                    │
│  └ restaurant v1 ●     —        —           v1                    │
│ …                                                                │
│ [+ New draft]   [Import bundle]   Drift: repo==DB ✓ (or ⚠ 2 diff) │
└──────────────────────────────────────────────────────────────────┘
```

Row click → version detail modal: content viewer (structured sections, not raw JSON), **diff vs currently-serving**, provenance (author/captured-from-tenant/submitter), validation status, and the role-appropriate action buttons (Submit / Approve / Reject / Publish / Rollback / Retire). Approve and Publish render the sha256 + the diff in the confirm step — the operator signs off on what they're pinning, matching today's "review the artifact" SOP.

Capture flow stays where it is (coverage-row modal + header button) but writes a draft **row** instead of emitting JSON — the result view becomes the draft's registry detail, not a file handoff. As built, the modal is a tier → tenant → category narrowing (§16.2) and the matrix carries row checkboxes + an "Advance" bulk pipeline (§16.4).

---

## 11. Transition plan (dual-read, zero downtime — corrected for v1 baseline)

**Starting state:** Migration 400 applied, v1 running with build-time `manifest.json` resolution. `TenantPackageTemplateService.resolveCurrent` reads bundled artifacts; DB registry exists but is not the resolution source.

```mermaid
sequenceDiagram
    participant App as TenantPackageTemplateService
    participant Manifest as manifest.json (build-time)
    participant DB as Registry tables
    App->>Manifest: resolveCurrent(pkg) → bundled artifact
    DB-->>App: not consulted for resolution
```

### Phase 1 — Schema + Validation Service + Registry API (No Terminal Commands)
1. **Apply migration 401** (schema deltas from §4) — additive, no data migration. Repo convention: `cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/401_tenant_package_template_registry.sql`. **Note:** the registry tables stay raw-SQL (not in `schema.prisma`, same discipline as the ledger) — all pseudocode `prisma.<table>` calls implement as `$queryRaw`.
2. **Build `TemplateValidationService`** — extract v1's S1–S9 ring checks into callable `validate(content)` (runs at submit/approve). Unit-tested, no DB required.
3. **Build Registry API** (§7 endpoints) — CRUD on drafts, submit/approve/reject/publish/rollback/retire, export/import. All write audit. Four-eyes check on `approve` (`created_by !== actor`).
4. **`resolveCurrent` remains build-time** — v1 behavior unchanged. Registry API writes to DB; serving still reads manifest.

**Terminal commands eliminated so far:** None yet (schema + API are code deploys).

### Phase 2 — Dual-Read Resolution + Registry Tab (First Operator-Facing Release)
5. **Rewrite `TenantPackageTemplateService.resolveCurrent` for dual-read:**
   ```ts
   async resolveCurrent(packageKey: string, category: string = ''): TemplateResolution {
     // 1. DB: current pointer → approved version
     const ptr = await prisma.tenant_package_template_current.findUnique({
       where: { package_key_category: { package_key: packageKey, category } }
     });
     if (ptr) {
       const v = await prisma.tenant_package_template_versions.findUnique({ where: { id: ptr.version_id } });
       if (v && v.status === 'approved') return { template: v.content, version: v.version, sha256: v.sha256, packageKey };
     }
     // 2. DB: latest approved for (package_key, category) — pointer missing but row exists
     const latest = await prisma.tenant_package_template_versions.findFirst({
       where: { package_key: packageKey, category, status: 'approved' },
       orderBy: { version: 'desc' }
     });
     if (latest) return { template: latest.content, version: latest.version, sha256: latest.sha256, packageKey };
     // 3. Repo fallback — bundled artifact (fresh env / not yet migrated)
     return resolveFromManifest(packageKey, category);  // existing v1 logic
   }
   ```
6. **Deploy Phase 2** — now DB-authoritative for environments with seeded registry; repo fallback for fresh envs. **Zero downtime** — content identical.
7. **Ship Registry tab** (§10) — a fifth tab alongside the existing four (ledger/coverage/distribution/analytics stay — they're operational views; Registry is the lifecycle surface). Operator can now:
   - Create/edit drafts in-platform (JSON editor + validation)
   - Submit for review → approve (four-eyes enforced)
   - Publish to stg/prd (confirm-with-hash modal)
   - Rollback (reason required)
   - Cross-env export/import (signed bundle, UI-only)
   - Capture golden tenant → draft row

**Terminal commands eliminated at this phase:**
| Task | Was Terminal | Now |
|------|--------------|-----|
| Promote draft | `git commit + push + PR + merge` | Registry tab → "Approve" |
| Publish to env | `doppler run --config X -- node scripts/publish...` | Registry tab → "Publish" |
| Rollback | Same terminal command | Registry tab → "Rollback" |
| Cross-env promote | Download → upload via terminal | Registry tab → "Export"/"Import" |
| Capture golden tenant | Local script | Registry tab → "Capture" |

### Phase 3 — Workflow Migration Complete
8. **Migrate operator workflow fully** — drafts/reviews/approvals happen in-platform; repo authoring stops being the path (artifacts remain as smoke-suite baseline).
9. **Cross-env publish** — export/import (§8) enables stg→prd promotion without terminal scripts.

### Phase 4 — Repo Scripts Become Optional Tooling
10. `publish-package-templates.cjs` → `sync-registry-to-repo.ts` (optional baseline sync, §9).

**Each step independently shippable and reversible** — worst case at any stage: "repo artifacts serve again" (Phase 2 fallback).

---

## 12. What stays terminal-only after this

Nothing in the operator path. The surviving scripts turn into developer tooling (`sync-registry-to-repo`, witness dumps) that no operator SOP needs. The last repo touch is optional baseline sync (§9), which a scheduled job or quarterly chore can own.

---

## 13. Test impact

- `package-templates.smoke.test.ts` — unchanged scope (bundled baseline); the shared validator it extracts is the same code the API calls.
- New `registry-lifecycle` smoke leg: state-machine transitions, four-eyes rejection (author == approver → 403), immutability (PATCH on approved → 409), pointer uniqueness, rollback semantics — all against mocks, CI-safe.
- `package-templates.e2e.test.ts` gains a live leg: capture → draft row → submit → approve → publish → `resolveCurrent` serves DB row → apply lands it → rollback restores previous. `TEMPLATE_E2E`-gated like the rest.

---

## 14. Open decisions

1. **Editor fidelity** — start with JSON-with-validation (cheap, honest) vs structured form fields (nicer, more surface). Recommend JSON v1: operators who author templates already speak the shape; the validation service makes errors legible.
2. **Second-approver for prd publish** — one admin confirm vs explicit two-person rule on prd. Recommend single-admin + confirm-with-hash v1; revisit if SOP demands.
3. **Draft expiry** — drafts auto-retire after N days untouched? Recommend no (audit noise > clutter risk), revisit if the draft list grows.
4. **`talk_to_us` package** — resolved: approved v1 artifact + manifest pin; unpublished sales-assisted package applied via Path C to organization/enterprise tenants (tier null, config-only).
5. **Bundle secret transport** — `TEMPLATE_BUNDLE_SECRET` in Doppler on both envs; rotation is an env change. Alternative: asymmetric signing keys per env — overkill until the payload carries more than template content.

---

## 15. Security controls (as built — migrations 402–403)

**Four-eyes as a live platform switch (migration 402).** `platform_settings_list.template_four_eyes_required boolean NOT NULL DEFAULT true` backs a "Package Template Governance" card on `/settings/admin/platform` (`platform-settings` GET/PUT). `TemplateRegistryService.approve` reads the column per request — **flipping the switch takes effect immediately, no deploy or restart**. Strict (`true`) is the default and production posture; `false` allows self-approval for implementation/testing phases. Relaxed approvals stamp `four_eyes_waived: true` into `meta` of the approved content *before* hashing — the waiver is inside the pin, permanently queryable, and can't be edited away post-approval.

- The `TEMPLATE_FOUR_EYES` env flag (`on`/`off`, default `on`) survives only as the pre-migration-402 fallback — the DB column is authoritative once applied. (Set `off` on stg+prd via Doppler during the implementation phase; now redundant — the UI switch governs.)
- `TemplateRegistryService.fourEyesRequiredOverride` is the test seam: `verify-template-lifecycle.ts` pins `true` so its four-eyes leg exercises strict mode without mutating the shared settings row.

**Settings provenance (migration 403).** `platform_settings_list.updated_by varchar(255)` — PUTs stamp the acting `userId`; the page's "Last updated by" line reads the persisted value instead of echoing the requester.

**Approve→supersede / rollback interplay (design fix from implementation).** Approving a v2 supersedes the incumbent approved v1 — but the pointer is served *regardless of the pointed row's status*, so the still-serving v1 keeps resolving until publish moves the pointer (no serving gap, no premature resolution of the not-yet-published v2). Rollback re-approves its target **inside the same transaction** as the pointer move: exactly one approved per `(package_key, category)` is preserved, and a rollback target always exists to point at.

**Other invariant guards (server-enforced):** versions immutable once `in_review`; validation re-runs at approve (a draft can sit in review while the tier contract moves); `retire`/`discard` refuse the serving row; `serving` is a pointer table (`tenant_package_template_current`), never a status on the version row.

---

## 16. Post-implementation deltas (as built, after §15)

### 16.1 Tenant category shelves — resolution contract

A tenant's §7.3 slot vocabulary is resolved by `TenantPackageTemplateService.tenantCategories(tenantId)` and carried on every coverage row as `primary_category` / `secondary_categories`:

- **Primary** — `COALESCE(directory_settings_list.primary_category, directory_presence_seeds.category)`. Seeds carry `category` directly; real tenants carry `primary_category` on their settings row.
- **Secondaries** — union (deduped, sorted) of **three** sources: `dsl.secondary_categories` ∪ `mkt_prospect_queue.business_snapshot.secondary_categories` (scan-suggested labels, linked `q.seed_id = dps.id`) ∪ `directory_listings_list.secondary_categories`. The **stub listing is the richest source** for seeds — it's what the seed card renders and what the public listing page serves as live category links (measured 8 vs 1 on the Saraga seed). A COALESCE chain would have hidden it; unioning is deliberate so no source shadows another.

`GET /tenant-categories?tenant_id=` exposes the resolver — the capture modal calls it on selection for tenants outside the coverage list (e.g. already-templated enterprise tenants), so every selectable tenant suggests its real shelves.

### 16.2 Capture modal — tier → tenant → category

- **Tier Select** narrows the tenant list to that tier and prefills the package via `suggestedPackage(tier)` — the same `TIER_TO_PACKAGE` map the coverage dry-run uses. Overridable: cross-tier captures are legitimate.
- **Variant field starts empty** — the tenant's primary renders as ghost-text `placeholder`, not a value. `Autocomplete` filters options by typed text, so a prefilled value collapses the suggestion list to itself; empty-start keeps click-in → full list → pick. An × button clears typed values back to the full list.
- **Suggestion order**: tenant's own categories (primary first, then secondaries) → the package's manifest variant keys + registry categories in use → the global vocabulary (all manifest variants ∪ all registry categories) — non-tenant sources sorted alphabetically. Free text still creates a new slot.

### 16.3 Fan-out capture

`POST /capture { fan_out: true }` → `TemplateRegistryService.captureFanOut`: the tenant's config is snapshotted **once** via `captureAsDraft`, then one `source='captured'` draft is written per slugified category — primary + every secondary each land as their own variant-slot draft. Slugs failing the `^[a-z][a-z0-9_]*$` slot format are skipped; a tenant with zero categories falls back to a single base-slot draft. Response `{ drafts, categories }`; the audit entry records `fanOut`, the category set, and all version ids. Motivation: when the reference is a *perfect* seed, each of its live public category shelves deserves its own template slot in one pass instead of N manual captures.

### 16.4 Bulk lifecycle on the matrix

Row checkboxes on the registry matrix (selectable: `draft`, `in_review`, `approved`; header select-all scopes to the filtered set). **Advance** applies the *next legal transition* per selected row — `draft→submit`, `in_review→approve`, `approved→publish` — so a same-source batch walks the lifecycle in three clicks while validation, four-eyes, and the one-serving-pointer invariant stay enforced per row server-side. Per-row failures are collected and reported; the rest advance. **Discard drafts** handles batch cleanup. Selection clears and the matrix reloads after each run.

### 16.5 Capture sanitization (S3 conformance fix)

`captureAsDraft` originally copied the donor's real `price`/`price_cents` (and CDN `image_url`) into `TEMPLATE_DEMO` samples — S3 correctly rejected every item (demo samples must be free; donor prices seeded into other tenants are a lie). Samples now capture with `price: 0, price_cents: 0` and **no** `image_url` — names/titles/`category_path` survive as the useful reference shape. Any draft captured before this fix carries the donor prices in its content and fails S3 at submit — discard and re-capture.

### 16.6 Route-shadow fix (unrelated to templates but shipped in the same block)

`GET /api/admin/presence-seeds/owner-invite-status` was registered *after* `GET /presence-seeds/:id` — Express routed it to the seed-detail handler, so the static endpoint was unreachable (the owner-invite modal silently failed). Moved above the param route; caught by CI `route-lint`, not by runtime.

### 16.7 Coverage gate — location status is not the criterion

The §7.2 coverage query's `location_status = 'active'` predicate hid real tenants whose location hadn't gone live yet (measured: 8 `pending` + 9 `inactive` untemplated tenants on prd, including the professional references in the capture dropdown). A template is about the tenant's **shape** — tier, categories, config — not whether the listing is live. The gate is now `location_status NOT IN ('archived','closed')` (NULL tolerated) across the rows, total, and byTier counts; rows carry `location_status` so the UI can badge non-live entries. The cohort-analytics baseline keeps `active` deliberately — it measures time-to-first-item on live locations. This also enables the **golden-tenant pattern**: a platform-owned tenant can stay `pending` forever, curated to perfection, and serve as the capture reference (fan-out turns its full shelf set into drafts in one pass).
