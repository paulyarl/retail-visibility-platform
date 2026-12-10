# Surface Page & Section Registry — Spec & Rollout Plan

> **Status:** Spec — not yet implemented
> **Date:** 2026-12-10
> **Scope:** All public entity surfaces — tenant storefront (`/tenant/[id]/**`), directory entry (`/directory/[slug]/**`), place (`/place/[slug]/**`) — plus tenant/directory settings and the capability pipeline
> **Inspiration:** `vunjabeistore.com` — a multi-page merchant site (`/about`, `/pickup-delivery`, `/contact`) under one design: about = hero → story → "What We Carry" category cards → gallery → mission pillars → fulfillment help → find-us → footer. Goal: merchants compose **sub-pages** from section blocks instead of one storefront page carrying every section, and the active layout variant supplies the design language.
> **Core constraint:** Every public surface already has a **layout-variant architecture** with tier gating and merchant persistence (storefront: classic/editorial/immersive; directory entry: classic/editorial/immersive/premium; place: editorial today). The registry plugs into that — on every surface, sections are the *content layer* inside whichever layout variant is active, and each surface gets the **exploratory expectation of sub-pages**: nav, story/gallery/contact pages governed by the active layout's design, so no single route carries every section.

---

## 1. What already exists (do NOT rebuild)

| Piece | Where | Role |
|---|---|---|
| Layout variants | `StorefrontEditorialLayout.tsx`, `StorefrontImmersiveLayout.tsx`, classic in `StorefrontClientWrapper.tsx` under `apps/web/src/app/tenant/[id]/` | Whole-page compositions selected by `StorefrontLayoutKey` |
| Layout resolution | `apps/api/src/services/StorefrontLayoutService.ts` → `resolveStorefrontLayoutState(tenantId)` → `{ allowedLayouts, effectiveLayout, isFlexible }` | Tier gating for layout choice |
| Merchant layout choice | `tenant_storefront_layouts_settings` (`layouts_enabled`, `storefront_layout`) via `GET/PUT /:tenantId/storefront-layouts` in `apps/api/src/routes/storefront-layouts-settings.ts` | Per-tenant settings table convention: unique `tenant_id`, tier-filtered GET, zod-validated upsert PUT, `invalidateEffectiveCapabilities` on write |
| Per-section capability flags | `resolveStorefrontOptionFlags` in `apps/web/src/services/CapabilityResolutionService.ts` (`showsMap`, `showsHours`, `showsFulfillment`, `showsReviews`, `showsCategories`, …) | Feature-key-driven visibility, already merged with merchant prefs |
| Gallery capability | `publicUnifiedCapabilityService.getStorefrontGalleryState(tenantId)` | `canUseGallery`, `canUseMagazineGallery`, `galleryDisplayMode`, `defaultGalleryLimit` |
| Section components | `apps/web/src/components/storefront/sections/` (`StorefrontHeader`, `StoreInfoSection`, …) | Existing blocks; `StoreAboutSection`/`StoreInfoSection` already dispatch on `layoutVariant` |
| About page | `apps/web/src/app/tenant/[id]/about/page.tsx` | Server component; currently hardcodes hero / story / gallery / visit / social |
| Category data | `storefrontSingletonService.getStorefrontCategories(tenantId)` | `{ categories[] (with productCount), uncategorizedCount }` — powers the "What We Carry" block |
| Fulfillment block | `FulfillmentOptionsPane` (`isPublic` prop) | Pickup/delivery/shipping + payment gateways, capability-gated, self-hides when unconfigured |

### The gap

- Sections are **hardwired into page components** — order and presence are code, not data.
- The `shows*` flags control visibility but **not ordering, per-page placement, or per-section content**.
- Merchant-editable narrative fields (tagline, mission pillars) **don't exist** — `tenant_business_profiles_list` has only `business_description`, `seo_title`, `logo_url`, `banner_url`. The reference page's "mission pillars" and hero tagline must therefore live in **section config**, not new profile columns.

---

## 2. Design

### 2.1 Model: surface → layout (theme) → page (route) → sections (blocks)

```
SurfaceKey ('storefront' | 'directory' | 'place')
        │  ENTITY: which layout set, page set, section catalog, settings row, data bag
        ▼
LayoutKey (per-surface: storefront→classic|editorial|immersive;
           directory→+premium; place→editorial today)
        │  THEME: chrome, nav, spacing, typography, footer
        ▼
PageKey (per-surface: storefront→home|about|contact|pickup-delivery;
         directory→entry|about|photos|reviews; place→entry|about|photos)
        │  ROUTE: fixed sub-page, renders a PageShell per variant + its SectionInstance[]
        ▼
SectionRegistry[surface][key] → { [layout]: renderer } renderers
           BLOCKS: which render, in what order, with what props — merchant-chosen
```

**Surface matrix (what exists vs what this adds):**

| Surface | Route root | Layout set today | Layout resolution | Sub-pages today | This spec adds |
|---|---|---|---|---|---|
| Storefront | `/tenant/[id]` | classic / editorial / immersive | `StorefrontLayoutService` + `tenant_storefront_layouts_settings` | `about` only (hardcoded) | shells, sections, `contact`, `pickup-delivery`, nav |
| Directory entry | `/directory/[slug]` | classic / editorial / immersive / **premium** | `DirectoryEntryOptionsState` (`directory_entry_layout` via `tenantDirectoryManagementService`) | none — one monolithic route | same machinery, entry-scoped pages |
| Place | `/place/[slug]` | editorial only (`PlaceEntryEditorialLayout`) | none (single variant) | none | editorial shell + sections; simplest surface |

Places and directory entries are both listing-backed (`place` is a directory-entry render with a publish gate) — they share most of their data bag (listing profile, photos, NAP, reviews, hours). Their section catalogs will overlap heavily; the *difference is the layout set and page set*, not the blocks.

**Why sub-pages:** letting every section flow onto `home` makes one route fetch and render everything (categories + photos + fulfillment + reviews + map + hours + …). Sub-pages split the data bag per route — `/about` fetches profile+photos+categories, `/pickup-delivery` fetches fulfillment, `/contact` fetches contact+social — so each page only pays for the sections it hosts. It also mirrors the reference site 1:1 and gives each narrative beat its own URL + `<title>` for SEO.

**Alignment rule (sliced into every step):** a section is a keyed block with *variant renderers*, not a variant itself; a page is a keyed route with a *variant shell*, not a bespoke layout file. Two dispatchers:

- `resolveSectionRenderer(key, layout)` → `registry[key].renderers[layout] ?? registry[key].renderers.classic`
- `resolvePageShell(pageKey, layout)` → `pageShells[layout]` (shells are per-layout, shared across pages — nav, container, footer, section-spacing rhythm)

Layout-agnostic sections (`find-us`, `social`, `gallery`) define only `classic` and inherit everywhere. This mirrors the existing `StoreInfoSection` dispatch pattern (`layoutVariant === 'immersive' → ImmersiveStoreInfo`) so the registry is an *extraction* of current code, not a new concept.

### 2.1a Sub-page model

**Page = fixed route, not user-created** (Phase ≤4). The merchant toggles which sub-pages are *enabled* and what they're *called* — they don't mint arbitrary routes. Route files:

```
apps/web/src/app/tenant/[id]/
  page.tsx                 # 'home' — sections: hero/catalog core, thin by default
  about/page.tsx           # 'about' — exists today
  contact/page.tsx         # 'contact' — NEW (find-us + social + contact form/hours)
  pickup-delivery/page.tsx # 'pickup-delivery' — NEW (fulfillment + find-us-lite)
```

Each page module is ~thin: `getPageData(pageKey)` assembles only that page's bag slice → `PageShell layout={…}` → `SectionRenderer sections={…}`.

**Nav derived from enabled pages — every surface.** Each surface's header/shell gains a `nav: [{label, href}]` prop built from that surface's enabled `PageKey`s — reproduces the reference header (Home / Shop / About Us / Pickup & Delivery / Contact Us). Storefront: `shop` links to `sp('/?view=catalog')` or the catalog anchor (a real `/shop` route is Phase-4+). Directory/place: entry home is the anchor page; `about`, `photos`, `reviews` become sub-routes off the slug.

**Page config shape** (extends §2.2):

```ts
interface PageConfig {
  enabled?: boolean;          // 404 if disabled (except 'home' — always on)
  label?: string;             // nav label override, ≤ 24 chars
  title?: string;             // <title>/h1 eyebrow override
  sections?: SectionInstance[];
}
type SectionsConfig = Partial<Record<PageKey, PageConfig>>;
```

(`sections` becomes a page-keyed map of `PageConfig` — superset of the §2.2 `SectionInstance[]` shape; the flat array form is accepted as shorthand for `{ sections }`.)

**Page shells — per surface, per layout variant.** `components/<surface>/shells/{Variant}Shell.tsx`. Shell owns: top band/hero slot spacing, `max-w` container, section vertical rhythm (`py-*`), nav rendering, footer. Pages render `<Shell><SectionRenderer/></Shell>`; shells are the ONLY place layout CSS decisions live for sub-pages, so a new variant later = one new shell + optional section renderers. Directory's `premium` variant gets `PremiumShell`; place ships `EditorialShell` only until it grows variants.

**SEO:** per-page `generateMetadata` already exists on `about` (`{businessName} - About Us`); each new page gets the same pattern — `title` prop override → `{entityName} - {label}`. Same for directory entries (listing name) and places.

**Canonical URLs:** sub-pages respect each surface's path delegate — storefront `sp()` (tenant-host relative); directory/place use slug-relative paths; sitemap/canonical logic extends to enabled pages only.

### 2.2 Section config shape

```ts
interface SectionInstance {
  key: string;                    // registry key (surface-scoped)
  enabled?: boolean;              // default true
  props?: Record<string, unknown>// per-section editable fields (see §2.3)
}
// SectionsConfig = Partial<Record<PageKey, PageConfig>> — PageKey is
// defined PER SURFACE (storefront pages ≠ directory pages); the column
// on each surface's settings row holds only that surface's config.
// A bare SectionInstance[] is accepted shorthand for { sections: [...] }
```

Stored as `sections Json` on each surface's existing settings row — `tenant_storefront_layouts_settings.sections` for storefront, the directory-entry options settings for directory/place (same "layout choice lives here" convention). `null`/`{}` → built-in defaults (`DEFAULT_PAGE_CONFIGS[surface]`).

### 2.3 Registry contract (web)

`apps/web/src/lib/page-sections/` (new, surface-agnostic core):

```ts
export type SurfaceKey = 'storefront' | 'directory' | 'place';
export type PageKey = string;                // validated per surface registry

export interface SectionDataBag {            // server-assembled; fields optional per surface
  surface: SurfaceKey;
  entity: any; profile: any; meta: any;      // tenant | listing | place record
  displayName: string; slug: string;
  description: string | null;
  logoUrl: string | null; bannerUrl: string | null;
  category: string | null;
  contact: { address: string | null; phone: string | null; email: string | null; website: string | null };
  socialLinks: { platform: string; url: string }[];
  categories?: { id: string; name: string; slug: string; productCount: number }[];   // storefront only
  photos: any[];
  galleryState?: { canUseGallery?: boolean; galleryDisplayMode?: string; defaultGalleryLimit?: number; canUseMagazineGallery?: boolean } | null;
  reviews?: any[];                            // directory/place
  hours?: any; mapLocation?: any;
  pathFor: (p: string) => string;             // surface path delegate (sp() / slug-relative)
  layout: string;                             // effective layout key, resolved upstream
}

export interface SectionMeta {
  key: string;
  surface: SurfaceKey;
  label: string;                            // editor display name
  description: string;                      // editor help text
  pages: PageKey[];                         // where it may be placed (allowlist — editor enforces, PUT rejects violations)
  capabilityGate?: (state: any) => boolean; // e.g. gallery → canUseGallery (state type is surface-specific)
  editableFields?: EditableFieldDef[];      // drives the editor's per-section form
  defaultProps?: Record<string, unknown>;
}

export interface SectionEntry {
  meta: SectionMeta;
  renderers: Partial<Record<string, React.FC<{ data: SectionDataBag; props: Record<string, unknown> }>>> & {
    classic: React.FC<{ data: SectionDataBag; props: Record<string, unknown> }>;
  };
}
```

Two callers only: the page renderer (server) and the settings editor (client). Everything else is private to the registry dir.

### 2.4 Section catalogs — default distribution across pages and surfaces

The reference site's sections split naturally across sub-pages — nothing forces them onto one route. Storefront catalog first; directory/place get a parallel catalog in their phases (P5/P6) reusing the same blocks with listing-data bags (`photos`, `reviews`, `find-us`, `hours`, `map`, `story`-as-description).

| Key | Label | Pages | Data | Capability gate | Editable props | Variant notes |
|---|---|---|---|---|---|---|
| `hero` | Hero Banner | about, contact, pickup-delivery | name, logo, `seo_title`/`description` → tagline | — | `tagline`, `eyebrow` | editorial: full-bleed band; classic: compact band |
| `story` | Our Story | about, home | `business_description`, first photo/banner as side image | — | `heading` | two-col text+image, collapses to text-only |
| `category-cards` | What We Carry | about, home | top 4 active categories by productCount | `showsCategories` | `maxCards`, `heading` | cards link to `sp('/?category=slug')`; hidden at 0 |
| `gallery` | Gallery | about, home, contact | listing photos | `galleryState.canUseGallery` | `heading` | existing strip/magazine modes |
| `pillars` | Mission & Values | about, home | **props only** (merchant-authored) | — | `items: [{icon?, title, text}]` ≤ 4, `heading` | THE content-block section — no backing table |
| `fulfillment` | Ordering & Delivery | pickup-delivery, about, home | `FulfillmentOptionsPane isPublic` | `showsFulfillment` | `heading` | self-hides when unconfigured |
| `find-us` | Find Us | contact, about, pickup-delivery | contact + `maps.google.com/?q=` directions + shop CTA | — | `heading`, `ctaLabel` | |
| `social` | Follow Us | contact, about | merged social links | `showsSocialMedia` | `heading` | |
| `hours` | Store Hours | contact, about | `profile.hours` via `BusinessHoursCollapsible` | `showsHours` | `heading` | extraction, not new code |
| `map` | Map | contact | `renderMap` chain (TenantMap/GoogleMapEmbed/StorefrontMap) | `showsMap`+`showsInteractiveMaps` | `heading` | extraction |

**Default page configs (storefront):**

- `about`: `hero, story, category-cards, gallery, pillars, find-us, social`
- `pickup-delivery`: `hero, fulfillment, find-us`
- `contact`: `hero, find-us, hours, map, social`
- `home`: existing blocks made data-driven in Phase 3 — `header`, `status-panel`, `about-strip`, `coupons`, `products`, `store-info`, `reviews`, `fulfillment` (replaces `StorefrontClientWrapper`'s hardcoded order; `story`/`category-cards`/`gallery`/`pillars` also become placeable here via the `pages` allowlist)

**Default page configs (directory entry, P5):** `entry` = current layout output decomposed into sections; `about` = story + gallery; `photos` = full gallery; `reviews` = reviews section. Same for place (P6) minus reviews if not applicable.

A section on a page not in its `pages` list is rejected at PUT time and skipped at render time.

### 2.5 Persistence — extend the existing settings row

**Migration** (new file under `apps/api/prisma/migrations/`, following numbering convention):

```sql
ALTER TABLE tenant_storefront_layouts_settings
  ADD COLUMN sections jsonb;   -- SectionsConfig shape; NULL = defaults
-- P5+: same column on the directory-entry options settings row
-- (place piggybacks the directory-entry config — same entity, same row)
```

`prisma db pull` from a migrated DB regenerates `sections Json?` on the model.

**Routes** — extend `storefront-layouts-settings.ts` (and the directory-entry options route at P5, same handler shape):

- `zod` schema gains `sections`, validated strictly:

```ts
const sectionInstanceSchema = z.object({
  key: z.string().max(60),
  enabled: z.boolean().optional(),
  props: z.record(z.unknown()).optional(),   // sanitized again server-side per registry editableFields
});
const pageConfigSchema = z.object({
  enabled: z.boolean().optional(),
  label: z.string().max(24).optional(),
  title: z.string().max(80).optional(),
  sections: z.array(sectionInstanceSchema).max(24).optional(),
});
const PAGE_KEYS = ['home', 'about', 'contact', 'pickup-delivery'] as const;  // per-surface: directory gets its own set at P5
const sectionsSchema = z.record(z.enum(PAGE_KEYS), pageConfigSchema);
```

- **Server-side allowlist:** PUT rejects `key`s not in a shared section-key list **and** section keys on pages outside their `pages` allowlist (mirrored `SECTION_KEYS`/`SECTION_PAGES` consts in `apps/api/src/lib/surface-section-keys.ts`, keyed by surface; the API cannot import the web registry). The surface's anchor page (`home`/`entry`) with `enabled:false` is rejected — anchors are always on.
- **Public read:** each sub-page needs `{ pageConfig for its PageKey, nav (enabled pages + labels) }` — nav requires the whole page map anyway, so either fold `sections` into the surface's existing public payload (`getPublicTenantInfo` for storefront; the directory/place listing payloads at P5/P6) or add a small public `…/pages` endpoint per surface. Decide during P1; endpoint wins if payload size matters.
- **Props sanitation:** on write, strip `props` keys not declared in the section's `editableFields` (mirrored key→fields map API-side); coerce strings to ≤ limits (`title` ≤ 80, `text` ≤ 500, `items` ≤ 4). Never render raw HTML — text props only.
- **Tier filtering on GET:** sections whose `capabilityGate` fails are returned with `enabled:false` + `locked:true` (same pattern as `effectiveLayout` falling back when the chosen layout isn't allowed). No new capability keys initially — reuse `storefront_layouts` as the master gate for the editor, and per-section existing gates (gallery, fulfillment, categories) for visibility. **If per-tier section gating is ever wanted, that's fixture-first work in `shared/tier-contract.json`** — see §6.

### 2.6 Renderer — every sub-page, every surface

Each sub-page route on each surface is the same thin shape:

1. `getPageData(surface, pageKey)` — resolves the entity (tenant/listing/place), calls the surface's public info service (gets `sections` config + profile), plus **only** the fetches that page's sections need (per-page fetch manifest derived from the merged section list).
2. Resolves `layout` from the surface's layout-state service (`getStorefrontLayoutsState` / `getDirectoryEntryOptionsState` / fixed `'editorial'` for place); resolves `pageConfig = mergeWithDefaults(config[pageKey])` — absent → `DEFAULT_PAGE_CONFIGS[surface][pageKey]`, `enabled:false` → `notFound()`, unknown keys ignored.
3. Renders `<PageShell layout nav pageKey><SectionRenderer sections data /></PageShell>` — each section picks `renderers[layout] ?? renderers.classic` and gets `{ data, props: {...defaultProps, ...instance.props} }`.

`SectionRenderer` is shared across surfaces (`components/shared/sections/SectionRenderer.tsx`) — dumb iterator, no fetching. `PageShell` variants live per surface (`components/<surface>/shells/`) — they own chrome/rhythm/footer and receive `nav` from enabled pages.

### 2.7 Editor UI — per surface

Each surface's existing settings surface gains a "Pages & Sections" panel: storefront → `apps/web/src/app/t/[tenantId]/settings/storefront/` (gate `storefront_layouts`); directory → `DirectorySettingsPanel` (the same panel that already hosts the layout picker); place → inherits directory (same entity).

- **Page tabs:** Storefront / About / Contact / Pickup & Delivery — each tab: page `enabled` toggle (not shown on Storefront — always on), `label` and `title` fields, then the ordered section list.
- Section list: drag or up/down reorder, enable toggle, chevron to expand `editableFields` form (text inputs, repeatable `items` editor for `pillars`). "Add section" shows only registry entries whose `pages` include the current tab.
- Locked sections (capabilityGate fails) render greyed with the standard tier-upgrade hint — same pattern as the layout picker.
- Save → `PUT /:tenantId/storefront-layouts { sections }`; optimistic UI, existing `invalidateEffectiveCapabilities` on the server covers stale reads.
- Live preview link per tab → the sub-page URL (same as layout picker's preview affordance).

Editor form generation: `EditableFieldDef = { key, label, type: 'text'|'textarea'|'number'|'items', itemFields?, max?, placeholder? }` — enough for the initial catalog; no rich text.

---

## 3. Data-bag assembly (server)

All data the catalog needs is already fetched on `about/page.tsx` or `page.tsx` today — the registry never adds a fetch; it *consumes* the bag. Extend `getTenantAbout` with:

```ts
const [galleryState, photos, categoriesData, layoutState, sectionsRow] = await Promise.all([...]);
```

`categories` filtered: `isActive !== false && productCount > 0`, sliced to `maxCards`.

---

## 4. Reference mapping (what we're reproducing)

| Reference section | Registry key | Delta |
|---|---|---|
| Header/nav + cart | `StorefrontHeader` | already exists, stays outside sections |
| "Our Story" hero (eyebrow + H1 + tagline) | `hero` | tagline = editable prop; fallback `seo_title` → first sentence of description |
| "Rooted in African Tradition" (text + image) | `story` | side image = first gallery photo → banner → logo |
| "Our Products" 4 cards + Browse CTA | `category-cards` | links `?category=slug`; card text = category name + count |
| "See What We Carry" photos | `gallery` | existing capability-gated render |
| "Quality, Community & Convenience" pillars | `pillars` | merchant-authored items — **no schema change** |
| "How Can We Help" cards | `fulfillment` | maps to pickup/delivery/shipping settings |
| "Visit Our Store" + directions/shop CTAs | `find-us` | adds `maps.google.com/?q=` link the current page lacks |
| Footer columns | footer (not a section) | keep existing footer; Phase 3 candidate |

---

## 5. Rollout — phased, reversible

| Phase | Scope | Ship gate |
|---|---|---|
| **P0 — Registry + static defaults** | Extract about-page blocks into `sections/` keyed components; build registry + `SectionRenderer` + `ClassicShell`; `about` renders `DEFAULT_PAGE_CONFIGS.about` through it. **No config, no migration.** Visual output byte-similar to today except `find-us` gains directions link and `category-cards` appears. | `pnpm checkweb` + vitest; manual about-page diff |
| **P1 — Persistence + sub-page routes** | Migration adds `sections` column; extend GET/PUT route (zod, key/page allowlists, props sanitation, locked-flag filtering); `about` reads config; **new `contact` + `pickup-delivery` routes** ship on their `DEFAULT_PAGE_CONFIGS`; `StorefrontHeader` gains `nav` from enabled pages. Editor not built yet — config only writable via API. | API route tests; PUT→GET round-trip; unknown-key/gated-section rejection tests; disabled page → 404 |
| **P2 — Section editor** | Settings UI panel: page tabs, enable/label/title, section reorder + editable fields. | UX pass on `/t/[id]/settings/storefront`; save → pages reflect config |
| **P3 — Home page adoption** | Migrate `StorefrontClientWrapper` hardcoded order into `home` section keys; editorial/immersive shell + section renderers as needed; header uses effective layout. | Layout-variant visual diffs on `/tenant/[id]` and each sub-page × 3 variants |
| **P4 — Storefront catalog growth** | New sections (`testimonials`, `coupons`, `faqs`), maybe `/shop` as a real page | per-item |
| **P5 — Directory entry adoption** | `sections` column on directory-entry options; decompose `/directory/[slug]` layouts into `entry` sections; `about`/`photos`/`reviews` sub-pages on slug-relative paths; editor tab in `DirectorySettingsPanel`. Layout set includes `premium`. | Entry visual diffs × 4 variants; sub-page 404/nav checks |
| **P6 — Place adoption** | Same machinery on `/place/[slug]` (piggybacks directory-entry config); editorial shell only until place grows variants | Place visual diff + publish-gate regression |

Rollback at every phase: P0 is a pure refactor; P1+ disable via `sections: null` (defaults) — no data migration needed to revert; sub-pages 404 cleanly when `enabled:false`. Directory/place are adoption phases, not rewrites — the shared core (renderer, config shape, merge, sanitation) lands once in P0–P2.

---

## 6. Guardrails & gotchas

- **Tier contract discipline:** do NOT mint `storefront_sections_*` feature keys in P0–P2. Reuse `storefront_layouts` (editor master gate) + existing per-domain gates (gallery, fulfillment, categories, social). If a paid "page builder" capability is wanted later: edit `shared/tier-contract.json` **first**, add the file to `surface_files`, dump the DB witness, regenerate `capability_modules` — contract suites fail on drift.
- **Layout dispatch stays one level deep.** Sections pick a renderer by layout; sections must NOT contain nested variant-switch logic. A section needing per-layout structure gets three renderers in the registry entry.
- **`about` page has no `storefrontStatus` panel today** — P3 must wire `shouldShowPanel` semantics into `home` defaults, not duplicate it.
- **Props are untrusted input** — server allowlist + field coercion; render text only; no `dangerouslySetInnerHTML` anywhere in section renderers.
- **Tenant hosts:** all in-section links go through `data.sp()` (storefrontPath delegate) — never hardcode `/tenant/` paths, tenant-host mode breaks.
- **Unknown/moved keys:** renderer skips them silently — a tenant on an old config after a section rename must not 500 the page.
- **Server/client boundary:** `SectionRenderer` is a server component; client sections (e.g., `FulfillmentOptionsPane`, `BusinessHoursCollapsible`) are leaves — do not wrap the registry in a client component.
- **About page currently forces `layoutVariant="classic"`** in `StorefrontHeader`; P0 keeps that, P3 passes the effective layout to the header/shell on all sub-pages — decide per-variant visual check.
- **Sub-page fetches are sliced per page** — never fetch the union "just in case"; each page's bag comes from its merged section list (`about` needs photos+categories, `contact` needs hours+map, `pickup-delivery` needs neither). Re-adding a section to a page extends the bag, not the route.
- **Disabled sub-page → `notFound()`**, and nav omits it — header nav and page config come from the same merged map so they can't disagree.
- **Tenant hosts × sub-pages:** every sub-page route must resolve through `storefrontPath`/`sp()` exactly like `about` does today (`isTenantHostName` → host-relative). Nav links included — a hardcoded `/tenant/` href breaks tenant-host storefronts.
- **Section keys are surface-scoped.** `gallery` on storefront ≠ `gallery` on a directory entry — same name, different bag/renderer. The API allowlist is `SECTION_KEYS[surface]`, never a flat set.
- **Place = directory config, separate pages.** Place rows piggyback the directory-entry `sections` row (same entity) but keep their own `PageKey` set — a place has no `reviews` page unless that exists on place routes; don't share page allowlists blindly.
- **Product pages are the 4th surface** — they already have classic/editorial/immersive layouts via `product_layout`. Explicitly out of scope here; if adopted later, same pattern, own catalog (`ProductLayoutType`).

---

## 7. File manifest (planned)

```
apps/web/src/lib/page-sections/                # shared core, surface-agnostic
  types.ts                     # SurfaceKey, PageKey, SectionDataBag, SectionInstance, PageConfig, SectionsConfig
  registry.tsx                 # SectionEntry map per surface (pages, gates, editableFields, renderers)
  defaults.ts                  # DEFAULT_PAGE_CONFIGS[surface], mergeWithDefaults()
apps/web/src/components/shared/sections/
  SectionRenderer.tsx          # iterator: layout → renderer dispatch
apps/web/src/components/storefront/shells/
  ClassicShell.tsx             # per-layout page chrome (nav slot, container, rhythm, footer)
  EditorialShell.tsx           # P3
  ImmersiveShell.tsx           # P3
apps/web/src/components/storefront/sections/
  about/HeroSection.tsx        # classic + editorial renderers
  about/StorySection.tsx
  about/CategoryCardsSection.tsx
  about/GallerySection.tsx     # wraps existing gallery logic
  about/PillarsSection.tsx
  about/FulfillmentSection.tsx # wraps FulfillmentOptionsPane isPublic
  about/FindUsSection.tsx
  about/SocialSection.tsx
  contact/HoursSection.tsx     # wraps BusinessHoursCollapsible
  contact/MapSection.tsx       # wraps existing renderMap chain
apps/web/src/app/tenant/[id]/
  about/page.tsx               # → thin shell+registry route
  contact/page.tsx             # NEW (P1)
  pickup-delivery/page.tsx     # NEW (P1)
# P5: apps/web/src/app/directory/[slug]/{about,photos,reviews}/page.tsx
#     components/directory/shells/{Classic,Editorial,Immersive,Premium}Shell.tsx
#     components/directory/sections/…
# P6: apps/web/src/app/place/[slug]/{about,photos}/page.tsx
#     components/place/shells/EditorialShell.tsx (reuse entry bag builder)
apps/api/src/lib/surface-section-keys.ts   # SECTION_KEYS + SECTION_PAGES + editable-field allowlists, keyed by surface
apps/api/src/routes/storefront-layouts-settings.ts   # +sections zod/GET filter/PUT sanitize
# P5: directory-entry options route gets the same +sections handling
apps/api/prisma/migrations/NNN_storefront_sections.sql
apps/web/src/app/t/[tenantId]/settings/storefront/…   # Pages & Sections editor panel
# P5: DirectorySettingsPanel gains the same panel
```

Modified: `apps/web/src/app/tenant/[id]/about/page.tsx` (renders via shell+registry), `StorefrontHeader` (`nav` prop), `schema.prisma` (via db pull).

## 8. Open questions

1. **Config delivery:** extend `getPublicTenantInfo` payload vs dedicated `storefront-pages` endpoint — pick at P1 based on payload size (nav needs the whole page map regardless).
2. **Home page order** — preserve `StorefrontClientWrapper`'s exact current section order as `home` defaults (audit it when P3 starts).
3. **Pillars icon set** — fixed lucide icon enum in props (`heart`, `star`, `leaf`, `package`) vs free emoji field; enum recommended.
4. **`/shop` as a page** — reference has it as a first-class nav item; we currently treat it as the home catalog (`?view=catalog`/anchor). If it becomes a real `PageKey` later, the page model supports it — decision deferred.
5. **Section duplication across pages** — e.g. `find-us` on both `contact` and `about`: allowed (independent instances) or shared? Independent keeps config simple; revisit if merchants report drift between copies.
6. **Directory `premium` variant** — does `PremiumShell` inherit editorial's chrome or get bespoke nav? Decide at P5 with a visual pass.
7. **Place layout set** — single `editorial` today; if place grows variants, shells fill in per-variant like storefront did.
