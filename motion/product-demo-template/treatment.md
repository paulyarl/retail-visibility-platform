# Product Demo Template — Treatment

**Concept:** A 25.8 s solo-product demo scaffold in 9:16. Fork it per product (`om fork`), swap the photo, name, price and features, re-time to your length, done.

**Format:** 25.8 s · 1080×1920 (9:16) · 120 BPM (Forward Motion) · music · no narration

## Operator Consultation

Fill in before forking — see `.devin/skills/product-demo-video/SKILL.md` for the full template:

1. **Product:** name / live URL / displayed price (verified — never invented)
2. **Merchant:** tenant id (storefront context, logo)
3. **Message:** the one thing a shopper should remember
4. **Format:** 9:16 default; 16:9 or 1:1 via `om fork --size`
5. **Audio:** music track id (`om music --list`), SFX on/off, captions
6. **CTA:** end-card action + URL
7. **Distribution:** TikTok / Reels / Shorts / other

## Story Beats (as shipped)

| Time | Beat | Visual |
|---|---|---|
| 0.0–0.8 | Product reveal | Photo springs in (scale 0.8 → 1) |
| 0.3–0.9 | Name + price | Type rises in |
| 0.8–1.4 | Features | 3 check-bullets stagger in |
| 1.4–9.5 | Hold | Product hero dwells |
| 9.5–10.0 | Wipe | Scene 1 exits up |
| 10.0–11.5 | Proof | Platform stats pop in ("163 shops · 521 products") |
| 11.5–19.5 | Hold | Context caption dwells |
| 19.5–20.0 | Wipe | Scene 2 exits up |
| 20.0–21.6 | End card | Logo, tagline, CTA button, URL |
| 21.6–25.8 | Hold | Final frame |

## Swapping in a real product

- `om set productName="…" productPrice="…"` — name and price variables drive `.product-name` / `.product-price` (`data-var-text`)
- Replace `src` on `#productImage` (`assets/product-*.png`) — three demo photos ship in `assets/` (onions, sofa, space station, all real from `tid-25we5qgj`)
- Feature bullets: replace the three `.feature` lines with verified claims from the item's attributes/description — do not invent specs
- Scene 2 stats: 163 shops / 521 products were true on 2026-12-17 — re-verify or replace with merchant-specific proof (item count, category count)
- Music: `om music use <id> .` swaps the track; `om sound .` re-cuts after any timing change

## Voice guidance

Follow `docs/MERCHANT_VOICE_GUIDE.md` — plain merchant language, one CTA, no banned phrases.

## Render settings

- `om render . --blur 3` for final
- Auto-signature "Made with huashu-motion" bottom-right
- 9:16 default; fork with `--size 1920x1080` for YouTube
