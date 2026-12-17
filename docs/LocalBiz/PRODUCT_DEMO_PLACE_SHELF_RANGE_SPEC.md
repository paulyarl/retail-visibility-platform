# Product Demo: Place Shelf — Range & Value

**Merchant:** `tid-25we5qgj` (Place Shelf — African Grocery Store, Indianapolis, IN)
**Products:** Yellow Onions 2 lb Bag · Galactic Explorer Space Station Playset · Magnolia Home Cozy Corner Sectional Sofa
**Type:** comparison
**Length:** 21.6 s (target ~20 s)
**Format:** 9:16, 1080×1920, 30 fps (TikTok / Reels / Shorts)

## Key message

One real store stocks the whole range — pantry staples to living-room centerpieces — and every item is findable where neighbors search. Merchant CTA: "Claim your free listing."

## Product source

- Storefront: https://visibleshelf.com/tenant/tid-25we5qgj
- Photos: 3 real product images (grabbed 2026-12-17, promoted via `visibleshelf-launch/assets/`)
- Prices: Playset **$49.99** (in stock 98), Sofa **$2,999.99** (in stock 52); **Onions has no confirmed price — deliberately price-free in the video and in all post copy**

## Assets

- Project: `motion/product-demos/place-shelf-range/` (forked from `motion/product-demo-template`)
- Covers: `covers/cover-9x16-1080x1920.png` (product card), `covers/cover-endcard-9x16.png` (CTA)
- Social kit: `out/social/social-posting-kit.md` (TikTok / Reels / Shorts captions, hashtags, checklist)
- Share GIF: `out/share/place-shelf-range-v4.gif` + `share.md`

## Audio

- Track: Forward Motion, 120 BPM (re-cut by `om sound` to the film's own ending)
- SFX: impact, paper×3 (card landings), whoosh, chime (end card)
- No narration — text overlay carries the story

## Voice guidance

Follows `docs/MERCHANT_VOICE_GUIDE.md` — plain merchant language, one CTA, no banned phrases.

## Generated video

- Path: `motion/product-demos/place-shelf-range/out/place-shelf-range-v4.mp4`
- Duration: 21.6 s
- Size: ~2.4 MB
- Gates: `om check` 0 errors / 0 warnings; `om qa` advisory flags accepted (dwell-based showcase vs fast-cut benchmark; end-card hold expected)

## Notes for the next demo

- Template fixed in the same pass: `motion/product-demo-template` now passes `om check` clean (vendor + fonts + logo + photos + sound + composition-id repaired).
- Onions price: if the product page later confirms one, update card + `om set`-able copy and re-render.
