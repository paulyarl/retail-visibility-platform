# Narrative Copy-Approval Matrix

**Status:** Approved — operative decisions are recorded in §12 below; earlier header text is superseded.
**Date:** 2026-12-10 (approval rows retain their recorded session dates)
**Spec:** `docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md` Slice 3, step 1
**Rule:** "Produce a copy-approval matrix before editing: page, slot, current copy, proposed copy, claim source, evidence artifact, and approver."

## How to review

- Each row is one copy slot. Approve, edit, or reject per row.
- **Proposed** copy marked `[§6]` comes from the spec's canonical narrative block; `[new]` is newly drafted here for the first time and needs full scrutiny; `[keep]` means verbatim copy already passes.
- Rows marked **VERIFY** are factual claims that must be checked against the implementing service or entitlement resolver before they may publish at all — regardless of wording approval.
- Approver column: `operator` = pauly approval sufficient; `legal` = factual/commercial claim needing legal-adjacent review; `measurement` = blocked until instrumentation audit (§21) confirms the claim.

---

## 1. Cross-cutting decisions (approve before any page row)

### 1.1 CTA canonical action map (spec §7.3 — decision required)

| Slot | Current | Proposed | Notes |
|---|---|---|---|
| Primary merchant action label | "Find your page" (home) vs "Claim your free listing" (features) | **"Claim your free listing"** everywhere | Copy platform canon; "Find your page" retired |
| Primary merchant action href | `/directory/add-business` (multiple) | **Decision needed**: seed-aware claim entry — for businesses already seeded, `/directory/add-business` frames addition, not claim. Options: (a) keep href, fix framing; (b) route through directory search-first claim flow | spec §7.3 forbids casual normalization |
| Signup links | `withUTM('/auth/signup')` | keep `withUTM` wrapper on all migrated CTAs | wiring constraint, not copy |
| Secondary action | "Contact Sales" | keep | — |

### 1.2 Terminology conformance (spec §6.3 — applies to every page)

| Current usage | Where | Rule | Action |
|---|---|---|---|
| "Google SWIS" leads copy | `/features` final CTA, catalog sections | Google Search/Shopping/Maps first; SWIS parenthetical at most | rewrite at row level |
| "seed" as merchant-facing jargon | place surfaces | "listing assembled from public information" | rewrite at row level |
| "75 products indexed" on Nearby tier | `features/page.tsx` pricing | **VERIFY** vs entitlement resolver — conflicts with `PlaceAboutClient` "200 inventory items" across three tiers | factual fix, not copy |
| Chain tier prices $199/$1,999/$4,999 | removed from hub in extraction | stay removed; multi-location pricing only after billing verification per §10.5 | already enforced |
| dashes "—" in headings, "Everything you need to…", "Seamless" | all extracted pages | recorded NOTEs in Hallmark stamp | rewrite at row level below |

---

## 2. `/` homepage

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| Hero headline | (existing settled hero, verbatim-locked) | §6.1: **"Found from public evidence. Claimed by you. Connected to your real inventory. Visible where nearby shoppers search. Chosen at your counter. Measured as demand."** — compressed variant may be needed for ≤7-word hero rule; alternative: "Your shelves, visible where neighbors search" `[new]` | platform positioning doc | none needed (thesis) | operator |
| Hero supporting sentence | (existing) | §6.1 supporting paragraph, trimmed to ≤12 words for hero slot; full paragraph moves to narrative spine band | §6.1 | — | operator |
| Narrative spine band | does not exist | six-stage rail: Found → Claimed → Connected → Visible → Chosen → Measured, sentence-case labels `[§6]` | spec §3.1 | — | operator |
| Measurement sentence in spine | does not exist | "the visibility loop should help you understand what discovery is producing" — **weakened form** until §21 audit | §6.1 caveat | analytics audit | measurement |
| Hero CTAs | per current wiring | per §1.1 decision | — | — | operator |

---

## 3. `/place/about`

Batch B already composes this page; rows here are copy-only refinements.

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| System narrative paragraph | ladder-preserving composition (current) | §6.2 canonical block, rendered through the existing claim → connect → live ladder, not replacing it | §6.2 | live claim flow | operator |
| "Live" promise | (current ladder copy) | keep two-moment truth: products appear on your page quickly; Google visibility is days-to-weeks, controlled by Google | CONNECT_LADDER_COPY_SPEC truth rule 3 | — | operator |
| Connect verb usage | mixed | "Connect" as single verb across Clover/Square/NRS/manual/CSV; paths are alternatives, never a checklist | truth rule 1 | — | operator |
| Product-slot incentive line | (current) | **VERIFY** count against entitlement resolver — 200 vs 75 conflict | entitlement resolver | resolver output | operator |

---

## 4. `/features` hub

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| Hero headline | "Everything your store needs to be found." | cliche per gate 19. Proposed: **"Make your physical shelves visible."** `[new — matches metadata title]` or §6.1 compressed | positioning doc | — | operator |
| Invisible Shelf Problem section | full essay in hub | compress to summary tile + link to `/why-visibleshelf`; essay already moved | §12 extraction map | — | operator |
| Feature grid cards | undifferentiated grid | decompose: each card becomes a summary linking its detail page (catalog/visibility/storefront/commerce/multi-location) | §12 | — | operator |
| Trial section claims | "Cancel during the trial with no charges", "read-only visibility mode" | **VERIFY** each against billing + read-only fallback behavior before keeping | billing resolver | entitlement tests | operator |
| Final CTA "from Clover POS to Google SWIS" | leads with SWIS | "from Clover POS to Google Search, Shopping, and Maps" | §6.3 | — | operator |

---

## 5. `/features/catalog`

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| Hero | "Connect your inventory once" `[composed]` | keep — conforms | — | — | operator |
| "Generate in 5 minutes" / "Enrich in 50 minutes" / "Ready in 55 minutes" | legacy time claims | **VERIFY** against actual wizard/scanning performance or remove numbers: "a starter catalog in minutes" | product instrumentation | scan logs | measurement |
| "100 fully enriched products" | legacy | **VERIFY** — what does quick-start actually generate? | QuickStart service | service behavior | operator |
| "16.7 hours / $417.50" old-way cost | legacy comparison | **VERIFY** or frame as illustrative estimate with stated basis | none known | — | operator |
| Section head "Quick Start Wizard + Product Scanning" | legacy | keep (factual feature names) or "Generate, then enrich" `[new]` | — | — | operator |
| Clover-vs-NRS-vs-wizard framing | comparison cards | reorder as alternatives, no ranking; merchant-built CSV included | §10.1 copy rule | — | operator |

---

## 6. `/features/visibility`

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| Hero | "Put real products where nearby shoppers search" | keep — conforms | — | — | operator |
| Section lede "Everything you need to show up where shoppers look" | cliche | **APPROVED:** "Your business details, correct everywhere shoppers look" | §10.2 | — | operator |
| Google card bullets | "Google Shopping feeds / Business Profile sync / Maps integration / Local SEO optimization" | **VERIFY** each against actual GBP/commerce surface support; keep verbatim if accurate | GBP integration services | integration docs | operator |
| GBP boundary note | absent | add: post-claim reviews/posts/photos on platform pages require entitlement + merchant display setting — not universal | §10.2 item 6 | entitlement resolver | operator |
| QR card | "High-res QR codes / Print-ready formats / Product-specific codes / Trackable campaigns" | **VERIFY** "trackable" against QR analytics instrumentation | QR service | analytics events | measurement |

---

## 7. `/features/storefront`

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| Hero | "A storefront built from real product truth" | keep — conforms | — | — | operator |
| "No website developer needed!" | legacy | tone: "No website developer needed" (drop exclamation) or fold into spec table row | §10.3 positioning | — | operator |
| Coca-Cola before/after example | legacy mock product card | keep as labeled illustration; Slice 4 replaces with real storefront artifact | §4.5 evidence standard | real storefront screenshot | operator |
| Missing: address model, product page anatomy | absent in legacy copy | new content needed — draft in copy pass from storefront service truth, not invention | §10.3 required sections 3-4 | tenant address resolver | operator |

---

## 8. `/features/commerce` (pilot — mostly conforming)

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| "70%+ cart abandonment rate" | verbatim | **VERIFY** — industry statistic needs a source or removal; high-risk claim | none known | — | legal |
| "10-15% holding deposit" | verbatim | **VERIFY** against actual deposit configuration range | commerce service | deposit config | operator |
| Fee/holding-fee explanation | verbatim | §10.4: retain only if current and legally/factually reviewed | payment services | — | legal |

---

## 9. `/features/multi-location`

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| "This is what enterprise retailers pay $50K+/year for" | legacy, in ChainPropagationCallout | **REMOVE or VERIFY** — unsupported competitor-pricing claim; highest-risk line in extraction | none known | — | legal |
| "8 Propagation Types - Complete Chain Control" | dash + hyphenated head | "Eight propagation types. Complete chain control." or sentence-case head | — | — | operator |
| "Hours Saved Per Rollout" metric tiles | legacy | **VERIFY** — invented-looking metric; remove unless measured | none known | — | measurement |
| Hero | "Operate many locations without copying work" | keep — conforms | — | — | operator |

---

## 10. `/why-visibleshelf` (highest-risk page per §11.4)

| Slot | Current copy | Proposed copy | Claim source | Evidence artifact | Approver |
|---|---|---|---|---|---|
| Four barriers content | legacy | **verify-first per claim** — same policy as network effects | §11.4 rule | per-claim sources | operator+legal |
| Network effects loop claims | legacy | **APPROVED POLICY: verify-first per claim** — each claim individually sourced before publish; no blanket thesis framing | §11.2 | per-claim sources | operator+legal |
| Market-size / savings / retailer-count claims | legacy scan needed | remove any invented market sizing per §11.4 | — | — | legal |
| North Star copy | "VisibleShelf meets retailers where they are…" | keep — thesis language, conforming | — | — | operator |
| Google SWIS access barrier mentions | legacy | apply §6.3 terminology | §6.3 | — | operator |

---

## 11. Verification queue — RESULTS (2026-12-16)

1. **Entitlement product-count ceilings — VERDICT: no truth exists.** Neither 75 nor 200 appears in any enforcement path or the fixture. The only coded per-tier product ceilings are legacy (`tiers.ts`: google-only 1000, starter 5000). Copy surfaces disagree with each other: features hub + signup wizard say discovery 75 / storefront 200; `PlaceAboutClient` says 200 on all three triad tiers. **OPERATOR PACKAGING DECISION (2026-12-16): ceilings are packaging truth — presence 200 / discovery 75 / storefront 200.** Copy aligns all surfaces to this set (`PlaceAboutClient` discovery line corrects 200→75). Enforcement does not yet exist — backlog item: implement entitlement ceilings matching these numbers so system truth catches up to packaging truth.
2. **Quick-start wizard — partial truth.** `QUICK_START_PRODUCT_LIMIT` default 500 is an eligibility cap (catalog must be under it), not an output claim. No evidence found for "100 fully enriched products" or the 5/50/55-minute timings. Decision 9 (strip to qualitative) stands.
3. **Deposit configuration — VERDICT: "10-15%" is FALSE.** `deposit_percentage` validates min 5 / max 50; default 15% (`DEPOSIT_CONFIG.DEFAULT_PERCENTAGE`); optional min/max cents caps. Correct copy: "a holding deposit — 15% by default, configurable from 5% to 50%".
4. **QR campaign tracking — not yet inspected.** Deferred; qualitative copy ("print-ready QR codes") is safe regardless since decision 9 strips the tracking claim.
5. **Measurement audit (§21) — not yet run.** Decision 5 (weakened hedge) already accounts for this.
6. **Billing/trial behavior — not yet inspected.** Trial-section rows stay VERIFY-held.

### Baymard citation — VERIFIED

"70%+ cart abandonment" is citable: Baymard Institute meta-average of 50 studies = **70.22%** (baymard.com/research/checkout-usability). Caveat from source-tracing: Baymard restates other studies rather than measuring directly — cite as "Baymard Institute's average across 50 studies". Approved copy form: "about 70% of online shopping carts are abandoned (Baymard Institute, average across 50 studies)".

---

## 11b. Address-model copy — DRAFT FOR OPERATOR REVIEW (not published)

Grounded in `apps/api/src/lib/storefront-url.ts` (`resolveStorefrontCanonical`) and `CustomDomainService`:

> **One store, three addresses.**
>
> Your storefront lives at an address that grows with you:
>
> 1. **Your page on VisibleShelf** — live from day one, no setup. Shoppers find it through the directory and your links.
> 2. **Your subdomain** — `yourstore.visibleshelf.com` when you choose it. Same storefront, your own label in the address bar.
> 3. **Your own domain** — `yourstore.com`, verified and secured by the platform. One active custom domain per store, available as an add-on or with your plan.
>
> Your products follow the address — the same catalog serves every level, and links you have already shared keep working when you move up.
>
> Selling through Google Shopping requires a domain you control: the platform page alone does not qualify, a subdomain or custom domain does.

Product-page anatomy draft:

> **Every product gets a page built for a nearby shopper.**
>
> Photo, price, and whether it is in stock — no account needed to look. A shopper can ask the store directly (WhatsApp or phone), get directions, or buy for pickup where checkout is enabled. The same product truth feeds the directory, your storefront, and Google — update it once.

Evidence artifacts: `resolveStorefrontCanonical` ladder (custom > subdomain > path, active-only); `MAX_LIVE_DOMAINS_PER_TENANT = 1`; capability gate `storefront_domains_custom_domain`; GMC merchant-controlled-domain requirement in `GMCProductSync` ("not published" on path-only).

**REVIEW OUTCOME (2026-12-16): both paragraphs APPROVED as drafted by operator.**

---

## 12. Approval record

| Row range | Decision | Approver | Date | Notes |
|---|---|---|---|---|
| §1.1 CTA label | APPROVED: "Claim your free listing" everywhere | operator | 2026-12-16 | "Find your page" retired |
| §1.1 CTA href | APPROVED: search-first `/directory`; add-business becomes no-results escape hatch | operator | 2026-12-16 | no smart-router page |
| §1.2 terminology | APPROVED: full conformance sweep | operator | 2026-12-16 | SWIS demoted, "seed" replaced, single "connect" verb |
| §2 home hero | APPROVED: "Your shelves, visible where neighbors search" | operator | 2026-12-16 | full six-part sentence moves to spine band |
| §2 measured promise | APPROVED: weakened hedge now | operator | 2026-12-16 | "should help you understand what discovery is producing"; strengthen post-§21 audit |
| §3 place/about | APPROVED: §6.2 verbatim through existing ladder | operator | 2026-12-16 | two-moment "live" rule preserved |
| §4 hub hero | APPROVED: "Make your physical shelves visible." | operator | 2026-12-16 | aligns headline with metadata title |
| §4 hub structure | APPROVED: compress essay + link out; feature-grid decompose | operator | 2026-12-16 | hub becomes routing atlas |
| §5 catalog numerics | APPROVED: strip to qualitative | operator | 2026-12-16 | numbers return in Slice 4 as measured artifacts |
| §6 visibility lede | APPROVED: "Your business details, correct everywhere shoppers look" | operator | 2026-12-16 | control angle over verification angle |
| §6 GBP boundary note | APPROVED as drafted | operator | 2026-12-16 | honesty copy per §10.2 item 6 |
| §5 intake framing | APPROVED: peer reordering, no ranking | operator | 2026-12-16 | spec §10.1 |
| §7 storefront tone | APPROVED: drop exclamation | operator | 2026-12-16 | |
| §7 address-model copy | APPROVED process: inspect resolver, draft, operator reviews before publish | operator | 2026-12-16 | only genuinely new copy in pass |
| §8 commerce claims | APPROVED: verify both cheaply, keep if true | operator | 2026-12-16 | cite Baymard; inspect deposit config |
| §9 multi-location | APPROVED: remove $50K line and hours-saved tiles outright | operator | 2026-12-16 | propagation model carries the value |
| §10 why-visibleshelf | APPROVED: verify-first per claim — diverges from agent recommendation | operator | 2026-12-16 | page copy holds until each claim individually sourced |

### §10 verify-first audit — RESULTS (2026-12-16)

Product-truth claims audited against code; rhetorical moat/thesis claims conform under the North Star precedent (thesis language, not product claims):

- **"Real-time" sync/inventory claims — CORRECTED.** POS sync is scheduled polling (`clover-stock-sync`, `square-stock-sync`), not real-time. Fixed: "Real-time inventory systems" → "Inventory visibility systems"; "Real-time sync across multiple platforms" → "Automated sync…"; "real-time inventory" → "automated inventory sync".
- **Clover-only universal claims — CORRECTED where universal.** Square integration also exists (`square_integrations_list`, `catalog-sync`); manual/CSV entry paths exist. "Every tier is powered by the same Clover integration" → "same platform infrastructure and POS integrations"; "One Clover connection powers everything" → "One POS connection…". Deliberately kept: the "Clover Ecosystem Access" moat card (Clover is the deepest integration — SWIS push — and the copy is conditional "your existing Clover setup") and the engineering-complexity bullet naming Clover as a barrier component.
- **Verified-true, kept:** "No marketplace commission on in-store sales" (no marketplace take-rate exists); "See What's In Store integration is complex"; claim CTA → `/directory` consistent with canonical routing; "15% deposit" model referenced only qualitatively ("deposit-backed visits") — no stale percentages on this page.
- **Thesis/opinion, kept per North Star precedent:** four-barriers framing, network-effects loop, middle-market gap, "years ahead" — market-positioning argument, not product claims; no invented market sizing found (matrix §10 removal rule satisfied — nothing to remove).
- **Remaining hold:** none blocking. Page is cleared for the narrative as audited; any future quantitative claim added to this page still requires per-claim sourcing.
| §11 verification queue | EXECUTED — verdicts recorded in §11 | operator | 2026-12-16 | deposit 10-15% FALSE (5-50%, default 15); product ceilings no truth existed; Baymard 70.22% citable |
| product ceilings | APPROVED: standardize as packaging truth — presence 200 / discovery 75 / storefront 200 | operator | 2026-12-16 | enforcement backlog item required; diverges from agent strip recommendation |
| address-model paragraph | APPROVED as drafted | operator | 2026-12-16 | grounded in resolveStorefrontCanonical |
| product-anatomy paragraph | APPROVED as drafted | operator | 2026-12-16 | "feeds Google" reads discovery-tier boundary |

## 13. Platform category anchor — "what it is" line — DRAFT FOR OPERATOR REVIEW (not published)

**Gap identified 2026-12-10:** every surface leads with outcomes ("make your physical
shelves visible", "connect your inventory once") but nothing names the category in
plain terms. A first-time visitor must assemble "it's my store's website plus local
visibility" from the parts. Per spec §10.3 the fix must not collapse to "another
website builder" — the category is named in service of the differentiator. One line,
placed strategically (dot-connector), not repeated across surfaces.

### 13.1 Candidate anchor lines (pick one, or edit)

| # | Proposed `[new]` | Notes |
|---|---|---|
| A | **"Your store's website — one that runs on your real inventory and shows up everywhere nearby shoppers look."** | category + differentiator + bridge, no brand names |
| B | **"Put plainly: VisibleShelf is your store's website, powered by your actual shelves — with Google, maps, and your own listing kept in sync."** | names Google/maps explicitly (GBP/SEO support clause) |
| C | **"Think of it as your store's website — except the shelves on it are real, and so is the foot traffic it sends."** | most editorial; risk of reading as clever over clear |
| D | **"Your store's website — as light as a page with your story, photos and a WhatsApp button, or as full as a live catalog that shows up everywhere nearby shoppers look."** | **spectrum-aware (recommended)**: covers presence-only merchants (magazine-style page, about, WhatsApp, media) AND catalog merchants; matches the Entry Presence → catalog tier ladder |

**Operator correction 2026-12-10:** not all merchants want a product-catalog site —
some want a simple magazine-style presence (about, WhatsApp, photos, videos).
Candidates A–C overclaim catalog-first for that segment; D frames the shape ladder
(presence → catalog → visibility → commerce) instead of the top rung only.

**APPROVED + MOUNTED 2026-12-10 — candidate D:**
- `/features` hub intro — appended as the plain-category restatement after the
  "built by retailers" bridge sentence.
- `/why-visibleshelf` hero — second supporting line under the barriers lead.
- `/place/about` relaxed to match (operator direction: "inclusive of products and
  websites"): hero support now names the presence-only end state ("some stores stop
  there, and it is a complete website"); ladder intro changed to "only step one is
  required… inventory and everything past it is optional growth"; proof list gained
  a "real page from day one — story, photos, WhatsApp" bullet.

### 13.2 Placement slots (one or two max — do not repeat everywhere)

| Page | Slot | Current | Action | Approver |
|---|---|---|---|---|
| `/features` hub | intro block, after the "built by retailers" bridge sentence | "VisibleShelf is built by retailers for retailers: the bridge between physical shelves and local search…" | append chosen line as the plain-category restatement, or fold into that sentence | operator |
| `/why-visibleshelf` | hero supporting line or first WhySections lead | "The barriers local stores face, why this position is difficult to copy, and what guides the platform." | add chosen line before/under it — the page answers "why", this answers "what" first | operator |

Claim source: positioning (thesis), not a product claim. Evidence artifact: none needed.
Supplemental detail allowed in a second clause only: "with your Google Business
Profile and local SEO kept in sync" — per spec rule that Google is one distribution
surface, not the destination.

---

## 14. Merchant-communication pivot — package vocabulary + lifecycle inventory

**Date:** 2026-12-17
**Spec:** `docs/MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md` (D7 hybrid governance — banned phrases + definitions bind immediately via `apps/web/src/lib/copy/banned-phrases.test.ts`; this matrix remains the per-row approval gate for all marketing copy)

### 14.1 Package vocabulary (binding now — enforced by code maps, not prose)

| Slot | Value | Source |
|---|---|---|
| Package names | Get Found / Get Established / Get Nearby / Get Seen / Get Sales / Get Scale | `TIER_DISPLAY_NAMES` (synced from `shared/tier-contract.json`); card copy in `PUBLIC_PACKAGES` |
| Free package phrasing | "Free. No cost, always." | D7 vocabulary rule — never "free forever" or "free trial" for the package |
| Trial mechanism phrasing | "14-day trial" / "14-day trial of any paid package" | D8 — never "free trial" adjacent to the free package |
| Add-on names | Launch Pack ($299 one-time) / Managed+ ($99/mo) / Get Established ($249 one-time, $99/yr Site Care) / custom domain ($10/mo) | `ADDON_PRICING` in `public-pricing.ts`; `bsaas_catalog` rows (migration 395) |
| Sales-assisted path | "Talk to us" → `/contact` | organization/enterprise unpublished (locked decision) |

### 14.2 Lifecycle / transactional copy inventory (claim-consistency check)

Every surface a merchant touches that isn't a marketing page — these must speak the new vocabulary or they contradict it. Status after Phase 0 fixes:

| Surface | File | Status |
|---|---|---|
| Claim-welcome email | `DirectoryClaimEmailService.ts` | subject/body ok; **VERIFY** "printable flyer + storefront QR — free for your first year" (dp bag has `directory_entry_qr_*` but no `flyer_*`/`storefront_qr_*` keys — is the offer real on Get Found?) |
| Claim-denied email | `DirectoryClaimEmailService.ts` | ok — no tier claims |
| Invoice plan name | `InvoiceEmailService.ts` | **FIXED** — was raw key (`Directory_presence`); now `tierDisplayName()` via `TIER_LIMITS` |
| Trial-expiration email | — | **does not exist** — flagged: the D8 trial→Get Found transition has no email touchpoint; Phase 1/2 must add one that says "your page stays live on Get Found — no cost, always" |
| Dashboard upgrade nudge | `WhatYouCanDo.tsx` | **FIXED** — was selling demoted `presence` ($29) + stale claims (500/5,000 SKUs, "unlimited"); now sells Get Seen ($49, 200 slots) + "Talk to Us" for org |
| Inquiry shadow tiers | `TenantInquiryEmailService.ts` | **FIXED** — `TENANT_SHADOW_TIERS` default now `directory_presence,google_only,discovery` (was `free,presence,discovery` — `presence` demoted, `free` never a key) |
| Signup wizard | `SurfacePicker`/`SeedMatchCard`/`TierRecap` | remapped in 0.6; copy rows still pending Phase 2 pass |
| Upgrade prompts (`TierUpgradeCard`, `TierGate`, `TenantLimitBadge`) | components/{dashboard,tier} | names/prices resolve via maps — verify no stale claim text in Phase 2 row pass |
| Platform onboarding emails (lead intake, intake portal) | `LeadIntakeEmailService`, `PlatformIntakeEmailService` | VERIFY — operator-facing mostly; check merchant-visible lines |

### 14.3 Copy rows pending (Phase 1/2 drafts must pass through here)

| Slot | Proposed | Claim source | Approver |
|---|---|---|---|
| `/features` PackageSelector taglines | per-card `tagline` in `PUBLIC_PACKAGES` — drafted from package promise; each claim must trace to a capability key | capability bag | operator |
| Reputation claims anywhere | **GBP-scoped only**: "Google review monitoring + AI-drafted responses" (`gbp_directory_reviews`, `gbp_ai_response`). Requests/sentiment/benchmarking/multi-platform = roadmap or Launch Pack/Managed+ *service labor* — never entitlement copy | capability audit (gap sweep #2) | legal |
| Profile-claiming breadth | GBP is the only integrated platform; FB/Yelp/Apple/Bing framed as guided/service work, not automation | gap sweep #3 | legal |
| Deposit/commission language | "no commission on in-store sales" (verified true — `platform_fee_percentage` is 0.00); never "no fees"; if fee policy changes, the approved claim set must be re-verified | DB census | legal |
| "85%+ completion rate" and similar stats | cite-or-strip per precedent; no source today | gap sweep #5 | measurement |
| Founding Merchant proof strip | real rows only; `incentive_disclosed`/`founding_merchant` badge + footnote "Founding Merchants received complimentary setup" | D6 | legal |
| SWIS references | SWIS = **See What's In Store** (the program); "In-Stock Nearby" is the consumer surface | §16.3 correction | operator |
