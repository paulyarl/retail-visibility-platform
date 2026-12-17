---
name: product-demo-video
description: "Create product demo motion videos for VisibleShelf merchants using real product data and brand assets via huashu-motion (Open Generative AI). Use when asked to make product showcase videos, product feature demos, or animated product catalogs."
version: 1.1.0
---

# Product Demo Video (VisibleShelf × huashu-motion)

## When to use

Use this when the user asks for a motion video about **a merchant's product or product line**:

- Solo product showcase videos ("this is why customers buy [product]")
- Product feature / benefit demos
- Product comparison or bundle clips
- Animated product catalogs for social

Do **not** use this for:

- Platform-level promo / explainer videos ("what is VisibleShelf?") — see `@platform-motion-video`
- Shoppable video experiences — see `@video-commerce-integration`
- Basic static promotional images
- Embedding videos on product pages — that's the platform's product-video feature (`.devin/skills/product-video.md`), not a motion render

The upstream skill is [huashu-motion](https://github.com/alchaincyf/huashu-motion) (MIT). Review `tmp/huashu-motion/skills/huashu-motion/SKILL.md` first for the core workflow. Do not invent a second pipeline: huashu-motion (`om`) is the renderer and the contract — HyperFrames is a different toolchain used by other skills, not by these projects.

**Context worth knowing (from the platform story):** VisibleShelf does product-led discovery — a shopper searches "yellow onions near me", finds the product, and discovers the store through it. A product demo video is the merchant-facing end of that story: the product itself is the hero.

**Before starting any video project, consult with the operator** (template below) — which product, what message, which format, which platforms. Document answers in the project's `treatment.md` before building.

## Operator Consultation Question Template

```markdown
Product Demo Video Requirements:
1. Product: Which product/brand would you like featured? (name, URL, price)
2. Merchant: Which tenant? (storefront context, logo, voice)
3. Message: What's the key takeaway? (benefit, feature, use case)
4. Format:
   - Length: 15s | 30s | 45s | 60s
   - Aspect: 9:16 (TikTok/Reels) | 16:9 (YouTube) | Square (1:1)
5. Presentation:
   - Text overlay: Yes/No (what text?)
   - Captions: Yes/No (for accessibility)
   - Narration: Yes/No (om voice, or uploaded audio?)
   - Background music: Yes/No (which mood — see `om music --list`)
6. Assets:
   - Product photos: (grabbed from the live product page, or uploaded)
   - Brand assets: logo, colors, fonts
7. Call-to-action:
   - Primary: (e.g., "See it at visibleshelf.com", "Visit the store")
   - URL: (where should it link?)
8. Distribution:
   - Where will this be used? (TikTok, Instagram, product page, email?)
```

## Existing video projects

| Path | Purpose |
|---|---|
| `motion/product-demo-template/` | Template project — the starting point for new product demo videos (9:16, solo-product structure) |
| `motion/product-demos/skeleton-example/` | Sibling example project (same shell as the template; flesh it out per demo) |
| `motion/product-demos/` | Sibling projects per merchant/product line |
| `motion/visibleshelf-launch/` | Platform launch film — asset donor (vendor/gsap, fonts, logo, product photos, music) |
| `tmp/huashu-motion/` | Gitignored clone of the upstream repo. Re-clone if missing |

## Key difference from launch films

- **Launch films** (`visibleshelf-launch`, `visibleshelf-pos-flow`): platform narrative, 30 s 16:9, "Your shelves, visible where neighbors search"
- **Product demos**: product storytelling, variable length (15–30 s typical), usually 9:16, "This is why customers buy [product]"

## Product demo video types

| Type | Length | Format | Message |
|---|---|---|---|
| Solo Product | 15–20s | 9:16 (TikTok/Reels) | Feature highlight |
| Product Comparison | 20–30s | 16:9 | Side-by-side benefits |
| Product Bundle | 25–30s | 16:9 | Value proposition |
| Product Process | 30s | 16:9 | How it works |

## Setup (once per machine / clone)

```bash
# from repo root
git clone --depth 1 https://github.com/alchaincyf/huashu-motion.git tmp/huashu-motion
node tmp/huashu-motion/cli/om.js doctor          # Node, FFmpeg, Chrome/Edge
node tmp/huashu-motion/cli/om.js music --list    # pick a track mood for the demo
```

`tmp/` is gitignored; do not commit the upstream clone.

## Workflow

All `om` commands run from inside the project dir, with `OM` pointing at the CLI:

```bash
cd motion/product-demos/<product-name>
OM=../../tmp/huashu-motion/cli/om.js
```

### 1. Define the product demo scope

- **Which product(s)?** Products are served by `SingleProductService` (`apps/api/src/services/SingleProductService.ts`) and the public catalog routes (`apps/api/src/routes/public-catalog.ts`, mounted at `/api/public`): `GET /api/public/products/:id`, `GET /api/public/products`, `GET /api/public/tenant/:identifier`.
- **Video type?** (solo, comparison, bundle, process)
- **Target platform?** (TikTok → 9:16, Instagram → 9:16/1:1, YouTube → 16:9)
- **Merchant voice?** (use `docs/MERCHANT_VOICE_GUIDE.md`)

### 2. Gather product material

```bash
node $OM grab https://visibleshelf.com/products/<product-id> .
node $OM grab https://visibleshelf.com/tenant/<tenant-id> .
```

`om grab` writes `materials/web-*/` (screenshots, images, colours, type) and appends to `materials.md`.

Real product URLs on the live site:

- **Product page** — `https://visibleshelf.com/products/<id>` (photos, description, price, attributes)
- **Tenant storefront** — `https://visibleshelf.com/tenant/<id>` (inventory context; demo tenant `tid-25we5qgj` = "Place Shelf", 42 products)
- **Directory / catalog surfaces** — `https://visibleshelf.com/directory`, `/catalog`, `/directory/products` (sibling products for comparisons)

### 3. Create the video project

Fork the template (preferred — it already carries vendor GSAP, brand fonts, logo, composition contract):

```bash
# from repo root
node tmp/huashu-motion/cli/om.js fork motion/product-demo-template motion/product-demos/<product-name> --size 1080x1920
```

`om fork <dir> <newdir>` takes **both** directories; `--size` re-lays the composition out for the new frame. Or start from an upstream starter:

```bash
node tmp/huashu-motion/cli/om.js new motion/product-demos/<product-name> --template object-3d   # premium product shot
node tmp/huashu-motion/cli/om.js templates                                                   # list starters
```

### 4. Build with real product assets

```bash
node $OM set productName="Yellow Onions 2 lb Bag" productPrice="$3.49"   # set composition vars
node $OM check .                    # must be 0 errors
node $OM render .                   # iterate
node $OM render . --blur 3          # final pass (default up to 8 subframes)
node $OM qa .                       # final check
```

Music (optional): `node $OM music use <track-id> .` copies a library track into `assets/music/` and declares it — e.g. `bright-step` (bright/upbeat) or `focus-minimal` for a lighter demo feel; `forward-motion` is the platform-film track and is already installed. If a track isn't installed: `node $OM music build <track-id>`.

### 5. Export and distribute

```bash
node $OM share .                    # ≤10 MB GIF (opening + end frame) + out/share/share.md
```

`om share` produces the GIF and `share.md` only. The fuller upload/social kits (`out/upload/`, `out/social/covers/`, `youtube-upload.md`, `posts.json`) on the launch films were assembled manually — pattern lives in `tmp/make_social_kit.py`, `tmp/make_covers.py`, `tmp/make_posts.py` (launch-film copy; fork the approach per demo, don't reuse the hardcoded copy).

**Distribution is local-only:** renders live under each project's gitignored `out/` and are uploaded manually. Product demos are not embedded on the platform website and no app route should display them unless the user explicitly changes this rule.

## Template structure

`motion/product-demo-template/` contains:

| File | Purpose |
|---|---|
| `index.html` | Primary 9:16 composition (product intro → context → end card) |
| `treatment.md` | Shot list, timing map, rhythm |
| `materials.md` | Product data sources, captured assets |
| `vendor/` | `gsap.min.js` (copied from the launch film) |
| `assets/` | Logo, product photos, Onest/Syne WOFF2, music track |
| `materials/` | `om grab` output for the featured product |
| `covers/` | Platform-specific poster images (add per demo) |
| `out/` | Rendered MP4 files and share kit |

## Gathering product material — data model facts

- **Photos** — `photo_assets` table (`prisma/schema.prisma`), read by `SingleProductService` (`apps/api/src/services/SingleProductService.ts`); `position = 0` is primary. Fallbacks on the item itself: `image_gallery` (array) and `image_url`. Served through `GET /api/public/products/:id` (`apps/api/src/routes/public-catalog.ts`).
- **Pricing** — comes from the product record / product page as displayed. There is no `lib/product-data.ts` spec-sheet helper; use the API response fields and the rendered page.
- **Demo copy** — `MarketingExecutionService.resolvePrompt` (`apps/api/src/services/MarketingExecutionService.ts`) renders marketing templates, but it takes `{template, campaign, variables}` — there is no `product_demo` registry or shorthand. Demo copy is authored in `treatment.md` per the merchant voice guide.
- **Merchant voice** — `docs/MERCHANT_VOICE_GUIDE.md` governs copy.

## Brand assets for product demos

Same tokens as the platform films:

- **Colors:** `--vs-paper #FAFAFA`, `--vs-ink #171717`, `--vs-blue #2563EB` (`apps/web/src/app/vs-home-redesign.css`)
- **Fonts:** Onest (body) + Syne (display) — WOFF2 in `motion/visibleshelf-launch/assets/fonts/`
- **Logo:** `motion/visibleshelf-launch/assets/logo.png` (platform) or the tenant's `logo` field for merchant co-branding
- **Music:** `om music use <id> .` — lighter moods than the launch track work well for single products

## Gotchas for product demos

1. **Do not manufacture prices or metrics** — use what's actually on the product page or in the API. Add a disclaimer if uncertain.

2. **Disclose AI-generated photos if you use them** — there is no `is_ai_generated` flag on `photo_assets`; if a merchant's photo is known to be AI-generated, disclose it in the post copy.

3. **Pricing can be variant-dependent** — a product with multiple SKUs may show "from $X.XX". Use the displayed price, not a computed one.

4. **Product availability varies by tenant** — a product may show "Out of stock" on the merchant's storefront. Check the tenant view before rendering an "in stock" claim.

5. **Feature claims need verification** — if the video says "heat-resistant up to 200°C", that must match the item's attributes or description.

6. **`om fork` needs both dirs** — `om fork <source> <dest> --size WxH`. Forgetting `<source>` forks the wrong project.

## Product demo specification document

Every product demo video should have a spec record in `docs/LocalBiz/` (one file per demo, e.g. `PRODUCT_DEMO_<NAME>_SPEC.md` — `PRODUCT_DEMO_SPEC.md` alone collides on the second demo):

```markdown
# Product Demo: <Product Name>

**Merchant:** <tenant-id>
**Product:** <item-id / SKU>
**Type:** solo / comparison / bundle / process
**Length:** 15–30s
**Format:** 9:16 (TikTok/Reels) | 16:9 (YouTube)

## Key message
<one-liner>

## Product source
- Product page: https://visibleshelf.com/products/<id>
- Storefront: https://visibleshelf.com/tenant/<tenant-id>
- Photos: <count> images captured
- Price: $<price> (from page)

## Assets captured
- <list of files in materials/>
- <list of covers in covers/>

## Voice guidance
Follow `docs/MERCHANT_VOICE_GUIDE.md`:
- Use "works with your register" not "POS integration"
- One CTA
- No banned phrases

## Generated video
- Path: `motion/product-demos/<product-name>/out/<video>.mp4`
- Duration: <XX.XX s>
- Size: <XX MB>
```

## Distribution checklist

For each platform:

| Platform | Format | Cover | Copy Notes |
|---|---|---|---|
| TikTok | MP4 9:16 | 1080×1920 | 4-6 hashtags, original audio, link in bio |
| Instagram | MP4 9:16/1:1 | 1080×1080 or 1080×1350 | 8-12 hashtags, longer caption |
| Reels | MP4 9:16 | 1080×1920 | Short caption, music sync |
| YouTube | MP4 16:9 | 1280×720 | Title, description, tags, end screen |
| Facebook | MP4 16:9 | 1200×630 | Long caption, 2-3 hashtags |

## Example product demos

See `motion/product-demos/skeleton-example/` for a project shell following this spec (same structure as the template; fill with real grabbed material per demo).

## Next steps

When ready to create a product demo video:

1. Consult the operator (template above) and record answers in `treatment.md`
2. `om fork motion/product-demo-template motion/product-demos/<name> --size 1080x1920`
3. `om grab` the live product page and storefront
4. Build, `om check` clean, `om render --blur 3`, `om qa`
5. Write the spec doc under `docs/LocalBiz/`
6. `om share` + assemble the social kit

## Related skills

- `@platform-motion-video` — Platform-level promotional films (explainer/launch; owns the "what is VisibleShelf" story)
- `@video-commerce-integration` — Shoppable video experiences
- `@social-commerce` — UGC and social video strategy
- `.devin/skills/product-video.md` — The platform's merchant product-video embed feature (not motion renders)
