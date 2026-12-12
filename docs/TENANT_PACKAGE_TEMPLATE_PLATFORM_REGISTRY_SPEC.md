# Tenant Package Templates — Platform-Native Registry (Future State)

**Status:** Design draft — not yet scheduled
**Drafted:** 2026-12-19
**Extends:** `TENANT_PACKAGE_TEMPLATE_SPEC.md` (v1, implemented)
**Problem it solves:** v1's authoring-to-publish pipeline is terminal-centric: capture, promote (hash-pin), and publish run as repo scripts under Doppler. That is correct for a founder-operator, but wrong for an enterprise platform where distributed operators follow SOPs entirely inside admin surfaces — no repo checkout, no Doppler, no shell. This spec moves the template lifecycle into the platform: **the DB registry becomes the authoritative source for serving; the cockpit becomes the only surface an operator needs.**

---

## 1. Design decision

### 1.1 The registry inverts

v1: repo artifacts (`shared/package-templates/`) are the source of truth; the DB (`tenant_package_template_versions`) is a downstream witness materialized by a publish script.

Future state: **the DB registry is authoritative for resolution.** Repo artifacts are demoted to two surviving roles:

1. **Bootstrap baseline** — a fresh environment seeds its registry from the bundled artifacts (what `publish-package-templates.cjs` does today, absorbed into boot/migration).
2. **Contract anchor** — the smoke suite keeps testing the bundled baseline so the *shape* of a valid template stays code-pinned (S1–S9 run unchanged against the repo layer).

Serving never reads the repo at runtime. `resolveCurrent` resolves the DB registry first (`status='approved'`), and falls back to the bundled artifact only when the registry has no row for the package (fresh env before seeding — the transition is therefore zero-downtime and reversible).

### 1.2 Why not "API commits to git"

An alternative keeps the repo authoritative and has the API write it via GitHub App (branch + PR). Rejected as the primary path:

- Serving would still block on git merge + deploy — a platform operator cannot ship a template fix during a merchant call.
- Git writes create a second, weaker review channel outside the platform's own audit model.
- The schema already carries everything the registry needs (`content` jsonb, `status`, `sha256`, one-approved-per-package index, `approved_by/at`) — migration 400 anticipated this state; v1 simply used it as a witness.

A **repo-sync export** (§9) survives as an optional nicety: periodically or on-demand emit the DB-current set as artifact files + manifest for repo commit, keeping the code snapshot honest — never required for serving.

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
| **Approve** | `requirePlatformAdmin` | **four-eyes: approver ≠ author** (server-enforced) |
| Reject (→ draft with note) | `requirePlatformAdmin` | `rejection_note` required |
| Publish to **stg** registry | `requirePlatformAdmin` | — |
| Publish to **prd** registry | `requirePlatformAdmin` | confirm modal shows sha256 + diff vs current prd version |
| Rollback current pointer | `requirePlatformAdmin` | audit event; reason required |
| Retire version | `requirePlatformAdmin` | never the current version |

Every transition writes an audit event (`package_template_<verb>`) with actor — the existing `audit()` channel — and the version row records `created_by`, `submitted_by`, `approved_by` separately. The four-eyes rule is the core SOP control: **the person who assembled the draft cannot approve it.**

---

## 4. Schema deltas (migration 4xx — additive)

`tenant_package_template_versions` gains:

```sql
ALTER TABLE tenant_package_template_versions
  ADD COLUMN category       text NOT NULL DEFAULT '',          -- §7.3 variant ('' = base)
  ADD COLUMN status_detail  text,                              -- 'in_review' now legal in status
  ADD COLUMN created_by     text,                              -- author (capture or editor)
  ADD COLUMN source         text NOT NULL DEFAULT 'authored',  -- 'authored' | 'captured'
  ADD COLUMN source_tenant  text,                              -- capture provenance
  ADD COLUMN submitted_by   text,
  ADD COLUMN submitted_at   timestamptz,
  ADD COLUMN rejection_note text;
```

And its constraints widen for variants:

```sql
DROP CONSTRAINT tenant_package_template_versions_package_key_version_key;   -- (package_key, version)
CREATE UNIQUE INDEX uq_tptv_pkg_cat_ver ON tenant_package_template_versions (package_key, category, version);
DROP INDEX uq_tptv_current_approved;
CREATE UNIQUE INDEX uq_tptv_current_approved ON tenant_package_template_versions (package_key, category) WHERE status = 'approved';
```

`status` CHECK gains `'in_review'`.

New table — the serving pointer + publish audit:

```sql
CREATE TABLE tenant_package_template_current (
  package_key text NOT NULL,
  category    text NOT NULL DEFAULT '',
  version_id  text NOT NULL REFERENCES tenant_package_template_versions(id),
  set_by      text NOT NULL,
  set_at      timestamptz NOT NULL DEFAULT now(),
  reason      text,                       -- 'publish' | 'rollback:<note>' | 'initial_seed'
  PRIMARY KEY (package_key, category)
);
```

A separate pointer table (rather than a `current` flag on versions) keeps version rows immutable *as rows* — the pointer moves; history is the pointer's audit trail. Optionally an append-only `..._current_history` if SOP wants the pointer's own log in-table rather than only in `audit()`.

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
     where package_key=? and category=? and status='approved'   → serve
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
```

All writes audit. Reads are `requirePlatformUser`; transitions are `requirePlatformAdmin` with the four-eyes check inside `approve` (`row.created_by !== actor`).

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

Capture flow stays where it is (coverage-row modal + header button) but writes a draft **row** instead of emitting JSON — the result view becomes the draft's registry detail, not a file handoff.

---

## 11. Transition plan (dual-read, zero downtime)

1. Ship schema + validation service + registry API. `resolveCurrent` dual-reads; registry is empty → bundled artifacts serve everywhere. **Nothing changes.**
2. `publish-package-templates.cjs` (existing) seeds each env's registry from the bundled set + sets the initial `current` pointers (`reason='initial_seed'`). Now DB-authoritative; identical content, so still nothing changes.
3. Registry tab ships. From here, drafts/reviews/approvals happen in-platform; repo authoring stops being the path (artifacts remain as the baseline the smoke suite pins).
4. Export/import enables cross-env publish. Terminal scripts become the *optional* path, not the required one.

Each step is independently shippable and reversible — the worst case at every stage is "the repo artifacts serve again."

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
4. **`talk_to_us` package** — unchanged by this spec; still Phase 3+ product call.
5. **Bundle secret transport** — `TEMPLATE_BUNDLE_SECRET` in Doppler on both envs; rotation is an env change. Alternative: asymmetric signing keys per env — overkill until the payload carries more than template content.
