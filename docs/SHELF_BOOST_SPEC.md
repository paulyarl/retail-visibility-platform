# Shelf Boost — Paid Product Projection onto Platform Map Surfaces

Status: spec
Companion docs: `docs/FEATURED_VISIBILITY_CHANNELS_DESIGN.md` (visibility-channel pattern this extends), `database/migrations/068_featured_placement_catalog.sql`

## 1. What this is

A paid, time-boxed placement that projects a merchant's product onto the
platform map's public product surfaces — the category shelves, market shelves,
and the product map itself. Free claimants already get 5 slots "on the map"
organically; Shelf Boost is the paid-frequency layer on top: the product rotates
into the projection slots shoppers actually browse.

Merchant voice: **"Shelf Boost — put your item on the shelves shoppers
browse. Your {Category} shelf, your city shelf, the whole map."** Every
boosted card carries a `Promoted` chip.

This is the monetization of the flywheel: seeds → claim → 5 free slots on the
map → paid boost for reach → traffic is the next conversion argument.

## 2. What already exists (reuse, don't rebuild)

| Piece | Where | Status |
|---|---|---|
| Placement catalog (plan_key, surface, duration_days, price_cents) | `featured_placement_catalog` — admin CRUD at `/api/admin/featured-placement/catalog` | live; seeded with `storefront_spotlight` ($15/7d, $50/30d), `cross_tenant_shops` ($25/7d, $80/30d), `directory` ($30/30d) |
| Purchase → Stripe checkout → activation | `FeaturedPlacementService.createPurchase` / `activatePurchase` — writes `featured_products` row (`featured_type='featured'`, expires, `auto_unfeature`), emits `badge_events`, CRM alerts, billing notifications, refreshes bot embeddings | live |
| Tier-independent entitlement | `ensureFeaturedCapabilityCompanions` — zero-cost `featured_enabled` + `featured_featured` companion `tenant_feature_purchases` so a placement works on **any** tier — including claimed `directory_presence` tenants | live |
| Expiry + renewal | `featured-expiration-enforcer` (5 min), `featured-placement-renewal` (daily, auto-renew/grace/trial) | live |
| Universal resolver | `ActiveFeaturedResolver.resolveActiveFeatured({tenantId, surface, limit})` + `GET /api/active-featured?surface=` + web `useActiveFeatured` hook | live |
| Merchant purchase UI | `/t/[tenantId]/settings/featured-store` (`FeaturedStoreClient` — 3-step: pick product → pick plan → pay), linked from `DynamicTenantSidebar` ("Featured Store") and `StoreAccessCard` | live — new catalog plans render automatically |
| Merchant + admin analytics | `FeaturedPlacementAnalyticsService` → `/api/tenants/:id/featured-placements/analytics`, `/api/admin/featured-placement/revenue-analytics`, `/settings/admin/featured-placement-revenue` | live |
| Projection surfaces | `PlaceProductsProofStrip` on `/place`, `/place/city/[citySlug]`, `/place/category/[categorySlug]` (8 product slots each, server-rendered, fed by `/api/directory/products`); `/directory/products` (default sort `featured`) | live surfaces, no boost lane |
| Merchant-diversified random rotation | `diversifyByMerchant()` in `directory-premium-featured.ts` — round-robin + Fisher-Yates | live pattern to reuse |

## 3. Gaps to close

1. **No `shelf_boost` surface.** Catalog `surface` is a free-form `VARCHAR(50)`;
   add plans, no schema change needed.
2. **`ActiveFeaturedResolver` ignores `surface` in its WHERE clause** — it
   returns every active `featured` row regardless of surface (surface is only a
   cache key). For Shelf Boost, scope explicitly on the purchase's `surface`
   instead of trusting the resolver; also note this makes today's placements
   light *every* surface — acceptable for v1 of this spec, flag for a future
   tightening.
3. **The products map doesn't read placements.** `buildDirectoryProductsQuery`
   sorts `ii.is_featured DESC` (the merchant-set item boolean), not paid
   `featured_products`/`featured_placement_purchases` rows. Boosted items need
   their own lane, merged ahead of organic results.
4. **No `Promoted` chip** on `PlaceProductsProofStrip` or
   `/directory/products` cards — required for disclosure.
5. **No impressions counter** — merchants paying for visibility need "you were
   seen N times this week" (§8).

## 4. Product definition

### Catalog plans (seed via migration, `INSERT … ON CONFLICT DO NOTHING`)

| plan_key | label | surface | duration_days | price_cents (suggested) |
|---|---|---|---|---|
| `shelf_boost_7day` | Shelf Boost — 7 Days | `shelf_boost` | 7 | 2000 |
| `shelf_boost_30day` | Shelf Boost — 30 Days | `shelf_boost` | 30 | 6000 |

Prices are catalog data — admin-tunable post-launch. Positioned between
Shops ($25/80) and Storefront Spotlight ($15/50) per the design doc's
surface-tiering model; the map is high-intent browse traffic, second only to
directory home.

### Eligibility

- Any tenant with at least one `item_status='active'`, `visibility='public'`
  item — including claimed seeds (companion purchases make the placement
  tier-independent; a free claimant can buy a boost with nothing else paid).
- One active placement per item (existing `product_already_has_active_placement`
  guard). Multiple items may be boosted simultaneously (separate purchases).

## 5. API contract

### `GET /api/directory/products/boosted?category=&city=&state=&limit=`

New endpoint in `apps/api/src/routes/directory-map.ts` (same file as
`buildDirectoryProductsQuery`), returning `DirectoryProductItem`-shaped rows:

```
FROM featured_placement_purchases fpp
JOIN inventory_items ii ON ii.id = fpp.inventory_item_id
JOIN tenants t         ON t.id  = fpp.tenant_id
JOIN directory_settings_list dsl ON dsl.tenant_id = fpp.tenant_id
LEFT JOIN directory_listings_list dll ON dll.tenant_id = fpp.tenant_id
WHERE fpp.surface = 'shelf_boost'
  AND fpp.status = 'active'
  AND (fpp.expires_at IS NULL OR fpp.expires_at > NOW())
  AND ii.item_status = 'active' AND ii.visibility = 'public'
  AND dll.is_published = true
```

Scope matching mirrors the caller's filter:

- `category`: `dll.primary_category = $c OR $c = ANY(dll.secondary_categories)`
  (same predicate as the organic query — a boosted vape pen never lands on a
  bakery shelf).
- `city`: `dll.city ILIKE`; `state`: `dll.state =`. `/place` home calls it
  unscoped (national pool).

Fairness: fetch `limit * 3`, run the existing `diversifyByMerchant` (move it to
`apps/api/src/utils/` or duplicate — it is private to
`directory-premium-featured.ts` today), `ORDER BY RANDOM()` upstream so
rotation differs per request. Boosted cards get `"boosted": true` so the
client can badge them without a second lookup.

No tenant opt-out needed beyond purchase status — expiry is enforced by the
existing enforcer; `auto_unfeature` keeps `featured_products` honest.

### `/api/directory/products` ordering (optional, phase 2)

Leave pagination organic. Instead, expose the boost lane on
`/directory/products` as a separate `GET /products/boosted` call rendered as a
"Promoted on the map" row above the grid — same component pattern as the proof
strip, avoids polluting the paginated/sorted result contract.

## 6. Web surfaces

### `PlaceProductsProofStrip` (all three mounts)

- Page-level fetchers (`fetchCategoryProofProducts` in each `page.tsx`) also
  call `/api/directory/products/boosted` with the same scope.
- Merge: `boosted.slice(0, 2) + organic` deduped by `product.id`, cap 8 —
  boosted items occupy ≤2 of 8 slots so paid never crowds out organic proof
  (the strip's purpose is still "look, real stores are on the map").
- `DirectoryProductItem` gains optional `boosted?: boolean`.
- Card renders a `Promoted` chip (top-right, neutral slate, `text-[10px]`,
  mirrors the existing `In stock` chip position — opposite corner to avoid
  collision). Disclosure is a feature: merchants buy the badge *and* the slot.

### `/directory/products` page

- "Promoted on the shelves" horizontal row above the grid when the boosted lane is
  non-empty — same card component, `Promoted` chip, caps at 6, unscoped pool.

## 7. Dashboard discoverability (the ask)

The purchase UI already exists and is data-driven — **the new plans appear in
`FeaturedStoreClient` plan step automatically.** What to add:

1. **Plan grouping** — `FeaturedStoreClient` step 2 groups plans by
   `svc.formatSurface()`: add `'shelf_boost'` → "Shelf Boost (public shelves)"
   label.
2. **Item-level entry point** — on the tenant products/inventory page, a
   "Shelf Boost" row action (or overflow item) per product that deep-links
   `/t/:tenantId/settings/featured-store?item=<itemId>`; `FeaturedStoreClient`
   pre-selects step 1 from the `item` query param.
3. **Dashboard nudge** — a card on the tenant dashboard home (alongside
   `StoreAccessCard`): if tenant has ≥1 active+public item and 0 active
   placements → "Your items are on the shelves — boost one to the front"
   linking to featured-store. If active placements exist → show count +
   days remaining + impressions (§8).
4. **NextStepsService task** — optional: a `boost_a_product` task in the same
   checklist family as "Add your first product," gated on having ≥1 public
   item. (Note the standing flag: `NextStepsService.canCreateProducts` already
   mis-gates `directory_presence` — same module gating pattern applies here;
   gate on item count, not capability modules, so free claimants see it.)

Do **not** put it in `bsaas_catalog`/the Feature Store — placements are
per-product time-boxed purchases on their own rail; the Feature Store sells
capabilities, not placements. A one-line cross-link card in the Feature Store
("Boost an item on the public shelves →") is cheap and worth it for discovery.

## 8. Impressions & reporting

Merchants paying for rotation need a number. Lightweight:

- `featured_placement_impressions` rollup table:
  `(purchase_id, tenant_id, surface_key, date, impressions, clicks)` —
  `surface_key` is the projection point (`place`, `place_city:<slug>`,
  `place_category:<slug>`, `directory_products`); upsert on render, unique on
  `(purchase_id, surface_key, date)`.
- Clicks: append `?ref=boost` (or `shelfRef`) to the boosted card's product
  link — the product-detail route already has tracking patterns to log it.
- Merchant sees impressions in `FeaturedStoreClient` (extend
  `/api/tenants/:id/featured-placements/analytics`) and the dashboard card;
  admin sees per-surface revenue in the existing revenue dashboard.

If write volume on render is a concern, batch client-side into the existing
behavior/track endpoint instead of a sync upsert — decide at implementation.

## 9. Fairness & guardrails

- ≤2 of 8 strip slots boosted; organic always dominates — the map stays a
  product surface, not a paywall.
- `diversifyByMerchant` round-robin: no merchant floods a shelf even with many
  boosted items.
- Scope match on listing category + market, identical predicates to the
  organic query — no out-of-category ads.
- `Promoted` chip always visible; no dark patterns.
- Boost requires `ii.visibility='public'` + `item_status='active'` re-checked
  at projection time, not just purchase time — delisted items drop out of
  rotation immediately (enforcer handles expiry, not item state).
- SEO: strips are server-rendered; a rotating paid set is fine (all real
  products, real links — same shape as today's strip).

## 10. Build order

1. Migration: seed `shelf_boost_7day`/`shelf_boost_30day` into
   `featured_placement_catalog`; create `featured_placement_impressions` rollup.
2. API: move `diversifyByMerchant` to shared util; add
   `GET /api/directory/products/boosted`.
3. Web: `boosted` flag on `DirectoryProductItem`; `Promoted` chip + boosted
   merge in `PlaceProductsProofStrip`; boost lane fetch in the three
   `page.tsx` fetchers; boosted row on `/directory/products`.
4. Dashboard: `formatSurface` label; `?item=` preselect in
   `FeaturedStoreClient`; products-page row action; dashboard nudge card.
5. Impressions rollup write + analytics extension + `?ref=boost` click param.
6. Optional phase 2: enforce `surface` in `ActiveFeaturedResolver` WHERE
   clause (tighten today's all-surfaces behavior); `NextStepsService` task.

## 11. Test plan

- API vitest: boosted endpoint returns only `shelf_boost` placements; expired /
  inactive / non-public items excluded; category + city scoping matches
  organic predicates; empty pool → `[]`.
- Web vitest: strip merge caps boosted at 2 and dedupes; `Promoted` chip
  renders only on `boosted` items; strip renders organic-only when boosted
  lane is empty.
- `pnpm checkapi` + `pnpm checkweb`.
- Manual: claim a seed → add 1 item → buy `shelf_boost_7day` (Stripe test) →
  item appears in its category's proof strip with Promoted chip; expires after
  7d via enforcer.
