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

**`restricted` vs `prohibited` semantics:** our push surfaces are *free
listings and local inventory* — not paid ads. For those surfaces,
`restricted` and `prohibited` converge: gate both. The distinction still
matters for readout copy ("Google restricts this" ≠ "Google prohibits
this") and for policies where restriction is conditional (healthcare —
certified pharmacies CAN list; the readout should say "eligible with
pharmacy certification" rather than flat-block).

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

New column: `policy_flags jsonb NOT NULL DEFAULT '[]'` — **flat array of
policy-ID strings** (kept flat so `?|` GIN queries work; evidence objects
would break the operator). Evidence lives in a parallel
`policy_flag_evidence jsonb` column carrying the §1.1 provenance entries
`{policy, term?, source, lexicon_version?, at}`. Companions:
`policy_flags_overridden boolean NOT NULL DEFAULT false` (operator touched
it; auto-derivation leaves it alone) and `policy_flags_evaluated_at
timestamptz` (the incremental-scan cursor for §2.6).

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
- **Flags remove, not just prevent.** Applying a flag to an *already-live*
  item triggers the existing eligibility-loss path (`deleteFromMerchant`
  + `deleteLocalInventoryForItem`) — a sweep catching yesterday's synced
  vape must pull it from Google, or it's still serving. Same for a tenant
  flipping to `regulated` mid-flight: the veto injection stops new pushes;
  the remediation pass unlists what's already out there.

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
"set_at": ts, "note": string|null }`.

**Derivation triggers (exhaustive):** the flag is re-derived on every
category mutation — `createSeed`/suggestion-approve, listing
`primary_category` update, GBP category import
(`tenants.gbp_primary_category_name` refresh), admin category edits, POS
category sync. A derived flag **clears automatically** when the resolved
category leaves the regulated set (`set_by='derived'` only — operator-set
flags are sticky until explicitly cleared, with a note). Listing deleted
→ flag clears if derived.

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
- **MV parity gap — must close at build:** `mv_tenant_effective_capabilities`
  is SQL-built (≤10min pg_cron refresh) — the resolver-side injection only
  covers the live path. The MV's feature join must OR-in the injected
  vetoes (or the view must join `surface_policy`), otherwise cockpit
  widgets reading the MV show a regulated tenant as GMC-entitled
  indefinitely while the live gate blocks it. Write gates
  (`evaluateGMCSyncGate`, sync jobs, sale checks) already hit the
  resolver path — the gap is display-only, but it's exactly the lie this
  spec exists to prevent.

### §2.5 Package templates — optimized regulated variants

The package-template spec's §7.3 category-variant machinery
(`docs/TENANT_PACKAGE_TEMPLATE_SPEC.md` — `<pkg>/<category>/v<N>.json`,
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
   `cronSpec` cadence (nightly): scans `item_status='active'` items where
   `policy_flags_evaluated_at` is null / older than the newest
   `lexicon_version` pass (or all items after a version bump), applies
   flags where `policy_flags_overridden=false`, stamps
   `policy_flags_evaluated_at`, and emits a run summary (`scanned`,
   `flagged`, `by_term` histogram). **Newly flagged items on a live tenant
   get a merchant digest notification** — their Google surfaces just
   shrank and silence would look like a sync bug.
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

- **Claim timing:** `reserved_quantity` is claimed at **order write**, not
  cart-add — carts hoarding stock is a classic footgun; a cart is intent,
  an order is a claim.
- **Guest shoppers:** `/account/orders` needs auth — a guest who reserves
  gets the confirmation page + email link (reservation code + store
  address/hours + expiry) instead of a dashboard. Email is captured at
  reservation checkout; the link lands on a token-gated order-status page.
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

**The platform inherits the adjudication role Google declined.** The
prohibitions in §1.1 are surface-scoped, not entity-scoped — a smoke
shop can have a GBP, appear in Search/Maps, be reviewed; only Google's
*commercial product surfaces* are closed. Opening `platform` surfaces
to regulated catalogs means the platform becomes the policy-maker for
its own inventory display — the scrutiny Google eschews is now ours to
carry, bounded:

- **Display ≠ sale.** Listing products is generally lawful; regulation
  attaches at sale/fulfillment (PACT Act, state shipping bans, age
  verification). `reserve_pickup` is load-bearing here — age checks
  happen at the counter; the platform never facilitates the regulated
  transaction.
- **Syndicator, not publisher.** The directory displays *merchant-
  published* catalog data — the platform is conduit and index, the same
  role Google itself plays in SWIS (Google syndicates merchant feeds;
  it is not their publisher). The merchant is publisher of record; the
  platform's exposure is a syndicator's — facilitation questions
  (bounded by `reserve_pickup` keeping transactions off-platform) and
  its own policies — not authorship liability. The §6 clause states
  this: merchant publishes and warrants; platform syndicates and may
  gate.
- **The platform's own dependencies have their own policies** —
  hosting, transactional email (the §7.1 reply is tobacco promotional
  content to a mail provider!), processors, app stores. A dependency
  audit belongs in Phase 1 alongside the registry seed.
- **The platform's own stance is a registry row.** `platform.*`
  policies (e.g. `platform.age_gate` — interstitial on public product
  surfaces; `platform.tobacco` report/enforce) are how the platform
  writes its own rules — same mechanism, self-applied. First rows ship
  in report mode pending a legal/policy review of what the platform's
  own display policy should be.

**Positioning note (honest):** §2.7's internal surface is a SWIS-like
offer in a thin market — Pointy was absorbed into Google SWIS; Locally
and Instacart cover narrow shapes; no one else aggregates verified
shelf-level inventory by location. And Google's own policy wall means
the regulated segment has *no* product-discovery surface anywhere —
the open `platform` channel makes VisibleShelf the only place that
category can be discovered at all. Two structural caveats: (a) a
discovery surface is only as good as shopper-side demand — Google
owns the demand firehose; the platform must earn shopper traffic
(directory SEO, QR, local artifacts) rather than inherit it; (b) POS-
synced inventory accuracy is the moat — stale shelves destroy trust
faster than absent shelves; freshness (sync cadence, `reserved_quantity`
accuracy, `reservation_ttl` expiry) is load-bearing.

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
    checkout:     'reserve_only' | 'partial_reserve' | 'eligible';
                                    // reserve_only = tenant-regulated;
                                    // partial_reserve = some items flagged
  };
}
```

Pre-tenant surfaces (suggestion detail, seed form) have no `tenantId` —
the resolver grows a category-level overload:
`resolveReadoutForCategory(category: string | null)` →
`{ policies: SurfacePolicy[]; ageTags: string[] }`. Same registry read,
no tenant state needed.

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
| `jobs/clover-stock-sync.ts` (and Square/other POS importers) | flag derivation at ingest (§2.1) **and** the dirty-SWIS push path filters flagged items — the job pushes `swis_listed` items to local inventory directly, bypassing the PATCH gate |
| `routes/admin/*` — tenant surface policy | `PATCH /api/admin/tenants/:id/surface-policy` — operator set/clear with note (the §2.2 escape hatch); audit-logged |
| Web `CapabilityResolutionService.ts` | parity check (R33/R36): the injected vetoes arrive in the server bag — verify the web fallback resolver honors `*_disabled` keys it didn't request; update in the same PR per the cheat-sheet rule |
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
| `DirectoryClaimService.acceptClaim` | post-accept group resolution (§7.2): seed → `chain_group_members` → create-or-attach org + hero + `org_linked` member status; idempotent, order-free |
| `GET /claim/:token` summary + claim page | `chain` field (`group_name`, member/claimed counts, sibling names) on grouped tokens + chain banner + post-accept group progress (§7.2) |
| Claim-token minting (`/invite`, `/approve`) | `verification_required=false` + `operator_approval_required=false` for seeds in a *volunteered* group (§7.2); `bound_email` retained |
| Grouped claim-invite send | the existing `/invite`/`/approve` actions upgrade in place — membership-aware before minting: grouped + shared `bound_email` → one email with all unclaimed members' links (claimed members skipped, per-seed escape retained); also "Send group claim invite" on the chain feed / Chain Associations panel (§7.2) |
| `GET /presence-seeds/:id/chain-candidates` + associate action | fragment match (name similarity, submitter/owner email, contact domain, phone block), scored like the campaign-link matcher; same-NAP hits label as `same_entity` candidates instead; confirm records `distinct_chain` verdict + `linkFromVerdict` in one gesture (§7.3) |
| `SuggestionsQueueClient` | same-submitter cluster rendering + "Approve as chain" combined action (§7.3) |
| Seed detail — "Chain Associations" panel | sibling to `LinkedCampaignsPanel`: find-siblings → candidates → verdict+link; membership chip + `org_linked`-aware status (§7.3) |
| `POST /presence-seeds/:id/spawn-seed` + prefill create form | "Add chain location": identity fields prefilled from source, location fields blank; save → seed + `distinct_chain` verdict + `linkFromVerdict` (create-or-join group); same-entity NAP check on the new address before write (§7.3) |
| `DirectorySuggestionService` notification templates | `regulated_category` covering-copy variant of the approve email (§7.1) — gated on `resolveReadoutForCategory` |

## §5 Data model changes

```sql
-- Registry tables per §1.1 (surface_policies, surface_policy_terms)
ALTER TABLE platform_categories
  ADD COLUMN policy_tags text[] NOT NULL DEFAULT '{}';

ALTER TABLE tenants
  ADD COLUMN surface_policy jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE inventory_items
  ADD COLUMN policy_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN policy_flag_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN policy_flags_overridden boolean NOT NULL DEFAULT false,
  ADD COLUMN policy_flags_evaluated_at timestamptz;

CREATE INDEX idx_inventory_items_policy_flags
  ON inventory_items USING gin (policy_flags);

ALTER TABLE orders
  ADD COLUMN checkout_mode varchar(30) NOT NULL DEFAULT 'standard',
  ADD COLUMN reservation_code varchar(20);

ALTER TABLE <tenant commerce settings table>
  ADD COLUMN reservation_ttl_hours int NOT NULL DEFAULT 72;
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
  designed path. The clause must also state the syndicator posture
  (§2.7): the merchant is publisher of record and warrants their
  catalog's compliance; the platform syndicates and reserves gating on
  all surfaces it operates. A second clause covers `reserve_pickup`:
  *a reservation order is a hold for in-store purchase, not an online
  sale — no funds move; the merchant completes the transaction at their
  counter under their own license and age-verification obligations.*
- **Dependency audit (Phase 1):** hosting, transactional email,
  processors, and any app-store surfaces carry their own regulated-
  content policies — the §7.1 reply itself is tobacco promotional
  content to a mail provider. Audit and, where needed, route regulated
  comms through permissible channels before launch.
- **Privacy** — likely **no bump needed**: the flag is business/category
  metadata, not personal data, and no new data collection is introduced.
  Confirm at build that no new personal-data processing is implied;
  if not, `privacy-2026-11` stands.
- Operator-facing note: the suggestion/seed intake should record the
  submitter-supplied category as the flag's provenance (who asserted the
  regulated category), same discipline as `directory_field_provenance`.

## §7 Operator SOP addendum

### §7.1 The submitter reply — the honest briefing

The approving operator's reply to a regulated-category submitter is the
first place this policy meets the public — it sets expectations before
any readout, gate, or variant exists to explain itself. It deserves a
pinned template, not an improvisation.

**Why this reply is safe to be candid:** unlike the chain spec's §6.0
detection case (`CHAIN_PROSPECTING_FEED_SPEC.md` — where revealing
inferred relationships reads as surveillance), this
submitter *volunteered* the relationship — they told us both stores are
one business. Acknowledging what they told us is honesty, not
intelligence.

**What the reply must do:**
- Confirm the listings exist (both locations, each with its own page).
- State the Google limitation **plainly and once** — no legalese, no
  policy jargon, no apology spiral: it's Google's rule for every retailer
  in the category, not a defect of their account or our platform.
- Lead with what *does* carry their presence — directory pages, the
  storefront catalog, VisibleShelf product discovery, reserve-for-pickup
  checkout (§2.7a) — the §2.7 positive counterpart.
- Credit them honestly: their submission surfaced a real gap, and the
  platform is better for every merchant because of it. Persona-flattering
  but factual — never "we were watching," always "you asked, we built."

**What it must never contain:** internal mechanics (vetoes, lexicons,
sweeps, tier-contract terms), other prospects, speculation about their
category's legality or licensing, or the chain/org pitch (per chain spec
§6.0 — the claim comes first; the umbrella story is post-claim).

**Pinned template (draft — operator edits before sending):**

> Subject: Kloudz Smoke Shop — both locations are now listed
>
> Thank you for suggesting Kloudz Smoke Shop. Both locations are now in
> the VisibleShelf directory — East Lansing (420 Albert St) and Livonia
> (14932 Middlebelt Rd) — each with its own page, hours, and directions.
>
> One honest note on what to expect: Google doesn't allow product
> listings or local inventory for this business category — that's
> Google's policy for every retailer in the category, not a limit of
> your account or ours. So your products won't appear on Google Shopping
> or its local shelf — but your directory pages, your storefront catalog,
> product discovery on VisibleShelf itself, and reserve-for-pickup
> (shoppers claim an item online, pay at your counter) all work normally.
>
> Your suggestions also helped us in a real way — this category needed
> handling we hadn't built yet, and what we built for you makes the
> platform safer and more honest for every merchant. When you're ready,
> you can claim both listings and manage them together.

Wire location: the approve path already emails the submitter the claim
link — the template is the covering copy for that send, and lives in
`ProspectComposerDrawer`/`DirectorySuggestionService` notification
templates as the `regulated_category` variant (selected when the
suggestion's category carries a `policy_tags` hit via
`resolveReadoutForCategory`).

### §7.2 Self-submitted groups — the association claim

For a *self-submitted* multi-location group (Kloudz — the submitter told
us both stores are theirs), the standard per-seed claim ceremony is the
wrong fit. The claim flow's verification machinery exists to vet a
stranger asserting ownership of a discovered listing; a volunteer needs
none of it. What they need is exactly what `POST /claim/:token/accept`
does — authenticate, bind owner → tenant — minus the vetting, and **once
for the whole group, not once per location.**

**The association is created at seed time and consumed by the claim
pipeline — most of the machinery already exists.** The dedup-verdict
SOP step the operator already runs (`distinct_chain` verdict →
`DirectoryChainService.linkFromVerdict`) writes
`directory_chain_groups` + `directory_chain_group_members` rows, and
each member row carries the seed's **pre-stamped `tenant_id`** — the
same tenant the claim token will later accept into. So the association
precedes the claim and needs no new token field: the resolution chain
`token → seed_id → chain_group_members → group` is already closed.
The chain feed's member-status enum even anticipates the end state —
`org_linked` exists in the status ordering (`claimed` → `org_linked`)
and nothing writes it yet. That is the claim-consumption write.

**What `acceptClaim` does today (verified):** strictly single-tenant —
one token → one pre-stamped tenant → `org_standing_mode='independent'`
→ one `user_tenants` OWNER row. Two accepts under one login yield one
account owning two independent tenants: account-level association works,
no org is materialized. `POST /chain-groups/:id/campaigns` is *not* the
stitch — it groups prospect campaigns under a `business_prospect_id`
for outreach and never touches claimed tenants. And `agency_org_id` on
the token (migration 411, §9.5.1) is the right shape but the wrong
entity — agency-as-manager, not the merchant's own umbrella.

**The spec'd build — group-aware claim, not a group token:**
- **Post-accept group resolution** (new step inside `acceptClaim`,
  after the seed-claimed stamp): look up the seed's
  `chain_group_members` row. No membership → today's path, untouched.
  Membership found → resolve the group's org:
  - *Group has no org yet* → create the org, name it from the group
    (canonical name + market), designate this claiming tenant as hero
    (`metadata.isHeroLocation`) — first claimer becomes hero.
  - *Group has an org* → set `organization_id` on the just-claimed
    tenant; `org-standing-inheritance` flips standing to `inherited`
    on its next pass (or stamp directly in the same tx — build-time
    choice; the job is the safety net either way).
  - Update the member row/feed status → `org_linked`.
- **Idempotent and order-free** — each member claims whenever they
  click; first one materializes, the rest attach. Works per-seed-token
  with the existing mint/email machinery — no new token type, no
  multi-seed accept.
- **Chain awareness through the claim flow** — the membership data
  drives the UX, not just the org write:
  - *Claim page (`GET /claim/:token` summary)* — a grouped seed's
    public summary carries `chain: {group_name, member_count,
    claimed_count, sibling_names[]}` and renders it: "Kloudz Smoke Shop
    — East Lansing · one of 2 locations." The claimer sees the umbrella
    before signing anything; for a self-submitter it also confirms we
    recorded *their* grouping correctly.
  - *Claim progress* — after accept, the success screen shows group
    state: "Location claimed — 1 of 2. Claim Livonia next" with the
    sibling link still live. The second click is self-serve; no operator
    nudge needed.
  - *Arrival dashboard* — the claimed tenant's landing state knows it's
    org-scoped (members claimed so far, siblings pending, hero
    designation) — the "manage them together" promise from the §7.1
    email resolves on first login.
  - *Invite/copy* — the claim invite email for grouped seeds can say
    "claim your East Lansing location (Livonia link also included)"
    because the group record predates the send.
- **Cross-account reality:** group members may legitimately claim under
  *different* accounts (a franchisee per location). The org attaches
  *tenants*, not users — `user_tenants` OWNER rows stay per-claimer;
  org-level access for one owner across all members is the existing
  org-membership problem, unchanged by this spec.

**What changes for self-submitted seeds regardless:** mint tokens with
`verification_required=false` / `operator_approval_required=false`
(volunteer, not a stranger); keep `bound_email` as the delivery
credential.

**One email per group, not per seed.** The invite send for grouped
seeds is a single grouped email to the group's `bound_email`: mint
tokens for all members, then send one message naming every location
with its own claim link, plus the chain frame ("these are your N
locations — claim them under one account"). Per-seed emails would
improvise the grouping the association already knows — and the §7.1
covering copy is written as exactly this email. Per-member claim links
stay per-seed (accept is per-seed per the group-aware design); the
email is the unit that groups. As members claim, later opens of the
same email can note progress ("East Lansing claimed — Livonia pending")
— the links stay valid until consumed. Trigger points: the
approve-as-chain gesture (§7.3) emits it automatically; a "Send group
claim invite" action on the chain feed row and the Chain Associations
panel covers re-sends and later-spawned siblings. Discovery-side groups
(different claimants, no shared inbox) keep per-seed invites — the
grouped send only fires when members share a `bound_email`.

**The existing invite action upgrades in place — no new idiom.**
`POST /invite` and `/approve` become membership-aware *before* minting:
seed has no `chain_group_members` row → today's per-seed path,
unchanged. Seed is grouped **and** members share `bound_email` → the
action mints/refreshes tokens for all unclaimed members and emits the
grouped send. The UI tells the operator what it's about to do — the
button reads "Send claim invite (2 locations)" on a grouped seed —
with a per-seed escape (send just this one) for edge cases, and
per-seed behavior retained automatically when member emails differ.
Already-claimed members are skipped, not re-invited. The operator never
has to know a separate "group invite" exists — the action is
chain-aware by default.

**Chain-spec cross-link:** this is the self-submitted arm of the chain
SOP — discovery-side groups still follow the post-claim stitching path;
only *volunteered* groups get the compressed claim. (See
`CHAIN_PROSPECTING_FEED_SPEC.md` §6.)

### §7.3 The association surface — creating the link

Today the only grouping UI lives on `presence-seeds/cleanup` — verdict
entry, chain feed, campaign build, all inside a dedup-maintenance tool.
An operator processing a fresh suggestion pair has no path to the
association where the work actually happens. The §7.2 consumption step
only fires if the `chain_group_members` rows exist, so the creation
surface is load-bearing, not convenience.

**Four entry points, one write path** — all land on the same
verdict → `linkFromVerdict` call (association created once, consumed
everywhere):

1. **Suggestions queue — same-submitter cluster (primary).** When ≥2
   pending suggestions share a submitter email/name, the queue renders
   them as a visual cluster with an **"Approve as chain"** action:
   approve each suggestion → create seeds → record `distinct_chain`
   verdict → `linkFromVerdict` → invite tokens minted with the §7.2
   relaxed-verification flags → §7.1 reply email. One operator gesture
   produces the association *before* any claim link is sent — which is
   the only ordering that makes §7.2 work. Detection is honest:
   same-submitter is volunteered identity, not inferred behavior.
2. **Seed detail — "Chain Associations" panel.** Sibling panel to
   `LinkedCampaignsPanel`, following the same link-candidates idiom
   (`GET .../campaign-candidates` → pick → link). Clicking **"Find
   siblings"** calls a new `GET /presence-seeds/:id/chain-candidates`
   that searches seeds by identity fragments — canonical business name
   similarity, submitter/owner email, contact domain, phone block — and
   returns candidates scored like the campaign-link matcher
   (confidence + per-field match evidence). Operator selects → the panel
   records the `distinct_chain` verdict + `linkFromVerdict` in one
   gesture → membership chip + `org_linked`-aware feed status.
   **The match logic is the *inverse* of the dedup matcher:** a chain
   sibling shares name/identity but *must differ* on address+phone —
   same-NAP hits route to the `same_entity`/duplicate verdict path
   (cleanup), same-name-different-NAP hits are the chain signal. The
   panel shows which side of that line each candidate falls on so the
   operator can't accidentally file a chain verdict on a true duplicate.
   Also the recovery path for seeds approved one-at-a-time.
3. **Seed detail — "Add chain location" (spawn-sibling, primary for
   operator-created chains).** Same idiom as `spawn-campaign`: one
   action creates the sibling seed *and* the association in one
   gesture — never a separate merge. The create-seed form opens with
   identity fields prefilled from the source seed (business name,
   owner/submitter contact, categories, brand attributes) and location
   fields blank (address, phone, hours, geo) — the operator only enters
   what differs between stores. On save: seed created →
   `distinct_chain` verdict → `linkFromVerdict` (creates the group, or
   joins the source seed's existing group — spawning N siblings grows
   one group, never N groups). Still runs the same-entity NAP check on
   the new address — a spawn must not mint a duplicate of an already-
   seeded location; same-NAP collision → the dedup path, not a sibling.
   **Each spawned seed is fully independent** — own listing, own claim
   token, own campaign (the group's campaign build still groups them
   under `business_prospect_id` for outreach) — the association is the
   umbrella, not a merger of the seeds.
4. **Marketing ops — campaign-driven confirmation.** A campaign built
   from a linked seed shows its chain siblings (a Locations card on the
   campaign detail mirroring `LinkedCampaignsPanel`) and, for a group
   without campaigns yet, the "Build campaign" action. The marketing
   surface *reads* the association; it doesn't create it — creating
   groups from the campaign side would couple association to outreach
   intent, which is wrong (the org is a directory fact, the campaign is
   a sales artifact).

**The cleanup page stays what it is** — the audit surface: feed,
dismiss, verdict repair. The association creation moves to where
operators actually intake work; cleanup remains the place to *fix* a
group, not the only place to *make* one.

### §7.4 Commitment paths — claim → purchase conversion

From the chain-aware claimed state, conversion fans into five paths —
each keyed to a different commitment trigger:

1. **Claim-screen impulse.** The accept response already embeds
   `upgradeOptions` so the success screen renders rung cards with no
   session — the first conversion ask lands seconds after claim.
   Regulated: conditioned rung copy + `regulated` variant packages.
2. **Per-location self-serve ladder.** Each tenant climbs independently
   (Path E `rung_selection` / Path D tier flip): Get Nearby → Seen →
   Sales → Scale. Two locations, two subscriptions — the default when
   no org deal is pitched.
3. **Demand-evidence conversion (new, reservation-driven).**
   `reserve_pickup` orders accumulate on the free tier → the merchant
   sees real counter demand in the Reservations queue → the upsell is
   *demonstrated demand*, not a pitch ("shoppers are reserving —
   unlock the full catalog and checkout modes"). The reservation
   surface is itself a conversion funnel — unique to this design.
4. **Org-scope commitment (the umbrella deal).** `get_franchised` /
   chain tiers (`chain_*` + `trial_*`) — one agreement, per-location
   billing, applied via hero (Path C). The economics argument:
   per-location org pricing beats N×individual rungs.
5. **Sales-assisted.** `talk_to_us` — operator-applied bespoke package
   (Path C). The chain-awareness arrival + the chain spec §6.0
   post-claim pitch is the on-ramp; campaign-side outreach
   (chain-groups campaign build)
   is demand-gen into the same door, never the conversion instrument.

**Chain dynamics:** land-and-expand (one location self-serves → proof →
org consolidation pitch) and hero-first (operator pitches the claiming
tenant, org deal sweeps siblings) are the realistic multi-location
motions — both end in Path 4/5, Paths 1–3 are the on-ramps that make the
pitch landable.

**Regulated guardrail at every path:** the veto makes gated surfaces
un-sellable (`capabilitySaleAllowed`), rung copy stays honest (§3.3),
and the pitch order holds — never lead with Google surfaces; the
regulated variant's rebalanced value (GBP mgmt, directory extras,
WhatsApp) is the sell.

### §7.5 Operator checklist

1. Seed/claim/chain work proceeds unchanged — directory presence and GBP
   are unaffected and are the real value prop for this profile.
2. On the prospect record, expect the `regulated` signal on queue entries,
   chain feed rows, and campaign detail.
3. Do not pitch GMC/SWIS or Google-shopping-flavored upgrade copy. The
   pitch is presence + GBP + storefront + chain consolidation.
4. If the merchant self-serves into a GMC-entitled tier, the
   `regulated_catalog` gate surfaces the honest message — no operator
   intervention needed.
5. **Self-submitted multi-location groups:** create the association
   *before* invites go out — "Approve as chain" on the suggestions
   cluster, "Find siblings" on the seed detail panel, or "Add chain
   location" when growing an operator-created chain (§7.3). The claim
   pipeline consumes the group record; stitching after the fact is the
   fallback, not the SOP.
6. Mixed-catalog merchants (convenience store, grocery with a tobacco
   shelf): tenant stays unflagged; the flagged items are excluded per §2.1
   and the operator can override false positives at item level.

## §8 Phased rollout

1. **Phase 1 — registry + flags.** `surface_policies`/`surface_policy_terms`
   seeded (all `enforcement='report'`), `policy_tags` on categories,
   `policy_flags` on items, derivation at write + backfill sweep.
   Read-only signal — nothing gates yet. **Includes the §6 dependency
   audit** (hosting/email/processor regulated-content policies) before
   any regulated comms ship.
2. **Phase 2 — enforcement.** Gate layer, SWIS reject, sync/feed filters,
   POS flagging, re-sweep job, lexicon + write-time check, audit sweep
   (report-only first cycle → enforce).
3. **Phase 3 — readouts + copy.** Resolver + `SurfacePolicyNotice` at all
   §3.2 render points; chain/org roll-ups; §3.3 copy conditioning
   (shared disclaimer constant + footnotes); terms bump.
4. **Phase 4 — reservation checkout + chain arrival.** `reserve_pickup`
   checkout-mode + reservation surfaces (§2.7a/§2.7b); association
   surface (§7.3) + group-aware claim (§7.2) + §7.1 covering copy. Can
   run parallel to 2–3; independent of the gate.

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
11. A seed group created via "Approve as chain" / "Chain Associations" /
    "Add chain location" (spawn) produces `directory_chain_group_members`
    rows before invites send — spawn grows one group, never N; the first
    `acceptClaim` materializes the org + hero, the second attaches with
    `organization_id` set and member status `org_linked`; the claim
    summary renders the chain banner.
12. Self-submitted group invites mint with
    `verification_required=false`/`operator_approval_required=false`
    and `bound_email` intact; a non-grouped seed's token is unchanged.
    Members sharing `bound_email` receive **one** grouped invite email
    naming all locations with per-seed links; a group whose members
    have distinct bound emails gets per-seed invites.

## Related documents

- `docs/LocalBiz/directory_public_submission_cta_spec.md` — intake surface
  where the first readout lands
- `docs/LocalBiz/CHAIN_PROSPECTING_FEED_SPEC.md` — §2.3 roll-up + pitch
  ordering for regulated chains; §6.0 claim-first pitch ordering
- `docs/TENANT_PACKAGE_TEMPLATE_SPEC.md` — §7.3 category-variant
  machinery the `regulated` package variants ride on
- `.devin/skills/directory-presence-seed-claim` — seed/claim lifecycle the
  tenant flag rides through
- Google policy refs: support.google.com/merchants/answer/6150004
  (Dangerous products), /answer/3271956 (local inventory policies)
