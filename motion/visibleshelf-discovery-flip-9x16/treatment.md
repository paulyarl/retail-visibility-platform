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

- `om render . --blur 3` final → `out/visibleshelf-discovery-flip-v8.mp4` (30.1s, 1920×1080)
- `om check`: 0 errors, 1 advisory — 6.93s frame differs ~9 grey levels between scrubbed and played playback (dotA repeat cycle boundary; om render replays the timeline so the mp4 is the played version — still verified visually)
- `om qa` (v8): only remaining still ≥1s is the end-card hold (permitted). "Reads as slides" advisory is the aggregate mean (0.46) vs a montage benchmark — this is a single-scene diagram narrative by design; every dwell carries micro-motion (marching dashes, traveler dots, card bob, lens wiggle, ambient blob drift, push-ins)

## Motion design (post-QA passes)

- Frame 0: cards slam in already visible (scale punch 1.3→1 + shake + white flash) — no fade-from-blank
- Ambient: `#blob1`/`#blob2` blurred fields drift across the whole film; dashed path marches continuously; cards bob on loop
- Story motion: gray shopper-dot makes repeated runs along the dead path, then bounces off the wall and dies; blue dot loops shopper→product→store in the new world
- Punch hits: white `#flash` pulses at the opening slam, wall slam, mid-flip face-swap, and end-card transition; snap-zoom "cuts" via `#chainwrap` scale jumps at 4.65s (in), 11.0s (whip-out), 19.0s (reset)
- Landing flash removed — its white wash tripped a low-contrast flag at the 13.77s sample
