# Org Package Realignment — Get Chain (Bronze/Silver/Gold) + Get Franchised

Status: draft — supersedes the 2026-12-25 "Get Franchised→Get Chain" display rename (partially rolled forward below).

## 1. Model

Two distinct org segments, two honest names:

| Package key | Bound tier (`expected_tier_key`) | Display | Segment | Location cap | CTA |
|---|---|---|---|---|---|
| `get_franchised` | `organization` | **Get Franchised** | Real franchise systems — franchisor umbrella over licensed units | unlimited (org row) | Talk to us |
| `get_chain_bronze` | `chain_starter` | **Get Chain Bronze** | Independent chains, small | 5 *(current)* | Talk to us |
| `get_chain_silver` | `chain_professional` | **Get Chain Silver** | Independent chains, mid | 10 *(current)* | Talk to us |
| `get_chain_gold` | `chain_enterprise` | **Get Chain Gold** | Independent chains, large | 25 *(current)* | Talk to us |

**Location caps are DATA, not identity (revised 2026-12-25 — caps float with supply/demand):** current values Bronze 5 / Silver 10 / Gold 25 — treated as *today's settings*, subject to change. Rule: **metals carry no numbers — not in keys, names, or copy.**

- Single source: `subscription_tiers_list.max_locations` per tier row, enforced at org tier-change + location-add (`organization-validation.ts`, `organizations.ts`); per-org `organizations_list.max_locations` override persists.
- **No new numeric feature keys.** Existing `multi_location_5`/`multi_location_25`/`unlimited_locations` keys stay (DB witness + contract vocabulary) but become *labels*, not limits — their display names drop the number ('Chain locations' / 'Unlimited locations'); enforcement reads the tier row, never the key.
- **Copy never hardcodes caps.** Card bullets stay qualitative ('sized for your chain'); the numeric cap renders as a data-fed line (tier-config / `subscription_tiers_list.max_locations` → "Up to {N} locations" / "Unlimited"). `orgTipEngine` already reads `limits.maxLocations` dynamically — same pattern everywhere.
- Changing a cap later = one tier-row update; no fixture, key, or copy churn. Existing orgs keep their row-level `max_locations`.

Decisions (confirmed with owner):

- `chain_*` tiers **stay `inactive_legacy`** — all four cards are sales-assisted; operator assigns the chain rung at sale time. No fixture `tier_classes` change.
- Metal names decouple the packages from the stale 5-card `chain-pricing.ts` marketing ladder (Chain Discovery→Enterprise) — which predates the 3-key tier model.
- `get_franchised` grants = current full `organization_options` envelope **+ `org_tab_white_label` + `org_tab_co_marketing`** (the franchisor-specific differentiators — a franchisor-branded portal + co-marketing tab).
- `get_chain_*` grants = same `organization_options` envelope cloned per rung (fill-in semantics; rung differences come from the tier bag — 5/10/25 locations, channel-scoped propagation — not the grant set). No settings, no samples — org-scope rules.
- Bindings: `get_franchised.expected_tier_key='organization'`; each `get_chain_*` binds its single tier (S1-enforceable). `meta.tier_key` stays **null** in every artifact — org tier lives on `organizations_list`, never moved by a template (same rule as get_established).

## 2. Rename reconciliation

The 2026-12-25 rename ("Get Franchised"→"Get Chain") is re-scoped:

- `get_franchised` display name **reverts to "Get Franchised"** everywhere the rename touched (it's now the *correct* name — the org-umbrella segment).
- `get_chain_*` packages take the "Get Chain" name forward.
- Metal-level names: `orgTipEngine`/`tipEngine` maps resolve `chain_starter→'Get Chain Bronze'` etc. (not flat "Get Chain"); `organization→'Get Franchised'`.

## 3. Surfaces to change

### Contract / catalog layer
- `shared/tier-contract.json` — no key changes (`franchised` public vocab stays; metals add public vocab via catalog, not fixture — verify S9 covers them).
- `apps/api/src/services/TenantPackageTemplateService.ts` — `PUBLIC_TO_TEMPLATE` +`chain_bronze/silver/gold`; `PACKAGE_EXPECTED_TIER`: `get_franchised:'organization'`, `get_chain_bronze:'chain_starter'`, `get_chain_silver:'chain_professional'`, `get_chain_gold:'chain_enterprise'`.
- `apps/api/src/services/TemplateValidationService.ts` — package→public map additions **+ S1 amendment (see §3b-G1: org-scope expected-tier semantics)**.
- `apps/web/src/app/(platform)/settings/admin/package-templates/page.tsx` `suggestedPackage`: `organization:'get_franchised'`, `chain_starter:'get_chain_bronze'`, `chain_professional:'get_chain_silver'`, `chain_enterprise:'get_chain_gold'`; `dryRunBlocker` applies org rules to all four (`pkg.startsWith('get_chain')||pkg==='get_franchised'`).

### DB — rewrite `database/migrations/442_*` (unapplied; rename to `442_org_package_realignment.sql`)
```sql
UPDATE tenant_package_templates
SET expected_tier_key='organization'          -- bind to the org tier
WHERE package_key='get_franchised';
-- display_name already 'Get Franchised' in the 431 seed — no name update needed.

INSERT INTO tenant_package_templates
  (id, package_key, display_name, expected_tier_key, scope, public_key, auto_apply, notes)
VALUES
  ('tpt_get_chain_bronze','get_chain_bronze','Get Chain Bronze','chain_starter',     'organization','chain_bronze',false,'migration-442'),
  ('tpt_get_chain_silver','get_chain_silver','Get Chain Silver','chain_professional','organization','chain_silver',false,'migration-442'),
  ('tpt_get_chain_gold',  'get_chain_gold',  'Get Chain Gold',  'chain_enterprise',  'organization','chain_gold',  false,'migration-442');
```
All four stay `auto_apply=false` (sales-assisted; no Path D wiring).

### Template artifacts
- `shared/package-templates/get_chain_bronze|silver|gold/v1.json` — clone `get_franchised/v1.json` envelope; `meta.package_key`/`notes` adjusted; `meta.scope:'organization'`, `meta.tier_key:null`.
- `shared/package-templates/manifest.json` — three new PENDING entries; promote via the normal draft→approved pipeline (`promote-package-templates.cjs`) — do **not** hand-pin hashes.
- `get_franchised/v2.json` (new draft): v1 envelope + `org_tab_white_label` + `org_tab_co_marketing` picks, notes updated; promote through registry (four-eyes apply).
- Check whether `org_tab_white_label`/`org_tab_co_marketing` are vetoed under `organization` tier (`vetoedByBag` prefix rule — `_disabled` sentinels); if vetoed, capture-reconcile would strip them — verify before including.

### Web package/copy layer
- `apps/web/src/lib/tiers/public-pricing.ts`:
  - `PublicPackageKey` +`'chain_bronze'|'chain_silver'|'chain_gold'`.
  - `franchised` card: `displayName:'Get Franchised'` (revert), promise → franchisor framing (e.g. 'Your brand, their locations — one governed umbrella.'), bullets → white-label portal / brand governance / franchisee autonomy / dedicated support.
  - Three `chain_*` cards: `displayName 'Get Chain Bronze|Silver|Gold'`, `priceLabel 'Per-location pricing'`, `cta 'Talk to us'`, `scope:'organization'`; bullets = the outcome copy already written (inherit/propagation, cross-location search→nearest stocked checkout, new-location configured, move-up) with rung flavor via the propagation nouns (Bronze 'Sync the facts', Silver 'Sync the catalog', Gold 'Sync & govern'). **No location numbers in bullets** — the cap renders as a data-fed line from `subscription_tiers_list.max_locations`; Gold adds 'white label + dedicated support' (features, not numbers).
  - `PUBLIC_FEATURES`, `CAPABILITY_MATRIX` (+3 columns mirroring the `franchised` column), `PACKAGE_SLOT_COUNTS` (org-wide budget — reuse 2500 or wire org budget per rung if defined).
- `apps/web/src/components/FeaturesShowcase.tsx` — keep the single org entry card: id `'chain'`, badge `'Get Chain'`, description mentions Bronze/Silver/Gold rungs → `/features/multi-location`. Keep/restore the `franchised` card badge 'Get Franchised' — or one org card each; decide layout (row currently holds Get Established + Get Chain).
- `ServiceLayerStrip` — 'Get Chain (Bronze/Silver/Gold)' or 'Get Chain — talk to us'.
- `MERCHANT_VOICE_GUIDE.md` — add the metal rungs table row.

### Growth tips / decision matrix / offers
- `orgTipEngine.ts`: chain_* → metal names ('Get Chain Bronze/Silver/Gold'); `nextOrgTierName` returns the *next* metal name.
- `tipEngine.ts` + `GrowthTipService.ts`: `organization→'Get Franchised'`; chain_* → metal names (see api mirror — `GrowthTipService.ts` has its own map; edit both).
- `DecisionMatrixService.ts`: the single assisted org offer at `scale` splits — keep `get_franchised` offer ('Get Franchised') + add a `get_chain` entry offer pointing at the metals page (or emit the metal offer matched to detected location count — simplest v1: 'Get Chain' generic + franchised).
- `offer-registry.ts`: `franchisedOffer` stays (block on `no_franchise_signal`? currently `no_multi_location_signal` — under realignment, multi-location signal → chain offers; franchise signal → franchisedOffer). Add `chainOffer` for the metals entry.
- `directory-presence-upgrade.ts`/`DirectoryPresenceUpgradeOptionsService.ts` comments — update wording.

### Keep (correct vocabulary, untouched)
- `ownership_type` enums `'franchise'|'national_franchise'` — real-franchise detection in intelligence/gold-standard schemas.
- `franchise_management` feature_key (DB witness vocabulary; labels now say "Chain / Organization Management" — revisit the label if it should say "Franchise" again under the realignment).
- `?package=franchised`, `get_franchised` artifact key + manifest pin.

### Tests
- Update: `FeaturesShowcase.test.ts`, `tipEngine.packages.test.ts`, `orgTipEngine.packages.test.ts` (metal names + organization→'Get Franchised'), `DecisionMatrixService.test.ts`, `growth-tip-packages.test.ts`, `package-templates.smoke`/`guards` (S9 PKG_TO_PUBLIC + new expected-tier rows).
- `no-hardcoded-tier-prices` — metal cards use 'Per-location pricing' labels, no literals.

## 3a. Propagation policy restructure

Today's propagation is gated by one coarse flag — `TierService.getMinimumTierForFeature('propagation')` at the `/organizations/:id/items/propagate*` endpoints — while the `organization` tier bag already carries **eight typed channels** (`propagation_hours`, `_products`, `_categories`, `_gbp_sync`, `_profile`, `_flags`, `_roles`, `_brand`) and `org_propagation_*` capability keys exist in `organization_options`. The `PropagationControlPanel` settings page already exists. The channels are real; the per-rung policy isn't.

**Gate is also live-broken** (see §3b-G2): the sort-order comparison means only `chain_starter` orgs can propagate today.

### Channel-keyed envelopes — propagation *is* the metal ladder

Replace `basic_propagation`/`advanced_propagation` bundling with a channel envelope per rung (fixture-first: `tier-contract.json`, then `tier-access.ts` + `tier-features.ts` + DB witness). **Actual `tier_features_list` per tier (DB witness)** — the typed channels already exist and are already graded:

| Rung | `propagation_*` carried today | Proposed envelope | Card noun |
|---|---|---|---|
| **Bronze** (`chain_starter`) | `propagation` umbrella + `hours` + `categories` + `products` | `hours` (+ `business_info` if added) — **narrowing is a regression on existing tiers; decide: re-describe vs actually restrict** | "Sync the facts" |
| **Silver** (`chain_professional`) | + `brand` + `flags` + `profile` + `roles` + `integration_propagation_gbp` | + `categories`, `products`, `settings` relative to Bronze | "Sync the catalog" |
| **Gold** (`chain_enterprise`) | same as Silver (umbrella `propagation` + all 7) | + `brand`, `roles`, `flags`, `integration_propagation_gbp` | "Sync & govern" |
| **Franchised** (`organization`) | all 7 typed keys (NO umbrella `propagation`), `integration_propagation_gbp`, `white_label`; **lacks `franchise_management`** (chain_* has it!) | all channels + **policy modes** + white label/co-marketing | "Govern the brand" |

- Channel-key correction: GBP sync is `integration_propagation_gbp`, not `propagation_gbp_sync`; there are no `propagation_settings`/`propagation_business_info` feature keys — settings/business-info exist **only** as `org_propagation_*` capability keys.
- **Envelope-narrowing decision**: Bronze today already carries `categories`+`products`. "Sync the facts" branding either (a) re-describes the existing envelope (no feature removal — honest, keeps existing orgs whole), or (b) narrows `tier_features_list` (regression on live tiers — needs grandfathering).
- **Capability-key gaps** (fixture-first): only `org_propagation_{business_info,categories,products,settings}` exist. If packages grant channels via `module_config`, need `org_propagation_{hours,brand,profile,roles,flags,gbp}` — or gate channels on `tier_features` instead (decide one vocabulary).
- `basic_propagation`/`advanced_propagation` don't exist in the DB witness at all — code-only legacy strings; deleting is corpse-removal, not deprecation.

### Policy modes — the franchise-shaped part (Franchised only)

Per-channel mode on the org: `lock` (franchisor mandates — location field read-only) · `default` (org seeds, location may customize — fill-in semantics like template apply) · `suggest` (org proposes, location accepts). Config lives on the org (`organizations_list.propagation_policy` JSON keyed by channel → `{mode, updated_at}`); enforced on **both** write paths — location-side edit of a locked field, and the propagate apply itself. Chains get `default` behavior implicitly (owner trusts locations); modes are the `organization`-tier differentiator alongside white label.

### Enforcement migration

- `/organizations/:id/items/propagate(+bulk)` + `admin/categories-propagate`: replace `getMinimumTierForFeature('propagation')` with per-channel resolution via the existing org capability resolver (`EffectiveCapabilityResolver` already reads the org bag + hero `org_*` purchases).
- Locked-mode enforcement is new write-path gating on member-tenant settings/hours routes — flag the touched routes in implementation.

### Interplay

- **Holiday spec**: `hours.special` occasions propagate via `propagation_hours` — org defines a holiday occasion once (e.g. "Winter holidays" pack), every store inherits it. The occasion-grouped model makes propagated hours readable on each storefront.
- **org_propagation_settings** covers the non-item settings channel — confirm which `tenant_*_settings` keys propagate before promising it on Silver.

## 3b. Gap sweep findings (verified against code + DB witness, 2026-01-02)

- **G1 — S1 binding contradiction (blocker).** `packageTierAlignmentError` requires `tier.tier_key === expected_tier` for bound packages, but S1 also requires org-scope artifacts to declare `tier.tier_key: null` ("org tier lives on organizations_list"). Binding all four packages via `expected_tier_key` therefore fails validation either way. **Amendment**: for `meta.scope==='organization'`, `expected_tier_key` asserts the *org's* tier (diff baseline `organizations_list.subscription_tier` / apply-target org), not `tier.tier_key` — add a scope-aware branch to `packageTierAlignmentError` (+ the catalog create/edit path currently blocks tier binding on org-scope — allow it under the new semantics).
- **G2 — propagation gate is live-broken.** `getMinimumTierForFeature('propagation')` resolves to `chain_starter` (cheapest `propagation` carrier, sort_order 7); `validTiers` keeps `is_active && sort_order <= 7` → `chain_professional` (8), `chain_enterprise` (9, also `is_active:false` in DB), and `organization` (80) all 403 today. Only `chain_starter` orgs can propagate. The channel-envelope enforcement is also the fix — or hot-patch the comparison first if M2 slips.
- **G3 — `organization` tier lacks `franchise_management`** (chain_* carries it) — under realignment the *franchise* tier doesn't have the *franchise* flag. Fixture-first feature-list update + witness row.
- **G4 — `franchisedOffer` is hard-blocked.** `blockedReason:'no_multi_location_signal'` is set unconditionally — no signal detection exists. Unlock: `tenant.organization_id != null` (or org sibling count) → eligible; sibling count also picks the metal (≤5→Bronze, ≤10→Silver, else Gold) for the suggested offer.
- **G5 — caps mechanics.** `organizations_list.max_locations` (default 5) is the enforced cap (`_count.tenants >= max_locations` → `max_locations_reached`); `subscription_tiers_list.max_locations` is the envelope (NULL on all org tiers → `?? Infinity`). Fill tier rows (5/10/25 current values) + seed `organizations_list.max_locations` from tier at org create (today it's `parsed.data.maxLocations` param or default 5, never tier-derived). Org-row override stays the grandfather lever.
- **G6 — `chain_enterprise` `is_active:false` in DB** — Gold is unreachable in every `is_active`-filtered path (propagation gate, valid-tier lists) until the row flips; coordinate with making the package sellable.
- **G7 — two propagation vocabularies.** `propagation_*` are `tier_features_list` flags (the runtime gate vocabulary); `org_propagation_*` are capability keys (what artifacts grant via `module_config`). Only 4 of the latter exist. Pick the gate vocabulary (recommend `tier_features` — already graded, no new keys) and treat `org_propagation_*` picks as display/grant metadata.
- **G8 — `propagation_policy` storage.** No column needed — `organizations_list.metadata` (Jsonb) holds `{propagation_policy: {channel: {mode, updated_at}}}`; add a column only if policy needs querying/indexing.

## 4. Implementation order

1. **M1 — catalog + maps**: migration 442 rewrite, `TenantPackageTemplateService`/`TemplateValidationService`/admin `suggestedPackage` maps.
2. **M2 — propagation policy**: fixture-first typed-channel envelopes on `chain_*` (+ keep `organization` envelope), per-channel enforcement at propagate endpoints, `propagation_policy` modes for the org tier.
3. **M3 — artifacts**: three `get_chain_*` drafts + `get_franchised` v2 (white label/co-marketing) → promote pipeline.
4. **M4 — public copy**: public-pricing cards/matrix/features, FeaturesShowcase, ServiceLayerStrip, voice guide; revert franchised display strings (undo the flat rename, keep chain-* naming for the new keys).
5. **M5 — internal surfaces**: tip engines, decision matrix offers, offer-registry signal split.
6. Tests + `pnpm checkapi`/`checkweb`/`pnpm test` green; apply 442 under doppler per env.

## 5. Open questions

- FeaturesShowcase priority-3 row layout: one grouped "Get Chain" card linking to /features/multi-location vs three metal cards (row would hold 5 cards — crowded).
- Should `/features/multi-location` get a metals section (Bronze/Silver/Gold blocks), or keep describing the org model generically?
- `franchise_management` feature label — now reads "Chain / Organization Management"; under the realignment it may belong to the franchise surface → "Franchise Operations"?
- Wire vocab for chain signup links: `?package=chain_bronze` etc. — confirm SurfacePicker/signup wizard accept arbitrary catalog public_keys or need explicit registration.
