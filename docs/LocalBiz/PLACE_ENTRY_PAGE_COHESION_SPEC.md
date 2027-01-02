# Place Entry Page — Layout, Stacking & Cohesion Spec

> **Status:** IMPLEMENTATION-READY v2 (cohesion patch — first implementation slice)
> **Surface:** `/place/[slug]` — unclaimed directory-presence seed entry, with parity constraints for `/place/category/[categorySlug]` and `/place/city/[citySlug]`
> **Reference capture:** `https://visibleshelf.com/place/money-saver-international-food-market?shelf=directory%2Fcategory%2Finternational-grocery-store`
> **Captured:** 2027-01-02 (5 operator screenshots at ~1024px + live DOM fetch)
> **Code state:** `staging` @ `5d5afd74a`
> **Design system:** Terrazzo (off-white) — place module overrides live in
> `apps/web/src/app/vs-home-redesign.css:2243-2720` (`.vs-place-module`).
> **Companion specs:**
> - `docs/LocalBiz/SHELF_TRAFFIC_GROWTH_SPEC.md` (shelf referrer, siblings rail, deferred sticky claim pill)
> - `docs/LocalBiz/MULTI_CATEGORY_SHELF_PLACEMENT_AND_CLAIM_CTA_SPEC.md` (parallel `/place` vs `/directory` browse engines)
> - `docs/LocalBiz/CATEGORY_PAGE_LAYOUT_RESTRUCTURE_SPEC.md` (shared category/location shelf flow; this spec adds the missing shared card/action contract)
> - `docs/LocalBiz/VISIBLE_SHELF_DIRECTORY_PLACE_ABOUT_SPEC.md` (owner-offer page copy)
> - `docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md` (§1.1 CTA canon, §1.2 terminology sweep)
> - `docs/HOMEPAGE_BOUNCE_DIAGNOSIS_SPEC.md` (evidence-led audit format)

---

## 1. Verdict

**No — the page has the right material and the right visual language, but it is not yet the best use of the page.**

The page is doing two jobs in one scroll: a **shopper utility page** (is it open, where is it, how do I call, what do they sell, what else is nearby) and an **owner-acquisition landing page** (claim it, add 5 products, read a report, add your business). Neither job gets a clean hierarchy:

- **Shopper facts are split across cards and mis-stacked on mobile.** Hours/status sits in the right column; Directions sits in the map card; Call sits in the contact card; the title plate has none of them. On mobile the grid collapses **main → sidebar**, so hours and status render **after the map, the contact card, and the 300×250 "Your free business report" sponsored box**.
- **The owner pitch is repeated 5–6 times in 6 different voices**, from the unclaimed banner (no CTA) through the map footnote, the attributes "Confirm or correct" hook, the keyword "tune them" link, the Claim & share card, the 5-slot band, and the footer "Claim Your Listing" — while the only real claim button sits ~5 screens down, **after** the shopper onward links.
- **The shopper's best content is buried.** The store narrative ("About this listing") comes after a 30+ chip raw attribute wall, and the onward shelf rail comes after the keyword dump.
- **The page links to two parallel directory graphs** (`/place/*` and `/directory/*`) for the same category and city, with three nouns ("Places", "Directory", "Stores") for the same concept.
- **The Terrazzo restyle is carried by CSS overrides**, so legacy blue/green/yellow accents, rounded pills, emoji icons, and a bright blue QR code leak through.

What is working and should be kept: the compact title plate (content begins in the first viewport), the shelf-referrer `?shelf=` back link + siblings rail, the honest "Reported features / Sources" framing, the labeled illustrative shelf preview (and its SSR exclusion), the `/c/{code}` claim short path, and the map Directions affordance.

**Cohesion patch (2027-01-02):** the original audit under-specified the shelf pair. Category and location already share the same macro flow from `CATEGORY_PAGE_LAYOUT_RESTRUCTURE_SPEC.md` (orientation → scoped controls → listings → proof → guide/disclosure → CTAs), but they do **not** yet share the same business-card action contract. That missing parity is now a P0 gap (P0-7) and part of the first implementation slice.

---

## 2. Current render order

Actual rendered order for the reference seed (sections that returned null on this seed are marked — they are conditional gaps, not absent code).

### 2.1 Desktop (≥1024px, two-column grid)

| # | Section (zone) | Audience | What renders on this seed |
|---|---|---|---|
| 1 | `PlaceHeader` (layout) | Shopper | Brand "VisibleShelf / Places Directory"; nav **Browse All · Directory · Home**; no actions (`showActions={false}`) |
| 2 | `place-header` (hero) | Both | Back to International Grocery Store; tabs **Listing / About / Photos**; H1; subtitle "International Grocery Store"; **Unclaimed listing** pill; **Browse:** category + city chips |
| 3 | `unclaimed-banner` (top) | Owner | 4-line provenance + "claim it free … pick your own web address … put up to 5 products on the map" — **no link/CTA** |
| 4 | `map` (main, left 7/12) | Shopper | Location plaque, Google map, Get Directions + View on Google Maps, **owner paragraph** ("Today this map pin only shows your store location… Clover POS…") |
| 5 | `contact` (main) | Shopper | Contact plaque + **Contact Us** + "2 contact methods" pill; address; phone |
| 6 | `market-intel-square` (main) | Both | **SPONSORED** dashed 300×250 box: "Your free business report" + "See the report →" |
| 7 | `hours` (sidebar, right 5/12) | Shopper | **Store Status** plaque + **Store Hours** heading + CLOSED badge + "Today 9 AM – 9 PM" chip + "Closed now • Opens today at 9:00 AM EST" + 7 day rows with "EST" on each |
| 8 | `attributes` (sidebar) | Shopper | **Reported features** card (paper/peach): 30+ ungrouped chips; "Sources: google, apple maps, mapquest, loc8nearme +8 more"; "Own this business? Confirm or correct what's listed →" |
| 9 | `provenance` (full) | Shopper | About this listing — narrative paragraph |
| 10 | `keywords` (full) | Both | **Filed under these searches** + "Claim this listing to tune them"; 15 `#` tags incl. `#grocery_plus_prepared_foods`, `#in`, `#retail` |
| 11 | `shelf-siblings` (full) | Shopper | **More International Grocery Store in Indianapolis** + "View the full shelf →"; 2 sibling cards in a 3-col grid (empty third column) |
| 12 | `browse-places` (full) | Shopper | Centered "Browse more places" + category chip + "Places in Indianapolis" chip |
| 13 | `claim-card` (full) | Owner/Shopper | **Claim & share**: "Claiming is free…" + **Claim this listing** button + "Learn what VisibleShelf offers"; right: QR "Scan to Share" + "Small (256px)" + "Scan to visit" |
| 14 | `shelf-slots` (full) | Owner | Full-width soft band: "Add your five most-requested items free." + paragraph + "See how your shelf gets found →"; right: "Example shelf — claim to make it yours" with 5 invented prices + "In Stock" |
| 15 | `market-intel` (full) | Both | **Market Intel** plaque → "How We Found This Business" card + "Read the free report →" → collapsed row **Market Intel** / "Insights available" |
| 16 | `claim-inquiry` (full) | Owner | *Not rendered* (seed has an active claim token) |
| 17 | `gbp-reviews` / `curated-reviews` / `gbp-posts` / `gbp-photos` (full) | Shopper | *Not rendered* (no GBP data on this seed) |
| 18 | `last-viewed` (trailing) | Shopper | **Recently Viewed** plaque + **Recently Viewed Stores** h3 + 1 storefront-style card ("Store Highlights", "VIEWED 1/2/2027", heart button) + "Browse All Stores →" |
| 19 | `chain-locations` (trailing) | Shopper | *Not rendered* (no chain) |
| 20 | `suggest-add` (trailing) | Both | "Own a business that's missing?" / Add your business + "Don't see a business you know?" / Suggest a business |
| 21 | `PoweredByFooter` | Both | Disclaimer ("listed from public information. This is not a claimed profile and may be incomplete.") + Powered by + Terms · Privacy · Legal · Support · **Claim Your Listing** |

Also not rendered on this seed: `gallery` (no photos), `coupons`, `flyer`. `LastViewed` would instead render its **empty state** for a first-time visitor (see P0-6).

### 2.2 Mobile DOM order (<1024px)

The grid is `grid-cols-1 lg:grid-cols-12` with the main column first (`PlaceEntryEditorialLayout.tsx:117-126`), so the order is:

`hero → unclaimed banner → map → contact → SPONSORED report box → Store Status/hours → Reported features → About → keywords → siblings → browse → Claim & share → 5-slot band → Market Intel → Recently Viewed → Add/Suggest → footer`

That is a **desktop-first stack**: the two facts a shopper needs first (open/closed + hours, and the phone number) come after a map iframe, a contact card, and a 300×250 promo.

---

## 3. What works (keep)

| Keep | Why |
|---|---|
| Compact title plate override (`vs-home-redesign.css:2548-2563`) | Listing content starts in the first viewport; the hero no longer behaves like a marketing banner |
| `?shelf=` referrer back link + siblings rail (`SHELF_TRAFFIC_GROWTH_SPEC` P1) | Preserves the shelf the shopper browsed from and gives a measured onward path (`source=related`) |
| "Reported features" honesty framing (`ListingAttributeSections.tsx:282-295`) | "Spotted in public sources — not yet confirmed by the owner" + visible sources line + claim-to-correct hook is trust-positive |
| Illustrative shelf preview is labeled and SSR-excluded (`ShelfSlotsPreview.tsx:51-68`) | Honest framing and crawl hygiene; keep the mount gate and the `Illustrative preview` badge |
| Claim short path `/c/{code}` (`placeSections.tsx:615-619`) | Survives token reissue; keep as the canonical claim href |
| `LocalBusiness` + breadcrumb JSON-LD, `StoreViewTracker`, Layer-3 tracking hooks | SEO + attribution are wired; preserve them through any restack |

---

## 4. Gap register

### 4.0 Summary

| ID | P | Theme | One-line gap |
|---|---|---|---|
| P0-1 | P0 | Stacking | Mobile puts Store Status/hours after map, contact, and the sponsored box |
| P0-2 | P0 | Placement | No shopper action cluster (Call / Directions / Hours) near the title |
| P0-3 | P0 | Funnel | Claim funnel fragmented; top banner has no CTA; 6 claim labels; "Add your business" competes with claim |
| P0-4 | P0 | IA | Parallel `/place` and `/directory` link graphs split the shelf session |
| P0-5 | P0 | Hierarchy | Raw attribute wall + owner promos precede the narrative; About is buried |
| P0-6 | P0 | Empty states | Cold visitors get a "No recently viewed items" empty section; 6-skeleton grid; 280px SSR gap |
| P0-7 | P0 | Shelf parity | Category cards expose View details/Call/claim affordances; location cards are whole-card links with no tap-to-call or visible action |
| P1-1 | P1 | Duplication | Hero repeats category 2–3×; referrer label overrides business category; back link = Browse chip URL |
| P1-2 | P1 | Referrer | `directory_category` back link drops city scope; subpages drop `?shelf=` entirely |
| P1-3 | P1 | Duplication | "Browse more places" duplicates siblings rail + hero chips (5 links to the same two shelves) |
| P1-4 | P1 | Layout | Siblings rail leaves an empty third column; heading grammar singular |
| P1-5 | P1 | Hours card | 5 stacked status expressions, 7 identical rows, repeated timezone, double heading |
| P1-6 | P1 | Contact card | "Contact Us" isn't a form; count pill counts the address; address duplicates map; collapsible hides nothing |
| P1-7 | P1 | Promo | "Sponsored" free-report box duplicates the Market Intel report promo and sits in the shopper column |
| P1-8 | P1 | Market Intel | Triple framing (plaque + card + collapsible) and owner-facing intel on a shopper page |
| P1-9 | P1 | Claim & share | Conflates owner claim with shopper share; "Scan to Share" vs "Scan to visit"; blue QR; drops `?shelf=` |
| P1-10 | P1 | Shelf slots | Owner copy + invented prices/"In Stock" on a shopper page; third 5-slot pitch; heavy full-width band |
| P1-11 | P1 | Suggest-add | "Add your business" competes with claim and risks duplicate listing |
| P1-12 | P1 | Recently Viewed | Storefront card language differs from sibling cards; duplicate heading; "Store Highlights" mislabel; ambiguous date |
| P1-13 | P1 | Keywords | Raw taxonomy key, state code, near-dupes, contradictory category terms; click leaves `/place` |
| P2-1 | P2 | Naming | Three nouns (Places / Directory / Stores); header nav order; no active state |
| P2-2 | P2 | CTA copy | Six claim labels; footer "Claim Your Listing" points to `/place/about` |
| P2-3 | P2 | CTA copy | Three labels for the same `/place/about` destination |
| P2-4 | P2 | Metaphor | "Shelf" means category shelf, 5 product slots, and the sibling rail on one page |
| P2-5 | P2 | Copy | "Store Status", "Filed under these searches", "tune them", "documented the work", "five" vs "5", time formats |
| P2-6 | P2 | Data copy | Duplicate/overlapping attribute chips; lowercase source names; unexpandable "+8 more" |
| P2-7 | P2 | Microcopy | "Scan to Share" vs "Scan to visit"; "Small (256px)"; "VIEWED 1/2/2027" |
| P2-8 | P2 | Metadata | Subpage titles use raw slug (`${slug} - About`); "VisibleShelf Place" vs "Places Directory" |
| P3-1 | P3 | Visual | Mixed radii/fills/badge languages (square plaques vs rounded chips vs square status badges) |
| P3-2 | P3 | Visual | Legacy accents leak: green gradient divider, blue QR/download link, emoji vs Lucide icons, yellow icon |
| P3-3 | P3 | Visual | Container/rhythm jumps: `max-w-7xl` vs `5xl` vs `3xl` vs `container`; inset cards vs full-bleed strips |
| P3-4 | P3 | Visual | Heading treatment inconsistent: plaque vs h2 vs h3; nested plaque + inner heading |
| P3-5 | P3 | Visual | Subpage chrome mismatch: boxed tabs only on entry; plain links on subpages; back label differs; no active tab |
| P3-6 | P3 | Map | Google iframe chrome clashes; "View on Google Maps" duplicates "Get Directions" (same URL) |
| P3-7 | P3 | Shift | SSR placeholder + skeleton grids cause layout shift |
| P4-1 | P4 | Routes | Photos tab shown with no photos; About subpage duplicates entry sections (thin/duplicate pages) |
| P4-2 | P4 | A11y | JSON-LD breadcrumb mismatch; no `aria-current`; collapsibles lack `aria-expanded`; generic QR alt |
| P4-3 | P4 | Context | `?shelf=` lost on subpage tabs, QR URL, and keyword click |

---

### 4.1 P0 — Stacking and audience (fix first)

#### P0-1 — Mobile stacking buries hours/status behind map, contact, and the sponsored box

**Evidence:** `PlaceEntryEditorialLayout.tsx:117-126` renders `zones.main` before `zones.sidebar` inside `grid-cols-1 lg:grid-cols-12`; `PLACE_ZONE_SPEC` (`placeSections.tsx:63-74`) puts `market-intel-square` in `main` and `hours` in `sidebar`.

**Problem:** At <1024px the shopper scrolls through the hero, a 4-line unclaimed banner, the map iframe + owner footnote, the contact card, and a 300×250 "Your free business report" box before reaching the open/closed badge and weekly hours. Hours is the primary question for a grocery store; the promo box is the least important element on the page.

**Fix:** Reorder the mobile stack independently of the desktop columns. Implementation architecture: split the sidebar into direct grid children (`hours` first, `attributes` after the main column) and use explicit `lg` grid placement so desktop keeps the two-column scan while mobile gets the utility-first order. Target mobile order: title plate + actions (with today's status) → compact provenance strip → detailed hours/status → map/directions → contact/call → about → attributes → onward → owner block → intel → footer. The free-report square is removed from this content column entirely (P1-7), so it cannot sit between contact and hours.

**Acceptance:** At 390px, the title-plate action row shows today's status and detailed Store Hours renders before the map; no sponsored/report box renders between contact and hours.

#### P0-2 — No unified shopper action cluster near the title

**Evidence:** `place-header` (`placeSections.tsx:103-179`) renders only title/badges/browse chips. Directions lives in `GoogleMapEmbed` (`GoogleMapEmbed.tsx:107-131`), phone in `ContactInformationCollapsible.tsx:97-104`, hours in the sidebar card.

**Problem:** The three actions a shopper wants (call, directions, is it open) are in three different cards in two columns. There is no tap-to-call in the first viewport; on mobile the phone number is below the map.

**Fix:** Add a compact action row to the title plate or directly under it: **Get Directions** (maps link), **Call** (`tel:`), **Hours** (anchor to Store Status with today's status), and optionally **Share** (the QR/share card). Keep the existing map/contact cards as the detailed view; don't duplicate the phone number's visual weight.

**Acceptance:** At 390px and 1024px, Call and Get Directions are visible without scrolling past the first content card; actions are keyboard focusable with visible focus rings.

#### P0-3 — Claim funnel is fragmented, buried, and occasionally contradicts itself

**Evidence:**
- Top banner tells the owner "you can claim it free…" but carries no link/CTA (`UnclaimedDirectoryBanner.tsx:22-40`; the component comment says this is intentional).
- The first real claim button is `claim-card` at position 13 of 21 (`placeSections.tsx:357-403`), after the sibling rail and "Browse more places".
- Claim wording has six variants: "Claim this listing" (`placeSections.tsx:373`), "Are you the owner?" (`:378`), "Own this business? Confirm or correct what's listed →" (`ListingAttributeSections.tsx:297-304`), "Claim it free" (`placeSections.tsx:284`), "Claim this listing to tune them" (`placeSections.tsx:338-343`), "Claim Your Listing" (`PoweredByFooter.tsx:42-44`).
- `suggest-add` renders "Own a business that's missing?" / Add your business (`AddBusinessCta.tsx:30-51`) on an **unclaimed listing** — the owner is already on their listing page; adding a new business can create a duplicate.
- `NARRATIVE_COPY_APPROVAL_MATRIX.md` §1.1 already approved "Claim your free listing" as the canonical merchant action and made add-business a no-results escape hatch.
- `SHELF_TRAFFIC_GROWTH_SPEC.md` P3 already proposed a sticky "Is this your business?" pill and deferred it as a fast-follow.

**Problem:** The owner gets 6 differently-worded asks with no single path, while the only button sits below shopper onward links. On mobile it is further down. The page also tells owners to "add your business" on a page that already exists for them.

**Fix:**
1. Make the top provenance strip carry one inline link: "Is this your business? **Claim your free listing** →" pointing at `claimHref`.
2. Consolidate owner CTAs into **one** owner block (see §5): canonical button "Claim your free listing", claim benefits, QR, "See what claiming includes" → `/place/about`.
3. Replace the scattered claim hooks (map footnote, keyword "tune them", attributes "Confirm or correct", hours "Claim it free") with one consistent inline label, or remove the duplicate hooks where the owner block is already visible.
4. Suppress the "Add your business" card on unclaimed `/place` entries (keep "Know a business we're missing?" suggestion); per matrix §1.1, add-business is a no-results escape hatch, not a listing-page CTA.
5. Revisit the deferred sticky claim pill (SHELF_TRAFFIC P3) once the owner block is consolidated.

**Acceptance:** One primary claim button label across the page; the top strip has a working claim link; "Add your business" is not shown on unclaimed `/place` entries; claim link uses `/c/{code}` when available.

#### P0-4 — Parallel `/place` and `/directory` link graphs split the shelf session

**Evidence:**
- Hero back link for `?shelf=directory/category/international-grocery-store` → `/directory/categories/international-grocery-store` (`place-shelves.ts:226-232`).
- Hero Browse chips → `/directory/categories/...` and `/directory/location/...` (`getCategoryUrl` default `slug.ts:116-122`; `getCityUrl` default `slug.ts:149-155`).
- Siblings "View the full shelf" → `/place/category/...?city=...` (`ShelfSiblingsRail.tsx:52-57`; `place-shelves.ts:154-158`).
- "Browse more places" category chip → `/place/category/...` **without** city; city chip → `/place/city/...` (`placeSections.tsx:508-547`).
- Keyword click → `/directory?q=...` (`DirectoryKeywordTags.tsx:20-33`).
- Header exposes both "Browse All" (`/place`) and "Directory" (`/directory`) with no explanation (`PlaceHeader.tsx:16-25`).
- `MULTI_CATEGORY_SHELF_PLACEMENT_AND_CLAIM_CTA_SPEC.md` §1 documents the two engines as currently disagreeing on secondary categories.

**Problem:** The same shelf is reachable under two different URLs, and the page alternates between them. A shopper who clicked from a `/place` shelf and then clicks the hero Browse chip, a keyword, or "Browse All Stores" leaves the `/place` graph that owns the shelf session — directly against the SHELF_TRAFFIC_GROWTH_SPEC goal of keeping sessions in the shelf graph.

**Fix:**
- Preserve the referrer's exact surface for the **Back** link (including market scope — see P1-2).
- Make browse/category/city links use the **current surface** (or the referrer's surface when present) instead of a hardcoded default. For `/place` entries, hero Browse chips, keyword search, and "Browse more places" should stay on `/place/*`; for a `directory_*` referrer, keep the back link on `/directory/*` but do not scatter the rest of the page across both.
- Until the two engines converge, expose **one** browse link in the `/place` header (drop the duplicate "Directory" item or label the two destinations distinctly). Revisit once the multi-category engine work lands.

**Acceptance:** From a `/place/category/*` referrer, every category/city link on the entry page resolves under `/place/*`; from a `/directory/categories/*` referrer, the back link returns to the same city-scoped directory category; no page has both "Browse All" and "Directory" pointing at different graphs without a visible distinction.

#### P0-5 — Raw attribute wall and owner promos precede the narrative

**Evidence:** `PLACE_ZONE_SPEC` puts `attributes` in the sidebar after `hours`, `provenance` in `full` after the grid (`placeSections.tsx:63-74`). On the live seed the "Reported features" card holds ~30 chips (`Wheelchair accessible entrance`, `Wheelchair accessible parking lot`, `Wheelchair accessible restroom`, `Wheelchair accessible seating`, `Wheelchair Accessible`, `Accepts Apple Pay`, `Amex, Debit, Mastercard, Visa, Discover`, `NFC mobile payments`, `Accepts credit cards`, `In-Store Pickup`, `Delivery`, `Offers same-day delivery`, `Delivery on orders over $50`, `Halal meat (hand-slaughtered)`, `Fully halal, no alcohol allowed`, `Habesha groceries`, …) and renders **before** "About this listing".

**Problem:** The narrative is the most useful shopper content (what this store is, what it carries, where it is); the chip wall is the least scannable. On mobile the chip wall comes before the narrative. The map footnote and unclaimed banner add more owner copy before the shopper reaches the narrative.

**Fix:**
- Move `provenance` (About this listing) **above** the attributes card in reading order (or into the top of the main column), and group/collapse attributes behind a summary (see P2-6).
- Move the map's owner paragraph out of the map card into the owner block; keep the map card shopper-only.
- Consider a short "at a glance" summary line (category + neighborhood + hours summary + signature facts) near the title, with the full narrative below.

**Acceptance:** On mobile and desktop, "About this listing" precedes the full "Reported features" list; the map card contains no owner-only paragraph.

#### P0-6 — Cold-visitor empty/loading states add dead sections and layout shift

**Evidence:**
- `LastViewed` defaults `showEmptyState = true` (`LastViewed.tsx:131`) and renders a full-width "No recently viewed items" section when the visitor has no history (`:328-341`). `placeSections.tsx:556` renders it unconditionally.
- While loading it renders **6** skeleton cards in a 3-col grid (`LastViewed.tsx:317-327`), even though the section usually has 0–1 stores.
- `ShelfSlotsPreview` renders a `min-h-[280px]` empty placeholder until mount (`ShelfSlotsPreview.tsx:61-65`), then swaps in a ~350px card.
- `LastViewed` heading is duplicated: plaque "Recently Viewed" (`:313-315`) + h3 "Recently Viewed Stores" (`:592`).

**Problem:** Most `/place` traffic is cold (search/shelf visitors), so the Recently Viewed section is an empty slab on first visit and a 6-skeleton shift on every visit. The shelf preview's SSR placeholder reserves less height than the mounted card.

**Fix:**
- Pass `showEmptyState={false}` on `/place` (or only render `last-viewed` when the client reports history); render 1–2 skeletons max or a single reserved card height.
- Remove the duplicate h3; one heading only.
- Match the `ShelfSlotsPreview` SSR placeholder height to the mounted content (or render a static skeleton of the same card) to eliminate CLS.

**Acceptance:** First-time visitor sees no "No recently viewed items" section; no CLS jump from the shelf preview or Recently Viewed; one "Recently viewed" heading.

#### P0-7 — Category and location shelves do not share the same business-card action contract

**Evidence:** `/place/category/[categorySlug]` renders `PlaceCard` (`PlaceCategoryClient.tsx:392-546`) with a visible title link, tap-to-call phone link, wrapped hours message, "View details" action, and claim/claimed affordance. `/place/city/[citySlug]` renders `CityPlaceCard` (`PlaceCityClient.tsx:415-473`) as one whole-card `<Link>` with no visible action row, no explicit claim/claimed affordance, and no logo treatment even though the API projects `logoUrl`/`zipCode` in the same `PlaceListing` shape (`PlacesBrowsePublicService.ts:22-51`).

**Problem:** The two shelves are the same shopper job — scan businesses in a market, then call, get directions, or open details — but they train different interactions. On mobile the location card's phone number is only text inside the card link, so a shopper cannot call without first opening the entry. Nested-interaction constraints also make the whole-card pattern less accessible and harder to extend.

**Fix:** Introduce one shared `ShelfPlaceCard` contract used by both category and location shelves:

- title/business name links to the attributed entry URL and fires the shelf click hook;
- hours badge/message, SNAP/EBT, delivery/pickup, description, category/context line, address, phone, and logo treatment use one grammar;
- phone is a real `tel:` link with a ≥44px hit target;
- one visible primary action, "View details", carries the same attributed entry URL;
- claim/claimed status renders when the surface's data includes it, never as a competing primary action;
- the card is not one giant link when it contains phone/claim actions.

Valid shelf differences stay explicit: category may show the shelf category line and claim token; location may omit the redundant category line inside its grouped shelf sections and may show compact repeat rows for businesses already carded once. Those are data/context differences, not different interaction models.

**Acceptance:** At 390px, a shopper can tap Call or View details from both `/place/category/*` and `/place/city/*` cards without opening the entry first; both surfaces use the same component/card grammar; no nested interactive elements are required.

---

### 4.2 P1 — Placement and duplication

#### P1-1 — Hero repeats the category 2–3× and conflates referrer with identity

**Evidence:** `displayCategory = referrerShelf?.categoryLabel || listing.primaryCategory` (`placeSections.tsx:622`, rendered `:113-115`); `Back to {referrerShelf?.label || 'Directory'}` (`PlaceEntryEditorialLayout.tsx:92-97`); `Browse:` chip uses `listing.primaryCategory` (`placeSections.tsx:136-143`). For this seed all three read "International Grocery Store"; the Back link and the Browse category chip resolve to the **same** `/directory/categories/international-grocery-store` URL.

**Problem:** The hero says the category name three times, two of them as links to the same URL. When a referrer shelf differs from the primary category, the subtitle shows the shelf the shopper came from as if it were the business's category.

**Fix:** Keep the subtitle as the business's primary category. Keep the back link as the referrer (it already carries the label). Remove the redundant category Browse chip when it duplicates the back link, or reduce "Browse:" to the city chip + secondary shelves. If the referrer differs, surface it as context on the back link, not as the subtitle.

**Acceptance:** Hero contains the category once as the business subtitle and at most one category link; the referrer shelf is visible only on the back link.

#### P1-2 — Referrer back link loses market scope; subpages drop `?shelf=`

**Evidence:** `resolveReferrerShelf` for `place_category` scopes the return href to the listing's market when live (`place-shelves.ts:217-222`); for `directory_category` it returns `/directory/categories/${ref}` with no city/state (`:226-232`). `PlaceSubPageClient` passes `referrerShelf: null` (`PlaceSubPageClient.tsx:87`), and its nav links are slug-only (`nav.ts:64-76`), so switching to About/Photos loses the shelf and the back link becomes `/place/{slug}` with the business name.

**Problem:** A shopper who came from a city-scoped category page returns to the national category page. Switching tabs on the entry page drops the shelf context entirely, so the "Back" link no longer returns to the shelf.

**Fix:** Give `directory_category` the same market-scoping ladder as `place_category` (resolve the shelf label to the listing's city/state when the shelf is live there). Carry the resolved `?shelf=` (and `source`) through the subpage tab hrefs, and keep the referrer-aware back link on subpages.

**Acceptance:** Back from `/place/{slug}?shelf=directory/category/...` returns to the city-scoped category when the listing's market has that shelf; entry → About → Back returns to the shelf the shopper came from.

#### P1-3 — "Browse more places" duplicates the siblings rail and hero chips

**Evidence:** `browse-places` (`placeSections.tsx:508-547`) renders category + city chips; `shelf-siblings` (`:551-554`) immediately above already links "View the full shelf →" to the same category (city-scoped), and the hero already has Browse chips. The `PLACE_ZONE_SPEC` comment (`:68-70`) says the two shelf-graph strips are intentionally adjacent.

**Problem:** Five category/city links in three consecutive sections, with inconsistent scoping (city-scoped siblings link vs national browse-places chip). The centered "Browse more local businesses by category or city." sentence is filler.

**Fix:** Fold "Browse more places" into the siblings rail as a compact footer row ("Browse all International Grocery Store" and "Places in Indianapolis") or remove it when the rail renders. If kept as a standalone, align its category link scoping with the rail's and drop the filler sentence.

**Acceptance:** One category destination per surface on the page; no two consecutive sections both offer a "browse" block.

#### P1-4 — Siblings rail leaves an empty third column

**Evidence:** `ShelfSiblingsRail.tsx:60` uses `sm:grid-cols-2 lg:grid-cols-3`; the reference seed has 2 siblings, so the third column is empty (visible in capture 3).

**Problem:** The rail looks unfinished with two cards; the "View the full shelf" link is small and far right.

**Fix:** When `places.length < 3`, use a 2-col grid, or fill the last slot with a "View the full shelf →" card. Also fix heading grammar: "More International Grocery Stores in Indianapolis" (plural) — see copy matrix.

**Acceptance:** 2-sibling rail has no empty column; heading uses the plural label.

#### P1-5 — Store Status card stacks five status expressions and seven identical rows

**Evidence:** `placeSections.tsx:265-294` renders plaque "Store Status" → `BusinessHoursCollapsible` header "Store Hours" + `HoursStatusBadge` (CLOSED) + `todaySummary` chip ("Today 9 AM – 9 PM") + `HoursStatusMessage` ("Closed now • Opens today at 9:00 AM EST") → 7 day rows with `EST` appended on each (`BusinessHoursCollapsible.tsx:106-203`). The card is expanded by default (`:60`).

**Problem:** For a store open 9–9 every day, the card says the same thing five times and uses ~330px to do it. The red "CLOSED" badge + red-tinted "Today" row can read as "closed today" rather than "closed right now, opens at 9". "Store Status" and "Store Hours" are two names for one card.

**Fix:**
- One heading ("Store Hours"); drop the outer "Store Status" plaque or make the plaque the only heading.
- Collapse uniform weeks to a one-line summary ("Open every day 9 AM – 9 PM") with an expandable full week; keep today's row visible.
- State the timezone once in the header ("All times EST"), not on every row.
- Consider a less alarming closed state label ("Closed now, opens 9 AM") when the store opens later today.

**Acceptance:** Uniform-week store renders a compact summary with the week expandable; timezone appears once; no duplicated heading.

#### P1-6 — Contact card duplicates the address and calls itself "Contact Us"

**Evidence:** `placeSections.tsx:226-248` renders plaque "Contact" → `ContactInformationCollapsible` with header "Contact Us" + count pill (`ContactInformationCollapsible.tsx:64-81`); count includes the address (`:52-59`); address row (`:87-94`); phone (`:97-104`). The card is expanded by default and has a collapse chevron that hides nothing important.

**Problem:** "Contact Us" implies a contact form; this is the store's contact details. "2 contact methods" counts the street address, which is already shown in the map card. The extra outer plaque + inner heading + pill is three labels for two rows.

**Fix:** One heading ("Contact"); show phone (and website/email when present) as the primary rows; keep the address in the Location card only (or make Contact a single-line "Phone · Address" without a separate collapsible). Drop the count pill or change it to "Phone" / "Phone + address". Remove the collapse behavior for a 2-row card.

**Acceptance:** Contact card has one heading, no count pill, no duplicated address, no collapse chevron when there are ≤2 rows.

#### P1-7 — "Sponsored" free-report box duplicates the Market Intel promo

**Evidence:** `market-intel-square` renders `MarketIntelBanner variant="square" surfaceType="seed"` (`placeSections.tsx:250-263`); `BannerSlot` labels it **"Sponsored"** by default (`BannerSlot.tsx:34,46-48`); the seed promo copy is "Your free business report" / "We found this business … documented the work in a free report." / "See the report →" (`MarketIntelBanner.tsx:51-55,242-246`). Later, `market-intel` renders `MarketIntelSidebar` with a **"How We Found This Business"** card and "Read the free report →" (`MarketIntelSidebar.tsx:169-180`) — the same destination (`bannerReportTrackedPath`).

**Problem:** Two promos for the same free report, with two titles, two voices, and two CTAs, in two different visual treatments (dashed ad slot vs white card). Labeling platform-owned content "Sponsored" signals paid placement on an already-unclaimed listing and erodes trust. The square sits in the shopper's main column between Contact and the full-width sections.

**Fix:** Keep **one** free-report entry point. Prefer the Market Intel card (it has the honest provenance framing and lives with the other intel). If the 300×250 slot must stay (revenue/CLS contract), relabel it "From VisibleShelf" (not "Sponsored"), align its title/CTA with the card, and move it out of the shopper's first-content column (e.g., into the owner block or below Market Intel). Unify the copy: one title, one CTA.

**Acceptance:** Only one "free report" CTA is visible on the page; no house creative is labeled "Sponsored"; the square slot no longer sits between Contact and Store Status.

#### P1-8 — Market Intel is framed three times and is owner-facing

**Evidence:** `placeSections.tsx:437-451` renders plaque "Market Intel" → `MarketIntelSidebar` always-visible "How We Found This Business" card (`MarketIntelSidebar.tsx:169-180`) → toggle row also labeled "Market Intel" with "Insights available" (`:192-210`) → when opened: tall banner, Growth Opportunities, How It Stacks Up, Full Audit Report, plus `OwnerReportOfferCard` (a paid report offer) (`:185-189, 213-385`).

**Problem:** Three labels for one module (plaque, card title, toggle row) and the content inside is an owner/audit sales pitch (paid visibility report) on a shopper page. "How We Found This Business" is provenance, not market intel; the toggle row's "Market Intel" repeats the plaque.

**Fix:** One module label. Use "How we found this business" as the visible card (provenance), with a single collapsed "More insights" row; rename the plaque to match. Hide or gate the paid owner report offer behind the owner block/claim flow so shopper-facing expansion shows shopper-safe intel (or keep it collapsed and clearly labeled "For the owner"). Don't render the tall banner promo inside the panel if the same report is already promoted above.

**Acceptance:** One heading for the module; one collapsed toggle with a distinct label; no paid-report CTA visible to an anonymous shopper without expanding an owner-labeled section.

#### P1-9 — "Claim & share" conflates owner claim and shopper share; QR copy contradicts itself

**Evidence:** `claim-card` (`placeSections.tsx:357-403`) heading "Claim & share"; left: claim copy + button + "Learn what VisibleShelf offers"; right: `TenantQRCode` with `label="Scan to Share"` (`:390`), which renders h3 "Scan to Share" (`TenantQRCode.tsx:490`), a download button "Small (256px)" (`:583`), and caption "Scan to visit" (`:600`). `url={currentUrl}` = `${baseUrl}/place/${slug}` without `?shelf=` (`PlacePageClient.tsx:49`). The QR renders in the default blue (`#1a56db` / primary palette) — visible in capture 3.

**Problem:** "Claim" is for the owner; "share" is for the shopper; combining them under one heading confuses both. "Scan to Share" vs "Scan to visit" is a direct contradiction. The QR is a bright blue square in a warm ink/rust page and is visually louder than the claim button. The download label exposes pixel dimensions. The QR drops shelf attribution (`source=qr` is appended, but `?shelf=` is not).

**Fix:** Split or retitle: owner card "Own this business?" (claim), shopper affordance "Share this listing" (QR) — or keep one card with two clearly labeled columns. Use one QR caption ("Scan to visit" or "Scan to open this page on your phone"); rename the download to "Download QR" (keep the size in a title/tooltip). Style the QR in ink/paper or a neutral dark tone to match Terrazzo. Preserve `?shelf=` on the QR URL when a referrer exists.

**Acceptance:** No contradictory QR labels; download button has a human label; QR is not blue; QR URL preserves `?shelf=` when present.

#### P1-10 — 5-slot band is owner copy with invented prices on a shopper page

**Evidence:** `shelf-slots` (`placeSections.tsx:405-435`) is a full-width `bg-blue-50` (→ module-soft) band with h3 "Add your five most-requested items free.", a long owner paragraph ("…pointing them straight to your register"), and "See how your shelf gets found →". Right: `ShelfSlotsPreview` fallback `SAMPLE_SHELF_ITEMS` with prices `$7.99/$4.50/$3.99/$5.50/$8.25` and "In Stock" (`ShelfSlotsPreview.tsx:13-19,111-123`).

**Problem:** This is the third 5-slot pitch (unclaimed banner, map footnote, here). The invented prices and "In Stock" badges can be mistaken for the store's real catalog at a glance; the "Illustrative preview" badge is small. The band is the heaviest colored block on the page and interrupts the shopper's scroll between Claim & share and Market Intel.

**Fix:** Move the shelf-slots explainer into the single owner block (or link to `/place/about` which already carries the full offer); if kept on the entry page, make it a compact callout, not a full-width band. When falling back to illustrative samples, keep prices out of the shopper view or make the "Example only" framing unmissable (e.g., a ribbon, not a small badge). Use real `shelfItems` when the seed has them (the code already supports it).

**Acceptance:** At most one 5-slot explainer on the entry page; illustrative sample prices are not presentable as the store's catalog; the band no longer dominates the page.

#### P1-11 — "Add your business" competes with claiming this listing

**Evidence:** `suggest-add` (`placeSections.tsx:558-573`) renders `AddBusinessCta` ("Own a business that's missing?" / "Add your listing and get a free directory presence once our team verifies your information." → `/directory/add-business`) and `SuggestBusinessCta` ("Don't see a business you know?" → `/directory/suggest`). Both link to `/directory/*`.

**Problem:** On an unclaimed listing, the owner's job is to claim **this** listing. "Own a business that's missing?" invites a duplicate add, uses different terminology ("directory presence" vs "listing"), and points to a different funnel. "Don't see a business you know?" is a global directory suggestion prompt that reads oddly on a business page.

**Fix:** Suppress `AddBusinessCta` on `/place` unclaimed entries (or reword it to "Is this your business? Claim your free listing" pointing at `claimHref`). Keep the suggestion card as a single compact CTA, reworded to "Know a business we're missing?" and linked to the directory suggest flow.

**Acceptance:** On `/place/[slug]`, no "Add your business" CTA; owner CTA points to claim; one suggestion CTA remains.

#### P1-12 — Recently Viewed uses a different card language and mislabels its metadata

**Evidence:** `LastViewed.tsx:586-611` renders `UnifiedStoreCard` (`linkType="directory"`) while the sibling rail uses a custom `SiblingCard` (`ShelfSiblingsRail.tsx:70-142`). The reference card shows a "CLOSED" badge, a large placeholder icon, "Store Highlights" label, chips "ETHIOPIAN GROCERY STORE" and "VIEWED 1/2/2027", "Visit Store" + heart button, and "Browse All Stores →" (`LastViewed.tsx:615-624`).

**Problem:** Two card grammars on one page (sibling cards: name/address/phone/status/View details; recently viewed: storefront card with wishlist heart, "Store Highlights", uppercase category + viewed date). "Store Highlights" is misused for a category + a date; the date format is locale-ambiguous; the heart (favorite) affordance is unexplained on an unclaimed listing page.

**Fix:** Either render Recently Viewed with the same compact card as the sibling rail (or a single-row list) and drop the wishlist/heart on `/place`, or keep `UnifiedStoreCard` but align its labels ("Category", "Viewed Jan 2, 2027") and suppress the heart when there is no account context. One heading (P0-6). Link "Browse All Stores" to the chosen canonical noun (see P2-1).

**Acceptance:** One card grammar for business rails on `/place`; no "Store Highlights" label over a category/date; date is human-readable; one heading.

#### P1-13 — Keyword tags leak internal taxonomy and leave `/place`

**Evidence:** `keywords` (`placeSections.tsx:332-353`) renders `DirectoryKeywordTags` with `kw.split(':').slice(1).join(':')` (strips `key:` prefixes but not raw keys). Live tags: `#african grocery store`, `#grocery_plus_prepared_foods`, `#indianapolis`, `#in`, `#miscellaneous store`, `#kosher store`, `#retail`, `#supermarket`, `#international grocery store`, `#middle eastern grocery store`, `#halal grocery store`, `#hispanic grocery store`, `#seafood market`, `#grocery store`, `#african grocery`. Clicking pushes `/directory?q=<keyword>` (`DirectoryKeywordTags.tsx:20-33`).

**Problem:** `grocery_plus_prepared_foods` is a raw taxonomy key; `#in` is a state code; `#retail` and `#miscellaneous store` are generic; `african grocery store`/`african grocery` and `international grocery store`/`grocery store` are near-duplicates; kosher/halal/hispanic side by side can read as contradictory for one store. Clicking leaves the `/place` shelf graph for `/directory?q=`.

**Fix:** Normalize tags for display (replace underscores with spaces, drop state codes and generic `retail`/`miscellaneous store`, dedupe near-duplicates), cap to the top N (e.g., 8–10) with a "show all" toggle, and route the click to the current surface's search (or to the matching category shelf on `/place` when one resolves) instead of always `/directory?q=`.

**Acceptance:** No underscore keys or bare state codes in the tag row; no near-duplicate tags; keyword click keeps the shopper on the current shelf graph.

---

### 4.3 P2 — Copy and naming

#### P2-1 — Three nouns for one directory and a two-link header

**Evidence:** Header brand "VisibleShelf / Places Directory" (`PlaceHeader.tsx:15-17`), nav "Browse All / Directory / Home" (`:20-24`); "Browse more places" (`placeSections.tsx:512`), "Places in Indianapolis" (`:541`), "Recently Viewed Stores" (`LastViewed.tsx:592`), "Browse All Stores →" (`:621`), "get a free directory presence" (`AddBusinessCta.tsx:42`), "VisibleShelf's directory map" (`placeSections.tsx:218`). Nav order puts Home last; no active state; brand links to `/place` not `/`.

**Problem:** A shopper cannot tell whether "Places", "Directory", and "Stores" are different things, or why there are two browse links. The header offers no claim/sign-in action on an unclaimed listing.

**Fix:** Pick one public noun (recommendation: **"Directory"** for the browse surface and **"listing"** for a business page; keep "place" as the route only). Align header, section headings, footer, and cards to it. Until the engines converge, expose one browse link on `/place`. Put Home first or rely on the brand mark for Home; add active-state styling to nav/tabs. Consider a header "Claim your free listing" action on unclaimed entries.

**Acceptance:** One noun for the directory in shopper copy; one browse link per header; active nav/tab state visible; header claim action tested.

#### P2-2 — Six claim labels; footer "Claim Your Listing" is not a claim path

**Evidence:** See P0-3. `PoweredByFooter.tsx:42-44` renders "Claim Your Listing" → `/place/about` (the owner-offer page), not a claim route.

**Problem:** The same action has six names; the footer label promises a claim action but lands on a marketing page. `NARRATIVE_COPY_APPROVAL_MATRIX.md` §1.1 canon is "Claim your free listing".

**Fix:** Adopt "Claim your free listing" for the primary action everywhere (including the footer if it links to a claim route). If the footer keeps `/place/about`, label it "How claiming works" or "For business owners". Align with matrix §1.1/§1.2.

**Acceptance:** One canonical claim label on the page; footer link label matches its destination.

#### P2-3 — Three labels for the same `/place/about` destination

**Evidence:** "Learn what VisibleShelf offers" (`placeSections.tsx:381`), "See how your shelf gets found" (`:421-423`), "Claim Your Listing" (`PoweredByFooter.tsx:42-44`) all → `/place/about`.

**Problem:** Three CTAs, one destination, three promises; the shopper/owner can't tell what's behind each.

**Fix:** One secondary CTA to `/place/about` with one label ("See what claiming includes") inside the consolidated owner block; remove the other two.

**Acceptance:** One `/place/about` link on the entry page with a descriptive label.

#### P2-4 — "Shelf" means three things on one page

**Evidence:** Category shelf ("More … / View the full shelf →", `ShelfSiblingsRail.tsx:49-57`), 5 product slots ("Example shelf", `ShelfSlotsPreview.tsx:52`; "See how your shelf gets found", `placeSections.tsx:423`), and the internal section name `shelf-slots`. Also "shelf-siblings" is an internal key (not shown), but the copy mixes the two.

**Problem:** A shopper who just came from a "shelf" (category page) sees "shelf" used for a 5-product catalog and for the category rail.

**Fix:** Reserve "shelf" for product slots in owner copy (or rename one of them): use "category" / "listing" for the browse rail and "product slots" / "your 5 products" for the owner offer. E.g., "View all in International Grocery Store →" and "Put 5 products on the map — free".

**Acceptance:** "Shelf" no longer refers to both a category page and product slots in shopper-visible copy.

#### P2-5 — Copy nits that undercut the plain, local voice

| Slot | Current | Issue |
|---|---|---|
| Store card plaque | "Store Status" | Internal-sounding; card is "Store Hours" |
| Contact heading | "Contact Us" | No form here; it's the store's details |
| Keyword heading | "Filed under these searches" + "Claim this listing to tune them" | "Searches" is vague; "tune them" is internal jargon |
| Sponsored box | "We found this business … and documented the work in a free report." | "documented the work" is agency-speak; what work? |
| Map footnote | "Today this map pin only shows your store location." | Apologetic/confusing for a shopper; owner-only |
| Shelf slots heading | "Add your five most-requested items free." | "free" attaches ambiguously; use "— free" or "Put 5 products on the map, free" |
| Number style | "5 products" / "five most-requested items" / "5 product slots" | Pick one style (numerals for UI counts) |
| Hours | "9:00 AM – 9:00 PM EST" on every row; "Opens today at 9:00 AM EST" | Repeated timezone; "9 AM – 9 PM" in summary vs "9:00 AM" in rows |
| Address | "4640 W 38th St, Indianapolis, IN, 46254" | Extra comma before ZIP; US style is "Indianapolis, IN 46254" |
| About narrative | "daily accessories" | Ambiguous phrase; editorial review (see copy matrix) |

**Fix:** Apply the copy-approval matrix rows in §6; keep the merchant-voice guide rule (plain, specific, no internal jargon). Mark factual claims (hours format, 5 slots) with their source.

#### P2-6 — Reported features need dedupe, grouping, and source casing

**Evidence:** `ListingAttributeSections.tsx:44-67` aliases wheelchair variants to `accessible_*` but not the generic `Wheelchair Accessible`; payments (`Accepts Apple Pay`, `Amex, Debit, Mastercard, Visa, Discover`, `NFC mobile payments`, `Accepts credit cards`) and delivery (`Delivery`, `Offers same-day delivery`, `Delivery on orders over $50`) are not collapsed. Source line humanizes raw platform names without casing (`google, apple maps, mapquest, loc8nearme +8 more`) and `attributeSources` caps at 4 + "+N more" with no expand.

**Problem:** The chip wall buries the differentiating facts (SNAP/EBT, halal meat, in-house butcher, delivery) under 30 undifferentiated chips and near-duplicates. Mobile has no hover tooltips, so per-chip provenance is invisible; the visible Sources line helps but is truncated.

**Fix:**
- Group reported features into labeled clusters: **Accessibility**, **Payments**, **Fulfillment**, **Product range / services**.
- Dedupe/merge overlapping chips (wheelchair generic + specific; card list + Apple Pay/NFC; delivery variants) or collapse to the strongest fact with the rest behind "show more".
- Show the top 6–8 highest-signal chips by default with an expand control; keep the full set crawlable in the DOM if SEO needs it.
- Proper-case source names (`Google, Apple Maps, MapQuest, Loc8NearMe`); make "+N more" expandable.
- Keep the honesty subtitle and the claim-to-correct hook (both are good).

**Acceptance:** Reference seed's attributes render in ≤5 groups with no near-duplicate chips visible by default; source names are properly cased; "+N more" expands.

#### P2-7 — Microcopy: QR and dates

**Evidence:** "Scan to Share" (label) vs "Scan to visit" (caption) (`placeSections.tsx:390`; `TenantQRCode.tsx:490,600`); "Small (256px)" (`TenantQRCode.tsx:583`); "VIEWED 1/2/2027" (capture 5, `LastViewed`/`UnifiedStoreCard`).

**Fix:** One QR caption; "Download QR" with size in a tooltip; "Viewed Jan 2, 2027".

**Acceptance:** No contradictory QR copy; no pixel-size labels in primary buttons; human-readable dates.

#### P2-8 — Subpage metadata uses the raw slug

**Evidence:** `about/page.tsx:16-19` → `title: `${slug} - About``; `photos/page.tsx:16-19` → `${slug} - Photos`; entry `layout.tsx:48` → `${displayName} - VisibleShelf Place`.

**Problem:** `/place/money-saver-international-food-market/about` titles as `money-saver-international-food-market - About` instead of the business name; the suffix "VisibleShelf Place" conflicts with the header "Places Directory".

**Fix:** Use the listing display name for subpage titles (`generateMetadata` in `about/page.tsx:16-19` and `photos/page.tsx:16-19`); align the title suffix with the chosen public noun (P2-1).

---

### 4.4 P3 — Visual system and cohesion

#### P3-1 — Mixed corner radii, fills, and badge languages

**Evidence:** `vs-home-redesign.css:2280-2286` squares `rounded-xl/2xl/lg` inside `.vs-place-module`, and `vs-hours-badge` is squared (`:2619-2631`), but many chips remain `rounded-full`: hero Browse chips (`placeSections.tsx:139,147`), keyword tags (`DirectoryKeywordTags.tsx:41`), attribute chips (`AttributeChips`), today-hours chip (`BusinessHoursCollapsible.tsx:119`), "2 contact methods" pill (`ContactInformationCollapsible.tsx:72`), "Today" chip (`BusinessHoursCollapsible.tsx:182`). Fills mix white outline, paper/peach, soft, mint, red tint, and grey.

**Problem:** The Terrazzo system is square, ruled, and flat; the rounded pills and multicolor fills read as leftovers from the legacy theme. Plaques (square, 2px ink, hard shadow) vs pills (rounded-full, no border) vs square status badges are three different label grammars on one screen.

**Fix:** Define a small chip taxonomy in the module CSS: **plaque** (section labels), **status badge** (open/closed, square, tinted border), **tag chip** (rounded-full is acceptable only if consistently used for browsable tags), **meta pill** (square, paper fill). Map every current chip to one of these; remove ad-hoc fills.

**Acceptance:** Every chip/badge on the page matches one of the defined types; no new legacy rounded/filled classes leak in.

#### P3-2 — Legacy accents leak through the override layer

**Evidence:**
- Green gradient divider inside Contact (`ContactInformationCollapsible.tsx:86`) and orange/blue legacy dividers elsewhere; `BusinessHoursCollapsible.tsx:134` uses a black 2px top border — two divider styles.
- Blue QR code and blue download link (`TenantQRCode.tsx:412-413,583`); capture 3 shows a bright blue QR and "Small (256px)".
- Emoji icons in Market Intel cards (📋 🔍 📈 ⚖️, `MarketIntelSidebar.tsx:172,246,314,370`) vs Lucide icons elsewhere (Tag, MapPin, ShieldCheck, Building2, Lightbulb, Store).
- Yellow lightbulb icon in `SuggestBusinessCta.tsx:38` and blue/yellow icon colors in the suggest-add cards (capture 5).

**Problem:** These are the visible seams of a CSS-override redesign; they make the page feel assembled from two design systems.

**Fix:** Replace emoji with the existing Lucide icon set (or a single emoji policy); neutralize gradient dividers to the ink rule; style the QR/download in ink/paper; map suggest-add icons to the module accent. Prefer component-level cleanup over more `[class*="…"]` CSS overrides.

**Acceptance:** No blue QR, no green/orange gradient dividers, no emoji in section cards; icons share one family.

#### P3-3 — Container widths and vertical rhythm jump

**Evidence:** Cards and grids use `max-w-7xl` (`placeSections.tsx:300,334,359,406,439`; `ShelfSiblingsRail.tsx:46`; `LastViewed.tsx:312`); GBP sections use `max-w-5xl` (`placeSections.tsx:485,491,497,503`); claim-inquiry uses `max-w-3xl` (`:455`); suggest-add uses `container mx-auto` (`:559`). Full-bleed strips use `bg-white border-t` (`browse-places`, `shelf-siblings`, `last-viewed`) while cards use `max-w-7xl mx-auto ... mb-6` (`provenance`, `keywords`, `claim-card`, `shelf-slots`, `market-intel`). Paddings vary: `p-6`, `p-8`, `py-12`, `py-10`, `py-8`, `py-4`.

**Problem:** The left/right content edge shifts between sections; full-bleed rules cut across the page between inset cards; the vertical spacing is inconsistent. On a page this long, that reads as separate pages stitched together.

**Fix:** One page container (`max-w-7xl`, shared horizontal padding) and one section rhythm (e.g., 24px/32px between blocks). Decide whether full-width strips are allowed: either make all full-width sections inset cards, or make all sections full-bleed bands with the same inner container. Bring GBP/claim-inquiry/suggest-add to the same container width.

**Acceptance:** All sections share the same left/right content edge at desktop and mobile; no section is narrower without an intentional reason.

#### P3-4 — Heading treatment is inconsistent

**Evidence:** Most sections use `.vs-section-plaque` (About, Keywords, Siblings, Browse, Claim & share, Market Intel, Recently Viewed); `shelf-slots` uses a plain h3 "Add your five most-requested items free." (`placeSections.tsx:410-412`); Store Hours/Contact use h2 inside cards (`BusinessHoursCollapsible.tsx:115-117`; `ContactInformationCollapsible.tsx:69-71`); Market Intel card titles are h3 (`MarketIntelCard.tsx:44`); hero is h1; "Recently Viewed Stores" is an h3 under a plaque.

**Problem:** The plaque is the page-level section marker, but some sections skip it, and some have both a plaque and an inner heading (double heading).

**Fix:** One rule: every top-level section has one plaque (or one heading) and no nested duplicate; inner cards use a single card heading (h3). Apply to shelf-slots, Store Hours, Contact, Recently Viewed, Market Intel.

**Acceptance:** No section renders two headings for the same label; all top-level sections use the same heading component.

#### P3-5 — Subpage chrome doesn't match the entry chrome

**Evidence:** Entry subnav uses `.vs-place-subnav` boxed tabs (`PlaceEntryEditorialLayout.tsx:99-107`; CSS `vs-home-redesign.css:2652-2662`). Subpage nav uses plain `<a>` with no class (`PlaceSubPageClient.tsx:130-138`), so the tab styling disappears; subpage back link label is the business name (`:127-129`) vs entry "Back to {shelf}"; subpage hero/content uses `max-w-5xl` (`:125,144`) vs entry `max-w-7xl`; no active-tab state on either.

**Problem:** Clicking "About" visually jumps to a different header/nav system and a narrower page; the shopper loses the shelf context and the back link changes meaning.

**Fix:** Share one place hero/nav component across entry and subpages: same container width, same tab component with `aria-current="page"` on the active tab, same referrer-aware back link. Carry `?shelf=` on the tab hrefs.

**Acceptance:** Entry ↔ About ↔ Photos keeps identical chrome, width, back label, and active tab state.

#### P3-6 — Map card: Google chrome and duplicate directions links

**Evidence:** `GoogleMapEmbed.tsx:63-65` builds `embedUrl` and `directionsUrl` from the same query; both "Get Directions" and "View on Google Maps" link to the same `directionsUrl` (`:107-131`). The iframe is default Google Maps styling (blue links, POI pins) inside the Terrazzo card; capture 1 shows neighboring POI labels around the store pin.

**Problem:** Two buttons that do the same thing; the map's blue chrome and POI clutter fight the page palette and the store pin.

**Fix:** Keep "Get Directions" as the primary; make "View on Google Maps" a secondary text link (or remove it). Consider a static map thumbnail / styled embed if the Maps Embed API supports it; at minimum, don't add another blue-filled button. Move the owner footnote out (P0-5).

**Acceptance:** One primary directions action; no duplicate same-href buttons; map card contains shopper-only content.

#### P3-7 — SSR placeholder and skeleton layout shift

**Evidence:** `ShelfSlotsPreview.tsx:61-65` reserves `min-h-[280px]` then mounts a taller card; `LastViewed.tsx:317-327` reserves 6 skeletons then renders 1 card (or empty state).

**Fix:** Reserve the final height (or a fixed-height card) for the shelf preview; use 1–2 skeletons for Recently Viewed; hide Recently Viewed when there is no history (P0-6).

**Acceptance:** CLS from these two sections is zero in a Lighthouse/Web Vitals check.

---

### 4.5 P4 — Routes, data, accessibility

#### P4-1 — Photos tab appears with no photos; About subpage duplicates the entry page

**Evidence:** `buildPlaceNav` includes `about` and `photos` whenever their page config is enabled (`nav.ts:55-76`; `defaults.ts:173-194`), independent of data. `photos` sections are `place-header`, `gallery`, `gbp-photos` (`defaults.ts:186-194`); `DirectoryPhotoGalleryDisplay` returns null with no photos, so the Photos page is hero + footer. `about` sections are `place-header`, `provenance`, `claim-card`, `shelf-slots`, `market-intel`, `claim-inquiry`, `browse-places` (`:173-185`) — a subset of the entry page, minus keywords/siblings/attributes.

**Problem:** On a seed with no photos (this one), the "Photos" tab leads to an empty page. The About tab duplicates content that is already on the entry page, so neither subpage adds a distinct job.

**Fix:** Make the Photos tab data-aware: hide it when there are no gallery/GBP photos, or show a claim-to-add empty state ("No photos yet — claim to add yours"). Decide About's job: either fold the narrative into the entry page and drop the tab, or make About the full story (narrative, attributes, provenance, no claim funnel) and keep the entry page summary-only. At minimum, don't repeat the claim-card/shelf-slots funnel on About.

**Acceptance:** No tab leads to an empty page; About and entry have distinct content; duplicate sections are removed.

#### P4-2 — Accessibility gaps

**Evidence:** `PlaceEntryEditorialLayout` breadcrumb JSON-LD says Home → Directory → business (`:73-77`), but there is no visible breadcrumb and the visible back link goes to the category shelf; `PlaceEntryEditorialLayout` subnav anchors have no `aria-current` (`:99-107`); `ContactInformationCollapsible` and `BusinessHoursCollapsible` buttons have no `aria-expanded`/`aria-controls` (`ContactInformationCollapsible.tsx:64-81`; `BusinessHoursCollapsible.tsx:109-130`); `TenantQRCode` img alt is generic "QR Code" (`:500-503`); attribute chips rely on `title` tooltips for provenance (mobile has no hover; the Sources line partly compensates).

**Fix:** Add `aria-expanded`/`aria-controls` to collapsibles; `aria-current="page"` on the active tab; align the JSON-LD breadcrumb with the visible navigation (or add a visible breadcrumb); give the QR an alt that names the business and destination; ensure chip provenance is available without hover (Sources line + per-chip title is acceptable, but confirm screen-reader text).

**Acceptance:** Keyboard/screen-reader pass on entry + About; collapsibles announce expanded state; active tab announced; JSON-LD matches visible breadcrumb.

#### P4-3 — `?shelf=` context lost on subpage tabs, QR, and keyword click

**Evidence:** `PlaceSubPageClient.tsx:87` nulls `referrerShelf`; nav hrefs are slug-only (`nav.ts:64-76`); QR `currentUrl` lacks `?shelf=` (`PlacePageClient.tsx:49`); keyword click goes to `/directory?q=` (`DirectoryKeywordTags.tsx:20-33`).

**Fix:** Thread the raw `shelf` param through subpage links (and resolve the referrer on subpages); append `?shelf=` to the QR URL when present; route keyword clicks to the current surface (see P1-13).

**Acceptance:** Shelf attribution survives entry → subpage → back, QR scan, and keyword click.

---

## 5. Proposed target order and layout

This keeps the SHELF_TRAFFIC_GROWTH_SPEC P1 rule (**onward shelf path before the owner funnel**) and the existing data/wiring, while giving each audience one clear block.

### 5.1 Shared shelf-flow contract (entry ↔ category ↔ location)

The entry page is the destination; category and location are the two browse shelves that feed it. They do not need identical content, but they must feel like one system and preserve the same shopper job order.

**Shared macro flow for both shelves** (already normative in `CATEGORY_PAGE_LAYOUT_RESTRUCTURE_SPEC.md`; restated here as the cohesion contract):

1. Orientation hero: breadcrumb, one H1, one factual count/meta line, clamped packet lede, shelf-local navigation chips.
2. Scoped controls only when the endpoint supports them: category gets market chips; location gets sort/view controls. No control may navigate away to the global `/directory` search.
3. Listings first: one shared `ShelfPlaceCard` grammar (P0-7), crawlable pagination where the endpoint paginates.
4. Proof strip after consumer listings, never before them.
5. Guide/enrichment band.
6. Public-information disclosure.
7. One house market-intel impression in the surface-specific slot allowed by R8.
8. Merchant Add/Suggest CTAs and footer.

**Allowed differences:** category is a flat shelf with city/market chips; location is a grouped multi-shelf view with sort/map/pagination. Category may expose claim tokens on cards when its endpoint returns them; location may use compact repeat rows after the first full card for a multi-shelf business. These differences must not change the primary actions, tap targets, or visual grammar.

**Mobile rule:** the first screen of either shelf answers "where am I, what is here, and what can I do next"; the first business card is visible within the first two screens at 390px, and Call/View details are directly tappable without opening the entry first.

### 5.2 Desktop (≥1024px)

1. **Header** — brand "VisibleShelf"; one browse nav item (or clearly distinguished links); optional "Claim your free listing" action on unclaimed entries.
2. **Title plate** — referrer-aware Back link; H1; **primary category** subtitle; Unclaimed pill; tabs with active state; **action row**: Get Directions · Call · Hours (today's status) · Share.
3. **Provenance strip** — one line: "Assembled from public information. Not claimed yet." + **Claim your free listing**.
4. **Two-column content grid**
   - **Left (7/12):** Location (map, directions, address) → Contact (phone/website/email; no duplicate address) → About this listing (narrative).
   - **Right (5/12):** Store Hours (summary + status; week expandable; timezone once) → Reported features (grouped; top 6–8 + expand).
5. **Shopper onward** — More {category plural} in {city} rail (2-col when <3 cards, or 3rd slot = full-shelf card); fold "Browse more places" into a compact footer row of the rail.
6. **Owner block (one consolidated section)** — "Own this business?" + **Claim your free listing** + claim benefits (verify details, update hours, add a photo, web address, 5 product slots) + QR "Share this listing / Scan to visit" + "See what claiming includes" `/place/about` + optional collapsed 5-slot example. No separate full-width 5-slot band, no "Add your business" card.
7. **Market Intel** — one module: "How we found this business" card (free report) + collapsed "More insights"; no duplicate "Sponsored" square; paid owner report only behind the owner block/expand.
8. **Recently Viewed** — only when the visitor has history; one heading; compact rail consistent with sibling cards; "Browse all …" link.
9. **Suggest** — one compact "Know a business we're missing?" card (no "Add your business" on unclaimed entries).
10. **Footer** — disclaimer once; "Claim your free listing" (claim href) or "How claiming works" (`/place/about`); platform links.

### 5.3 Mobile (<1024px)

`title plate + actions (including today's status) → provenance strip with claim link → detailed Store Hours → map/directions → contact/call → About → Reported features (collapsed/grouped) → siblings rail → owner block → Market Intel (collapsed) → Recently Viewed (if history) → Suggest → footer`

The sponsored report box must not appear between contact and hours. Hours/status and Call/Directions must be reachable before the first owner promo.

---

## 6. Copy-approval matrix (proposed — needs approval before editing)

Format follows `docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md`. Rows required by the first implementation slice are approved as a batch (§10.8); rows outside that slice remain proposals. Claim source = code/live evidence; approver = operator unless noted.

| # | Slot | Current | Proposed | Claim source | Evidence | Approver |
|---|---|---|---|---|---|---|
| C-1 | Header surface label | "Places Directory" | "Directory" (or one chosen noun) | `PlaceHeader.tsx:16` | P2-1 | operator |
| C-2 | Header nav | "Browse All / Directory / Home" | "Home / Browse" (one browse link) until engines converge | `PlaceHeader.tsx:20-24` | P0-4, P2-1 | operator |
| C-3 | Back link | "Back to International Grocery Store" | "Back to International Grocery Store listings" (or breadcrumb "Directory › International Grocery Store") | live capture 1 | P1-1 | operator |
| C-4 | Unclaimed pill | "Unclaimed listing" | keep | live capture 1 | — | keep |
| C-5 | Unclaimed banner | "…claim it free to verify the details, keep the listing current, pick your own web address, and put up to 5 products on the map where shoppers browse." | "This listing is assembled from public information and hasn't been claimed yet. Is this your business? **Claim your free listing**" (benefits move to owner block) | `UnclaimedDirectoryBanner.tsx:33-37` | P0-3, P2-5 | operator |
| C-6 | Map footnote | "Today this map pin only shows your store location. Claim your listing free — its 5 product slots put your items on the map right away — and connect Clover POS or your catalog to put your full catalog on VisibleShelf's directory map and Google Maps, Search, and Shopping." | Remove from map card; move gist to owner block: "Claimed listings can put up to 5 products on the map and sync their catalog." | `placeSections.tsx:214-222` | P0-5, P1-10 | operator |
| C-7 | Store card plaque | "Store Status" | "Store Hours" (single heading) | `placeSections.tsx:268` | P1-5 | operator |
| C-8 | Contact heading | "Contact Us" + "2 contact methods" | "Contact" (no count pill) | `ContactInformationCollapsible.tsx:69-74` | P1-6 | operator |
| C-9 | Attributes claim hook | "Own this business? Confirm or correct what's listed →" | "Is this your business? Claim your free listing to confirm or correct these details →" | `ListingAttributeSections.tsx:297-304` | P0-3, P2-2 | operator |
| C-10 | Keyword heading | "Filed under these searches" | "Related searches" (or "Tags") | `placeSections.tsx:337` | P2-5 | operator |
| C-11 | Keyword claim link | "Claim this listing to tune them" | "Claim your free listing to update these" | `placeSections.tsx:338-343` | P2-2, P2-5 | operator |
| C-12 | Sponsored label | "SPONSORED" | "From VisibleShelf" (house creative) | `BannerSlot.tsx:34` | P1-7 | operator |
| C-13 | Sponsored title/body | "Your free business report" / "We found this business across public directories and local sources, and documented the work in a free report." | "How we found this business" / "See the public sources we checked and what they show, in a free report." CTA "Read the report" | `MarketIntelBanner.tsx:51-55` | P1-7, P2-5 | operator |
| C-14 | Market Intel module | Plaque "Market Intel" + card "How We Found This Business" + toggle "Market Intel / Insights available" | One label: "How we found this business" card + "More insights" toggle | `MarketIntelSidebar.tsx:169-210`; `placeSections.tsx:440` | P1-8 | operator |
| C-15 | Claim & share heading | "Claim & share" | "Own this business?" (owner column) + "Share this listing" (shopper column) | `placeSections.tsx:361` | P1-9 | operator |
| C-16 | QR labels | "Scan to Share" / "Scan to visit" / "Small (256px)" | "Share this listing" / "Scan to visit" / "Download QR" | `placeSections.tsx:390`; `TenantQRCode.tsx:490,583,600` | P1-9, P2-7 | operator |
| C-17 | Shelf slots heading | "Add your five most-requested items free." | "Put 5 products on the map — free." | `placeSections.tsx:410-412` | P1-10, P2-5 | operator |
| C-18 | Shelf slots link | "See how your shelf gets found" | "See how product slots work" | `placeSections.tsx:421-423` | P2-3, P2-4 | operator |
| C-19 | Owner block link | "Learn what VisibleShelf offers" | "See what claiming includes" | `placeSections.tsx:381` | P2-3 | operator |
| C-20 | Siblings heading | "More International Grocery Store in Indianapolis" | "More International Grocery Stores in Indianapolis" | `ShelfSiblingsRail.tsx:48-51` | P1-4 | operator |
| C-21 | Browse more places | "Browse more places" / "Browse more local businesses by category or city." | Fold into rail footer: "Browse all International Grocery Store" and "Places in Indianapolis" | `placeSections.tsx:512-515` | P1-3 | operator |
| C-22 | Add business card | "Own a business that's missing?" / "Add your listing and get a free directory presence once our team verifies your information." | Suppress on unclaimed `/place`; if kept, "Is this your business? Claim your free listing" | `AddBusinessCta.tsx:39-42` | P0-3, P1-11 | operator |
| C-23 | Suggest card | "Don't see a business you know?" / "Help us build a better local directory…" | "Know a business we're missing?" / "Suggest it and our team will review it." | `SuggestBusinessCta.tsx:39-42` | P1-11 | operator |
| C-24 | Recently Viewed | "Recently Viewed" plaque + "Recently Viewed Stores" h3 | One heading: "Recently viewed" | `LastViewed.tsx:313-315,592` | P0-6, P1-12 | operator |
| C-25 | Recently Viewed card meta | "Store Highlights" + "VIEWED 1/2/2027" | "Category" + "Viewed Jan 2, 2027" | live capture 5 | P1-12, P2-7 | operator |
| C-26 | Footer claim link | "Claim Your Listing" → `/place/about` | "How claiming works" (if `/place/about`) or "Claim your free listing" → claim href | `PoweredByFooter.tsx:42-44` | P0-3, P2-2 | operator |
| C-27 | Hours summary | "Today 9 AM – 9 PM" / "Closed now • Opens today at 9:00 AM EST" / rows "9:00 AM – 9:00 PM EST" | "Today 9 AM – 9 PM" / "Closed now, opens 9 AM" / rows "9 AM – 9 PM"; timezone once ("All times EST") | `BusinessHoursCollapsible.tsx:86-130,190-194` | P1-5, P2-5 | operator |
| C-28 | Address format | "4640 W 38th St, Indianapolis, IN, 46254" | "4640 W 38th St, Indianapolis, IN 46254" | live capture 2; `PlacePageClient.tsx:51-56` | P2-5 | operator |
| C-29 | Sources line | "Sources: google, apple maps, mapquest, loc8nearme +8 more" | "Sources: Google, Apple Maps, MapQuest, Loc8NearMe +8 more" (expandable) | live capture 2; `ListingAttributeSections.tsx:289-293` | P2-6 | operator |
| C-30 | Subpage titles | `{slug} - About` / `{slug} - Photos` | "{Business Name} - About" / "{Business Name} - Photos" | `about/page.tsx:16-19`; `photos/page.tsx:16-19` | P2-8 | operator |

---

## 7. Implementation slices

| Slice | Scope | Depends on | Exit gate |
|---|---|---|---|
| S0 | Copy decisions in §6 + update pinned tests (list below) | §10 decisions | Copy matrix approved for first slice; tests updated in the same PR as copy edits |
| S1 | Mobile stack + shopper action row (P0-1, P0-2) | S0 | 390px capture: actions/status in first viewport; detailed hours before map; no owner promo before hours |
| S2 | Consolidate owner funnel + suppress add-business (P0-3, P1-10, P1-11, P2-2, P2-3) | S0 | One owner block, one claim label, one `/place/about` link |
| S3 | Narrative/attributes order + attribute grouping (P0-5, P2-6) | S0 | About precedes full attributes; grouped/collapsed chips |
| S4 | Nav/graph consistency + shelf-card parity + referrer preservation (P0-4, P0-7, P1-1, P1-2, P1-3, P1-4, P1-13, P4-3) | S0 | All category/city links stay on the current shelf graph; `?shelf=` survives tabs/QR/keywords; category and location use `ShelfPlaceCard` with direct Call/View details actions |
| S5 | Visual cleanup (P3-1, P3-2, P3-3, P3-4, P3-5, P3-6) | S1–S4 | One chip taxonomy, no legacy accents, one container/heading system, shared subpage chrome |
| S6 | Empty states, subpage data-awareness, a11y, metadata (P0-6, P3-7, P4-1, P4-2, P2-7, P2-8) | S0 | No empty sections for cold visitors; Photos hidden when empty; a11y pass; titles use business name |

**Test pins to update when copy/order changes** (do not change behavior silently):
- `apps/web/src/app/place/[slug]/layouts/PlaceEntryEditorialLayout.test.ts` — pins "Back to Grocery Store", "Browse:", "Also on:", "More …" ordering before claim/shelf-slots, "Are you the owner?", "Known to carry"/"Reported to carry"/"Confirm or correct what", "Store Status"/"Store Hours"/"Hours not listed yet"/"Claim it free".
- `apps/web/src/components/place/ShelfSlotsPreview.test.ts` — pins "Example shelf — claim to make it yours", "Illustrative preview", 5 sample items + prices + "In Stock".
- `apps/web/src/components/place/MarketIntelBanner.test.ts` — pins banner copy/CTAs.
- `apps/web/src/components/place/PlaceHeader.test.ts` — pins nav links/labels (Browse All, Directory, Home).
- `apps/web/src/app/place/place-layout.test.ts`, `place-coverage.test.ts`, `place-index-order.test.ts` — surface-level place assertions.

---

## 8. Invariants / non-goals

**Do not break:**
- Routes: `/place/[slug]`, `/place/[slug]/about`, `/place/[slug]/photos`, `/place/category/*`, `/place/city/*`; `/place` → `/directory` redirect for claimed listings (`place/[slug]/layout.tsx:92-119`).
- Tracking: `?shelf=` attribution, `source=related` / `source=recent` / `source=qr`, `StoreViewTracker`, Layer-3 click hooks, `reportShelfListingClick`, `/rb/{code}` tracked report path.
- SEO: `LocalBusiness` + `BreadcrumbStructuredData`, canonical URL, seed publish gate/noindex behavior, SSR of narrative/teaser text.
- Claim: `/c/{code}` short path, `hasClaimToken` fallback to `/place/claim/{token}` and `#claim-inquiry`.
- Honesty gates: `Reported features` / `Sources` framing, `ShelfSlotsPreview` SSR exclusion and `Illustrative preview` badge, `MarketIntelBanner` full-audit-lane gate, `LastViewed` no-error rendering.
- Data wiring: `dirEntryOpts` gates (`showsHours/Map/Contact/Qr/Gallery`), `shelfSiblings` null-when-empty, `secondaryShelves` null-href plain-text degrade.

**Out of scope for this spec:**
- Merging the `/place` and `/directory` browse engines (covered by `MULTI_CATEGORY_SHELF_PLACEMENT_AND_CLAIM_CTA_SPEC.md`).
- Changing the 5-slot limit, pricing, or claim flow.
- Replacing the Terrazzo design system; this spec works within it.
- Building new intelligence/report artifacts.
- Reworking the Google Maps embed provider.

---

## 9. Verification

1. **Unit tests** (after each slice):
   ```bash
   cd apps/web && npx vitest run src/app/place/[slug]/layouts/PlaceEntryEditorialLayout.test.ts \
     src/components/place/ShelfSlotsPreview.test.ts \
     src/components/place/MarketIntelBanner.test.ts \
     src/components/place/PlaceHeader.test.ts \
     src/app/place/place-layout.test.ts
   ```
2. **Typecheck:** `pnpm checkweb` (and `pnpm checkapi` if any API contract changes).
3. **Visual capture** (375/390 mobile, 768 tablet, 1024/1440 desktop):
   - First viewport shows H1 + open/closed + Call + Get Directions.
   - Mobile: Store Status before the first owner promo.
   - No duplicate headings; no empty sections for a cold visitor; no blue QR; no gradient dividers.
   - One card grammar in sibling/recently-viewed rails.
4. **Link audit** on the reference URL: from a `/place/category/*` referrer, all category/city links stay on `/place/*`; from a `/directory/categories/*` referrer, Back returns to the city-scoped category; entry → About → Back preserves `?shelf=`.
5. **Copy audit** against §6 and `NARRATIVE_COPY_APPROVAL_MATRIX.md` §1.1/§1.2 (one claim label, one directory noun, no "seed" jargon, no em dashes in headings).
6. **Accessibility:** keyboard tab through tabs/actions/collapsibles; `aria-expanded`, `aria-current`, focus rings; screen-reader pass on the attributes Sources line and QR alt.
7. **Data honesty:** reference seed's Reported features grouped/deduped; illustrative preview still labeled; `LastViewed` empty state absent for a fresh session.

---

## 10. Decisions for the first implementation slice

Resolved for implementation on 2027-01-02. These decisions can be revisited after capture, but they are no longer blockers:

1. **Canonical public noun:** use **"Directory"** for the browse surface and **"listing"** for a business page. Until the engines converge, `/place` header chrome exposes one browse destination plus Home; it does not show "Browse All" and "Directory" as two unexplained parallel links.
2. **Sponsored square banner on `/place/[slug]`:** fold it into the Market Intel module. Do not label house creative "Sponsored"; do not leave the 300×250 square in the shopper utility column.
3. **About subpage:** keep it only as a distinct owner/story page. Do not repeat the entry claim funnel there; longer-term it may be folded away, but the first slice only prevents empty/duplicate chrome drift.
4. **Photos tab:** hide it when neither gallery nor GBP photos exist. If data awareness is not available in the nav builder yet, leave the route intact and treat this as a fast-follow rather than rendering a broken tab.
5. **5-slot preview on the entry page:** keep only as a compact owner-block preview. No separate full-width band on the entry page.
6. **Sticky "Is this your business?" pill:** defer until after the consolidated owner block ships; it must appear only after the owner block leaves the viewport, otherwise it becomes a seventh claim repetition.
7. **Recently Viewed on `/place`:** render only when history exists; never render the cold empty state.
8. **Copy approval:** the §6 rows required by the first slice are approved as a batch by the operator request to implement this cohesion pass. Copy edits must stay inside those rows; factual or newly invented copy still needs separate approval.
9. **Shelf-card parity:** implement shared `ShelfPlaceCard` in the first slice even though the older shelf-layout spec named card redesign a non-goal. This is deliberately scoped to interaction/grammar parity, not a visual redesign of every card.
