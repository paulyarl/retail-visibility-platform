# Place Shelf — Range & Value · Treatment

**Concept:** A 20 s product-comparison demo for the demo tenant. Three real products from three aisles prove the range — pantry staple to living-room centerpiece — and land on a merchant CTA.

**Format:** 21.6 s rendered · 1080×1920 (9:16) · 120 BPM Forward Motion · music + SFX · no narration (text overlay carries it)

## Operator consultation (answered 2026-12-17)

| Question | Answer |
|---|---|
| Product(s) | All three demo products — onions, playset, sofa |
| Video type | Comparison |
| Aspect | 9:16 (TikTok/Reels/Shorts) |
| Length | ~20 s |
| Audio | Background music + SFX + captions/text overlay |
| CTA | "Claim your free listing" |
| Message | Range & value |
| Distribution | TikTok, Instagram Reels, YouTube Shorts, merchant social kit |

## Story beats

| Time | Beat | Visual | SFX |
|---|---|---|---|
| 0.0–2.0 | Hook | "One store · Three aisles" kicker → "What fits on one shelf?" (mid-move at frame 0) → Place Shelf — African Grocery Store, Indianapolis IN | impact 0.3 |
| 2.6–6.0 | Product 1 | PANTRY — Yellow Onions 2 lb Bag, "The everyday staple", in stock · no price (none confirmed — do not invent) | paper 2.6 |
| 6.2–9.6 | Product 2 | PLAYROOM — Galactic Explorer Space Station Playset, $49.99, in stock 98 | paper 6.2 |
| 9.8–13.2 | Product 3 | LIVING ROOM — Magnolia Home Cozy Corner Sectional Sofa, $2,999.99, in stock 52 | paper 9.8 |
| 13.5–16.3 | Range recap | Three cards fan in → "Pantry staples to living-room centerpieces." + "findable where neighbors search" | whoosh 13.4 |
| 16.5–21.6 | End card | Logo → "Your shelves could be this visible." → Claim your free listing → visibleshelf.com | chime 16.5 |

## Motion contract

- Frame 0 is not blank: the hook title opens mid-flight (y/scale tween, autoAlpha untouched).
- Every scene keeps moving: card rise-drift (−64 y), photo ken-burns (scale→1.22, x→−26), sheen sweep mid-dwell, dot pulse, ambient band crossing all film, recap-card fan-in.
- Exits whip up with rotation (±5°), ~0.35 s each.

## Verified product data (no inventions)

Source: `motion/visibleshelf-launch/materials.md` — `om grab` of `/tenant/tid-25we5qgj` on 2026-12-17.

- Space Station Playset — **$49.99, in stock (98)**
- Sectional Sofa — **$2,999.99, in stock (52)**
- Yellow Onions 2 lb Bag — **price unconfirmed** → card shows "The everyday staple" instead. Keep it price-free until the product page confirms one.

## Voice guidance

`docs/MERCHANT_VOICE_GUIDE.md` — plain merchant language, single CTA, no banned phrases.

## Render settings

- `om render . --blur 3` — current final `out/place-shelf-range-v4.mp4` (21.6 s, 1080×1920, 30 fps, ~2.4 MB)
- `om sound .` after any timing change; `om qa .` advisory metrics accepted (dwell-based showcase vs fast-cut benchmark)
