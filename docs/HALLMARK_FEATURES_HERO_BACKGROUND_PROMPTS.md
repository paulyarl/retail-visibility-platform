# Features Hero Background Illustrations — Prompt Plan

Companion to `HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md` (§4.7 screenshot
policy, §4.9 illustrative-flow gate). Covers the faint right-side linework field
for each `/features/*` settled hero while the real evidence artifacts are still
pending. These are **interim illustrative placeholders** — they explain the
system motif; they are not proof and are replaced or demoted once the §4.7 hero
artifacts land.

## 1. Geometry contract (all pages)

The hero is `min-h-[calc(100svh-11rem)]`, `bg-white`, copy in a `max-w-3xl`
column inside a `max-w-7xl` (1280px) centered container with `px-4 sm:px-6
lg:px-8` padding.

- **Artboard:** 1920 × 1200 px master, delivered as SVG (`viewBox="0 0 960 600"`),
  absolutely positioned, bleeding to the viewport's right edge, vertically
  centered in the hero.
- **Safe text zone:** the left ~60% of the 1280px container (≈ 768px) must stay
  free of linework so the h1, supporting line, spec table, and CTAs remain
  untouched. Illustration field starts ≥ 768px from container left with a
  ≥ 48px gutter before the first drawn element.
- **Internal padding:** any framed panel inside the illustration keeps ≥ 24px
  of empty space between its border and any interior mark.
- **Contrast ceiling:** linework at ≤ 12% ink opacity (or an equivalent faint
  token tint). Nothing may visually compete with `text-7xl` neutral-900 copy.
- **Below `lg`:** illustration hidden entirely (no cramped behind-text render);
  the hero is copy-only on mobile/tablet.
- **Commerce exception:** its hero already carries the "Choose Path" panel in a
  `lg:grid-cols-[1.15fr_0.85fr]` — a background field would collide with it.
  Commerce gets no background layer, or only a ≤ 8%-opacity corner motif in the
  upper-right.

## 2. Shared prompt base (prepend to every scene)

> Flat vector illustration, ink linework on white background, monochrome
> near-black linework at very light stroke weight (1.5px equivalent), Terrazzo
> print aesthetic — hard-edge geometry, square-corner panels, small spec-label
> rectangles containing abstract glyph marks only. No readable text, no words,
> no letters, no numbers, no brand logos, no fake UI screenshots. Composition
> weighted to the right two-thirds of the frame; the left third is nearly empty
> white space reserved for headline overlay. Subtle, low-contrast, airy,
> generous negative space. Style reference: architectural schematic /
> instruction-manual diagram. Not cartoon, not 3D, not painterly, no gradients,
> no shadows, no photorealism. 16:9, 1920×1200.

## 3. Per-page scene prompts

| Page | Scene |
|---|---|
| `/features/catalog` | Three parallel feed lines entering from the right edge — one from a small register glyph, one from a document/table glyph, one from a barcode — converging into a single ruled data-table grid of product rows |
| `/features/visibility` | One central product-record rectangle fanning out through four thin connector lines into a map pin, a stacked search-result row, a storefront frame, and a QR square |
| `/features/storefront` | A minimal storefront facade outline — awning stripes, door, display window — drawn over three stacked address-label boxes, each containing a ruled slug line |
| `/features/commerce` | *(background suppressed — Choose Path panel occupies the field; optional only)* a horizontal flow chain of four connected square panels: magnifier, reserve tag, payment card, pickup bell, joined by thin arrows at ≤ 8% opacity upper-right corner |
| `/features/multi-location` | One org node at top branching through thin orthogonal lines into three identical storefront nodes below, small inherit-arrow glyphs on each edge |
| `/why-visibleshelf` | A scattered field of dim, unconnected store nodes on the left resolving into a connected mesh on the right — sparse-to-connected transition |

## 4. Hallmark gate — every asset must pass before shipping

Each asset is accepted only if ALL of these hold:

1. **Diagram of a real system** — it maps to the page's actual narrative
   (ingestion, fan-out, addressing, action flow, propagation, network effect).
   It is not a drawn picture of an object or scene.
2. **No fabricated evidence** — no fake UI, no fake Google/Search/Maps results,
   no fake analytics numbers, no fake merchant imagery, no implied capability
   that does not exist.
3. **No readable text** — labels are abstract glyph marks. If a text-bearing
   diagram is ever approved, it must use Syne / Onest / JetBrains Mono and real
   copy, never generated pseudo-text.
4. **Semantically marked as a diagram** — `role="img"` (or enclosing `<figure>`
   + `<figcaption>`) with an `aria-label` naming it an illustrative flow.
   If it simplifies system behavior, caption it **"Illustrative flow"**.
5. **Pairing rule** — the section must also carry a real evidence link or live
   artifact (the hero CTAs already satisfy this: `/directory`, `/features#pricing`).
   Illustration explains; evidence proves; the link lets the visitor inspect.
6. **Final form is rebuilt, not raw** — generated output is a storyboard draft;
   the shipped asset is clean SVG / HTML / CSS in platform language: ink
   linework, hard-edge geometry, Terrazzo palette, square corners, restrained
   annotation. Raw generated raster is never a final asset class.
7. **Hallmark visual language** — Terrazzo direction: settled hero, slab nav,
   bento grid, colophon footer. No gradients, no rounded SaaS cards, no glossy
   or generic 3D AI styling, no emoji.
8. **Hero economy preserved** — headline ≤ 7 words, supporting sentence ≤ 12
   words, primary action visible at 1280×800 without scrolling. The background
   must not push the CTA below the fold or reduce its contrast.
9. **Replacement-ready** — markup treats the layer as a labeled placeholder
   slot (e.g. `data-artifact-slot="hero-catalog"`) so the §4.7 real-artifact
   proof pass can swap it without layout work.

## 5. Draft review status (2026-12-10)

All six scenes drafted as 1024×640 raster storyboards and reviewed.

| Page | Draft | Status |
|---|---|---|
| `/features/catalog` — feeds → product grid | done | approved |
| `/features/visibility` — record → pin / results / storefront / QR | done | approved |
| `/features/storefront` — facade + 3 address boxes | done | approved |
| `/features/commerce` — 4-panel flow, upper-right motif only | done | approved |
| `/features/multi-location` — org → 3 storefronts | done (clip fixed) | approved |
| `/why-visibleshelf` — sparse nodes → connected mesh | done (clip fixed) | approved |

Fixes applied during review: multi-location third storefront and
why-visibleshelf rightmost mesh column were half-clipped at the canvas edge —
both corrected to full-in-frame composition. Rule of thumb for edge treatment:
bleed a whole element or none — never half a glyph panel.

Outstanding for the rebuild pass: panels carry a slight corner radius — flatten
to true square corners in SVG. The enhanced set runs ~60% alpha / mid-gray
strokes; mount at ≤ 12% effective ink on the white hero and verify against the
`text-7xl` copy for contrast.

### Mounted 2026-12-10

Final SVGs (author: operator, from the approved drafts) shipped to
`apps/web/public/images/marketing/hero-art/` with `rx` corner radius stripped.
Each hero mounts its variant as a right-edge, full-height, `hidden lg:block`
`<img>` inside `data-artifact-slot="hero-<name>"`, `pointer-events-none`,
`relative` copy container layered above. Effective ink: main heroes 0.18,
commerce motif 0.13, why-visibleshelf tiered 0.08/0.15/0.18 — raised ~1.7×
from the first pass (0.08–0.11) after the live render read too faint at 1.5px
stroke weight. If it ever competes with copy, dial the opacity inside each SVG,
not the markup. Alt text names each an
illustrative flow per gate item 4. To swap in a real §4.7 artifact later,
replace the `<img>` at the slot — no layout change needed.

## 6. Production workflow

1. Storyboard the scene in text (done — §3).
2. Generate drafts with the §2 base + scene prompt.
3. Rebuild the approved draft as SVG in platform language; strip all text.
4. Mount at `lg+` only, behind the copy column, honoring the §1 safe zone.
5. Verify against the §4 checklist; capture evidence screenshot for
   `.hallmark/after/`.
