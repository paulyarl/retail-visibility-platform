# Category + Location Page Layout Restructure — Hero, Stacking, Guide Band, Mobile

Status: **DRAFT v2** — extended to the location shelf pair (same disease, same cure). Review pass on the live category shelf (`/directory/categories/asian-grocery-store`, canonical `/place/category/asian-grocery-store`).

Surfaces (two parallel pairs — each pair shares one packet + one canonical URL):

| Pair | Canonical (seeds) | Legacy directory surface (all published, canonicalizes → canonical) |
|---|---|---|
| Category | `/place/category/[categorySlug]` — `PlaceCategoryClient.tsx` | `/directory/categories/[categorySlug]` — `CategoryViewClient.tsx` |
| Location | `/place/city/[citySlug]` — `PlaceCityHero.tsx` (server hero) + `PlaceCityClient.tsx` | `/directory/location/[location]` — `page.tsx` (fully SSR) |

A rule below applies to **all four surfaces** unless it names one. Location-specific differences live in R7b (band variant) and the per-surface notes on R3/R8/R9.

Companion docs:
- `docs/LocalBiz/CATEGORY_MARKET_ENRICHMENT_SPEC.md` — the `('__all__')` / market enrichment packet contract
- `docs/LocalBiz/DIRECTORY_REPORT_BANNER_SPEC.md` — tall/square `MarketIntelBanner` slots and the rail host (§4.4)
- `docs/LocalBiz/PLACES_SEO_INDEXING_SPEC.md` — canonical ladder, SSR crawl paths (§4.4.1)
- `docs/LocalBiz/NATIONAL_LAYER_SURFACE_CLOSURE_SPRINT_PLAN.md` — Phase E/F national narrative + home parity

---

## §1 Summary

Every shelf page — category **and** location — is three jobs stacked as one column: **orientation** (title, counts), **browse** (toolbar, cards, pagination), and **long-form packet copy** (enrichment). Today the copy wins the first screen twice — once as a boxed "OVERVIEW" panel in the hero, again as "About this category" / "Shopping in {city}" after pagination — while the controls above the grid are duplicated bands that navigate *away* from the shelf.

This spec defines:

1. **A compact hero** (breadcrumb + H1 + one meta line) and a **clamped lede** — the full enrichment prose renders once, in the guide band below the listings.
2. **One sticky toolbar** per shelf that has on-shelf controls — category-scoped, not global; surfaces without controls ship no toolbar (§R3).
3. **A listings-first fold**: grid columns sized for the 336px rail, no truncating hours pill, compact crawlable pagination.
4. **A single editorial guide band** below the listings (prose + FAQ left, related shelves/markets right) instead of five identical stacked cards with a narrow left column and dead space.
5. **One banner slot per viewport** (tall rail on `lg+`, square in-flow on `<lg`) instead of the same "Full Report" creative twice in one viewport.
6. **A responsive contract** (breakpoints, touch targets, sticky behaviour, mobile ordering).
7. **A phased delivery** — Phase 1 is layout-only (no API), Phase 2 is shelf-scoped search/filter/sort, Phase 3 consolidates the duplicated client implementations.

Non-goals: listing card redesign (`StoreCard`, `PlaceCard`, `CityPlaceCard`), the enrichment composer/prompts, the market-intel panel (`MarketIntelSurfaceSidebar`), and the directory home layouts.

---

## §2 Current State (audit, 2027-01-02)

### §2.1 Render order — `/directory/categories/[categorySlug]`

| # | Block | Source | Issue |
|---|---|---|---|
| 1 | White header band: breadcrumb, H1 + `🏷️`, `All Categories` / `Back` links, `41 stores · 0 products` | `CategoryViewClient.tsx:237-282` | Emoji in H1; duplicate count; advertises `0 products`; two nav affordances beside the breadcrumb |
| 2 | **Overview panel** — `OVERVIEW` eyebrow + 2-paragraph `bodyCopy` in a bordered, tinted `max-w-3xl` box | `CategoryEnrichmentSections.tsx:28-48`, mounted at `CategoryViewClient.tsx:280` | Boxed callout reads as an alert; ~200px of prose above the toolbar; fetched client-side in `useEffect` → layout shift when it lands |
| 3 | Search band — full-width bordered strip with `DirectorySearch` | `CategoryViewClient.tsx:284-289` | Submits to `/directory?q=…` (`DirectorySearch.tsx:24`) — leaves the category shelf |
| 4 | Filters band — `sticky top-0 z-10`, `DirectoryFilters categories={[]} locations={[]}` | `CategoryViewClient.tsx:292-295` | `applyFilters` pushes `/directory?…` (`DirectoryFilters.tsx:91`); category and city dropdowns hidden; sort select is ignored by the API |
| 5 | Results row — `Showing 41 stores` + Grid/List/Map buttons | `CategoryViewClient.tsx:306-350` | Duplicates the hero count; adds another horizontal band |
| 6 | Grid (4-up at `xl`) + 336px rail with sticky tall banner | `CategoryViewClient.tsx:352-400`; `StoreList.tsx:129-130` default `xl:grid-cols-4` | 4-up inside a 336px rail leaves ~170px cards → `Closed now • Opens today at 9:00 A…` truncates (`HoursStatusMessage.tsx:55` `truncate`) |
| 7 | Centered square `MarketIntelBanner` | `CategoryViewClient.tsx:404-412` | Same "Full Category Report" creative as the sticky rail, visible in the same viewport |
| 8 | Pagination — `Previous 1 2 3 4 Next` | `DirectoryGrid.tsx:137-189` | Overflows 360px; not touch-sized at the edges |
| 9 | **Enrichment band** — `About`, `What to Look For`, `FAQ`, `Browse by Type`, `Related`, `Also Filed Under`, `Broader` — each an identical `max-w-3xl` white card, left-aligned | `CategoryEnrichmentSections.tsx:68-200`, mounted at `CategoryViewClient.tsx:416-426` | Same background as page → no band surface; narrow column with dead space right; 7 equal-weight cards; "About" repeats the Overview copy |
| 10 | Add / Suggest CTAs, footer, fixed Market Intel drawer | `CategoryViewClient.tsx:429-453` | Guide sits between an ad and two merchant pitches |

### §2.2 Render order — `/place/category/[categorySlug]`

| # | Block | Source | Issue |
|---|---|---|---|
| 1 | White header: breadcrumb, icon tile + H1, `N places listed`, `All categories`, **Overview panel** (with synonyms line), city chips, city-shelf hop | `PlaceCategoryClient.tsx:169-278` | Same prose-in-hero problem; enrichment is fetched client-side (`:80-96`) so the header grows after load |
| 2 | Grid (3-up `md:grid-cols-3`) | `:301-311` | No rail on this surface; 3-up is acceptable here |
| 3 | Square banner | `:313-323` | — |
| 4 | `PlaceProductsProofStrip` | `:325-335` | — |
| 5 | Blue "About These Listings" disclosure | `:337-353` | — |
| 6 | Hand-copied enrichment band | `:356+` | **Duplicated markup** — not using `CategoryEnrichmentSections`; the two surfaces can drift |

### §2.3 Render order — `/place/city/[citySlug]` (canonical location shelf)

Composition differs: the hero + enrichment band are **server-rendered** in `page.tsx` (outside the client's loading gate — the copy contract the category surfaces are catching up to).

| # | Block | Source | Issue |
|---|---|---|---|
| 1 | `PlaceCityHero`: breadcrumb, icon tile + H1, `N businesses listed from public information`, `All places`, **boxed Overview panel**, top-category chips | `PlaceCityHero.tsx:58-141` | Same prose-in-hero problem — the boxed panel is the identical copy the band would carry |
| 2 | Sort select + `Shelves|Product Map` toggle | `PlaceCityClient.tsx:218-257` | Controls already stay on the shelf URL (`updateParam`) — ready-made toolbar content, just not styled/sticky |
| 3 | `Browse by category` `<details>` quick-nav | `PlaceCityClient.tsx:288-310` | — |
| 4 | Shelf-grouped sections (full card once, compact rows after) | `PlaceCityClient.tsx:313-374` | — |
| 5 | Square banner in-feed after first shelf | `PlaceCityClient.tsx:361-371` | Deliberate highest-viewability placement — keep (one impression only) |
| 6 | "About These Listings" info banner | `PlaceCityClient.tsx:377-392` | Inside the client; the place/category spec order wants it after the guide band |
| 7 | Pagination `Previous · Page X of Y · Next` | `PlaceCityClient.tsx:395-417` | **`<button onClick>` — not crawlable**; misses 44px targets; preserves `sort`/`view` only via JS |
| 8 | `PlaceCityEnrichmentContent`: Shopping / Browse by Area / Metro / FAQ — identical stacked white cards | `PlaceCityEnrichmentContent.tsx` (server, `page.tsx:173-180`) | Same five-card dead-space band as category — third hand-copied copy |
| 9 | CTAs + footer | `page.tsx:183-188` | — |

### §2.4 Render order — `/directory/location/[location]` (legacy, fully SSR)

| # | Block | Source | Issue |
|---|---|---|---|
| 1 | Hero: breadcrumb, icon tile + H1, `N local businesses…`, `All locations`, **boxed Overview panel**, top-category chips | `page.tsx:215-290` | Same prose-in-hero problem |
| 2 | Grid `grid-cols-1 sm:grid-cols-2` + 336px rail with sticky tall banner | `page.tsx:297-339` | Grid already correct; rail aside renders at `<lg` too (banner in-flow under the grid *and* the square below) |
| 3 | Centered square `MarketIntelBanner` | `page.tsx:342-350` | Same tall+square dupe as the category surface |
| 4 | "About These Listings" info banner | `page.tsx:353-368` | — |
| 5 | Add/Suggest CTAs | `page.tsx:370-381` | **Before** the guide band — inverted vs R9 tail order |
| 6 | Hand-copied enrichment band: Shopping / Areas / Metro / FAQ cards | `page.tsx:387-485` | Fourth copy of the stacked-cards band |
| 7 | "Browse Nearby Locations" card grid | `page.tsx:488-516` | Location's related-shelves equivalent — belongs in the guide band's right column |

### §2.5 Measured defects (screenshots, 1280×768 desktop, category surfaces)

- First store card starts at ~y=430; the first card row is clipped at the fold. The hero + Overview + search band + filters + results row consume ~430px before any listing.
- `41 stores · 0 products` (hero) and `Showing 41 stores` (results row) — count twice, zero-product noise.
- Hours pill truncated on every card: `Closed now • Opens today at 9:00 A…`.
- Two "Full Category Report" banners visible at once (sticky rail + square below pagination); `/directory/location` repeats it with "Full City Report", and the rail banner also renders at `<lg`.
- Guide band: five+ white cards in a narrow left column, ~400px of empty space to the right on a 1280px viewport — the location band is built the same way on both location surfaces.
- `Overview` copy and `About Asian Grocery Store` copy describe the same thing in the same register.
- H1 carries `🏷️`; `/place/city`'s fetch-failure state renders a second `<h1>` below the hero's.

---

## §3 Target Layout (normative)

### §3.1 Desktop (`lg` 1024+), canonical category shelf

```
┌─ header band (white, border-b) ──────────────────────────────────────────────┐
│ Directory › Asian Grocery Store                                              │
│ Asian Grocery Store                                          All categories  │
│ 41 stores · 14 cities                                                        │
│ This page gathers Asian grocery stores from every market the directory…  ▾  │  ← 2-line clamp + More
└──────────────────────────────────────────────────────────────────────────────┘
┌─ toolbar (sticky top-0, white/95 blur, border-b, h≈56) ─────────────────────┐
│ [ Search this shelf…            ]   [Cities ▾] [Sort ▾]   [Grid|List|Map]    │
└──────────────────────────────────────────────────────────────────────────────┘
┌─ container max-w-6xl ────────────────────────────────────────────────────────┐
│  [active filter chips + Clear]   (only when a filter is active)              │
│  ┌────────────────────────────────────────────┐  ┌───────────────────────┐  │
│  │  grid, 2-up (sm+), cards ~350px            │  │ tall banner 300×600   │  │
│  │                                            │  │ (sticky top-20)       │  │
│  └────────────────────────────────────────────┘  └───────────────────────┘  │
│                       [ ‹ Prev ]  2 / 4  [ Next › ]                          │
└──────────────────────────────────────────────────────────────────────────────┘
┌─ guide band (white, border-t, py-12) ────────────────────────────────────────┐
│  container max-w-6xl                                                         │
│  ┌─ left: minmax(0,1fr) ──────────────┐  ┌─ right: 320px ──────────────────┐ │
│  │ About Asian Grocery Store           │  │ Explore shelves                 │ │
│  │ (prose, max-w-prose)                │  │  Browse by Type  [chips…]       │ │
│  │ ─────────────────────────────────── │  │  Related         [chips…]       │ │
│  │ What to Look For                    │  │  Also Filed Under [chips…]      │ │
│  │ (prose, max-w-prose)                │  │  Broader          [chips…]      │ │
│  │ ─────────────────────────────────── │  └─────────────────────────────────┘ │
│  │ Frequently Asked Questions          │                                      │
│  │  ▸ Q1  (details/summary)            │                                      │
│  │  ▸ Q2                               │                                      │
│  └─────────────────────────────────────┘                                      │
└──────────────────────────────────────────────────────────────────────────────┘
┌─ merchant CTAs (Add business | Suggest business) → footer ───────────────────┐
```

### §3.2 Mobile (`< sm` 360–639), same content

```
[ header: breadcrumb · H1 text-2xl · meta line · 2-line lede + More ]
[ sticky toolbar: Search (flex-1) · [☰ Filters] · [▦|☰|🗺] ]      h≈56
[ chips row (scroll-x): All cities · Indianapolis 12 · … ]         only with filters active
[ 1-up cards, full width ]
[ ‹ Prev ]  2 / 4  [ Next › ]
[ guide band: About → What to Look For → Explore shelves → FAQ ]
[ square banner 300×250, centered ]
[ Add / Suggest CTAs, stacked ]
[ footer ]
```

### §3.3 Section rules

#### R1 — Hero (all four surfaces)
- Breadcrumb (1 line), H1 (no emoji, `text-2xl sm:text-3xl`), **one** meta line. No `·`-joined meta strings (Hallmark floor): the count reads in sentence form.
  - Category: `{N} stores` + ` across {C} cities` when distinct cities are known (`/place/category` computes them from its places array; `/directory/categories` gets them in Phase 2 via `cities[]`) + `, {P} products` **only when `P > 0`**.
  - Location: keep the existing count copy — `{N} businesses listed from public information` (`/place/city`), `{N} local businesses listed from public information` (`/directory/location`).
- One nav affordance per destination: `/directory/categories` drops the `All Categories` + `Back` pair (the breadcrumb carries `Directory`); `/place/category` keeps the single `All categories` link; `/place/city` keeps `All places`; `/directory/location` keeps `All locations`.
- Height budget: hero content (breadcrumb → lede, excluding the lede when absent) ≤ 168px at `lg+`, ≤ 140px at `<sm`.
- Enrichment is **server-passed** (`initialEnrichment` prop from `page.tsx`) so the lede and band are in SSR HTML and the hero does not grow after hydration. Client fetch remains only as fallback when the prop is absent. (Both location surfaces already do this — `PlaceCityHero` is server-rendered and `/directory/location` is a server component; the category surfaces catch up.)
- Empty/error states never emit a second `<h1>` (`/place/city`'s no-data state demotes to `<p>`).

#### R2 — Lede (`EnrichmentLede`, shared)
- One presentational component `EnrichmentLede({ copy, footnote? })` in `CategoryEnrichmentSections.tsx`; `CategoryEnrichmentIntro` and a new `LocationEnrichmentIntro` are thin wrappers that resolve `copy` per packet type.
- Copy source unchanged: `bodyCopy ?? effective.description` (category); `stripStaleBusinessCount(bodyCopy || fallback sentence)` (location — same resolution the heroes do today; the meta description is never the rendered lede on location).
- No card, no border, no tinted background, no `OVERVIEW` eyebrow. Plain paragraph, `text-sm sm:text-base text-neutral-600 dark:text-neutral-400 max-w-3xl`.
- Collapsed: `line-clamp-2`. Expanded: full text. Toggle button (`More` / `Less`, `text-blue-600 text-sm`, ≥44px hit area) rendered when copy length > 200 chars; expansion is client-side state, no navigation.
- `/place/category`'s synonyms line rides as `footnote` under the lede (kept: `Related: {synonyms}`).
- This is the **only** top-of-page prose. The guide band's lead section is the only full prose block.

#### R3 — Toolbar (`ShelfToolbar`, sticky, only where controls exist)
- One sticky bar (`sticky top-0 z-20 border-b bg-white/95 backdrop-blur`), single row at `sm+`. Controls, left→right: search input (flex-1, `placeholder="Search within {Name}…"`), city/shelf chip control, `Sort` select, segmented view toggle.
- **All controls stay on the shelf URL.** Search submits `?q=` on the current path; city filter sets `?city=&state=`; sort sets `?sort=`; any change resets `page`. None of them may navigate to `/directory`.
- **A shelf with no controls ships no toolbar** — an empty sticky band is worse than none. Per surface:

| Surface | Phase 1 toolbar | Phase 2 |
|---|---|---|
| `/directory/categories/[slug]` | View toggle only (search + cities + sort hidden until §6 ships) | search + city chips + sort on |
| `/place/category/[slug]` | **None** — grid-only surface, no view toggle exists; the city chips stay in the hero (they navigate between market shelves, they don't filter this one) | optional: cities control may move from hero to toolbar |
| `/place/city/[citySlug]` | **Yes** — the existing `Sort` select + `Shelves\|Product Map` toggle already update `?sort`/`?view` on the shelf URL; they move into the sticky bar unchanged | `q` if the city endpoint accepts it |
| `/directory/location/[location]` | **None** — SSR-only surface with no controls | re-evaluate with Phase 2 |

- Phase 2 adds search + city chips + sort once the API accepts them (§6).
- Mobile: search input + `Filters` button (opens an inline collapsible panel under the bar, not a modal) + icon-only view toggle. Active-filter chips render in a horizontally scrollable row under the bar.

#### R4 — Results row
- Delete `Showing {N} stores` (duplicate of the hero meta). The results row is removed; the view toggle lives in the toolbar.
- When filters are active, render one line above the grid: `Showing {shown} of {total} stores · [Clear all]` plus removable chips (`× City: Indianapolis`, `× Sort: Highest rated`).

#### R5 — Listings + rail
- Grid columns: `grid-cols-1 sm:grid-cols-2` when the rail is present (the `StoreList` default `xl:grid-cols-4` must be overridden via `gridClassName`). Never 4-up inside the rail layout. When the rail is absent (no teaser), `sm:grid-cols-2 xl:grid-cols-3`.
- Rail host: unchanged (`lg:w-[336px]`, `lg:sticky lg:top-20` when a sticky toolbar exists, `lg:top-6` when it doesn't), tall banner inside, `<aside>` `hidden lg:block` so the tall creative never renders in-flow under the grid on small screens. All four surfaces run the rail — `/directory/categories`, `/directory/location`, `/place/category`, and `/place/city` (the city teaser feeds it, `lg:sticky lg:top-20` under its sticky toolbar); the frame behaves identically for each pair. The banner renders its fallback card when no teaser exists, so the rail is unconditional and the rail-surface grid rule above always applies on it.
- Card hours message: `HoursStatusMessage` gains a `wrap` prop → `line-clamp-2` instead of `truncate` (`HoursStatusMessage.tsx:55`). `StoreCard`, `PlaceCard` (`/place/category`) and `CityPlaceCard` (`/place/city`) all pass `wrap`. The full text stays in `title`. No ellipsis in shelf cards.
- Map/List views unchanged; List view renders inside the same content column.

#### R6 — Pagination (`ShelfPagination`, shared)
- Unified compact pagination on both breakpoints: `[‹ Prev]  {page} / {totalPages}  [Next ›]`, `min-h-11` (44px) touch targets, `aria-current="page"` on the page indicator.
- Always `<a href>` — crawlable, SSR-safe. `ShelfPagination` takes `page`, `totalPages`, `hrefForPage(page)`; each surface builds hrefs that preserve its live params (`?sort`/`?view` on `/place/city`).
- Consumers: `DirectoryGrid` (replaces the numeric links — also fixes `/directory` home and `/directory/location`) and `/place/city` (replaces the `<button>` pair — currently uncrawlable).
- Prev hidden on page 1; Next hidden on last page (space preserved).

#### R7 — Guide band (`CategoryEnrichmentBand` restyle, shared by both surfaces)
- Band surface: `bg-white dark:bg-neutral-900 border-t` with `py-10 sm:py-12`; container matches the surface container (`max-w-6xl mx-auto px-4 sm:px-6 lg:px-8` on `/place`, `container mx-auto px-4` on `/directory`).
- Layout `lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10`:
  - **Left column**: `About {Category}` → divider → `What to Look For` → divider → `Frequently Asked Questions` (accordion). Prose `max-w-prose`; section headings `text-lg font-semibold`; sections separated by `border-t border-neutral-200 pt-6 mt-6`, not separate cards.
  - **Right column**: one `Explore shelves` block — `Browse {Category} by Type`, `Related Categories`, `Also Filed Under`, `Broader Categories` as labelled chip groups (`h3` `text-sm font-semibold` per group), all `DirectoryShelfChip` / `ShelfChip`. Sticky `lg:sticky lg:top-20` is optional; default static.
- **FAQ**: `<details>` accordion per question (first item `open`), `summary` is the question with a chevron; answer in the body. FAQ JSON-LD is unchanged and still emitted once from the band.
- **Mobile order**: About → What to Look For → Explore shelves → FAQ. Single column, `gap-8`.
- Empty groups render nothing. `hasCategoryEnrichmentBand` is extended to cover `effective.secondaryCategories` and `context.super_categories` — today the gate misses two groups it renders, so a packet carrying only those shows an empty band wrapper.
- The band's chip rail is resolver-pluggable: `shelfIndex` + `shelfMode: 'directory' | 'place'` (+ `city`/`state` on place) so `/place/category` keeps `resolveShelfForLabel` market scoping while directory surfaces keep `resolveDirectoryShelfForLabel`. One band, no forked markup — this is what deletes the hand-copied band in `PlaceCategoryClient`.

#### R7b — Guide band, location variant (`LocationEnrichmentBand`)

Same band surface, same 2-column rule, same accordion FAQ — different packet fields. One shared `LocationEnrichmentSections.tsx` (server-safe: no client state; `<details>` accordion) consumed by `PlaceCityEnrichmentContent` (kept as the thin wrapper its test pins) and by `/directory/location`'s page.

- **Left column**: `Shopping in {City, ST}` (`shopperGuide`) → divider → `Browse by Area` (`areaBreakdown` — the area cards keep name + description + strong-category chips, one column inside the left track) → divider → `Metro Area` (`context.metro_context`) → divider → `Frequently Asked Questions` accordion. Chip resolution is pluggable the same way (`shelfMode` + market).
- **Right column** (`Explore markets`): `Nearby Locations` — the `/directory/location` nearby-locations grid folds in here as a labelled link list (city, state, count). On `/place/city` no rail content exists → the band renders a single column (no empty 320px track).
- Heading copy preserved verbatim; FAQ JSON-LD still emitted once; the band gate (`hasLocationEnrichmentBand`) covers shopperGuide/faq/areaBreakdown/metro_context plus rail content.
- `topCategories` stays in the hero (the location pair's equivalent of `/place/category`'s market chips).
- Section headings keep the existing copy (`About {label}`, `What to Look For`, `Frequently Asked Questions`, `Browse {label} by Type`, `Related Categories`, `Also Filed Under`, `Broader Categories`).

#### R8 — Banner slots (one per viewport)
- `lg+`: tall banner in the rail only. Square slot **suppressed** on rail surfaces (the sticky rail holds the identical `fullReport` creative in view — a second impression of the same card in the same viewport is wasted inventory and reads as a rendering bug).
- `<lg`: square banner in-flow, centered, **after** the guide band and **before** the merchant CTAs. Tall slot hidden.
- Per surface: `/directory/categories`, `/directory/location`, `/place/category` — tall rail at `lg+`, square after the disclosure at `<lg`. `/place/city` — tall rail at `lg+` beside the shelf column; **keeps its in-feed square placement after the first shelf at `<lg`** (the highest-viewability spot in the mobile flow; still exactly one impression per viewport).
- This carves an exception into `DIRECTORY_REPORT_BANNER_SPEC.md` §4.4 / §8.1–8.2 for the two directory surfaces; update that doc's surface matrix when Phase 1 lands.
- Alternative (if the banner owner wants both slots kept on desktop): keep the square slot but require a different creative from the rail's `fullReport` — not in this pass.

#### R9 — Tail order (all four surfaces)
Desktop: listings → pagination → guide band → "About These Listings" disclosure → merchant CTAs → footer.
`/place/category` inserts the proof strip between pagination and the guide band; `/place/city`'s proof strip stays where `page.tsx` mounts it (after the client listings, before the band).
`/directory/location` normalizes: today it runs grid → square → disclosure → CTAs → band → nearby grid; the CTAs move below the band and the nearby grid folds into the band rail (R7b).
Mobile: listings → pagination → guide band → disclosure → square banner (where R8 places one) → CTAs → footer.
`MarketIntelSurfaceSidebar` (fixed drawer tab) stays mounted at the end of the tree.

---

## §4 Enrichment Copy Contract

The packet carries four prose fields; they have distinct jobs and must not restate each other.

| Field | Rendered as | Job | Rule |
|---|---|---|---|
| `bodyCopy` (fallback `effective.description`) | Hero lede, 2-line clamp + More | **Page orientation** — what this shelf gathers, coverage | ≤ 2 sentences; no category definition |
| `context.category_overview` | Guide band "About {Category}" | **Category definition** — what the category is | Does not repeat the lede |
| `shopperGuide` | Guide band "What to Look For" | Actionable buying/visit guidance | — |
| `faq` | Guide band FAQ accordion | Long-tail Q&A | — |

- Layout no longer hides duplication: if `bodyCopy` and `category_overview` open with the same sentence (the Asian Grocery Store packet does), the fix is at the prompt/template level (`DIRECTORY_ENRICHMENT_CAMPAIGNS_SPRINT_PLAN.md` national category template), not in CSS.
- When `bodyCopy` is absent, the lede falls back to `effective.description` and the guide band's About still renders `category_overview` (existing behaviour).
- The lede renders nothing when both are absent (no empty clamp box).

The location packet (`LocationEnrichmentResponse`) maps the same way:

| Field | Rendered as | Job |
|---|---|---|
| `bodyCopy` (fallback: composed "Discover local businesses…" sentence — never raw `effective.description`, always through `stripStaleBusinessCount`) | Hero lede, 2-line clamp + More | Page orientation |
| `topCategories` | Hero chip row (unchanged) | Cross-shelf market nav |
| `shopperGuide` | Guide band "Shopping in {City, ST}" | Actionable visit guidance |
| `areaBreakdown` | Guide band "Browse by Area" (cards) | Sub-market drill-down |
| `context.metro_context` | Guide band "Metro Area" | Regional context |
| `faq` | Guide band FAQ accordion | Long-tail Q&A |

---

## §5 Responsive Contract

Tailwind defaults: `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280.

| Element | `< sm` (360–639) | `sm`–`md` (640–1023) | `lg+` (1024+) |
|---|---|---|---|
| Hero | H1 `text-2xl`, meta 1 line, lede clamp 2 | H1 `text-3xl`, lede clamp 2 | same, hero ≤ 168px |
| Toolbar | Search + Filters button + icon-only toggle; sticky | same, labelled toggle | one row: search · cities · sort · toggle; sticky `top-0` |
| Filters | Inline collapsible panel under toolbar; chips row scroll-x | same | City popover / inline select row |
| Grid | 1-up | 2-up | 2-up + 336px rail |
| Rail | hidden; square banner in-flow after guide | hidden; square after guide | sticky tall banner, `top-20` |
| Pagination | `‹ Prev  2 / 4  Next ›`, 44px targets | same | same |
| Guide band | 1 column: About → What to Look For → Explore shelves → FAQ | same | 2 columns: prose+FAQ / Explore shelves |
| FAQ | `<details>` closed except first | same | same |
| CTAs | stacked 1 column | 2 columns (`md:grid-cols-2`) | 2 columns |

Mobile rules:
- Touch targets ≥ 44×44px for view toggle, filters button, chips, pagination, `More` toggle.
- No horizontal page overflow at 360px: toolbar wraps to two rows if the viewport is under 380px (`flex-wrap`); chip rows scroll horizontally inside the toolbar, not the page.
- No truncating card text: hours message wraps to 2 lines (`line-clamp-2`), address already `line-clamp-2`, business name remains single-line `truncate` (unchanged).
- Sticky toolbar height must not exceed 120px on mobile (search row + optional chips row); the filter panel is not sticky.
- The fixed Market Intel tab (`right-0 top-1/2`) must not overlap the sticky toolbar or pagination at 360px; keep `z-40` above the toolbar (`z-20`) and verify it clears the `Next` button.

---

## §6 Shelf-Scoped Search / Filter / Sort (Phase 2)

Today neither control can stay on the shelf:

| Control | Current destination | File |
|---|---|---|
| `DirectorySearch` submit | `/directory?q=…` | `DirectorySearch.tsx:24` |
| `DirectoryFilters.applyFilters` | `/directory?…` | `DirectoryFilters.tsx:91` |
| `DirectoryFilters` Near Me | `/directory?lat&lng` | `DirectoryFilters.tsx:57` |
| `getStoresByCategory` | `GET /api/directory/mv/categories/:slug?page&limit` | `RecommendationsSingletonService.ts:519-534` |
| `directory-mv.ts` categories route | accepts `page`, `limit`, `sort` — **`sort` is destructured but unused**; ORDER BY fixed `rating_avg DESC, product_count DESC, created_at DESC` (`:650`, `:777-780`) | `apps/api/src/routes/directory-mv.ts:647-872` |
| `/api/public/directory/places/:categorySlug` | accepts `city` only | `apps/api/src/routes/directory-presence-public.ts` |

Phase 2 adds, on **both** category listing endpoints:
- `q` — case-insensitive match on `business_name`, `city`, `address`, `primary_category` (bounded `ILIKE` with escaped wildcards).
- `city` (+ `state`) — shelf-local city filter; response gains `cities: [{ city, state, count }]` so chips render without a second call.
- `sort` — `rating` (default) | `products` | `newest` | `name`; `distance` only when `lat`/`lng` are present.
- `totalItems` reflects the filtered count; pagination recomputes.
- Cache keys on the web service vary by `q`, `city`, `sort` (same guard as the page/limit regression test in `RecommendationsSingletonService.storesByCategory.test.ts`).

Toolbar controls in §R3 turn on only after these params ship. No ZIP, store-type, or category selector on the category surface (category is the shelf; ZIP/Near Me are global-directory concepts — keep them on `/directory`).

Location endpoints already carry `sort` + `page` (`/api/public/directory/places/city/:citySlug`, `searchByLocation`); Phase 2 may add `q` there but no schema work is expected.

---

## §7 Component Inventory & Files

| Component | Change |
|---|---|
| `apps/web/src/components/directory/CategoryEnrichmentSections.tsx` | `EnrichmentLede` (R2 presentational lede + clamp/expand) + `CategoryEnrichmentIntro` wrapper. `CategoryEnrichmentBand` → band surface, 2-col editorial layout, `<details>` FAQ, grouped chip sidebar with pluggable shelf resolver (R7). `hasCategoryEnrichmentBand` covers all chip groups. |
| **New** `apps/web/src/components/directory/LocationEnrichmentSections.tsx` | `LocationEnrichmentIntro` (lede) + `LocationEnrichmentBand` (R7b) + `hasLocationEnrichmentBand`. Server-safe. |
| `apps/web/src/app/directory/categories/[categorySlug]/CategoryViewClient.tsx` | Hero compact (R1); remove `DirectorySearch` + `DirectoryFilters` mounts; remove results row; `ShelfToolbar` with view toggle; `gridClassName` for 2-up; `hidden lg:block` rail + `lg:hidden` square (R8); tail order (R9); consume `initialEnrichment`. |
| `apps/web/src/app/directory/categories/[categorySlug]/page.tsx` | Pass `initialEnrichment` (already fetched for metadata — service cache shares the call). |
| `apps/web/src/app/place/category/[categorySlug]/PlaceCategoryClient.tsx` | Replace hand-copied intro + band with the shared exports; hero compact (R1); keep city chips + city-shelf hop in the hero; disclosure after band; consume `initialEnrichment`. |
| `apps/web/src/app/place/category/[categorySlug]/page.tsx` | Pass `initialEnrichment` (reuse the same cached call as `generateMetadata`). |
| `apps/web/src/app/place/city/[citySlug]/PlaceCityHero.tsx` | Compact hero (R1) + `EnrichmentLede` (R2); top-category chips stay. |
| `apps/web/src/app/place/city/[citySlug]/PlaceCityClient.tsx` | Sort + view row → `ShelfToolbar` (R3); `ShelfPagination` links (R6); `wrap` on `CityPlaceCard` (R5); disclosure moves to `page.tsx` after the band (R9); demote the no-data `<h1>` (R1). |
| `apps/web/src/app/place/city/[citySlug]/page.tsx` | `PlaceCityEnrichmentContent` → shared `LocationEnrichmentBand`; disclosure block after band (R9). |
| `apps/web/src/app/place/city/[citySlug]/PlaceCityEnrichmentContent.tsx` | Thin wrapper delegating to `LocationEnrichmentBand` — its test contract stays green untouched. |
| `apps/web/src/app/directory/location/[location]/page.tsx` | Compact hero + `EnrichmentLede` island (R1/R2); `hidden lg:block` rail + `lg:hidden` square (R8); CTAs below band; nearby locations fold into band rail (R7b/R9); `LocationEnrichmentBand` replaces the hand-copied band. |
| **New** `apps/web/src/components/directory/ShelfHero.tsx` | Shared breadcrumb + H1 + meta + lede wrapper (slots for chips/links) — all four surfaces. |
| **New** `apps/web/src/components/directory/ShelfToolbar.tsx` | Sticky toolbar shell (R3): children row, Phase-2 search/city/sort slots. |
| **New** `apps/web/src/components/directory/ShelfPagination.tsx` | Compact crawlable pagination (R6). |
| `apps/web/src/components/directory/DirectoryGrid.tsx` | `ShelfPagination` (R6); `gridClassName` already supported. |
| `apps/web/src/components/storefront/HoursStatusMessage.tsx` | `wrap` prop → `line-clamp-2` (R5); `StoreCard`/`PlaceCard`/`CityPlaceCard` pass `wrap`. |
| `apps/web/src/components/place/MarketIntelBanner.tsx` | No change; call sites gate by breakpoint (`hidden lg:block` tall, `lg:hidden` square). |
| `apps/api/src/routes/directory-mv.ts` | Phase 2: `q`, `city`, `state`, `sort`, `cities[]` on `/categories/:idOrSlug`. |
| `apps/api/src/routes/directory-presence-public.ts` | Phase 2: same params on `/places/:categorySlug`; `q` on `/places/city/:citySlug` optional. |

---

## §8 Phases

**Phase 1 — layout (no API, shippable independently)**
1. R1 hero + R2 lede + server-passed `initialEnrichment` (all four surfaces).
2. R3 toolbar: `/directory/categories` view toggle only + delete `DirectorySearch`/`DirectoryFilters` mounts + delete results row (R4); `/place/city` sort/view row moves into `ShelfToolbar`; `/place/category` and `/directory/location` ship no toolbar.
3. R5 grid columns + hours wrap; R6 `ShelfPagination` (incl. `/place/city` buttons → links).
4. R7 guide band via `CategoryEnrichmentSections` (delete the hand-copied band in `PlaceCategoryClient`); R7b `LocationEnrichmentBand` (delete the hand-copied bands in `/directory/location` + `PlaceCityEnrichmentContent`'s internals).
5. R8 banner slot split; R9 tail order (`/directory/location` CTA move + nearby→rail fold).
6. Update `DIRECTORY_REPORT_BANNER_SPEC.md` surface matrix for the directory-surface carve-out.

**Phase 2 — shelf-scoped controls**
1. API params + `cities[]` on both category endpoints (§6); optional `q` on the city endpoint.
2. `ShelfToolbar` search/city/sort on; cache-key tests.
3. Active-filter chips row + `Showing X of Y` line.

**Phase 3 — consolidation (optional, after Phase 1–2 verify)**
1. `ShelfHero`, `ShelfToolbar`, guide bands and pagination shared by all four clients.
2. Decide the population question (§11 Q1) — do not merge data engines without a product decision.

---

## §9 Acceptance Criteria

1. On `/place/category/asian-grocery-store` and `/directory/categories/asian-grocery-store` at 1280×768: the first store card's top edge is ≤ 320px from the viewport top; at least the first card row's header band is visible at the fold. Same fold guarantee on `/place/city/{slug}` and `/directory/location/{city}-{st}`.
2. Hero contains exactly one H1 (no emoji, one H1 total including empty/error states), one meta line with no `0 products`, and no bordered/tinted Overview box — on all four surfaces.
3. Enrichment prose appears once above the listings (≤ 2 lines collapsed, expandable in place) and once in the guide band ("About" / "Shopping in").
4. No search or filter control on a shelf surface navigates to `/directory` (Phase 1: controls absent or already shelf-scoped; Phase 2: controls stay on the shelf URL).
5. `Showing N stores` is not rendered; a filtered state renders `Showing X of Y` + removable chips.
6. With the rail present, the grid is 2-up at `sm+`; no hours pill renders with `…` truncation at 360px, 768px or 1280px on any card variant.
7. Pagination is `‹ Prev · page/total · Next ›` links with ≥44px targets on every shelf (incl. `/place/city`, where prev/next become crawlable hrefs); no horizontal overflow at 360px.
8. Guide band is a distinct surface (`border-t`) with a 2-column `lg` layout and a single-column mobile order (category: About → What to Look For → Explore shelves → FAQ; location: Shopping → Browse by Area → Metro → Explore markets → FAQ); FAQ is an accordion; JSON-LD FAQPage still emitted once per page.
9. One `MarketIntelBanner` visible per viewport: tall in the rail at `lg+` (rail hidden below `lg`), square in-flow at `<lg` on directory surfaces; `/place/category` square after the band; `/place/city` square stays in-feed.
10. Enrichment lede and guide band are present in SSR HTML (no client-only prose, no hero growth after hydration) on all four surfaces.
11. `/directory/location` tail order matches the pair: listings → band → disclosure → CTAs; nearby locations render inside the band's Explore markets rail.
12. `pnpm checkweb` clean; `pnpm build` exits 0 (both apps).

---

## §10 Test Plan

- `CategoryEnrichmentSections.test.tsx` (new): lede clamps and toggles; band renders About / What to Look For / FAQ accordion / chip groups; empty groups omitted; `hasCategoryEnrichmentBand` gate (incl. secondary/super-only packets).
- `LocationEnrichmentSections` covered via the existing `PlaceCityEnrichmentContent.test.ts` contract (FAQ JSON-LD, section headings, hot shelf chips) plus a small `hasLocationEnrichmentBand` test.
- `CategoryViewClient` / `PlaceCategoryClient` render tests: hero meta omits zero products; no `Showing` line; toolbar has no link to `/directory`; banner slots gated by breakpoint classes; pagination compact markup.
- `/place/city` render checks (existing hero/band tests stay green unchanged): pagination renders `<a href>` carrying `sort`/`view`; toolbar renders the sort select + view toggle.
- `RecommendationsSingletonService.storesByCategory.test.ts`: extend for `q`/`city`/`sort` URL params and cache-key variance (Phase 2).
- API route tests (`directory-mv` category route): `q` filters, `city` filter + `cities[]` counts, `sort` ordering, filtered `totalItems` (Phase 2).
- Manual responsive check at 360×800, 768×1024, 1280×768, 1440×900 on all four routes (dark mode too).

---

## §11 Open Questions

- **Q1 — Listing population.** `/place/category` serves `directory_seed` listings only; `/directory/categories` serves all published listings (`directory-mv.ts:775-776`), yet the latter canonicalizes to the former (`categories/[categorySlug]/page.tsx:32`). The location pair has the same split (`/place/city` seeds vs `/directory/location` all-published). Which population should the canonical shelf show? Pre-existing SEO/product question; Phase 1 does not change it, but the shared hero count must read the surface's own `totalItems`.
- **Q2 — Banner slot carve-out.** Confirm the one-slot-per-viewport rule (R8) with the banner spec owner, or keep both desktop slots with distinct creative.
- **Q3 — Lede expand state.** Default collapsed on all breakpoints (spec) vs expanded on `lg+`? Collapsed keeps the fold guarantee (AC1).
- **Q4 — Guide band right column.** Explore shelves only, or also the "Add your business" CTA promoted out of the footer grid on `lg+`?
- **Q5 — `/place/city` quick-nav.** The `Browse by category` `<details>` stays above the listings (it anchors the shelf sections). Should it move into the toolbar as a "Categories" popover for symmetry with the category surface's city control?
