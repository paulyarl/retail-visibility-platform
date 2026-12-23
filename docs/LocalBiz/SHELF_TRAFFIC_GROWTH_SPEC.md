# Shelf Traffic Growth — Top-5 Opportunities Spec

Source: `/settings/admin/directory/traffic` readout, last-30-days (2026-11-23 → 2026-12-23).
Shelves drive nearly all attributed entry traffic; entries don't route onward.
This spec turns the five highest-leverage observations into ordered work.

## 0. Evidence snapshot

| Signal | Number | Reading |
|---|---|---|
| Entry sources | Shelf browse 248 views / 149 sessions — ~96% of attributed entries; chatgpt.com 4; recently-viewed 4; QR 2 | Shelf SEO is the whole acquisition engine; AI referrals are live but small |
| Surface engagement | Place entry 1,087 views, 0 click-throughs; `source=related`+`source=recent` = 8 views total | Entries are dead ends — the onward-navigation rails produce almost nothing |
| Referring shelves | burmese-grocery 55, directory/home 33, international-grocery 23, west-african 14, indianapolis-in city 12 | Niche ethnic shelves + the one city page punch above weight |
| Category yield | Ethiopian Restaurant 23v/1 seed, Discount Store 17/1, Middle Eastern 12/1, Burmese 9/2; African 395/76, Asian 259/48 | Demand is outrunning supply in specific niches — views/seed is the seeding scoreboard |
| Claim funnel | 1,147 views → 10 claim clicks (1%) → 14 accepted via invite/QR (140% of clicks) | Visitors are shoppers, not owners; claims convert off-page. Traffic itself is the outreach asset |
| Broken surface | Directory store-type shelf: 47 views, 3.5s dwell, 0 CTR | Pure bounce page |
| City shelf | `place/city/indianapolis-in` CTR 14% — best in table | Category×city is the search phrasing |
| Untagged traffic | 0 views | Migration 294 attribution is complete — the data is trustworthy |

## P1 — Un-dead-end the place entry (`shelf-siblings` rail)

### Problem

`related-stores` renders `RelatedStores` (`components/directory/RelatedStores.tsx`),
which is broken-by-design on the seed surface:

- **Wrong inventory.** It calls `GET /api/directory/:slug/related`, which queries
  `directory_category_listings` — the *claimed-tenant* side — with a hard
  `logo_url IS NOT NULL AND logo_url != ''` gate. Seeds have no logo; the rail
  returns empty → component renders `null`. On most seed entries there is no rail at all.
- **Off-surface links.** When it does render, `UnifiedStoreCard linkType="directory"`
  routes shoppers to `/directory/*`, splitting them off the `/place` shelf graph
  that drives all the SEO.
- **Client-only fetch** (`useEffect`) — crawlers never see the links.
- **Position.** `trailing` zone, below the entire claim funnel + GBP blocks.

The back-to-shelf link already exists in the hero (`referrerShelf.href`,
`PlaceEntryEditorialLayout` L90-95) — no work needed there.

### Approach

New `shelf-siblings` section — "More {shelf label}{ in City}" — server-fetched,
same-shelf seed cards, staying on `/place` with attribution preserved.

**Data (`app/place/[slug]/lib/placeData.ts`):**

1. Resolve the rail's shelf slug:
   - `referrerShelf` when `shelfRefToSurface(shelfParam).surface === 'place_category'`
     (use the raw ref slug from `shelfRefToSurface`, already imported via
     `DirectoryPresencePublicService`).
   - Else `resolveShelfForLabel(listing.primaryCategory, city, state, shelves)` → slug.
   - Else `resolveShelfForLabel` unscoped (city undefined) as last resort.
2. `placesBrowsePublicService.getPlacesByCategory(slug, city)` — the same public
   endpoint the shelf page uses; already fetched server-side (`getCategories` is
   fetched the same way in this file).
3. Filter out the current listing (`slug !== listing.slug && tenantId !== listing.tenantId`),
   slice to 6.
4. Fallback: if the city-scoped list has < 2 siblings, retry unscoped (city omitted)
   and mark the rail unscoped so the label/link drop the "in {city}" clause.
5. Return `shelfSiblings: { shelfSlug, shelfLabel, cityScoped, places }` on the
   props bag; `null` when nothing resolves or zero siblings.

**Renderer (`placeSections.tsx` + `defaults.ts`):**

- Register `{ key: 'shelf-siblings' }` in `DEFAULT_PAGE_CONFIGS.place.entry.sections`
  immediately after `provenance` — ahead of the owner-facing funnel
  (`shelf-slots`/`market-intel`/`claim-inquiry`), so shoppers meet an onward path
  before the claim pitch. It **must** also be added to `PLACE_ZONE_SPEC.full`
  right after `provenance` — `partitionEntrySections` appends unlisted keys at
  the *end* of the `rest` zone, so relying on `rest: 'full'` would drop it below
  `gbp-photos`, defeating the position.
- Compact card rail (name, category line, address, phone, "View details →" +
  "View the full {label} shelf →" footer link via `shelfHrefFor(slug, city, state)`).
  No claim CTA inside sibling cards — this is shopper navigation, not the funnel.
- Render `null` when `shelfSiblings` is null/empty — never an empty slab.

**Attribution — the honest scheme:**

Sibling links: `/place/{slug}?shelf=place/category/{shelfSlug}&source=related`
plus `onClick → reportShelfListingClick(shelfRef)`.

- `?shelf=` preserves the shopper's shelf context → the destination entry's
  back-link resolves to the same shelf, and Referring Shelves keeps crediting
  the shelf that owns the browsing session.
- `&source=related` → `entry_source='related'` in `StoreViewTracker`, so the
  rail shows up as its own line in Entry Sources and we can measure it
  (currently ~4 views — the baseline to beat).
- `reportShelfListingClick` fires `listing_clicked` on the shelf surface —
  consistent with the "shelf owns the session" attribution model.

**Disposition of `related-stores`:** remove from `DEFAULT_PAGE_CONFIGS.place.entry`
(replaced by `shelf-siblings`) and drop the renderer key. Directory-entry defaults
keep their own `related-stores` — claimed tenants are that component's real
inventory; only the `/place` surface changes.

**Measurement:** `source=related` count in Entry Sources; place-entry
click-throughs stop being ~0; Referring Shelves keeps attributing correctly.

## P2 — Category×city shelf coverage

### Problem

`place/city/indianapolis-in` = 14% CTR, top-5 referrer, the only seeded market.
The city×category pages *exist* — `PlaceCityClient` already links each shelf
section to `/place/category/{slug}?city={city}`, and `shelfHrefFor` +
`generateMetadata` canonical already carry the `?city`/`?state` pair — but
discovery is incomplete.

### Approach

1. **Sitemap coverage.** `loadPlacesEntries` (`directory-presence-public.ts`)
   emits place entries + national categories + city pages — not city-scoped
   category URLs. Add `?city={city}&state={state}` category URLs for
   (category, city) pairs with ≥ 3 published seeds — same floor the city page
   uses for indexability. Params in `<loc>` are legitimate; the page already
   self-canonicalizes to the parameterized URL.
2. **Canonical parity in links.** `PlaceCityClient` shelf links emit
   `?city=` without `&state=` — add state so links match the canonical exactly.
3. **Thin-market index gate.** Verified during the sweep: `place/city` noindexes
   below `total >= 3` (`place/city/[citySlug]/page.tsx` L83), but the category
   page sets **no `robots` at all** — a `?city=`-scoped shelf with 1 listing is
   a thin indexable page today. Add the same `total >= 3` floor to the category
   page's `generateMetadata` for the city-scoped variant (keep the national
   shelf indexable — it's the vocab anchor).
4. **Siblings-rail cross-link (P1 compounding).** The `shelf-siblings` "View the
   full shelf" footer link already lands on the city-scoped shelf via
   `shelfHrefFor` — entry pages become feeders into the scoped pages.

## P3 — Traffic-as-collateral in the claim pipeline — ✅ IMPLEMENTED

All three collateral surfaces cite `DirectoryPresenceTrafficService.getSeedTraffic(seedId).views30d` — one measured rollup, four print targets, `> 0` gate everywhere (demand is never invented):

- **Seed admin card** — `TrafficEngagementPanel` now fetches `getSeedTraffic` alongside engagement/funnel and renders a blue callout strip with the 30-day view count plus a copy-ready outreach sentence (and 7d/90d chips).
- **Owner invite email** — `SeedOwnerInviteService.maybeFireOwnerInvite` injects "Since it went live, shoppers have already viewed it N times in the last 30 days — before we ever reached out." into both HTML and plaintext bodies.
- **Claim QR postcard** — `resolveClaimInviteKit` resolves `views30d` (best-effort); `generateClaimInvitePostcard` appends the shopper-views sentence to the postcard body (all variants).
- **Postal packet** — `PacketSections.seedTraffic` (`{ views30d, sessions30d }`) resolved via `resolveCampaignSeedId` → `getSeedTraffic` in `PostalPacketService.loadSections`. `PostalPacketPdfService` prints a page-1 letter mention when GSC demand is absent, and page 2 opens with a "Shoppers are already visiting your listing" block ahead of the GSC query table — page 2 now renders when either proof exists.

**Direct-engagement lane (P3-ext):** the same fact propagates to every `{{var}}` surface through `buildOutreachLinkVars` — `seed_views_30d` + `seed_traffic_line` ("your free listing has already had N shopper views in the last 30 days") merge vars now resolve for call scripts, manual outreach scripts, pitch, prospect-compose, and deliverable-source templates (absent key = visible placeholder, never fabricated). `CallScriptService` cites the fact in the seed script's `report_hook` stage and exposes `listing_views_30d` on both `callContext` payloads + the pitch script's `PhoneMergeContext`. `OutreachOpenerService` appends a `LISTING TRAFFIC` prompt block (cite once, never invent) after the spine + GSC-demand blocks — pairs the measured fact with the spine's ranked pains in every generated opener.

### Problem

1% on-page claim CTR vs 14 invite-path accepts: the audience is shoppers, and
the conversion path is outreach. The asset nobody is using in outreach is the
traffic itself — "your shelf had 25 shopper sessions last month" is a stronger
hook than generic copy.

### Approach

1. **Per-seed traffic rollup.** The admin traffic page already computes per-seed
   view/session counts — expose the same numbers where operators run outreach
   (seeds admin row/detail, invite payload). "N shopper views / M sessions on
   your {category} shelf in the last 30 days" goes into invite/QR copy blocks
   where the template supports it.
2. **Owner-snag on the entry page (small).** A sticky "Is this your business?"
   pill on unclaimed entries — owners who land via search get an always-visible
   claim path instead of scrolling to `claim-inquiry`. Defer to a fast-follow
   if P1 proves the rail; don't block P1 on it.

## P4 — Proven-yield seed batch (process, not code)

Hispanic (24 seeds, Indianapolis) deployed — confirmed feeding the
`shelf-siblings` rail ("More Hispanic Grocery Store in Indianapolis"). Burmese
in flight. Order the *next* batch by measured views/seed:
**Ethiopian Restaurant (23/1), Discount Store (17/1),
Middle Eastern Grocery (12/1)**, then west-african reinforcement
(14 referring views / 11 sessions). One seed pulling 12–23 views means the niche
is under-served — cheapest SEO adds available.

## P5 — Store-type shelf bounce

### Problem

`/directory/stores/{type}`: 47 views, **3.5s avg dwell, 0 click-throughs**.
`StoreTypeViewClient` is a claimed-tenant shelf — in a market whose directory is
mostly unclaimed seeds, the listing fetch likely returns ~empty → thin page →
instant bounce.

### Approach

Diagnose first, then one of:

- **Backfill with shelf links.** When the store-type inventory is thin, render
  links into the matching `/place/category/*` shelves (they have the real
  inventory) — turns the bounce page into a router.
- **Or noindex/retire** the surface until claimed inventory exists — stops it
  eating crawl and first impressions.

Decision rule: if the type page typically renders < 3 listings, prefer the
backfill router; if it renders 0 in every market, noindex it.

## P6 — Search-demand gaps page as a deploy predictor

`GET /api/admin/seo-demand/gaps` + `SearchDemandClient` gaps tab. Shipped
improvements after the page review:

- **gap_score**: was `(category + 0.25·unseeded_store) ÷ (published+1)` → now
  `(category + unseeded_store + 0.5·supplier) ÷ (published+1)`. Named-store
  queries are the sharpest seed signal — they get full weight; retailer
  sourcing counts at half.
- **Layer-1 yield join** — `views_30d`, `sessions_30d`, `views_per_seed`
  computed per category×city via `user_behavior_simple` (entity_id = seed
  tenant_id, published/invited only). GSC demand (Layer 2) and captured
  traffic (Layer 1) sortable side-by-side — `views_per_seed` is a sortable
  column; Ethiopian/Discount/Middle-Eastern yield now visible next to gaps.
- **`unseeded_store_queries`** — top named-store queries per row; demand-mix
  cell highlights them green and lists the business names.
- **Significance floor** — gaps tab defaults `minImpressions=10` (URL can
  still override to 0).
- **Differentiated actions** — unseeded-store demand → "Seed named stores";
  `position > 40 && published > 0` → "Ranking gap" badge (seeds won't fix
  ranking); `gap < 0.5 && published ≥ 3` → "Covered"; else "Start seek batch".
- Same formula applied to `/markets` `opportunity_score` for consistency.

**Signal-integrity fixes** (`SeoDemandMatchService`) — two absorptions that hid
scaled-back-market demand:

- **Suppressed seeds stayed in the match candidate set** — `loadEntities`
  picked a listing's suppressed seed when it was the only one, so store-name
  queries in scaled-back markets routed to `audit_triage` instead of counting
  as unseeded. New route **`resurface_seed`**: a matched store whose seed is
  `suppressed` (unclaimed, listing-kind) routes there; gaps/markets queries
  count it as unseeded demand; the signals tab badges + queues it
  ("Resurface seed"); gap rows whose unseeded signals are all resurface link
  to `presence-seeds?status=suppressed&city=&state=` (the seeds index now
  reads those URL params) instead of a seek batch — resurface, don't re-seed.
- **Cross-market matches hijacked the row's market** — a name match in a
  different city kept only a ×0.85 score penalty and stamped the *store's*
  city on the row, erasing local demand. Now a cross-market match keeps the
  name as evidence but routes `seed_signal` in the *query's* market with
  `seed_id`/`campaign_id` cleared — "manna market fort wayne" matching an Indy
  seed counts as Fort Wayne demand, not Indianapolis coverage.

Note: existing signal rows keep their old routes until `POST
/api/admin/seo-demand/classify` re-runs matching (open signals only —
operator-confirmed rows are preserved).

Process note (P4): Indian + International Grocery accumulated as *secondary*
categories — swept incidentally by other categories' batches, never a primary
scan. Their seed counts read "Covered" but the inventory was never
deliberately swept; a primary-category batch is the correct deploy for them.

Context: Fort Wayne / Kansas City were deployed then scaled back (seeds
suppressed → published = 0) while demand persists — the corrected ranking
surfaces exactly those re-deploy opportunities.

## Gap sweep — issues found while drafting

- **`?city=` category links lack `&state=`** (PlaceCityClient L289, L314) —
  canonical includes state; link should match. Folded into P2.2.
- **City-scoped category URLs absent from sitemap** — folded into P2.1.
- **`getPlacesByCategory(slug, city)` takes city only, no state.** Same-name
  cities across states could over-match the sibling rail. Acceptable v1
  (seeds currently in one market); note for multi-market expansion.
- **`RelatedStores` logo gate** — `dcl.logo_url IS NOT NULL` silently guts the
  rail even on /directory entries for logo-less tenants. Out of scope here;
  worth a separate look.
- **Dwell inflation.** `session_heartbeat` skips hidden tabs but `session_end`
  fires only on hide/unload — parked tabs keep counting. The 901s avg is partly
  parked-tab noise; don't optimize against dwell until that's normalized.
- **Filters ~never used** (1 filter event in 30 days) — don't build more filter
  UI on shelves.
- **`?shelf=` on sibling links inflates shelf CTR** — accepted trade-off,
  documented in P1 attribution notes; `source=related` keeps the rail measurable
  independently.
- **Seed slugs on cards can be `tid-`** — sibling rail must render
  `/place/{slug}` with the seed's canonical slug from `getPlacesByCategory`
  (it returns real slugs); the `tid-` resolution path in `placeData` already
  308s as backstop.

## Non-goals

- No changes to claim verification, tier contract, or `?shelf=` wire format.
- No new surfaces — P2 extends coverage of an existing parameterized page.
- No GEO/AI-referral engineering beyond what's listed — chatgpt.com is a
  signal to watch, not a workstream yet.
- Hispanic/Burmese seeding is already in flight — P4 covers only ordering the
  *following* batch.

## Verification

- `pnpm checkweb` clean.
- `PlaceEntryEditorialLayout.test.ts` + section-registry tests updated for the
  new `shelf-siblings` key and the removed `related-stores` key.
- Manual: hit a seed entry with `?shelf=place/category/<slug>` → sibling rail
  renders ≥1 card → click → lands on `/place/{slug2}?shelf=...&source=related`
  → back-link still resolves to the same shelf → `listing_clicked` +
  `entry_source=related` events fire (check traffic page next day or query
  `directory_presence_events` / behavior events).
