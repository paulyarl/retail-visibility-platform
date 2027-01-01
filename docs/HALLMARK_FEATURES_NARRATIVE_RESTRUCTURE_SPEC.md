# Hallmark Features Narrative Restructure Spec

**Status:** Draft — narrative and information-architecture proposal requiring approval before implementation  
**Date:** 2026-12-10  
**Scope:** Public marketing/information surfaces, especially the monolithic `/features` page  
**Design context:** Hallmark platform redesign, Terrazzo direction, settled hero / slab navigation / bento grid / colophon footer  
**Primary implementation target:** `apps/web/src/app/features/page.tsx` and the public routes it should delegate depth to

---

## 1. Purpose

Restructure the platform's public capability story so it fits the Hallmark redesign as **one cohesive narrative system**, not a single accumulating features page.

The current `/features` page is 3,138 lines and functions as several documents at once:

1. platform promise and problem narrative;
2. catalog onboarding and scanning proof;
3. online-presence surface overview;
4. trial and pricing;
5. commerce/payment mechanics;
6. multi-location organization model;
7. market positioning, competitive moat, mission, capability matrix, and growth journey.

Each of those statements is potentially true. The problem is that they are presented as one uninterrupted marketing scroll. That makes the sophisticated capability model harder to perceive, not easier.

This spec breaks the monolith into focused public surfaces arranged around one causal model:

> **Found → Claimed → Connected → Visible → Chosen → Measured**

In merchant-facing language:

1. **Found** — your business may already be listed from public information.
2. **Claimed** — verify and correct the public record.
3. **Connected** — connect your inventory or catalog once.
4. **Visible** — choose where real products appear.
5. **Chosen** — shoppers discover, inquire, reserve, buy, or pick up.
6. **Measured** — visibility activity reports back as evidence of demand.

Multi-location operation is treated as a horizontal **Scale** capability across the model, not as a seventh consumer-facing stage.

---

## 2. Constraints and truth sources

### 2.1 Hallmark constraints

This restructure must fit the approved Hallmark/Terrazzo direction rather than reopen visual design.

- Use the platform-documented colors where they conflict with the generic Terrazzo palette.
- Use the established type system: Syne for display, Onest for body, JetBrains Mono for specification/evidence details.
- Prefer square corners, 2px ink rules, hard offsets, specification tables, and restrained ink bands.
- No gradients as structural decoration, no generic rounded SaaS cards, no invented testimonial or metric blocks.
- End public narrative pages with real artifacts where possible: a real listing, live storefront, directory record, product record, or surface map.
- Maximum two ink bands per page.
- Labels, captions, table heads, navigation items, and stage labels are sentence case or lower case, untracked. Do not introduce tracked-caps eyebrows or inert chips.
- Diagrams are permitted only when they document a real system or real data and are named as diagrams; decorative drawn illustration is not a substitute for product evidence.
- Do not hide essential long-form content inside collapsible `<details>` merely to manage page length (for example, the existing `<details>` wrapper around the inventory-comparison section in `features/page.tsx`). Move it to the correct surface instead.
- Respect Hallmark hero and screen economy: hero headline ≤ 7 words (≤ 50 characters), one supporting sentence ≤ 12 words, primary action visible at `1280 × 800` without scrolling, and no emoji icons (including `⚡` in legacy footers). Where specification tables or capability matrices exceed the ~450-word editorial ceiling, record an explicit Floor/Reflex waiver in the CSS stamp rather than silently bloating prose.
- Account for the existing Hallmark CSS layer (`apps/web/src/app/vs-home-redesign.css`, imported by `globals.css`): `--vs-*` tokens and `.vs-features-page` selector overrides already exist. New routes must consume clean semantic tokens rather than relying on brittle legacy class-attribute overrides (`[class*="bg-gradient"]`, `section:first-of-type { min-height: 62svh }`).

### 2.2 Copy-lock constraint

The Hallmark implementation rule currently treats copy as verbatim-locked. This spec intentionally proposes **copy reorganization and selected copy replacement**. Therefore:

- Pure extraction/migration of existing sections may happen verbatim as a first implementation slice.
- The canonical narrative copy in §6 must be explicitly approved before replacing existing copy.
- No pricing, tier, entitlement, legal, or factual claim may be rewritten as prose unless it remains traceable to the machine or operational source of truth.

### 2.3 Capability and pricing truth

`shared/tier-contract.json` remains the source of truth for:

- tier keys and ordering;
- display names;
- pricing;
- inheritance;
- capability modules;
- surface inventory.

Public narrative may explain what those capabilities mean, but must not duplicate or override machine truth. Prices and tier names must render through the existing tier pricing/display utilities, not hand-typed strings.

Narrative and claims must also reconcile with the existing messaging canon:

- `docs/PLATFORM_COPY_PLATFORM.md` — positioning, audience, three-beat promise, voice rules, claims ledger, and the “leave out / progressive disclosure” model.
- `docs/PLATFORM_STRATEGY_V3.md` — canonical layer model and commercial strategy.
- `docs/PLATFORM_ROOT_COPY_ALIGNMENT_SPEC.md` — prior public-copy alignment decisions and drift inventory.
- `docs/LocalBiz/directory_presence_progressive_upgrade_spec.md` — seed → claim and Entry Presence triad behavior.
- `docs/LocalBiz/VISIBLE_SHELF_DIRECTORY_PLACE_ABOUT_SPEC.md` — existing business-model clarity spec; already designates `/place/about` as the preferred canonical About/How-It-Works route and requires `/directory/about` not to drift as a separate narrative.
- `docs/LocalBiz/CONNECT_LADDER_COPY_SPEC.md` — canonical claim → connect → live ladder, connect terminology, `/place/about` pre-claim role, and post-claim state gate.

If this spec appears to conflict with those documents, the conflict must be resolved explicitly rather than implemented silently. In particular, the six-stage model in this spec is explanatory architecture; it must not erase the already-established three-beat front promise or the tested claim → connect → live ladder already present on `/place/about`.

Trial mechanics, read-only fallback behavior, SKU limits, commerce modes, and payment claims require verification against the implementing services and entitlement resolver before copy approval. The presence of copy in the current `/features` page is not evidence that the underlying behavior is current. Known drift already observed in the codebase:

- `shared/tier-contract.json` places `chain_starter`, `chain_professional`, and `chain_enterprise` in `inactive_legacy` and deliberately omits them from the canonical active `pricing` map, while the legacy web copy in `apps/web/src/lib/tiers/tier-features.ts` still defines chain prices (`chain_starter` 199, `chain_professional` 1999, `chain_enterprise` 4999) and `features/page.tsx` renders a Chain Pricing block (`TIER_PRICING.chain_starter`, hardcoded `$1,999/mo`, `$4,999/mo`). Active multi-location pricing must be verified against `organization` / `enterprise` and the billing resolver before `/features/multi-location` publishes any price figures.
- `features/page.tsx` lists `75` products indexed on `Nearby` (`discovery`) and `200` on `Storefront+` (`storefront`), whereas `PlaceAboutClient.tsx` lists `200 inventory items` across `presence`, `discovery`, and `storefront`. Both must be reconciled against the entitlement resolver before Slice 3 copy approval.
- `AGENTS.md` still contains a stale summary line (`presence` $39 / "Storefront+", `discovery` $29 / "SWIS"); `shared/tier-contract.json` is canonical (`presence` $29 / "Storefront", `discovery` $29 / "Nearby", `storefront` $59 / "Storefront+").

### 2.4 Existing route compatibility

Existing public references must continue to work:

- `/features#pricing` is referenced by `LandingHero`, `PublicFooter`, `FeaturesShowcase`, and `/solutions/clover-storefront`.
- `/features#qr` is referenced by Pinterest campaign configuration in `apps/web/src/lib/pinterest/pinCampaigns.ts`.
- `/place/about` is the canonical About/How-It-Works and pre-claim activation page; `/directory/about` must remain reachable only as a redirect or shared/canonical render, not as a competing narrative.
- `/solutions/*` pages are currently campaign-oriented landing pages, not canonical capability documentation. Do not treat them as the canonical feature-detail layer without a separate decision.

### 2.5 Seed/claim operational truth

The seed → claim system is already implemented and has stricter truth boundaries than the current marketing copy suggests. Public narrative must align with the operational model documented in the `directory-presence-seed-claim` skill and implementing services:

- `directory_presence` is an invite-only, zero-price, visibility-only gateway tier. It is not a paid trial and must not enter trial-expiry language.
- The five free product slots are a **claim incentive**. Unclaimed seeds publish no operator-written products; the data layer forces such products inactive. Do not use unclaimed listing pages as if they already demonstrate a merchant-connected catalog.
- Seed tenants are real tenant rows in `directory_seed` standing. A successful claim flips the tenant to independent standing while keeping the free gateway tier until the owner chooses an upgrade.
- Seed/listing state is operational (`draft`, `published`, `invited`, `claimed`, `suppressed`), not just marketing copy. Draft/suppressed states are visibility-contract states and must not appear as public proof.
- Public fields require provenance. A field must not render publicly without a provenance row allowed for public display; hours are omitted unless sourced. Sourced attributes carry platform, URL, and as-of evidence and must never be inferred from category labels.
- SNAP/EBT is especially constrained: it may be presented only as reported evidence with an as-of date and allowed evidence source. Never infer it from cuisine, category, or neighborhood.
- Claim verification is not always instant or uniform. Depending on token binding, the flow can require a bound-email OTP, operator approval, claimant email verification, or manual phone verification. Public copy and claim-flow states must not promise a one-click claim experience.
- The claim accept response already embeds the Entry Presence upgrade preview, and the success screen renders the three peer modes. The restructure must use that existing handoff rather than inventing a parallel upgrade narrative.
- Post-claim Google Business Profile content (reviews, posts, photos) is conditional on both capability entitlement and merchant display settings. Do not imply every listing or storefront publicly surfaces GBP content.
- The model's non-goals remain binding: no contested identity seeding, no invented hours/ratings/EBT claims, and no use of demo tenants as seeded prospects.

These details are internal implementation truth. Public pages should translate them into trustworthy merchant/shopper language without exposing table names, tier keys, or operator workflow jargon.

---

## 3. Narrative architecture

### 3.1 Canonical model

The platform's public truths should be organized as a causal chain:

| Stage | Merchant meaning | Platform mechanism | Primary proof artifact |
|---|---|---|---|
| Found | “You may already be listed.” | Seeds assembled from public information | Directory/place listing |
| Claimed | “Make the public record authoritative.” | Ownership verification, correction, categories, description, product-line and store-feature confirmation before inventory | Claimed/corrected listing state |
| Connected | “Connect the real catalog once.” | Clover/Square sync, NRS pricebook, manual item wizard, merchant-built CSV, barcode/POS normalization where applicable | Product/catalog record and first free starter slots |
| Visible | “Choose where products appear.” | Directory/place page first, then Google surfaces, storefront, QR, domains | Live place page, map, Google surface, storefront |
| Chosen | “Turn discovery into action.” | Inquiry, reservation, deposit, payment, pickup | Shopper action or checkout artifact |
| Measured | “See what visibility produced.” | Analytics, sync health, attribution, reporting | Visibility/reporting dashboard artifact |

The model is not a replacement for the internal layer model. It is the public translation of it:

| Public stage | Internal/platform concept |
|---|---|
| Found | seeding, directory presence, public evidence |
| Claimed | claim flow, verification, owner correction, pre-inventory merchant-controlled listing data |
| Connected | catalog ingestion, POS integration, NRS/manual/CSV paths, inventory sync |
| Visible | Entry Presence triad, distribution surfaces, domains, Google/SWIS |
| Chosen | commerce modes, fulfillment, payment, pickup |
| Measured | analytics, attribution, sync health, operator visibility |
| Scale | organization/multi-location inheritance and operations |

### 3.2 Content hierarchy for every public surface

Each surface should use the same order, at different depths:

1. **Promise** — the outcome this surface supports.
2. **System** — where it sits in Found → Claimed → Connected → Visible → Chosen → Measured.
3. **Proof** — a real artifact or evidence, not an invented testimonial.
4. **Choice** — what the merchant controls or selects.
5. **Depth** — the specific capabilities underneath.
6. **Action** — the next contextually correct step.

The current page often jumps from promise directly into depth. The missing middle is system and proof.

### 3.3 Reconciliation with the established three-beat promise

`docs/PLATFORM_COPY_PLATFORM.md` already defines a compact front-story in three beats. The six-stage model must sit underneath it, not compete with it:

| Established front beat | Narrative stages |
|---|---|
| You're already halfway there | Found → Claimed |
| Show up where shoppers look | Connected → Visible |
| Turn discovery into sales | Chosen → Measured |

The front page should still feel like one simple promise. The six-stage chain is the explanatory skeleton used by `/place/about`, `/features`, detail pages, diagrams, and state-aware flows. Do not paste all six labels onto every card or section.

The activation ladder already tested on `/place/about` sits inside that skeleton:

| Activation ladder | Narrative stages |
|---|---|
| Claim your page | Found → Claimed |
| Connect your inventory | Connected |
| See it live | Visible |
| Optional commerce/measurement | Chosen → Measured |

Do not replace the activation ladder with the six-stage chain on pre-claim surfaces. The ladder is the merchant-action script; the six-stage chain is the system explanation.

### 3.4 Audience and surface hierarchy

The copy platform names two audiences: the local business owner is primary, and the shopper is secondary. The restructure must preserve that distinction:

- merchant-facing surfaces sell the visibility system and the next correct action;
- shopper-facing surfaces prove the directory by letting people browse;
- a public listing can serve both, but its state and CTA must not confuse the two.

The platform pivot also matters: VisibleShelf chose to **own the surface**, not merely resell someone else's distribution. Therefore the surface hierarchy is not flat:

1. **Platform-owned proof and gateway:** the directory, public listings, platform storefronts.
2. **Distributed external visibility:** Google Search, Shopping, Maps, Business Profile, and related surfaces.
3. **Merchant-controlled addresses:** custom domains and merchant websites that can coexist with the platform.

UENI-style coexistence does not contradict the own-the-surface pivot. The platform can respect an existing website while still insisting that the authoritative visibility layer should be structured, synchronized, and measurable rather than a static artifact.

### 3.5 State-aware rendering beyond marketing pages

The narrative should also render as state, not only as copy:

| Visitor/context | Correct rendering |
|---|---|
| Unauthenticated first-time visitor | Compressed whole-model narrative and proof |
| Shopper | Directory/products/storefront content, not capability marketing |
| Unclaimed business page visitor | Found state, provenance, and claim/correction path; no connected catalog or owner endorsement implied |
| Owner in claim flow | Found complete, Claimed current in the correct verification state (OTP, operator review, email confirmation, or manual phone verification), Connected next |
| Claimed tenant without catalog | Claimed complete, Connected current, free-product-slot incentive where accurate, Visible next |
| Tenant with catalog | Connected complete, surface selection/current visibility state |
| Tenant with commerce enabled | Chosen/measurement state and operational next actions |
| Organization/chain operator | Scale state across locations |

Authenticated dashboard and upgrade flows are outside this document's visual scope, but the same stage model should be reused there rather than inventing a separate progress language. This spec must not make the public homepage less useful for authenticated users; visitor narrative and tenant state need distinct slots.

---

## 4. UENI lessons and evidence imagery

The UENI analysis is not merely competitive context. It exposes several merchant expectations and positioning risks that should shape the restructured public surfaces.

This section is directional for platform copy and information architecture. It does **not** mean public pages should name UENI or use third-party screenshots by default. Direct competitor comparison is a separate legal/brand decision.

The His Grace African Grocery Store / UENI example that motivated this analysis is internal strategic evidence. It must not become a public case study, screenshot, sales endorsement, or implied dissatisfied customer without explicit permission and a separate review. It can inform positioning, detection logic, outreach strategy, and internal examples without being used as public proof.

### 4.1 UENI lessons translated into public-surface requirements

| UENI lesson | Public-surface implication | Primary surface |
|---|---|---|
| Hosted-subdomain merchants are warm prospects, not weak prospects. | Do not lead with “you need a website.” Lead with “your existing effort can become visible, synchronized product truth.” | `/`, `/place/about`, `/features/visibility` |
| UENI validates the done-for-you expectation. | Do not imply merchants must configure a complex visibility system themselves. Emphasize claim-first activation and any real assisted workflows that exist, without inventing concierge service. | `/place/about`, `/features/catalog`, claim flow |
| A website artifact is not visibility infrastructure, but it can still be successful functional presence. | Do not treat a website with zero real products or aisle categories as failed presence. Contrast presence with synchronized business truth, product data, distribution, and measurement. | `/place/about`, `/why-visibleshelf` |
| The platform can coexist before it displaces. | Acknowledge existing websites as usable evidence or destinations. The platform can sit beside them before replacing them. | `/features/visibility`, `/features/storefront` |
| Google Business Profile is part of the visibility loop. | Present Google surfaces as part of claim → correction → catalog → distribution → measurement, not as a disconnected integration checkbox. | `/features/visibility` |
| Recurring value needs a service/operations wrapper. | Show monitoring, repair, synchronization, and reporting only where those capabilities actually exist. Do not invent concierge or monthly-service promises. | Measured sections across detail pages |
| Measurement and attribution are strategic requirements. | Every visibility surface should close the loop with what can honestly be measured. If measurement is not yet available, do not imply it is. | `/place/about`, `/features/visibility`, `/features/commerce` |
| The defensible difference is retail/product truth. | Keep catalog, inventory, product structure, local assortment, and pickup/commerce context at the center of the story. | All feature detail pages |
| Hosted subdomains reduce friction but are not full ownership. | Present platform/subdomain addresses as useful activation surfaces while preserving a clear custom-domain path. | `/features/storefront` |
| Generic horizontal positioning is the trap. | VisibleShelf should sound retail-specific: shelves, products, inventory, nearby shoppers, pickup, counter action. | `/`, `/features`, all detail heroes |
| Presence, product visibility, commerce, and scale are selectable surfaces, not a winner-take-all website model. | Present an options menu backed by real entitlements and pricing. Merchants may keep an existing website while adding the missing visibility layer. | `/features`, `/features#pricing`, `/features/storefront` |
| Merchants differ in buying mode: some are budget-conscious, some reject subscriptions, and some prefer bounded one-time help. | The decision experience must expose free, one-time, subscription, and assisted modes only where billing/operations truly support them. | `/features#pricing`, decision matrix, upgrade flows |

The platform already has an operational counterpart to this lesson: website-host classification and the host registry distinguish builder subdomains from social/third-party hosts, and audit/outreach surfaces use states such as `builder_subdomain` and signals such as `WC_BUILDER_SUBDOMAIN`. Those are internal evidence labels. Public copy should translate the consequence, not expose the taxonomy: a merchant should hear that their existing effort can become owned, synchronized visibility, not that they were classified by an internal detector.

This also means the narrative spec must not redefine host-classification semantics. It only determines how their implications are expressed publicly.

### 4.2 Copy posture implied by UENI

The restructured copy should use an **“already online, but not yet visible”** lane where appropriate:

> The merchant may already have a website, a hosted subdomain, a Google profile, or a catalog somewhere. The question is not whether an artifact exists. The question is whether accurate business and product truth is synchronized across the places nearby shoppers actually search, browse, and act.

That posture avoids three weaker positions:

- “You need a website” — often false or insulting;
- “We are another website builder” — strategically weak;
- “Replace everything you use” — high-friction and unnecessary.

### 4.3 Presence, surfaces, and buying modes

The partnership lesson is sharper than “websites are insufficient.” A merchant website can perform **functional presence** successfully even when it does not list a single real product, aisle, or category. Presence and merchandise visibility are separate jobs.

The public narrative should therefore distinguish three layers:

1. **Functional presence** — a legitimate web page exists and can support contact, location, legitimacy, or basic discovery.
2. **Operational visibility** — business facts are accurate, owned, corrected, and current.
3. **Merchandise visibility** — real products/categories/inventory become structured, discoverable, actionable, and measurable.

VisibleShelf does not need to disprove the value of existing websites. It completes the layer those websites usually do not carry: the real shelf. The correct positioning is **coexist before displacement**.

This also means positioning should not pick a single winning website model. The platform should present an **options menu**:

| Merchant need | Surface option | Role |
|---|---|---|
| Be findable and correct the record | Claimed listing / place page | Functional and operational presence |
| Make products visible | Google visibility, directory discovery, product surfaces | Merchandise visibility |
| Own a storefront | Platform storefront, subdomain, custom domain | Merchant-controlled surface |
| Keep an existing website | Coexisting brochure/presence site plus VisibleShelf product truth | Complementary surface |
| Sell, reserve, or support pickup | Commerce and pickup capabilities | Transactional surface |
| Scale locations | Multi-location organization controls | Scale layer |

The options menu has a second dimension: **buying mode**. Merchants may be budget-conscious, subscription-averse, willing to pay once for bounded help, or willing to pay recurringly for continuously maintained visibility. The restructure must not force all merchants into one subscription-shaped decision.

Bounded one-time payment is naturally suited to setup deliverables such as catalog import, listing optimization, QR/poster setup, storefront configuration, or migration assistance. Recurring payment is naturally suited to ongoing obligations such as hosting, synchronization, freshness, measurement, checkout operations, distribution maintenance, and support. The honest commercial posture is:

> charge once for bounded setup where possible; charge recurringly only where the platform keeps working every month.

This is a commercial-architecture requirement, not a copy license. The matrix and pricing surfaces must not advertise one-time, assisted, or service options unless billing, entitlement, and fulfillment systems support them.

**Naming collision to resolve in Slice 6 (decided 2026-12-16):** the Entry Presence triad's `mode` field (`ENTRY_PRESENCE_MODES` in `DirectoryPresenceUpgradeOptionsService`, mirrored in `presence-modes.ts` / `FeaturesShowcase`) carries `'commerce' | 'google' | 'platform'` — those are **surface** identifiers (visibility priorities), not buying modes. The true mode axis (free / one-time setup / subscription-maintained / assisted) does not exist yet. Do not reuse the `mode` field name for buying modes; either rename the triad field (e.g. `surface_key`) or namespace the new axis (e.g. `buying_mode`) when the decision matrix lands.

### 4.4 Actual screenshot imagery: value and rule

Actual screenshots **do provide value** to the restructured copy surfaces because the platform's strongest advantage is that its model can be shown, not merely claimed. They make abstract transitions legible:

- public information → listing;
- unclaimed → claimed/corrected;
- catalog/inventory → structured product record;
- product truth → map/Google/storefront surface;
- discovery → inquiry/reservation/purchase/pickup;
- activity → reporting.

However, screenshots only create trust when they are treated as **evidence artifacts**. A screenshot without source, state, date, caption, or a live-artifact link becomes decoration and can reproduce the same credibility problem as generic SaaS illustrations.

### 4.5 Evidence-artifact standard

Every screenshot used in the public narrative should carry machine-readable or editorial metadata:

| Field | Requirement |
|---|---|
| `artifactType` | listing, evidence report, map, product record, storefront, checkout, report, dashboard, etc. |
| `narrativeStage` | Found / Claimed / Connected / Visible / Chosen / Measured / Scale |
| `sourceUrl` | live canonical URL when public, or authenticated-surface label when not |
| `capturedAt` | capture date |
| `state` | demo, approved merchant example, unclaimed public listing, claimed listing, authenticated preview |
| `caption` | what the image proves, not marketing adjectives |
| `alt` | accessible description of the meaningful content |
| `sensitivity` | whether PII, private metrics, or merchant-confidential data required redaction |
| `approval` | whether merchant approval is required and confirmed |

Use real artifacts only when their state is represented honestly:

- Do not use an unclaimed merchant as an implied endorsement or case study.
- Prefer a platform-owned demo tenant or an approved merchant example for walkthrough sequences.
- If using public listing imagery, make the unclaimed/provenance state visible rather than hiding it.
- Redact private metrics, contact details, access tokens, internal notes, or personally identifying information.
- Do not use third-party UENI screenshots on public marketing pages without a specific legal/brand decision.

### 4.6 Screenshot roles by narrative stage

| Stage | Best screenshot artifact | What it proves |
|---|---|---|
| Found | Public listing or seed evidence view | The business can already be found in the platform's public evidence layer |
| Claimed | Claimed/corrected listing state or verification progress | Ownership and correction change the truth state |
| Connected | Product/catalog record with source/freshness detail | Real assortment becomes reusable structured product truth |
| Visible | Product map, Google surface, directory result, QR destination | Product truth reaches shopper-facing surfaces |
| Storefront/address | Same store at platform path, subdomain, custom domain | Surface ownership and addressing flexibility |
| Chosen | Inquiry, deposit, checkout, pickup, or order artifact | Discovery can become action |
| Measured | Reporting/dashboard artifact | Visibility produces inspectable operational evidence |

### 4.7 Screenshot usage by surface

| Surface | Screenshot policy |
|---|---|
| `/` | One or two high-signal artifacts inside the bento grid; prefer live links or compact cropped proof panels over large image blocks |
| `/place/about` | Best use of a sequence: ideally the same demo/approved business moving through the stages so the system reads as one causal story |
| `/features` | Small proof thumbnails inside capability chapter cards; no screenshot wall |
| `/features/catalog` | Product-record/catalog-ingestion artifact as the hero proof, plus one before/after crop if accurate |
| `/features/visibility` | Map/directory/Google-surface proof; annotate the surface rather than relying on raw screenshots |
| `/features/storefront` | Real storefront and three-address proof artifact |
| `/features/commerce` | Shopper-action artifact only if it reflects current production behavior |
| `/features/multi-location` | Organization/propagation diagram first; screenshots only where they clarify actual UI |
| `/why-visibleshelf` | Diagrams and evidence tables are usually stronger than screenshots; use artifacts selectively as proof of network/system depth |

### 4.8 Capture and maintenance rules

- Prefer cropped product/UI evidence over full-browser chrome unless the browser context is essential.
- Capture desktop and mobile variants only when layout meaningfully changes the evidence.
- Redesign mockups and `.hallmark/after/*` captures are design evidence only. They must not be presented as live product proof unless the design is implemented, recaptured from the running product, and labeled accurately.
- Compress images, set intrinsic dimensions, and provide meaningful `alt` text. Use lazy loading below the first viewport; if a hero artifact is the LCP candidate, prioritize it deliberately instead of applying one rule blindly.
- Prefer `next/image` or an equivalent responsive image pipeline where it does not distort the artifact. Do not upload full-page screenshots when a focused crop proves the point better.
- Store derivative marketing assets deliberately rather than ad hoc; a suitable target is `apps/web/public/images/marketing/evidence/`.
- Maintain an evidence-artifact manifest near the narrative source, for example `apps/web/src/lib/marketing/evidence-artifacts.ts`, so captions, source URLs, state, and approval status stay attached to usage.
- Treat screenshots as time-sensitive evidence. If the underlying UI or artifact changes materially, refresh or remove the image.
- Never let screenshot production block the information-architecture migration. The first extraction slice can use existing live links and panels; evidence imagery can be upgraded in the proof pass.

### 4.9 AI-generated illustrative flows

AI-generated illustrative flows can add value, but their role is different from screenshots:

- **Screenshots prove.**
- **Illustrative flows explain.**
- **Live artifacts let the visitor inspect the truth directly.**

The best use is not decorative AI imagery. It is an AI-assisted, human-refined flow diagram that explains system causality which no single screenshot can capture:

- dispersed public records resolving into one canonical listing;
- claim and correction changing the listing's truth state;
- catalog/POS/manual input normalizing into structured product records;
- one catalog fanning out to directory, Google, storefront, QR, subdomain, and custom-domain surfaces;
- shopper action feeding the measurement loop;
- organization-level settings propagating across locations.

#### Required posture

Use **AI-assisted flow diagrams**, not raw AI-generated marketing art. AI may help storyboard or draft the composition, but final public assets should be rebuilt as clean SVG, HTML/CSS, or vector artwork in the Hallmark visual language.

This distinction matters for the Hallmark imagery gate: a finished flow is acceptable only when it is a **diagram of a real system**, not a drawn picture of an object or scene. Mark it semantically as a diagram with an appropriate `role`, `aria-label`, or enclosing figure caption. Raw generated raster art is not a final asset class for these pages. If any generated raster placeholder is ever used, it must follow the platform redesign rule: approved provider/pipeline, no readable fake brand text, no evidence claims, and a labeled replacement slot.

Final assets should therefore use:

- ink linework and hard-edge geometry;
- Terrazzo/platform colors;
- Syne/Onest/JetBrains Mono typography where text is part of the asset;
- square-corner panels and specification labels;
- restrained annotation rather than glossy, painterly, or generic 3D AI styling.

#### Where illustrative flows fit best

| Surface | Recommended use |
|---|---|
| `/place/about` | Primary home for the six-stage causal flow; illustration can connect the stages before real artifacts prove them |
| `/features/catalog` | Ingestion/normalization pipeline: POS/manual/barcode/CSV → structured catalog |
| `/features/visibility` | Fan-out diagram: one product-truth record → directory/Google/storefront/QR/domain surfaces |
| `/features/commerce` | Shopper-action flow: discovery → inquiry/reserve/pay → pickup/fulfillment → measurement |
| `/features/multi-location` | Inheritance/propagation diagram for organization-scale operation |
| `/` | Compact motif only; do not let illustration displace live proof in the bento grid |
| `/why-visibleshelf` | System/network-effect diagrams are appropriate where claims are conceptual rather than artifact-specific |

#### Prohibited uses

AI illustration must not be used to create:

- fake UI screenshots;
- fake Google Search/Shopping/Maps results;
- fake analytics, attribution, or performance numbers;
- fake merchant endorsements, people, or testimonial imagery;
- fake product photography presented as a real merchant catalog;
- fabricated before/after outcomes;
- visual proof that implies a capability exists when it does not.

#### Pairing rule

An illustrative flow should normally be paired with at least one real evidence artifact or live-artifact link in the same section:

> illustration explains the system; evidence proves the system; the live link lets the visitor inspect it.

If the flow simplifies system behavior, label it as **Illustrative flow** in the caption or adjacent metadata. Do not present it as a literal UI capture.

#### Production workflow

1. Storyboard the narrative transition in text first.
2. Use AI only for composition exploration or draft visual ideation.
3. Rebuild the approved composition as maintainable SVG/HTML/CSS/vector artwork.
4. Fact-check every label against capability and tier truth.
5. Add accessible text equivalents; do not bake essential meaning into image-only text where avoidable.
6. Compress/version the final asset and record it in the evidence/artifact manifest if it is reused across pages.

---

## 5. Target information architecture

### 5.1 Route map

| Route | Role | Narrative stage |
|---|---|---|
| `/` | Compressed narrative and live proof | Whole model |
| `/place/about` | Canonical merchant-facing pre-claim system story: claim → connect → live, business model, free gateway, surface choices | Whole model, Found/Claimed/Connected activation |
| `/features` | Capability atlas, pricing entry point, matrix index | Whole model, decision support |
| `/features/catalog` | Catalog/inventory ingestion and normalization | Connected |
| `/features/visibility` | Directory, Google, QR, and discovery distribution | Visible |
| `/features/hours` | Live open-state computation, weekly/special schedules, holiday-aware status, and surface projection | Visible |
| `/features/storefront` | Hosted storefront, product pages, addressing/domains | Visible |
| `/features/commerce` | Shopper action, deposit/full payment, fulfillment | Chosen |
| `/features/multi-location` | Chains, organizations, inheritance, propagation, chain pricing | Scale |
| `/why-visibleshelf` | Positioning, moat, market rationale, platform principles | Proof/positioning |
| `/directory` | Live network proof, search/browse/map surface, shopper door | Found/Visible proof |
| `/directory/about` | Legacy compatibility route only; redirect to `/place/about` or render shared content canonicalized to `/place/about` | Compatibility |
| `/directory/claim/:token` | Stateful ownership-verification and claim handoff surface | Found → Claimed → Connected |
| `/directory/add-business` | Free-listing request path for businesses not already seeded; must not masquerade as claim for existing seeds | Found/Claimed entry |
| `/place/*` and seed reports | Stateful live instances of the model | Found/Claimed/Connected/Visible |
| `/tenant/*` and public storefront instances | Live owned-surface proof and shopper action instances | Visible/Chosen proof |

**Role distinction:** `/place/about`, `/directory/about`, and `/place/[slug]` are complementary but not interchangeable. `/place/about` is the **canonical merchant-facing system story and pre-claim activation page** — the existing tested surface that explains claim → connect → live, the free starter shelf, surface choices, and the business model. `/directory/about` is a **legacy compatibility route** that must not maintain a separate narrative; it should redirect to `/place/about` or render the same shared content with canonical metadata pointing at `/place/about`. `/place/[slug]` is the **live instance of the system** — the stateful evidence for one actual business at its current point in Found → Claimed → Connected → Visible.

### 5.2 Why `/place/about` is canonical, and why `/how-it-works` must not become a competing document

The earlier draft of this spec proposed a new `/how-it-works` page as the canonical explainer. That was a gap: `/place/about` already exists, already carries the retailer-facing pre-claim story, is linked from place pages and claim flows, and is protected by `place-about-connect.test.ts` for the connect-ladder contract.

The correct target is therefore:

- `/place/about` becomes the canonical public system/activation page.
- `/directory/about` is consolidated into it rather than retained as a second source of truth.
- `/how-it-works` is **not created as a separate narrative document** in this restructure. If the navigation label or URL is needed for information-scent reasons, implement it only as an alias/redirect or shared render canonicalized to `/place/about` — never as a third independently maintained explanation.

This preserves the existing `VISIBLE_SHELF_DIRECTORY_PLACE_ABOUT_SPEC.md` route decision and prevents the exact drift problem the restructure is meant to solve.

`/features` remains a capability atlas and decision surface. It should not carry the entire causal narrative either. `/` compresses the model; `/place/about` explains and activates it; `/features` indexes capability depth; detail pages prove it.

### 5.3 Pricing remains at `/features#pricing` initially

Do not introduce a separate `/pricing` route in the first implementation slice. Too many existing public links depend on `/features#pricing`, and hash fragments cannot be redirected server-side.

The pricing section should be narrowed and made canonical at `/features#pricing`:

- use the existing `FeaturesShowcase`/tier-contract-driven display as the public tier ladder;
- remove duplicated bespoke pricing-card content that drifts from the fixture;
- retain trial facts and chain-pricing summaries only where they are current;
- move detailed chain pricing mechanics to `/features/multi-location`.

A future `/pricing` route can be considered after the information architecture stabilizes, but it is out of scope for this spec.

### 5.4 Measurement route decision

Do not create `/features/measurement` in the first slice. Measurement is a canonical narrative stage, but the public evidence for attribution and reporting needs a product audit before it can support a standalone page without overclaiming.

Until that audit is complete:

- measurement appears as a closing loop inside `/place/about`;
- catalog, visibility, and commerce pages include only measurement claims they can substantiate;
- the capability matrix remains the reference for currently exposed analytics capabilities;
- the open question in §21 tracks whether a dedicated measurement surface should be added later.

This is a deliberate truth-preserving asymmetry, not a missing chapter.

### 5.5 Adjacent solution, compare, and guide surfaces

Existing `/solutions/*`, `/compare/*`, and `/guides/*` routes (including `/guides/google-visibility-checklist`) are adjacent acquisition surfaces, not part of the canonical feature-depth architecture. Several are campaign landers built through `PinterestLandingPage`; some use `https://placehold.co/...` placeholder imagery (including in `og:image` / `twitter:image` metadata), bake `| VisibleShelf` into `title` (causing double-suffixed titles under the root `title.template`), and carry campaign-specific claims. They must not be treated as proof artifacts or canonical capability documentation.

They still matter because search engines and campaign visitors can reach them. Before the new architecture is considered complete, inventory these routes and decide:

- whether each remains campaign-only;
- whether it should be excluded from primary navigation and footer/colophon links;
- whether canonical links or internal cross-links should point to the new feature detail pages;
- whether indexation/metadata needs adjustment;
- whether placeholder imagery or unsupported comparison claims violate the real-material-first rule badly enough to require immediate cleanup.

This spec does not rewrite those routes. It does require that they not undermine the new canonical narrative.

### 5.6 About-route consolidation and trust content

`/place/about` is the canonical public explanation. `/directory/about` must not remain a parallel trust document with independent copy. It should either:

1. redirect to `/place/about`; or
2. render the same shared About content while declaring `/place/about` as the canonical URL.

The shared `/place/about` experience must include a provenance/trust module — potentially anchored at `/place/about#listing-provenance` — deep enough to answer the trust objections that `/directory/about` previously owned:

- explain that listings can be assembled from public information before owner signup;
- distinguish unclaimed, invited/pending-claim, claimed, corrected, suppressed/removed, and catalog-connected states in public language;
- explain provenance: public fields require evidence, sourced attributes carry source/as-of context, and hours are omitted unless sourced;
- explain that SNAP/EBT, where shown, is reported evidence rather than inference from category or cuisine;
- explain claim verification honestly: owner-contact confirmation, operator review, email confirmation, or manual phone verification may apply depending on the claim token;
- explain what changes after claim: the owner can correct the record, control pre-inventory listing facts, use the free gateway, and choose the next Entry Presence surface;
- explain both free entry paths: claim an existing seed or request a missing business through `/directory/add-business`, with review/publication expectations stated accurately;
- do not promise that unclaimed seeds already display products, reviews, posts, photos, or owner-authored content;
- link contextually to `/directory` or `/place` for live browsing.

This consolidation follows `VISIBLE_SHELF_DIRECTORY_PLACE_ABOUT_SPEC.md`: one shared About/How-It-Works content source, with `/place/about` as preferred canonical route. If trust content becomes too long for the activation page, prefer a clearly linked section/anchor or appendix within the same canonical content source over reviving `/directory/about` as a separate narrative.

---

## 6. Canonical narrative copy proposal

The following copy is **approval-required** and should be treated as the canonical narrative source once accepted.

### 6.1 Compressed version for `/`

> **Found from public evidence. Claimed by you. Connected to your real inventory. Visible where nearby shoppers search. Chosen at your counter. Measured as demand.**

Supporting paragraph:

> Your shelf already has a public trail. VisibleShelf assembles public business information into a listing you can claim. Verify the details, connect your catalog once, and choose where real products appear: in the directory, on Google, on a hosted storefront, or on your own address. When shoppers act, the visibility loop should help you understand what discovery is producing.

### 6.2 Canonical version for `/place/about`

> **Local retail visibility starts before a merchant signs up.**  
> VisibleShelf assembles what is publicly known about a business into a free listing. The owner can claim that listing, correct the record, and control the pre-inventory facts shoppers rely on — categories, product lines or staples, store features, and the public description. When ready, the owner connects inventory through whichever path exists: Clover, Square, an NRS pricebook, manual entry, or a merchant-built CSV. From there, the same product truth can appear first on the merchant's page and then across directory, Google, hosted storefront, or custom-address surfaces where enabled. Shopper discovery can become a call, visit, inquiry, reservation, purchase, or pickup. The loop is complete when the merchant can review what visibility produced.

This canonical system copy must render through the existing activation ladder rather than replacing it:

> **Claim your page. Connect your inventory. See it live.**

The ladder has three important truth rules inherited from `CONNECT_LADDER_COPY_SPEC.md`:

1. **Connect** is the single merchant-facing verb across Clover, Square, NRS pricebook, item wizard/manual entry, and merchant-built CSV. These are alternative paths, not a checklist.
2. Claiming unlocks control before inventory: product lines/staples, store features, description, categories, and basic public facts can be corrected before a full catalog exists.
3. “Live” is two moments: products can appear on the merchant's page quickly, while Google visibility is days-to-weeks and controlled by Google. Do not collapse those promises.

Before approval, these copy blocks must pass two reviews: the existing claims ledger in `docs/PLATFORM_COPY_PLATFORM.md` and the measurement/attribution audit identified in §21. If current instrumentation cannot support the measurement sentence, the sentence must be weakened or withheld rather than published optimistically.

### 6.3 Terminology rules

| Prefer publicly | Use carefully/internal-first | Avoid as leading copy |
|---|---|---|
| listing assembled from public information | seed | seed as unexplained merchant-facing jargon |
| Google Search, Shopping, Maps, or Google surfaces | SWIS as technical/internal label | leading with “Google SWIS” |
| catalog | inventory sync when POS freshness is the point | catalog/inventory/POS used interchangeably |
| connect your inventory | ingestion/import as technical terms | ranking Clover/Square above NRS, item wizard, or merchant-built CSV |
| surface | distribution channel/capability surface | internal capability-key phrasing |
| visibility system | capability architecture | module/veto/inheritance language |
| owner-verified or claimed | verified, where verification state is exact | implying endorsement before claim |
| hosted storefront/site on another platform | builder subdomain as an internal classification | `builder_subdomain`, `WC_*`, or host-registry language in public copy |

---

## 7. `/` homepage fit in the Hallmark layout

The Hallmark homepage anatomy is already defined as **Bento Grid · settled hero · slab nav · colophon footer**. This spec does not redesign the page. It assigns narrative jobs to the existing slots.

### 7.1 Homepage order

1. **Settled hero** — the compressed promise, one merchant-primary action, one proof action, and an audience door:
   - merchant path: find or claim the business page;
   - proof path: see a live storefront or browse real directory proof;
   - shopper path: browse the directory.
2. **Narrative spine band** — the six-stage model in one compact specification rail.
3. **Problem/context tile** — stocked shelves are invisible when product truth is not structured or distributed.
4. **Live directory proof tile** — real listings, real count, map/place entry.
5. **Evidence/provenance tile** — “how we found this business” pattern, linking to `/place/about#listing-provenance` or a real seed report.
6. **Connected catalog tile** — connect once; catalog becomes reusable product truth.
7. **Surface ownership tile** — the existing “One store, three addresses” demonstration.
8. **Surface choice/tier tile** — compressed Entry Presence triad and growth path.
9. **Support/help tile** — assistance without inventing a service package.
10. **Terminal artifact** — per the approved Hallmark swap, end with a real listing/storefront record rather than a code sample.
11. **Colophon footer** — navigation, provenance/trust links, legal/support.

These are bento slots, not eleven independent marketing sections. The implementation should still respect Hallmark's page-level economy: one idea per screen, minimal copy, and no repeated section chrome around every tile.

### 7.2 Homepage rule

The homepage should not attempt to explain every feature. Its job is to make the model legible in under a minute and route the visitor to the correct depth surface:

- merchant does not know platform → `/place/about`;
- merchant wants proof → `/directory` or `/why-visibleshelf`;
- merchant wants capability detail → `/features` chapter cards;
- merchant wants cost/packaging → `/features#pricing`;
- merchant may already be listed → `/directory` search or the canonical claim entry;
- shopper wants to browse → `/directory`.

### 7.3 Homepage state and CTA constraints

The current homepage is not purely a marketing page: `PlatformHomeClient` also renders authenticated dashboard states. This spec applies the full bento narrative primarily to the unauthenticated/public state. Authenticated users should receive the state-aware progress rendering described in §3.5 rather than a repeated acquisition pitch.

CTA language and routing need an explicit implementation decision because existing copy and wiring already drift:

- current hero copy uses **Find your page** while the copy platform describes **Claim your free listing**;
- several existing CTAs use `/directory/add-business`, which may be wrong for a business that already has a seed because it can frame addition rather than claim;
- signup links currently use `withUTM('/auth/signup')` in the features page and must preserve UTM behavior if migrated.

The restructure must not casually normalize all CTAs to `/directory/add-business`. The correct implementation is a CTA-routing audit first, then one canonical action map. Exact labels remain copy-locked until approved.

---

## 8. `/place/about` canonical About/activation page spec

### 8.1 Role

`/place/about` is the canonical merchant-facing public explanation and pre-claim activation page. It already exists, already carries substantial copy, and is already linked from place pages, city pages, directory product surfaces, claim flows, and the powered-by footer. The restructure must treat it as a primary existing surface — not as an accidental campaign page and not as something to be replaced by a newly invented `/place/about` document.

Its job is to answer:

1. What is VisibleShelf for a local retailer?
2. Is my business already listed, or can I request a free listing?
3. What does claiming unlock before inventory?
4. How do I connect inventory through whichever path I actually have?
5. What happens when products are live on my page versus Google?
6. What visibility surfaces or commerce capabilities can I choose later?
7. How does VisibleShelf make money, and what is not being sold?

This page is both system explanation and activation surface. It is not the full capability atlas; that remains `/features`. It is not the live proof instance; that remains `/place/[slug]`.

### 8.2 Existing copy architecture to preserve

The current `PlaceAboutClient` already contains important truths that the Hallmark migration must not flatten:

- the ladder: **Claim your page. Connect your inventory. See it live.**
- one connect verb across Clover, Square, NRS pricebook, item wizard/manual entry, and merchant-built CSV;
- the four mechanisms as alternatives — “whichever you have,” not a checklist and not POS-only;
- page-live and Google-live as separate moments: page quickly; Google in days to weeks;
- claiming unlocks control before inventory: product lines/staples, non-product store features, owner-controlled description, and category management;
- the first-five-products framing as a connect/starter-shelf incentive, subject to entitlement verification;
- the sample shelf explicitly labeled illustrative, not evidence;
- the Entry Presence triad introduced through `CONNECT_CONNECTIVE_LINE`;
- the physical store as fulfillment center / pickup-at-counter advantage;
- CTAs for both finding an existing store and adding a missing store.

These are not generic marketing fragments. Several are contract-tested in `place-about-connect.test.ts`. Hallmark composition may compress and re-layout them, but must not violate the connect-ladder terminology or state gates without updating the underlying copy spec and tests.

### 8.3 Target Hallmark section order

The existing page should be recomposed into the settled Hallmark system rather than merely reskinned. Recommended order:

1. **Settled hero — invisible shelf promise**
   - physical shelves / local shoppers / product-level discovery;
   - primary merchant action: find your store;
   - secondary action: request a free listing if missing;
   - shopper escape: browse local stores.

2. **Claim → Connect → Live ladder rail**
   - compact three-step specification rail;
   - “everything past step three is optional” framing;
   - page-live vs Google-live distinction in the third cell.

3. **Control before inventory**
   - product lines/staples;
   - store features/non-product attributes;
   - owner-controlled description;
   - primary/secondary category shelves;
   - correction and provenance boundaries.

4. **Connect preview / proof contrast**
   - use the existing shelf-slot concept, but keep illustrative labeling explicit;
   - if possible pair it with an approved real artifact or live link;
   - connect mechanisms as a specification table: Clover, Square, NRS pricebook, item wizard/manual entry, merchant-built CSV.

5. **Visibility surfaces / Entry Presence triad**
   - compact peer-mode picker, not a price ladder;
   - use shared `FeaturesShowcase` or tier-contract-driven data where feasible;
   - link to `/features#pricing` for packaging depth instead of duplicating a full pricing page.

6. **Provenance and trust module**
   - public-information listings;
   - claim/correction boundaries;
   - sourced fields, hours, attributes, SNAP/EBT evidence;
   - verification/review expectations;
   - owner-requested missing-business path.

7. **Business model and delivery modes**
   - free gateway;
   - paid visibility/commerce software subscriptions;
   - optional hands-on Marketing Ops services where accurate;
   - no implication of paid placement, guaranteed ranking, or ad-funded directory order.

8. **Store-as-fulfillment advantage**
   - pickup at the counter;
   - no delivery-fleet requirement;
   - basket expansion claims only if supportable or clearly framed as thesis.

9. **How to claim / final action**
   - find existing store;
   - verify ownership through the correct state;
   - connect inventory;
   - request a missing business if not present.

10. **Terminal artifact**
   - end with a real listing/storefront artifact or a clear directory search action, not another abstract gradient banner.

These are content slots, not ten mandatory full-width sections. The final page should still respect the Hallmark economy: merge control/proof/trust blocks where possible and aim for roughly seven to nine major sections including footer.

### 8.4 Copy and claims constraints

- Preserve the connect-ladder contract unless `CONNECT_LADDER_COPY_SPEC.md` is deliberately revised.
- Do not promise instant publication for owner-requested listings; verification/review expectations must match the live `/directory/add-business` flow.
- Do not promise one-click claiming; verification may involve OTP, operator review, claimant email confirmation, or manual phone verification.
- Do not imply the free starter shelf includes checkout, full-catalog browsing, real-time sync, or Google product indexing.
- Do not collapse page-live and Google-live timing.
- Do not imply every merchant has Clover or Square. NRS pricebook, item wizard/manual entry, and merchant-built CSV are first-class alternatives.
- Do not use the sample shelf as evidence; it is an illustrative preview and must remain labeled as such.
- Prices, names, product limits, and entitlement statements must come from the canonical tier source or be removed in favor of a link to `/features#pricing`.
- “No marketplace commission” and similar claims must remain scoped to the exact commerce/offer context in which they are true.
- Marketing Ops services may be mentioned only as optional hands-on help where operationally real; do not invent a bundled concierge service.

### 8.5 Relationship to other surfaces

- `/directory/about` must redirect to `/place/about` or render the same shared content with canonical metadata pointing at `/place/about`. It must not continue as a separate directory-only narrative.
- `/place/[slug]` pages are live state instances. They should link to `/place/about` when the visitor needs the system story, but should not reproduce the entire page.
- `/directory/claim/:token` is the stateful handoff. It should reuse the same ladder/state language post-claim rather than linking to a contradictory marketing story.
- `/features` is the capability atlas. `/place/about` may show the triad and model but should link to `/features` for depth.
- `/why-visibleshelf` carries positioning/moat/thesis. `/place/about` should remain merchant-action oriented.

### 8.6 Explicit exclusions

`/place/about` must not contain:

- the full capability matrix;
- full chain pricing;
- detailed payment-path mechanics;
- market-moat analysis;
- redundant tier-card implementations that can drift from `shared/tier-contract.json`;
- a separate provenance policy document disconnected from `/place/[slug]` evidence states.

Those belong in `/features`, feature detail pages, `/why-visibleshelf`, or the live instance surfaces.

---

## 9. `/features` hub spec

### 9.1 Role

`/features` becomes a **capability atlas**, not a scrolling repository of every argument the platform has ever needed.

It should help a merchant answer:

1. What capability areas exist?
2. Which narrative stage do they support?
3. Which surface or tier opens them?
4. Where do I go for depth?

### 9.2 Target section order

1. **Settled hero**
   - Outcome-led headline.
   - Compact system sentence.
   - Primary CTA: **Find your page**.
   - Secondary CTA: **Compare surfaces** or jump to `#pricing`.

2. **Narrative spine**
   - Compact six-stage rail.
   - Each stage links to the relevant detail page or proof surface.

3. **Capability chapters bento**
   - Connected Catalog → `/features/catalog`
   - Local Visibility → `/features/visibility`
   - Storefront & Addresses → `/features/storefront`
   - Commerce & Pickup → `/features/commerce`
   - Multi-location Scale → `/features/multi-location`
   - Measurement & Operations → distributed links to relevant authenticated/live surfaces

4. **Decision matrix preview**
   - A compact surface × buying-mode selector, not a forced ladder.
   - Surfaces express what the merchant wants: presence, product visibility, storefront, commerce, scale.
   - Modes express how the merchant wants to obtain them: free, one-time setup, subscription/maintained, or assisted/done-for-you where real.
   - Selection highlights compatible combinations and suppresses unsupported combinations; it must not invent symmetrical offers.
   - The first implementation may be contract/static-data derived; the target end state is the DB-backed control plane in §15.4.

5. **Surface picker / Entry Presence triad**
   - Use the shared `FeaturesShowcase` logic where possible.
   - Preserve the principle that the triad is a peer-mode picker, not a simple ladder.
   - Treat the triad as one expression of the larger surface/mode decision model, not as a competing selector.

6. **Pricing at `#pricing`**
   - Keep the anchor.
   - Use tier-contract-driven pricing/display names.
   - Keep trial facts concise and current.
   - Remove duplicated pricing-card implementations that can drift.
   - Explain recurring prices as payment for continuously maintained surfaces; do not imply unsupported one-time or assisted offers.

7. **Capability reference index**
   - Keep the capability matrix as proof of depth, but make it subordinate to the decision matrix and narrative.
   - It should be filterable or grouped by:
     - journey stage;
     - surface;
     - tier;
     - integration;
     - merchant outcome.
   - If full interactivity is out of scope for the first slice, render a compact grouped specification table and link to detail pages.

8. **Growth journey**
   - Retain a compressed version only.
   - It should reinforce movement from free listing → claimed record → connected catalog → surface selection → commerce/scale.

9. **CTA**
   - Find your page.
   - Compare surfaces.
   - See a live storefront.
   - Contact support.

### 9.3 Content budget

The finished `/features` hub should target the Hallmark economy of roughly six to nine major sections **including hero and footer**, not eight marketing sections plus additional chrome. Some of the ordered items in §9.2 should therefore be combined rather than rendered as separate full-width sections:

- narrative spine + capability chapters may be one bento/system section;
- decision matrix + surface picker + pricing should share one decision section;
- growth journey + CTA may close the page together;
- capability reference matrix may be a specification-table section rather than a large marketing block.

The hub should not contain the full long-form versions of:

- catalog onboarding comparisons;
- commitment-commerce mechanics;
- multi-location inheritance mechanics;
- competitive/moat analysis;
- detailed payment-path flows.

Those move to detail pages.

---

## 10. Feature detail pages

All feature detail pages should share one Hallmark-compatible template:

1. slab breadcrumb/subnav;
2. sentence-case stage label (`Connected`, `Visible`, `Chosen`, or `Scale`) integrated into the heading or metadata row, never a tracked-caps eyebrow;
3. settled hero with merchant outcome;
4. proof artifact or before/after contrast;
5. concise “how it works” sequence;
6. specification table;
7. fit/prerequisites;
8. related surfaces;
9. contextual CTA.

These are template slots, not nine mandatory full-width sections. Compact pages should merge them: subnav and stage metadata can live with the hero; proof can be part of the hero composition; fit/prerequisites can be rows in the specification table; related surfaces and CTA can close together. A detail page should normally land near five to seven major sections including footer.

No detail page should be a miniature version of the old monolith.

### 10.1 `/features/catalog` — Connected

#### Purpose

Explain how a real-world assortment becomes structured product truth.

#### Content moved here

From current `features/page.tsx`:

- Quick Start Wizard + Product Scanning integration callout, approximately lines 815–1024;
- “A faster way to build your first catalog,” approximately lines 1097–1211;
- rich product data / SKU scanning comparison, approximately lines 1212–1378;
- real-time inventory intelligence portions, approximately lines 1379–1423.

#### Required sections

1. Hero: connect inventory once.
2. Input methods, framed as alternatives rather than a checklist:
   - Clover POS sync where present;
   - Square POS sync where present;
   - NRS pricebook upload;
   - manual item wizard / quick-start entry;
   - merchant-built CSV import;
   - barcode scanning/enrichment where supported.
3. Normalization/enrichment sequence.
4. Product-record proof artifact.
5. Freshness and source-of-truth rules.
6. Specification table:
   - input;
   - output;
   - freshness;
   - operational requirement;
   - relevant capability/tier.
7. Related links:
   - `/features/visibility`
   - `/features/storefront`

#### Copy rule

Lead with “connect your inventory” and “catalog/inventory truth.” Clover, Square, NRS pricebook, item wizard/manual entry, and merchant-built CSV are implementation paths underneath the same verb. Do not rank API POS sync as the only “real” path; availability varies by merchant.

### 10.2 `/features/visibility` — Visible distribution

#### Purpose

Explain where verified business and product truth can appear when shoppers are searching or browsing.

#### Content moved here

From current `features/page.tsx`:

- Google Integration Suite card, approximately lines 1049–1063;
- QR Code Marketing, approximately lines 1064–1078;
- relevant portions of Performance Analytics, approximately lines 1079–1096;
- Google/SWIS references currently scattered through feature-grid and market-positioning sections.

#### Required sections

1. Hero: put real products where nearby shoppers search.
2. Surface grid:
   - directory/map;
   - Google Business Profile/Search/Maps/Shopping surfaces where supported;
   - QR/offline-to-online entry;
   - structured data/search readiness.
3. Mechanism sequence:
   - verified business truth;
   - connected catalog;
   - surface-specific publication/sync;
   - measurement.
4. Proof artifact: live directory/map or real surface example.
5. Measurement summary: clicks/calls/directions/product discovery where actually instrumented.
6. Google Business Profile boundary:
   - distinguish Google distribution/management surfaces from post-claim GBP reviews/posts/photos rendered on platform pages;
   - the latter requires both entitlement and the merchant display setting and must not be presented as universal.
7. Specification table by surface:
   - shopper behavior;
   - merchant prerequisite;
   - platform mechanism;
   - reporting signal.
8. Related links:
   - `/features/catalog`
   - `/features/storefront`
   - `/features#pricing`

#### Copy rule

Use “Google Search, Shopping, and Maps” before “SWIS.” SWIS may appear as a parenthetical technical label or capability key, but should not lead merchant-facing copy.

Do not make Google the destination. The directory and platform-owned surfaces are first-class proof of the platform pivot; Google is one important distribution surface among the choices.

### 10.3 `/features/storefront` — Visible owned surface

#### Purpose

Explain the storefront as an owned/browseable product surface, not merely another website builder output.

#### Content moved here

From current `features/page.tsx`:

- Complete Storefront card, approximately lines 1034–1048;
- “What Your Customers See on Your Storefront,” approximately lines 1321–1378;
- relevant storefront/address content currently represented by `StorefrontDemoPanel` on the homepage.

#### Required sections

1. Hero: a storefront built from real product truth.
2. Storefront browsing proof artifact.
3. Product page anatomy.
4. Address model:
   - platform path;
   - platform subdomain;
   - custom domain.
5. Branding/catalog controls.
6. Relationship to directory and Google surfaces.
7. Specification table:
   - surface;
   - address;
   - merchant control;
   - capability requirement;
   - best use.
8. CTA: see a live storefront.

#### Positioning rule

Do not position this as a generic website builder. The differentiator is that the storefront is rendered from structured catalog/business truth and participates in the larger visibility system.

### 10.4 `/features/commerce` — Chosen

#### Purpose

Explain how discovery becomes action: inquiry, reservation, deposit, payment, pickup, or fulfillment.

#### Content moved here

From current `features/page.tsx`:

- Commitment Commerce model, approximately lines 1860–2110;
- payment path choice / shopper decision journey, approximately lines 2927–3110;
- relevant commerce portions of the generic feature grid.

#### Required sections

1. Hero: turn product discovery into counter action.
2. Shopper-action sequence.
3. Commitment/deposit path.
4. Full-payment/professional-commerce path.
5. Pickup/BOPIS/fulfillment logic.
6. Fee/holding-fee explanation, retained only if current and legally/factually reviewed.
7. Comparison table:
   - shopper action;
   - retailer risk/control;
   - payment timing;
   - fulfillment expectation;
   - capability requirement.
8. Measurement loop.
9. CTA: choose a commerce surface or contact support.

#### Copy rule

This page must distinguish commerce mechanics from visibility mechanics. A merchant should understand that visibility can exist before full commerce, and commerce can be added when catalog/operations justify it.

### 10.5 `/features/multi-location` — Scale

#### Purpose

Explain organization accounts, chain operation, inheritance, upgrades, propagation, and multi-location shopper experience.

#### Content moved here

From current `features/page.tsx`:

- `ChainPropagationCallout`, approximately line 1425;
- chain pricing section, approximately lines 1666–1859;
- multi-location and organization model, approximately lines 2111–2475.

#### Required sections

1. Hero: operate many locations without copying work store by store.
2. Individual location vs organization account.
3. Inheritance and upgrade model.
4. Propagation types.
5. Multi-location shopper experience.
6. Chain pricing.
7. Governance/control specification table.
8. CTA for chain/organization contact or signup path.

#### Copy and pricing-truth rule

This is a Scale surface. Do not let it dominate the main features hub; most independent single-location merchants do not need this depth first.

**Legacy chain-tier caveat:** `chain_starter`, `chain_professional`, and `chain_enterprise` are classified as `inactive_legacy` in `shared/tier-contract.json` and deliberately have no entries in the fixture's active `pricing` map. However, the legacy web copy in `tier-features.ts` still defines chain prices (`chain_starter` 199, `chain_professional` 1999, `chain_enterprise` 4999), and `features/page.tsx` renders those values/hardcoded equivalents. Do not carry over the `$199/mo` / `$1,999/mo` / `$4,999/mo` chain cards as live pricing merely because the legacy constant exists. Verify current organization/multi-location packaging against `organization` / `enterprise` in `shared/tier-contract.json` and the billing resolver before publishing pricing on `/features/multi-location`.

### 10.6 `/place/*` and seed-report surfaces — live state instances

Place pages and seed reports are not feature-detail pages, but they are critical narrative surfaces because they show the model operating on a real business record.

Required rendering principles:

1. Show the current state in the model rather than a static listing only:
   - unclaimed/public-information listing → Found, with claim/correction path;
   - invited or pending-verification listing → Found/Claimed transition state, with the actual verification expectation visible;
   - claimed but no catalog → Claimed, with Connected next and the free-product-slot incentive where accurate;
   - catalog-connected → Connected, with Visible surfaces next;
   - visible/commerce-enabled where true → the appropriate later state.
2. Keep provenance visible. Do not hide the public-information origin of an unclaimed seed. Do not render unsourced public fields; omit hours unless sourced; render sourced attributes with their evidence/as-of context where the layout exposes them.
3. Treat “How We Found This Business” or equivalent evidence as a first-class proof artifact where eligible, not incidental sidebar decoration.
4. Do not imply that an unclaimed seed has a connected catalog, owner-authored products, reviews/posts/photos, or endorsement. In particular, the claim-incentive product slots are not live public proof before claim.
5. Render claim-flow state honestly. Depending on token binding, the next step may be bound-email OTP, operator review, email confirmation, or manual phone verification; the page must not collapse these into a generic instant-success promise.
6. Treat post-claim GBP content as conditional. Reviews, posts, and photos should appear only when the entitlement and merchant display gates pass; otherwise the absence should be neutral rather than a broken promise.
7. Separate audience intent:
   - shoppers should reach business/product/action content;
   - owners should see claim/correction/next-step paths;
   - neither audience should receive the full capability marketing monolith.
8. Do not use an unclaimed business as a marketing endorsement. Any evidence display must make state and provenance clear.
9. Link depth contextually: catalog next step → `/features/catalog`; visibility next step → `/features/visibility`; storefront proof → `/features/storefront`.

These pages should be included in the evidence-artifact pass because they are the strongest living proof of the seed → claim → connect → visible chain.

---

## 11. `/why-visibleshelf` page spec

### 11.1 Role

This page carries positioning and proof that are currently buried near the bottom of `/features`:

- the four barriers local stores face;
- why the position is hard to copy;
- network effects;
- market positioning;
- platform principles / North Star.

### 11.2 Content moved here

From current `features/page.tsx`:

- competitive positioning and market moat, approximately lines 2476–2795;
- platform North Star, approximately lines 2796–2863.

### 11.3 Required sections

1. Hero: why local retail visibility is hard.
2. Four barriers specification grid.
3. Why the system is hard to copy.
4. Network effects loop, using only supportable claims.
5. Market gap / middle-market positioning.
6. Presence vs merchandise-visibility distinction, including the truth that functional presence can exist without any real products.
7. Options-menu positioning: coexistence with existing websites and selectable visibility surfaces rather than winner-take-all replacement.
8. Platform principles.
9. Real proof artifact ending.
10. Links to `/place/about`, `/directory`, and `/features`.

### 11.4 Claims rule

This page is high-risk for unsupported claims. Every assertion must be either:

- directly evidenced by a real artifact;
- framed clearly as platform thesis;
- or removed.

No invented market sizes, savings, retailer counts, performance lifts, or exclusivity claims.

---

## 12. Current `/features` extraction map

The following table is the authoritative breakup map for the existing monolith. Line numbers refer to the current `apps/web/src/app/features/page.tsx` and may drift; section comments/headings are the durable identifiers.

| Current section / line range | Destination | Treatment |
|---|---|---|
| Hero, lines ~659–686 | `/features` hero + selective `/place/about` system contrast | Compress; do not overwrite the stronger existing `/place/about` hero without copy approval |
| Problem/Solution story, ~687–809 | `/place/about` | Merge only non-conflicting system-contrast material; existing connect-ladder copy takes precedence where they overlap |
| `FeaturesShowcase` WOW section, ~810–814 | `/features` surface picker / pricing context | Keep shared component; reposition lower if needed |
| Quick Start + Scanning Integration, ~815–1024 | `/features/catalog` | Move as primary content |
| Complete Online Presence Solution, ~1025–1096 | Split | Storefront → `/features/storefront`; Google/QR/analytics → `/features/visibility` or measured summary |
| Faster first catalog, ~1097–1211 | `/features/catalog` | Move |
| Rich product data / SKU intelligence, ~1212–1378 | `/features/catalog` + `/features/storefront` | Split data creation vs customer-facing rendering |
| Analytics dashboard highlight, ~1379–1423 | `/features/catalog` or measurement sections | Use only if real/current |
| `ChainPropagationCallout`, ~1424–1427 | `/features/multi-location` | Move |
| Generic features grid, ~1428–1474 | Decompose | Assign each card to a detail page; do not recreate as one undifferentiated grid |
| 14-day trial, ~1475–1559 | `/features#pricing` | Keep concise and current |
| Pricing section, ~1560–1665 | `/features#pricing` | Keep but consolidate around fixture-driven tier display |
| Chain pricing, ~1666–1859 | `/features/multi-location` | Move |
| Commitment Commerce, ~1860–2110 | `/features/commerce` | Move |
| Multi-location/org model, ~2111–2475 | `/features/multi-location` | Move |
| Competitive positioning/moat, ~2476–2795 | `/why-visibleshelf` | Move and fact-check |
| Platform North Star, ~2796–2863 | `/why-visibleshelf` | Move |
| Capability matrix, ~2864–2926 | `/features` | Keep as grouped/filterable reference, not dominant wall |
| Payment path choice, ~2927–3110 | `/features/commerce` | Move |
| Final CTA, ~3111–3138 | Shared page-ending CTA pattern | Adapt per page |

“Compress” in this table is a target-state instruction. During slice 1 the copy is extracted verbatim; compression and rewriting happen only after the narrative copy is approved.

### 12.1 Data/constants extraction

The monolith also contains data and helper definitions before the rendered sections. These are easy to miss because they are not visible section boundaries:

| Source | Destination / treatment |
|---|---|
| `CheckMark`, `CrossMark`, `StarMark`, lines ~17–41 | Extract only if still needed after composition; do not copy one-off icon helpers into every new page |
| `featureCategories`, lines ~43–76 | Do not preserve as the target taxonomy. Its categories predate the narrative model and should be replaced by the capability chapters |
| `features`, lines ~77–474 | Decompose according to §12.2; every claim requires review before reuse |
| `money` and bespoke `tiers`, lines ~475–645 | Keep only as temporary verbatim extraction under `/features#pricing` if needed. Target state is consolidation into fixture-driven pricing/`FeaturesShowcase`; audit hardcoded limits, badges, tier names, trial copy, and exclusion lists before reuse |
| Rendered feature grid, lines ~1428–1474 | Do not recreate as one undifferentiated grid; it is only the renderer for the decomposed `features` data |

### 12.2 Feature-card assignment map

The existing `features` array must not be copied wholesale into a new grid. Assign each card as follows:

| Existing card | Canonical destination | Treatment |
|---|---|---|
| Clover POS Integration & Real-Time Sync | `/features/catalog` | Detail content |
| Real-Time Inventory Management | `/features/catalog` | Detail content |
| SKU Scanning + Inventory Intelligence | `/features/catalog` | Detail content |
| Quick Start Wizard | `/features/catalog` | Detail content |
| Smart Product Categories | `/features/catalog` | Detail/specification content |
| Photo Management & Cloud Storage | `/features/catalog` | Treat media as part of product truth; `/features/storefront` may cross-link display behavior |
| Full Google Business Profile Integration | `/features/visibility` | Detail content |
| Google Search & Shopping Optimization | `/features/visibility` | Detail content |
| Google Maps & SWIS | `/features/visibility` | Detail content; lead with merchant-facing Google language |
| Platform Directory & Discovery | `/features/visibility` | Detail content with live directory proof |
| QR Code Marketing & Sharing | `/features/visibility#qr` | Detail content and legacy anchor target |
| Smart Business Hours | `/features/visibility` | Treat as business truth affecting surface accuracy |
| Branded Public Storefront | `/features/storefront` | Detail content |
| Add to Cart & Checkout Flow | `/features/commerce` | Detail content |
| Commitment Commerce - Holding Deposits | `/features/commerce` | Detail content |
| Click & Collect / BOPIS | `/features/commerce` | Detail content |
| Full Online Payment Collection | `/features/commerce` | Detail content |
| Multi-Location Management | `/features/multi-location` | Detail content |
| Analytics & Conversion Reporting | Measured panels across catalog/visibility/commerce | No standalone page until the measurement audit; do not overclaim |
| API Access & Custom Integrations | Capability matrix/reference initially | Do not force into a merchant-outcome chapter; consider a future integrations/technical surface only if demand justifies it |
| Enterprise Security & Compliance | Capability matrix/legal/trust reference only after factual review | Do not invent certifications or compliance claims |

This assignment preserves the decomposition principle without pretending every technical capability deserves its own marketing page.

### 12.3 Existing `/place/about` content map

The current `/place/about` page is not a blank target or an incidental lander. It is a major existing copy source and must be inventoried before any narrative rewrite. Approximate line ranges refer to `apps/web/src/app/place/about/PlaceAboutClient.tsx`:

| Current section / line range | Target treatment |
|---|---|
| Hero, ~123–176 | Preserve the invisible-shelf promise, find/add CTAs, free-slot/pickup/no-commission facts after claims review; recompose into settled Hallmark hero |
| Claim → connect → live ladder, ~178–228 | Preserve as a canonical activation rail; do not replace with the six-stage model. Use the six-stage model as explanatory depth around it |
| Claiming unlocks control before inventory, ~230–268 | Preserve and elevate; this is the clearest existing explanation of the Claimed stage |
| Invisible-shelf problem, ~270–345 | Compress and merge with system contrast; fact-check big-box/markup claims |
| Connect preview / first five products, ~347–406 | Preserve as illustrative connect preview, but keep “sample shelf” labeling explicit and pair with real evidence where approved |
| Entry Presence triad/add-ons, ~408–506 | Keep activation-level surface choice, but consolidate pricing/capability depth with `/features#pricing` and shared tier-driven sources |
| Store as fulfillment center, ~508–553 | Preserve as Chosen/pickup advantage; soften or evidence basket-expansion claims as required |
| How to claim, ~555–598 | Correct verification wording so it does not overpromise instant/uniform OTP or approval behavior |
| Final CTA, ~600–623 | Replace gradient banner with Hallmark terminal artifact/action composition |

The implementation must run the existing `place-about-connect.test.ts` guard and update it only through the copy-approval matrix. This page's copy is closer to the target narrative than the `/features` monolith in several places; the restructure should reuse its truths rather than importing the monolith over them.

---

## 13. Navigation and footer fit

### 13.1 Slab navigation

Recommended primary public navigation order:

1. Directory
2. How it works (`/place/about`)
3. Features
4. Pricing (`/features#pricing`)
5. Support

“Demo” should not occupy primary navigation if it is a proof artifact; it can be surfaced contextually as **See a live storefront**.

### 13.2 Feature subnavigation

`/features` and all child feature pages should share a compact slab-style subnav:

- Overview (`/features`)
- Catalog (`/features/catalog`)
- Visibility (`/features/visibility`)
- Storefront (`/features/storefront`)
- Commerce (`/features/commerce`)
- Multi-location (`/features/multi-location`)

The active item should be visually unambiguous. On mobile this can become a horizontal scroll strip; it should not become a hidden select unless space requires it.

### 13.3 Footer/colophon

The colophon footer should expose the narrative architecture rather than only “Features” and “Pricing”:

- How it works (`/place/about`)
- Features
- Catalog
- Visibility
- Storefront
- Commerce
- Multi-location
- Listing provenance and trust (`/place/about#listing-provenance`)
- Why VisibleShelf

Avoid overwhelming the footer; group these under Product/Platform rather than printing every link at equal visual weight.

### 13.4 Public chrome ownership

The redesign must not end with two competing navigation systems. Today:

- `LandingHero` carries its own overlay `<nav>` while `vs-home-redesign.css` contains a broad suppression rule — `body:has(section[aria-label="VisibleShelf landing hero"]) header { display: none !important; }` — that would hide any outer header whenever the landing hero is present;
- `PublicChromeHeader` renders only the brand mark and `Sign In` (or caller-supplied `actions`), without primary navigation links;
- `/place/*` routes, including `/place/about`, inherit `PlaceHeader` from `apps/web/src/app/place/layout.tsx`; `PlaceAboutClient` itself does not add a page-local header, but the rendered page already has the violet gradient place-module banner and closes with `PoweredByFooter` (which includes an `⚡` emoji icon, violating Hallmark Floor #11);
- `/directory/*` routes similarly inherit `DirectoryHeader` from `apps/web/src/app/directory/layout.tsx`, so place/directory module chrome is a second forked navigation system alongside marketing chrome;
- `PublicFooter` still uses `uppercase tracking-wider` on `platformName` and column headings (`Product`, `Company`), violating Hallmark Floor #9.

Before implementation, the preflight must identify which component owns the slab nav and colophon footer in the Hallmark baseline.

Target state:

- one shared public chrome system across `/`, `/place/about`, `/features`, feature detail pages, `/why-visibleshelf`, and related marketing routes, with an explicit decision for whether `/place` and `/directory` module headers are migrated, replaced, or intentionally retained as surface-specific subchrome;
- no duplicated logo/nav row below or inside the hero, and no CSS `display: none !important` suppression workaround;
- hero content may visually integrate with the shared slab nav, but must not fork its link structure;
- footer/colophon ownership remains shared rather than recreated per page, with `uppercase tracking-wider` and emoji icons removed.

This is a structural chrome decision and requires the file-level plan demanded by the Hallmark platform workflow.

### 13.5 CTA routing audit

Before copy or wiring changes, inventory every public CTA currently rendered by `/`, `/features`, `FeaturesShowcase`, `PublicFooter`, and `LandingHero`. The routing audit must distinguish at least:

| Intent | Correct destination pattern | Notes |
|---|---|---|
| Find an existing business | `/directory` search/browse or canonical claim discovery path | Do not send every merchant to add-business if they may already be seeded |
| Claim an existing listing | the canonical claim entry for the listing/state | Tokenized claim routes use `/directory/claim/:token` and must render the correct verification state |
| Add a business not present | `/directory/add-business` | This is not a universal claim CTA |
| Browse as shopper | `/directory` | Do not mix shopper proof with merchant signup pressure |
| See proof | approved live storefront or public listing artifact | `tenant/tid-25we5qgj` is a temporary demo artifact unless confirmed as canonical |
| Start signup/trial | `withUTM('/auth/signup')` or the existing UTM-preserving equivalent | Preserve campaign attribution behavior |
| Compare cost/packaging | `/features#pricing` | Preserve existing anchor behavior |

Exact labels remain copy-locked until the narrative copy is approved, but routing ambiguity must be resolved deliberately rather than inherited accidentally.

### 13.6 Existing About/“How it works” link drift

Multiple surfaces currently point to `/directory/about` (`LandingHero.tsx`, `DirectoryMerchantCtaBand.tsx`, `apps/web/src/components/settings/PlatformSettings.tsx`, and `DirectoryClient.tsx`), while `/place/about` is already the more complete canonical merchant-facing page and is already linked from claim flows, place pages, city pages, directory product surfaces, and `PoweredByFooter`. Furthermore, `DirectoryMerchantCtaBand.test.ts` explicitly asserts `href="/directory/about"`. The implementation handoff must inventory every visible “How it works,” “About these listings,” “Learn what VisibleShelf offers,” and owner/claim link, then normalize destinations according to §5.6:

- canonical destination: `/place/about`;
- `/directory/about`: redirect or shared render canonicalized to `/place/about`;
- visible labels may remain audience-appropriate, but must not imply two different explanations;
- existing inbound claim/place-page links must continue to resolve during consolidation;
- updating `DirectoryMerchantCtaBand.tsx` (or `FeaturesShowcase` `/directory/add-business` CTAs) requires updating the corresponding pinned unit tests (`DirectoryMerchantCtaBand.test.ts`, `FeaturesShowcase.test.ts`) as part of an approved file-level plan.

Because this is both a wiring and copy-surface change, it must be listed explicitly in the implementation handoff.

---

## 14. Anchor and campaign compatibility

### 14.1 Required anchors

- `/features#pricing` must continue to resolve to the pricing section.
- `/features#qr` must continue to resolve to meaningful QR content.
- Anchor targets need `scroll-margin-top` or equivalent spacing so slab/sticky navigation does not cover the target.
- Hash navigation should move focus appropriately or otherwise remain keyboard/screen-reader usable; visual scrolling alone is not sufficient.

### 14.2 QR compatibility plan

Because QR detail moves to `/features/visibility`, `/features` should retain a compact QR capability card or anchor target at `#qr` that links to `/features/visibility#qr`.

After the new page exists, update `apps/web/src/lib/pinterest/pinCampaigns.ts` so new campaign traffic lands directly on `/features/visibility#qr`. Do not remove the legacy `/features#qr` anchor immediately; older campaign URLs may already be circulating.

**URL builder bug note:** `buildPinUrl()` in `apps/web/src/lib/pinterest/pinCampaigns.ts` currently appends `?utm_source=...` *after* `pin.destinationPath` (`https://visibleshelf.com/features#qr?utm_source=...`), which places UTM parameters inside the URL fragment where `window.location.search` / `useUTM()` cannot read them. Fix `buildPinUrl()` to insert query parameters before any `#fragment` when updating the `P-06` pin destination.

### 14.3 Pricing compatibility plan

Pricing stays on `/features#pricing` in this slice. Any future `/pricing` route must include a deliberate client-side or content-level compatibility path for existing hash links.

---

## 15. Component and content architecture

### 15.1 Canonical narrative source

Create a web-local narrative module, for example:

`apps/web/src/lib/marketing/visibility-model.ts`

It should define:

- stage keys and labels;
- merchant-facing descriptions;
- proof artifact types;
- route/CTA mappings;
- surface groupings.

This file is narrative glue only. It must not duplicate prices, tier entitlements, or capability keys beyond references to canonical truth.

### 15.2 Shared components

Recommended components:

- `VisibilityJourneyRail` — the six-stage model in compact form.
- `FeatureChapterGrid` — bento-style capability index on `/features`.
- `FeatureDetailLayout` — shared detail-page frame.
- `SpecificationTable` — Hallmark-compatible factual tables.
- `ProofArtifactPanel` — real artifact framing for listings/storefronts/product records.
- `FeatureSubnav` — child-page navigation.
- `SurfaceMap` — directory/Google/storefront/address relationship map.
- `DecisionMatrixWidget` — surface × buying-mode selector rendered publicly in compact form and reused in tenant/operator scopes with different state overlays.
- `VisibilityStateStrip` — platform-native evidence-backed state badges such as owner claimed, catalog connected, sync stale, Google visible, storefront live, and commerce active.
- `DecisionMatrixAdmin` — operator/admin editor for matrix presentation metadata, drafts, validation, preview, and publishing.

Do not build a large abstraction before the first two pages need it. Extract shared pieces only when duplication is real.

### 15.3 Existing components to reuse

- `FeaturesShowcase` — canonical tier/surface ladder behavior where appropriate.
- `StorefrontDemoPanel` — real three-address proof.
- `ShelfSlotsPreview` (`apps/web/src/components/place/ShelfSlotsPreview.tsx`) — illustrative connect preview; any reuse on `/place/about` or `/features/catalog` must preserve its mount-gated SSR exclusion (`ShelfSlotsPreview.test.ts`) so sample items stay out of crawled SSR markup.
- `CapabilityComparisonMatrix` (`apps/web/src/components/subscription/CapabilityComparisonMatrix`) — retain as reference infrastructure.
- `ChainPropagationCallout` — move to multi-location detail context.
- `PlanSummaryWidget` — existing compact entitlement/capability chip strip. It remains the plan-truth layer and should be extended, not replaced, by the visibility-state strip.
- `PlanSummaryPanel` — existing detailed entitlement/capability reference. The matrix may link into it when a recommendation is caused by entitlement state.

### 15.4 Decision matrix and partnership control plane

The decision matrix is the connective layer between merchant requirements and platform capabilities. It is not a competing tier system, pricing table, or entitlement engine.

Its three rendering scopes are:

| Scope | Question answered | Inputs |
|---|---|---|
| Public decision matrix | What could I choose before commitment? | Published surface/mode configuration plus declared merchant needs |
| Tenant visibility plan | Where are we now, what is missing, and what should happen next? | Matrix configuration plus claim/catalog/surface/entitlement/integration state, persisted merchant goals, and customer-visible artifacts |
| Operator matrix | What fit-gap, fulfillment, billing, service, or intervention work is required? | Tenant view plus internal operational state, overrides, billing/service status, and audit history |

#### Source-of-truth boundaries

- `shared/tier-contract.json` remains canonical machine truth for tier order, pricing, display names, inheritance, trial maps, tier classes, capability modules, and contract surfaces.
- Entitlement resolution remains canonical truth for what a tenant may use.
- Billing/SKU/service systems remain canonical truth for what can actually be sold or fulfilled.
- The DB-backed matrix may package, explain, order, hide, recommend, and connect those truths; it must not redefine them.

A matrix cell may reference tier keys, capability keys, billing SKUs, or service offers, but publish-time validation must suppress or reject rows that conflict with machine truth. Examples of invalid rows include inactive tiers presented as purchasable, prices that disagree with the contract, one-time modes without one-time SKUs, and assisted-service claims without an operational fulfillment path.

#### DB-backed administration target

The target end state is a maintainable Admin UI with DB persistence feeding the matrix. Suggested domain objects, subject to normal schema review, are:

- `marketing_decision_surfaces` — merchant-visible surface rows such as claimed presence, product visibility, storefront, commerce, and multi-location scale;
- `marketing_decision_modes` — buying modes such as free, one-time, subscription/maintained, and assisted;
- `marketing_decision_cells` — surface × mode packaging, availability, copy, CTA, tier/capability references, evidence links, and display order;
- `marketing_decision_cell_versions` — draft/published/archived snapshots with actor, timestamps, validation results, and audit history.

The Admin UI should support validated picklists for tier/capability references, preview, publish, rollback, and audit. It should not expose free-form tier pricing. Backend implementation must follow the project route → controller → service → repository architecture, with Zod validation, service tests, route integration tests, Sentry error capture, and no direct Prisma access outside repositories.

#### Fit-gap resolution

The matrix bridges persisted merchant requirements and platform capabilities in two moments:

1. **Before commitment** — merchants declare needs such as existing website, POS/manual catalog, budget posture, desired surface, or subscription aversion; the matrix returns compatible surfaces and buying modes.
2. **During partnership maintenance** — the tenant-scoped matrix compares those requirements against current claim state, catalog state, integration freshness, active surfaces, entitlements, artifacts, and service history; it returns active/missing/blocked/recommended next actions.

Merchant requirements must be explicitly declared by the merchant, entered by an operator, or observed from platform state with provenance. They must not be silently inferred and presented as fact.

#### Tenant dashboard extension: visibility-state strip

The tenant dashboard already has the architectural seed in `PlanSummaryWidget` and `PlanSummaryPanel`. Those components answer entitlement questions: what capability modules are assigned, enabled, partial, or off. The new platform-native strip should extend that architecture rather than replace it.

The layers are:

1. **Plan summary** — entitlement truth: what is included in the plan.
2. **Visibility-state strip** — live operational truth: what is claimed, connected, live, stale, missing, or blocked right now.
3. **Visibility plan / decision matrix** — fit-gap truth: given goals, state, buying mode, and capability truth, what should happen next.

Examples of platform-native state badges:

- owner claimed · since [date];
- catalog connected · Clover · synced [time];
- Google visible · last checked [date];
- storefront live · custom domain;
- deposit checkout · active;
- sync stale · review connection;
- storefront not live · choose setup path.

Badges must be evidence-backed, deep-linkable, and never ahead of operational truth. They should use Hallmark app-scope restraint: compact specification tokens rather than decorative SaaS pills, no emoji icons, and reduced-motion state transitions.

#### Artifact and CRM integration

The tenant matrix should use customer-visible Marketing Ops and CRM artifacts as evidence for state and recommendations:

- audit/diagnostic reports;
- delivered PDFs and galleries;
- campaign assets;
- before/after captures;
- intake responses;
- service orders or deliverables;
- customer-visible communication summaries.

Artifacts require visibility classes. Customer-visible artifacts may appear in tenant scope; internal operational notes and restricted sensitive material must not. Internal CRM state may inform operator recommendations but must not leak into merchant-facing UI.

#### Motion and rendering rule

The matrix may be animated only in the state-driven sense: selecting a surface highlights compatible modes, selecting a mode dims unavailable combinations, and a recommendation panel updates. It must not autoplay decorative marketing motion. Public rendering should be server-rendered for the baseline matrix with a narrow client island for interaction. Reduced-motion fallbacks are required.

### 15.5 Rendering and motion architecture

The current `apps/web/src/app/features/page.tsx` is a client component and pulls large presentation dependencies into the whole page, including `framer-motion` and Mantine controls. The restructure should not copy that architecture into seven new routes.

Target architecture:

- route pages are server components by default (note that `apps/web/src/app/layout.tsx` currently sets `export const dynamic = 'force-dynamic'` globally for Mantine, so new server-component routes still render dynamically per-request unless root `force-dynamic` is scoped later);
- metadata lives in server route files or layouts; never bake `| VisibleShelf` into child `metadata.title` strings because root `layout.tsx` already applies `title.template: '%s | VisibleShelf'`;
- interactive pieces become narrow client islands only where required (`FeaturesShowcase`, matrix filtering, UTM-preserving CTA links, tabs, or existing interactive controls);
- decorative `framer-motion` reveal behavior is removed or reduced to state-driven motion consistent with the Hallmark motion rules;
- Mantine is not introduced into new marketing routes merely because the legacy monolith used it;
- UTM behavior is preserved deliberately. If `useUTM` requires a client boundary, isolate that boundary around the CTA rather than making the entire page client-side;
- verify new `/features/*` and `/why-visibleshelf` routes against `apps/web/src/proxy.ts` and `storefront-routing.ts` surface classification so they resolve cleanly on platform apex and are not mishandled on tenant subdomains/custom domains.

### 15.6 Expected file-impact map

Exact ownership must be confirmed during preflight because the Hallmark redesign may already be changing public chrome. The expected impact map is:

| Action | Files/routes |
|---|---|
| Recompose canonical system/activation page | `apps/web/src/app/place/about/page.tsx` and `PlaceAboutClient.tsx` |
| Consolidate legacy About route | `apps/web/src/app/directory/about/page.tsx` and `AboutDirectoryClient.tsx` — redirect or shared render canonicalized to `/place/about` |
| Create feature detail routes | `apps/web/src/app/features/catalog/page.tsx`, `.../visibility/page.tsx`, `.../storefront/page.tsx`, `.../commerce/page.tsx`, `.../multi-location/page.tsx` |
| Create positioning page | `apps/web/src/app/why-visibleshelf/page.tsx` |
| Recompose hub | `apps/web/src/app/features/page.tsx` |
| Correct metadata inheritance | `apps/web/src/app/features/layout.tsx` plus child-route metadata |
| Add narrative/evidence source | `apps/web/src/lib/marketing/visibility-model.ts`, optionally `evidence-artifacts.ts` |
| Add shared marketing primitives | `apps/web/src/components/marketing/*` or an existing nearby component home, only when duplication justifies extraction |
| Add decision-matrix public adapter/components | `apps/web/src/lib/marketing/decision-matrix.ts`, `apps/web/src/components/marketing/DecisionMatrix*`, only after the pilot proves the need |
| Add DB-backed matrix control plane in a follow-on backend slice | Prisma schema/migration, API routes/controllers/services/repositories, admin UI under the appropriate settings/admin surface |
| Extend tenant partnership layer | `PlanSummaryWidget`/`PlanSummaryPanel` adjacent visibility-state strip plus tenant-scoped visibility-plan route and operator counterpart |
| Update navigation/chrome | `PublicChromeHeader`, `PublicFooter`, `LandingHero`, or their redesigned Hallmark replacements |
| Update campaign target after compatibility | `apps/web/src/lib/pinterest/pinCampaigns.ts` |
| Add/update tests | route/content tests plus existing `FeaturesShowcase` tests where behavior changes |

No route removal, file deletion, or component-tree replacement is authorized by this table alone. The Hallmark workflow still requires an approved file-level plan before those operations.

---

## 16. Implementation slices

These slices are **not** approval to migrate every route in one pass. The platform redesign rule remains one migration slice at a time, and the broader Hallmark order still applies: token reconciliation and public proof-surface work should not be bypassed. Within this spec, each route extraction or composition batch must pass its own gates before the next begins.

### Slice 1 — extraction without copy rewriting

1. Run a wiring/preflight inventory before moving anything. Record:
   - rendered section order and source line ranges;
   - all anchors and ids;
   - all internal/external links, including `withUTM` usage;
   - metadata ownership in `features/layout.tsx`;
   - public chrome ownership and duplicate navigation;
   - client boundaries and interactive controls;
   - data constants identified in §12.1;
   - claims that need factual verification later.
2. Pilot one bounded extraction first. Recommended pilot: `/features/commerce`, because the commitment-commerce and payment-path sections are contiguous and do not carry the legacy `#qr` compatibility burden.
3. Move the pilot sections verbatim, recompose `/features` only enough to link to the pilot using exact existing headings or mechanically generated route labels, and run the verification contract.
4. Continue route extraction in separate batches only after the pilot passes:
   - batch B: `/place/about` consolidation — preserve the tested connect-ladder copy, merge only non-conflicting verbatim problem/system content extracted from `/features`, and consolidate `/directory/about` through redirect or shared render. This happens before broad cross-linking so the canonical system/activation destination exists early;
   - batch C: `/features/visibility`, including `#qr` compatibility;
   - batch D: `/features/catalog` and `/features/storefront`, because their content overlaps and must be split carefully;
   - batch E: `/features/multi-location` and `/why-visibleshelf`.
5. Preserve `#pricing` and `#qr` compatibility throughout.
6. Verify no content is lost and no UTM/link behavior regresses.

This slice is mechanical and should not be blocked on final narrative copy approval. Temporary duplication is acceptable only where required for anchor compatibility; it must be called out in the handoff and removed in a later slice.

### Slice 2 — Hallmark composition

1. Apply the shared detail-page template.
2. Recompose `/place/about` into the canonical Hallmark About/activation structure in §8 while preserving the tested connect ladder.
3. Convert cards/tables/panels to the Terrazzo/platform visual language.
4. Remove gradients, rounded SaaS-card styling, and placeholder imagery in the migrated surfaces, including the current `/place/about` hero/CTA treatments.
5. Add feature subnav and breadcrumbs.
6. Compose `/features` as the capability atlas.

### Slice 3 — narrative copy pass

**Status: executed** via `docs/LocalBiz/NARRATIVE_COPY_PASS_REMAINDER_SPEC.md` (approved matrix `NARRATIVE_COPY_APPROVAL_MATRIX.md` §12; completion notes in the remainder spec). Canonical §6 narrative applied, internal-first terminology swept, hub compressed to one narrative job per page.

1. Produce a copy-approval matrix before editing: page, slot, current copy, proposed copy, claim source, evidence artifact, and approver.
2. Apply the approved canonical narrative copy from §6.
3. Replace internal-first terminology where it leaks outward.
4. Compress duplicated explanations.
5. Ensure each page has exactly one narrative job.

The copy matrix is required because this spec defines narrative architecture, not final copy for every hero, card, caption, CTA, metadata title, and alt-text string. Do not improvise those strings during implementation.

### Slice 4 — proof and measurement pass

**Status: executed 2026-12-16.** No placeholder imagery exists on any `/features*` surface. Live proof surfaces were already attached contextually (catalog/visibility/storefront hero CTAs → `/directory`; commerce CTA → `/directory` with UTM; multi-location → `/contact` for the chain motion). Unsupported claims corrected: deposit copy on the commitment card now reads "15% default, configurable" (was "10–15%", contradicting the verified 15%/5–50% truth); "real-time" POS sync claims → "automatic/automated sync" (Clover + Square stock sync are scheduled polls, not webhooks); "Conversion analytics" → "Order analytics"; "ROI measurement" → "Order analytics"; "Real-Time Inventory Intelligence" heading → "Inventory Intelligence"; `/features/visibility` OG/Twitter "trackable QR campaigns" → "QR campaigns with scan analytics" (matches the Workstream E wording resolution). Verified-as-true claims kept: impression/click/product analytics (`performance.ts`), QR scan analytics (`qr_analytics`), shopper notifications (`customer-notifications`), Baymard 70% cart-abandonment stat (cited).

**Instrumentation follow-up — landed 2026-12-16:** `lib/analytics.ts` `trackPublicEvent` + `TrackedLink` now emit `cta_click` {page,label,destination}, `feature_detail_click` {from,to}, `pricing_anchor_click` {page}, `section_anchor_click` on `/` hero CTAs + live-storefront proof link, `/features` hub CTAs/chapter cards/pricing anchor, all five `/features/*` hero CTAs (claim/contact/pricing), commerce `CommerceCta`, and decision-matrix cell CTAs. GA4 pageviews + `claim_completed`/`claim_request_submitted`/`lead_form_submitted` + UTM capture already existed.

1. Replace placeholders or generic illustrations with real artifacts.
2. Attach existing live proof surfaces contextually.
3. Remove unsupported claims.
4. Confirm analytics/measurement copy matches actual instrumentation.
5. Inventory existing analytics/UTM coverage for the restructure itself: hero CTA clicks, claim-entry clicks, pricing-anchor visits, feature-detail clickthrough, and directory/storefront proof clicks where already measurable. If these are not measurable today, record a separate instrumentation follow-up rather than expanding this content migration into backend/analytics work.

### Slice 5 — navigation, SEO, and cleanup

**Status: executed 2026-12-16.** Items 1–7 verified/landed: header/footer/`FeatureSubnav` links audited (`/features#pricing` and `/features#qr` anchors live); all five `/features/*` children carry unique title/description/OG/Twitter blocks; shared `/opengraph-image` is generic brand art, not misleading per-route imagery; `/features/visibility` now cross-links `/solutions/google-visibility` for distinct-intent internal linking; `core.xml` emits `/`, `/place/about`, `/features`, all five `/features/*`, `/why-visibleshelf` (`/directory/about` excluded — 308s); `P-06` → `/features/visibility#qr` with `buildPinUrl()` fixed to place query params before the fragment; legacy `/features#qr` anchor preserved on the hub; legacy feature arrays already removed. `sitemap.test.ts` 32/32, `pnpm checkapi`/`checkweb` clean.

1. Update slab nav and footer/colophon links.
2. Add unique metadata for each route. Child routes must override or intentionally inherit the existing `features/layout.tsx` metadata rather than accidentally sharing the same title/description.
3. Review Open Graph/Twitter metadata for each new public route; do not reuse misleading feature imagery.
4. Resolve keyword overlap with existing campaign pages such as `/solutions/google-visibility` through canonical internal linking and distinct page intent. Do not noindex or redirect campaign pages without a separate decision.
5. Update global sitemap generation: `/sitemap.xml` is rewritten in `apps/web/next.config.ts` to `apps/api/src/routes/directory-presence-public.ts` (`/api/public/directory/sitemap.xml` → `/sitemaps/core.xml`). Currently `file === 'core'` only emits `/place`, `/directory`, and `/shops`. Add the canonical platform marketing/system routes (`/`, `/place/about`, `/features`, `/features/*`, `/why-visibleshelf`) there—excluding `/directory/about` once consolidated—and verify `apps/api/src/lib/__tests__/sitemap.test.ts`.
6. Update Pinterest campaign destination (`P-06`) and fix `buildPinUrl()` fragment/query ordering in `apps/web/src/lib/pinterest/pinCampaigns.ts` after `/features/visibility#qr` compatibility is in place.
7. Remove dead code and unused imports/data arrays from the old features monolith.

### Slice 6 — decision matrix control plane and partnership layer

This slice is intentionally separate from the initial public extraction. It requires product, billing, entitlement, operations, schema, and admin-UI decisions before implementation.

#### 6.0 Operational reality audit (2026-12-16) — items 1–2 evidence

**Model decision (operator, 2026-12-16):** surface = what the merchant wants (visibility priority); mode = how they obtain/pay for it. The existing triad `mode` field carries surface semantics — see §4.3 naming-collision note.

**Buying modes — what is operationally real today:**

| Mode | Status | Evidence |
|---|---|---|
| Free | ✅ Real | `directory_presence` gateway tier, `billing_type='none'`, price 0; instant upgrade path in `directory-presence-upgrade.ts` |
| Subscription / maintained | ✅ Real | `subscription_tiers_list` (`billing_type='subscription'`), `SubscriptionBillingService`, trials, read-only fallback |
| One-time setup | ✅ Real, two mechanisms | (a) `bsaas_catalog.billing_cycle='one_time'` → `tenant_feature_purchases` → `EffectiveCapabilityResolver` auto-grants the feature — self-service; (b) `ServiceChargeService` `setup_fee`/`service_fee`/`custom` one-time charges on tenant invoices — admin-applied |
| Assisted / done-for-you | ⚠️ Real billing+entitlement, informal fulfillment | `platform_services` capability (migration 107): six `platform_service_*` SKUs purchasable **only** as `one_time` BSaaS purchases; migration note says "human fulfillment via CRM" — purchase grants the capability feature, but there is no fulfillment-status machine; delivery is tracked in CRM/outreach, not on the purchase row. `gbp_managed_service` SKU (migration 367) is the same shape |

**Bounded one-time deliverables that exist today:** the six `platform_service_*` SKUs (logo, banner, store setup, profile optimization, SEO, social kit) + any `bsaas_catalog` `one_time` rows + ad-hoc `ServiceChargeService` charges. Spec §4.3 examples map partially: store setup ✓, profile/listing optimization ✓, SEO ✓; catalog import, QR/poster setup, migration assistance have **no SKU** — they would be new catalog rows, not new infrastructure.

**Gaps the schema must respect:**
- No unified buying-mode dimension — `billing_type` only distinguishes `subscription`/`none`; one-time-ness lives on `bsaas_catalog.billing_cycle`, not on tiers.
- No fulfillment status on `tenant_feature_purchases` (active/suspended/expired/cancelled only) — assisted-mode cells need a fulfillment state or must link to CRM records.
- No matrix surfaces/modes/cells storage — this slice creates it.

**Status: executed (2026-12-16).** Items 1–9 shipped (operator write paths deferred per §21 item 17). Items 1–4 shipped (see §6.0 audit; migration 393 on stg+prd; `DecisionMatrixService` + admin/public routes + 9/9 tests). Item 5 admin UI landed: `/settings/admin/decision-matrix` — surface×mode cell editor, publish with inline validation issues, release rollback, audit trail (`AdminDecisionMatrixService` + `DecisionMatrixManagement`); linked from admin index under Billing & Subscriptions. Item 6 public rendering landed: `DecisionMatrixSection` on `/features` before `#pricing` — async server fetch of `/api/public/decision-matrix` (revalidate 300), interactive `DecisionMatrixGrid` (surface/mode click-to-highlight, compatible cells render offer name + resolved price + CTA, unsupported shows honest gap, hidden renders nothing); renders nothing if the API is unreachable so pricing never breaks. Working-set draft cells seeded on stg+prd (5 subscription offers + 3 assisted/one-time service offers; publish is an operator action via the admin UI). Item 8 landed (2026-12-16): `VisibilityStateService` + `GET /api/tenants/:tenantId/visibility-state` emit six evidence-backed badges (directory claim/publish, catalog vs SKU ceiling, freshest POS sync with 48h stale threshold, storefront live/domain, GBP verification, active payment gateways) and `VisibilityStateStrip` renders them adjacent to `PlanSummaryWidget` on `TenantDashboardV2` — read-only live state only. Item 7 v1 landed (2026-12-16, per §21 decisions 15–17): migration 394 (stg+prd) adds the requirements engine — `tenant_surface_goals` (status/progress/weight/target_date/parent hierarchy), `tenant_goal_milestones`, `tenant_constraints`, `tenant_mode_preferences`, all with `source`+`provenance` — plus `mkt_deliverables_list.visibility_class` (`customer`/`internal`/`restricted`, fail-closed default, backfilled from delivery_status/sent_method/preview tokens). `VisibilityPlanService` + tenant routes (`/visibility-plan`, `/visibility-requirements/*` CRUD + milestones) compose published matrix × badges × requirements into ranked recommendations; `VisibilityPlanCard` renders them on the dashboard with a merchant-declared goal form. Evidence links landed: plan response carries `artifacts` — customer-visible `mkt_deliverables_list` rows joined via campaign→tenant, `visibility_class='customer'` only, latest 10 — rendered as a "Delivered work" section; internal/restricted never reach tenant scope. Operator read view landed (item 9 read side): `GET /api/admin/tenant-visibility/:tenantId[ /requirements]` behind `requireAdmin`, accepting id or slug, returning the full plan plus an unfiltered requirements bundle (archived rows included for audit). Remaining: operator write paths (deferred per §21 item 17). Requirements management UI landed: `/t/{id}/settings/visibility-plan` — goals (status/progress/archive/milestones), constraints, and buying preferences CRUD, merchant-declared source only; plan response now exposes `modes` + `constraint_keys` vocabulary; dashboard card links "Manage".

1. Decide which buying modes are operationally real: free, one-time setup, subscription/maintained, and assisted/done-for-you.
2. Decide which bounded one-time deliverables exist, how they are billed, and how fulfillment is recorded.
3. Design the DB schema and publishing/versioning model for matrix surfaces, modes, cells, evidence links, CTAs, and validation state.
4. Build the backend through the project layered architecture, with publish-time validation against tier contract, entitlement truth, billing/SKU truth, and service-fulfillment truth.
5. Build the Admin UI for draft/edit/preview/publish/rollback/audit.
6. Render the public decision matrix from published data with a contract-derived fallback.
7. Add the tenant-scoped visibility plan using live claim/catalog/surface/entitlement state, persisted merchant requirements, and customer-visible artifacts.
8. Extend the existing plan-summary architecture with the platform-native visibility-state strip before consolidating or replacing any existing UI.
9. Add operator/admin matrix views only after tenant visibility and artifact-permission boundaries are explicit.

This slice must not be reduced to a hardcoded animated widget. The animation is the public interaction layer; the durable value is the validated data/control plane and the fit-gap resolution service.

#### 6.7 Package-aware working set (2027-01-01)

The 6.5 admin UI shipped cells that bind raw `tier_key`/`feature_key` — one layer below the platform's marketing vocabulary — and the prd working set silently accumulated demoted `inactive_legacy` tiers (`presence`, `commitment`, `organization` in subscription mode) that publish-time validation could not see. §15.4 already required "validated picklists" and listed "inactive tiers presented as purchasable" as an invalid row; this slice lands both.

- **`decision_matrix_cells.package_key` + `slot` (migration 457).** A cell's offer may now bind a **package** from the catalog (migration 431) — the marketing object. Publish resolves package → `expected_tier_key`/feature → offer and derives the CTA from `public_key` (`/auth/signup?package=<pk>`; org-scope/unpublished → `/contact?topic=sales`), so public_key renames and package re-binding propagate without cell edits. `slot` permits stacked offers in one surface×mode (Get Chain + Get Franchised on scale × assisted); the old `(surface_id, mode_id)` unique became `(surface_id, mode_id, slot)`.
- **Package → offer resolution.** Tier-bound packages resolve to a normal tier offer (name prefers the package `display_name`; price still frozen from `subscription_tiers_list` at publish). Tier-null / org-scope packages produce `{kind:'package', name:display_name, price_cents:null}` — sales-assisted, never a price. A new catalog row `get_chain` (org-scope, tier-null, `public_key` null) formalizes the fallback's Get Chain family offer so publishing reaches parity with `buildContractFallback`.
- **Publish validation — the inactive-tier gate.** New issue codes: `inactive_tier` (resolved tier in fixture `tier_classes.inactive_legacy`/`pseudo_tiers` — demoted `presence`/`commitment`/`ecommerce`/`chain_*` can no longer reach the public page), `sales_assisted_tier` (`organization`/`enterprise` outside `assisted` mode — Talk-to-us, not self-serve), `one_time_mode_tier` (one-time cells carry a feature/package, not a tier), `unknown_package`, `package_tier_mismatch` (declared `tier_key` disagrees with the package's bound tier), `org_package_mode` (org-scope package outside `assisted` mode). Upsert auto-fills `tier_key` from the package binding so the grid preview stays honest.
- **Validated picklists.** `GET /api/admin/decision-matrix/options` serves the editor's choices — the package catalog (name/tier-binding/scope/public_key), tiers with `tier_class` flags (legacy tiers are labeled, not hidden), active `bsaas_catalog` features. The cell editor is selects, not free-text.
- **Preview before publish.** `GET /api/admin/decision-matrix/preview` runs validation and diffs the would-be snapshot against the serving release (or the contract fallback): added/removed/changed cells plus the issue list, rendered in the UI before Publish.
- **Surfaces/modes management.** `GET /?all=1` includes inactive rows; the page gains a manage section wiring the existing `PUT /surfaces`/`PUT /modes` endpoints (add, rename, reorder, activate/deactivate).
- **Working-set repair (migration 457).** The prd draft's stale bindings are corrected to the pivot ladder (`presence`→get_seen/`storefront`, `commitment`→get_sales/`omnichannel`, `organization`→get_scale/`professional`); package keys are stamped on every mappable cell. Publishing afterwards produces a snapshot at parity with `buildContractFallback` — nothing the public page shows today disappears.

---

## 17. Acceptance criteria

### 17.1 Information architecture

- `/features` no longer carries the full catalog-onboarding, commerce-mechanics, multi-location, and market-moat essays.
- Every long-form section exists in exactly one canonical destination.
- Cross-references are summaries with links, not duplicated full sections.
- Transitional duplication required only for anchor compatibility is removed before completion.
- Every card in the legacy `features` array has been handled according to §12.2 or explicitly documented as matrix-only/reference-only.
- `/place/about` explains and activates the whole model without becoming a pricing or matrix page.
- `/place/about` preserves the tested claim → connect → live ladder and the page-live vs Google-live distinction.
- `/directory/about` no longer renders an independent or contradictory narrative; it redirects to `/place/about` or renders shared content canonicalized to `/place/about`.
- Provenance/trust objections are answered in the shared `/place/about` content source and reflected accurately in live `/place/[slug]` states.

### 17.2 Narrative

- A first-time visitor can repeat the model after reading the first screen or first system band.
- The six-stage explanatory model clearly supports, rather than contradicts, the established three-beat promise in `docs/PLATFORM_COPY_PLATFORM.md`.
- Merchant and shopper paths are distinguishable without forcing the shopper through merchant acquisition copy.
- Feature depth is grouped under Found/Claimed/Connected/Visible/Chosen/Measured or a clearly labeled Scale surface.
- Merchant-facing language leads; internal capability language is supporting detail.
- No copy implies owner endorsement before claim.
- Existing websites/hosted subdomains are treated as evidence or coexistence surfaces, not as proof that the merchant “does not need visibility infrastructure.”

### 17.3 Hallmark/Terrazzo fit

- Pages use settled heroes, slab navigation/subnavigation, specification tables, square-corner panels, hard offsets, and colophon-style endings.
- No structural gradients or generic rounded SaaS cards remain in migrated sections.
- No more than two ink bands per page.
- Labels are sentence case or lower case and untracked; no new tracked-caps eyebrows or inert chips are introduced.
- Pages respect Hallmark section/word economy rather than recreating a long scroll in smaller pieces.
- Real artifacts replace abstract feature illustrations wherever available.
- Diagrams are semantically labeled as real-system diagrams and pass the Hallmark drawn-illustration gate.
- Platform colors are reconciled into semantic tokens and checked for WCAG AA contrast in their actual roles; accent yellow is not used as a large low-contrast wash.

### 17.4 Truth and compatibility

- `/features#pricing` works.
- `/features#qr` works.
- Tier names and prices match the fixture-driven display utilities.
- Trial, SKU-limit, read-only fallback, commerce-mode, payment, and chain-pricing copy has been checked against the implementing services/contract before approval.
- UTM preservation and campaign attribution behavior do not regress.
- Claim/add-business routing is intentional and does not send potentially seeded merchants to the wrong creation flow.
- Measurement copy is supported by the attribution/reporting audit or weakened/removed.
- No unsupported metrics, savings claims, exclusivity claims, compliance claims, or invented proof are introduced.
- Existing campaign links do not regress.

### 17.5 SEO and accessibility

- Each new route has a unique title and description; child routes do not accidentally inherit duplicate `/features` metadata.
- Open Graph/Twitter metadata is accurate for each public route.
- Cannibalization/overlap with `/solutions/*` campaign pages is reviewed and internal linking intent is distinct.
- Heading hierarchy is coherent (`h1` once per page, logical `h2`/`h3` ordering).
- Subnav is keyboard accessible.
- Hash targets are not obscured by sticky/slab navigation and hash navigation remains usable for keyboard/screen-reader users.
- Tables are readable on mobile or have a responsive specification-card equivalent.
- Screenshots and diagrams have meaningful text alternatives; essential content is not available only inside raster images.
- Motion has reduced-motion fallbacks and content is visible without scripting.

### 17.6 Performance and rendering

- New marketing routes are server components by default, with client islands limited to actual interactivity.
- Decorative animation dependencies are removed or reduced rather than copied into every child route.
- Screenshot imagery is cropped, compressed, dimensioned, and loaded according to viewport priority; the hero LCP choice is deliberate.
- No route regresses materially because full-page screenshots are used where focused crops would suffice.

### 17.7 Decision matrix and partnership layer

- Public matrix choices are presented as selectable surfaces and buying modes, not as a forced winner or simple ladder.
- Functional presence is not misrepresented as failure merely because a website has no real products or categories.
- One-time, subscription, free, and assisted modes appear only where billing, entitlement, and fulfillment systems support them.
- Matrix presentation metadata is DB-persisted and admin-maintainable in the target end state, while tier pricing and entitlement truth remain governed by `shared/tier-contract.json` and the entitlement system.
- Publish-time validation prevents inactive tiers, contradictory prices, unsupported one-time modes, and unsupported assisted-service claims from becoming public.
- Public matrix rendering has a truthful contract/static fallback if DB-backed configuration is unavailable.
- Tenant-scoped matrix state distinguishes entitlement truth from live operational truth.
- The visibility-state strip extends the existing plan-summary architecture rather than duplicating or replacing it blindly.
- Matrix recommendations link to concrete next actions and, where available, customer-visible artifacts/evidence.
- Internal CRM notes, operator-only service state, and restricted artifacts never render in tenant scope.
- Matrix animation is state-driven, keyboard accessible, reduced-motion safe, and meaningful without JavaScript.

---

## 18. Verification contract

Run the narrow checks first, then broader checks before merge/deploy:

1. `pnpm checkweb`
2. Relevant web tests, at minimum existing showcase/connect-ladder/directory-CTA tests and any new route/content tests:
   - `cd apps/web && npx vitest run src/components/FeaturesShowcase.test.ts`
   - `cd apps/web && npx vitest run src/app/place/about/place-about-connect.test.ts`
   - `cd apps/web && npx vitest run src/components/directory/DirectoryMerchantCtaBand.test.ts`
   - `cd apps/web && npx vitest run src/components/place/ShelfSlotsPreview.test.ts`
   - route/consolidation tests for `/directory/about` redirect or shared-canonical behavior once implemented
   - `apps/api/src/lib/__tests__/sitemap.test.ts` if `/sitemaps/core.xml` is updated in Slice 5
3. Capture before/after evidence with the Hallmark capture script where feasible:
   - `node /c/Users/pauly/.agents/skills/hallmark/scripts/capture.mjs http://localhost:3000/<route> --out .hallmark/capture --name <route-name> --sizes desktop,phone`
4. Hallmark render verification, using the actual skill script rather than assuming an `npx` binary:
   - `node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs <target-files> --genre modern-minimal --render --scope page --url http://localhost:3000/<route>`
   - Fix every FAIL; fix or explicitly waive every REFLEX. Copy findings remain notes until copy approval.
5. Visual verification at minimum 390px mobile and 1440px desktop for:
   - `/`
   - `/place/about`
   - `/features`
   - `/features/catalog`
   - `/features/visibility`
   - `/features/storefront`
   - `/features/commerce`
   - `/features/multi-location`
   - `/why-visibleshelf`
   Validate 320px for directory-critical or checkout-adjacent public flows if affected.
6. Anchor verification:
   - `/features#pricing`
   - `/features#qr`
   - `/features/visibility#qr` after migration
   Include keyboard focus/scroll behavior and sticky-nav occlusion, not only visual scroll position.
7. Wiring verification:
   - compare the preflight link/anchor/UTM inventory against the final implementation;
   - verify no route, form field, handler, test id, analytics event, or copy string changed unintentionally;
   - verify metadata is unique and inherited only intentionally.
8. When the decision-matrix control plane is implemented, additionally verify:
   - API service/repository tests for publish validation and fallback behavior;
   - admin route authorization tests;
   - tenant/operator visibility-boundary tests for CRM and Marketing Ops artifacts;
   - keyboard, reduced-motion, and no-JavaScript behavior of the matrix;
   - migration/rollback behavior for published matrix versions.
9. Before deploy, full build per project rules:
   - `pnpm build`

---

## 19. Explicit non-goals

This spec does not authorize:

- repricing tiers;
- changing capability entitlements;
- changing claim or verification behavior;
- replacing the tier contract;
- removing `/directory/about`;
- converting `/solutions/*` campaign pages into canonical feature pages;
- inventing service-level promises such as concierge onboarding, done-for-you migration, or monthly reporting unless those services actually exist;
- adding fake testimonials, ratings, or merchant counts;
- naming UENI or using third-party UENI screenshots in public marketing without a separate legal/brand decision;
- using unclaimed merchants as implied case studies or endorsements;
- shipping raw AI-generated raster art as final public evidence or system illustration;
- changing analytics instrumentation, backend entitlement behavior, or measurement capabilities as part of this content restructure;
- inventing one-time-payment products, subscription-free maintained services, or assisted-service offers before billing/operations support them;
- allowing DB-backed marketing configuration to override tier-contract pricing, entitlement truth, or billing truth;
- exposing internal CRM notes, operator-only service state, or restricted Marketing Ops artifacts in tenant-facing matrix views;
- treating the first public matrix rendering as proof that the full DB-backed admin control plane exists.

---

## 20. Decision record proposed by this spec

| Decision | Proposed resolution |
|---|---|
| Canonical public system page | `/place/about` |
| Canonical capability index | `/features` |
| Canonical pricing location for this slice | `/features#pricing` |
| Feature-depth organization | Child routes by merchant capability domain |
| Positioning/moat content | `/why-visibleshelf` |
| Provenance/trust content | Canonical module within shared `/place/about`; `/directory/about` is compatibility/redirect/shared render only |
| Campaign solution pages | Leave as campaign landers; cross-link only where useful |
| Copy migration order | Extract verbatim first, then approved narrative rewrite |
| Public model | Found → Claimed → Connected → Visible → Chosen → Measured |
| Measurement depth | Embedded in relevant pages first; no standalone measurement route until the attribution/reporting audit |
| Public chrome | One shared slab nav/colophon system; no forked hero navigation |
| AI-assisted flows | Final assets are real-system diagrams rebuilt as SVG/HTML/CSS/vector, not raw AI raster art |
| Audience handling | Merchant-primary narrative with an explicit shopper/directory path |
| Surface positioning | Options menu of coexisting visibility surfaces, not winner-take-all website replacement |
| Buying-mode positioning | Free, one-time, subscription/maintained, and assisted modes may be presented only when operationally and commercially true |
| Decision matrix | Shared surface × buying-mode fit-gap model spanning public choice, tenant maintenance, and operator intervention |
| Matrix persistence target | DB-backed, versioned, admin-maintained presentation metadata validated against tier/entitlement/billing truth |
| Tenant state language | Platform-native visibility-state strip extends the existing plan-summary architecture |

---

## 21. Open questions

1. Should `/why-visibleshelf` appear in primary navigation immediately, or live in the footer/colophon until there is stronger proof content?
2. Which real listing/storefront/product record should be the canonical closing artifact for each public page, and which artifacts require merchant approval?
3. Does measurement copy need to wait for a dedicated analytics attribution audit, or can current reporting surfaces support it accurately enough for a future `/features/measurement` page?
4. Should `/features/visibility` use one `#qr` section for both QR and flyer/offline entry, or should offline entry become a separate detail surface later?
5. Which component owns the final shared public chrome after the active Hallmark homepage redesign lands: `PublicChromeHeader`, the hero's slab navigation, or a new shell?
6. What exact CTA labels and routes win the claim/find/add-business audit, given the current drift between “Find your page,” “Claim your free listing,” `/directory`, and `/directory/add-business`?
7. Which assisted onboarding or operator-support behaviors actually exist and can be referenced without inventing a UENI-style concierge promise?
8. Should API/custom-integration and security/compliance capabilities remain matrix-only, or do they justify a future technical/trust surface?
9. What analytics coverage already exists for evaluating the restructure itself, and should missing CTA/journey instrumentation become a separate implementation spec?
10. For `/directory/about`, should consolidation use a hard redirect to `/place/about` or a shared render with canonical metadata? The route decision should weigh existing SEO/indexing, claim-flow links, and maintenance risk.
11. Which bounded one-time deliverables are real or desired, and do they require new billing SKUs, entitlement records, service orders, or operator fulfillment states?
12. Which assisted-service behaviors are operationally true today, and which require explicit scoping before they can appear in the decision matrix?
13. Which team owns the matrix Admin UI, schema migrations, publishing workflow, and validation rules after the public narrative migration?
14. ~~Which Marketing Ops/CRM artifact types already have customer-visible/internal/restricted classification, and what migration is needed before they can evidence tenant matrix recommendations?~~ **Resolved (2026-12-16 walkthrough):** no classification exists — visibility is implicit in `delivery_status`/`sent_method`/gallery tokens. Decision: add an explicit `visibility_class` column to `mkt_deliverables_list` with backfill, rather than deriving in the read path.
15. ~~Should the tenant visibility plan be a new first-class dashboard route, an extension of the existing plan-summary page, or a progressive enhancement of the dashboard home?~~ **Resolved (2026-12-16 walkthrough):** progressive enhancement first — fit-gap recommendations ship as a dismissible dashboard card fed by the published matrix + declared requirements + live strip state; promote to a first-class `/t/{id}/visibility-plan` route only when requirement volume justifies it.
16. **Requirements engine shape (decided 2026-12-16):** full requirements engine — separate tables per requirement kind (surface goals, constraints, buying-mode preferences) rather than a single typed-rows table; goal tracking includes target dates, progress, parent/child hierarchy, and milestone links, not just status flags. All rows carry `source` (merchant_declared | operator_entered | observed) + provenance per §1443 — inferred state is never presented as intent.
17. **Operator views sequencing (decided 2026-12-16):** read view first — operator read-only view of tenant visibility state + declared requirements + fit-gap behind a role check (scoped tenant endpoints). Operator *writes* (requirement entry, overrides) deferred until the `decision_matrix_audit` trail pattern is deliberately reused.

These questions affect emphasis and implementation order, not the core extraction map.

---

## Appendix A — Gap sweep outcome, 2026-12-10

A gap sweep was run against the current codebase, the upstream Hallmark rules, the platform Hallmark redesign spec, and the existing platform copy canon. The pass resulted in the following corrections being incorporated into this document:

- reconciled the six-stage model with the established three-beat promise in `docs/PLATFORM_COPY_PLATFORM.md` instead of allowing two competing public narratives;
- added merchant/shopper audience separation, platform-owned/external/merchant-controlled surface hierarchy, and state-aware rendering expectations;
- incorporated UENI lessons without exposing internal host-classification labels or using the His Grace example as unauthorized public proof;
- connected hosted-subdomain positioning to the existing `builder_subdomain` / host-registry operational model while keeping those labels internal;
- incorporated the seed/claim operational contract: free gateway vs trial distinction, five-product claim incentive, provenance-gated public fields, sourced-attribute/SNAP evidence rules, non-instant claim verification states, embedded Entry Presence handoff, and conditional post-claim GBP surfacing;
- corrected the initial canonical-explainer mistake: `/place/about` is an existing, tested, merchant-facing pre-claim/system page and is the preferred canonical About route; `/directory/about` is a compatibility route, and `/how-it-works` must not become a competing third narrative document;
- incorporated the tested claim → connect → live ladder, including connect-path equality, control-before-inventory, and the page-live vs Google-live timing distinction;
- tightened screenshot rules around provenance, approval, redesign-mockup misuse, image performance, and artifact metadata;
- constrained AI-generated illustrative flows so final assets must be semantically labeled real-system diagrams rebuilt as SVG/HTML/CSS/vector, not raw AI raster art;
- added public-chrome ownership, CTA-routing, claim-vs-add-business, UTM-preservation, and “How it works” link-drift requirements;
- expanded the extraction map to include hidden data/constants and assigned every legacy feature card to a destination or explicit matrix-only disposition;
- added adjacent `/solutions/*` and `/compare/*` campaign-surface risk because those pages can cannibalize or contradict the canonical narrative;
- added server-component/client-island rendering guidance rather than copying the legacy client-heavy page architecture into every new route;
- corrected implementation sequencing so extraction happens one gated migration slice at a time, with `/features/commerce` as the recommended pilot;
- added the measurement-route decision, analytics coverage inventory, copy-approval matrix requirement, metadata inheritance risks, anchor focus/scroll behavior, and performance/accessibility criteria;
- corrected the Hallmark verification command to use the actual `sloplint.mjs` script and capture workflow.

Remaining gaps are intentionally recorded as open questions rather than hidden in implementation detail: artifact approval, measurement substantiation, final CTA routing/labels, public chrome ownership, assisted-service truth, and analytics instrumentation coverage.

---

## Appendix B — Full-spectrum codebase gap audit, 2026-12-10

A second verification pass audited the spec directly against `apps/web`, `apps/api`, `shared/tier-contract.json`, `next.config.ts`, `proxy.ts`, and existing Vitest guards. The following codebase-specific gaps were patched:

- **Legacy `chain_*` pricing drift (`shared/tier-contract.json` vs web copies):** `chain_starter`, `chain_professional`, and `chain_enterprise` are `inactive_legacy` and omitted from the fixture's active `pricing` map, while `tier-features.ts` still carries legacy chain prices and `features/page.tsx` renders `$199/mo` indirectly plus hardcoded `$1,999/mo` and `$4,999/mo`. `/features/multi-location` is now gated against active `organization` / `enterprise` pricing before publishing any chain price figures.
- **SKU-limit and `AGENTS.md` tier-summary drift:** Documented the live discrepancy between `features/page.tsx` (`75` vs `200` products indexed on `Nearby` / `Storefront+`) and `PlaceAboutClient.tsx` (`200` across all three), plus the stale `AGENTS.md` summary line, with `shared/tier-contract.json` and the entitlement resolver pinned as canonical.
- **Existing Hallmark CSS & root layout constraints (`vs-home-redesign.css`, `globals.css`, `layout.tsx`):** Documented that `--vs-*` tokens, `.vs-features-page` selector overrides, and `body:has(...) header { display: none !important; }` suppression already exists; noted `layout.tsx` `export const dynamic = 'force-dynamic'` and `title.template: '%s | VisibleShelf'` (forbidding `| VisibleShelf` in child route titles).
- **Public chrome & Floor violations (`PublicChromeHeader`, `PlaceHeader`, `DirectoryHeader`, `PublicFooter`, `PoweredByFooter`):** Recorded that `/place/about` inherits the violet gradient `PlaceHeader` through `app/place/layout.tsx`, `/directory/*` inherits the parallel `DirectoryHeader`, `PlaceAboutClient` closes with `PoweredByFooter` (with an `⚡` emoji icon), and `PublicFooter` still uses `uppercase tracking-wider` on headings/brand text.
- **Global sitemap reality (`next.config.ts` → `apps/api/src/routes/directory-presence-public.ts`):** Replaced the conditional sitemap note with the actual architecture: `/sitemap.xml` rewrites to `/api/public/directory/sitemap.xml`, whose `core` urlset currently omits `/`, `/place/about`, `/features`, `/features/*`, and `/why-visibleshelf`.
- **Pinned test guards & link drift:** Added `DirectoryMerchantCtaBand.test.ts` (which pins `href="/directory/about"`) and `ShelfSlotsPreview.test.ts` (which pins mount-gated SSR crawl exclusion) to the verification contract and file-level plan requirements, and inventoried `apps/web/src/components/settings/PlatformSettings.tsx`, `DirectoryClient.tsx`, `LandingHero.tsx`, and `DirectoryMerchantCtaBand.tsx` as `/directory/about` callers.
- **Pinterest URL builder bug & `/guides/*` adjacent surface:** Flagged `buildPinUrl()` in `apps/web/src/lib/pinterest/pinCampaigns.ts` appending `?utm_source=...` after `#qr` (breaking query-string parsing), and added `/guides/*` alongside `/solutions/*` and `/compare/*` (noting external `placehold.co` OG images and double-suffixed titles).
- **Platform-apex routing (`proxy.ts`):** Added a verification requirement that new `/features/*` and `/why-visibleshelf` routes are classified cleanly as platform-apex routes rather than tenant storefront paths.
- **Hallmark word/hero/emoji rules:** Added explicit hero word/character bounds, no-emoji rule, `<details>` reference to `features/page.tsx`, and CSS-stamp waiver guidance for specification tables exceeding the editorial word budget.
