# Treatment — VisibleShelf · Shelf, visible

**Direction:** A · Shelf, visible (chosen by the user).
**Format:** 30 s · 16:9 · 1920×1080 · 30 fps · no narration · music + sound effects.
**Track:** `assets/music/forward-motion.mp3` — Forward Motion, 120 BPM, 3:28, from the huashu-motion default library (licence in the repo's `music/LICENSE.md`). First bar line 0.37 s; 1 bar = 2 s. Track sections in the first 30 s: intro 0–2.4, main 2.4–12.4, build 12.4–18.4, main 18.4–30+. The film is cut to the track's real grid with `OM.downbeat` / `OM.beat`; `om sound` arranges the ending and reports the fit.

**The one thing left behind:** “Your shelves, visible where neighbors search.”
**Message shape:** workflow / transformation. **Personality:** bold, practical, friendly, high-contrast, new — a local-shop poster built with SaaS clarity. **Look:** the product's own paper-and-ink slab world (`#FAFAFA`, `#171717`, `#2563EB`, Onest + Syne, hard 2px borders, offset shadows), real storefront/directory UI and real product photography.

## Rhythm sheet

| Stretch | Bars | Energy (0–10) | Events/bar | Route moves | Music |
|---|---|---|---|---|---|
| Hook | 0–1 | 7 | 3 | Poster: storefront + “STOCKED SHELVES SHOULDN'T BE A SECRET.” + cursor on the blue claim button → click at 0.4 s, blue sweep | intro, first tick |
| Claim | 1–2 | 7 | 3 | Storefront reveals; “Claimed” badge springs on the directory card; URL types in | main enters, lift at bar 2 (4.4 s) |
| Connect | 2–4 | 8 | 3–4 | Camera pushes into the storefront; product cards cascade in; sync chips “Clover · Square · Spreadsheet”; 42 counts up | main, full beat |
| Three places (burst) | 5–6 | 9 | 4–6 | Directory card, Google card, storefront card slam in on beats; “SAME PRODUCTS, THREE PLACES.” | verse dip, then lift into main |
| Stop | 7–8 | 3 | 1–2 | Blue wipe to paper; “NO DEVELOPER. / NO ENTERPRISE BUDGET. / NO MONTHS OF SETUP.”; held breath | build, lowest energy |
| Hero | 9–10 | 10 | 4 | Hero composition slams in on the lift; storefront + promise headline + three surfaces; 163 / 521 count up | main, lift at bar 9 (18.4 s) |
| Proof | 11–12 | 8 | 4 | 2×2 real directory cards land on beats; “PICKUP AT YOUR COUNTER.” | main |
| Resolve | 13–15 | 4 | 1 | End card: logo, wordmark, promise, CTA, URL; hold 3.4 s | arranged ending / landing |

Energy shape: hook 7 → climb 8 → burst 9 at 10.4–12.4 s (≈35–41 % of 30 s) → stop 3 → hero 10 at 18.4 s (≈61 %) → proof 8 → resolve 4. Hook is moving inside 1 s; the stop is 2 bars; the hero is on the track's bar-9 lift.

## Beat map

`bar.beat` uses the track grid (bar 0 = 0.37 s, beat = 0.5 s).

| bar.beat | time | what happens | language move | sound |
|---|---|---|---|---|
| 0.0 | 0.00 | Poster frame: real Place Shelf storefront on the right, ink hook slab + blue “Claim your free listing” + cursor on the left | static poster, already full of product | — |
| 0.1 | 0.40 | Cursor clicks the blue button | press shrink, blue ripple | `click` |
| 0.2 | 0.90 | Blue sweep wipes the hook slab; the storefront veil lifts and the product cards pop in | wipe + spring | `whoosh` |
| 1.0 | 2.37 | Directory card lands with “✓ Claimed”; URL types in | slide + spring | `thud` |
| 2.0 | 4.37 | Camera pushes into the storefront; sync chips appear; product cards cascade | camera `expo.inOut` + card slam | `hit` |
| 2.2 | 4.87 | “42 products live” counts up; green connected checks | counter + spring | `tick` |
| 3.0 | 6.37 | Camera pans across the product grid; Space Station / Sofa / Onions hold | pan + card scale | — |
| 4.0 | 8.37 | “42 products live” stamp lands; camera begins pull-back | stamp slam | `thud` |
| 5.0 | 10.37 | Directory card slams in (left) | 3-up slam | `hit` |
| 5.1 | 10.87 | Google Search & Shopping card slams in (centre) | card slam | `hit` |
| 5.2 | 11.37 | Storefront card slams in (right) | card slam | `hit` |
| 5.3 | 11.87 | “SAME PRODUCTS, THREE PLACES.” slams in | type slam + blue underline | `hit` |
| 6.0 | 12.37 | Pull back; three surfaces pulse on the beat | camera pull-back | — |
| 7.0 | 14.37 | Blue wipe to paper; “NO DEVELOPER.” | full-screen wipe + type slam | `whoosh` |
| 7.1 | 14.87 | “NO ENTERPRISE BUDGET.” | type slam | `thud` |
| 7.2 | 15.37 | “NO MONTHS OF SETUP.” | type slam | `thud` |
| 8.0 | 16.37 | Held breath: line holds, blue bar draws, only a small drift | stillness | — |
| 9.0 | 18.37 | Hero composition slams in: storefront + promise headline + three surfaces | cut on the lift; hero entrance | `impact` |
| 9.2 | 19.37 | Product cards pop in sequence; stat counters start | stagger + counter | `tick` |
| 10.0 | 20.37 | “163 shops · 521 products” stat slab punches in | punch-in + count | `thud` |
| 11.0 | 22.37 | 2×2 real directory cards slam in (Place Shelf, Money Saver, Viet Hua, Siddique's) | montage grid | `hit` |
| 11.1 | 22.87 | Card 2 | cut on the beat | `hit` |
| 11.2 | 23.37 | Card 3 | cut on the beat | `hit` |
| 11.3 | 23.87 | Card 4 | cut on the beat | `hit` |
| 12.0 | 24.37 | “PICKUP AT YOUR COUNTER.” + “No delivery fleet. No 30% commission.” | type slam + blue slab | `thud` |
| 13.0 | 26.37 | End card: logo + wordmark + promise + CTA + URL | land on the mark | `chime` |
| 14.0 | 28.37 | Hold; bottom-right corner left clear for the signature | hold | — |
| 15.0 | 30.00 | End | — | — |

## Four stills

To be rendered from the built film with `om still . --at 0.4,18.8,11.0,27.5` and checked before delivery:

- **Hook** — 0.4 s: poster frame with the hook slab, storefront and cursor on the claim button.
- **Densest** — 11.0 s: the three surfaces slamming in around the storefront.
- **Hero** — 18.8 s: the hero composition with the promise headline and real storefront.
- **End** — 27.5 s: end card, logo and promise.

## Continuity chain

1. **Blue claim button → blue sweep → blue progress underline → blue slab “VISIBLE.” → blue underline under “visible” in the hero → blue CTA on the end card.** The blue is the action colour throughout; it never becomes decoration.
2. **The real product card** (Space Station / Yellow Onions) is the object carried: in the storefront grid → on the three surfaces → in the hero → a small card in the end card.
3. **The cursor** leads: on the claim button → on the sync chips → gone during the type stop → back on the hero CTA → resting on the end CTA.
4. **The storefront window** is the continuous spine: right side of the poster → fills the frame in Connect → centre of the three places → right side of the hero → a small tilted card behind the end mark.
5. **The paper/ink slab** is the world: it wipes to blue at the claim, returns to paper at the stop, and resolves to paper at the end.

## Departures from the defaults

- The film opens on the real storefront already in frame with a statement over it, not a lone object glowing on a dark ground; the product is present in frame 0 and the cursor is already on the action.
- The stop is 2 bars (16.4–18.4 s) rather than 0.5–1.6 s because the track's build is 4 s long and the three kinetic lines need their beats; the held breath is the last second of it.
- The end card uses the real circular logo file, not a redraw.
