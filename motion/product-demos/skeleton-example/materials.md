# Materials

What the VisibleShelf platform explainer video is made of, and where each piece came from.

## The VisibleShelf Platform Tour

The video explains what VisibleShelf is and why merchants should use it. It shows:
- The "invisible shelf" problem
- How products are discovered
- The platform's key features
- Real proof points from the demo store

## Web · https://visibleshelf.com (homepage)

Already captured in launch film materials:
- `materials/web-visibleshelf-com/screen-01.png` through `screen-08.png`
- Logo variations
- Product card renders

## Web · https://visibleshelf.com/tenant/tid-25we5qgj (demo storefront)

Already captured:
- **Product photos** (3):
  - `materials/web-visibleshelf-com-tenant-tid-25we5qgj/image-04.png` — Galactic Explorer Space Station Playset $49.99
  - `materials/web-visibleshelf-com-tenant-tid-25we5qgj/image-05.png` — Magnolia Home Sectional Sofa $2999.99  
  - `materials/web-visibleshelf-com-tenant-tid-25we5qgj/image-06.png` — Yellow Onions 2 lb Bag

- **Storefront UI:**
  - Product listing page with real items
  - Product detail pages
  - Category browsing

## Web · https://visibleshelf.com/directory

Already captured:
- Directory listing card format
- "Claimed" status badge
- Real merchant names and addresses
- Product count badges

## Asset checklist for this video

| Asset | Source file | Purpose |
|---|---|---|
| Product card - Onions | `image-06.png` | Hero product in discovery |
| Product card - Playset | `image-04.png` | Category showcase |
| Product card - Sofa | `image-05.png` | Value demonstration |
| Store logo | `assets/logo.png` | Top-left branding |
| Platform colors | CSS vars | Paper `#FAFAFA`, Ink `#171717`, Blue `#2563EB` |
| Fonts | Onest, Syne | Consistent with brand |

## Platform-specific captures needed

1. **Google Maps search result card:** Search result showing product with store
2. **Directory listing card:** Category view with multiple items
3. **Claim banner:** "Claim your free listing" UI element
4. **Connection panel:** "Connect Clover/Square/Spreadsheet" UI
5. **Storefront product page:** Full page view showing context

## Music & Sound

Using Forward Motion track (same as launch films):
- `assets/music/forward-motion.mp3`
- Start: 0.37s
- BPM: 120
- Energy curve: Build → dip at dark section → lift at reveal

## What could not be got (need manual capture)

- Real Google Maps search result (not scrapable)
- Actual distance calculation ("0.3 mi away" placeholder)
- Real shopper search behavior footage (use UI animation)

## Platform messaging reference

The video should communicate:
- **Problem:** "Stocked shelves shouldn't be a secret"
- **Promise:** "Your shelves, visible where neighbors search"
- **Value:** "163 shops on VisibleShelf · 521 products listed"
- **CTA:** "Claim your free listing at visibleshelf.com"

## Brand tokens

CSS variables (from `apps/web/src/app/vs-home-redesign.css`):
- Paper: `#FAFAFA`
- Ink: `#171717`
- Blue: `#2563EB`
- Success: `#16a34a`