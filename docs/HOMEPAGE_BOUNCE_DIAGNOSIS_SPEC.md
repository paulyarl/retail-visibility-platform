# Homepage Bounce Diagnosis & Fix Spec

> Status: **implemented 2027-01-01** — all §5 fix rows (P-1 excepted: it is a
> GA4 attribution task, not code) and §8 narrative rows N-1…N-17 landed across
> the seven passes recorded in §7. Remaining: §6 validation window
> (~2 weeks: bounce + `cta_click` share, diff-in-diff vs the untouched
> directory/city rows) and the deferred items (GA4 conversion events,
> tenant-owner internal-traffic filtering).
> §8 audits the top-to-bottom narrative against
> `docs/MERCHANT_VOICE_GUIDE.md`.
> Trigger: GA4 performance report Dec 1–28 2026 — `/` blends to ~40–47%
> bounce vs 4–14% on the directory/city surfaces it should be feeding.
> Companion surfaces: `merchant-comm pivot §11` (hero narrative — no doc path
> on file; referenced from `docs/LocalBiz/CLAIM_WORKFLOW_HALLMARK_REDESIGN_SPEC.md:488`),
> `docs/HOURS_DISPLAY_MANAGEMENT_PAINPOINT_SPEC.md` (hours thread),
> `docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md` (Terrazzo design
> contract — the hero's flat/paper restyle lives in
> `apps/web/src/app/vs-home-redesign.css` and is load-bearing; all fixes must
> preserve it).

## 1. Evidence

GA4 report, Dec 1–28 (268 active users, 261 new — **97% first-time**, so the
homepage is almost exclusively a cold audience):

| Page (title) | Views | Users | Bounce |
|---|---|---|---|
| `VisibleShelf - Local Retail Visibility Platform` | 294 | 45 | 38.3% |
| `VisibleShelf` (attribution unverified — see caveat) | 154 | 53 | 46.7% |
| Directory index | 121 | 22 | **14.3%** |
| `/features` | 76 | 11 | 12.0% |
| Indianapolis city page | 67 | 12 | **4.0%** |
| `Make your physical shelves visible` (variant page) | 65 | 12 | 10.0% |
| Tuingo storefront | 55 | **1** | 33.3% |

**Title attribution is unverified.** The homepage's SSR title is static from
`apps/web/src/app/(platform)/layout.tsx:10` (`VisibleShelf - Local Retail
Visibility Platform`) — nothing emits a bare `VisibleShelf` for `/`. Routes
*outside* the `(platform)` group that set no metadata inherit the root default
`title: "VisibleShelf"` (`apps/web/src/app/layout.tsx:62`), so the second row is
likely a mix of non-home routes. Split GA4 by pagePath × pageTitle before using
either row as the baseline. (`DynamicFavicon.tsx` also does
`document.title = platformName`, but the component is imported nowhere — dead
code, not the cause.)

Read: the surfaces that show *content* (directory index, `/features`, the city
page) retain 85–96% of sessions; the surface that shows *a pitch* (homepage)
retains ~55%. (No category page is in the table — the range is three rows, not
a class of surfaces.) This is a comprehension/escape problem, not an acquisition
problem — engagement time is 2m41s (+720%) sitewide, so people who *do* engage,
engage deeply.

GA4 caveat: a "bounce" is a non-engaged session (<10s, single pageview, no
key event). Every fix below targets one of those three outs: get a second
pageview, hold past 10s with real content, or (later) a conversion event.
`target="_blank"` CTAs keep the session across tabs, so clickers already
count as engaged — the true "saw nothing worth doing" rate is worse than the
blended number among non-clickers.

## 2. Current render order (signed-out `/`)

`apps/web/src/app/(platform)/page.tsx`, server-rendered:

1. `LandingHero` (`components/landing/LandingHero.tsx`) — min-height
   `min(860px, 100svh)` (overridden in `vs-home-redesign.css:51-57`),
   `ShelfShader` WebGL background, H1 + typed rotating suffix, subcopy,
   3 CTAs, trust strip, 2 rows of text links, scroll chevron.
2. `PlatformSummaryBand` — "Stocked shelves shouldn't be a secret" + 3 pillars.
3. `NarrativeSpineBand` — 6-stage auto-advancing rail, 8s/stage.
4. `ServiceLayerStrip` + `MerchantProofSection` + `ShelfAvailability`.
5. `PlatformHomeClient` — everything below is behind the Mantine mount gate:
   `min-h-[50vh]` "Loading…" spinner until hydration (`PlatformHomeClient.tsx:54-66`),
   then metrics cards → visitor quick actions → directory panel → claim band →
   `StorefrontDemoPanel` → post-demo CTA → `FeaturesShowcase` → why-motif →
   support band → partner band → `PublicFooter`.

Note: the hero has a second mount path — when the server cannot tell the
session is stale, `PlatformHomeClient` renders `LandingHero` again with
`ssr: false` (`:32-35,290`). Any hero fix applies there too, but P0-a's SSR
benefit does not.

## 3. Diagnosed bounce drivers (ranked)

### D1 — The hero withholds the message at t=0 (highest confidence)

`LandingHero.tsx:25-96`: `animatedSuffix` initializes to `""`; the typing
loop waits 600ms then types at 70ms/char. "Claim your free listing." is fully
visible at ~2.3s; the rotation's payoff lines arrive much later ("Connect your
inventory." completes ~6.8s; "Put your products on the map." ~11.7s by the
code's own timings: 600 + 24·70 + 1400 + 24·40 + 500 + 23·70 + 1400 + 23·40 +
500 + 30·70). A cold visitor's go/no-go decision is inside that window — the
first paint shows an H1, an eyebrow, and a blinking cursor. The single most
concrete fact of the pitch ("we already built a listing for your store — claim
it free") exists only as mid-size body copy.

### D2 — The fold ends at the hero

`min(860px, 100svh)` + `vs-hero-content` `padding-top: 9rem` means a laptop
below ~860px viewport height sees *only* hero (at ≥860px the cap already peeks
~40px). The scroll chevron is the sole signal that content exists below.
Everything with proof value (stats, directory panel, demo triptych, tiers)
requires a scroll the page never advertises visually.

### D3 — No shopper escape above the fold

The hero is 100% merchant copy ("your register", "claim your listing").
Directory/city/category pages — the surfaces retaining at 85–96% — funnel
logo/home clicks back to `/`, where a shopper finds nothing for them except
"Browse the directory" as a 12px text link in row two (`LandingHero.tsx:225`).
Wrong-audience sessions have no visible next step → bounce.

### D4 — Hero weight on the decision critical path

`ShelfShader.tsx` mounts a Three.js pipeline synchronously in `useEffect`:
WebGLRenderer + EffectComposer + UnrealBloomPass + ShaderPass film grain +
gsap ticker, ~230 instanced product bars, DPR-capped but real. Init runs at
hydration — exactly when INP is measured and the visitor is deciding.
`prefers-reduced-motion` is honored by the typing (`LandingHero.tsx:35`) but
**not** the shader; no `Save-Data`/`hardwareConcurrency` gate. On a mid-range
phone (most local-search traffic) this is measurable first-interaction jank
for zero first-glance information — the shader carries no message, and the CSS
paints it at `opacity: .14; filter: grayscale(1)` (`vs-home-redesign.css:58-61`,
canvas at `opacity: .8`) — roughly 11% visible. Also: `three` is statically
imported (`ShelfShader.tsx:4-9` → `LandingHero` → `page.tsx`), so the library
is in the initial JS for `/` regardless of when `init()` runs.

**Found during P2-a (2027-01-01): the shader renders nothing today.** The
`ShelfShader` root div carries inline `position: relative; width: 100%;
height: 100%` which overrides the caller's `absolute inset-0` class; its
parent `<section>` is `height: auto !important` under the Terrazzo CSS
(`vs-home-redesign.css:53`), so `height: 100%` resolves to **0px** and the
canvas is created at `808×0`. Pre-existing since the restyle (the inline
`height: 100vh` on the section is overridden by the CSS). So the shader's real
visibility is 0%, not 11% — the only cost is the JS init + the gsap rAF ticker
rendering into a zero-height target. P2-a's deferral is therefore purely an
INP/CPU win; whether to (a) fix the wrapper so the intended 14% texture shows,
or (b) drop WebGL entirely, is an open product call (see §7.6).

### D5 — Claim is not the visual primary

The funnel's money action (seed → claim → connect) is `Claim your free
listing`, styled identical to `See a live storefront` — both ghost secondaries
under `Create free account`. For the 97%-new cold audience arriving from
seeded listings/outreach, "find my store" is the matching intent; the page
asks for account creation first. The CSS paints signup blue-filled and the
other two as plates (`vs-home-redesign.css:112-120`), and keys all of it on
`href` — so a weight swap means re-keying those selectors, not just
reordering JSX.

### D6 — The mount-gate dead zone

A fast scroller past the summary band hits `min-h-[50vh] bg-neutral-50` +
"Loading…" until `mounted` resolves (`PlatformHomeClient.tsx:54-66`). The
stats fetch does **not** gate the render — `Home` mounts immediately with
zeroed stats and backfills (the visible artifact is a brief "0" flash on the
metrics, not the spinner). The spinner is visible for the whole JS
download + hydration window, and the 50vh placeholder is a hard dead zone in
the scroll path. (The comment at `:55-57` sizes it at 50vh to *limit* the
footer jump — a shorter placeholder makes that jump larger, not the same.)

### D7 — `target="_blank"` on every CTA

All three hero CTAs (`LandingHero.tsx:158,176,194`) and most body CTAs open
new tabs. It does not inflate GA4 bounce (same session), but it breaks
back-button recovery, and on mobile each tap spawns a tab the user must
manage. Journey continuity fix, lowest priority.

## 4. Measurement caveats (read before trusting the delta)

- **Attribute the title rows first.** Split GA4 by pagePath × pageTitle: the
  `VisibleShelf` row is not proven to be `/` (see §1). The baseline for the
  homepage is the `VisibleShelf - Local Retail Visibility Platform` row until
  that is settled; do not blend the two rows into one number yet.
- **`cta_click` is hero-only, not "every CTA".** `trackPublicEvent('cta_click')`
  fires on the 3 hero CTAs plus `/features/hours` and the pricing anchor;
  `PlatformHomeClient.tsx` contains zero `trackPublicEvent` calls — body CTAs
  use `trackBehaviorClient` only (`:1054,1072,1117`), and `Browse the
  directory` (`LandingHero.tsx:225`) has no tracking at all. P1-b therefore
  needs a new `cta_click` label (`browse_directory`), and P0-b/P1-b need
  distinct labels so the claim share is not contaminated by browse clicks
  (`claim_free_listing` currently fires on a click to `/directory`).
- `?utm_content=` is on the hero signup CTA (`utm_content=hero`) and the body
  signup CTAs (`start_free`, `claim_band`, `postdemo`), not on `/directory`
  links.
- **Sample size.** The homepage evidence is ~98 users (45+53, possibly
  overlapping) for one month, and December is seasonally atypical for retail.
  Two post-ship weeks is ~50 users — a bounce delta there is inside noise.
  Use the untouched directory index and Indianapolis rows as a control for a
  difference-in-differences read, and treat `cta_click` share (per-user,
  larger signal) as the primary metric.
- `SITE_HERO` change detection in GA will be confounded by the +61%/mo growth
  curve; compare *bounce rate and CTA click share*, not raw volumes.

## 5. Proposed fix set (gated — nothing implemented)

| # | Change | File | Effort | Targets |
|---|---|---|---|---|
| P-1 | Attribute the `VisibleShelf` title row by pagePath × pageTitle in GA4 and restate the blended baseline (no code) | GA4 Explore | XS | evidence |
| P0-a | Render `CAPABILITIES[0]` fully at first paint (init `animatedSuffix` to it; start the ref at `charIndex = length`, `deleting = true`, drop the 600ms delay) — message complete at t=0, rotation intact, SSR includes the line, hydration-deterministic initial state | `LandingHero.tsx:25-31,34-96` | S | D1 |
| P0-b | Re-rank CTAs: `Claim your free listing` becomes the visual primary; `Create free account` secondary. Needs a destination distinct from the browse link (P1-b) and a distinct `cta_click` label; CSS is `href`-keyed (`vs-home-redesign.css:104-120`) so the weight swap is a selector re-key, not just JSX order | `LandingHero.tsx:155-210` + `vs-home-redesign.css:104-126` | S | D5 |
| P1-a | Peek the next band: hero `min-height` → `min(720px, calc(100svh - 6rem))` under a `@media (max-height: 1000px) and (min-width: 768px)` compaction block (h1 24ch / 2.75rem, hero padding 3rem/1.5rem, tighter CTA + trust margins), summary band `padding-top` 6rem → 2.5rem. **Landed 2027-01-01** — measured hero 691px → at 800px viewport the band heading shows 56px; at 768px 37px. | `vs-home-redesign.css:52,123,251,260-279,307` | S | D2 |
| P1-b | Shopper escape: **reshaped 2027-01-01** — not a fourth plate. `See a live storefront` + `Browse the directory` moved out of the CTA row into a "Just looking?" escape line under the two merchant plates (own `cta_click` labels `see_live_storefront`, `browse_directory`; browse removed from the link row so it appears once). Claim band trimmed to 2 buttons (third "See features & pricing" removed — packages own pricing) | `LandingHero.tsx:158-246`, `PlatformHomeClient.tsx:1050-1090` | S | D3 |
| P2-a | Defer shader init to `requestIdleCallback` (fallback `setTimeout 1500`) **and** dynamic-import `three` inside it so the chunk splits; honor `prefers-reduced-motion` + `navigator.connection?.saveData` by skipping WebGL entirely; skip init when the container is zero-area. **Landed 2027-01-01** — value imports replaced by `import type` + `import("three")`/addons/`gsap` inside the idle callback; teardown ref held across the async gap; zero-area guard (`ShelfShader.tsx:41`). Shader currently renders 0px tall (see D4 note) so the win is CPU/INP + a split chunk. | `ShelfShader.tsx` | M | D4 |
| P2-b | Replace the 50vh spinner with a compact static skeleton (~16vh) — accepts a larger hydration jump than the 50vh placeholder; alternative: keep 50vh and drop the spinner + label. **Landed 2027-01-01** — 16vh static skeleton (3 neutral blocks, `role="status" aria-label="Loading"`), spinner + "Loading..." removed (also clears the motion-reduce spinner FAIL). | `PlatformHomeClient.tsx:54-68` | S | D6 |
| P3-a | Drop `target="_blank"` on `/directory`, `/features`, `/auth/*` same-site CTAs; keep it only for true external origins (`place-shelf.visibleshelf.com`, `placeshelf.store`). The live-storefront CTA is the absolute apex `https://visibleshelf.com/tenant/tid-25we5qgj` — the hero CSS was already re-keyed to `data-vs-cta` in P0-b, so the href stays absolute and only `target` is dropped. **Landed 2027-01-01** — hero: claim/signup/storefront/browse stay in-tab, the two external three-door links keep `_blank`; body: all nine same-site `_blank`s removed (quick grid, directory panel, claim band, post-demo, sign-in); demo panel: `external` flag per door (platform door in-tab, subdomain/domain in new tab), "See a live storefront" in-tab. | `LandingHero.tsx`, `PlatformHomeClient.tsx`, `StorefrontDemoPanel.tsx` | S | D7 |

Deferred items — **landed 2027-01-01** (see §7.12): GA4 conversion events
(`sign_up` + the three existing claim/lead emitters unified on a queue-and-
flush beacon) and tenant-owner internal-traffic filtering (persistent
`vs_ga_internal` operator flag → `send_page_view:false`). Still GA-admin
side, not code: mark `sign_up` / `claim_completed` /
`claim_request_submitted` / `lead_form_submitted` as key events. New
`cta_click` labels for P0-b/P1-b are in scope — they are the only way §6 can
read the change.

**Sequencing.** P0-a → P1-a → P0-b + P1-b together → P2-a/P2-b → P3-a. P0-b,
P1-b and P3-a all touch the same `href`-keyed block (`vs-home-redesign.css:104-142`),
so each must land with its selector change in one commit; the stylesheet is
load-bearing (header comment) — revert JSX and CSS together.

**Acceptance (tests).** Extend `apps/web/src/components/landing/LandingHero.test.ts`
(already renders the hero with `renderToStaticMarkup`, `:13-25`): SSR HTML
contains `CAPABILITIES[0]` as the suffix; CTA order puts the claim CTA before
signup; the browse CTA exists with its label; no `target="_blank"` on same-site
hrefs. Run `cd apps/web && npx vitest run src/components/landing/LandingHero.test.ts`.

## 6. Validation plan

1. Run P-1 first (title attribution) — it decides what the baseline number is.
2. Ship P0+P1 behind nothing (they're copy/CSS weight, not behavior).
3. Week-over-week **and** difference-in-differences against the untouched
   directory index / Indianapolis rows: `/` bounce (attributed row only),
   `cta_click` share by `label` (`claim_free_listing` vs `browse_directory` vs
   `create_free_account`), engaged-session rate, scroll depth if available.
4. P2-a/P2-b need a performance signal — INP/LCP/CLS from CrUX or RUM; bounce
   alone cannot verify a shader deferral.
5. Success = `/` bounce under ~30% with claim click share ≥ account click
   share and above browse share — no claim on causation until two full weeks,
   and with n≈98 users/month treat the `cta_click` share as the primary read
   while the bounce threshold accumulates over a longer window.

## 7. Open decisions — resolved (2027-01-01)

All four answered in favour of the recommended option:

1. **CTA order + destinations — claim primary, own destination.**
   `Claim your free listing` is the hero's visual primary and points at
   `/directory?claim=unclaimed` — the directory's existing claim filter
   (`apps/api/src/routes/directory-mv.ts:196`, `org_standing_mode =
   'directory_seed'`), distinct from the `/directory` browse index. Browse and
   the live storefront become the hero's escape line in P1-b (amended below:
   not a fourth plate). `Create free account` becomes the secondary
   `Start free — no card` (label kept: `create_free_account`).
2. **Hero height — peek and cut the band padding.** P1-a lands both halves:
   hero `min-height` → `calc(100svh - 6rem)` (or 800px cap) **and** the summary
   band's `padding-top: 6rem` → ~2.5rem, so the peek shows the heading.
3. **Shader — defer and split the chunk.** P2-a: `requestIdleCallback` init
   (fallback 1500ms) + dynamic `import("three")` inside it; skip WebGL on
   `prefers-reduced-motion` / `saveData`.
4. **First pass — copy batch first** (§9.3 step 1), landed 2027-01-01:

   | Row | Files |
   |---|---|
   | P0-a | `LandingHero.tsx` — suffix starts at `CAPABILITIES[0]`, ref starts at `charIndex = length`, `deleting = true`, first hold = `pauseAtEnd` (1400ms) then deletes |
   | P0-b | `LandingHero.tsx` CTA order + `data-vs-cta="primary|secondary"`; `vs-home-redesign.css:104-141` re-keyed from `href` to `data-vs-cta` (no other stylesheet keyed on those hrefs) |
   | N-2 | `LandingHero.tsx` rotation line 2, `PlatformSummaryBand.tsx`, `NarrativeSpineBand.tsx` stage 3, `PlatformHomeClient.tsx` claim band — all read `TIER_PRICING.discovery` (no `$` literals) |
   | N-3 | hero subcopy, spine stage 4, quick-grid map line, claim band, "Start today" subhead: free = listing/page/web address; "storefront" kept for Get Seen+ |
   | N-4 | "Get Found is free, no card" in hero subcopy + summary band + "Start today" + claim band; hero CTA `Start free — no card` |
   | N-14 | "Create Free Account" ×2 → sentence case; "Browse the Directory" → sentence case; metrics label `Active Retailers` → `Shops on VisibleShelf` |
   | J17 | `AppShell.tsx` chrome actions `Login`/`Sign Up` → `Sign In`/`Start free`; `banned-phrases.test.ts` scope += `components/PublicChromeHeader.tsx`, `components/app-shell/AppShell.tsx` |

   Also fixed a pre-existing banned-phrase hit (`entrySections.tsx:501`
   comment said "claim-unlock") that was failing the contract test before this
   pass. Tests updated: `LandingHero.test.ts` (new assertions for the suffix,
   Get Found naming, claim-primary order, `data-vs-cta` counts).
   Verified: `pnpm checkweb` clean; the 7 affected vitest files pass (30 tests);
   live `/` render confirms claim primary blue, two plate secondaries,
   first-paint suffix, `$29/mo` interpolation, `Shops on VisibleShelf` metric
   label. Hallmark sloplint (static, page scope): `LandingHero.tsx` has one
   FAIL 19 (dash in the `Start free — no card` CTA — waived: it is the voice
   guide §6 CTA verbatim) and one WARN 58 (hero paragraph 41 words,
   pre-existing); `PlatformHomeClient.tsx` findings are all pre-existing
   (dash :818, focus-visible, motion-reduce spinner — the latter two go away
   with P2-b). The render tier could not launch Edge here, so the visual check
   ran through the browser preview instead (hero screenshot + computed
   styles). Next: P1-a + P1-b (N-6) per §9.3.

5. **Second pass — P1-a + P1-b (N-6 hero half), landed 2027-01-01.**
   The user asked whether the CTA cluster was the optimal flow; it was not.
   Amended shape — **one CTA per beat, two plates max in the hero**:

   - **Hero**: two plates only — `Claim your free listing` (primary blue) and
     `Start free — no card` (secondary). Proof and shopper escapes move to a
     quiet "Just looking?" line under them (`See a live storefront`,
     `Browse the directory`), keeping D3/D7 escapes above the fold without
     competing with the merchant actions. The fourth-plate idea from P1-b was
     dropped; browse is removed from the link row so it appears once.
   - **Claim band** (before the demo): trimmed from 3 buttons to 2
     (claim + create account). `See features & pricing` removed — pricing
     belongs to the packages beat right after the demo.
   - **Body beats stay as-is for now**: directory panel → shopper browse;
     claim band → merchant claim; demo → its own doors + post-demo close;
     packages → picker. The remaining re-balance (inline next step after the
     spine, partner band to the footer) is N-15 / N-10 in the structural pass.
   - **P1-a**: compaction media block for laptop heights (see §5 row) — hero
     content measured 691px; at 800px viewport the summary heading shows 56px,
     at 768px 37px. Tall viewports keep the 14ch stacked headline.
   - Verified: `pnpm checkweb` clean; 7 affected vitest files / 31 tests pass
     (`LandingHero.test.ts` now asserts 1 primary + 1 secondary plate, the
     escape line, and browse/see-storefront once each); browser preview
     confirms the compacted hero, escape line, and two-plate CTA row.

6. **Third pass — P2-a + P2-b, landed 2027-01-01.**

   - **P2-a** (`ShelfShader.tsx`): all value imports (`three`, the four
     postprocessing addons, `gsap`) replaced with `import type` aliases plus
     dynamic `import()` inside a `requestIdleCallback` (fallback `setTimeout
     1500`); the effect's teardown is held across the async gap and cancelled
     cleanly on unmount; `prefers-reduced-motion` and
     `navigator.connection.saveData` skip WebGL entirely; a zero-area guard
     skips init when the container has no size. Verified in the browser: the
     canvas no longer mounts at all because of the zero-area guard — the
     shader is 0px tall under the Terrazzo CSS (see the D4 note).
   - **P2-b** (`PlatformHomeClient.tsx`): 50vh spinner replaced with a 16vh
     static skeleton (three neutral blocks, `role="status"`); spinner and
     "Loading..." removed. SSR HTML now carries the skeleton instead of
     `animate-spin` (sloplint's motion-reduce spinner FAIL is gone from this
     file).
   - Verified: `pnpm checkweb` clean; full web suite 1103 passed with the two
     pre-existing failures (features/hours page copy, `CommerceModelSections`)
     unchanged; browser preview shows the compacted hero, two plates, escape
     line, no skeleton after mount.
   - **Resolved 2027-01-01 — drop WebGL from the hero.** The shader renders
     0px tall (D4 note), so the deferred init was a no-op on the visible page.
     Chosen: remove `ShelfShader` from `LandingHero` and delete the component
     (`apps/web/src/components/landing/ShelfShader.tsx`); the hero stays flat
     paper — no three.js chunk, no idle callback. CSS: the shader's
     `> div:first-child { opacity: .14; filter: grayscale }` rule is removed
     and the paper-gradient rule now targets the overlay (the new first
     child). Verified: `pnpm checkweb` clean; 3 affected test files / 12 tests
     pass; live DOM has no canvas and the hero is 691px. Note: the long-running
     local dev server (~84h uptime) served a stale CSS chunk for this last
     edit — restart `pnpm dev` for local visual confirmation; a production
     build compiles the stylesheet fresh.

7. **Fourth pass — P3-a, landed 2027-01-01.**
   - Same-site CTAs no longer open new tabs: hero claim/signup/storefront/
     browse, and the nine body `_blank`s in `PlatformHomeClient.tsx` (quick
     grid, directory panel, claim band, post-demo close, sign-in links).
   - `StorefrontDemoPanel`: doors carry an `external` flag — the platform door
     (`visibleshelf.com/tenant/...`) stays in-tab; the subdomain
     (`place-shelf.visibleshelf.com`) and custom-domain (`placeshelf.store`)
     doors keep `_blank`; the panel's "See a live storefront" is in-tab.
   - Hero three-door row keeps `_blank` on the two external origins only.
   - Verified: live DOM — hero `a[target="_blank"]` is exactly the two external
     links; page-wide `_blank` is those ×2 plus the footer's social links; both
     hero plates render with no `target`. Tests: `LandingHero.test.ts` adds the
     `_blank`-scope assertion (6 files / 30 tests pass); `pnpm checkweb` clean.
   - §9.3 steps 1–3 are now done; remaining is step 4 (structural narrative
     rows N-1, N-6, N-10, N-15) and step 5 (N-11, N-16).

8. **Fifth pass — structural rows N-1, N-6, N-10, N-11, N-15, N-16, landed
   2027-01-01.**

   - **N-1** — visitor quick grid: the "Why retailers choose us" card (the 4th
     telling of claim → connect → map) is cut; "Start today" is the single
     card, full width (`.vs-quick-grid--single`). The grid stays two-up for
     signed-in users.
   - **N-6** — the directory panel is the merchant's claim beat: paragraph now
     carries Get Found + Get Nearby ($29/mo) + the "Not listed yet?" branch,
     CTAs are `Claim your free listing` (primary, `/directory?claim=unclaimed`,
     `cta_click` label `claim_free_listing`) + `Create free account`
     (`utm_content=directory_panel`), and the shopper door is a labelled line
     beneath ("Just shopping? Browse the directory or Browse Places"). The
     claim band that used to follow the panel is removed (it repeated the
     panel's paragraph and CTAs); the `.vs-directory-panel a[href="/place"]`
     plate CSS and the panel's white-label rule were adjusted for the new
     outline button.
   - **N-15** — `NarrativeSpineBand` ends with one inline next step: "Claim
     your free listing (free, no card)" → `/directory?claim=unclaimed`, label
     `claim_free_listing` so the claim share aggregates hero + spine + panel.
   - **N-10** — the partner band is removed from `<main>`; `PublicFooter` gains
     a compact partner line ("Run stores for clients? Partner program: one
     portal for your whole book · Wholesale pricing") above the legal row. The
     homepage no longer ends on an agency pitch.
   - **N-11** — `storefrontsLive` no longer falls back to
     `Math.floor(tenants * 0.5)`; the signed-in card shows "Live" instead of a
     count when the API omits it.
   - **N-16** — new `apps/web/src/lib/demo-tenant.ts` (`DEMO_TENANT_ID`,
     `DEMO_STOREFRONT_PATH`, `DEMO_STOREFRONT_URL`); used by `LandingHero`,
     `StorefrontDemoPanel`, `AppShell` and `PublicChromeHeader`'s default nav.
     Platform settings have no demo-tenant field, so a settings-backed value
     would need a settings API change — the constant is the single source
     until then.
   - Verified: `pnpm checkweb` clean; full web suite 1104 passed with the two
     pre-existing failures (features/hours, `CommerceModelSections`)
     unchanged; browser preview confirms the single "Start today" card, no
     claim band, panel claim + account plates (outline label fixed to ink) and
     shopper line, the spine's inline claim link, no partner band in main, the
     footer partner line, and `Get Nearby ($29/mo)` in the panel paragraph.

9. **Sixth pass — gap rows N-5, N-7, N-8, N-9, N-13 (N-12 resolved by N-1),
   landed 2027-01-01.**

   - **N-5** — one canonical triple and label set in the hero three-doors row
     and the demo panel: `on VisibleShelf` (`visibleshelf.com/tenant/...`),
     `at its Visible Shelf address` (subdomain), `on its own domain`
     (`placeshelf.store`); the hero row now says "One demo store, three
     addresses" (it is the demo shop, not the visitor's). The mislabeled
     "in the directory" link (which opened the tenant route) is dropped — the
     demo tenant has no known directory-listing slug to link to. Demo hints:
     `visibleshelf.com/your-store`, `like yourstore.com`.
   - **N-7** — voice sweep of the J7 table:
     - `FeaturesShowcase`: "A package for every business" / "Pick the package
       that fits your business model, not the other way around" (grid),
       "See what each package does" (tabs), "See VisibleShelf in action" /
       "How local shops turn a listing into a sale" (video-hero).
     - `PlatformHomeClient`: "Questions about your listing? Send us a note. No
       account needed…", "Contact our team"; motif "How it fits together" /
       "Your listing, your products, and your storefront start to point at the
       same place" (arrow removed).
     - `ShelfAvailability`: H2 "Open, closing soon, or closed: shown before a
       shopper clicks"; paragraph "One schedule, set once in your timezone and
       shown on your cards and storefront: business status becomes shelf
       status…". `ShelfAvailability.test.ts` and `hours-page.test.ts` updated
       to the new heading.
     - `ServiceLayerStrip`: layer names → "Your listing", "Your products",
       "Google reviews", "Selling", "Multiple locations"; heading "What you
       get, piece by piece".
     - `StorefrontDemoPanel`: "A real shop on Get Scale: every tool on
       display." (no "tenant"/"capability module"); hint without `/tenant/`.
   - **N-8** — `MerchantProofSection` no longer returns null when the proof
     table is empty: it renders "See a real store" with a one-line honest
     note and a "See a live storefront" link to the demo storefront (tracked).
     The proof beat is now guaranteed; the fetch still swaps in real rows when
     published.
   - **N-9** — `ServiceLayerStrip` reads `PACKAGE_SLOT_COUNTS.found` for the
     free slot count (no hardcoded 5); the homepage no longer states the slot
     count or price as a literal (hero/summary say "Get Found is free, no
     card" and `TIER_PRICING.discovery`).
   - **N-13** — the demo says which package it is (Get Scale); the post-demo
     close names the ladder: "Get Found starts free with your listing; Get
     Seen adds the designed storefront; Get Scale is everything in the demo."
   - Verified: `pnpm checkweb` clean; 8 affected test files / 33 tests pass;
     full web suite re-run; browser preview confirms the proof fallback band,
     the new hours H2, strip heading + "Your listing"/"Google reviews", demo
     line and close, the three-doors triple, and no "platform"/"Help Desk"
     copy left. Remaining sloplint findings on these files are pre-existing
     (dash in the guide-verbatim `Start free — no card`, focus-visible in
     Mantine-driven files, `transition-all` in the spine, palette-token
     warnings).

10. **Seventh pass — the claimable-listing count (J18), landed 2027-01-01;
    placement corrected.**

    **Pitch ladder (the correction):** the top of the pitch is the platform
    presenting itself as a *retail visibility operating system — the visible
    retail shelf*. The seeds are *selected markets showcasing the visibility
    capabilities*, and population members are *invited to claim and manage
    their visibility for free*. The claimable population matters, but it is
    part of the ladder (the invitation rung), not the lead.

    The home showed 9 shops / 506 products / 56 avg and said nothing about the
    seeded population. Fix — surfaced in the ladder, not the hero:
    - **API** (`apps/api/src/routes/public-catalog.ts` `/platform/stats`):
      `claimableListings` = `COUNT(DISTINCT dll.tenant_id)` over
      `directory_listings_list` joined to `tenants` with
      `org_standing_mode = 'directory_seed'` — the exact population the
      directory's `claim=unclaimed` filter returns, so the number and the claim
      CTA agree. Also replaced the fabricated `storefrontsLive` (50% of tenants)
      in this route with a real count (`tenants` with ≥1 item) — N-11 had only
      fixed the client fallback, so the API was still serving the estimate.
    - **Web**: `PlatformPublicService.PlatformStats` gains
      `claimableListings(Formatted)`. The count appears where the invitation
      lives:
      - directory panel (claim beat): "…so your store may already be listed.
        N listings are already built from public records in the markets we
        cover, ready to claim. Claiming is free on Get Found…"
      - metrics band: a "Listings ready to claim" card ("built from public
        records in the markets we cover") replacing the weak "Avg. products
        per shop" card when the count is available.
    - The hero trust strip stays `businessCount`-only ("N shops on
      VisibleShelf"); the claimable count was briefly placed there and removed
      — it is not the top of the pitch.
    - Vocabulary: "listings … ready to claim" — never "seeds"/"unclaimed" in
      merchant copy; the count is cached with the stats response (SSR
      `revalidate: 300`) so it refreshes as markets deploy.
    - Verified: `pnpm checkapi` + `pnpm checkweb` clean; `LandingHero.test.ts`
      passes without the hero count assertion; `storefrontsLive` /
      `claimableListings` are live-API numbers — not visible in the local dev
      server while its API is unreachable.

11. **System line (2027-01-01).** Asked "which part of the copy is the retail
    visibility operating system?" the answer was: the visible-shelf half is
    stated (hero eyebrow/H1, summary H2, spine stage 4, hours "shelf status"),
    the operating-system half was only structural (spine loop, strip modules,
    hours state layer) with the closest verbal line in the footer. Added one
    sentence to `PlatformSummaryBand` between the claim/connect paragraph and
    the pillars: "One place to run it all: your listing, your products, your
    hours, your storefront, and your checkout." Verified: SSR HTML contains the
    line; `pnpm checkweb` clean; sloplint adds no new findings (existing
    colour-literal/palette warnings only); banned-phrases + LandingHero tests
    pass (10 tests).

12. **Conversion beacon + internal-traffic filter, landed 2027-01-01.**

    The two deferred items, one mechanism each:

    - **`sign_up` key event.** `/onboarding` is a GA-skipped surface and
      `markSurfaceScope` disables GA on the authenticated completion call
      itself, so a live `gtag('event')` could never reach the property.
      `lib/analytics.ts` gains `emitConversionEvent` (fires live when
      `window.__vs_ga_live` is set and `ga-disable` is absent, else appends
      to `localStorage.vs_pending_ga_events`) and `queueGaEvent`;
      `GtagScript`'s init drains the queue right after `gtag('config')`.
      `(platform)/onboarding` queues `sign_up` on `completeOnboarding`
      success with `method: 'auth0'` + `tenant_created` / `partner_signup` /
      `lane` / `package_key` / `tier` / `utm_content` params from phase-1
      state. The event lands on the next tracked page load in the same
      browser — same `_ga` client, so first-touch attribution holds; the
      session carrying it may be a later visit (sessions dimension caveat).
    - **Existing emitters unified.** `claim_completed`
      (`DirectoryClaimClient`), `claim_request_submitted`
      (`VerifyClaimClient`), `lead_form_submitted` (`ContactPageClient`)
      were raw `window.gtag` calls that silently dropped when `ga-disable`
      was set (e.g. a signed-in owner claiming their listing). All three
      now go through `emitConversionEvent` — live on tracked pages, queued
      for signed-in operators.
    - **Tenant-owner internal filtering.** `markSurfaceScope` now also
      stamps `vs_ga_internal` (timestamp) in localStorage — the per-load
      `ga-disable` already existed; this makes it survive navigation.
      `GtagScript` reads the flag (90-day TTL, refreshed by every scoped
      request) and configures flagged browsers with
      `send_page_view: false` — operator browsing of public surfaces emits
      no page_views, but the conversion drain still runs so a completed
      `sign_up`/claim is not lost. This targets the Tuingo anomaly
      (55 views / 1 user = owner checking their own storefront). Known
      edge: a shared browser flags everyone on it until the TTL lapses —
      acceptable, documented.
    - **GA-admin actions still required** (cannot be done in code): mark
      `sign_up`, `claim_completed`, `claim_request_submitted`,
      `lead_form_submitted` as key events. No internal-traffic data filter
      is needed — suppression is code-side; do NOT activate the GA data
      filter or it would drop flagged operators' queued `sign_up` events.
      Paid-tier purchases remain unmeasured in GA4 by design — Stripe
      webhooks are the revenue source of truth; measuring them needs the
      Measurement Protocol (`GA_API_SECRET`), out of scope.
    - Verified: `pnpm checkweb` clean; 13 new tests pass (24 total across
      `analytics.test.ts` queue/live/disabled paths, `ga-scope.test.ts`
      flag stamping + TTL constant, `GtagScript.test.ts` init-script
      contract — flag key, `send_page_view:false`, drain ordering); full web
      suite 1108 passed with the same two pre-existing failures
      (features/hours copy, `CommerceModelSections`) unchanged.

## 8. Narrative journey gaps (top-to-bottom vs `MERCHANT_VOICE_GUIDE.md`)

The page is built as a journey — hero → summary → six-stage spine → layers →
proof → hours → directory → claim → demo → packages → close — but read top to
bottom it re-tells the same story five times, presents a paid step as free,
and closes on the wrong persona. Audit of the signed-out order against the
voice guide §4 (vocabulary), §5 (patterns), §6 (marketing pages) and §7
(package ladder). Nothing here is implemented; these are gaps in the spec's
current scope, not in the P0–P3 set.

**Pitch ladder (recorded 2027-01-01, after the claimable-count correction).**
The top of the pitch is the platform presenting itself as a **retail
visibility operating system — the visible retail shelf**. The seeds are
**selected markets showcasing the visibility capabilities**. Population
members are **invited to claim and manage their visibility for free**. The
claimable-listing count is important but belongs to that invitation rung of
the ladder (directory claim beat + metrics band), never the hero lead.

**Decision (2027-01-01):** keep the outcome-led hero ("Your shelf, made
visible." / "Your shelves, visible where neighbors search") — the visible
retail shelf in merchant outcome terms (voice guide §6: headline = outcome +
proof; "operating system" is positioning, not merchant copy). The system
breadth is carried by the six-stage spine and the "What you get, piece by
piece" strip, not by naming the OS at the top.

**System line added (2027-01-01, §7.11):** the "operating system" half was
structural only (loop = spine, modules = strip) with no verbal "one place"
claim above the footer. `PlatformSummaryBand` now states it after the
claim/connect paragraph, before the three pillars: **"One place to run it all:
your listing, your products, your hours, your storefront, and your
checkout."** — merchant words, no "operating system", hero untouched.

### J1 — The story restarts five times before the first proof point

Same claim → connect → map arc told in five vocabularies, each starting over:

1. Hero rotation + subcopy (`LandingHero.tsx:15-20,144-148`)
2. Summary band (`PlatformSummaryBand.tsx:31-43`)
3. Spine: Found → Claimed → Connected → Visible → Chosen → Measured
   (`NarrativeSpineBand.tsx:39-80`)
4. ServiceLayerStrip "What you get, layer by layer" (`ServiceLayerStrip.tsx:190-194`)
5. Quick grid "Why retailers choose us" (`PlatformHomeClient.tsx:804-856`)
   and the claim band "Make your page yours — then connect your inventory"
   (`:1043-1047`)

No band acknowledges the previous one or says where the reader is; the guide's
§5 Helpfulness ("every sentence answers 'what do I do next?'") is not met by
a restart. Fix: one spine (the six stages), every other band either advances a
stage or is cut — the quick-grid list is the most redundant.

### J2 — Step 2 of the story is a paid step presented as free (honesty gap)

"Connect your inventory" is told as the natural free next step in the hero
(`LandingHero.tsx:17`), summary band (`PlatformSummaryBand.tsx:37-42`), spine
stage 3 (`NarrativeSpineBand.tsx:53-57`), quick grid (`PlatformHomeClient.tsx:827-829`)
and claim band (`:1046`). The ladder puts register/catalog sync at **Get
Nearby, $29/mo** (`ServiceLayerStrip.tsx:83-91`; guide §7: Get Found is 5
slots, Get Nearby adds "Your products synced to Google"). The only signal is
the small attribution chip on a card below the fold. Guide §2 (risk-averse on
recurring costs — "Price = what shows on the invoice. No surprises") and §5
("Frame limits honestly"). Fix: name the package at the step — "Connect your
inventory — Get Nearby, $29/mo" — or state that the free listing holds 5 items
and connecting is the next package.

### J3 — "Storefront" carries two prices on the same page

- Free: "A free account opens a fresh storefront." (`PlatformHomeClient.tsx:1046`);
  "Open your storefront — create your account" (`:867`).
- Paid: guide §7 Get Seen = "A designed storefront"; the strip's Storefront
  layer is attributed to Get Seen (`ServiceLayerStrip.tsx:100-108`); the hero
  CTA "See a live storefront" opens a professional-tier tenant
  (`LandingHero.tsx:193`).

Guide §4: "'your storefront' stays for the hosted catalog surface (Get Seen+)".
Fix: free = "your listing" / "your page"; storefront = Get Seen and up.

### J4 — The free package is never named at the top

Guide §4: Free → **Get Found** — "a named package, not 'free plan'". Hero and
summary band say "Create a free account", "Claim it free", "its 5 product
slots" and never say Get Found; the name first appears in spine stage 2
(`NarrativeSpineBand.tsx:48`), the strip, and the showcase. The primary CTA
label ("Create free account") maps to no package on the ladder. Guide §6
marketing CTAs: "Start free — no card" / "Try Get Seen for 14 days". Fix: name
Get Found in the hero/summary and put "free, no card" on the button; treat
free account / free listing / claim as one object.

### J5 — Two different "three places" lists, one mislabeled link

- Hero three-doors (`LandingHero.tsx:231-236`): "in the directory"
  (→ `/tenant/tid-25we5qgj`), "at your Visible Shelf address"
  (place-shelf.visibleshelf.com), "your own address" (placeshelf.store).
- Demo doors (`StorefrontDemoPanel.tsx:36-55`): "On VisibleShelf"
  (`visibleshelf.com/tenant/your-store`), "On a subdomain"
  (`yourstore.visibleshelf.com`), "On your own web address" (placeshelf.store).

Same store, two triples, different labels: the hero's "in the directory" link
opens the `/tenant/...` storefront route — the exact URL the demo calls "On
VisibleShelf" — not a directory listing; the hero's "your own address" is the
demo tenant's live domain shown as if it were the visitor's. Guide §4 maps
the platform subdomain to "Your Visible Shelf address"; the demo's "On a
subdomain" contradicts that label. Fix: one canonical triple and one label set
used in both places; point the directory link at a directory listing.

### J6 — Shopper and merchant are never forked; the directory band ends in shopper buttons

The directory panel is merchant-addressed ("Your store, on a shelf shoppers
browse" / "your store may already be listed", `PlatformHomeClient.tsx:958-964`)
and then offers "Browse the directory" + "Browse Places" (`:996-1023`); the
claim band immediately repeats "Your business may already be listed"
(`:1046`). So the merchant reads their claim opportunity and gets shopper
CTAs — the answer to "what do I do next?" is browse. "Browse the directory"
also appears three times (hero text link `LandingHero.tsx:225`; directory panel
`:1006`; signed-in value card `:1244` "Browse the Directory") plus "Browse
Places" and "Browse Storefronts". The shopper escape D3/P1-b asks for already
exists mid-page, but behind the mount gate and not signposted as a shopper
path. Fix: fork at the top ("own a store / shopping for one"), give the
directory panel's merchant paragraph the claim CTA, and let the shopper fork
own the browse links. This supersedes P1-b's "fourth CTA" shape.

### J7 — Reachable copy violates the guide's §4 word rules (lint doesn't catch them)

`banned-phrases.test.ts` covers `components/FeaturesShowcase.tsx`,
`components/landing`, `components/merchant` and `(platform)/*` — but
`tier`, `plan`, `rung`, `ladder`, `platform`, `tenant`, `solution` are
deliberately outside the lint (`lib/copy/banned-phrases.ts:59-68`), so all of
these pass CI and rely on the §8 review checklist:

| Copy | Where | Rule |
|---|---|---|
| "A Tier for Every Business Reality" / "Align your tier with your business model" | `FeaturesShowcase.tsx:451-453` (grid mode — reachable on `/` when showcase config is `featured` → grid, `PlatformHomeClient.tsx:180-186`) | §4 "tier" never on merchant surfaces |
| "Explore Your Growth Path" | `FeaturesShowcase.tsx:398` (tabs mode) | §4 "ladder" family |
| "Questions about the platform?" | `PlatformHomeClient.tsx:1201` | §4 "Platform" → product name or feature |
| "Your hours are a state, not a string" / "projected into supported cards" | `ShelfAvailability.tsx:100,103` | §2 "expert in their business, not tech" |
| Layer names "Presence", "Catalog", "Reputation" + "What you get, layer by layer" | `ServiceLayerStrip.tsx:51,85,119,190` | §4 merchant words: "Your products / Your inventory", "Get Found" |
| `visibleshelf.com/tenant/your-store` | `StorefrontDemoPanel.tsx:40` | §4 "Tenant — never — internal only" |
| "Unclaimed listings also live on Places, where the owner can claim them" | `PlatformHomeClient.tsx:962-963` | §4: merchant word is "your listing"; "Places"/"unclaimed" are seed vocabulary |
| "Fragmented public records resolve into a connected network" / "Illustrative flow" | `PlatformHomeClient.tsx:1174,1177` | §5: infra language, not the merchant's |
| "Contact Help Desk" vs "Contact our team" | `PlatformHomeClient.tsx:1206` vs `:916` | §6 Support: peer expert, not a ticket desk |

Latent: VideoHeroMode "See the Platform in Action" / "How local retailers
move from discovery to conversion" (`FeaturesShowcase.tsx:492-494`) is not
reachable from `/` today (the mode map only produces hybrid/grid/slider/tabs).

### J8 — The proof beat can silently disappear, and may be templated

`MerchantProofSection` returns `null` when no rows exist, falls back to
composite rows, and flips its heading "What merchants say" ↔ "What early
stores get" (`MerchantProofSection.tsx:26-40`). The journey's proof step is
therefore data-conditional; the guide's §6 "Real merchants only … disclosure
on incentivized testimonials" rests entirely on the strip's disclosure
footnote (`MerchantProofStrip.tsx:52-53,104`). Above the fold, "proof" is a
count and "Built for shops like yours" (`LandingHero.tsx:213-218`) — a claim,
not proof. Fix: decide what the proof beat is when the table is empty (the
demo triptych is the only guaranteed evidence) and say where it belongs.

### J9 — Prices and "no card" never appear above the fold; one limit is hardcoded three times

Guide §5 "Make prices concrete", §6 marketing CTA "Start free — no card", §2
"Free = free. Trial = no card." The first concrete number on `/` is inside
FeaturesShowcase, ~10 bands down. Summary says "Start free. Upgrade when it
pays. Cancel anytime." (`PlatformSummaryBand.tsx:99`); "Start today" says
"pay only when you're ready to grow" (`PlatformHomeClient.tsx:867`) — no
price, no "no card". Meanwhile "5 product slots" is hand-written in the
summary band (`PlatformSummaryBand.tsx:37`), the quick grid
(`PlatformHomeClient.tsx:817`) and the strip (`ServiceLayerStrip.tsx:57`)
instead of reading `PUBLIC_FEATURES` — guide §8 "One source of truth". Fix:
pull the free limit and first price from `public-pricing.ts`; put "free, no
card" in the hero and summary.

### J10 — The page closes on the wrong persona and the wrong ask

Visitor order after the showcase: why-visibleshelf motif → support band →
partner band → footer (`PlatformHomeClient.tsx:1163-1353,1356`). The last
merchant CTA is "Explore All Packages" → `/features` inside the showcase
(`FeaturesShowcase.tsx:819`); after that the page pitches an agency program
("Running stores for clients? One portal for your whole book", `:1324`) to a
cold shop owner — and the partner band is the only band not gated on
`!isAuthenticated` (`:1315`), so it is the closing line for everyone. Fix:
end on the merchant's next step (claim / start) or move partner to the footer.

### J11 — A fabricated number reaches signed-in users

`storefrontsLive` falls back to `Math.floor(activeTenants * 0.5)` when the API
omits it (`PlatformHomeClient.tsx:143-144`) and renders as "Storefronts Live"
in the signed-in value card (`:1266`). Guide §2 "Skeptical of SaaS: prove it,
don't claim it"; §5 "Limits honest". Not visitor-facing, but the same page
and the same trust problem. Fix: drop the fallback or show no number.

### J12 — The story's scope grows mid-page with no transition

The quick grid introduces "Sell on your terms — Deposits, pickup, delivery, or
full online checkout" (`PlatformHomeClient.tsx:853-854`) before any package
names Get Deposits / Get Sales; the hero, summary and spine never mention
selling. A visitor following the story learns at band ~8 that the product is
also a checkout, with no bridge. Fix: fold commerce into the spine's later
stages (the "Chosen" stage is pickup, not payment) or hold it until the
showcase.

### J13 — The demo shows the top of the ladder; the close asks for the bottom

`StorefrontDemoPanel` is a "professional-tier tenant" with own domain and
subdomain (`StorefrontDemoPanel.tsx:13-23,36-55`) and says "Real tenant. Real
storefront. Every capability module on display." (`:184` — "tenant" and
"capability module" are internal terms in a merchant-facing line). The
post-demo close says "Create a free account and yours is next"
(`PlatformHomeClient.tsx:1109`). Nothing names the package behind what the
visitor just saw, so the close mismatches the demo. Fix: name the demo's
package and make the close "Start with Get Found free — move to Get Seen when
you want this".

### J14 — Small drift: one referent, four nouns; one action, two casings; one number, two labels

- shop / store / business / storefront used for the same referent across
  bands; the metrics grid calls the same count the hero calls "shops on
  VisibleShelf" (`LandingHero.tsx:215`) "Active Retailers"
  (`PlatformHomeClient.tsx:363`) and "Avg. products per shop" (`:407`).
- "Create free account" (hero) vs "Create Free Account" (`:889,1127`);
  "Browse the directory" vs "Browse the Directory" (`:1244`).
- ShelfAvailability addresses "your hours" to the merchant while its states
  answer shopper questions ("Can I go now?", `ShelfAvailability.tsx:29-59`) —
  POV switches mid-section.

Guide §4 (vocabulary), §6 (page titles: merchant task). Fix: one noun set,
sentence case on buttons, one label for the retailer count.

### J15 — No ask in the middle of the journey

Between the spine and the mount gate sit three bands — ServiceLayerStrip,
MerchantProofSection (may be empty), ShelfAvailability — with a single depth
link at the very end ("See how hours work", `ShelfAvailability.tsx:142-147`).
The visitor is 4–6 screens in with no CTA since the hero. Guide §3
Helpfulness. Fix: one inline next step after the spine or the strip ("Claim
your listing — free, no card").

### J16 — The hero's only proof link depends on a hardcoded tenant

`See a live storefront` and the three-doors link both point at
`tid-25we5qgj` (`LandingHero.tsx:193,233`), the same id hardcoded in
`StorefrontDemoPanel.tsx:25`. If that tenant is unpublished or renamed, the
hero's proof CTA 404s. Fix: resolve the demo tenant from platform settings (or
a published-demo flag) with the current id as fallback.

### Gap → proposed fix rows (add to §5)

| Gap | Proposed row | Effort | Notes |
|---|---|---|---|
| J1 | N-1 Collapse the re-tellings: keep hero / summary / spine; cut or fold the quick-grid list; add a stage hand-off | M | **landed 2027-01-01** — quick-grid list cut, "Start today" single card (§7.8) |
| J2 | N-2 Name the package at step 2 (Get Nearby, $29/mo) in hero rotation, summary, spine stage 3, claim band | S | `LandingHero.test.ts:7-10` pins `CAPABILITIES` content |
| J3 | N-3 Disambiguate "storefront": free = listing/page, Get Seen+ = storefront; fix claim band + "Start today" | S | pairs with N-4 |
| J4 | N-4 Name Get Found at the top; CTA "Start free — no card" | S | pairs with P0-b |
| J5 | N-5 One canonical "three addresses" triple + labels in hero and demo; directory link → a directory listing; drop placeshelf.store as "your own address" | S | **landed 2027-01-01** — one triple ("on VisibleShelf / at its Visible Shelf address / on its own domain") in hero + demo; the mislabeled "in the directory" link dropped (no listing URL for the demo tenant) (§7.9) |
| J6 | N-6 Fork audiences above the fold; directory panel ends on claim; shopper fork owns browse links | M | absorbs P1-b — **landed 2027-01-01** (§7.8) |
| J7 | N-7 Voice sweep of the J7 table; consider a reviewed allowlist test for tier/platform/tenant | S | banned-phrase lint can't catch these by design — **landed 2027-01-01** (§7.9) |
| J8 | N-8 Decide the empty-proof story; make the demo the guaranteed proof beat or guarantee a real row | S/M | **landed 2027-01-01** — empty proof renders "See a real store" → demo storefront (§7.9) |
| J9 | N-9 Pull "5 product slots" + first price from `public-pricing.ts`; "free, no card" in hero/summary | S | guide §8 single source — **landed 2027-01-01** (`PACKAGE_SLOT_COUNTS.found`) |
| J10 | N-10 Close on the merchant's next step; partner band to footer | S | **landed 2027-01-01** (§7.8) |
| J11 | N-11 Drop the 50% storefronts fallback | XS | **landed 2027-01-01** (§7.8) |
| J12 | N-12 Bridge commerce (spine stage or hold until showcase) | S | **resolved by N-1** — the premature "Sell on your terms" card is gone; commerce now enters via the strip's Selling card (attributed to Get Deposits · Get Sales) and the showcase |
| J13 | N-13 Name the demo's package in the demo and the close | S | **landed 2027-01-01** — demo = "A real shop on Get Scale"; close names Get Found / Get Seen / Get Scale (§7.9) |
| J14 | N-14 One noun set, sentence case on buttons, one label for the retailer count | XS | |
| J15 | N-15 One inline next-step CTA after the spine/strip | S | **landed 2027-01-01** (§7.8) |
| J16 | N-16 Resolve the demo tenant from settings with the current id as fallback | XS | **landed 2027-01-01** via `lib/demo-tenant.ts` constant (no settings field exists) |
| J18 | N-17 Surface the claimable-listing count — in the ladder, not the lead: API `claimableListings` (same population as `claim=unclaimed`) + directory-panel invitation line + metrics card replacing "Avg. products per shop"; also real `storefrontsLive` in the public stats route. Pitch ladder: top = the retail visibility operating system (the visible retail shelf); seeds = selected markets showcasing the visibility capabilities; the claimable population = the free-claim invitation rung | S | **landed 2027-01-01**; hero placement corrected 2027-01-01 (§7.10) |

**Suggested sequence:** N-2/N-3/N-4/N-14 are copy and can ship with P0+P1 (they
change the same hero strings, so land them in the P0-a/P0-b commit and update
`LandingHero.test.ts` once). N-1/N-6/N-10/N-15 are structural and should wait
for the P0/P1 baseline to read before the journey is re-ordered. N-11/N-16 are
independent and can go any time.

## 9. Pre-start sweep (last pass before implementation)

State: this file is the only changed path (untracked); no code touched.
Citations in §1–§8 were spot-checked against HEAD (key line numbers re-read,
ranges' start lines verified) and resolve. What the fix rows must account for
before the first commit:

### 9.1 Contract tests the fix rows will trip

| Row | Test | What it pins | Action |
|---|---|---|---|
| P0-a | `components/landing/LandingHero.test.ts:6-11` | `CAPABILITIES` length 4 + the hours line | keep 4 items and the hours string; the initial-suffix change passes as-is |
| P0-b / N-2 / N-4 | `LandingHero.test.ts:13-25` | SSR HTML contains the three CTA labels, "Your shelf, made visible.", `href="/features/hours"` | any CTA label change ("Start free — no card") must update the test; add the §5 assertions in the same edit |
| **N-2 / N-9** | `lib/tiers/no-hardcoded-tier-prices.test.ts` | walks **all of `src`** for `$\d{2,5}\s*\/\s*mo` | **do not write "$29/mo" as a literal** in LandingHero / SummaryBand / PlatformHomeClient — read `TIER_PRICING.discovery` (29) / `TIER_PRICING.storefront` (49) from `lib/tiers/tier-features.ts:401`; a literal fails CI. Hard constraint on "name the package at step 2". |
| N-7 (ShelfAvailability) | `components/landing/ShelfAvailability.test.ts:12-15` | the exact H2 "Your hours are a state, not a string", "One schedule, computed in your configured timezone", "business status becomes shelf status", "Illustrative states from the shared status engine" | rewrite the H2 + the "projected into supported cards" line and the test together |
| N-4 / N-6 (FeaturesShowcase) | `components/FeaturesShowcase.test.ts:25-60` | `Claim your free listing` exactly twice in hybrid/grid, `Get Found — Free` in all 4 modes, `Pick the package that fits`, the four `$TIER_PRICING/mo` strings, `Get Established` / `$249 once` | naming Get Found in the showcase gateway or changing its label must update these. The grid heading ("A Tier for Every Business Reality") is **not** pinned — safe to change. |
| N-16 | `components/PublicChromeHeader.test.ts:14` | `href="/tenant/tid-25we5qgj"` in the default chrome nav | the chrome's demo href comes from `PublicChromeHeader`'s default nav; changing the tenant id must update this test |
| N-7 | `lib/copy/banned-phrases.test.ts` | marketing scope covers `components/FeaturesShowcase.tsx`, `components/landing`, `components/merchant`, `PlatformHomeClient.tsx`, `PlatformSummaryBand.tsx`; `tier`/`plan`/`platform`/`tenant` deliberately excluded (`banned-phrases.ts:59-68`) | the J7 strings pass CI today; fix by review, not by the lint |

### 9.2 Two additions to §8 found on the last pass

- **J17 — the public chrome is a second, inconsistent nav.** On `/` the chrome
  is `AppShell.tsx:55-68` → `PublicChromeHeader` (`shouldUsePublicHomeChrome`
  is true only for `pathname === '/' && !isAuthenticated`,
  `public-chrome-mode.ts:2`). It passes its own actions "Login" / "Sign Up"
  (`AppShell.tsx:63-67`) while the body says "Sign In" / "Create free account";
  nav has "Directory" but no "Places" entry although the directory panel offers
  "Browse Places"; no "Pricing" item while the hero row links `Pricing`. The
  component's own default action is "Sign In"
  (`PublicChromeHeader.test.ts:17`). Neither `components/PublicChromeHeader.tsx`
  nor `components/app-shell/` is in `MARKETING_SCOPE` — the first thing a
  visitor reads is outside the copy guard. Fix: fold the chrome labels into
  N-14 and add both files to the banned-phrase scope.
- **J16 is three hardcodes, not two.** `tid-25we5qgj` appears in
  `LandingHero.tsx:193,233`, `StorefrontDemoPanel.tsx:25`, and the chrome nav's
  "Demo" item (`AppShell.tsx:60`, `PublicChromeHeader.tsx` default). One
  constant should feed all three.

### 9.3 Ready-to-start order

1. Copy-only, same commit as P0-a/P0-b: P0-a, P0-b, N-2, N-3, N-4, N-14
   (+ J17 chrome labels), with `LandingHero.test.ts` updated once and
   `TIER_PRICING` imported instead of literals. **Landed 2027-01-01** (§7.4).
2. P1-a (CSS: hero compaction + summary band `padding-top`), P1-b as reshaped
   by the CTA-per-beat model (two hero plates + escape line; claim band to two
   buttons). **Landed 2027-01-01** (§7.5).
3. P2-a / P2-b, then P3-a (keep the absolute apex href or update the three CSS
   blocks in the same change). **Landed 2027-01-01** (§7.6, §7.7).
4. Structural narrative rows (N-1, N-6, N-10, N-15) after the P0/P1 baseline is
   read. **Landed 2027-01-01** (§7.8).
5. N-11, N-16 anytime. **Landed 2027-01-01** (§7.8).

All §7 gates are resolved (2027-01-01): claim primary with its own
destination, peek-and-cut hero height, defer-and-split shader.

