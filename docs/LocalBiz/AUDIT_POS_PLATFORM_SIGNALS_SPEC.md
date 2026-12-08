# Audit POS & Commerce Platform Signals — Spec

**Status:** Draft (v1)  
**Date:** 2026-12-08  
**Owners:** Product / Intelligence / Outreach  
**Related Specs & Code:**
- `docs/LocalBiz/CLOVER_SWIS_MESSAGING_SPEC.md` (Store-driven vs. product-driven Clover pitch)
- `apps/api/src/services/triage/website-host-classification.ts`
- `apps/api/src/services/triage/signal-extractor.ts`
- `apps/api/src/services/directory/listingAttributes.ts`
- `apps/api/src/scripts/seed-business-audit-v2-templates.ts`
- `apps/api/src/scripts/seed-category-identification-template.ts`
- `apps/api/src/scripts/seed-intelligence-discovery-templates.ts`

---

## 1. Objective

Make **Business Audit**, **Category Identification Audit**, and **Intelligence Discovery Scan** aware of POS and online-ordering platform signals (**Clover, Square, NRS, Shopify, Toast, Lightspeed**) during the same research pass they already run — so the platform can automatically route merchants to tailored, platform-specific pitches (e.g. Clover Online Ordering's *store-driven* link vs. VisibleShelf's *product-driven* Google Maps discovery).

---

## 2. Canonical Signal Vocabulary (Reuses `observed_attributes`)

All three schemas (`business_audit`, `category_identification`, `intelligence_discovery`) already emit `observed_attributes` (`platform`, `key`, `label`, `source_url`, `as_of`), which `apps/api/src/services/directory/listingAttributes.ts` already ingests without any DB migration.

### Standardized `observed_attributes` Keys

| `key` | `label` | Observable Evidence (never inferred) |
|---|---|---|
| `pos_platform_clover` | `Uses Clover POS` | `clover.com/online-ordering/*` URL, Clover checkout/menu embed, or Clover ordering link on GBP/website |
| `online_ordering_clover` | `Clover Online Ordering` | Live `clover.com/online-ordering/<slug>` page |
| `pos_platform_square` | `Uses Square POS` | `*.square.site`, `squareup.com/store/*`, `checkout.square.site`, or Square embed |
| `online_ordering_square` | `Square Online` | Live `*.square.site` or `squareup.com/store/*` storefront |
| `pos_platform_nrs` | `Uses NRS POS` | `*.nrsplus.com` storefront or NRS/BR Club ordering link |
| `pos_platform_shopify` | `Uses Shopify` | `*.myshopify.com` or `cdn.shopify.com` storefront signature |
| `pos_platform_toast` | `Uses Toast POS` | `order.toasttab.com/*` or `*.toasttab.com` link |
| `pos_platform_lightspeed` | `Uses Lightspeed POS` | Lightspeed eCom/ordering embed or domain signature |

**Evidence-only rule:** Match the existing `observed_attributes` contract — never infer a POS from category, business name, or neighborhood. Only emit when a concrete URL, ordering link, badge, or page script is observed, and set `source_url` to that exact URL.

---

## 3. Prompt Directive Updates (All Three Passes)

Add a shared **"POS & Ordering Platform Signals"** instruction block to:

1. **Business Audit** (`apps/api/src/scripts/seed-business-audit-v2-templates.ts` / `business-audit-default-body.md`):
   - When inspecting GBP links (Website, Order Online, Menu), **social profile Links sections** (e.g., Facebook Details/Links showing `clover.com` or `*.square.site`), directory links, and the merchant's website HTML/links, record any observed POS or online-ordering platform (`clover.com/online-ordering/*`, `*.square.site`, `*.nrsplus.com`, `*.myshopify.com`, `*.toasttab.com`, etc.) in `observed_attributes` using the canonical `pos_platform_*` / `online_ordering_*` keys.
2. **Category Identification Audit** (`apps/api/src/scripts/seed-category-identification-template.ts`):
   - Extend the existing `observed_attributes` instruction (currently payments/accessibility) to also capture `pos_platform_*` and `online_ordering_*` when seen on GBP's Order/Website links, social profile **Links** blocks, or the business's web pages.
3. **Intelligence Discovery Scan** (`apps/api/src/scripts/seed-intelligence-discovery-templates.ts`):
   - Extend the `OBSERVED ATTRIBUTES` directive so newly discovered candidates carry `pos_platform_*` / `online_ordering_*` from the very first scan — enabling POS-aware triage and outreach before a full Business Audit is even run.

---

## 4. Deterministic URL/Host Classifier (`website-host-classification.ts`)

Complement LLM prompt observation with deterministic extraction in `apps/api/src/services/triage/website-host-classification.ts`:

- Add `detectPosPlatform(url: string | null | undefined): { posPlatform: PosPlatform | null; hasOnlineOrdering: boolean }`:
  - `clover.com` with path `/online-ordering/...` → `{ posPlatform: 'clover', hasOnlineOrdering: true }`
  - `*.square.site` or `squareup.com/store/...` → `{ posPlatform: 'square', hasOnlineOrdering: true }`
  - `*.nrsplus.com` → `{ posPlatform: 'nrs', hasOnlineOrdering: true }`
  - `*.myshopify.com` → `{ posPlatform: 'shopify', hasOnlineOrdering: true }`
  - `*.toasttab.com` → `{ posPlatform: 'toast', hasOnlineOrdering: true }`
- Expose this to `triage/signal-extractor.ts` and `outreach-openers/*` so even existing audited URLs (like `*.square.site` currently only tagged as `WC_BUILDER_SUBDOMAIN`) immediately yield a `posPlatform` signal.

---

## 5. Custom Pitch Routing (`outreach-openers/*`)

Once `pos_platform_*` is present in `observed_attributes` or `detectPosPlatform(websiteUrl)`:

- **Clover (`pos_platform_clover` / `online_ordering_clover`):**  
  *Store-driven → product-driven pitch:* "Your Clover Online Ordering catalog is already built, but it's store-driven — shoppers only find it if they know your URL. VisibleShelf connects read-only to Clover and puts your live products on Google Maps to bring new nearby shoppers to your store and online ordering link."
- **Square (`pos_platform_square`):**  
  "We noticed you're running on Square — VisibleShelf syncs your Square POS catalog straight to Google Maps local inventory with zero re-entry."
- **NRS (`pos_platform_nrs`):**  
  "We connect your NRS register catalog directly to Google Maps so local shoppers see what's in stock before they walk in."

---

## 6. Rollout Order

1. Add `detectPosPlatform()` to `website-host-classification.ts` + wire into `triage/signal-extractor.ts` (unit-tested in `website-gap-pb08.test.ts`).
2. Add the `pos_platform_*` / `online_ordering_*` directive to the three seed scripts (`business-audit-v2`, `category-identification`, `intelligence-discovery`) and re-run seeders.
3. Add `posPlatform` branching to `outreach-openers` (with signal-alignment tests).
