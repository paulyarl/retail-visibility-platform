# Slice 5b — Tenant-facing `/tenants` — completed state

## Completed structural core
- `/tenants` converted from a marketing-style gradient hero plus card-first index into a compact operational locations workbench.
- `TenantsHero` is now a solid bordered header with the preserved title, subtitle, search, Dashboard/Refresh/Add Location actions, and clickable total/chain/standalone/active stat chips. Decorative orbs, glass search, gradients, and hero marketing treatment are removed.
- Loading no longer exposes fake zero metrics: hero counts, toolbar counts, table rows, and gallery cards use explicit skeletons with `motion-reduce` fallbacks.
- The table (`list`) is now the operational default. A one-time `tenants_table_default_v1` migration moves pre-existing saved gallery users to table once; after that, `tenants_view_mode` continues preserving the user's chosen gallery/table mode.
- `TenantsResults` list mode is now a real semantic table with `th scope="col"`, `aria-sort` on sortable columns, sortable Name/Products/Users headers, mono tenant IDs, tier badges, status dots, counts, and row actions.
- Table rows keep the existing row-click navigation but guard clicks originating in buttons, links, and inputs; tenant names remain real buttons for keyboard access.
- Gallery mode remains available as a secondary view. `TenantCardV2` no longer uses entrance motion, gradient header treatment, or hover lift; it uses solid bordered cards, real images when present, a compact neutral icon header when no image exists, two-line clamped location names, visible organization/status affordances, and the preserved inventory/action wiring.
- Filter rail controls now have operational section headings, larger click targets, explicit focus-visible and active states, a compact tier `<select>`, and a stronger mobile trigger.
- Toolbar and pagination use sentence-safe numeric ranges, tabular numbers, explicit focus states, and loading skeletons instead of transient zero counts.
- `TenantActionsMenu` now has a 36px target, explicit focus-visible/hover/active styling, and a real `type="button"` trigger.
- The route loading component now honors reduced motion.
- `SlugPatternSelector`, reached through the create-location modal, received the narrow static sweep: scoped transitions, icon instead of a leading emoji, punctuation cleanup, disabled/active styling, and reduced-motion spinner fallback.


## Iteration 2 - tier filtering and gallery polish
- Added a Tier filter to the filter rail. It is a compact native select populated from tiers actually present in the loaded tenant set, ordered by the canonical tier display map with unknown keys appended alphabetically.
- Tier filtering composes with the existing search, location-type, status, sort, and pagination state; changing it resets to page 1 like the other filters.
- Tier badges now always have a canonical tier key through `getTenantTierKey`, so legacy rows without a stored tier display as Directory Presence rather than blank.
- Gallery placeholder cards no longer reserve a large empty image well: logo-bearing locations keep the image header, while logoless locations use a compact neutral building-icon strip.
- Gallery names use two-line clamping with word wrapping instead of aggressive one-line truncation.
- Hero stat chips use a stable responsive grid before the very wide flex layout, avoiding the awkward single-chip drop row seen in the prior gallery capture.

## Preserved wiring and copy
- Tenant data still comes from `platformHomeService.getTenants()` through `useTenantsData`; Refresh still uses the same loader.
- Search, chain/status filters, sort state, pagination state, page-size persistence, view-mode persistence, permission calculation, create/rename/delete flows, status-change modal, storefront opening, edit-profile navigation, inventory navigation, organization links, and onboarding-modal auto-open behavior are preserved.
- Operational copy is preserved verbatim except punctuation-level sloplint cleanup: en/em dashes in ranges/help text became hyphens or commas, and the leading lightbulb emoji became a Lucide `Lightbulb` icon while keeping the same sentence.
- Stored tier/status semantics were not changed. Missing tier values now render and filter through the canonical `DEFAULT_TIER` fallback (`directory_presence`) instead of disappearing from the Tier column and tier filter.
- WARN 74 palette-token findings remain deferred to the token rollout per the platform spec.

## Verification evidence
- `pnpm checkweb` — exit 0.
- `cd apps/web && npx vitest run src/components/tenants/SlugPatternSelector.test.ts` — 7/7 tests passed.
- Static sloplint command covered all tenant components plus the `/tenants` page/layout/loading files:
  `node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs apps/web/src/components/tenants/*.tsx apps/web/src/app/tenants/page.tsx apps/web/src/app/tenants/loading.tsx apps/web/src/app/tenants/layout.tsx --genre modern-minimal --scope app`
  final result banked in `.hallmark/slice5b-sloplint-after-final.txt`: **0 FAIL, 0 REFLEX, 11 WARN**. Ten WARNs are deferred palette-token findings; one WARN 49 is a static-analysis false positive on the conditional empty-state button label even though the button already has `whitespace-nowrap`.
- Rendered interaction verification: `.hallmark/verify-slice5b.mjs` against `http://localhost:3000` passed with no page errors. Final result banked in `.hallmark/slice5b-verification-final.json`. Checks covered:
  - desktop loaded title `Locations`, 10 visible rows, and summary `Showing 1-10 of 61 locations`;
  - no gradient/glass/orb hero treatment remained;
  - first-run mode persisted as `list`;
  - operational headers rendered as Name, Tier, Status, Products, Users, Actions;
  - no fake `Showing 0-0 of 0 locations` state appeared;
  - Gallery view rendered 10 inventory cards and persisted `grid`; Table view restored and persisted `list`;
  - the tier filter selected Professional, narrowed the table to 2 Professional rows with summary `Showing 1-2 of 2 locations`, exposed select value `professional`, and Clear all restored the unfiltered table with select value `all`;
  - the one-time table-default migration reset a pre-seeded gallery preference to `list` and wrote `tenants_table_default_v1=true`;
  - search retained its typed value and narrowed rows without increasing row count;
  - the row actions menu exposed `Edit Profile` and `View Storefront`;
  - Add Location opened the preserved `Add New Location` modal;
  - phone rendered rows, exposed the Filters trigger, opened the filter drawer, and kept the 820px table inside a 356px internal horizontal scroller.
- Captures banked in `.hallmark/staging-verify/`:
  - before: `slice5b-before-tenants-desktop.png`, `slice5b-before-tenants-phone.png`
  - after: `slice5b-tenants-desktop.png`, `slice5b-tenants-tier-filter-desktop.png`, `slice5b-tenants-gallery-desktop.png`, `slice5b-tenants-create-modal-desktop.png`, `slice5b-tenants-phone.png`, `slice5b-tenants-filters-phone.png`

## Remaining notes / out of scope
- The Next dev overlay still reports a pre-existing platform-shell hydration warning: nested `<button>` elements in the universal sidebar navigation. It is unrelated to the tenant workbench and was not expanded into.
- Phone measurement records `pageOverflow: true` because the platform shell keeps its closed mobile navigation drawer positioned off-canvas at `left: -280px`; the visible `/tenants` content itself is contained, and the wide table scrolls inside its own container.
- Gallery mode remains for visual browsing, but table mode is now the operational default. Existing gallery users are migrated once, then their later view choice is honored.
