# Regulated-Category Surface Policy Gating — Spec

Status: **v0.1 — spec, unbuilt**

## Context

Public suggestions brought in a multi-location prospect in a regulated
category (smoke shop, 21+). The seed/claim/directory path is safe —
`gcid:smoke-shop` is a legitimate Google business category and GBP profiles
for regulated retailers are allowed. The risk begins if the prospect claims,
upgrades to a tier granting Google integration, and loads its real catalog.

Google's *Dangerous products* policy flatly prohibits — across Shopping
ads, free listings, **and** local inventory ads (SWIS inherits Shopping
policy, per support.google.com/merchants/answer/3271956):

- Tobacco and tobacco-containing products
- Component parts and anything facilitating consumption — pipes, hookahs,
  rolling papers, filters
- Smoking simulants — e-cigarettes, vapes, e-juice, herbal cigarettes

Meta Commerce and TikTok Shop carry equivalent prohibitions. There is no
"restricted but allowed" path for these goods — no `adult: yes` escape
hatch. Enforcement is item disapproval → account suspension for
repeat/egregious violations, and repeated pushes can trigger
destination-level review of the merchant's storefront domain.

**Current state: zero protection.**

- `evaluateGMCSyncGate` (`apps/api/src/lib/google/capability-gate.ts`) is
  capability-only: storefront type → product types → tier entitlement. No
  category/content layer.
- `swis_listed` is a bare per-item flag; `PATCH
  /google/merchant/product-surfaces/:itemId` writes it with no category
  check.
- The three feed generators (`lib/google`, `lib/meta`, `lib/tiktok`) and the
  scheduled sync jobs (`jobs/gmc-scheduled-sync.ts`, `gmc-sync-retry.ts`)
  filter on status/visibility/product_type/`google_online_excluded` — never
  on content policy.
- POS import (`jobs/clover-stock-sync.ts`) can bulk-ingest a full
  prohibited catalog in one run.

## Design principle

**Full platform, gated pipes.** A regulated-category tenant gets the
complete platform surface — directory listing, storefront, catalog, GBP
profile, claims, upgrades, POS import — at parity with any other tenant.
The flag only closes the *outbound pipes* whose destinations prohibit the
goods: third-party sync channels (Google product listings + SWIS local
inventory, Meta catalog, TikTok shop) **and the checkout pipe** where the
payment processor's own rules restrict the sale (§2.7). The platform is
not the regulator; it is honoring the destination's rules so the
merchant's own Merchant Center account is never put at risk by a push we
made — while the platform's *native* discovery surfaces stay wide open.

## Goals

1. A **policy vocabulary** attached to categories, extensible to future
   policies (CBD, alcohol, weapons, pharmacy).
2. **Three-level gating**: category → tenant → product, with chain/org as a
   roll-up readout.
3. **Policy readouts at every pipeline step** where an operator or merchant
   could push regulated items to a gated surface — suggestions queue, seed
   form, claim/upgrade options, GMC connect, SWIS selection, POS import,
   cockpit views.
4. Legal alignment: terms acknowledge third-party channel policies and the
   platform's exclusion right.

## Non-goals

- **Not catalog policing.** The flag gates *external channel exports* only.
  A merchant's own storefront, directory entry, and internal catalog are
  unaffected — the platform is not Google and is not adjudicating legality.
- No license/permit verification, no legal advice.
- No auto-suppression of listings or seeds — a regulated-category business
  is a fully valid directory tenant.
- GBP business-profile sync (hours, attributes) is unaffected — GBP
  profiles for regulated retailers are allowed by Google.

## §1 Policy vocabulary

### §1.1 Policy IDs — full Google regulated-content alignment

Policies are **domain-scoped, spanning channels** — tobacco is prohibited
on Google, Meta, and TikTok alike, so one policy row covers all three and
a gate checks `channel = any(policy.channels)`. IDs are
`<channel-owner>.<domain>`: the Google rows anchor on Google's own
prohibited/restricted-content taxonomy so the registry maps 1:1 onto the
policy center an operator would read.

| Policy ID | Channels | Google status | Detection surface |
|---|---|---|---|
| `google.tobacco` | google, meta, tiktok | prohibited (incl. pipes, hookahs, papers, vapes/e-juice, simulants) | lexicon-strong |
| `google.weapons` | google, meta, tiktok | prohibited (guns, ammo, explosives, fireworks, combat knives) | lexicon-strong |
| `google.recreational_drugs` | google, meta, tiktok | prohibited (cannabis, **CBD**, delta-8/9, kratom, paraphernalia, psychoactive) | lexicon-strong |
| `google.adult_content` | google, meta, tiktok | prohibited in free listings; restricted in ads | lexicon-medium |
| `google.alcohol` | google, meta, tiktok | restricted in ads; prohibited in free listings/LIA in most regions | lexicon-medium |
| `google.healthcare` | google | restricted — certified pharmacies only; unapproved pharma/supplements prohibited | lexicon-partial + operator |
| `google.gambling` | google, meta, tiktok | restricted | lexicon-partial — default `report` |
| `google.vehicles` | google | prohibited (motor vehicles, boats, aircraft — parts OK) | lexicon-partial + category |
| `google.event_tickets` | google | restricted | category + operator |
| `google.financial_products` | google | restricted (CFDs, complex speculation prohibited) | operator |
| `google.political` | google | restricted | operator |
| `google.counterfeit` | google, meta, tiktok | prohibited | **not lexicon-detectable** — operator-verdict only |
| `google.dishonest_behavior` | google, meta, tiktok | prohibited (hacking tools, fake docs, academic cheating) | lexicon-partial |
| `google.endangered_species` | google, meta, tiktok | prohibited (ivory, protected-species products) | lexicon-strong |
| `payments.tobacco` | payments | processor-restricted (Stripe ToS: tobacco, e-cigarettes) — gates deposit/full checkout per-item, not browsing | same lexicon reuse |
| `age.21` / `age.18` | informational | platform-internal age tag — no gate, drives readouts + variant mapping | tag only |

The honest split in the right column matters: **lexicon-strong** domains
(tobacco, drugs, weapons, endangered species) enforce after their first
report cycle; **partial** domains stay `report` until the lexicon earns
it; **operator-only** domains (counterfeit, financial, political) never
pretend text matching works — they're flagged by category tag or operator
verdict, and the queue doesn't manufacture guesses.

The vocabulary is a **DB registry, not a code constant** — same dual-read
convention as the package-template registry: `surface_policies` +
`surface_policy_terms` tables are authoritative at runtime; a code-side
seed (`lib/surface-policy/seed.ts`) is the bootstrap baseline + contract
anchor. Operators manage policies/terms via admin CRUD; code defines how
a policy *enforces*, the registry defines *what it covers* and *whether
it's live*. Lexicon edits take effect on the next write-check/sweep — no
deploy, no migration for a term addition.

```sql
CREATE TABLE surface_policies (
  id            text PRIMARY KEY,              -- 'google.tobacco'
  channels      text[] NOT NULL,               -- {google, meta, tiktok}
  display_name  text NOT NULL,                 -- 'Tobacco & smoking products'
  google_status text NOT NULL DEFAULT 'prohibited'
                CHECK (google_status IN ('prohibited','restricted','informational')),
  description   text,                          -- links the channel policy URL
  enforcement   text NOT NULL DEFAULT 'report'
                CHECK (enforcement IN ('enforce','report')),
  -- 'report' = flags write evidence + queue rows, but do NOT gate surfaces
  -- (rollout mode; lexicon-partial domains may stay here indefinitely)
  lexicon_version int NOT NULL DEFAULT 1,      -- bumped on term-set edits
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE surface_policy_terms (
  id          varchar(255) PRIMARY KEY,        -- spt-
  policy_id   text NOT NULL REFERENCES surface_policies(id),
  term        text NOT NULL,                   -- 'rolling papers', 'delta-8'
  kind        text NOT NULL DEFAULT 'positive'
              CHECK (kind IN ('positive','negative')),
  -- negative = suppression term ("pipe" alone never flags if the item
  -- also matches a negative — plumbing/hardware carve-outs)
  created_by  varchar(255),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_id, term, kind)
);
```

Flag provenance — every applied flag records its registry source:
`policy_flags` entries carry `{policy, term?, source:'category'|'lexicon'|
'operator'|'sweep', lexicon_version?, at}`, so a flagged item always
answers *which policy, which term, which pass*. Operator overrides clear
the flag but keep the evidence row.

### §1.2 Category tagging

`platform_categories` gains `policy_tags text[] NOT NULL DEFAULT '{}'`.
Each tag is a policy ID from §1.1. The seed file
(`apps/api/src/data/platform-categories-seed.json`) carries the tags for
the initial regulated set — confirmed to exist:

`gcid:smoke-shop`, `gcid:cigar-shop`, `gcid:hookah-store`,
`gcid:hookah-bar`, plus `vape`/`tobacco`/`e-cigarette` categories verified
present at build time. Each gets `['google.tobacco', 'age.21']` (one row
per policy domain — the channels array on the policy carries
google/meta/tiktok).

Category tagging is **additive by inheritance**: a category tagged
regulated flags every descendant via `parent_id` walk.

## §2 The three levels

### §2.1 Product level — `inventory_items.policy_flags`

New column: `policy_flags jsonb NOT NULL DEFAULT '[]'` — array of policy
IDs that apply to this item. Companion: `policy_flags_overridden boolean
NOT NULL DEFAULT false` (operator touched it; auto-derivation leaves it
alone).

**Derivation** (at write time — create, category-assign, POS import,
enrichment): resolve the item's category references
(`directory_category_id`, `category_path` slugs, GMC category when
mappable) → union of matching `platform_categories.policy_tags` → write
`policy_flags`. An item with no matching categories has `[]`.

**Effect:** a non-empty `policy_flags` intersecting a channel's policy set
makes the item ineligible for that channel — identical semantics to
`google_online_excluded`:

- Excluded from `GMC_SYNCABLE` counts, `MerchantProductSync` batches,
  scheduled/retry sync jobs, and all three feed generators.
- `PATCH /product-surfaces/:itemId` rejects `swisListed: true` with `422
  policy_regulated_item` (returns the item's flags + the policy readout).
- `google_online_excluded` is NOT force-set — the flags are the exclusion
  mechanism; reusing the exclusion column would conflate a merchant's
  manual exclusion with a policy one.

**Operator override:** admin can add/remove flags on an item
(`policy_flags_overridden=true`) — the convenience-store case, where a
compliant item sits under a broad category. Overrides are operator-only;
merchants cannot self-clear a flag.

### §2.2 Tenant level — the regulated-catalog gate

A tenant is **`regulated_catalog`** when its primary category (resolved
order: `directory_listings_list.primary_category` →
`tenants.gbp_primary_category_name` → prospect/seed category) is tagged
with a Google policy, OR an operator sets the override flag.

New tenant column: `surface_policy jsonb` — `{ "regulated": bool,
"matched_category": string|null, "set_by": 'derived'|'operator',
"set_at": ts, "note": string|null }`. Derived at seed/category-assignment
time; operator can set or clear with a note (audit).

**Gate effect — capability veto injection (see §2.4):** the policy flag
does not add a special-case check inside `evaluateGMCSyncGate`; it injects
`*_disabled` veto keys into the tenant's resolved capability bag. The gate
then reports a new `GMCSyncGateReason` — **`'regulated_catalog'`** —
distinguished from `integration_not_in_plan` by the veto's presence (the
tenant *is* entitled; the surface is *policy-blocked*). `gmcSyncGateError`
maps it to `409` with copy: *"Google's content policies don't allow this
product category in product listings or local inventory. Your directory
listing, storefront, and Business Profile are unaffected."* No upgrade
CTA — upgrading can't fix it.

- `evaluateSwisReadiness` returns the policy readout alongside `state`;
  the readiness chain still evaluates so the UI can show "everything set
  up, but the catalog is gated."

Rationale for tenant-level hard block over per-item for a regulated
tenant: a smoke shop's catalog is majority-prohibited, and Google reviews
the *destination domain* — a storefront whose catalog is mostly tobacco is
a domain-level risk even for compliant items. The honest default is to not
offer the channel.

### §2.4 Capability integration — the veto is a first-class key

Compliance plugs into the capability architecture itself, not around it.
The mechanism is the contract's own **veto semantics** (`{prefix}_disabled`
— an absolute veto resolved in `mergeCapabilitySources`, post-332 merge
order, wins over tier grants, BSaaS purchases, AND admin overrides; see
`.devin/skills/capability-module-cheatsheet.md` and D7 in
`capability-data-flow-rules.md`):

```
tenant.surface_policy.regulated = true
        │
        ▼  (injected post-merge in resolveEffectiveCapabilities)
mergedFeatures += { integration_google_disabled: true,
                    integration_gmc_disabled: true }
        │
        ▼  resolver-side veto (prefix rule)
effective_google_types = []   →   GMC sync, SWIS, Shopping surfaces: OFF
integration_gbp              →   UNAFFECTED (different prefix — profile/hours stay live)
```

- **Veto keys are deliberately prefix-shaped to spare GBP.**
  `integration_google_disabled` covers `integration_google_merchant_center`,
  `integration_google_shopping`, `integration_google_enabled`/`_on`;
  `integration_gmc_disabled` covers `integration_gmc_sync`. `integration_gbp`
  and `integration_propagation_gbp` survive — correct, because GBP profiles
  for regulated retailers are allowed. (Exact key names verified at build
  against `features_list`; fixture-first per the tier contract discipline —
  new veto keys are added to `shared/tier-contract.json` BEFORE code.)
- **Why veto injection beats every alternative:**
  - *vs. a bespoke gate check* — every existing consumer (capability resolvers,
    cockpit widgets, web `CapabilityResolutionService`, `evaluateGMCSyncGate`)
    reads the same merged bag; no pipeline needs to learn a new rule.
  - *vs. dropping the grant in the package* — the tenant keeps
    `integration_google_merchant_center` in their bag, so the gate can say
    "entitled but policy-blocked" instead of the misleading
    `integration_not_in_plan` ("upgrade to use this feature" — an upgrade
    can never fix it). Re-categorization lifts the veto automatically on
    the next resolve; nothing to re-apply.
  - *vs. `granted=false` override rows* — those are ignored, not denies
    (cheatsheet); the veto is the only deny the system knows.
- **Free compliance bonus:** `capabilitySaleAllowed` already returns false
  when a module's enabled keys are all vetoes — the store cannot even
  *sell* a gated Google add-on to a regulated tenant. First-class, as
  designed.
- **Operator escape hatch lives at the policy layer, not the capability
  layer:** clearing `surface_policy` (with note) lifts the veto on next
  resolve. This is deliberate — an admin grant should never be able to
  override Google's own policies; the veto beats grants by design.

### §2.5 Package templates — optimized regulated variants

The §7.3 category-variant machinery (`<pkg>/<category>/v<N>.json`,
`meta.category` + `manifest.variants`, tenant `primary_category` → group
map → variant-or-base) resolves regulated-category tenants to a variant at
apply time. The variant's job is **value rebalancing, not subtraction**:

- **Keep the integration grants identical** — per §2.4, stripping
  `integration_google_*` picks would produce `integration_not_in_plan`
  messaging and break the up-only re-resolution path. The veto, not the
  package, owns the gate.
- **Swap Google-dependent value for equivalent non-channel value** — the
  regulated variant replaces shopping-surface picks with what the profile
  actually benefits from: GBP management keys, directory attribute/layout
  picks, WhatsApp channel, extra sample-catalog slots — an "optimized for
  regulated retail" package, and public/operator copy can say so.
- **Capture-side protection is already built:** `reconcileCaptureGrants`
  drops keys `vetoedByBag` on the bound tier — a draft captured from a
  regulated tenant can't smuggle gated picks into a package.
- Variants to create at build: `regulated` variants of the published
  subscription packages (`get_nearby`/`get_seen`/`get_sales`/`get_scale`)
  plus `get_found` if its picks ever touch a gated key; the group map maps
  every `policy_tags`-carrying category to the `regulated` variant.

### §2.6 The audit sweep — mis-categorization defense

Category-derived flags trust the merchant's categorization. A vape listed
under "health & beauty" — or with no category at all, or imported from POS
with a Clover category name that maps to nothing — leaks past §2.1 and
reaches Google, where the *platform's* sync created the disapproval. The
platform must catch it before Google does; every disapproval we prevent is
history that never lands on the tenant's Merchant Center account.

**Detection — the registry lexicon, not just categories:**

- `surface_policy_terms` (§1.1) is the lexicon — versioned term sets per
  policy (`vape`, `e-juice`, `hookah`, `shisha`, `bong`, `rolling papers`,
  `blunt`, `pipe tobacco`, `cigarette`, `cigar`, `chewing tobacco`,
  `snus`, `delta-8`, `delta-9`, `thc`, `cbd`, `kratom`, …). Terms are
  deliberately *product-vocabulary* (what the item IS), not
  category-vocabulary. Precision matters more than recall — `kind='negative'`
  rows carve out the known false-positive classes ("pipe" alone must not
  flag a plumbing SKU).
- Matching runs on `name + title + description + brand + tags +
  category_path`. A match writes `policy_flags` with registry provenance
  (§1.1) — `{policy, term, source:'lexicon', lexicon_version, at}` — so
  the review queue shows *why* it was caught. `enforcement='report'`
  policies write the evidence + a queue row but never gate.

**Three enforcement moments:**

1. **Write-time check** — same call as §2.1 derivation, on every item
   create/update/import path: category flags first, then the lexicon pass
   on the submitted text. A lexicon hit on an otherwise-clean tenant also
   surfaces a merchant-facing notice at write time — *"this product looks
   like a regulated item and won't sync to Google surfaces"* — not a
   silent flag the merchant discovers later.
2. **Batch sweep** — `jobs/policy-audit-sweep.ts` on the standard
   `cronSpec` cadence (nightly): scans `item_status='active'` items whose
   text changed since the last lexicon pass (or all items after a lexicon
   version bump), applies flags where `policy_flags_overridden=false`,
   and emits a run summary (`scanned`, `flagged`, `by_term` histogram).
3. **Tenant rollup escalation** — the sweep aggregates hits per tenant:
   an *unflagged* tenant whose flagged share crosses a threshold (default:
   ≥30% of active catalog, or ≥N absolute hits) raises an operator
   escalation (Requests-Hub ticket + cockpit badge) recommending
   `surface_policy.regulated` — the destination-domain risk exists
   regardless of what their category says. Operator confirms; never
   auto-set at tenant level.

**Review surface:** sweep results land in an admin "Policy review" queue —
flagged items with matched term + item context, one-click override
(`policy_flags_overridden=true`) for false positives, one-click confirm.
False-positive feedback feeds the lexicon's negative list.

**Sequencing discipline:** the sweep runs in **report-only mode for the
first cycle** on existing catalogs — operators clear obvious false
positives before enforcement mode flips on, so the lexicon's first draft
doesn't mass-flag a grocery's legitimate items. New write-time checks are
enforcing from day one (lower blast radius per decision).

### §2.7 Platform-native surfaces stay open — the internal SWIS-equivalent

The platform's own visibility surfaces are **not gated pipes** — they are
the platform. Discovered products keep driving traffic to the store on
every internal surface regardless of external sync state:

- `/directory/products` browse + directory search
- Place/entry page product sections (the 5 free SKU slots on
  `directory_presence` — the claim incentive works the same)
- The tenant's own storefront catalog, gallery, QR surfaces
- Marketing artifacts (diagnostic galleries, campaign previews)

The mechanism is the registry itself: gating happens only where an
**enforced policy's `channels` array contains the channel**. `'platform'`
is a valid channel value — a future `platform.age_gate` policy could add
a display notice/age interstitial on public product surfaces — but **no
`platform.*` policy ships for tobacco**, so internal surfaces stay open
*by design*, not by omission. That is the honest product answer for a
regulated merchant: "your products can't go to Google — but VisibleShelf's
own discovery surfaces carry them, and shoppers still find your shelves."

This also sharpens the §3.3 copy work: the conditioned claims get a
positive counterpart — directory + storefront discovery is *unconditional*
copy. The pitch for regulated tenants doesn't shrink, it shifts weight
onto surfaces the platform actually controls.

**Adjacent gated pipe — checkout:** payment processors restrict online
tobacco/vape sales (Stripe's restricted-business rules cover tobacco and
e-cigarettes). `payments.tobacco` joins the registry (`channels:
{payments}`): a flagged item can't be offered deposit/full checkout even
though it browses fine. The rung story for a regulated tenant is
"discover online, pay at the counter" — which, honestly, is how a
21+ shop should transact anyway.

**The tweak — gate the money, keep the cart (§2.7a):**

A `payments`-channel policy does **not** remove add-to-cart. It downgrades
the checkout *mode*: flagged lines produce a **reservation order** —
the shopper's cart converts to an in-store redemption slip, no payment
intent is ever created, and the processor never sees the goods:

- Order writes `payment_method: 'cash'` + `payment_status: 'pending'` —
  both enum values already exist; the new piece is a `checkout_mode`
  (`'reserve_pickup'`) on the order, marking it as a no-funds reservation
  for staff fulfillment + shopper pickup UX.
- The shopper's CTA copy changes, not disappears: "Reserve for pickup —
  pay at the counter" instead of "Pay deposit / Check out." The merchant
  gets a real order row (demand signal + counter workflow intact).
- **Mixed carts:** v1 downgrades the *whole order* when any line is
  flagged — one clean flow, no partial payment intents. A per-line split
  (flagged → reservation, clean → paid intent) is a listed v2 refinement,
  deliberately deferred: a smoke shop's cart is mostly flagged anyway,
  and split fulfillment doubles the shopper's cognitive load for a rare
  cross-category edge case.
- Deposit machinery (`deposit_*` columns, forfeit rules) is simply never
  engaged on `reserve_pickup` orders — nothing to unwind.
- This keeps "Get Deposits"/"Get Sales" honest for regulated tenants in
  the §2.5 variant copy: the rung delivers **cart + counter redemption**,
  with online funds as the gated subset — not a broken promise.

**In-flight reservation surfaces (§2.7b):**

A reservation that no one can see or process is a dead order. Both sides
get a first-class surface, reusing existing machinery — `order_status`,
`fulfillment_schedules` (`fulfillment_method='pickup'`),
`fulfillment_notifications` (pickup-ready / expiry pings), and
`inventory_items.reserved_quantity` (reserved at checkout, released on
redeem/cancel/expire):

- **Merchant — the counter queue.** A "Reservations" view on the tenant's
  orders surface (filter `checkout_mode='reserve_pickup'` +
  `order_status='confirmed'`), plus a pending-count card on the tenant
  dashboard. Each row: `reservation_code` (short human-readable code —
  `KLZ-7F3` style — generated at order write for counter lookup), items,
  customer contact, placed/expires timestamps. Actions: **redeem**
  (order → `paid`/`delivered`, `payment_status='paid'`,
  `payment_method='cash'` — settlement happened physically),
  **cancel**/**expire** (status → `cancelled`, `reserved_quantity`
  released, customer pinged via `fulfillment_notifications`).
- **Chain/org dashboard** — aggregate view only: the org panel lists each
  member location's pending-reservation count + links into that
  location's queue. Fulfillment stays per-location (the stock and the
  counter are per-store); the org is a nav roll-up, never a merged queue —
  same rule as the §2.3 chain readout.
- **Customer — in-flight status.** `/account/orders` gains a
  "Reservations" section (or the sidebar's existing Orders entry carries
  a pending badge): reservation code to show at the counter, store
  address + hours (the redemption context that actually matters), item
  list, expiry countdown, and cancel. The `/carts` page can surface the
  same in-flight state pre-checkout.
- **Expiry discipline** — `reserve_pickup` orders carry a tenant-set TTL
  (`reservation_ttl_hours`, default 72): expiry cancels the order,
  releases `reserved_quantity`, and fires a `fulfillment_notifications`
  ping so the customer isn't ghosted.

### §2.3 Chain / organization level — roll-up readout only

Chain groups and orgs are **not sync units** — items and tenants are, and
each keeps its own flag (a chain's members can be mixed: one regulated,
one not). The chain level exists as an aggregate:

- `DirectoryChainService.listFeed` adds `regulated: { flagged: number,
  total: number }` per group — the feed row shows "1 of 2 locations
  restricted from Google surfaces."
- The prospect-queue entry and chain pitch hooks get a `regulated` signal
  so the operator doesn't pitch a "Get Sales"-flavored Google play to a
  flagged group.
- Post-claim org readout: the org panel lists member policy states (pure
  display — the org never suppresses or relaxes a member's flag).

## §3 The policy readout

One resolver, one component, rendered at every decision point.

### §3.1 Resolver — `SurfacePolicyService.resolveReadout(tenantId)`

```ts
interface SurfacePolicyReadout {
  tenantRegulated: boolean;          // §2.2
  matchedCategory: string | null;    // the category that flagged the tenant
  flaggedItemCount: number;          // items with policy_flags intersecting google
  eligibleItemCount: number;
  surfaces: {                        // per-channel state for the UI
    gmc_products: 'ineligible_tenant' | 'items_gated' | 'eligible';
    swis_local:   'ineligible_tenant' | 'items_gated' | 'eligible';
    meta_feed:    'ineligible_tenant' | 'items_gated' | 'eligible';
    tiktok_feed:  'ineligible_tenant' | 'items_gated' | 'eligible';
  };
}
```

### §3.2 Render points

| Pipeline step | Surface | Readout behavior |
|---|---|---|
| Suggestions queue detail (`SuggestionsQueueClient`) | admin | Category chip + "regulated surface" badge on the row; approval proceeds (directory is unaffected) |
| Prospect queue / campaign detail | admin | `regulated` signal on the queue entry + chain feed roll-up (§2.3) |
| Create Seed form (`presence-seeds/new`) | admin | Selecting a regulated category shows the notice: seed proceeds, Google surfaces will be gated |
| Claim page / owner submission | public | Informational only — "Google shopping surfaces aren't available for this business category; your listing and storefront are unaffected." Not blocking. |
| Upgrade options (`DirectoryPresenceUpgradeOptionsService`) | public+tenant | Readout attached to the options payload; SWIS/Google-flavored upsell copy is suppressed or annotated for regulated tenants |
| GMC connect / link creation | tenant | Connect allowed (GBP link is harmless); the connect screen shows the full readout before first sync |
| Product surfaces UI (`SwisPreviewWidget`, product-surfaces PATCH) | tenant | Flagged items render disabled with a policy tooltip; tenant-regulated shows the catalog-level notice |
| POS import (`clover-stock-sync`) | background | Items flagged at ingest; job summary logs `flagged_count`; no hard failure |
| Cockpit: seed detail, tenant Google settings, chain feed | admin | Full `SurfacePolicyReadout` card |

The web component — `components/policy/SurfacePolicyNotice.tsx` — takes
the readout DTO and renders the standard copy block + per-surface chips.
Never silent: any surface that *would* let the merchant push products to a
gated channel shows it *before* the action, not after a 422.

### §3.3 Copy conditioning — the public promise surface

The marketing funnel currently promises Google surfaces **unconditionally**
— a real exposure, because anonymous visitors can't be classified and a
regulated-category merchant who signs up on the strength of "Put your
products on Google" has a legitimate complaint. Two-layer fix:

**Layer 1 — global copy conditioning (everyone sees it).** Absolute claims
become eligibility-conditioned claims + a footnote. The disclaimer is a
shared constant (`lib/policy-copy.ts` → `SURFACE_POLICY_DISCLAIMER`) so the
legal line cannot drift between pages:

> *"\*Google product surfaces (Search, Shopping, Maps, See What's In
> Store) are available for products and categories permitted under
> Google's listing policies. Age-restricted and regulated categories are
> not eligible for Google product listings."*

The full promise inventory (verified against source):

| File | Current copy | Conditioned copy |
|---|---|---|
| `landing/NarrativeSpineBand.tsx` step **04 Visible** | "Nearby shoppers find your products in the directory and on your own storefront, plus Google Search, Shopping, and Maps." | same + `*` + footnote |
| `merchant/ServiceLayerStrip.tsx` Catalog card | "Your products synced to Google Search & Shopping" | + `*` + footnote |
| `landing/LandingHero.tsx` subline | "…put your products on Google Maps," | + `*` + footnote (headline "Put your products on the map." stands — not a Google claim) |
| `components/FeaturesSlider.tsx` | "Get Found on Google — Shoppers discover your products on Search, Shopping & Maps — **instantly**." | drop "instantly"; + `*` + footnote (the worst offender: absolute + immediate) |
| `components/FeaturesShowcase.tsx` + API `GATEWAY_PACKAGE_RUNGS` discovery rung | "Connect your inventory once and your catalog goes to Search, Shopping and Maps…" | + `*` + footnote (headline "Put your products on Google" stands — rung name; copy edit stays dual-tracked per the AGENTS rungs rule) |
| `app/why-visibleshelf/page.tsx` | "the same catalog feeds a designed website, Google Search, Shopping, and Maps…" | + `*` + footnote |
| `PlatformHomeClient.tsx` "Put your products on the map" card | "Your products show up on Google Search, Shopping & Maps (via Google SWIS), in our directory, and on your own storefront" | authenticated surface — Layer 2 applies (see below); unflagged tenants see the footnoted version |
| `features/visibility/VisibilitySections.tsx` | "What shows on Google is controlled by Google and your settings." | extend to name category eligibility, not just settings — the existing hedge pattern to generalize |
| `/faq` | — | new entry: *"Why can't some products appear on Google Shopping?"* — names channel-policy eligibility without naming merchants |
| `PlatformHomeClient.tsx` "when you connect inventory" copy | "your products **can reach** your storefront and Google" | already conditioned — keep as the model phrasing |

**Layer 2 — tenant-aware annotation (tenant context exists).** Wherever a
readout is available (§3.2 — upgrade options payload, claim-accept
preview, `TierUpgradeCard`, `SwisPreviewWidget`, PlatformDashboard
showcase), regulated tenants see the annotated/suppressed variant of
Google-surface copy, per the §2.5 package-variant copy. The public hedged
copy stays — annotation *adds* specificity, it doesn't swap the promise
for a different promise.

**What not to do:** do not strip Google claims site-wide — the surfaces
are real for eligible merchants and are the platform's core pitch. And do
not rely on tenant-aware rendering alone — anonymous browse must hedge for
everyone, because that's the moment the promise is made.

**Terms/FAQ alignment:** the §6 terms clause doubles as the contract-side
anchor for these disclaimers; the footnote text is reviewed with the terms
bump, not after it.

## §4 Enforcement points (exhaustive)

| Location | Change |
|---|---|
| `shared/tier-contract.json` + `features_list`/`capability_features_list` | fixture-first: register the veto keys (`integration_google_disabled`, `integration_gmc_disabled` — exact names per §2.4) and list this spec's surface files in `surface_files` |
| `services/EffectiveCapabilityResolver.ts` (post-`mergeCapabilitySources`) | inject policy veto keys into `mergedFeatures` when `surface_policy.regulated` — resolver-side, so MV + live paths both see it |
| `lib/google/capability-gate.ts` | + `regulated_catalog` reason read off the vetoed bag + `surface_policy`; `gmcSyncGateError` → 409, no upgrade copy |
| `lib/google/swis-readiness.ts` | + `policy` field on `SwisReadiness` |
| `routes/google-merchant-oauth.ts` `PATCH /product-surfaces/:itemId` | reject `swisListed:true` on flagged items (422 `policy_regulated_item`) and regulated tenants (409 `policy_regulated_catalog`) |
| `services/MerchantProductSync.ts` | batch selects exclude items whose `policy_flags` intersect the enforced policies carrying `'google'` in `channels` (resolved per item, not a hardcoded policy list) |
| `services/GMCProductSync.ts` | `syncableProducts` count + per-item guard |
| `jobs/gmc-scheduled-sync.ts`, `jobs/gmc-sync-retry.ts` | same filter; regulated tenants skipped with a log line, not an error |
| `lib/{google,meta,tiktok}/feed-generator.ts` | item select filters flagged items; feed stats expose `excluded_policy` count |
| `jobs/clover-stock-sync.ts` (and Square/other POS importers) | flag derivation at ingest (§2.1) |
| Item write routes (`inline-items-crud`, category assignment) | flag derivation at write (§2.1) + lexicon pass + merchant notice (§2.6) |
| Checkout intent routes (deposits, full payment, QR ordering) | flagged lines downgrade the order to `checkout_mode='reserve_pickup'` (`cash` + `pending`, no payment intent) — cart preserved, funds gated (§2.7a); v2 candidate: per-line split |
| Orders surface (merchant) + tenant dashboard + org panel | Reservations queue: `reservation_code` lookup, redeem/cancel/expire, pending-count card, per-location org roll-up (§2.7b) |
| `/account/orders` + customer sidebar + `/carts` | in-flight reservation section: code, store address/hours, expiry countdown, cancel (§2.7b) |
| `orders` schema | + `checkout_mode`, `reservation_code`, `reservation_ttl_hours` (tenant setting); `reserved_quantity` claim/release on transitions |
| `surface_policies` + `surface_policy_terms` + `/api/admin/surface-policy/*` | the registry: policy CRUD, term CRUD, `enforce`/`report` toggle, lexicon_version bump |
| `jobs/policy-audit-sweep.ts` | nightly batch sweep: flag un-overridden items, emit run summary, tenant rollup escalation (§2.6) |
| Admin "Policy review" queue | flagged items + matched term + one-click override/confirm; false positives feed `kind='negative'` terms |
| `platform_categories` admin | policy_tags editable; retag triggers re-sweep job |
| Re-sweep job | when `policy_tags` change, re-derive `policy_flags` for items whose `policy_flags_overridden=false` |

## §5 Data model changes

```sql
-- Registry tables per §1.1 (surface_policies, surface_policy_terms)
ALTER TABLE platform_categories
  ADD COLUMN policy_tags text[] NOT NULL DEFAULT '{}';

ALTER TABLE tenants
  ADD COLUMN surface_policy jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE inventory_items
  ADD COLUMN policy_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN policy_flags_overridden boolean NOT NULL DEFAULT false;

CREATE INDEX idx_inventory_items_policy_flags
  ON inventory_items USING gin (policy_flags);
```

Backfill: sweep existing items + tenants, deriving flags from categories
(§2.1, §2.2). Regulated seeds/suggestions already in the pipeline get
annotated retroactively.

## §6 Legal alignment

- **Terms** (`CLAIM_LEGAL_DOCUMENTS.terms`, currently `terms-2026-12` in
  `apps/api/src/lib/legal-documents.ts`) — bump to `terms-2027-01` and add
  the clause: *the platform syndicates merchant catalog data to
  third-party channels (Google, Meta, TikTok); each channel's content
  policies apply; the platform may exclude products in regulated
  categories from channel surfaces without notice; the merchant is
  responsible for category accuracy and for holding any licenses their
  inventory requires.* Bump → stale submissions fail with
  `legal_acceptance_version_mismatch` and re-present — the registry's
  designed path.
- **Privacy** — likely **no bump needed**: the flag is business/category
  metadata, not personal data, and no new data collection is introduced.
  Confirm at build that no new personal-data processing is implied;
  if not, `privacy-2026-11` stands.
- Operator-facing note: the suggestion/seed intake should record the
  submitter-supplied category as the flag's provenance (who asserted the
  regulated category), same discipline as `directory_field_provenance`.

## §7 Operator SOP addendum

For regulated-category prospects (extends the chain SOP):

1. Seed/claim/chain work proceeds unchanged — directory presence and GBP
   are unaffected and are the real value prop for this profile.
2. On the prospect record, expect the `regulated` signal on queue entries,
   chain feed rows, and campaign detail.
3. Do not pitch GMC/SWIS or Google-shopping-flavored upgrade copy. The
   pitch is presence + GBP + storefront + chain consolidation.
4. If the merchant self-serves into a GMC-entitled tier, the
   `regulated_catalog` gate surfaces the honest message — no operator
   intervention needed.
5. Mixed-catalog merchants (convenience store, grocery with a tobacco
   shelf): tenant stays unflagged; the flagged items are excluded per §2.1
   and the operator can override false positives at item level.

## §8 Phased rollout

1. **Phase 1 — registry + flags.** `surface_policies`/`surface_policy_terms`
   seeded (all `enforcement='report'`), `policy_tags` on categories,
   `policy_flags` on items, derivation at write + backfill sweep.
   Read-only signal — nothing gates yet.
2. **Phase 2 — enforcement.** Gate layer, SWIS reject, sync/feed filters,
   POS flagging, re-sweep job, lexicon + write-time check, audit sweep
   (report-only first cycle → enforce).
3. **Phase 3 — readouts + copy.** Resolver + `SurfacePolicyNotice` at all
   §3.2 render points; chain/org roll-ups; §3.3 copy conditioning
   (shared disclaimer constant + footnotes); terms bump.

## §9 Acceptance criteria

1. A tenant whose primary category carries an enforced `google.*` policy
   resolves `integration_google_disabled`/`integration_gmc_disabled` in
   its effective bag, gets `regulated_catalog` (not
   `integration_not_in_plan`) from `evaluateGMCSyncGate`, keeps
   `integration_gbp` live, and produces no SWIS/GMC sync traffic —
   scheduled jobs skip cleanly.
2. À-la-carte purchase of a gated Google feature returns
   `capabilitySaleAllowed = false` for a regulated tenant.
3. An item flagged by category is excluded from all three feed generators
   and `swis_listed` rejects it with `policy_regulated_item`; operator
   override clears it and survives re-sweeps.
4. A non-regulated tenant with a minority of flagged items keeps GMC/SWIS
   for the compliant remainder (`items_gated` readout); a mis-categorized
   regulated item (no category match, lexicon hit) is flagged at write
   and caught by the sweep — never reaches a feed.
5. Chain feed shows the flagged/total roll-up; a mixed chain gates only
   the regulated member.
6. An order containing a `payments`-flagged line completes as a
   `reserve_pickup` reservation (`payment_method='cash'`,
   `payment_status='pending'`, zero gateway calls); the shopper-facing CTA
   is "Reserve for pickup," the order row reaches the merchant's counter
   queue, the customer sees it in-flight on `/account/orders`, and
   redeem/expire release `reserved_quantity` correctly (§2.7b).
7. A `regulated` package variant applies identical integration grants with
   rebalanced non-channel picks; clearing the tenant's policy flag lifts
   the veto on next resolve with no re-apply.
8. Terms version bump lands; stale `legalAcceptance` payloads on
   intake/claim surfaces return `legal_acceptance_version_mismatch`.
9. No public surface makes an unconditional Google-product-surface claim —
   every "Search, Shopping and Maps" promise carries the shared
   `SURFACE_POLICY_DISCLAIMER` footnote, and regulated tenants see the
   annotated variant wherever the readout resolves.
10. `pnpm checkapi` + `pnpm checkweb` pass; new gate covered by unit tests
    in `lib/google/__tests__/capability-gate.test.ts` + merge-level veto
    injection tests in the capability suites.

## Related documents

- `docs/LocalBiz/directory_public_submission_cta_spec.md` — intake surface
  where the first readout lands
- `docs/LocalBiz/CHAIN_PROSPECTING_FEED_SPEC.md` — §2.3 roll-up + pitch
  ordering for regulated chains
- `.devin/skills/directory-presence-seed-claim` — seed/claim lifecycle the
  tenant flag rides through
- Google policy refs: support.google.com/merchants/answer/6150004
  (Dangerous products), /answer/3271956 (local inventory policies)
