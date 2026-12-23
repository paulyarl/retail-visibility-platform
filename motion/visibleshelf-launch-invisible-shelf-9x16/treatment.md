# Treatment — The Invisible Shelf (variant)

**Variant of:** `motion/visibleshelf-launch` (first 30 s film).
**Storyboard/script:** `../visibleshelf-launch/storyboard-variant-invisible-shelf.md`.
**Format:** 30 s · 16:9 · 1920×1080 · 30 fps · 120 BPM · Forward Motion · music + SFX · no narration required.
**Track:** `assets/music/forward-motion.mp3`, `start: 0.37` (straight first 30 s, fades 28→30 s). `om sound`: 30.0 s, −14.0 LUFS, 7/7 scene cuts within 80 ms of a beat. Energy: bright −21.9 · dark −16.3 · claim −15.6 · connect −16.1 · places −17.4 · hero −16.0 · proof −15.2 · end −16.4 dB RMS.

## Final beat map

| Time | Bar | Scene | What happens |
|---|---|---|---|
| 0–2 s | 0 | **Bright shelf** | Real Place Shelf storefront, 3 real product cards, full colour. “You know exactly what's on your shelves.” Slow camera push; blue underline draws. |
| 2–4 s | 1 | **Lights out** | Paper dims to ink; product photos fade; the white “?” scales in; “Your neighbors don't.” lands. Soft blue scan sweep crosses the dark. |
| 4–6 s | 2 | **The search** | “Most nearby shoppers can't see what's inside your store.” A search bar types `yellow onions near me`; “No results — they can't see your shelf.” Search sweep + blinking cursor. |
| 6–8 s | 3 | **The bridge** | “Your store is already in public listings. Claim it free.” The “?” dims; blue scan continues. |
| 8–10 s | 4 | **Claim** | Blue flash → world returns; “Claim your free listing.” Blue CTA; cursor clicks; directory card lands “✓ Claimed”; camera drifts. |
| 10–14 s | 5–6 | **Connect** | Camera pushes into `#connectArea`; claim copy swaps to “Connect your register or spreadsheet once.” Sync panel (Clover, Square, Spreadsheet); product cards pulse; 42 count; live stamp at 12 s; camera pan/pull. |
| 14–18 s | 7–8 | **Three places** | Camera back to 1×; directory, Google, storefront land on beats; “Same products, three places.”; headline + underline. |
| 18–22 s | 9–10 | **Hero** | Hero flash + promise composition “Your shelves, visible where neighbors search.”; stat slab at 20 s counts 163 / 521; no dark left. |
| 22–26 s | 11–12 | **Proof** | 2×2 real directory cards on beats; pickup slab; 163 stamp. |
| 26–30 s | 13–14 | **End** | Logo, wordmark, promise, CTA, URL, real product card; hold; signature bottom-right. |

## Continuity chain

1. **Bright shelf → ink → bright shelf:** the same real storefront/product cards; the dark scene’s ghost is the bright-shelf frame, so the shelf is visibly still there, just invisible.
2. **Blue:** the underline in the bright shelf → the blue scan/search sweep in the dark → the claim flash/CTA → the hero underline → the end CTA.
3. **The “?”:** the shopper’s unanswered question → dimmed at the bridge → gone at the claim/hero.
4. **The product cards:** bright at 0–2 → return at 8 → pulse at connect → pulse at hero → the Space Station card on the end card.
5. **The cursor:** clicks the claim CTA at 8.3 s → hidden during connect → clicks the Google card in three places → rests on the hero CTA → end CTA.

## Verification

- `om check .` → 0 errors, 0 warnings.
- `om qa .` on `out/visibleshelf-launch-invisible-shelf-v5.mp4` → no single-frame pops; only the end-card hold (26.6–29.97 s) is flagged as still (intended reading hold); motion per second in the dark section is now 0.4–0.9.
- `om still` frames checked: `stills/bright.png`, `stills/dark1.png`, `stills/dark2.png`, `stills/dark3.png`, `stills/claim.png`, `stills/connect.png`, `stills/places.png`, `stills/hero.png`, `stills/proof.png`, `stills/end.png`.
- Rendered file: `out/visibleshelf-launch-invisible-shelf-v5.mp4`.
