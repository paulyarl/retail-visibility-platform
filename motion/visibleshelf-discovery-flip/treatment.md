# Treatment — visibleshelf-discovery-flip ("The Flip")

**Format:** 30 s · 1920×1080 (16:9) · 120 BPM Forward Motion (`start: 0.37`, fades 28→29.8) · music + SFX · no narration.
**Message:** the platform flips discovery — **the product is the door.**
**End card:** "Your shelves, visible where neighbors search." · visibleshelf.com
**World:** generic shopper story (operator pick, 2026-12-17) — no named merchant; product photos are real platform captures used as generic products.

## Operator consultation (2026-12-17)

| Q | A |
|---|---|
| Flip mechanism | **Hybrid** — path dies at the unknown store (B's dead-end), then the chain tumbles 180° (A's rotation). Directions a.png/b.png in `directions/` |
| Format | 16:9 · 30s — matches both platform films |
| CTA | brand tagline — "Your shelves, visible where neighbors search." |
| Continuity | generic shopper story (no Place Shelf branding) |

## Beat map (120 BPM — cuts on beat)

| Time | Beat | Content | SFX |
|---|---|---|---|
| 0.0–0.4 | open | header + "THE OLD WAY / Store first." | — |
| 0.4–2.0 | chain draws | SHOPPER → STORE ("the door") → products "locked inside", dashed path draws | tick ×3 |
| 2.0–4.6 | dwell | chain breathes (y-drift) | — |
| 4.6–8.2 | the catch | title swap "THE CATCH"; search bar drops, types "yellow onions near me" (mask reveal, steps(22)) | type 5.6 |
| 8.2–8.6 | dead end | wall tick slams at the store edge, chain shakes, dashed path dims | thud |
| 8.6–11.0 | collapse | cards dim 60%, everything sinks | — |
| 11.0–13.9 | **THE FLIP** | sbar exits; "VISIBLESHELF FLIPS IT"; chain lifts + `rotationX` 0→180° (face swap at 90°); lands | whoosh 11.0 · subdrop 12.3 · impact 13.6 |
| 14.2–16.0 | new path | blue path draws shopper→PRODUCT→store; store border goes blue | sparkle 15.4 |
| 16.0–19.0 | dwell | product pulses, chain breathes | — |
| 19.0–21.0 | proof | 3 result cards cascade (onions/playset/sofa, each "→ carries its store") | paper ×3 |
| 21.0–24.4 | dwell | cascade drifts | — |
| 24.4–25.6 | out | chain + proof + title exit up | — |
| 25.6–27.0 | end card | logo, tagline, visibleshelf.com | chime 26.0 |
| 27.0–30 | hold | end card | — |

## The flip — mechanics

`.chain` = `preserve-3d` bar inside `#chainwrap` (`perspective:1600px`). Two faces: `#faceA` (old order, dashed path) and `#faceB` (new order, blue path, `rotationX(180)` + `autoAlpha:0` until mid-flip). Chain `rotationX` 0→180 over 2.6s (`power2.inOut`); at t=12.55 (~90°) faces swap `autoAlpha` — belt-and-suspenders over `backface-visibility:hidden`, because `om check` flags the hidden face's texts otherwise.

## Voice / honesty

- Code-built search bar and result cards — labeled surfaces, not Google screenshots (platform-skill honesty rule).
- No prices, no store names, no metrics — the paradigm is the story.
- Muted-readable: every beat carries text.

## Sound

`OM.music({ start: 0.37 })` — same convention as both platform films (track's first 30s straight, natural fade; `start` disables arrange — intended). 13 SFX hits, one per cut max.

## Render settings

- `om render . --blur 3` final → `out/visibleshelf-discovery-flip-vN.mp4`
- Gates: `om check` 0/0 (faces carry `data-layout-allow-occlusion`; `#smask` typed-reveal occluder flagged)
- `om qa`: end-card hold expected; other stills get micro-motion (drift/pulse)
