# VisibleShelf Platform Redesign Spec

**Status:** proposed design specification, not yet implemented  
**Workflow:** Hallmark full redesign, adapted by `hallmark-platform-redesign`  
**Chosen style:** Terrazzo composition and material language, color-adapted to the platform's documented themes  
**Copy rule:** `copy: verbatim` — keep every word exactly as it is. Hallmark copy findings may be reported as notes only; no copy edits without explicit user approval.

## 1. Decision summary

VisibleShelf should not become a different product in each audience area. It should read as one platform with three operational temperatures:

| Group | Audience temperature | Design posture |
|---|---|---|
| Public-facing pages | Discovery, trust, evaluation | Most expressive: catalog/material composition, real product evidence, generous space |
| Tenant-facing pages | Merchants running a business | Familiar SaaS workbench: calm, dense enough, action-led, personalized but not decorative |
| Admin-facing pages | Operators diagnosing and intervening | Most restrained: operational tables, filters, auditability, status clarity, almost no ornament |

Terrazzo remains the chosen Hallmark direction, but the user's instruction means **documented platform colors win over Terrazzo's rust/off-white palette**. Terrazzo contributes structure and material behavior: square ruled surfaces, hard offsets, specification tables, restrained accents, flat-on product imagery, tabular figures, and a catalog/specification feel.

## 2. Locked constraints

1. **Copy is verbatim.** Do not rewrite headings, labels, empty states, CTAs, legal text, tooltips, descriptions, error messages, or microcopy.
2. **Wiring is preserved.** Routes, links, forms, field names, ids, test hooks, analytics calls, data fetching, mutations, feature flags, and component contracts stay intact.
3. **No invented proof.** No invented metrics, testimonials, customer logos, product photos, review counts, or usage claims.
4. **Real material first.** Screenshots of the real product and real listing/storefront/product records outrank generated imagery.
5. **AI imagery is a placeholder layer.** Use it only where real imagery does not exist, never as evidence of customers, never with readable fake brand text, and label slots for replacement.
6. **No stock photos by default.** Proceed with AI-generation prompts for missing photo assets rather than generic stock photography.
7. **One migration slice at a time.** Do not redesign all groups in one implementation pass.

## 3. Documented color sources

Use these existing platform themes rather than inventing a parallel palette.

### 3.1 Shared base tokens

From `docs/MASTER_SPEC_UX_DESIGN_SYSTEM_V2.md`:

- Primary blue scale: `#eff6ff` through `#1e3a8a`; principal action `#2563eb` / hover `#1d4ed8`.
- Neutral scale: `#fafafa` through `#171717`.
- Semantic: success `#10b981`, warning `#f59e0b`, error `#ef4444`, info `#3b82f6`.
- Typography baseline: Inter/system sans, JetBrains Mono for figures/code.
- 8pt spacing grid and existing radius/shadow scale.

### 3.2 Runtime platform branding defaults

From `PlatformThemeProvider` / platform settings:

- Primary `#0066ff`
- Secondary `#6fd58a`
- Accent `#ffdd07`
- Neutral `#64748b`
- Font family currently Inter/system

These are brand inputs, not license to use all four at full strength. They should be resolved into semantic roles.

### 3.3 Public/directory documented accents

From `docs/DIRECTORY_HOME_REDESIGN.md`:

- Brand accent: blue 600 light / blue 400 dark
- Open/success: emerald 600 light / emerald 400 dark
- Featured: amber-to-orange treatment
- Tenant storefront/directory entries may use `tenant.metadata.primary_color` and banner assets

### 3.4 Tenant dashboard canvas themes

From `DashboardThemeSelector`:

- Neutral canvases: default, slate
- Cool canvases: sky, violet
- Warm/status canvases: emerald, amber, rose
- Composite canvases: dusk, meadow

Tenant dashboard redesign must respect the selected canvas theme rather than hardcoding `bg-gray-50`.

## 4. Shared visual system

### 4.1 Typography

- **Public/display:** Syne for major headings, Onest for body, JetBrains Mono for SKUs, counts, measurements, and tabular figures.
- **Tenant and admin work surfaces:** Onest or the existing Inter/system sans for body and controls; Syne is not required inside dense operational screens. Use one family consistently after migration.
- Labels are sentence case, untracked. No tracked-caps eyebrows or table labels.
- Body text minimum 16px on public pages; dense app tables may use 13–14px where already established, but controls remain legible.

### 4.2 Shape and surfaces

- Public catalog surfaces use Terrazzo-like square or minimally rounded ruled cards, hairline row separators, and hard offset shadows sparingly.
- Tenant/admin screens keep familiar SaaS rounding (`rounded-xl`/`rounded-2xl`) where already established, but remove decorative nesting and gradient filler.
- One container width per surface. Grids use `minmax(0, 1fr)` where images/cards appear.
- Tables are preferred over cards for operational records.

### 4.3 Motion

- Public pages: minimal, state-driven motion only. No animated typewriter, looping carousel, or shader background as the primary evidence.
- Tenant/admin: micro-duration state transitions only. No decorative orchestration.
- Every animation has reduced-motion fallback; content is visible without scripting.

## 5. Group 1 — Public-facing pages

### Scope

Includes at least:

- Platform marketing: `/`, `/features`, solution pages, comparison pages, guides, FAQ, support entry pages
- Public directory/catalog: `/directory`, `/directory/[slug]`, `/shops/*`, `/place/*`, `/retail/[slug]`, `/products/[id]`
- Public commerce and account acquisition: signup/login/customer login, cart/checkout/order confirmation, short links, prospect/report/gallery pages where public
- Public claim/add-business/suggestion/enrichment flows

### Redesign goal

Make the public surface feel like a living retail catalog backed by real businesses, not a generic SaaS landing page. The first viewport should show the product's real object: a listing, storefront, product record, or directory result.

### Color application

- Base: neutral 50/white canvas, neutral 900 ink.
- Primary action/link: documented primary blue (`#2563eb` or platform primary `#0066ff` after token reconciliation).
- Secondary success/availability: emerald.
- Attention/featured: amber/orange only where already semantically documented.
- Platform accent yellow `#ffdd07` is not a background wash; if retained, use as a small brand signal with verified contrast.
- Tenant brand colors remain variable accents inside tenant-controlled storefront/directory content, never global chrome.

### Composition

- Replace gradient hero-first composition with a settled catalog/workbench composition.
- Homepage: use the Hallmark draw as a starting point — Bento Grid, Settled hero, slab nav, colophon footer — but end with real listing/storefront evidence rather than a code sample.
- Directory/listing indexes: use specification-table or sample-card composition. Large product/business images only when real; no cube placeholders.
- Storefront/directory entries: preserve tenant branding while fitting the shared header/footer/container system.

### Component direction

- Search becomes a prominent utility control, not a translucent pill floating on a gradient.
- Cards show real imagery or a deliberately neutral empty state; no fake box icon masquerading as content.
- Category/filter rows use readable sentence-case labels and counts in tabular figures.
- CTAs remain exactly as written, but hierarchy changes visually: one primary action per region.

### Public imagery prompts

Use these only for missing atmospheric/retail photography. Do not use them as proof of actual retailers.

1. **Local shelf catalog** — “Overhead flat-on photograph of a small independent retail shelf inventory laid out like a catalog: grocery packets, household goods, handwritten blank price cards, natural daylight from the left, true color, no readable brand text, no people, no logos, realistic documentary style, 4:3.”
2. **Neighborhood market aisle** — “Quiet independent neighborhood market aisle with stocked shelves, shallow depth, natural morning light, realistic documentary photography, no visible brand logos, no people facing camera, warm neutral color, landscape.”
3. **Merchant packing shelf** — “Close-up of hands arranging products on a small shop shelf, labels facing forward but unreadable, realistic natural-light photograph, independent retail setting, no logos, no text, landscape.”
4. **Product catalog tabletop** — “Flat-lay photograph of diverse retail products arranged in a precise grid on warm off-white paper, catalog specimen style, true color, soft daylight, no readable packaging text, no logos, square.”
5. **Storefront exterior, non-identifying** — “Small independent storefront exterior on a neighborhood street, window display visible but no readable signage, realistic documentary photograph, daytime, no people looking at camera, landscape.”

## 6. Group 2 — Tenant-facing pages

### Scope

Includes tenant/merchant work surfaces such as:

- `/t/[tenantId]/dashboard` and tenant home
- `/t/[tenantId]/items`, catalog, categories, scan, orders, reviews, insights, support
- `/t/[tenantId]/settings/*`
- `/tenants`, organization dashboard, cross-location management
- Tenant onboarding, import wizard, quick-start, propagation, integrations, commerce configuration

### Redesign goal

Make merchants feel they are operating a reliable retail control room. The design should reduce noise, expose next actions, preserve tenant personality, and make inventory/order/status data easier to scan.

### Color application

- Base canvas: respect `DASHBOARD_THEMES`; default remains a light neutral canvas.
- Panels: white/neutral surfaces with neutral borders.
- Primary actions/selection: shared primary blue.
- Tenant brand color may appear in tenant identity headers, storefront preview chips, and profile accents; it must not recolor operational controls unpredictably.
- Indigo/violet may remain a wayfinding accent where already documented in tenant specs, but it should not become a second primary action color.
- Semantic colors stay consistent: green active/open, amber attention/pending, red destructive/error, blue information/current selection.

### Composition

- Use app-screen scope: no marketing hero, no decorative gradient, no feature-carousel behavior.
- Dashboard leads with task completion, operational alerts, and inventory/order status; decorative welcome banners are demoted.
- Tables before cards for items, orders, users, locations, integrations, tickets, and scan sessions.
- Tenant identity appears in a compact header: logo/banner/tenant color, exact existing name/copy, status, and primary action.
- Settings are grouped by task, with stable navigation and clear current section; avoid card grids that look like marketing feature tiles.

### Component direction

- Controls 32–40px high with 44px hit targets.
- Every data region explicitly designs loading, empty, error, and full states without changing copy.
- Filters are explicit, visible, resettable, and URL-state preserving where the existing implementation supports it.
- Destructive actions retain existing copy and behavior but gain consistent visual placement and confirmation styling.
- Keep `DashboardThemeSelector`; redesign it as a compact preference control rather than removing user personalization.

### Tenant imagery prompts

Tenant screens should mostly use real tenant/product imagery. Generated assets are only for empty states or onboarding illustration-like photographic slots.

1. **Inventory back office** — “Realistic photograph of a small retail back-office desk with a barcode scanner, laptop showing an unreadable blank screen, labeled boxes without readable text, natural daylight, no people, no logos, landscape.”
2. **Barcode scanning close-up** — “Close-up photograph of a hand-held barcode scanner beside packaged retail products on a shelf, packaging text unreadable, realistic documentary style, no logos, landscape.”
3. **Order pickup preparation** — “Realistic photo of a paper bag and products being prepared for customer pickup at a small store counter, no readable labels, no people facing camera, warm neutral daylight, landscape.”
4. **Empty inventory state** — “Minimal realistic photograph of an empty retail shelf with warm neutral light and blank shelf tags, no readable text, no logos, calm and clean, landscape.”

## 7. Group 3 — Admin-facing pages

### Scope

Includes platform-admin operations under `(platform)/settings/admin/*`, especially:

- tenants/users/organizations/capabilities/tier system
- billing/payment/revenue/limits
- directory/listings/presence seeds/categories/traffic
- marketing ops campaigns/queue/intelligence/communications
- CRM tickets/requests/projects/services
- jobs/logs/security/sentry/feature flags/platform settings/branding/navigation

### Redesign goal

Make admin a dense operational console. The operator should immediately answer: what is broken, what changed, what needs approval, what is costing money, what is risky, and where to intervene.

### Color application

- Base: neutral dominant, with white panels and neutral 200 borders.
- Primary/current selection: shared primary blue only.
- Status: green/amber/red semantic colors; no decorative palette expansion.
- No tenant-specific colors in admin chrome. Tenant color may appear only as data inside a tenant identity cell or preview.
- Accent yellow is excluded from admin except where it is already a platform brand element inside controlled branding preview content.

### Composition

- No heroes, gradients, illustrative empty states, or marketing card grids.
- Use a consistent operational layout: page title, primary action, filter row, status summary, table/detail split.
- Prefer tables with sticky headers, stable column widths, tabular figures, timestamps, provider IDs, and audit links.
- Detail inspection uses drawers or side panels where already consistent with project patterns; modal is last resort.
- Cross-tenant data must be visually dense but not hidden behind cards that require repeated clicking.

### Component direction

- Explicit filters for tenant, user, status, date range, provider, plan, risk, and environment where relevant.
- Every table row exposes existing actions through a consistent action menu; destructive actions remain confirmed/auditable.
- System statuses use consistent badges with text, not color-only dots.
- Log/error surfaces prioritize message, count/frequency, first/last seen, environment, tenant, and trace link.
- Admin visuals should be so restrained that the data is the signature.

### Admin imagery prompts

Admin should normally use **no photographic assets**. If an empty state absolutely needs one, use a restrained object photo rather than people or illustration.

1. **Operator desk object** — “Minimal realistic photograph of a neutral desk with a blank clipboard, pen, and laptop edge, no readable screen or paper text, no logos, soft daylight, restrained operational mood, landscape.”
2. **Archive box** — “Realistic photograph of labeled archive boxes with unreadable blank labels in neutral light, orderly rows, no brand marks, no people, landscape.”

## 8. Implementation slices

Recommended order:

1. **Token reconciliation slice** — map documented colors into semantic tokens without changing copy or logic; resolve primary blue duplication and platform runtime defaults.
2. **Public proof slice** — `/directory` first because it is already catalog-like and visibly shows the current generated tells.
3. **Public marketing slice** — `/` and `/features`, preserving verbatim copy and all interactive behavior.
4. **Tenant control-room slice** — `/t/[tenantId]/dashboard` plus one dense table surface such as `/t/[tenantId]/items`.
5. **Admin console slice** — one operational index such as admin tenants/users/jobs plus one detail drawer pattern.
6. **Rollout slice** — extract shared primitives only after the proof slices pass Hallmark and project checks.

## 9. Verification contract

For each slice:

1. Capture before screenshots and record wiring with Hallmark `--before` where feasible.
2. Run Hallmark `sloplint --render` with `--scope page` or `--scope app` as appropriate.
3. Fix every FAIL; fix or explicitly waive every REFLEX. Copy findings are notes only because `copy: verbatim` is locked.
4. Run `pnpm checkweb` and the narrow Vitest files covering changed components.
5. Validate at minimum 390px mobile and 1440px desktop; validate 320px for public checkout/directory-critical flows.
6. Confirm no route, form field, handler, test id, analytics event, or copy string changed unintentionally.

## 10. Open implementation decisions

These do not block the spec but must be decided before implementation:

- Whether Onest replaces Inter globally or only on public surfaces.
- Whether platform primary becomes `#0066ff` or the Master spec `#2563eb`; one must win at token level.
- Which real route/screenshot becomes the public signature asset.
- Which AI image-generation provider/pipeline is approved, if any.
