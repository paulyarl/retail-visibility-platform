# Session Spec — Slice 6 structural completion (tenant inventory index + creation wizard)

**Mission**: redesign the tenant-facing inventory index at `/t/[tenantId]/items`
and the item creation/editing wizard at `/t/[tenantId]/items/create` together
as the next high-traffic operational surface. Invoke the
`hallmark-platform-redesign` skill first, then the upstream `hallmark` workflow.
Theme: Terrazzo structure, platform colors, app scope. Copy stays verbatim except
sloplint-named punctuation/icon substitutions explicitly recorded in the handoff.

## Why this is next

- Slice 5 admin console is shipped: `/settings/admin/tenants`, `/settings/admin/users`,
  `/settings/admin/jobs`. Handoff: `.hallmark/SLICE5-HANDOFF.md`.
- Slice 5b tenant locations index is shipped: `/tenants`, including the compact
  tier filter, gallery polish, tier fallback display, and one-time table-default
  migration. Handoff: `.hallmark/SLICE5B-HANDOFF.md`; final evidence commit
  `23c1d5235`.
- The tenant dashboard has already received control-room/contrast passes, but the
  inventory index remains the highest-traffic merchant work surface that still
  mixes marketing-like buttons, card/grid density problems, spinner loading, and
  inconsistent operational states.
- This completes the tenant control-room slice implied by the platform spec:
  dashboard + one dense inventory table/work surface.
- The index and creation wizard share the same merchant job: keeping inventory
  accurate enough to sell and publish. Treating them separately would create a
  visual and interaction mismatch at the exact create/manage handoff.

## Session-start guard

1. Run `git status` before editing. The user often runs parallel public-chrome,
   storefront, and curated-review work. Do **not** sweep unrelated changes into
   this slice and do not use `git add .`.
2. Stage only tenant-inventory files and `.hallmark` slice-6 evidence.
3. If the tree is dirty in target files, inspect those diffs first and preserve
   user work. Ask before overwriting or reverting anything.
4. Do not push unless the user explicitly asks.

## Target route and primary files

Routes:

- `/t/[tenantId]/items`
- `/t/[tenantId]/items/create`

Primary files:

- `apps/web/src/app/t/[tenantId]/items/page.tsx`
- `apps/web/src/components/items/ItemsPageClient.tsx` (~1255 lines; central wiring)
- `apps/web/src/components/items/StoreInventoryHeader.tsx`
- `apps/web/src/components/items/ItemsHeader.tsx`
- `apps/web/src/components/items/ItemsGrid.tsx`
- `apps/web/src/components/items/ItemsGridV2.tsx`
- `apps/web/src/components/items/ItemsList.tsx`
- `apps/web/src/components/items/ItemsFilters.tsx`
- `apps/web/src/components/items/EnhancedProductCard.tsx`
- `apps/web/src/components/items/ItemsPagination.tsx`
- `apps/web/src/app/t/[tenantId]/items/create/page.tsx`
- `apps/web/src/components/inventory/wizards/ItemCreationWizard.tsx`
- `apps/web/src/components/inventory/wizards/components/WizardNavigation.tsx`
- `apps/web/src/components/inventory/wizards/components/WizardProgress.tsx`
- `apps/web/src/components/inventory/wizards/steps/*.tsx`

Important wiring/hooks/services to read before editing:

- `apps/web/src/hooks/useItemsComplete.ts`
- `apps/web/src/hooks/useItemsViewMode.ts`
- `apps/web/src/hooks/useItemsModals.ts`
- `apps/web/src/hooks/useItemsActions.ts`
- `apps/web/src/services/itemsDataService.ts`
- `apps/web/src/services/ItemsService.ts`
- `apps/web/src/services/ItemsSingletonService.ts`

## Baseline already recorded

Inventory index baseline banked at `.hallmark/slice6-items-sloplint-before.txt`:

- **37 FAIL**
- **2 REFLEX**
- **8 WARN** across 8 core index files

Command used:

```bash
node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs \
  'apps/web/src/app/t/[tenantId]/items/page.tsx' \
  apps/web/src/components/items/ItemsPageClient.tsx \
  apps/web/src/components/items/ItemsHeader.tsx \
  apps/web/src/components/items/ItemsGridV2.tsx \
  apps/web/src/components/items/ItemsList.tsx \
  apps/web/src/components/items/ItemsFilters.tsx \
  apps/web/src/components/items/EnhancedProductCard.tsx \
  apps/web/src/components/items/ItemsPagination.tsx \
  --genre modern-minimal --scope app
```

Item creation wizard baseline banked at
`.hallmark/slice6-items-wizard-sloplint-before.txt`:

- **38 FAIL**
- **10 REFLEX**
- **21 WARN** across 14 wizard/create files

Command used:

```bash
node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs \
  'apps/web/src/app/t/[tenantId]/items/create/page.tsx' \
  apps/web/src/components/inventory/wizards/ItemCreationWizard.tsx \
  apps/web/src/components/inventory/wizards/components/*.tsx \
  apps/web/src/components/inventory/wizards/steps/*.tsx \
  --genre modern-minimal --scope app
```

Combined baseline: **75 FAIL / 12 REFLEX / 29 WARN** before implementation.

Largest baseline offenders:

- purple/blue gradient action buttons in `ItemsHeader.tsx`
- many inline `<svg>` nodes without `aria-hidden` or an accessible name
- `transition-all` on product cards and wizard progress/choice surfaces
- spinner/pulse motion without reduced-motion fallback
- emoji used as icons or at the start of prose in wizard steps
- missing focus-visible/active/disabled state coverage in central controls
- hairline-plus-heavy-shadow conflict in dropdown/panel treatment
- palette-token WARNs remain deferred unless the token rollout slice has landed

## Suggested implementation order

1. **Preflight, captures, and wiring map**
   - Read all primary files and hooks first. This page is feature-dense; do not
     improvise from the render output alone.
   - Capture before screenshots at desktop and phone for a data-rich tenant.
   - Current local data-rich examples, verify before relying on them:
     - `tid-a3813d7i` — AFRICAN MARKET UNIVERSAL TROPICAL MARKET., 72 items
     - `tid-veid875z` — Niftytek Store, 55 items
     - `tid-m8ijkrnk` — Baraka International Market inc., 36 items; already in
       `capture-staging.mjs` defaults
   - Record exactly which controls trigger modals, navigation, mutations, or
     local state. Bulk actions are destructive-capable; do not execute them in
     verification.

2. **Operational header and filter toolbar**
   - Convert `StoreInventoryHeader` / `ItemsHeader` away from gradient CTAs and
     marketing-style action treatment.
   - Preserve exact existing actions: create, bulk upload, refresh, scan/QR,
     propagation, category assignment, photo gallery, edit, delete, and any
     capability-gated actions.
   - Make search, status, visibility, category, and view-mode controls read as
     one compact operational toolbar. Keep 32–40px visual controls with adequate
     hit targets.

3. **Dense inventory record view**
   - Prefer a dense table/list record view as the operational default: thumbnail,
     name, SKU, price, stock, category, visibility/status, updated/sync state,
     actions.
   - Preserve the existing grid as a secondary visual browsing mode if the view
     toggle already supports it. Do not delete image-forward browsing.
   - Use semantic table structure and `aria-sort` if sort exists or is added.
     Do not add sorting if it requires new backend behavior unless deliberately
     scoped.
   - Wide tables must use an internal horizontal scroller at phone width, not
     page-level overflow.

4. **Creation wizard shell and step system**
   - Treat `/items/create` as part of the same inventory workbench, not a
     separate marketing or onboarding flow.
   - Redesign the wizard shell, progress indicator, step navigation, step cards,
     validation/error presentation, review summary, and mobile layout as one
     compact operational creation flow.
   - Preserve the existing step order and all step components unless a small
     reorder is explicitly approved: catalog search/basic info, product type,
     pricing, content, media, organization, review/publish, plus conditional
     digital/service details.
   - Sweep every step surface for static gate compliance: emoji icons,
     `transition-all`, focus/active/disabled states, reduced motion, accessible
     names, density, and mobile overflow.
   - Do not rewrite validation rules, payload shape, media upload behavior,
     catalog enrichment, or digital/service product logic; this is a structural
     and interaction redesign, not a data-model change.

5. **Loading and empty states**
   - Replace spinner-first loading with skeleton rows/cards using
     `animate-pulse motion-reduce:animate-none`.
   - Never show fake zero totals while loading.
   - Preserve existing empty-state copy and quick-start behavior; improve layout,
     not wording.

6. **Bulk-selection polish**
   - Preserve bulk mode, selection count, select-all/clear, status/category
     operations, propagation, and all confirm dialogs exactly.
   - Make the collapsed/expanded bulk bar visually quieter and operationally
     clear. Do not redesign the underlying bulk mutation logic.
   - Verify only non-destructive interactions: expand/collapse, enter/exit select
     mode, select one item, clear selection. Do not run delete/status/propagation
     mutations.

7. **State persistence and URL state**
   - Preserve existing view-mode persistence.
   - If feasible without rewriting `useItemsComplete`, back search/status/
     visibility/category/page state with URL search params. If that proves too
     invasive, document it as deferred rather than half-wiring it.

8. **Narrow accessibility/static sweep**
   - Add accessible names or `aria-hidden` to SVG/icon controls.
   - Replace `transition-all` with scoped transitions.
   - Add reduced-motion fallbacks.
   - Add explicit focus-visible, hover, active, and disabled states.
   - Do not mass-edit generated or third-party SVG internals blindly; fix at the
     owning component boundary.

## Explicitly preserve

- `useItemsComplete` query/filter/pagination semantics unless deliberately and
  safely refactored with equivalent behavior.
- Product type capability gating through `useProductTypeCapability`.
- `CartButton tenantId={tenantId}` in the route page.
- Demo/flyer/POS/banner conditional behavior.
- Create/edit modal contracts and field wiring.
- QR code, photo gallery, category assignment, bulk upload, propagation, inline
  stock editing, delete confirmation, and item-selection behavior.
- Existing copy, labels, placeholders, empty states, error text, wizard help
  text, validation messages, and modal text.
- Wizard create/edit/clone/queue contracts, step validation, catalog-search
  prefill behavior, media-upload behavior, review payload transformation, and
  conditional digital/service product fields.
- `ItemPickerModal` edit/clone selection behavior and `CartButton` queue count
  behavior on the create route.
- Tenant dashboard themes and tenant brand identity. Do not hardcode a canvas
  color that breaks `DashboardThemeSelector` themes.

## Non-goals for slice 6

- No deep redesign of `EditItemModal`, scan flow, category management,
  propagation modals, item detail pages, supplier/import wizards, or onboarding
  wizard unless a small a11y fix is required by the inventory index/create sweep.
  The item creation wizard itself is in scope, but its data flow and feature
  logic are preserved.
- No changes to public product cards, storefronts, checkout, cart logic, POS
  sync, Clover integration, or inventory propagation semantics.
- No curated-reviews/public-chrome/storefront work. Those are parallel threads.
- No palette-token migration beyond the currently deferred WARN 74 policy.
- No invented product imagery or fake inventory metrics.

## Verification contract

Required before commit:

1. Static gate:

   ```bash
   node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs \
     'apps/web/src/app/t/[tenantId]/items/page.tsx' \
     apps/web/src/components/items/ItemsPageClient.tsx \
     apps/web/src/components/items/StoreInventoryHeader.tsx \
     apps/web/src/components/items/ItemsHeader.tsx \
     apps/web/src/components/items/ItemsGrid.tsx \
     apps/web/src/components/items/ItemsGridV2.tsx \
     apps/web/src/components/items/ItemsList.tsx \
     apps/web/src/components/items/ItemsFilters.tsx \
     apps/web/src/components/items/EnhancedProductCard.tsx \
     apps/web/src/components/items/ItemsPagination.tsx \
     'apps/web/src/app/t/[tenantId]/items/create/page.tsx' \
     apps/web/src/components/inventory/wizards/ItemCreationWizard.tsx \
     apps/web/src/components/inventory/wizards/components/*.tsx \
     apps/web/src/components/inventory/wizards/steps/*.tsx \
     --genre modern-minimal --scope app
   ```

   Target: **0 FAIL**, REFLEX fixed or explicitly waived with reason. WARN 74 may
   remain deferred; other WARNs should be triaged honestly.

2. Typecheck: `pnpm checkweb` exits 0.
3. Tests: there are no obvious existing item-index Vitest files. If helper logic
   is extracted, add narrow tests for it; otherwise state that no existing narrow
   test suite covers this surface.
4. Rendered verification at desktop 1440px and phone 390px against local dev:
   - inventory loads real rows/items for a data-rich tenant;
   - no gradient CTA/header treatment remains;
   - no fake zero metrics appear during loading;
   - search narrows results without a full page reload;
   - status/visibility/category controls retain their existing behavior;
   - list/table and grid modes both render and the selected mode persists;
   - create modal opens;
   - at least one item action menu or equivalent existing action path opens;
   - bulk bar expands/collapses and non-destructive select/clear works;
   - the creation wizard loads step 1 with visible progress and operational
     navigation;
   - wizard Next/Back navigation works without losing entered draft state;
   - required-step validation appears without submitting a product;
   - edit/clone picker entry points open, but no product mutation, queue add,
     media upload, or publish action is executed;
   - wizard steps remain usable at phone width without page-level horizontal
     overflow;
   - phone content remains inside the page, with any wide table using an internal
     horizontal scroller.
5. Create `.hallmark/verify-slice6-items.mjs` modeled on
   `.hallmark/verify-slice5b.mjs`; bank final JSON in
   `.hallmark/slice6-items-verification-final.json` and captures in
   `.hallmark/staging-verify/slice6-items-*.png`.
6. Write `.hallmark/SLICE6-HANDOFF.md` before committing.

## Capture/auth hard-won notes

- Use the auth capture helper:

  ```bash
  MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' \
  CHROME_PATH='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' \
    node .hallmark/capture-staging.mjs http://localhost:3000 \
    '/t/tid-m8ijkrnk/items,/t/tid-m8ijkrnk/items/create'
  ```

- `capture-staging.mjs` reads `.hallmark/staging-auth0-cookie.txt` and
  `.hallmark/prd-session-cookie.txt`. Cookies expire/rotate. Symptoms: browser
  lands on `/auth/login?returnTo=...` or Auth0 shows a callback URL mismatch.
  Refresh the cookies from the user's active browser session; never paste a
  password or whole cookie jar into the repo.
- Dev-server cold compiles can exceed short waits. Use 45s waits for row/action
  selectors in verification scripts.
- The platform shell's closed mobile drawer can appear in overflow measurements
  at `left: -280px`; that is known shell behavior, not automatically a slice
  failure. Verify visible content containment separately.
- Do not commit temporary diagnostic scripts or failure screenshots. Slice 5b
  cleaned those in `23c1d5235`; keep slice 6 evidence clean from the start.

## Commit discipline

- Commit only inventory-index/wizard implementation files plus `.hallmark`
  slice-6 evidence.
- Do not include unrelated public chrome, curated reviews, storefront, or user
  in-progress files.
- Do not push unless asked.
