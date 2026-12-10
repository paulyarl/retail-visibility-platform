# Slice 5b — Tenant-facing `/tenants` — completed state

## Completed structural core
- `/tenants` converted from a marketing-style gradient hero plus card-first index into a compact operational locations workbench.
- `TenantsHero` is now a solid bordered header with the preserved title, subtitle, search, Dashboard/Refresh/Add Location actions, and clickable total/chain/standalone/active stat chips. Decorative orbs, glass search, gradients, and hero marketing treatment are removed.
- Loading no longer exposes fake zero metrics: hero counts, toolbar counts, table rows, and gallery cards use explicit skeletons with `motion-reduce` fallbacks.
- The default first-run view is now the table (`list`) while the existing `tenants_view_mode` localStorage preference still preserves a user's chosen gallery/table mode.
- `TenantsResults` list mode is now a real semantic table with `th scope="col"`, `aria-sort` on sortable columns, sortable Name/Products/Users headers, mono tenant IDs, tier badges, status dots, counts, and row actions.
- Table rows keep the existing row-click navigation but guard clicks originating in buttons, links, and inputs; tenant names remain real buttons for keyboard access.
- Gallery mode remains available as a secondary view. `TenantCardV2` no longer uses entrance motion, gradient header treatment, or hover lift; it uses solid bordered cards, real images or a neutral fallback, visible organization/status affordances, and the preserved inventory/action wiring.
- Filter rail controls now have operational section headings, larger click targets, explicit focus-visible and active states, and a stronger mobile trigger.
- Toolbar and pagination use sentence-safe numeric ranges, tabular numbers, explicit focus states, and loading skeletons instead of transient zero counts.
- `TenantActionsMenu` now has a 36px target, explicit focus-visible/hover/active styling, and a real `type="button"` trigger.
- The route loading component now honors reduced motion.
- `SlugPatternSelector`, reached through the create-location modal, received the narrow static sweep: scoped transitions, icon instead of a leading emoji, punctuation cleanup, disabled/active styling, and reduced-motion spinner fallback.

## Preserved wiring and copy
- Tenant data still comes from `platformHomeService.getTenants()` through `useTenantsData`; Refresh still uses the same loader.
- Search, chain/status filters, sort state, pagination state, page-size persistence, view-mode persistence, permission calculation, create/rename/delete flows, status-change modal, storefront opening, edit-profile navigation, inventory navigation, organization links, and onboarding-modal auto-open behavior are preserved.
- Operational copy is preserved verbatim except punctuation-level sloplint cleanup: en/em dashes in ranges/help text became hyphens or commas, and the leading lightbulb emoji became a Lucide `Lightbulb` icon while keeping the same sentence.
- Tier display maps and status semantics were not changed.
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
  - search retained its typed value and narrowed rows without increasing row count;
  - the row actions menu exposed `Edit Profile` and `View Storefront`;
  - Add Location opened the preserved `Add New Location` modal;
  - phone rendered rows, exposed the Filters trigger, opened the filter drawer, and kept the 820px table inside a 356px internal horizontal scroller.
- Captures banked in `.hallmark/staging-verify/`:
  - before: `slice5b-before-tenants-desktop.png`, `slice5b-before-tenants-phone.png`
  - after: `slice5b-tenants-desktop.png`, `slice5b-tenants-gallery-desktop.png`, `slice5b-tenants-create-modal-desktop.png`, `slice5b-tenants-phone.png`, `slice5b-tenants-filters-phone.png`

## Remaining notes / out of scope
- The Next dev overlay still reports a pre-existing platform-shell hydration warning: nested `<button>` elements in the universal sidebar navigation. It is unrelated to the tenant workbench and was not expanded into.
- Phone measurement records `pageOverflow: true` because the platform shell keeps its closed mobile navigation drawer positioned off-canvas at `left: -280px`; the visible `/tenants` content itself is contained, and the wide table scrolls inside its own container.
- Gallery mode remains for visual browsing, but table mode is now the operational default for first-run users.
