# Narrative Restructure — Remainder Spec (Next Session)

**Status:** Ready for execution — all copy decisions already approved, no open product decisions block this work
**Date:** 2026-12-16
**Parent spec:** `docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md` (Slices 3–5)
**Decisions source of truth:** `docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md` §12 approval record — **read it first; every copy decision is final there**

## Context: what already shipped (do not redo)

The surgical copy pass is done and typecheck-clean (uncommitted or committed — check `git log`):

- Commerce: deposit corrected to "15% default, configurable 5–50%"; Baymard-cited abandonment stat ("Baymard Institute, average across 50 studies")
- Multi-location: $50K claims + 400+ hours-saved tile removed from `ChainPropagationCallout.tsx`; head de-dashed
- Ceilings aligned everywhere: presence 200 / discovery 75 / storefront 200 (packaging truth by operator decision)
- Visibility: new lede "Your business details, correct everywhere shoppers look"; GBP boundary note in Google card
- Storefront: two NEW approved sections added (address model + product anatomy) — copy verbatim in matrix §11b
- Catalog: numerics stripped to qualitative
- CTA: "Claim your free listing" → `/directory` search-first across `LandingHero`, feature pages, `CommerceCta`
- Terminology: "Google SWIS" swept; heroes set (home: "Your shelves, visible where neighbors search"; hub: "Make your physical shelves visible.")

## Workstream A — Homepage spine band (spec §7.1 slot 2)

**Requirement:** build the six-stage narrative spine rail on `/` in the unauthenticated public state of `PlatformHomeClient` — a compact specification rail, NOT a marketing section:

- Stages, sentence-case labels: **Found → Claimed → Connected → Visible → Chosen → Measured**
- Full §6.1 sentence lives here (it has room): "Found from public evidence. Claimed by you. Connected to your real inventory. Visible where nearby shoppers search. Chosen at your counter. Measured as demand."
- Measured stage carries the approved weakened hedge: "should help you understand what discovery is producing" — do NOT strengthen until the §21 measurement audit exists
- Hallmark conformance: Terrazzo mechanical language per `apps/web/src/app/vs-feature-pages.css` precedent — flat surfaces, ruled separators, `border-2 border-neutral-900`, no gradients, no framer-motion SSR `opacity: 0` (Floor 7), sentence case
- Authenticated users must NOT see it (state-aware rendering per spec §7.3 — the rail is acquisition narrative)

**Assets:** `apps/web/src/components/PlatformHomeClient.tsx` (target), `apps/web/src/app/vs-feature-pages.css` (pattern), spec §7.1 (slot order), matrix §2 rows (approved copy)

## Workstream B — §6.2 canonical adoption into `/place/about`

**Requirement:** render the §6.2 canonical paragraph through the existing claim → connect → live ladder on `/place/about` — it augments, never replaces, the ladder. Truth rules that must survive:

1. "Connect" is the single verb across Clover/Square/NRS pricebook/manual entry/merchant-built CSV — alternatives, never a checklist
2. Claiming unlocks control before inventory (product lines/staples, features, description, categories)
3. "Live" is two moments: products appear on your page quickly; Google visibility is days-to-weeks, controlled by Google — never collapse these

**Assets:** canonical text in spec §6.2 (verbatim — approved decision 6), `apps/web/src/app/place/about/PlaceAboutClient.tsx` (target), `CONNECT_LADDER_COPY_SPEC.md` (truth rules)

## Workstream C — Hub structural compression (spec §12)

**Requirement:** `/features` hub becomes the capability atlas:

1. Invisible Shelf Problem essay → compress to summary tile + link to `/why-visibleshelf` (essay already lives there; decision 8)
2. Feature grid decompose: each card becomes a summary linking its detail page (catalog/visibility/storefront/commerce/multi-location) — no orphaned detail pages
3. Verify hub render gates after restructure (`sloplint --render`); the hub has no Hallmark stamp yet — add one to `vs-feature-pages.css` scope or a hub-specific waiver block if needed; reduced-motion fallbacks for the hub scope are also still missing

**Assets:** `apps/web/src/app/features/page.tsx` (~1,150 lines), `components/features/FeatureSubnav.tsx` (existing lateral nav pattern)

## Workstream D — Catalog intake peer-reordering

**Requirement:** Clover/Square/NRS/item-wizard/CSV comparison cards reordered as peers with no ranking implication (matrix §5, spec §10.1). Check current order implies no POS superiority; merchant-built CSV must be present as a first-class path.

**Assets:** `apps/web/src/components/features/catalog/CatalogSections.tsx`

## Workstream E — Verification leftovers (small, blocking two copy rows)

1. **Trial/billing behavior** — inspect actual trial cancellation + read-only fallback; unblocks the hub trial-section claims rows (still VERIFY-held)
2. **"20-25% of deposit" forfeiture-split figure** in `CommerceModelSections.tsx` (~line 218) — unverified platform-fee claim; verify against payment/forfeiture services or strip
3. **QR "Trackable campaigns"** — verify scan/click instrumentation end-to-end or soften the bullet

## Workstream F — Entitlement ceiling enforcement backlog item

Operator packaging decision (presence 200 / discovery 75 / storefront 200) is published copy but has **zero enforcement**. Record/implement: entitlement resolver ceilings matching these numbers. This is packaging debt — without it the copy is a promise the system doesn't keep. Fixture-first per tier-contract rules (`shared/tier-contract.json` edit precedes code).

## Explicitly out of scope

- `/why-visibleshelf` copy — held by operator's verify-first-per-claim decision; each claim needs individual sourcing before anything publishes. Do not touch.
- Slice 6 decision-matrix control plane — blocked on product/billing/entitlement/ops decisions per spec.

## Verification contract

- `cd apps/web && npx tsc --noEmit` clean for all touched files (ignore pre-existing `tenant/[id]/StorefrontClientWrapper.tsx` errors if still present — user's parallel work)
- `npx vitest run` in `apps/web` — especially `CommerceModelSections.test.ts` and `FeaturesShowcase.test.ts`
- Render gates (`sloplint --render` with captures) per touched page: 0 FAIL required; record waivers in css stamp with exact `waive` syntax (unterminated CSS comments broke this once — validate css parses)
- Content-preservation probes: spine labels, §6.2 verbatim block, weakened measured hedge all present in SSR HTML
- Restart `next dev` first if wedged (it wedged under compile load last session)

## Pickup — execution brief

Copy-paste to start:

```
Execute docs/LocalBiz/NARRATIVE_COPY_PASS_REMAINDER_SPEC.md. First read
docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md §12 (all copy decisions are
final there — do not re-litigate) and the parent spec
docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md §6.2/§7/§12.
Invoke skills: skill-saas-factory, backend-dev-guidelines, and the hallmark
skill for any new composed surface. Workstreams A–D are composition work;
E is small verification; F is a backlog item to record, not implement unless
directed. Verify per the spec's verification contract. Do not touch
/why-visibleshelf copy (verify-first hold) or Slice 6.
```
