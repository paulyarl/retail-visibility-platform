# Storyboard — "The Flip" (visibleshelf-discovery-flip)

**Format:** 30 s · 1920×1080 (16:9) · 120 BPM Forward Motion · music + SFX · no narration — on-screen text carries it.
**CTA:** brand tagline end card — "Your shelves, visible where neighbors search." · visibleshelf.com
**World:** generic shopper story (no named store). Product photos are real platform captures but no merchant is named.

## The merchant-relatable arc

Every merchant knows this in their bones: **a customer can't buy what's on your shelf unless they already know your store exists.** A neighbor searching for onions never finds them inside your store — they'd have to know you first, then look inside. That's the old direction. VisibleShelf flips it: the onion bag itself shows up in the search — and carrying the shopper back to your counter is what it does.

The whole film is one sentence: **the product becomes the door.**

## Beats

| # | Time | Beat | Visual | On-screen text |
|---|---|---|---|---|
| 1 | 0.0–4.0 | The old direction | Left column: SHOPPER → arrow → STORE card (a generic storefront tile) → arrow → shelf with 3 products inside. Cards draw in left-to-right. | "The old way: store first." |
| 2 | 4.0–8.0 | The catch | The arrow shopper→store dims; a wall/gate rises on it; the search bar types "yellow onions near me" and stalls — the products stay locked behind the unknown door. | "You can't look inside a store you don't know." |
| 3 | 8.0–11.0 | Dead end | The path collapses/eraser-drag backwards off the store card. Products stay dark. Beat of silence. | "The search ends before it starts." |
| 4 | 11.0–15.0 | **THE FLIP** | The mechanism — direction A (chain rotates 180°, cards re-label mid-swing) or B (path erases and redraws through the product). The word "VisibleShelf" stamps on the pivot. | "VisibleShelf flips it." |
| 5 | 15.0–21.0 | The new direction | Right column: SHOPPER → PRODUCT (onions card lights first, blue) → STORE card lights behind it. The product IS the door; the store arrives through it. | "The product is the door." |
| 6 | 21.0–25.0 | Proof sweep | Three product cards cascade into search-result slots (Google-style card frames, labelled surface not screenshot); each card carries a small "store" chip — the store arrives attached. | "Every product carries the store with it." |
| 7 | 25.0–30.0 | End card | Logo, tagline, URL. | "Your shelves, visible where neighbors search." — visibleshelf.com |

## Continuity & honesty

- The Google-style result frames are **code-built cards**, visually tagged "search result" — never presented as a real Google capture (the platform can't screenshot Google).
- No prices, no stock counts, no store names — the story is the paradigm, not a catalog. Product photos are real platform captures.
- Must read muted: every beat carries text; SFX only punctuates (thud on cards, whoosh on the flip, chime on the end card).

## The flip — PICKED: hybrid (B's dead-end + A's rotation)

Operator picked **hybrid** (2026-12-17): the dashed path dies at the unknown store first (B's causality), THEN the whole chain physically tumbles 180° into the new order (A's affordance). The pivot lands mid-tumble on a blue pulse — "VisibleShelf flips it."

Mechanics of the flip: `.chain` is a `preserve-3d` bar carrying `.face.front` (old order SHOPPER→STORE→products, dashed dead path) and `.face.back` (new order SHOPPER→PRODUCT→STORE, blue live path, `rotationX(180)` + `backface-visibility:hidden`). Chain `rotationX` 0→180 over ~2.6 s — at 90° the faces swap and the blue path lights.
