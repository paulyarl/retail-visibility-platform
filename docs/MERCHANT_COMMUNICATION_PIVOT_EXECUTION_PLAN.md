# Merchant Communication Pivot — Execution Plan

**Source spec:** `MERCHANT_COMMUNICATION_SPEC.md` (V2, supersedes `docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md`)
**Drafted:** 2026-12-11
**Status:** Decision-gated; Phase 0 decisions recorded below are locked by operator (2026-12-11)
**Amendment (2026-12-11):** Operator relaxed the 3-package collapse to **5 subscription packages** — the platform's scope (presence → catalog → commerce → scale) justified more rungs — **plus a one-time/annual "set-and-forget" storefront package** (D5) between Free and the subscription ladder.

---

## 0. Decision Record (locked)

| # | Decision | Ruling | Consequence |
|---|----------|--------|-------------|
| D1 | Package mapping | **5 packages, rename + reprice existing keys.** `directory_presence`→"Get Found" ($0), `discovery`→"Get Nearby" ($29, unchanged), `storefront`→"Get Seen" ($59→$49), `omnichannel`→"Get Sales" ($149, unchanged), `professional`→"Get Scale" ($199, published). `presence`, `commitment`, `ecommerce` → `inactive_legacy`. `organization`/`enterprise` stay active but unpublished ("Talk to us" rung). | No new tier keys; no copied-down-bag rewrite; only storefront reprices |
| D2 | Tenants on demoted tiers | **RESOLVED BY CENSUS (prd, 2026-12-11): `presence` and `commitment` have ZERO tenants; `ecommerce` has exactly 1 (Stripe-linked); `storefront` has 0 active.** Demote all three to `inactive_legacy` and hand-move the single ecommerce tenant → `omnichannel` as an ops task — no migration script, no price-honoring machinery needed. `discovery` tenants untouched (tier stays active as Get Nearby). 177 active `directory_presence` tenants are unaffected — free tier is untouched. | Demotion is administrative only; full tenant footprint is ~9 active paid rows |
| D3 | Launch Pack / Managed+ mechanics | **BSaaS catalog SKUs.** New `bsaas_catalog` rows: `launch_pack` ($299 one-time), `managed_plus` ($99/mo recurring via `bsaas-renewal`, +$29/location rule). Follow the `gbp_managed_service` precedent (migration 367) including companion grants for the keys they operate under. | Zero new billing machinery; coupons/promos/grant tokens work day one |
| D4 | Multi-location pricing | **Publish per-location package pricing** anchored on Get Scale: org baseline + each additional location billed at its package rate ($29 Nearby / $49 Seen / $149 Sales); Managed+ +$29/location; 10+ = "Talk to us" (organization/enterprise path). | Needs per-location line-item billing; finalized in Phase 4 |
| D5 | One-time "set-and-forget" storefront package | **"Get Established" — not a tier.** Free (`directory_presence`) + a BSaaS package granting the product-free storefront-design capability set (`storefront_layouts` editorial/immersive, `storefront_gallery`, `storefront_hours`, `storefront_domains_platform_subdomain` — no catalog, no POS, no checkout, **no custom domain** — that's the upgrade hook + Google-Shopping-domain requirement). Two SKUs: `established_storefront` (**$249 one-time**) + `established_storefront_annual` (**$99/yr** Site Care — hours/NAP drift fixes, seasonal design refresh; maintenance labor, no keys). Renders as a distinct card in PackageSelector ("One-time payment" badge) between Found and Nearby. | No new tier key or billing machinery; needs 0.9 render audit |
| D6 | Merchant proof strategy | **Founding Merchant Program replaces composites.** Leverage `docs/LocalBiz/PIONEER_RECRUITMENT_SPEC.md` (10-merchant cohort already spec'd): pioneers get waived Launch Pack ($299) or discounted early months + permanent "Founding Merchant" badge; in exchange: completed onboarding, feedback sessions, permission to publish an honest testimonial (name/business/photo/rating). **The incentive attaches to participation, never to positive sentiment** — published quotes carry disclosure ("Founding Merchants received complimentary setup"). `MerchantProofStrip` renders only when real proof rows exist — composites eliminated. Cohort doubles as the Launch Pack/Managed+ delivery-capacity pilot. Implementation: `founding_merchant` coupon/grant (CouponTargetService + GrantTokenService exist) + `merchant_proof.incentive_disclosed` flag. | Recruitment runs parallel to Phase 0–1; testimonials land before Phase 2 ships the strip |
| D7 | Copy governance | **Hybrid.** Banned phrases + required definitions (§16.2–16.3) bind immediately, enforced by the 0.11 lint test. All marketing copy rows go through `NARRATIVE_COPY_APPROVAL_MATRIX.md` before publishing — spec = direction, matrix = per-row gate; verified phrasings on record win over spec drafts. Vocabulary defaults adopted: **"Free. No cost, always."** for the package vs **"14-day trial"** for the mechanism (kills the free-forever/free-trial collision); sales/investor surfaces get a separate register from merchant-marketing voice. | 0.11 + 0.12 own this |
| D8 | Trial model | **14-day no-card trial of the chosen package**, expiring to Get Found read-only — matches `expired_trial` machinery + spec's "No Credit Card" promise. Not card-on-file (friction + spec contradiction), not no-trial (loses risk-free pitch). | TrialTermsCard + signup flow copy writes to this |
| D9 | Custom domain on Get Seen | **$10/mo BSaaS add-on SKU** (`custom_domain_addon`) — preserves custom domain as Seen→Sales differentiation while letting catalog-only merchants buy the domain without the commerce rung. Get Sales still includes it. | One more `bsaas_catalog` row in the 0.4 migration |
| D10 | Promotional copy locale | **English-only this pivot.** Spanish marketing locale = follow-up sprint; bilingual claim/onboarding path stays a candidate for that sprint. `tenants.language` exists for tenant-facing copy — marketing pages stay single-locale to keep the copy-approval surface reviewable. | Scope boundary, not a product limitation |

### Mapping detail

```
directory_presence ($0) ──────────────────────────► Get Found    (rename only)
  │                                                  
  │   + BSaaS storefront-design package ────────────► Get Established (one-time/annual — NOT a tier)
  │
  └─ google_only [legacy]
       └─ discovery ($29) ────────────────────────► Get Nearby   (rename only — stays active)
            └─ storefront ($59→$49) ──────────────► Get Seen     (reprice + rename)
  └─ presence ($29) ── demote; tenants → Get Sales w/ price-honoring fallback
                 ┌─ commitment ($79) ── demote; tenants → Get Sales
                 └─ ecommerce ($99) ─── demote; tenants → Get Sales
                      └─ omnichannel ($149) ────────────► Get Sales  (rename only)
                           └─ professional ($199) ──────► Get Scale  (published)
                                └─ organization/enterprise ── active, unpublished
```

Why this is cheap: `storefront` already inherits discovery's Google surface (75 SKUs) and carries the PWA storefront (200 SKUs); `omnichannel` already inherits deposit + full-payment + everything below; `professional` already inherits omnichannel. The ladder needs **one reprice and five display names** — the capability topology was already shaped exactly like this.

Why 5+1 beats 3: keeps the **$29 Google wedge** (claim-free → $29 Nearby is a much smaller step than → $49, and it's the seed-claiming engine's natural upgrade in spec §19.1.1), a **named scale rung** (Get Scale) so the published ladder doesn't dead-end at "talk to us," and a **no-subscription on-ramp** (Get Established) for the merchant segment that wants a designed storefront and no recurring bill — the "set up and forget" narrative.

---

## 1. Phase 0 — Truth Work (blocks all marketing work)

The spec's Phase 1 builds components first, but `PUBLIC_PRICING` must equal `TIER_PRICING` or the contract suites cannot validate it. Do truth-work first.

- [x] **0.1 Tenant census** — DONE 2026-12-11 (prd): presence 0, commitment 0, ecommerce 1 (Stripe), storefront 0 active, discovery 2, omnichannel 2, professional 2, enterprise 2, organization 1, chain_starter 1, directory_presence 177. Demotion is risk-free; D2 simplified accordingly.
- [ ] **0.2 Claims verification queue** — run Appendix C through the `docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md` verify-first process before any copy publishes:
  - "5 product slots" on Get Found — **LOCKED: 5 slots** (operator, 2026-12-11). **Caveat:** 177 live free tenants — count how many already exceed 5 products and grandfather them before pinning `sku_ceilings.directory_presence`; ceiling enforcement doesn't exist yet (packaging-truth-first precedent, enforcement backlogged).
  - ~~`reputation_options` module audit~~ — DONE 2026-12-11: module contains only `testimonial_display` (migration 388). Real keys live in `gbp_management`: `gbp_directory_reviews` (monitoring/ingestion) + `gbp_ai_response` (AI-drafted responses). **Honest package copy: "Google review monitoring + AI-drafted responses."** Review requests/sentiment/competitor benchmarking/multi-platform monitoring have NO capability keys — roadmap, not package bullets. Nuance: Launch Pack/Managed+ are services — "we monitor reviews daily" is a labor promise (ops capacity), not an entitlement claim, so the add-ons may carry the broader story.
  - "85%+ deposit completion" (CommerceFAQ) — no source exists; cite-or-strip per matrix precedent.
  - "Google indexing 2-14 days" — keep (honest-constraint claim, consistent with connect-ladder two-moment rule).
  - Trial → read-only claims vs `expired_trial` actual behavior (limits proxy `presence`).
- [ ] **0.3 Fixture edit** — `shared/tier-contract.json`:
  - `pricing.storefront`: 59→49 (discovery stays 29, omnichannel stays 149, professional stays 199)
  - `display_names`: `directory_presence`→"Get Found", `discovery`→"Get Nearby", `storefront`→"Get Seen", `omnichannel`→"Get Sales", `professional`→"Get Scale"
  - `tier_classes`: move `presence`, `commitment`, `ecommerce` → `inactive_legacy` (discovery stays `active`)
  - `sku_ceilings`: add `directory_presence` ceiling per 0.2 verdict
  - `surface_files`: register every new file that declares `PUBLIC_PRICING`/`PUBLIC_FEATURES`/package maps (see Phase 1 file list) — unregistered tier-map declarations fail the surface guard
- [ ] **0.4 Migration (next free number, ~394+)** —
  - `subscription_tiers_list`: storefront price 59→49, five display names
  - Tenant migration script per D2 (commitment/ecommerce→omnichannel; presence per fallback)
  - `bsaas_catalog` rows: `launch_pack` ($299 one-time), `managed_plus` ($99/mo), `established_storefront` ($249 one-time, D5), `established_storefront_annual` ($99/yr, D5), `custom_domain_addon` ($10/mo, D9); companion-grant wiring per migration 367 pattern; +$29/location managed-plus rule
- [ ] **0.5 Regenerate contract artifacts** — `node apps/api/scripts/sync-fixture-modules.cjs` (after DB witness re-dump) + `node apps/api/scripts/gen-tier-doc-blocks.cjs --write`; `pnpm prisma:generate`
- [x] **0.6 Claim-screen remap** — ✅ DONE (2026-12-17). `ENTRY_PRESENCE_MODES` → four published rungs (discovery/storefront/omnichannel/professional), gateway query updated; `FALLBACK_PRESENCE_MODES`/`MODE_UNLOCK_COPY`/`CONNECT_CONNECTIVE_LINE` rewritten in `presence-modes.ts`; `SurfacePicker` rebuilt to package model (gateway + 4 packages + Established card + Talk-to-us); `SeedMatchCard`/`TierUpgradeCard`/claim-teaser copy updated; `FeaturesShowcase` `businessJourney` rebuilt (5 cards, growth section guarded for empty); `PlaceAboutClient` package grid; `TierComparisonTable` defaults → published ladder; `directory_claim` lane `presence`→`storefront` preselect. Get Seen is the new Recommended (`isPrimary`). "Get Established" is absent from `ENTRY_PRESENCE_MODES` by design — it is a BSaaS grant, not a tier row.
- [x] **0.7 Billing mapping check** — ✅ DONE (2026-12-17). **Tier billing**: `getTierPricingByTier` reads `subscription_tiers_list.price_monthly` → reprice propagates; `getOrCreateStripePrice` matches product+interval+`unit_amount` → fresh $49 Price, no stale $59 reuse. **BSaaS**: `getCatalogEntry` reads `bsaas_catalog.price_cents` → the 4 new SKU rows bill correctly. **D9 confirmed**: `storefront` bag carries `storefront_domains_enabled` → engagement gate passes → custom-domain SKU purchasable today. **⚠ Get Established fulfillment finding**: a `directory_presence` buyer would 403 at `checkCapabilityEngagement` (zero `storefront_domains`/`storefront_layouts` keys in bag, `isOpenMarketTier` false for gateway) — self-serve bundle purchase is OUT for the target population. The grant keys live in `storefront_layouts`/`storefront_gallery`/`storefront_hours`/`storefront_domains` — outside `storefront_opt_disabled`'s scope — so ops-fulfilled `tenant_feature_overrides_list` `granted=true` rows force-enable them cleanly. **Service SKU + admin grant is the fulfillment path** (consistent with D5's design-labor model).
- [ ] **0.8 Metrics baseline** — instrument §18 metrics (homepage→/directory CTR, /features→signup, trial→paid, attach rate, time-on-page, "how much?" tickets) so targets aren't all-TBD at launch.
- [x] **0.9 Product-free storefront audit (D5)** — ✅ DONE (2026-12-17). **Render verdict: clean.** A `directory_presence` tenant's `/tenant/[id]` renders today (`storefront_enabled` + `storefront_retail` in leaf bag → `type: 'retail'`, no capability panel; `directory_presence` isn't in `shouldShowStatusPanel`'s tier list). Editorial/immersive layouts are already product-defensive: Featured spotlight, "Our Collection", products-only section, and "Browse Collection" CTA all gate on `physicalProducts.length > 0` / `featuredData.totalCount > 0`; story, store-info, gallery, FAQ, inquiry, and social sections render product-free. Minor dead-end: the header search icon always renders and scrolls to an unmounted collection ref when zero products — cosmetic, safe to defer. **⚠ FULFILLMENT BLOCKER (corrects the 0.7 note)**: `storefront_opt_disabled` in dp's **own leaf bag** vetoes the decoupled `storefront_layouts`/`storefront_gallery`/`storefront_hours`/`storefront_maps` modules — all four resolvers read `fallbackFeatures.storefront_opt_disabled` as a module veto (`StorefrontLayoutResolver.ts:22` + siblings). Overrides cannot subtract it (`granted=false` is ignored — add-only by design). **Census confirms `directory_presence` is the only tier carrying that veto and it has zero positive `storefront_opt_*` keys.** **→ D5 fulfillment amendment**: remove the veto row from dp's leaf bag (migration 396 — zero behavioral change for plain dp tenants: `mainOn` still false with no positive keys, modules stay off, engagement gate still blocks sales) + fulfill via `tenant_feature_overrides_list` grants of `storefront_layouts_flexible`, `storefront_gallery_flexible`, `storefront_hours_flexible` (each expands to the whole module — the `_enabled`/`_on`/`_layout_*` keys arrive automatically; negative keys are excluded from expansion), `storefront_domains_platform_subdomain` (its module has no opt-veto fallback). No new tier required; `established_storefront` SKU remains the ops/billing artifact. One-time grant is durable (overrides `expires_at` NULL); the $99/yr Site Care SKU is a service renewal via `bsaas-renewal` — no capability churn.
- [x] **0.10 Founding Merchant kickoff (D6)** — ✅ DONE (2026-12-17). **Migration 396** (`396_merchant_proof.sql`) creates `merchant_proof_list` — display payload (name/business/photo/rating/quote/`outcome_metric`), D6 disclosure fields (`is_composite`, `incentive_disclosed`, `founding_merchant` badge, `disclosure_text`), consent provenance (`consented_at`/`consent_note` — no publish without it), and a draft→published→archived lifecycle. Applied to local + prd; ops inserts rows via SQL until an admin UI exists (strip reads `status='published'` + `display_order`). **Grant path — existing machinery, no new code**: comp'd months → `manual_subscription_control` with `manual_subscription_reason='founding_merchant'` (admin `/admin/manual-billing` route + expiry job exist); Launch Pack waiver → Stripe coupon `FOUNDING-*` created via `/admin/bsaas-promotions` + `coupon_target_rules` targeting `launch_pack` (CouponTargetService validates at checkout); design-key grants → `tenant_feature_overrides_list` rows. Recruitment itself is walk-in ops per `PIONEER_RECRUITMENT_SPEC` — testimonials land into `merchant_proof_list` as they're consented; strip ships Phase 2 gated on real rows.
- [x] **0.11 Banned-phrase lint** — ✅ DONE (2026-12-17). `src/lib/copy/banned-phrases.ts` exports `BANNED_PHRASES` + `BANNED_PHRASE_PATTERN` (§16.2 list + added empower/supercharge/cutting-edge/next-generation); `banned-phrases.test.ts` walks the marketing-surface scope (`app/features|place|pioneer|why-visibleshelf|directory|retail|shops|solutions`, `(platform)/page.tsx`, `settings/offerings`, landing/signup/marketing components, `presence-modes`, `public-pricing`), asserts every scope entry exists (guard can't shrink silently), and fails on any hit in strings OR comments — shipped zero-debt after fixing 8 live hits (5 "unlock", 2 comment, 1 "seamlessly"/"robust" each). Admin console + internal tooling stay out of scope (D7 separate register). **SWIS (§16.3)**: in-repo usage already correct — `faq/page.tsx` defines See What's In Store as the program, `PlaceAboutClient` uses "In-Stock Nearby" as the consumer surface; the definition fix applies to the spec doc itself (external).
- [x] **0.12 Copy governance (D7 hybrid)** — ✅ DONE (2026-12-17). Matrix §14 appended to `NARRATIVE_COPY_APPROVAL_MATRIX.md`: binding package vocabulary (14.1), lifecycle/transactional copy inventory (14.2), pending Phase-1/2 copy rows with VERIFY/legal flags (14.3). **Fixes shipped**: `WhatYouCanDo.tsx` was selling demoted `presence` ($29, "500 SKUs", "unlimited locations") — now sells Get Seen ($49, 200 slots) + "Talk to Us"→`/contact` for org; `InvoiceEmailService` now renders display names via `TIER_LIMITS` (was raw `Directory_presence` on customer invoices); `TENANT_SHADOW_TIERS` default updated (`directory_presence,google_only,discovery` — `presence`/`free` removed). **Findings for Phase 1/2**: no trial-expiration email exists (D8 transition has no touchpoint — must be built); claim email's "flyer + QR free for a year" is a VERIFY row (dp bag lacks `flyer_*`/`storefront_qr_*`).

### 0.5 Patched Plan Gap Closure (Operator Rulings — 2026-12-11)

- [x] **0.5.1 `expired_trial` repoint decision** — **`directory_presence` (Get Found)**. Rationale: aligns with "Free. No cost, always." vocabulary; 177 tenants already on free tier; expired trials revert to free read-only state cleanly. Document in migration 395 notes.
- [x] **0.5.2 Trial wrapper remap table** — **All demoted → `trial_discovery` (Get Nearby)**. Mapping: `trial_presence`→`trial_discovery`, `trial_commitment`→`trial_discovery`, `trial_ecommerce`→`trial_discovery`. Rationale: `discovery` is the active tier closest to demoted ones; single target simplifies `trial_selected_tier` resolution. ⚠ Implementation note: canonical convention is `trial_<base>`→`<base>` — this remap applies to **stale `trial_selected_tier` references + fixture `site_exceptions`**, not to the canonical entries (demoted trial wrappers stay in `pseudo_tiers` for coverage). Commerce-intent refs landing on Nearby lose checkout — acceptable since these are stale references, not live flows.
- [x] **0.5.3 `sku_ceilings` enforcement scope** — **Phase 1: UI only**. Render "5 product slots" in components; enforcement backlogged per packaging-truth precedent. Add `TODO` comment in `public-pricing.ts`. Zero of 177 free tenants currently exceed 5 — safe to pin ceiling without grandfathering.
- [x] **0.5.4 Claim-screen copy doc** — **Marketing owns `SIGNUP_WIZARD_COPY.md`**. Goes through `NARRATIVE_COPY_APPROVAL_MATRIX.md` gate per D7. Covers: 5-package + Established flow, "Recommended" badge logic (re-point from `presence`-primary), trial terms summary (D8), `SurfacePicker`/`SeedMatchCard`/`TierRecap` copy.
- [x] **0.5.5 Illustration ownership** — **Design Lead owns all 10 (ILL-01–10)**. Uses Hallmark skill for line-art SVGs per §15.3 style guide. Single owner ensures consistent style; briefings scheduled in Phase 1 kickoff.
- [x] **0.5.6 Profile claiming platform audit** — **Engineering grep audit (2-hour timebox)**. Search for FB/Yelp/Apple/Bing claim code; output `CLAIM_PLATFORM_AUDIT.md` with ✅/❌ per platform. Copy softens to "we help you claim" for unconfirmed platforms.
- [x] **0.5.7 `merchant_proof` CMS schema** — **Adopt spec Appendix B schema + additions** (`incentive_disclosed`, `founding_merchant` badge flag). ⚠ Correction: Appendix B as written does NOT include `incentive_disclosed` — schema = Appendix B fields + the D6 disclosure fields. `isComposite` stays in schema but all rows ship `false` per D6. Seed 10 founding merchant rows before Phase 2 ships `MerchantProofStrip`.
- [x] **0.5.8 `custom_domain_addon` grant spec** — **Mirror `gbp_managed_service` grant pattern exactly** (migration 367). Companion grant gives `storefront_domains_custom_domain` capability key (⚠ corrected key name — verified against `capability_modules.storefront_domains`). Zero new machinery; renewal via `bsaas-renewal`.
- [x] **0.5.9 Per-location billing feasibility** — **Run 0.7 check first; decide Phase 4 scope based on result**. Don't design Phase 1 components for line items if `SubscriptionBillingService` can't support. Phase 1 shows "Talk to us" for multi-location if billing check fails.
- [x] **0.5.10 Sales/investor copy register** — **Create minimal `SALES_COPY_REGISTER.md` (10 key phrases)**. Covers divergent phrases only: ARPU, NRR, CAC, pilot program, volume discount, dedicated CSM, custom SLA, partner co-sell, revenue share, wholesale discount. Full parallel matrix deferred to Phase 5.

- [x] **Voice-guide alignment (MERCHANT_VOICE_GUIDE.md, team-authored)** — ✅ enforced side done (2026-12-17): `BANNED_PHRASES` extended with §4 additions (powerful/comprehensive/elevate/best-in-class/industry-leading/next-level/ecosystem/headless/composable/api-first/provisioning/onboarding/"digital presence"/"online visibility"/"excited to announce") — shipped zero-debt after fixing 2 "powerful" hits; `pnpm test:banned-phrases` script added (§8 checklist dependency). §4 words with identifier/legit-copy collisions (platform, solution, tenant, omnichannel, instance) documented as review-time guidance, not lint-enforced. **⚠ §7 ladder table diverges from capability truth — 6 claims false today** (witness-verified): Nearby "unlimited products" (75 slots), Nearby "review monitoring + AI responses" (gbp_management lives on professional/enterprise only), Seen "editorial & immersive layouts" (storefront bag has classic only — and creates an inversion vs Get Established's grant set), Sales "own domain included" (omnichannel has platform_subdomain only — D9 add-on), Sales "Toast" register (no toast keys exist), Scale "multi-location inventory/orders/staff" + "per-location pricing" (professional carries zero org/multi-location keys; D4 machinery doesn't exist). Also flagged: Get Found "claim & verify your Google listing" conflates platform listing with GBP; guide's own §4/§7 text uses banned word "unlocks". **§7 guide edits applied 2026-12-17** — copy-fix rows corrected to witness truth (Nearby "75 product slots" + "products synced to Google", Seen "designed layouts, gallery & hours", Sales "Clover, Square, NRS" + "own domain +$10/mo", Scale repositioned to true keys — own domain included via `storefront_domains_flexible`, GBP review management, social posting, design flexibility; multi-location moved to the Talk-to-Us hook). **Open decisions settled 2026-12-17 (interactive walkthrough):** (a) **Seen layouts → BSaaS add-on, not bag grant** — migration 398 `design_layouts_pack` bundle ($10/mo → `storefront_layouts_editorial` + `_immersive`) shipped to local+prd; storefront bag stays classic-only, Established's design retains its premium edge, engagement gate admits storefront tenants and keeps gateway tiers out. (b) **Deposits → already live** — audit correction: `commerce_deposit_only` was absent from omnichannel BUT `commerce_flexible` is enabled, and `deposit_enabled = (deposit_only || flexible)` — deposits work on Get Sales today (mode='flexible'); no migration needed, guide row restored to "Deposits, full payments & QR ordering". (c) **Sales domain → keep D9 $10/mo add-on** — Scale's included-domain differentiation preserved; no change.
- [x] **Gate:** ✅ (2026-12-17). `checkapi` + `checkweb` exit 0; all 10 tier contract suites (118 tests) green against fresh prd witness; web suite green (946 tests). API suite shows 35 pre-existing environmental failures — stale local Doppler DB creds → prisma auth errors → ECIRCUITBREAKER timeouts, a pre-existing route-lint param-shadowing violation in `directory-presence-admin.ts` (file untouched by this work), and expired confirm-link fixtures; none in touched files. **Migration 397 — ✅ SHIPPED 2026-12-17** (operator applied to prd + pushed staging→main). Post-apply verified: dp's active storefront keys on prd = `storefront_enabled`, `storefront_retail`, `storefront_domains_enabled` only — veto gone, Established grant path live. Refined veto finding: dp carries four veto rows (`storefront_disabled`, `storefront_gallery_disabled`, `storefront_opt_disabled`, `storefront_qr_disabled`) but on **prd only `storefront_opt_disabled` is active** — the rest are `is_enabled=false` (which is also why dp storefronts render today despite `resolveStorefrontState`'s `masterDeactivate`; local bags are stale — all four active — a pre-existing local/prd divergence, not introduced here). `storefront_domains` is NOT covered by the opt_disabled fallback (`StorefrontDomainsResolver.ts:22`), so domains grants already worked. Removing the single active veto clears the full Established grant path — the migration ships an in-transaction precondition guard that aborts if dp's bag drifts to carry positive keys in the vetoed modules.

## 2. Phase 1 — Foundation Components (spec §17 Phase 1, adjusted for 5 packages)

New files per spec Appendix A, all registered in `surface_files` (0.3). Note: spec's `ThreePackageSelector` becomes `PackageSelector` — renders 5 subscription rungs + the Get Established one-time card (visually distinct, "One-time payment" badge, per spec §2.5's add-on card style rule).

- [x] `apps/web/src/lib/tiers/public-pricing.ts` — `PUBLIC_PACKAGES`/`PUBLIC_ADDONS`/`ADDON_PRICING` (shipped 0.3) + **PUBLIC_FEATURES + CAPABILITY_MATRIX + PACKAGE_SLOT_COUNTS** added 2026-12-17 — every cell witness-verified vs prd tier bags; add-on cells only where à-la-carte purchasable (non-dp tiers are open-market).
- [x] `components/merchant/PackageSelector.tsx` — 5 subscription rungs + Established one-time card (distinct dashed/amber card, "One-time payment" badge); per-card `cta_click` tracking; `highlight`/`showEstablished` props.
- [x] `components/merchant/AddOnsStrip.tsx` — PUBLIC_ADDONS band incl. `design_layouts_pack` (398).
- [x] `components/merchant/MerchantProofStrip.tsx` — props-driven off `merchant_proof_list` rows only; empty → renders null (D6); Founding Merchant badge + incentive disclosure footnote. **Phase 2 wiring needs a public proof endpoint.**
- [x] `components/merchant/TrialTermsCard.tsx` — D8 copy (14 days / no card / ends as Get Found).
- [x] `components/merchant/CapabilityMatrixModal.tsx` — ui/Modal + CAPABILITY_MATRIX table (✓ / +add-on / —, slot counts rendered from PACKAGE_SLOT_COUNTS).
- [x] `components/merchant/ServiceLayerStrip.tsx` — six layer badges (Presence→Found, Catalog→Nearby, Storefront→Seen, Reputation→Seen add-on·Scale, Commerce→Sales, Multi-Loc→Scale talk-to-us).
- [x] `components/commerce/CommerceFAQ.tsx` — 5 verified answers (register neutrality, no-commission, deposits, POS migration, QR pickup); zero unsourced stats.
- [x] `/auth/signup?package=` / `?addon=` param wiring — `?package=` maps via `PUBLIC_PACKAGES[].tierKey` (established→`directory_presence`, `?tier=` still wins); `?addon=` list + `packageKey` persist into `Phase1Data` (`requestedAddons`, `packageKey` fields added) for post-signup upsell.
- [x] **Signup wizard realignment** — SurfacePicker already on the package model post-0.6; `MODE_UNLOCK_COPY`/taglines corrected to truth (reviews→add-on on Seen; Scale→"Every tool, all included"); `TierRecap` now shows D8 terms ("14-day free trial · no card required · ends as Get Found" / "Free. No cost, always."). **Bonus truth-sweep 2026-12-17**: fixed live false claims — Seen cards everywhere claimed "Google review monitoring + AI-drafted responses" but `gbp_management` keys live only on professional/enterprise (reframed as add-on — purchasable via GBP SKUs); Sales "custom domain included" → +$10/mo add-on; Scale "Multi-location"/"per-location" claims → verified-keys copy on `/features`, `/place/about`, `FeaturesShowcase`, `ENTRY_PRESENCE_MODES`, `FALLBACK_PRESENCE_MODES`.

## 3. Phase 2 — Core Pages (spec §17 Phase 2) — ✅ DONE (2026-12-17)

- [x] `/features` — ✅ PackageSelector (5 rungs + Established card) + AddOnsStrip + CapabilityMatrixModal + ServiceLayerStrip + MerchantProofSection; dead `tiers` array removed. New public endpoint `GET /api/public/merchant-proof` (`routes/merchant-proof-public.ts`, `$queryRaw`, published rows only) mounted at `/api`.
- [x] `/place/about` — ✅ image-rich cards kept (they mirror the claim-upgrade contract); labels corrected, `TrialTermsCard` + service `AddOnsStrip` + `/getting-started` link added. `getting-started/page.tsx` created (3-step + TrialTermsCard + PackageSelector; Phase-3 item pulled forward because the link needed a real page).
- [x] `/why-visibleshelf` — ✅ tl;dr block after hero + ServiceLayerStrip section + `MerchantProofSection` (shared fetch component, extracted from `/features`; renders nothing without real proof rows — D6).
- [x] Homepage — ✅ spec §11 verbatim: `LandingHero` CAPABILITIES → 3 phrases ("Claim your free listing." / "Connect your inventory." / "Put your products on the map.") + new subcopy; `PlatformSummaryBand` pillars renamed (The problem we solve / How it should work / What you get) with §11.3 body copy; ServiceLayerStrip + MerchantProofSection between NarrativeSpineBand and PlatformHomeClient.
- [x] **POS-neutral sweep** — ✅ catalog paths already peers (Clover/Square/NRS/wizard/CSV/QuickStart); FeatureSubnav had no Clover badge. Fixed Clover-first phrasing per spec §124/§128: `/features` hero + closing CTA + bullet, `/features/commerce` CTA, `PlaceAboutClient` (2 hits), `PlatformSummaryBand`, `MultiLocationSections`, `WhySections` → "Clover, Square, NRS pricebook, or your own spreadsheet" / "POS integration".
- [x] Profile-claiming language — ✅ verified: marketing surfaces claim no multi-platform claiming; "Google, Yelp, and Apple Maps" line in `PlaceAboutClient` is problem-description (they see only a category label — true), GBP scoped correctly elsewhere.
- [x] **Hover states** — all new cards carry the directory convention (`transition-all duration-200`, border→teal-400 + shadow-md); CapabilityMatrixModal rows `hover:bg-slate-50`.
- **Gate:** `checkweb` + `checkapi` exit 0; 124 files / 943 tests green (banned-phrase, price, surface guards all pass).
- **Deferred note:** `MultiLocationSections` still contains unverified "multi-location inventory visibility" claims — whole page needs D4 machinery (Phase 4); made POS-neutral only.

## 4. Phase 3 — Feature Pages + Onboarding (spec §17 Phase 3) — ✅ DONE (2026-12-17)

- [x] Standard template on all 5 `/features/*` pages — §14.1 tail (ServiceLayerStrip → MerchantProofSection → TrialTermsCard → PackageSelector + AddOnsStrip) inserted between Sections and Related/CTA on catalog, visibility, storefront, multi-location, commerce (+ CommerceFAQ on commerce).
- [x] `/getting-started` page (+ILL-04) — shipped in Phase 2.
- [x] ILL-03 four-paths on `/features/catalog` — under the paths table.
- [x] Illustrations — new `public/images/marketing/illustrations/`: ILL-01 (package halos → `/features` pricing), ILL-03, ILL-04 (getting-started), ILL-05 (trial states → inside TrialTermsCard), ILL-06/07 (deposit + return flows → commerce FAQ), ILL-08 (multi-location growth). ILL-02 resolved as per-add-on lucide glyphs in AddOnsStrip (data-driven, matches the real catalog); ILL-10 already satisfied (ServiceLayerStrip lucide icons). **ILL-09 avatars deferred** — no merchant_proof_list rows exist yet; the strip renders nothing until real proof lands.
- **Gate:** `checkweb` exit 0; 124 files / 943 tests green.

## 5. Phase 4 — Multi-Location + Polish (spec §17 Phase 4)

- [ ] `/features/multi-location` — Get Scale + per-location pricing (D4), single-store growth framing, ILL-08
- [ ] Billing: per-location line items + "talk to us" at 10+
- [ ] Cross-link audit (every page → /getting-started + selector)
- [ ] Banned-phrase sweep (§16.2) + required definitions (§16.3)
- [ ] Accessibility review of all new components (SVG `<title>`/`<desc>` per §15.3)

## 6. Phase 5 — Proof + GTM (spec §17 Phase 5 + repo spec §19–21)

- [ ] Harvest Founding Merchant testimonials into `merchant_proof`; `/customers/[slug]` case studies
- [ ] Seed-claiming engine (§19.1.1) — already has machinery: outreach touches, claim tokens, prospect queue
- [ ] Social playbook activation (§21)
- [ ] Launch Pack / Managed+ operational capacity check before attach prompts go live (spec's own risk table) — the founding cohort IS the capacity pilot

---

## Contract & test impact inventory

| Surface | What breaks/changes |
|---|---|
| `shared/tier-contract.json` | Fixture-first edit (0.3) — everything else follows |
| `apps/web/src/lib/tiers/tier-features.ts` | `TIER_PRICING.storefront`→49, `TIER_DISPLAY_NAMES` sync (5 names) |
| `entry-presence-tier.test.ts` | pins `TIER_PRICING.presence=29`, `directory_presence=0` — add `storefront=49` pin; presence stays pinned (tier exists, just inactive) |
| `tier-contract-order.test.ts`, `tier-inheritance.test.ts`, `tier-trial-map.test.ts`, `tier-defaults.test.ts` | fixture drift assertions — demoted tiers keep order membership + closure edges |
| `apps/api/src/services/__tests__/tier-*`, `mv-shape-lint`, `tier-doc-generation` | fixture↔DB witness; regenerate modules + doc blocks |
| `FeaturesShowcase.test.ts` | pins triad surface labels — update when ENTRY_PRESENCE_MODES remaps to packages |
| `no-hardcoded-tier-prices.test.ts` | new components must use `PUBLIC_PRICING`, no literals; check KNOWN_DEBT/allowlist |
| MV trial_map CTE (migration 332 pattern) | verify demoted tiers' trial wrappers still resolve (tenants mid-trial on commitment/ecommerce) |
| `settings/offerings` + admin `tier-system` pages | render full ladder incl. legacy — confirm graceful handling of inactive tiers |

## Risks

| Risk | Mitigation |
|---|---|
| `presence` tenants lose checkout or get +$120/mo | D2 fallback: grandfather on legacy tier if price-honoring isn't implementable |
| Appendix C promises capabilities that don't exist (auto-response, benchmarking, FB/Yelp/Apple claiming) | 0.2 verification queue gates every bullet — roadmap items excluded from package copy until real; package reputation claims limited to GBP-scoped truth |
| Composite testimonials read as fabricated endorsements (FTC) | Eliminated by D6 — real founding merchants only, participation-incentivized, disclosure published; strip doesn't render without real rows |
| Incentivized testimonials read as bought praise | Incentive attaches to participation/honest feedback, never positive content; explicit disclosure on the published quote; modest incentive (waived setup, not free subscriptions) |
| Claim/marketing mirror drifts | 0.6 in Phase 0, not Phase 2; `FeaturesShowcase.test.ts` catches label drift |
| Demoted tiers still purchasable via old links/admin paths | Admin demo-tenant + tier-system pages audited in Phase 0/4 |
| Billing price is hardcoded per tier somewhere outside `subscription_tiers_list` | 0.7 check before migration |
| Get Scale ($199 professional) vs organization ($499) overlap | Scale is the published rung; org/enterprise remain the unpublished sales-assisted path — Phase 4 finalizes the seam |

## Spec Gap Sweep (2026-12-11)

Findings from auditing the spec against the codebase + prd DB. Grouped by severity.

### Blockers — claims that are false today and must not publish as written

| Spec claim | Reality | Required action |
|---|---|---|
| "Platform takes 20% of deposit" (CommerceFAQ) | `platform_fee_percentage` = 0.00 on all 194 tenants; the fee columns exist but are unused | Either set the fee policy in config first, or change copy to the verified claim "no commission on in-store sales" |
| Reputation suite: review requests, sentiment alerts, competitor benchmarking (Appendix C, §5.5) | `reputation_options` module = only `testimonial_display`. Real keys are `gbp_directory_reviews` + `gbp_ai_response` (Google-only) | Package copy limited to "Google review monitoring + AI-drafted responses"; rest is roadmap or Managed+ service labor |
| Profile claiming on "Google, Facebook, Yelp, Apple Maps, Bing" (§5.4, all packages) | Only GBP integration exists (`gbp-*` services). No FB/Yelp/Apple/Bing claim machinery found | Copy must say "we help you claim" (guided/service framing), not platform-automated claiming |
| "Live chat in dashboard (M-F 9-6 ET)", "Free 15-min setup call", "Video walkthroughs" (§7.2) | No chat/booking infra found (`calendly`/`intercom`/live-chat greps empty). Consultative-call spec exists but no scheduler wired | Soften to "book a setup call" via existing contact path, or stand up tooling before publishing |
| "85%+ completion rate" for deposits (§8.3) | No source; no data exists to measure it | Cite-or-strip per matrix precedent |
| "5 free product slots" | No `directory_presence` SKU ceiling exists; verified 0 of 177 free tenants currently have products | Pin `sku_ceilings.directory_presence = 5` (safe — zero current tenants affected); enforcement backlogged per packaging-truth precedent |

### Structural gaps — spec misses these entirely

| Gap | Impact | Fix in plan |
|---|---|---|
| Spec says "7 tiers across 2 layers" | Actually 10 active tiers / 4 layers | Cosmetic; corrected in mapping detail |
| "Prices hidden behind `money('key')`" | `money()` reads `TIER_PRICING` — single source, enforced by `no-hardcoded-tier-prices.test.ts` which forbids literals | §3 rewritten: `PUBLIC_PRICING` constant satisfies both; literals stay banned |
| No Phase 0 (DB/fixture/billing work) | Spec file list is web-only; reprice + demotions + BSaaS SKUs need a migration (next free: **395**) | Phase 0 added |
| Claim-screen mirror contract | `ENTRY_PRESENCE_MODES`/`SurfacePicker`/`SeedMatchCard`/`TierRecap`/`FeaturesShowcase` must mirror marketing — spec Appendix A omits all | 0.6 + wizard realignment item |
| `expired_trial` proxies limits to `presence` — which is being demoted | Expired-trial behavior could silently change/break | Add to 0.2: repoint expired_trial limit-proxy to `directory_presence` or `storefront` before demotion, or keep `presence` bag populated |
| trial_* wrappers for demoted tiers (`trial_presence`, `trial_commitment`, `trial_ecommerce`) | `trial_selected_tier` may reference them | Repoint trial selection to surviving keys in 0.6 |
| Product UI outside marketing (`WhatYouCanDo`, `tenant/[id]` upgrade prompts, `settings/offerings`, admin `tier-system`/`demo-tenants`) renders tier names/prices | Auto-update via TIER_* constants, but copy/labels referencing demoted tiers go stale | Add "in-product tier surface sweep" to Phase 2 |
| §18 metrics: all baselines TBD | Targets unmeasurable without instrumentation | 0.8 |
| "15-min setup call" / "live chat M–F 9–6" / "video walkthroughs" | No scheduling/chat infra; videos don't exist | Defer to Phase 4 or stand up tooling first |
| Illustrations: 10 SVGs, no owner | Hallmark skill can generate line-art SVGs per §15.3 style guide | Assign in Phase 1 kickoff |
| Spec's other ~20 capability modules (flyer, social posting, chatbot, coupons, wholesale…) | Not in any package column — silently excluded from marketing | Intentional per "modular" principle; confirm no package bullet implies them |

## Open items for operator — ALL RESOLVED 2026-12-11

| # | Question | Decision |
|---|----------|----------|
| 1 | `directory_presence` product slots | **LOCKED: 5 slots.** Grandfather existing >5 free tenants when enforcement lands; count them in 0.2 before pinning `sku_ceilings.directory_presence` |
| 2 | `presence` migration terms | **RESOLVED** — 0 tenants on presence/commitment, 1 on ecommerce (hand-move to omnichannel). No migration machinery |
| 3 | Reputation keys | **RESOLVED** — package copy is GBP-scoped only ("Google review monitoring + AI-drafted responses" via `gbp_directory_reviews`, `gbp_ai_response`); requests/sentiment/benchmarking are roadmap. Launch Pack/Managed+ carry the broader story as service labor |
| 4 | Display names | **LOCKED: uniform "Get X"** — Get Found / Get Nearby / Get Seen / Get Sales / Get Scale + Get Established |
| 5 | Get Scale anchor | **LOCKED: `professional` @ $199** published; `organization`/`enterprise` stay unpublished sales-assisted |
| 6 | Get Established pricing | **LOCKED: $249 one-time + $99/yr Site Care** |
| 7 | Get Established capability set | **LOCKED: editorial + immersive layouts, gallery, hours, platform subdomain; no custom domain, no catalog/checkout keys** (0.9 render audit verifies) |
