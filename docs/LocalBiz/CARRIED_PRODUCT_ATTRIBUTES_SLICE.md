# Carried-Product Attributes — First Slice Spec

## Purpose

Add the missing middle layer between **store presence** and **live inventory**:

1. **Store presence** — this retailer exists and can be found.
2. **Carried-product attribution** — this retailer is known to carry a product line or staple.
3. **Inventory / SWIS** — specific products, price, availability, and Google local inventory sync.

This slice deliberately does **not** claim stock status. Public language is “known to carry” / “carries”, never “in stock” unless a real inventory/SWIS record says so.

## Existing substrate

The first slice intentionally reuses existing mechanisms instead of creating a parallel inventory-lite system:

- `directory_listings_list.attributes` stores sourced and owner-confirmed chips.
- `directory_attribute_definitions` is the controlled attribute vocabulary.
- Claim-time verification already lets owners accept/reject/add attributes and writes `owner_claim` provenance.
- Attribute-verification intake already writes owner-confirmed attributes for unclaimed/seed outreach.
- `observed_assets` / `shelfItems` already render evidence-backed shelf items on `/place` pages.
- GMC/SWIS plumbing already exists for claimed tenants with real product records.

## Demand calibration input

The first vocabulary is seeded from real Search Console product-demand rows, not invented category theory. Current evidence includes:

- dried seafood / dried fish
- soursop
- akawi cheese
- Taharka Brothers ice cream
- Huel
- Stonewall Kitchen products
- Essential Everyday products
- Freakin pickles
- No Man's Land jerky
- Row 7 seeds

Retail-equipment queries such as `c store shelving near me` and `convenience store shelving near me` are **retailer sourcing demand**, not consumer carried-product demand. They are split out of the product lane so they do not contaminate the product vocabulary.

## Data convention

Carried-product definitions live in `directory_attribute_definitions` with:

- `group_key = 'product_lines'`
- keys prefixed `carries_`
- owner-facing labels that name the product line, not stock status
- category scoping through `applies_to_categories` when the line is category-specific

Confirmed owner selections continue to be stored in `directory_listings_list.attributes` with `ownerConfirmed: true` and `owner_claim`/`owner_intake` provenance.

## First-sprint scope

### In scope

1. Split retail equipment/shelving queries out of consumer product demand.
2. Seed the initial carried-product vocabulary calibrated from real GSC queries.
3. Surface product-line suggestions separately in claim-time owner verification.
4. Enhance claim benefit copy:
   - claiming lets the owner confirm what they carry,
   - carried-product attribution improves discovery before full inventory,
   - it is the bridge toward richer Google presence/SWIS once real products are added.
5. Render owner-confirmed carried-product chips on `/place` seed pages without inventory language.
6. Include owner-confirmed carried-product labels/keys in public place-search relevance.
7. Focused tests + typechecks.

### Out of scope for this slice

- Full inventory/catalog sync semantics.
- Stock, price, or availability claims.
- New POS/SWIS integration work (already exists separately).
- A full admin product-vocabulary mining UI.
- Automatic product-line inference from reviews/photos.
- Query-family clustering or operator demand-type overrides.

## SEO / SWIS positioning

Carried-product attribution is a **qualification and discovery bridge**:

- It makes seed/place pages more relevant for “where can I find X?” demand before a merchant manages a catalog.
- It gives the claim pitch a concrete benefit: confirm what you carry without uploading inventory.
- Once claimed, the same merchant can add real products; those real products can then participate in the existing Google surfaces/SWIS pipeline.
- Attribution must never be represented to Google or shoppers as inventory availability.

## Ranking rule

For public search relevance:

1. owner-confirmed carried-product match — strongest attribution evidence,
2. sourced attribute/evidence match — weaker,
3. category-compatible fallback — weak,
4. no evidence — no product hit.

The first implementation only promotes owner-confirmed `carries_*` attributes; broader evidence ranking is a follow-up.

## Acceptance checks

- `c store shelving near me` classifies as B2B/supplier demand, not product demand.
- `dried fish near me` remains consumer product demand.
- A grocery owner sees relevant product-line suggestions during claim verification.
- Confirmed `carries_*` chips are stored as owner-confirmed attributes.
- `/place` pages render owner-confirmed carried-product chips with non-inventory copy.
- `/api/public/directory/places/search?q=dried fish near me` can match a listing whose owner confirmed the dried fish/seafood line.
