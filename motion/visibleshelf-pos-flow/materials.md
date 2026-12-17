# Materials — POS integrations to public surfaces

Real material first. This film reuses the verified VisibleShelf assets and copy gathered for `motion/visibleshelf-launch`, plus the POS/catalog and visibility copy in the repo.

## Real assets

- `assets/logo.png` — platform circular logo captured from `https://visibleshelf.com`.
- `assets/product-space-station.png` — real demo storefront product photo, “Galactic Explorer Space Station Playset”, 1024×1024.
- `assets/product-sofa.png` — real demo storefront product photo, “Magnolia Home Cozy Corner Sectional Sofa”.
- `assets/product-onions.png` — real demo storefront product photo, “Yellow Onions, 2 lb Bag”.
- `assets/screen-storefront.png` — live `/tenant/tid-25we5qgj` capture: Place Shelf — African Grocery Store, “Store Inventory”, “Browse our complete catalog of 42 products”, Clover Import product cards.
- `assets/screen-directory.png` — live `/directory` capture: real listings, statuses, “Visit Store →”, Place Shelf with “Claimed” and “42 products”.
- `assets/fonts/` — Onest 400/500/700 and Syne 700 WOFF2, matching the public site.
- `assets/music/forward-motion.mp3` — huashu-motion default-library track used by the existing platform film, licence in the upstream repo.

## Real product copy used

From `apps/web/src/app/features/page.tsx` and `/features/catalog`:

- “Make your physical shelves visible.”
- “Connect your inventory once.”
- “Connect Clover POS or Square POS, upload an NRS pricebook, import a CSV, scan items, or add them by hand.”
- “Your inventory becomes one product list — ready for your page, the directory, and Google.”
- “Every input becomes one record.”
- “Register sync, pricebook upload, CSV import, or a barcode scan — each normalizes into the same structured product truth.”
- “Ask about POS connection.”

From `apps/web/src/app/features/visibility/page.tsx` and `/features/storefront/page.tsx`:

- “Put real products where nearby shoppers search.”
- “One record, every surface.”
- “The connected catalog can render on Google Search, Shopping and Maps, in the VisibleShelf directory, and through QR entry points.”
- “A storefront built from real product truth.”
- “Your storefront renders from the same structured catalog and business truth that powers every other surface.”

## Demo data used

- Store: “Place Shelf — African Grocery Store”, Indianapolis, IN.
- Storefront count: “Browse our complete catalog of 42 products”.
- Product: “Galactic Explorer Space Station Playset”, $49.99, “In stock (98)”.
- Directory status: “Claimed”, “Visit Store →”.

## Honesty constraints

- The Google Search/Shopping/Maps tile is a **code-built surface card using real product/store data**, not a Google screenshot. It is labelled “Google surfaces” and does not imitate a captured SERP.
- No invented prices, ratings, reviews, impression counts, integration logos, or partner marks. POS sources are named with the site’s own words: Clover POS, Square POS, NRS pricebook, CSV, scan, manual.
