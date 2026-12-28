# Hallmark Layout Variant Upgrade — Spec

**Status:** proposed design specification — no implementation yet
**Date:** 2026-12-28
**Scope:** the non-classic variants of the three layout-set surfaces: directory entry, storefront, product page — as a **gap sweep**, not a set of redesigns. Variants already carry partial Hallmark alignment (§2.6); this spec patches the deltas — including page-balance defects like one-sided panel clusters and dead whitespace rails — rather than reskinning what already holds.
**Workflow:** Hallmark redesign, adapted by `hallmark-platform-redesign` (Terrazzo platform direction)
**Related:** `.devin/skills/hallmark-platform-redesign/PLATFORM_REDESIGN_SPEC.md`, `docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md`, `docs/DIRECTORY_ENTRY_LAYOUT_PICKER_PLUMBING.md`

---

## 1. What exists

Three public surfaces ship layout sets. Each set contains a `classic` variant that has already been Hallmark-aligned, plus sibling variants that have not.

| Surface | Route | Layout keys | Selection | Layout files |
|---|---|---|---|---|
| Directory entry | `/directory/[slug]` | `classic` · `editorial` · `immersive` · `premium` | `?layout_preview=` → `directoryEntryOptions.effectiveLayout` → `classic` | `apps/web/src/app/directory/[slug]/layouts/` (4 files + `entrySections.tsx` + `types.ts`); switch + per-branch tail in `StoreDetailClient.tsx` |
| Storefront | `/tenant/[id]` (also served under `/shops/*`, `/retail/*`, tenant hosts) | `classic` · `editorial` · `immersive` | `?view=`/`?layout_preview=` → `storefrontLayoutState.effectiveLayout ?? storefrontOptionFlags.storefrontLayout` → `classic` | `StorefrontClientWrapper.tsx` + `homeSections.tsx` (classic); `StorefrontEditorialLayout.tsx`; `StorefrontImmersiveLayout.tsx`; `layouts/{shared,hooks,types.ts}` |
| Product | `/products/[id]` | `classic` · `showcase` · `quick-commerce` · `digital` | `?layout_preview=` → `PRODUCT_LAYOUT_MAP` from storefront layout; `digital`/`hybrid` productType forces `digital` | `page.tsx` inline classic (`TierBasedLandingPage`); `Product{Showcase,QuickCommerce,Digital}Layout.tsx`; `layouts/{shared,hooks,types.ts}` |

Out of scope but adjacent: `/directory` home (`discovery`/`editorial`/`immersive` keys in `components/directory/redesign/layouts/`, admin-chosen platform-wide), `/place/[slug]` (editorial-only seed surface — its skeleton is what entry classic adopted).

## 2. What "classic" established — the pattern every variant inherits

The classic redesign was not a paint job. It shipped three mechanisms that together constitute "page component awareness," and the variant upgrades must build on them rather than around them.

### 2.1 Scoped Hallmark stylesheet + scope class

Each aligned surface carries a `vs-*.css` module in `apps/web/src/app/` (imported once in `globals.css`) whose first lines are the Hallmark stamp, critique, and waiver lines; tokens live in a declared theme block; all rules hang off a scope class applied at the surface root.

- `.vs-classic` — `vs-classic-redesign.css`. Applied on `StorefrontClientWrapper`'s root (plus storefront sub-pages `about`, `contact`, `pickup-delivery`, `shop` when `layout === 'classic'`), `DirectoryEntryClassicLayout`'s root (`<div className="vs-classic min-h-screen bg-white">`), the classic entry's `StoreDetailClient` tail, and the classic product detail + its shared-section / `LastViewed` tail wrappers. Tokens (`--vs-cl-*`) live on `:root` rather than inside `.vs-classic`; new variant modules should follow §3.5's per-scope block convention instead. Language: "boxy structure, contrasty color roles" — square ruled plates, hard offsets, semantic color at full strength, mono figures, quiet labels.
- `.vs-commerce-shell` — `vs-commerce-redesign.css`. Already wraps all three product variants (`ProductShowcaseLayout`, `ProductQuickCommerceLayout`, `ProductDigitalLayout` roots) plus carts/checkout/orders. This means the product variants are **already Terrazzo-skinned** — their upgrade is component/panel balance and per-variant differentiation, not a new skin.

The non-classic entry variants and both storefront variants currently carry **no scope class** — that absence is the headline gap.

### 2.2 Page-component awareness — the section registry

`apps/web/src/lib/page-sections/` is the shared vocabulary:

- `DEFAULT_PAGE_CONFIGS` declares sections per `(surface, page)` — `storefront/home` (16 keys), `directory/entry` (20 keys), plus sub-pages (`about`, `photos`, `reviews`, `shop`, `pickup-delivery`, `contact`).
- `mergeWithDefaults(surface, page, stored)` overlays the merchant's stored config (entry: `directoryEntryOptions.merchantPreferences.sections`; storefront: `tenant.storefront_pages`) — absent config → defaults; `enabled: false` and order are merchant-controlled.
- `buildDirectoryNav` / `buildStorefrontNav` derive sub-page nav from enabled pages — rendered inside every layout's hero/header chrome.
- `SECTION_REGISTRY` holds per-layout `renderers` with a `classic` fallback via `resolveSectionRenderer(surface, key, layout)` — currently populated for storefront sub-page sections only (`hero` and `attributes` already have `editorial`/`immersive` renderers); `directory`/`place` tables are empty because the entry layouts keep their own renderer maps.

### 2.3 The zone + renderer-map pattern (directory entry)

`entrySections.tsx` is the reference implementation:

- `EntryZoneSpec` = `{ hero, top, sidebar, main, full, trailing, rest }`; `partitionEntrySections` assigns each *enabled* section to a zone; unassigned keys land in `rest` (`'main'` default; classic uses `'full'`).
- `ENTRY_SECTION_RENDERERS` is the default renderer map (one body per section key, flag-gated); each layout defines its own `*_ENTRY_RENDERERS` that **overrides per key** — `EntrySections` resolves `renderers?.[key] ?? ENTRY_SECTION_RENDERERS[key]`.
- `useEntryPageSetup(props, zoneSpec)` centralizes tracking hooks, capability-flag derivation (`canShowLogo`, `canShowGallery`, `whatsappCtaNumber`, `contactWebsiteUrl`, …), config merge, zone partition, and nav — so the four layouts cannot drift on gate semantics.

Classic's contribution: `CLASSIC_ZONE_SPEC` (place-entry skeleton — hero plate, top strips, 7/5 grid, `rest: 'full'` funnel, trailing) + `CLASSIC_ENTRY_RENDERERS` overrides (hero with merchant-gated CTA + claimed/community badges + browse chips, about panel, reviews anchor) + the in-column `CuratedPublicReviewsSection` and the `ShelfSlotsPreview` free-slot filler.

### 2.4 The new shared-component ecosystem

The classic passes introduced or consolidated reusable components. A variant upgrade **reaches for these first**; forking their internals or parallel-implementing the same panel is the failure mode this spec exists to prevent.

- **Directory entry:** `entrySections.tsx` machinery (`EntrySections`, `EntryZoneSpec`, `partitionEntrySections`, `useEntryPageSetup`, `ENTRY_ZONE_*` constants); `ShelfSlotsPreview`, `CuratedPublicReviewsSection`; `ListingAttributeSections` already takes `tone="classic|editorial|immersive|premium"` — the precedent for a per-variant skin hook inside a shared component.
- **Storefront:** `layouts/shared/{StickySearchBar, TrustSignalsBar, SectionDivider, StorefrontFooter}` (immersive uses all four; editorial uses only `StorefrontFooter`), `layouts/hooks/useStorefrontState.ts`, `components/storefront/sections/{Service,Digital,Hybrid,SocialProof}Section` (type-aware sections shared by every layout).
- **Products:** `layouts/shared/{ProductBreadcrumb, ProductTrustBar, StickyPurchaseBar, ProductImageLightbox, ProductDetailTabs}` (tabs vs accordion `displayMode`), `layouts/hooks/{useProductDetailState, useProductLayoutState}`, and `components/products/sections/*` — `ProductGalleryPanel`, `ProductPurchasePanel`, `DigitalPurchasePanel`, `ProductBottomSections`, `ProductLayoutSkeleton`, `ProductHeaderSection`, `ProductFooterSection`, plus the shared tail sections (`FeaturedProductsSection`, `ProductBusinessInfoSection`, `ProductRecommendationsSection`, `ProductFAQSection`, `ProductInquirySection`, `ProductReviewsSectionWrapper`), all accepting `layoutVariant`.

### 2.5 Chrome tails

`StoreDetailClient` renders a per-branch tail after each entry layout (`Visit website` link + `GbpReviewsSection` + `GbpPostsSection` + `PlacePostsSection` + `GbpPhotoGallerySection` + `PublicBotWidget`, plus `CuratedPublicReviewsSection` in the three non-classic branches — classic renders `CuratedPublicReviewsSection` *inside* `DirectoryEntryClassicLayout`'s left column instead); only the classic branch wraps its tail in `vs-classic`. The product page (`apps/web/src/app/products/[id]/page.tsx`) threads `layoutVariant` as a binary (`'quick-commerce' ? 'quick-commerce' : 'classic'`) on `ProductHeaderSection` (line 646), the six shared tail sections (lines 929–975), and `ProductFooterSection` (line 1002), so showcase and digital silently render the classic treatment; `vs-classic` wraps only the shared-section tail (line 920) and `LastViewed` (line 982), leaving header and footer outside it. Both are balance gaps, not architecture gaps.

### 2.6 Leakage inventory — what is already aligned

The variants are not unaligned; pieces of the classic pass already reached them. These parts hold and must not be redone:

| Variant | Already aligned (do not re-do) |
|---|---|
| entry editorial | Zone machinery + `useEntryPageSetup` gates + stored-config partition; `ListingAttributeSections tone="editorial"`; all section components shared, not forked |
| entry immersive | Same machinery + `tone="immersive"`; keywords strip already a distinct zone move |
| entry premium | Same machinery + `tone="premium"`; `border-l-2` ruled accents are already Terrazzo-shaped |
| storefront editorial | Stored-config ordering (`mergedEnabled` + stored order over `EDITORIAL_ORDER`); shared type sections; `StorefrontFooter` |
| storefront immersive | All four `layouts/shared` components (`StickySearchBar`, `TrustSignalsBar`, `SectionDivider`, `StorefrontFooter`); config ordering; dense instrument-bar header |
| product showcase / quick-commerce / digital | `.vs-commerce-shell` Terrazzo skin on all three; the full shared chrome/panel/hook stack (`ProductBreadcrumb`, `ProductTrustBar`, `StickyPurchaseBar`, `ProductImageLightbox`, `ProductDetailTabs`, `*Panel`, `useProductLayoutState`) |

Everything else — unscoped tails, missing gates, tracked caps, gradient fills, translucency, panel imbalance — is a gap, patched per variant in §4–§6.

## 3. The upgrade contract

Applies uniformly to every variant in §4–§6.

### 3.1 Locked constraints

1. **Copy verbatim** — every heading, label, CTA, empty state, and microcopy string stays. Style-level casing (`uppercase`, `tracking-wider`) is not copy: stripping a CSS transform is in scope; rewriting the string is not.
2. **Wiring preserved** — routes, links, forms, ids, anchors (`#hours-section`, `#map-section`, `#products-section`, `#reviews-section`, `#contact-section`), test hooks, analytics/tracking calls (`track*` props, `useQrScanTracking`, `useDirectoryPresenceTracking`, `StoreViewTracker`), JSON-LD, and capability gates (`canShow*`, `shows*`, `*Flags`, `directoryEntryOptions`, `storefrontOptionFlags`) all stay intact.
3. **Section-config respect** — stored `enabled`/`order` semantics and `mergeWithDefaults` behavior must not drift between variants. A merchant's section choices must produce the same visible set on every layout; only placement and skin may differ.
4. **No invented proof** — no new metrics, badges, or imagery that isn't already in the data.
5. **Tenant brand color remains a variable accent** — `primaryColor` may drive a variant's accent plate; it never becomes a multi-stop alpha gradient.

### 3.2 The language rule (respect the variant)

Each variant keeps its composition signature — the thing a merchant picked it for. Hallmark contributes material discipline *inside* that composition: ruled surfaces, flat color, tabular figures, sentence-case labels, state-driven motion. The test after every change: *does this still read unmistakably as the `<variant>` layout?* If a change makes it read as classic, it was the wrong change.

### 3.3 The balance rule (classic's inventory on the variant's shape)

Classic defines the component/panel inventory that constitutes a *complete* page for its surface — which sections exist, which gates guard them, which shared components render them. Each variant gets a **parity matrix** (below) mapping every classic panel to its variant placement. Three allowed outcomes per row:

- **Adopt** — render the same component/section, re-skinned by the variant's scope class.
- **Recompose** — same data and gates, different presentation because the variant's language demands it (e.g., a sidebar panel becomes a hero meta row).
- **Skip, on the record** — the variant deliberately does not render it, with a one-line reason in this spec (variant differentiation is legitimate; silent loss is not).

**Page balance is a first-class gap.** The splits were tuned for a full-config page; variants inherit them unconditionally, so a thin tenant can strand a column — panels clustered on one side, dead whitespace on the other. When a capture shows that asymmetry, the remedy order is:

1. **Resize** — adjust the split ratio or a panel's span/width first (7/5 → 6/6, 8/4 → 9/3, a 55/45 → 60/40, a `max-w-*` rail widening, a column going full-width when its sibling thins). **Panel/column resizability is explicitly welcome wherever it restores balance** — ratio and span changes are layout tuning, not identity changes. Rail (`max-w-*`) changes shift the whole page's feel, so they're logged with the capture that justified them.
2. **Move** — reassign a section to another zone (`main` ↔ `sidebar` ↔ `full`) when resize alone can't fill the void.
3. **Collapse** — when a zone renders empty or near-empty (a sidebar holding only `qr-share`, a gallery column with no images), drop the split and let the surviving column take the rail. A `hidden lg:block` ghost column is a defect, not a layout.

The identity constraint stays: resize/move/collapse may never make the variant read as classic — a balanced *variant* is the goal, not a balanced clone.

### 3.4 Floor deltas most likely to bite in these variants

- Tracked-caps / `uppercase` labels — premium entry and the immersive storefront's "Trending Now" strip carry these today; they must go (Floor 9/54/67).
- Decorative gradients — immersive entry's indigo→purple hero fallback *and* its `135deg` `primaryColor` hero gradient when no cover image is present, editorial's 135° `primaryColor` band, premium's `primaryColor` band, and `<SectionDivider variant="gradient" />` in `StorefrontImmersiveLayout`. Flatten to a solid plate (tenant `primaryColor` or ink) or a hairline rule — Floor-adjacent and Terrazzo-true.
- Translucency-as-surface — immersive entry's `bg-gray-900/50` panels, `StorefrontImmersiveLayout`'s sticky header *and* secondary sticky bar (`backdrop-blur-md`/`backdrop-blur-sm` + `/95`), `StorefrontEditorialLayout`'s sticky header (`bg-white/90 backdrop-blur-md`), `ProductQuickCommerceLayout`'s and `ProductDigitalLayout`'s compact sticky headers (`bg-white/95 backdrop-blur-md`). Surfaces are solid plates with hairline rules.
- Arrows glued to link text — "View All →" appears in editorial/immersive entry and "View All Products →" in premium entry. Copy is verbatim-locked, so the strings stay; **waive on the record** in the stamp or raise to the user for a copy exception — do not silently strip the character.
- `dark:` variants — the platform dark-mode class is inert today (baseline finding). Keep existing `dark:` classes (wiring-preserving) but never *add* them; variant theming goes through the scope class.
- Zone starvation — `rest: 'main'` means every unassigned enabled key lands in the main column. If rendered column heights diverge badly (rule of thumb: one side under ~half the other's height, or a visible dead rail), rebalance by ratio resize, zone move, or collapse per §3.3 — an expected iteration point, not a failure.

### 3.5 Stylesheet + token conventions

- One new module per surface: `vs-entry-variants.css`, `vs-storefront-variants.css`, `vs-product-variants.css`, each carrying the stamp + critique + waiver lines at the top and appended to `globals.css` after the existing `vs-*.css` imports (so they cascade cleanly over both `vs-commerce-redesign.css` and `vs-classic-redesign.css`).
- Scope classes: `.vs-entry-editorial`, `.vs-entry-immersive`, `.vs-entry-premium`, `.vs-storefront-editorial`, `.vs-storefront-immersive`, `.vs-product-showcase`, `.vs-product-quick`, `.vs-product-digital`. Applied at each layout's root div **and** the matching `StoreDetailClient` tail / product shared-section tail wrapper.
- Tokens declared per scope block (the "declared theme block" the Floor allows): `--vs-ed-*`, `--vs-im-*`, `--vs-pr-*`, `--vs-sed-*`, `--vs-sim-*`, `--vs-ps-*`, `--vs-pq-*`, `--vs-pd-*`. Reuse the existing `--vs-*` shared scale where it already exists (`--vs-font-mono`, ink/paper/rule neutrals) — do not mint duplicate neutrals.
- Product variants keep `.vs-commerce-shell` as the base skin and add the `vs-product-*` class alongside it — the commerce token block stays single-sourced.

## 4. Surface A — Directory entry (`/directory/[slug]`)

### 4.0 Current zone/panel matrix

Zones after `partitionEntrySections` (defaults config order preserved within each zone):

| Section key | classic | editorial | immersive | premium |
|---|---|---|---|---|
| `entry-header` | hero plate | hero band | cover hero | masthead band |
| `coupons` | top (banner) | top (banner) | top (strip) | top (banner) |
| `flyer` | top | top | top | top |
| `keywords` | full | main | top strip | top strip |
| `gallery` | main | main | main | main |
| `map` | main | sidebar | sidebar | sidebar |
| `contact` | main | sidebar | sidebar | sidebar |
| `inquiry` | main | sidebar | sidebar | sidebar |
| `description` | main | main | main | main |
| `hours` | sidebar | sidebar | sidebar | sidebar |
| `attributes` | sidebar | sidebar | sidebar | sidebar |
| `qr-share` | sidebar | sidebar | sidebar | sidebar |
| `categories` | full (rest) | main | main | main |
| `active-featured` | full (rest) | main | main | main |
| `featured-products` | full (rest) | main | main | main |
| `reviews` | full (rest) | main | main | main |
| `faq` | full (rest) | main | main | main |
| `chain-locations` · `related-stores` · `last-viewed` | trailing | trailing | trailing | trailing |

Grid splits: classic 7/5 at `max-w-7xl`; editorial 8/4 at `max-w-6xl`; immersive 2/1 at `max-w-7xl`; premium 2/1 at `max-w-6xl`.

### 4.1 `editorial` — "the magazine profile"

**Language (keep):** dark masthead over cover photo, airy 8/4 article column, quiet neutral-50 panels. Signature: the masthead.

**Scope + tokens:** `.vs-entry-editorial`. Tokens: paper `#ffffff`, plate `#fafafa`, ink `#171717`, rule `#d4d4d4`, accent = documented primary blue; hero plate ink `#171717` (or tenant `primaryColor` when present, solid).

**Hallmark moves:**
- Masthead: flatten the 135° gradient to a solid band; the 20%-opacity cover wash becomes a **side plate** — cover image in a hard-offset square frame beside the title block (image stays real, no longer decoration).
- `bg-neutral-50 rounded-xl` panels → square plates: `bg-[var(--vs-ed-plate)]` + 1px `var(--vs-ed-rule)` border, no shadow (editorial is the quiet variant — no hard offset except the hero plate).
- Product count sentence stays verbatim; figures gain `font-variant-numeric: tabular-nums` / mono where they're already numeric runs.

**Balance vs classic:**
- `entry-header` — **adopt classic's gates and chrome inside the editorial hero**: `ctaEnabled`/`ctaDestination` CTA logic (editorial currently renders `Visit Storefront` unconditionally — real parity gap), `isClaimed` badge, `SuggestionBadge` (already present), `DirectoryActions` row, and the `Browse:` category/city chip row (links + `trackCategoryClick`/`getCategoryUrl`/`getCityUrl`). All re-skinned for dark: chips as `border border-white/30` squares, not pills.
- `featured-products` / `active-featured` — adopt; keep editorial's "Curated Selection" heading and 2-col card grid.
- `reviews`/`faq`/`categories`/`gallery`/`description`/`attributes`/`contact`/`hours`/`map`/`inquiry`/`qr-share` — adopt current renderers, re-surfaced. **Two parity fixes required across editorial, immersive, and premium:** wrap `reviews` in `<div id="reviews-section" className="w-full">` (today only classic emits that anchor — `DirectoryActions` scrolls to it), and harmonize `description` to guard on `!c.showStatusPanel` and read `c.profileDescription` (classic's guard) instead of raw `c.businessProfile?.business_description`.
- `ShelfSlotsPreview` filler — **adopt** in the main column (light canvas takes classic's panel verbatim, re-surfaced).
- `CuratedPublicReviewsSection` — stays in the `StoreDetailClient` tail for editorial, immersive, and premium (classic renders it inside `DirectoryEntryClassicLayout`'s left column instead); scope the tail per §4.4.
- `coupons` — keep `variant="banner"`, aligned to the `max-w-6xl` rail (already correct). Also align the hero inner container from `max-w-5xl` (line 336) to `max-w-6xl` so hero, coupons, and content grid share one rail.

**Renderer deltas:** `entry-header` (full rewrite to classic-parity logic in editorial skin); `reviews` (`#reviews-section` anchor); `description` (`!c.showStatusPanel` + `c.profileDescription`); `coupons` (rail alignment stays); every panel renderer gains the plate surface instead of `rounded-xl`.

**Zone-spec delta:** none to `EDITORIAL_ZONE_SPEC` initially. Iteration rule: if `zones.main` renders >2× sidebar height on a full-config tenant, move `['reviews','faq']` to `full` — **requires adding a `<EntrySections sections={zones.full} ... />` container below the grid first** (none of editorial, immersive, or premium currently render `zones.full`).

**Balance watch:** thin tenants starve the 4-col sidebar (it can collapse to just `qr-share` while `main` runs long — resize 8/4 → 9/3 or collapse to a single rail per §3.3); conversely a listing with no gallery/map/description starves `main` beside a dense sidebar — same remedy, mirrored.

**Self-review:** does the masthead still read as a magazine profile? Do all six sidebar sections breathe in the 4-col rail? Does a merchant switching classic→editorial keep every enabled section visible?

### 4.2 `immersive` — "the dark cinema"

**Language (keep):** full-bleed 60vh cover hero, dark canvas, glassy panels, keywords strip under the hero. Signature: the cover hero.

**Scope + tokens:** `.vs-entry-immersive`. Dark block: canvas `#0a0a0a`, plate `#171717`, rule `#404040`, ink `#fafafa`, muted `#a3a3a3`; single signal = white CTA plate (tenant `primaryColor` as the fallback hero fill).

**Hallmark moves:**
- Hero fallback: both the `indigo-900→purple-900` gradient (line 337) and the `135deg` `primaryColor` gradient (line 333) when `!coverImage` become a flat plate — solid `primaryColor` or `var(--vs-im-plate)` — Floor-clean (the purple ramp is the one true gradient violation in the set).
- `bg-gray-900/50 border-gray-800 rounded-2xl` panels → solid dark plates: `var(--vs-im-plate)` + `1px var(--vs-im-rule)`, square corners; the translucency was the language's weakest element — solidity *is* the immersive upgrade (ink on near-black, no mud).
- `rounded-full` CTA → square plate button; category chips → square linked chips **with tracking** (today they're `<span>`s — parity fix, not just style).
- `keywords` strip: ruled tag row under the hero, hairline-separated, mono-free (keywords are words, not figures).

**Balance vs classic:** identical parity list to §4.1 (gated CTA, badges, `DirectoryActions`, browse chips, `#reviews-section` anchor, `description` `!c.showStatusPanel`/`profileDescription` guard) — all on-dark variants. Note that immersive (and premium) do not currently render the `productCount` sentence inside `entry-header`; keep as an intentional skip or adopt with on-dark styling and record the choice. `ShelfSlotsPreview` filler: adopt only if its panel reads on the dark canvas; otherwise record the skip with reason (its illustrative framing is light-native). `CouponSpotlight` keeps `variant="strip"`.

**Zone-spec delta:** none initially; same `full`-overflow iteration rule (requires adding a `zones.full` container below the grid if triggered). `keywords` stays in `top` — it's part of the signature.

**Balance watch:** the 2/1 split at `max-w-7xl` strands the widest dead rail in the set when the sidebar thins — collapse or resize earliest here. The hero is fixed `60vh min-h-[400px]` regardless of content; if the entry-header renders short, the hero plate may shrink toward content height rather than hold the viewport tax.

**Self-review:** hero legibility at 1280×800 with a white cover photo (overlay gradient stays — it's functional, not decorative)? Do dark plates vs. `SmartProductCard`'s light card read intentionally? Does anything render *lighter* than the canvas without being a plate?

### 4.3 `premium` — "the quiet house"

**Language (keep):** stone paper, stone-900 masthead + separate cover band, amber as the single signal, `border-l-2` accents, serif-adjacent restraint. Signature: the masthead + cover band pair.

**Scope + tokens:** `.vs-entry-premium`. Tokens: paper `#fafaf9` (stone-50), plate `#ffffff`, ink `#1c1917` (stone-900), rule `#e7e5e4`, muted `#78716c`, signal `#d97706` (amber-600 — white text fails on amber-500, so the signal shade is 600 with ink or white text checked against it).

**Hallmark moves:**
- **Tracked caps are the headline fix** — `text-sm font-semibold uppercase tracking-wider` labels become sentence-case body-face labels a step down (Floor 9). Copy stays identical.
- `rounded-xl` panels → square plates + stone rule + *small* hard offset (`4px 4px 0 var(--vs-pr-rule)`) — premium earns a restrained offset the editorial variant declines; it is the variant whose language is closest to Terrazzo already.
- `primaryColor` masthead gradient → solid band; cover band keeps its full-bleed image but gains a hairline rule top and bottom so it reads as a placed plate, not a wash.
- The `Crown` icon stays — it is the variant's signifier, a real lucide glyph, not emoji-as-icon.

**Balance vs classic:** same parity list (gated CTA, badges, `DirectoryActions`, browse chips — premium's hero currently lacks all four — plus `#reviews-section` anchor and `description` `!c.showStatusPanel`/`profileDescription` guard). Note `featured-products` keeps its 3-col grid (`lg:grid-cols-3`, vs editorial/immersive 2-col) and verbatim `"View All Products →"` link text. Amber stays the CTA plate color; browse chips become stone-ruled squares. `ShelfSlotsPreview` filler adopted on the light canvas.

**Zone-spec delta:** none initially; same `full`-overflow iteration rule (requires adding a `zones.full` container below the grid if triggered).

**Balance watch:** same 2/1 thin-sidebar risk as immersive but on the tighter `max-w-6xl` rail — the cover band + masthead already consume the top of the page, so a stranded sidebar reads worse here; prefer resize (wider main share) before collapse, since premium's grid is part of its polish.

**Self-review:** does it still read *expensive* after the caps come off? Is amber doing exactly one job (signal) — if it appears as a background wash anywhere, that's a defect.

### 4.4 Entry tail scoping

Each non-classic branch in `StoreDetailClient` wraps its tail container in the variant's scope class (mirroring `vs-classic` at line 450). `GbpReviewsSection`, `GbpPostsSection`, `PlacePostsSection`, `GbpPhotoGallerySection`, `CuratedPublicReviewsSection`, `PublicBotWidget` thereby pick up the variant's plate/rule/type without per-component edits. The variant tails currently sit on `max-w-5xl` while their layouts run `max-w-6xl` (editorial/premium) or `max-w-7xl` (immersive) — align each tail to its layout's rail in the same edit (classic already matches `max-w-7xl`). Verify the GBP sections' internal cards honor the scope rather than needing tone props — record the outcome per variant.

## 5. Surface B — Storefront (`/tenant/[id]`)

### 5.0 Current composition matrix

Classic is config-driven (`HomeSections` over `storefront/home` defaults: `about-strip, coupons, products, services, digital, hybrid, social-proof, store-info, attributes, catalog-sidebar, faq, inquiry, reviews, curated-reviews, recommendations, last-viewed`). Both variants already honor stored config via `mergedEnabled` + stored order over `EDITORIAL_ORDER`/`IMMERSIVE_ORDER` fallbacks (note both fallback arrays also list `flyer` and `featured-buckets`, which are outside `DEFAULT_PAGE_CONFIGS.storefront.home`) — **keep that machinery exactly; do not refactor `sectionBlocks` into a renderer map in this pass.** Storefront sub-pages (`about`, `contact`, `pickup-delivery`, `shop` — each wraps `layout === 'classic' ? 'vs-classic' : undefined` at line 48) are out of scope for this pass and logged as a follow-up.

| Block | classic | editorial | immersive |
|---|---|---|---|
| Chrome | `StorefrontHeader` + nav | minimal bar + inline trust row + nav | sticky dense header (search, coupon strip, cart) + sub-nav + `TrustSignalsBar` |
| Hero | none (header-led) | 60vh banner + name/tagline/CTA/GBP badges | "Trending Now" featured carousel strip |
| Products | `products` section (sidebar + grid) | "Our Collection": search + filter pills + grid + pagination | filter bar + `StorefrontBadgeFilter` + sortable grid |
| Type sections | services/digital/hybrid via shared sections | same shared sections | same + tabbed featured |
| Info | `store-info`, `attributes` | story 2-col + key facts + store info cards | quick store-info row + key facts |
| Reviews/FAQ/etc. | per config | social proof, curated, FAQ, inquiry (centered columns) | curated, FAQ+inquiry side-by-side |
| Footer | tier-based inline footer | `StorefrontFooter` (full) | `StorefrontFooter` (`variant="compact"`) |

### 5.1 `editorial` — "the lookbook"

**Language (keep):** minimal chrome, cinematic banner, magazine flow with the asymmetric featured spotlight. Signature: the 60vh hero + featured spotlight.

**Scope + tokens:** `.vs-storefront-editorial`. Same neutral set as `.vs-entry-editorial` (shared token names where identical — mint `--vs-sed-*` only where values differ).

**Hallmark moves:**
- Sticky header (`StorefrontEditorialLayout.tsx:1210`): drop `bg-white/90 backdrop-blur-md` and `/60` border alpha → solid plate + crisp hairline bottom rule.
- Hero: keep the 60vh banner; the title block becomes a plate — solid plate (white or tenant-primary) with square edges and a small hard offset — instead of text floating on a dark overlay. CTA squares up.
- Alternating `bg-neutral-50` section bands → keep alternation but square the section edges; section headings already sentence-case — keep.
- "Our Collection" filter pills → hairline tab strip (sentence case, rule-separated, scrollable) — the single most visible Terrazzo tell on this layout.
- Featured spotlight asymmetric grid stays; cards inside → square plates.
- Inline "thin trust bar" — keep inline (its GBP-category content differs from shared `TrustSignalsBar`), restyle to hairline + sentence case; do **not** swap in `TrustSignalsBar` — recorded decision.
- `StorefrontFooter` already shared — re-surfaced by scope.

**Balance vs classic:** every `storefront/home` key must render or be recorded-skipped: `catalog-sidebar` has no editorial counterpart (the layout is full-width by design) — record the skip; all other keys already have `sectionBlocks` coverage. `SectionDivider`/`StickySearchBar` remain immersive-only unless the magazine flow needs them (likely not — record the decision either way).

**Balance watch:** the centered narrow columns (`max-w-lg` inquiry, `max-w-3xl` FAQ, `max-w-2xl` social-proof/curated) inside `max-w-7xl` bands are deliberate editorial measures — but verify each reads as a measure, not a stranded panel; widening toward `max-w-4xl` is an allowed resize if one reads as a gap. The featured spotlight's 3/5 + 2/5 split collapses if fewer than 3 featured products render — resize the hero card to fill, don't leave the stacked column hanging.

**Self-review:** does the page still feel like a lookbook once the plates are square? Does the hero title plate obscure the banner image's real content?

### 5.2 `immersive` — "the trading floor"

**Language (keep):** sticky dense header, product-first grid, filters/tabs, compact footer. This is the catalog-workbench variant — app-scope discipline inside a page-shaped surface. Signature: the dense product grid.

**Scope + tokens:** `.vs-storefront-immersive`. Neutral plates, blue signal; density tokens (tighter gaps) where needed — but spacing stays utility-driven, tokens cover color/type/radius only.

**Hallmark moves:**
- Sticky header (line 778) *and* secondary sticky bar (line 342): drop `backdrop-blur-md`/`backdrop-blur-sm` + `/95` translucency → solid plate + hairline bottom rule; the search/coupon/cart cluster becomes one ruled instrument bar.
- `<SectionDivider variant="gradient" />` (line 489) → swap to hairline rule or spacer (no decorative gradient divider).
- "Featured"/"Trending Now" `uppercase tracking-wide` heading → sentence case (string untouched).
- Filter bar + `StorefrontBadgeFilter` chips → square toggle plates with hairline separators; sort control stays.
- Product cards → square plates (scope handles `rounded-*` + shadow classes inside the scope).
- Tabbed featured sections → hairline tab strip; FAQ+inquiry side-by-side stays.
- `TrustSignalsBar`, `SectionDivider`, `StickySearchBar`, `StorefrontFooter` — already adopted; re-surfaced by scope.

**Balance vs classic:** same `storefront/home` key audit; `catalog-sidebar` recorded-skip (immersive's full-width grid is the point). Watch `social-proof`/`about-strip`-equivalents — immersive intentionally drops the editorial story; that skip is recorded, not "fixed."

**Balance watch:** lowest starvation risk in the set (the grid fills the rail) — the two places to check: the quick store-info row (2-col: if the map/contact side has no data, a single orphaned card floats — collapse to single column) and the FAQ+inquiry side-by-side (if only one is enabled, stretch it full-width rather than leaving the sibling empty).

**Self-review:** does it still feel fast/dense? Does the sticky header's instrument bar stay under ~64px at desktop? Mobile: does the hamburger menu carry nav + trust content without losing gating?

## 6. Surface C — Products (`/products/[id]`)

### 6.0 Current component matrix

Classic = `vs-classic` scope; sidebar (`ProductCategorySidebar` + `TenantQRCode`) + mobile `CategoryMobileDropdown` + `CouponSpotlight` strip + `TierBasedLandingPage` body; `page.tsx` threads `layoutVariant` **binary** (`'quick-commerce'` → qc, else `'classic'`) on `ProductHeaderSection`, the six shared tail sections, and `ProductFooterSection`, and `vs-classic` wraps only the shared-section tail (line 920) and `LastViewed` (line 982) when classic is active.

| Chrome | classic | showcase | quick-commerce | digital |
|---|---|---|---|---|
| Scope | `.vs-classic` | `.vs-commerce-shell` | `.vs-commerce-shell` | `.vs-commerce-shell` |
| Header | `ProductHeaderSection` | same | same + compact in-layout header | same + compact |
| Body | `TierBasedLandingPage` | `ProductGalleryPanel` + `ProductPurchasePanel` (55/45) | same (45/55, purchase-led) | gallery + `DigitalPurchasePanel` (55/45) |
| Extras | sidebar + QR + coupon strip | `ProductTrustBar`, `StickyPurchaseBar`, `ProductImageLightbox`, `ProductBreadcrumb`, Pinterest | same set + sort | breadcrumb, Pinterest, coupon strip — no trust bar/sticky/lightbox (intentional) |
| Detail | inside TierBasedLandingPage | `ProductDetailTabs` (tabs) via `ProductBottomSections` | same (accordion) | same (tabs) |
| Tail | `vs-classic`-scoped shared sections | shared sections as `'classic'` | shared sections as `'quick-commerce'` | shared sections as `'classic'` |

### 6.1 `showcase` — "the showroom"

**Language (keep):** gallery-led 55/45 split, trust bar, sticky purchase bar, lightbox. Signature: the gallery.

**Moves:** add `.vs-product-showcase` alongside `.vs-commerce-shell`: gallery panel → hard-offset plate; purchase panel → square plate with ruled spec rows (price + SKU in mono/tabular); `ProductTrustBar` → hairline strip; `StickyPurchaseBar` → square top-ruled plate. `ProductBreadcrumb` → hairline-separated, sentence case.

**Balance vs classic:** QR placement — classic renders `TenantQRCode` under the category sidebar (`showsQRCodes` gate); `useProductDetailState` already exposes `showsQRCodes`, and `ProductShowcaseLayout` (line 123) already forwards it to `ProductPurchasePanel` — verify whether `ProductPurchasePanel` renders it or whether showcase needs a separate placement under the purchase column / inside `ProductBottomSections` (record placement choice at implementation). Categories: classic has a full sidebar; showcase's breadcrumb already carries `categorySlug` — record as recompose. Audit `showsGallery`/`showsVariants`/`showsFulfillment` coverage against `useProductDetailState` / `useProductLayoutState` — flag any flag classic honors that showcase ignores.

**Plumbing:** page.tsx tail must pass `layoutVariant='showcase'` (currently falls to `'classic'`) — the union already supports it; verify each tail section's `isQuickCommerce`-style branches behave for `showcase` (they default to the non-qc path — acceptable, note it).

**Balance watch:** the 55/45 split assumes a gallery — a product with no images collapses the left 55% and leaves the purchase panel floating beside dead space. Resize is the remedy: gallery-absent → purchase panel re-centers at ~`max-w-2xl` or the split inverts so content leads; record which.

### 6.2 `quick-commerce` — "the counter"

**Language (keep):** compact sticky header, purchase-led 45/55, accordion tabs, compact footer, scroll-style `ProductFunnelPreview`. Signature: speed — fewest pixels to checkout.

**Moves:** `.vs-product-quick` over `.vs-commerce-shell`: compact header → solid plate + hairline rule (drop blur); purchase panel stays the visual lead; accordion `ProductDetailTabs` keeps `displayMode="accordion"`; `StickyPurchaseBar` square.

**Balance vs classic:** `disableQRCode` is intentional (speed) — record; `CouponSpotlight` strip present — keep; the shared tail already gets `'quick-commerce'` branches — verify each (`ProductFooterSection` already maps qc→`variant="compact"`; `ProductBottomSections` qc→accordion + border-not-shadow). This variant needs the least new styling — most of its upgrade is confirming the commerce-shell skin doesn't blur its edges.

**Balance watch:** same no-image risk as showcase, mirrored — the 45% gallery side is what collapses; when absent, let the purchase column widen (45/55 → centered or 55/45 with panel dominant).

### 6.3 `digital` — "the download"

**Language (keep):** showcase-shaped but commerce-minimal — no shipping trust cues, `DigitalPurchasePanel`. Signature: the instant-access purchase panel.

**Moves:** `.vs-product-digital` over `.vs-commerce-shell`: compact sticky header (`ProductDigitalLayout.tsx:64`) drops `bg-white/95 backdrop-blur-md` → solid plate + hairline rule; gallery optional-panel treatment; digital delivery/license metadata renders as a **specification table** (Terrazzo's native object — SKU, format, license, delivery in ruled mono rows) inside or below `DigitalPurchasePanel`. **Balance bug to fix in the same edit:** `<PublicWhatsAppCta>` (`ProductDigitalLayout.tsx:147-157`) currently sits as a *third direct child* of the `lg:grid-cols-[55fr_45fr]` container (line 127), so it wraps onto a rogue row with an empty right rail — move it inside the right-column wrapper with `DigitalPurchasePanel`.

**Balance vs classic:** the absent trust bar/sticky bar/lightbox are recorded skips (no physical fulfillment). QR: same gate question as showcase — record the choice. `ProductDigitalLayout` currently passes `layoutVariant="quick-commerce"` to `ProductLayoutSkeleton` (line 59), `ProductGalleryPanel` (line 133), and `ProductBottomSections` (line 165) — update all three to `"digital"`. `layoutVariant` unions lack `'digital'` in **25 files** across `components/products/sections/` (13: `ProductBottomSections`, `ProductGalleryPanel`, `ProductPurchasePanel`, `ProductTypeSection`, `FeaturedProductsSection`, `ProductBusinessInfoSection`, `ProductRecommendationsSection`, `ProductFAQSection`, `ProductInquirySection`, `ProductReviewsSectionWrapper`, `ProductFooterSection`, `ProductHeaderSection`, `ProductLayoutSkeleton`) and `components/products/type-sections/` (12: `AccessDurationInfo`, `ConditionInfo`, `DigitalDownloadInfo`, `LicenseInfo`, `ServiceAreaInfo`, `ServiceBookingCTA`, `ServiceDurationInfo`, `ShippingInfo`, `ShoppableEmbeds`, `SocialProofBadges`, `SocialShareButtons`, `StockStatusInfo`) — `ProductFunnelPreview.tsx` *already* accepts `'digital'`. Extend those 25 unions and map `'digital'` to the showcase-shaped branches unless a section genuinely differs.

**Balance watch:** digital products are the most likely to ship without a gallery — the no-image collapse applies here most; same resize remedy as showcase, defaulting to the centered-purchase composition.

### 6.4 Product plumbing changes (one slice before the three variant slices)

1. `page.tsx`: pass the real `productLayout` key to `ProductHeaderSection` (line 646), the six shared tail sections (lines 929–975), and `ProductFooterSection` (line 1002) — replacing the `'quick-commerce' ? … : 'classic'` binary everywhere.
2. `ProductDigitalLayout.tsx`: replace its three internal `layoutVariant="quick-commerce"` literals (lines 59, 133, 165) with `"digital"`.
3. Extend the 25 `LayoutVariant` / `layoutVariant` unions listed in §6.3 to include `'digital'`; audit each consumer's branch behavior.
4. Wrap the shared-section tail (line 920) + `LastViewed` block (line 982) in the resolved variant's `vs-product-*` scope (replacing the classic-only `vs-classic` conditional). Decide explicitly whether `ProductHeaderSection` and `ProductFooterSection` remain outside that scope (matching classic today) or join it.
5. `ProductHeaderSection`'s `layoutVariant` prop — verify no double-header where compact headers are already rendered inside `ProductQuickCommerceLayout` and `ProductDigitalLayout`.

## 7. Self-review + iteration protocol

The spec treats review and iteration as part of the mechanism, not overhead after it.

### 7.1 The five-question self-review (run per variant, per pass)

1. **Language** — does it still read unmistakably as `<variant>`? (A variant that reads as classic has lost its reason to exist; a variant that reads as nothing has no language.)
2. **Parity** — does every *enabled* section key render with the same data, gates, tracking, and anchors as classic? List the skips and their one-line reasons.
3. **Balance** — is any zone starved (empty sidebar, endless main column, hero carrying a panel's job, dead whitespace beside a collapsed rail)? Check the thin-tenant and empty-media captures too — the splits were tuned for full config. Remedy in order: resize the ratio or panel, move the section between zones, collapse the split. Record whichever was needed.
4. **Floor** — `sloplint --render` clean for the variant's URL; no tracked caps, decorative gradients, translucency-as-surface, card-in-card, or missing `focus-visible`/`prefers-reduced-motion` handling.
5. **Ecosystem** — did the pass reuse shared components (`layouts/shared`, `components/*/sections`, `entrySections`) rather than fork? Every fork needs a reason on the record.

### 7.2 Iteration loop (expected, not exceptional)

```
implement variant → ?layout_preview=<key> at 390 + 1280 + 1440
  → answer the five questions in the variant's log row (below)
  → one fix batch → sloplint --render → record counts → next variant
```

Iterate **inside the variant's language** — the fix for "sidebar starved" is a zone-spec move, not a redesign. If a self-review finds the *spec's* guidance wrong for a variant (e.g., a zone assignment that fights the language), amend the spec section and log the amendment — the spec is a living document through implementation, not a contract carved before it.

### 7.3 Variant iteration log (fill during implementation)

| Variant | Captures (before→after) | Five-question result | Floor (FAIL/REFLEX/waived) | Deviations + waivers recorded | Status |
|---|---|---|---|---|---|
| entry editorial | staging ✓ (`african-international-market` — SSR): `vs-entry-editorial` live, all 5 anchors, DirectoryActions, flat hero (badge/hairline gradients only) | parity rewrite done — hero = solid ink/primaryColor band + cover as side plate in hard-offset frame; rail `max-w-5xl`→`max-w-6xl` aligned to content grid; badges as separate row (classic shape, not inside h1); `entry-header` gained gated CTA/`DirectoryActions`/tracked browse chips | sloplint pending | renderer edits leak into classic via `CLASSIC_ENTRY_RENDERERS` spread — classic overrides only coupons/entry-header/description/reviews, so every edited renderer was kept in editorial voice | implemented + render-verified |
| entry immersive | staging ✓ (`baraka-international-market-inc` — SSR): scope live, all 5 anchors, DirectoryActions + tracked browse chips (category/city links), flat hero band — only waived functional overlay + badge/hairline gradients remain | dark plates + flattened hero gradients (indigo→purple fallback removed); title-row chips recomposed as tracked square `Link`s (its browse row); `entry-header` parity on dark; `ShelfSlotsPreview` skipped on dark — recorded | sloplint pending | `showsStorefrontActions`/`ShelfSlots` dark treatment = recorded skip per §10 | implemented |
| entry premium | staging ✓ (`baraka-international-market-inc` — temp layout flip, reverted): `vs-entry-premium` live, all 5 anchors, DirectoryActions + tracked browse chips, flat band | solid band replaced 135° gradient; `entry-header` parity (gated CTA pair, claimed badge, `DirectoryActions`, tracked chips); `ShelfSlotsPreview` filler adopted (gated `actualProductCount <= 0 && featuredProducts.length === 0`) | sloplint pending | `mapShelfItems` moved from classic → `entrySections.tsx` to avoid import cycle (classic spreads editorial renderers) | implemented |
| storefront editorial | staging ✓ (`afro-caribbean-food-market?view=editorial`): scope live, hours+reviews anchors, solid hero band, hard-offset title plate, no dead columns | solid sticky bars; gradient divider → `SectionDivider variant="subtle"` hairline; hero plate; filter pills → square tabs | sloplint pending | `catalog-sidebar`/`flyer`/`featured-buckets` recorded-skips (outside `storefront.home` config) | implemented |
| storefront immersive | staging ✓ (`afro-caribbean-food-market?view=immersive`): scope live, anchors, DirectoryActions in header cluster, status-panel path scoped, no dead columns | solid sticky bars; square toggles/cards; `backdrop-blur` kill-switch in scope CSS; `DirectoryActions` restored to header action cluster (`showsStorefrontActions` flag was dead); `#hours-section`/`#reviews-section` anchors restored | sloplint pending | `social-proof`/`about-strip` intentionally dropped — recorded, not fixed | implemented |
| product showcase | staging ✓ (`sid-912tjoif?layout_preview=showcase`): scope live, no dead columns | `PublicWhatsAppCta` rogue-row fixed (purchase panel + CTA wrapped in right column); `layoutVariant` now passes verbatim | sloplint pending | QR already live via `ProductPurchasePanel` `showsQRCodes` | implemented |
| product quick-commerce | staging ✓ (`sid-912tjoif?layout_preview=quick-commerce`): scope live, no dead columns, sticky header blur removed | sticky header flattened (no backdrop-blur); same rogue-row fix | sloplint pending | — | implemented |
| product digital | staging ✓ (`sid-912tjoif?layout_preview=digital`): scope live, What-You-Get spec table renders (Direct Download/Instant Access), no dead columns, no rogue WhatsApp row | same rogue-row fix; `DigitalPurchasePanel` gained `disableQRCode` + `TenantQRCode` (`!showStatusPanel && !disableQRCode && showsQRCodes`); delivery/license spec table; stale `layoutVariant="quick-commerce"` literals → `digital` (incl. `SocialShareButtons`) | sloplint pending | §10 QR decision resolved in favor of rendering via `showsQRCodes` | implemented |

**Sweep-level deviations (recorded once, applies to all):**
- Anchors beyond `#reviews-section` — `#contact-section`, `#hours-section`, `#map-section`, `#products-section` lived in default `entrySections.tsx` renderers; all three entry-variant maps overrode and dropped them → re-inserted on all four anchors × editorial/immersive/premium. Storefront immersive similarly restored (`hours-section`, `reviews-section`); product surface needed nothing (shared wrapper carries ids).
- `layout_preview` is honored on entry + product pages; storefront preview uses `?view=<key>`.
- **Module-scope substring collision (post-sweep fix, `8d1bba3cf`):** `.vs-directory-module`/`.vs-place-module [class*="bg-white"]` substring-matched the translucent `bg-white/5..25` hero chips on entry AND place heroes → chips painted opaque white, `text-white` labels invisible (white-on-white). Fixed at the source rule with `:not([class*="bg-white/"])` so alpha utilities keep their wash; literal `bg-white` surfaces still flatten. Same collision pattern the classic redesign documented on `[class*="from-blue-600"]` chips — substring `bg-white` selectors are now known-fragile across module scopes.
- **Mobile 320–412px collapse (user captures, commit `32f9ec93b`):** `BusinessHoursCollapsible` day rows were `flex-shrink-0` + `whitespace-nowrap` (times incl. tz can't shrink) → `flex-wrap` added; variant renderers now pass `compact` (sidebar-zone intent; leaks to classic via the editorial spread — correct there too). `StoreRatingDisplay` summary row wrapped (`flex-wrap` on outer + inner) so Write Review drops below the distribution. Entry scopes gained the `[class*="rounded-full"]` squaring rule (classic parity — covers `DirectoryActions` chips + `Today`/schedule pills).
- **SSR note:** product layouts are client islands — `wa.me`/purchase interior never appear in curl SSR HTML; `whatsappCtaNumber` prop flow is the code-level proof, visual check is browser-only.

### 7.4 Waiver conventions

Waivers live in two places, always together: the stylesheet's stamp block (`waive <gate>: <reason>`) and the variant's log row. A waiver names the gate and the language-level reason (e.g., "waive 47a: immersive hero keeps a readability overlay — functional, not decorative"). No invisible waivers.

## 8. Implementation slices (recommended order)

Order is by rising risk, not by surface — each slice is independently shippable behind `?layout_preview=`:

1. **Plumbing slice** — the three `vs-*-variants.css` modules (stamp + token blocks), scope classes on all eight layout roots + tails, product `layoutVariant` union/tail plumbing (§6.4). No visual change yet — this is the carrier wave.
2. **Entry premium** — smallest delta (already stone/restrained); proves the scope+token pattern end-to-end.
3. **Entry editorial** — the hero plate + `entry-header` parity work establishes the parity pattern for the next two.
4. **Entry immersive** — the dark-token block and dark-plate surfaces (hardest entry variant).
5. **Storefront immersive** — density/app-scope workbench; closest to the commerce language already shipped.
6. **Storefront editorial** — hero plate + tab-strip conversion.
7. **Product showcase → quick-commerce → digital** — thinnest slices; mostly component balance + plumbing verification since `.vs-commerce-shell` is live.

## 9. Verification contract (per variant slice)

1. Capture before/after at `?layout_preview=<key>` on a tenant with full config (all sections enabled) **and** a thin tenant (few sections) — both states exercise zone balance. Add the asymmetric states most likely to strand a rail: a listing with contact/hours/map disabled (sidebar starvation), a product with no images (gallery collapse), a storefront with no featured products (spotlight/hero collapse).
2. `sloplint --render` against the variant URL; fix every FAIL, fix or waive every REFLEX; copy findings are notes only (`copy: verbatim`).
3. `pnpm checkweb` + the nearest Vitest files (`StoreCardV2.test.ts`, `PlaceEntryEditorialLayout.test.ts` pattern — add a variant test only where renderer behavior changed).
4. Config-respect check: toggle a stored `sections` order/`enabled` change and confirm the variant honors it identically to classic.
5. Anchors: `#hours-section`/`#map-section`/`#products-section`/`#reviews-section`/`#contact-section` still exist on **all three non-classic entry variants** (note `#reviews-section` is a known missing anchor today) and `DirectoryActions`/`scrollIntoView` still land.
6. Mobile 390px: variant collapses to readable single-column order without losing gated content.
7. **Balance audit:** in every capture, no dead whitespace rail — any column or band that renders visibly emptier than its sibling (~40% of its height) was resized, moved, or collapsed per §3.3, and the remedy is recorded in the variant's log row. Specifically confirm `PublicWhatsAppCta` in `ProductDigitalLayout` no longer drops onto a rogue row under the 2-column grid.

## 10. Open decisions

- Whether the entry variants' `entry-header` parity work should extract a shared `EntryHero` component (three near-identical rewrites) or keep per-variant renderers — decide when editorial lands; the second rewrite makes the answer obvious.
- Whether `SmartProductCard` needs a dark/`tone` prop for immersive surfaces or scope CSS reaches its internals.
- Whether `ShelfSlotsPreview` gets a dark treatment for immersive or is a recorded skip there.
- Whether `storefront/home`'s `catalog-sidebar` key should be formally marked classic-only in `SECTION_META` or left as a per-variant recorded skip.
- Whether `DigitalPurchasePanel` should render a `TenantQRCode` gated on `showsQRCodes` (already exposed by `useProductDetailState` and forwarded to `ProductPurchasePanel` in showcase/quick-commerce), or record QR as a skip on digital.
- Whether the storefront sub-pages (`about`, `contact`, `pickup-delivery`, `shop`) should adopt `.vs-storefront-editorial` / `.vs-storefront-immersive` in a follow-up slice alongside their existing `layout === 'classic' ? 'vs-classic' : undefined` wrapper.
- Whether the balance-collapse thresholds (empty sidebar, a rail rendering under ~40% of its sibling) should become conditional grid classes in the layouts or stay reviewer judgment — start with judgment; codify only if the same collapse recurs across variants.
