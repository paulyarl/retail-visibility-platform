# Narrative Restructure — Remainder Spec

**Status:** Ready for execution — copy decisions are final via matrix §12; factual verification remains inside Workstream E and gates only the affected copy rows.
**Date:** 2026-12-10
**Parent spec:** `docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md` — still draft for later slices; for this remainder pass, matrix §12 supersedes conflicting draft language.
**Decisions source:** `docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md` §12 approval record.
**Precedence:** matrix §12 > matrix header > parent-spec draft language for copy decisions covered here.

## Context — what already shipped

- Commerce: deposit-size copy corrected to the configured range (15% default, 5–50% configurable); Baymard pickup citation added.
- Multi-location: $50K build-cost line and hours-saved tiles removed; propagation model retained.
- Ceilings: triad, signup wizard, and claim copy aligned to packaging truth (presence 200 / discovery 75 / storefront 200); one residual "every surface" line is handled in Workstream G.
- Visibility: lede and GBP boundary note landed.
- Storefront: section tone and address-model copy landed.
- Catalog: numerics stripped to qualitative pending measured artifacts.
- CTA: "Claim your free listing" + search-first `/directory` routing landed on touched surfaces.
- Terminology/heroes: home hero and hub hero phrase landed; residual `Google SWIS`/seed drift is handled in Workstream G and the backlog note below.

## Workstream A — `/` narrative spine band

**Requirement:** render the approved six-stage system narrative as one compact specification rail between the settled hero and the existing proof tiles, per parent spec §7.1 slot 2 and matrix §2.

- Stage labels, sentence case: **Found → Claimed → Connected → Visible → Chosen → Measured**.
- Full §6.1 sentence lives here: "Found from public evidence. Claimed by you. Connected to your real inventory. Visible where nearby shoppers search. Chosen at your counter. Measured as demand."
- The Measured stage carries the approved weakened hedge: "should help you understand what discovery is producing" — do not strengthen it until the §21 measurement audit exists.

**Placement decision (resolved):**

- Add a presentational `NarrativeSpineBand` component under `apps/web/src/components/landing/`.
- Render it in `apps/web/src/app/(platform)/page.tsx` immediately after `PlatformSummaryBand`, inside the existing `!signedIn` SSR branch, so the canonical spine is present in server HTML.
- Render the same component in `PlatformHomeClient` only inside the existing `showHero` stale-cookie fallback, so public visitors with stale auth cookies still see the public intro treatment. Do not add a new auth check or mounted-gate the canonical SSR path.
- The pre-existing `PlatformSummaryBand` fallback gap in `PlatformHomeClient` is out of scope; do not expand this workstream to fix it.

**Hallmark constraints:** static markup (no `framer-motion` opacity-0 intro), sentence case, compact rail, ruled separators per `vs-home-redesign.css` precedent. Use utility classes where possible; add scoped CSS only if needed.

**Assets:** `apps/web/src/app/(platform)/page.tsx`, `apps/web/src/app/(platform)/PlatformHomeClient.tsx`, new `apps/web/src/components/landing/NarrativeSpineBand.tsx`, `apps/web/src/app/(platform)/PlatformSummaryBand.tsx` (terminology residual only), `apps/web/src/app/vs-home-redesign.css` / `apps/web/src/app/globals.css` only if custom styles are required.

## Workstream B — `/place/about` canonical system paragraph

**Requirement:** render approved §6.2 copy verbatim as the system narrative for the claim → connect → live ladder, per matrix §3.

**Placement decision (resolved):** insert the paragraph inside `vs-place-about-ladder`, directly after the three-step rail and before `vs-place-about-control` (`PlaceAboutClient.tsx` ~lines 180–222). Preserve the ladder, state gates, and `place-about-connect.test.ts` contract.

**Truth rules:** keep the two-moment "live" distinction; do not imply Google visibility is instant; do not rank Clover/Square above NRS, item wizard, or merchant-built CSV.

**Assets:** `apps/web/src/app/place/about/PlaceAboutClient.tsx`, `apps/web/src/app/place/about/place-about-connect.test.ts`, `docs/LocalBiz/CONNECT_LADDER_COPY_SPEC.md` (read-only reference).

## Workstream C — `/features` hub recomposition

**Requirement:** compress the Invisible Shelf essay, decompose the legacy feature grid per parent spec §12.2, and make the hub a routing atlas rather than a 21-card grid.

**Resolved decisions:**

- Do **not** recreate one card per legacy feature. Use the parent §12.2 extraction map: five detail-page chapter cards (catalog, visibility, storefront, commerce, multi-location) plus measurement/matrix reference links where approved.
- Several legacy cards route to non-detail destinations (measurement, reference, matrix); do not force them into detail-page links.
- `.vs-features-page` already has Hallmark-style rules in `vs-home-redesign.css`; the gap is missing waiver/critique and reduced-motion coverage for that scope. Extend the existing `.vs-home-redesign` reduced-motion/focus treatment to `.vs-features-page` (or add an equivalent scoped block) rather than duplicating styles in `vs-feature-pages.css`.
- Hub hero: keep the approved headline "Make your physical shelves visible." Move the second line ("From first listing to full local commerce.") out of the `<h1>` into the supporting paragraph or remove it.

**Assets:** `apps/web/src/app/features/page.tsx`, `apps/web/src/components/features/FeatureSubnav.tsx`, `apps/web/src/app/vs-home-redesign.css` / `apps/web/src/app/vs-feature-pages.css` only if a deliberate scope migration is chosen, parent spec §9.2/§12.2 (read-only reference).

## Workstream D — `/features/catalog` intake-path recomposition

**Requirement:** replace the ranked "Old Way / Better, But… / A quicker way" comparison block with peer intake paths per matrix §5 and parent spec §10.1.

**Resolved decision:** this is a recomposition, not a reorder. `CatalogSections.tsx` currently has three ranked cards (barcode scanning, CSV import, quick-start wizard); Clover/Square/NRS/item-wizard peer cards do not exist as a separate block. Recompose into peer paths covering at least:

- Clover POS connection
- Square POS connection
- NRS pricebook
- item wizard / manual entry
- merchant-built CSV
- barcode scanning + quick-start wizard as a generate-then-enrich workflow (not a competitor)

Use a specification table or peer cards with input/output/freshness/requirement/tier columns where feasible. Remove ranking language and "old way" framing.

**Assets:** `apps/web/src/components/features/catalog/CatalogSections.tsx`, `apps/web/src/app/features/catalog/page.tsx` (metadata/anchors only if needed).

## Workstream E — factual verification rows

These rows stay VERIFY-held until the noted evidence is recorded; do not publish copy ahead of verification.

1. **Trial/billing claims on `/features`:** verify "Cancel during the trial with no charges", "read-only visibility mode", and "full access to tier features" against billing resolver + read-only fallback behavior before keeping. Cite the inspected service/test in the completion notes.
2. **Deposit forfeiture split:** backend truth is fixed, not a range. `apps/api/src/utils/deposit-calculator.ts` `calculateForfeiture()` uses `PLATFORM_FORFEIT_FEE_PERCENT = 20` / retailer `80` (`MIN`/`MAX` constants are not used by that path). Update `CommerceModelSections.tsx` copy from "20-25%"/"75-80%" to exact copy such as "Platform fee: 20% of a forfeited deposit" / "Retailer receives the remaining 80%". Do not conflate with the separate deposit-size range (15% default, 5–50% configurable).
3. **QR tracking wording:** real instrumentation exists (`useQrScanTracking` → `/api/public/qr-events` → `qr_scan_events` → `qr_analytics`), but "Trackable campaigns" is broader than scan analytics. Replace the public bullet with "QR scan analytics" (or equally precise wording) in `VisibilitySections.tsx`; mirror the same correction in `apps/web/src/app/(platform)/settings/offerings/page.tsx` for consistency only — do not redesign that page.
4. **Address-model paragraph:** already approved as drafted; confirm it still matches `resolveStorefrontCanonical` before publishing.

## Workstream F — entitlement ceilings

**Decision (resolved): record backlog only.** Presence/discovery/storefront product-count ceilings (200/75/200) are packaging truth with zero enforcement today. Do not implement enforcement in this copy pass.

**Backlog record:** add a completion-note entry stating that entitlement ceiling enforcement is required to make system truth catch up to packaging truth, fixture-first (`shared/tier-contract.json`), with resolver/service tests. Reference matrix §11 verdict 1.

## Workstream G — residual approved-copy drift

Sweep only the residuals below; do not attempt a whole-app terminology rewrite in this pass.

- `apps/web/src/app/(platform)/PlatformSummaryBand.tsx` line ~36: replace leading "Google SWIS" with Google Search/Shopping/Maps phrasing per §6.3.
- `apps/web/src/app/features/commerce/page.tsx` line ~101: same CTA fix ("from Clover POS to Google Search, Shopping, and Maps").
- `apps/web/src/app/place/about/PlaceAboutClient.tsx` line ~355: tighten "Every surface carries up to 200 products" so it does not contradict the approved discovery ceiling of 75.
- `apps/web/src/app/features/page.tsx` legacy feature grid: removed/recomposed under Workstream C; ensure no `Google SWIS`-leading copy survives there.
- Record remaining §1.2 terminology residuals outside touched surfaces (`/place` index/proof strip, claim client, FAQ, `/solutions/clover-storefront`, settings offerings, tier table labels) as backlog items unless they are definitional uses that should remain.

## Out of scope

- `/why-visibleshelf` copy — verify-first hold per matrix §10. **RESOLVED 2026-12-16:** per-claim audit recorded in matrix §10 results — real-time→automated sync and Clover-universal→POS-neutral corrections applied in `WhySections.tsx`; thesis/moat claims conform under the North Star precedent; no invented market sizing present.
- Slice 6 control-plane work.
- Whole-app §1.2 terminology sweep beyond Workstream G residuals.
- Entitlement ceiling enforcement (Workstream F backlog only).

## Verification contract

- Typecheck: `pnpm checkweb` from repo root. Run `pnpm checkapi` only if API/shared files are touched.
- Targeted tests: run the web Vitest files covering touched contracts, at minimum `apps/web/src/app/place/about/place-about-connect.test.ts`, `apps/web/src/components/features/commerce/CommerceModelSections.test.ts`, and `apps/web/src/components/FeaturesShowcase.test.ts`; add any new/updated copy-contract tests created by this pass. Do not require the full suite to be clean if unrelated baseline errors exist — report new errors only.
- Hallmark lint: use the script path directly, e.g. `node C:/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs <changed files> --render --url http://localhost:3000/<route>`. Bare `sloplint` is not on PATH.
- SSR/content probes: for Workstream A, verify the spine copy appears in server-rendered HTML for a signed-out request and in the stale-cookie fallback path.
- Completion notes must record: verification evidence for Workstream E rows, the Workstream F backlog entry, and any residual terminology items deferred to backlog.

## Pickup — execution brief

```
Execute docs/LocalBiz/NARRATIVE_COPY_PASS_REMAINDER_SPEC.md. First read
docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md §12 (all copy decisions are
final there — do not re-litigate) and the parent spec
docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md §6.2/§7/§10/§12.2.
Workstreams A–D and G are composition/copy work; E is verification-gated;
F is a backlog record, not implementation. Verify per the spec's verification
contract. Do not touch /why-visibleshelf copy (verify-first hold) or Slice 6.
```

## Completion notes (2026-12-10 execution)

- **Workstream A:** `NarrativeSpineBand` added under `components/landing/`; rendered in `(platform)/page.tsx` after `PlatformSummaryBand` inside `!signedIn` and in `PlatformHomeClient`'s `showHero` stale-cookie fallback. SSR probe: spine sentence, all six stage labels, and the weakened measured hedge present in signed-out HTML at `/`.
- **Workstream B:** §6.2 canonical paragraph rendered verbatim inside `vs-place-about-ladder` after the three-step rail (`vs-place-about-system-narrative` style added to `vs-place-about.css`). `place-about-connect.test.ts` passes unchanged.
- **Workstream C:** `/features` hub recomposed — essay compressed to a tile linking `/why-visibleshelf`; legacy `features`/`featureCategories` arrays and undifferentiated grid removed; six capability-chapter cards route to the five detail pages plus `#capabilities` (measurement/operations reference); standalone commerce link card removed as redundant; H1 second line moved into the supporting paragraph; `.vs-features-page` added to reduced-motion, focus-visible, :active, and :disabled coverage in `vs-home-redesign.css` with Hallmark waive stamps for approved trial copy and CSS-provided interactive states.
- **Workstream D:** ranked "Old Way / Better, But… / A quicker way" block replaced with a peer intake-path specification table (Clover, Square, NRS pricebook, item wizard/manual entry, merchant-built CSV, Quick Start + barcode scanning); old/new time-savings panel replaced with qualitative generate-then-enrich copy; catalog numerics ("50 products", "hours", "$25/hour") removed.
- **Workstream E evidence:**
  - Trial/billing: merchant-facing `POST /api/tenants/:id/trial-setup` activates a 14-day `trial_*` tier with no payment method (`paymentMethodId` optional); "No credit card required", "Cancel during the trial with no charges", and "read-only visibility mode" (frozen-account middleware in `subscription.ts`/`tier-access.ts`) verified true. The payment-method-required path (`TrialManagementService` via `/api/admin/trials/start`) is admin-initiated, not the signup flow.
  - Deposit forfeiture: `calculateForfeiture()` uses fixed `PLATFORM_FORFEIT_FEE_PERCENT = 20` / retailer remainder 80%; copy updated to "20% of deposit" / "remaining 80%".
  - QR: `useQrScanTracking` → `/api/public/qr-events` → `qr_scan_events` → `qr_analytics` verified; "Trackable campaigns" replaced with "QR scan analytics" on the visibility page and mirrored in `settings/offerings`.
  - Address model: verified against `resolveStorefrontCanonical` (custom domain > subdomain > path; one active custom domain per storefront).
- **Workstream F backlog record:** entitlement ceilings (presence 200 / discovery 75 / storefront 200) are packaging truth with zero enforcement. Follow-up required: fixture-first edit to `shared/tier-contract.json`, then resolver/service ceilings + tests (matrix §11 verdict 1).
- **Workstream F enforcement (2026-12-11, cap-and-skip):** shared helper `apps/api/src/utils/sku-capacity.ts` (`getSkuCapacity(tenantId, { posIngress })`) resolves the effective ceiling once — `pos_ingress_max_skus` (NULL → `max_skus`, migration 380) for POS paths, `max_skus` via `TierService.getTierSKULimit` (trial-proxied) elsewhere, static `getSKULimit` fallback on lookup failure. Wired: Clover sync route + `clover-stock-sync` job + Square `CatalogSync` use `posIngress`; CSV/NRS `InventoryImportService`, `SupplierImportService`, `catalog-adoption`, `clone`, and `quick-start` wizard use the catalog cap. Bulk paths import-to-cap and skip the rest (counters surfaced: `limitSkipped`/`tierSkuLimit`/`skuLimitSkipped`/`skippedByCap`-style fields in summaries, sync-log `error_details`, and batch results); single-item paths return 403 `limit_exceeded`/`sku_limit_reached`. Updates to existing items never consume slots; skipped rows stay unmapped/uncreated and retry on the next sync after upgrade. `checkapi` clean; `product-routes-sku-limits` + `bronze-import-hook` + `InventoryImportService.watermark` tests pass. Note: `inline-items-crud.ts` POST /items still fails open on tier-lookup errors (pre-existing, single-item path).
- **Workstream F fixture leg (2026-12-11):** `shared/tier-contract.json` gained `sku_ceilings` (presence 200 / discovery 75 / storefront 200 — operator decision, matrix §11 verdict 1); `dump-tier-contract.cjs` now selects `max_skus`/`pos_ingress_max_skus`/`gmc_egress_max_skus`; witness regenerated from prd; migration `392_sku_ceiling_packaging_truth.sql` applied to **prd and stg** (discovery `max_skus` 200→75 — migration 352's triad-parity value predated the packaging decision); `tier-db-witness.test.ts` pins fixture↔DB ceiling parity + NULL pos_ingress; `tier-limits.ts` fallback updated (discovery 75, name 'Nearby'). Residual resolved same day: `apps/web/src/lib/tiers.ts` reconciled — `presence`/`seed_preview`/missing `trial_*` keys added to the union, triad entries corrected to canonical names/prices/ceilings (Nearby $29/75, Storefront $29/200, Storefront+ $59/200), all `maxSkus` aligned to the prd DB witness, trial entries now DERIVED from base tiers (cannot drift; `trialTarget` contract test still pins fixture `trial_map.canonical`), `getTierInfo` fallback corrected `starter`→`directory_presence` (sprint-plan 1.7), `getRecommendedTier` thresholds updated. `landing-page-tiers.ts` + `qr-tiers.ts` Records extended for the new union members. `checkweb` clean; web tier suites 73 pass.
- **Render-gate residual pass (2026-12-11):** homepage REFLEX 25 (prose measure ~94ch → `max-w-2xl` on `PlatformSummaryBand` paragraphs + spine paragraph) and 39b (tier tab buttons 76–80px → `min-h-11 inline-flex` + `[&_svg]:h-4` in `FeaturesShowcase` TabsMode; verified 44–46px live) resolved. `/features`: `text-[10px]`→`text-[11px]` (gate 75 cleared), showcase wrapper `py-8`→`py-16` (section-gap 59 improved), hero `min-h-[88svh] flex items-center` (44c — content-centered hero; checker still measures content bottom at 628px, residual). Remaining accepted: homepage hero 44c (100vh hero measures 930px — 30px fold overshoot, likely measurement artifact), `/features` 44c/59/75-adjacent WARNs, gate-40 "Start free trial" contrast artifact, F25 table (already scrollable + sticky first column), word-density NOTEs, and the stylesheet-wide gate-48 token FAILs (pre-existing, needs a token-system pass).
- **Workstream G:** `PlatformSummaryBand` and `/features/commerce` CTA now lead with Google Search/Shopping/Maps; `PlaceAboutClient` "every surface" line now distinguishes storefront/presence (200) from discovery index (75); hub legacy-grid SWIS leads removed with the grid.
- **Verification:** `pnpm checkweb` clean; targeted Vitest (`place-about-connect`, `CommerceModelSections`, `FeaturesShowcase`) 27/27 pass; SSR probes confirm spine (§7.1), §6.2 paragraph, capability chapters, and intake-path table in server HTML. Static `sloplint` grades touched files NOTE/DISMISSED/WAIVED when run with the stylesheet context (`globals.css` + page) — single-file runs lack the shared-CSS context and over-report 26a/26b/19.
- **Render gate (added post-merge):** `sloplint --render` executed against Playwright's headless Chromium (`CHROME_PATH` → `ms-playwright/chromium_headless_shell-1187`; Edge/Chrome absent). Real defects found and fixed: invisible CTA heading on `/features` (`h1–h4` ink override beating `text-white` on the `bg-neutral-900` band), focus rings at 1.00:1 on that band's CTA controls, scroll-container focus ring at 2.58:1 on the capability matrix, plan-tab buttons wrapping at 320/375px, and the same ink-on-flattened-gradient bug on `/` (`vs-directory-panel`/`vs-storefront-demo`/`vs-growth-showcase` text-white flips losing specificity to the dark-band exception — fixed with weighted overrides in `vs-home-redesign.css`).
- **Render residuals (backlog, pre-existing sections untouched by this pass):** gate-40 "Start free trial" 3.71:1 on `/features` is a checker artifact (computed style is white bg + ink text ≈15:1); gate-58 word-density and REFLEX items (icon-tile grid, hero slack, section gaps, 10px text, thin CTA section, off-screen table columns at 375px) on retained tier/matrix/footer sections; `/place/about` hero-block-count and word-density findings; homepage prose measure (25), control heights (39b), hero fold overflow (44c). `PlaceAboutClient` dash/buzzword/template findings are NOTE-grade in proper context and its prose is pinned verbatim by `place-about-connect.test.ts` — copy changes there require a test+matrix amendment, not a lint pass; left as accepted debt.
- **§1.2 terminology residuals:** resolved 2026-12-11 — `PlacesIndexClient`, `PlaceProductsProofStrip` (×3), `placeSections` map-pin note, `DirectoryClaimClient` (×2), `settings/offerings` (×2), `FeaturesShowcase` platform-mode subtext, and `feature-catalog` Clover/Square descriptions now lead with Google Maps/Search/Shopping phrasing. `TierComparisonTable`'s "Google Maps & SWIS (See What's In Store)" label is contract-canonical (sourced from `feature-mapping`/`content-consistency`/`chain-pricing`) — left for the entitlement-ceiling fixture pass. Definitional keeps unchanged: `/faq` SWIS definition, `/solutions/clover-storefront`, `PlatformHomeClient` "(via Google SWIS)" mechanism parenthetical, internal/admin/service-layer SWIS references.
- **Verify-first sweep (2026-12-16):** deposit forfeiture split confirmed — `calculateForfeiture()` uses `PLATFORM_FORFEIT_FEE_PERCENT = 20` / retailer remainder 80%, and Stripe forfeit path reads `platform_payment_config.deposit_forfeit_fee_percent` (DB default 20.0, max constant 25). `CommerceModelSections` breakdown now reads "20% of deposit (default)" / "remaining balance" (configurable-aware). Stale "10–15%" deposit claims corrected in `settings/offerings` (×2), signup wizard, `tipEngine`, `chain-pricing`, `content-consistency` (adminTerm + description), `TierComparisonTable` description. `TierComparisonTable` SWIS label resolved: coordinated rename across `feature-mapping`, `content-consistency`, `chain-pricing`, `TierComparisonTable`, `feature-catalog` → "Google Maps, Search & Shopping" / "See What's In Store" (program name kept spelled-out; `swis` internal id unchanged). Tier suites 73 pass; `checkweb` clean.
