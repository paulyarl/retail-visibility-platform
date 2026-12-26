# Regulated Paid-Pickup Checkout — Spec

> Sibling to `REGULATED_SURFACE_POLICY_GATING_SPEC.md` ("the gating spec").
> That spec gates the *money*; this one defines the conditions under which
> regulated catalog items may be **paid for online** — and the attestation +
> counter-verification machinery that makes it defensible.

## Context

Reference merchant observation (Kloudz Smoke Shop, smokysupplies.com —
Shopify, browsed 2026-12-26):

- Storefront **age-gate interstitial**: "I meet the legal age → Enter / Exit"
  (self-attestation, session-persisted).
- Per-product **required "I agree with the Terms & conditions"** checkbox
  before Add to bag / Buy it now.
- Real cart + card checkout for regulated-adjacent items ($30.90 Puffco
  atomizer, vape hardware) — no reserve-only flow.
- **They ship** — the checkout collects a full delivery address (Country /
  Region → ZIP). Their model is attest-and-ship, not verify-at-counter —
  with the same hedge: *"Additional age or identity verification may be
  required during purchase or delivery"* (the adult-signature clause).
- **And it's not accessory-only.** Genuinely regulated consumables —
  nicotine e-liquid (Chubby Bubble 100ml, REDS × KEEPIT 100, FINEST SALT
  NIC 30ml, Pod Juice TFN, Juice Head, Sadboy — FDA-warning ENDS
  products) — get the same buy flow as hardware: product pages carry
  "Ship to me" plus per-store local pathways ("Lansing", "Belleville")
  under a "Delivery options" modal, and the site-wide "Free U.S.
  shipping goal" cart banner shows on e-liquid pages too. Their own
  copy is the honest caveat: *"Eligibility, rates and timing are
  calculated at checkout"* — the storefront offers ship-to-me on
  everything and lets checkout decide what actually ships where. PACT
  Act / USPS vape-mail ban / voluntary carrier bans (UPS/FedEx/DHL) are
  absorbed inside that checkout eligibility check — which is exactly
  the compliance surface VisibleShelf's pickup-only scope declines to
  inherit.

That merchant can sell online because their **gateway underwrites it** —
Shopify the platform permits tobacco/vape, but Shopify *Payments* prohibits
it, so stores like this settle through a third-party high-risk gateway. The
checkbox is compliance surface; the processor agreement is the actual
permission. The gating spec's `payments.tobacco` policy encodes the same
constraint for VisibleShelf ("Stripe/processor restricted-business rules …
gates deposit/full checkout per item").

**The middle ground this spec lands on:** the merchant sells online, the
customer verifies at the counter.

```
order:       yes — paid online through an underwritten gateway
fulfillment: pickup (never shipment)
verification: physical ID check at handoff (counter)
```

The reference merchant's shipping proves the opposite instinct is also
viable — so the honest justification for pickup-only isn't capability, it's
scope: shipping flagged items is the *highest*-compliance surface (PACT
Act, carrier bans, state excise), while VisibleShelf's whole positioning is
local commerce — the counter ID check is stricter than attest-and-ship
*and* cheaper to stand up than a carrier-compliant shipping stack. Clean
(unflagged) items in a regulated merchant's catalog ship normally already —
the lock applies to flagged lines only. If shipping flagged items is ever
wanted, it is a separate spec: adult-signature carrier service, no USPS,
per-state restrictions — realistically the merchant's own gateway +
shipping stack problem anyway.

## Design principle

**The checkbox does not create the permission — the underwritten gateway
does.** Attestation UX is compliance scaffolding we add regardless; whether
funds may move for a flagged line is decided by whether the order settles
through a `tenant_payment_gateways` connection an operator has stamped
`underwrites_regulated`. No stamp → the gating spec's §2.7a behavior
(reservation, `reserve_pickup`) applies unchanged.

**Pickup-only is the load-bearing constraint.** Shipping regulated products
implicates the PACT Act, carrier bans, and state excise regimes. Local
pickup with counter ID verification sidesteps all of it — the same legal
posture as reserve_pickup, plus a paid leg. `fulfillment_method='pickup'`
is hard-locked for any order containing flagged lines; the option never
renders and the server refuses.

## Goals

- **Attestation layer** — age + terms attestation on regulated storefronts
  and at checkout, recorded on the order (`age.18`/`age.21` tags and a
  `platform.age_gate` policy already have slots in the registry design).
- **Per-line split** — mixed carts stop downgrading wholesale: clean lines
  pay, flagged lines reserve. (The gating spec's listed v2 candidate —
  §2.7a "v1 downgrades the whole order".)
- **`paid_pickup` checkout mode** — flagged lines may take payment when an
  underwritten gateway is connected; the order is pickup-only and cannot
  complete without a counter age-verification stamp.
- **Gateway partner path** — a defined onboarding + evidence flow for
  underwriting processors, so a regulated tenant's "can I take payment for
  this" is a stamped record, not a vibe.

## Non-goals

- **No shipping of flagged lines — ever.** Not a phase, not a flag. If a
  future policy changes this it is a new spec.
- **No delivery** (local courier) for flagged lines — same reasoning.
- **Platform never becomes merchant of record.** Funds settle on the
  tenant's own processor account; the platform facilitates the order and
  the handoff record.
- **No online identity verification at checkout in v1.** Attestation +
  counter ID check is the model. Third-party IDV (Veratad/AgeChecker-style
  APIs, ID-scan at the counter) is a listed v2 refinement.
- **The processor partner search is a business decision**, not code. This
  spec defines the integration/evidence surface it lands in.

## §1 The three checkout postures

`CheckoutSurfaceState` (`reserve_only` | `partial_reserve` | `eligible`)
gains a fourth state:

```
checkout: 'reserve_only'    // tenantRegulated, no underwritten gateway
        | 'partial_reserve' // some flagged items, no underwritten gateway
        | 'paid_pickup'     // flagged lines payable via underwritten gateway
        | 'eligible'
```

Resolution rule in `SurfacePolicyService.resolveReadout`:

```
flaggedPayable = active tenant_payment_gateways row with
                 underwrites_regulated = true AND is_active
checkout =
  flaggedPayable && (tenantRegulated || flaggedItemCount > 0)
    ? 'paid_pickup'
  : tenantRegulated ? 'reserve_only'
  : flaggedItemCount > 0 ? 'partial_reserve'
  : 'eligible'
```

The readout also exposes `underwritten_gateway: {gateway_type, approved_at}
| null` so admin + tenant surfaces can show *why* paid pickup is on, and
the §3.3 copy conditioner can pick the right promise.

## §2 Attestation layer (gateway-independent)

Ships under any checkout posture. `platform.age_gate` (`channels:
['platform']`) joins the registry as the first enforced platform-surface
policy — the slot the gating spec anticipated ("a future `platform.age_gate`
policy could add a display notice/age interstitial").

### §2.1 Storefront age gate

- When `enforcement='enforce'`, a tenant whose `surface_policy.regulated`
  is true (or whose rendered items carry `age.*` tags) gets a one-per-session
  interstitial on their storefront + place/storefront surfaces: "This store
  contains age-restricted products. By entering, you confirm you meet the
  legal purchasing age that applies in your jurisdiction." Enter / Exit —
  the merchant's own Shopify pattern, exactly.
- Session-persisted (cookie/localStorage keyed by tenant) — mirrors the
  Shopify UX; server record is not required for the *browse* gate.
- The age tag (`age.21` vs `age.18`) drives the copy's number where
  displayed, resolved from the item/category policy terms.

### §2.2 Checkout attestation block

Required to submit when the order (either leg, §3) contains flagged lines
or the tenant is regulated:

```
[ ] I confirm I am at least {18|21} years old.
[ ] I agree to the Terms of Sale and understand a valid photo ID
    matching this order is required at pickup.
```

- Reuses `legal-documents.ts`: `legalAcceptanceSchema`-style input,
  `buildLegalAcceptanceRecord` snapshot shape — stored as
  `orders.age_attestation jsonb` =
  `{acceptedAt, termsVersion, privacyVersion, ip, userAgent,
    attestedAgeTag: 'age.21'}`.
- Server-side: `validateLegalAcceptance`-equivalent refusal
  (`age_attestation_required` 400) — never a client-only gate.
- Attestation renders regardless of posture — it is also true and useful
  under `reserve_pickup` (same pickup verification promise).

## §3 Per-line split

`POST /api/checkout/reserve-preview` upgrades from `{reserve_pickup:
boolean}` to a per-line readout:

```
{ flagged_item_ids: string[], clean_item_ids: string[],
  posture: 'reserve_only'|'partial_reserve'|'paid_pickup'|'eligible' }
```

(Variant ids resolved to `parent_item_id` as today.)

Order write (`POST /api/checkout/orders`) splits a mixed cart into **two
sibling orders** sharing `split_checkout_group_id text`:

- **Paid leg** — clean lines, normal `checkout_mode` (deposit/full_payment),
  payment intent through the tenant's active gateway.
- **Reservation leg** — flagged lines, `checkout_mode='reserve_pickup'`,
  `payment_method='cash'`, `payment_status='pending'` — §2.7a semantics
  unchanged.

One order keeps one payment state — no partial intents inside a row. The
confirmation page + merchant queue group the siblings visually
(`split_checkout_group_id` link), and the shopper gets one confirmation
email naming both legs ("Pay online now — X items; reserved at the counter
— Y items, show code KLZ-…").

When a cart is *all* flagged lines → single reservation order, today's
behavior. When *all* clean → single paid order.

**Under `paid_pickup` posture there is no split** — flagged lines join the
paid leg (§4).

## §4 `paid_pickup` — the underwritten paid leg

New `checkout_mode` value: **`paid_pickup`** — payment intent created
normally, `fulfillment_method` forced `'pickup'`,
`requires_age_verification=true` stamped on the order.

### §4.1 Eligibility

A flagged line may take a payment intent iff **all** hold:

1. The tenant has an **active** `tenant_payment_gateways` row with
   `underwrites_regulated=true` (§5) — operator-stamped with evidence.
2. The order's `fulfillment_method='pickup'` — hard-locked; flagged lines
   never ship. Server refuses `fulfillment_method != 'pickup'` for orders
   containing flagged lines (`regulated_lines_pickup_only` 400) and the
   shipping step never renders for them.
3. `orders.age_attestation` present (§2.2).

Otherwise the line falls back to the reservation leg — degraded, never
broken.

### §4.2 Counter verification — the completion gate

A `paid_pickup` (or `reserve_pickup` carrying flagged lines) order sets
`requires_age_verification=true` at write and **cannot reach a completed
status** without:

```
orders.age_verified_at   timestamptz
orders.age_verified_by   text          // staff member who checked
orders.age_verified_method text        // 'id_check' (v1; 'id_scan' when a
                                        // scanner integration lands)
```

- The merchant Reservations/Orders queue renders a verification step on
  redeem: "Check ID — confirm the name matches the order and the customer
  meets the purchase age" → stamps the three columns → order completes
  (`order_status_history` records it like every transition).
- Redeem/cancel semantics, `reserved_quantity` claim/release, TTL expiry,
  and `fulfillment_notifications` are the §2.7b machinery unchanged —
  `paid_pickup` joins the same counter queue, tagged "Pre-paid — verify ID"
  instead of "Pay at counter".
- Decline path: staff can refuse at the counter → order cancels; the paid
  leg issues a refund through the gateway (`payments` row reversal — the
  gateway integration already owns refund mechanics).

### §4.3 Guest/checkout UX

- Cart line-level badges: "Pay online, pickup + ID check" vs "Reserve —
  pay at counter" (§3 splits render as one grouped summary).
- Confirmation page + email: order number, pickup address/hours, expiry,
  and the ID requirement stated plainly — "Bring a valid photo ID matching
  this order. You'll verify age at the counter."
- `/account/orders` gains the same posture chips the reservation section
  already has.

## §5 The underwritten-gateway stamp

`tenant_payment_gateways` gains:

```
underwrites_regulated    boolean NOT NULL DEFAULT false
regulated_underwrite     jsonb   -- {approved_at, approved_by, evidence_note,
                                 --  processor_mid?, expires_at?}
```

- **Operator-set only** (admin API `PATCH
  /api/admin/tenants/:id/gateways/:gatewayId/underwrite`), audit-logged —
  never a merchant self-service toggle. Setting it without `approved_by`
  + `evidence_note` refuses.
- The stamp asserts: *this specific gateway connection settles through a
  processor account that underwrites this merchant's regulated category.*
  It is per-connection (`uq_tenant_gateway_type` rows), per-tenant — a
  Square connection can never carry it; an Authorize.net-on-high-risk-MID
  connection can.
- `expires_at` optional — underwriting letters/annual reviews can force a
  re-attestation; expiry flips the readout back to `reserve_only` /
  `partial_reserve` automatically (resolution is live, §1).
- The flag only *permits* — it does not create the capability. The
  merchant still needs the checkout capability (tier/bag) and an active,
  verified gateway connection; `paid_pickup` composes on top of the
  existing `paymentType`/`allowedGateways` effective-capability resolution.

## §6 Gateway partner path

The platform does not process funds — `tenant_payment_gateways` rows are
the *tenant's own* merchant accounts. So the partner program is:
**help regulated tenants source + connect a compatible gateway, and stamp
the evidence.** Optionally, a platform-level referral relationship
negotiates better terms for the regulated cohort.

### §6.1 Underwriter evaluation criteria

- **Explicitly underwrites the category** — tobacco/vape (and ideally
  adjacent: smoking accessories, CBD where lawful) in writing: MCC
  coverage on the underwriting approval letter or a named prohibited-list
  exception. Square, Stripe, PayPal are non-candidates for flagged items —
  they stay connected for the clean catalog.
- **Card-not-present + pickup fulfillment** — no shipping-service
  requirement; comfortable with pickup/counter-verified delivery models.
- **API surface the gateway layer already abstracts** — tokenization +
  intent-style charge/refund that fits `payments` rows + `gateway_*`
  columns; e.g. Authorize.net Accept.js/REST or NMI-compatible shapes
  (card-present is unnecessary).
- **Chargeback posture that rewards our evidence** — the attestation
  record + counter ID stamp (`age_attestation`, `age_verified_*`) is
  exactly the defense file underwriters want; evaluate partners on
  whether they accept it as compelling evidence.
- **Terms realistic for independents** — rolling reserve %, per-txn +
  monthly fees, no long lock-in; regulated-merchant pricing is always
  higher — the program exists to negotiate it down for the cohort.

### §6.2 Candidate shape (starting list, not endorsements)

High-risk merchant brokers that place tobacco/vape MIDs — Authorize.net on
a high-risk acquiring bank via PaymentCloud / Durango / SMBGlobal / Soar /
Corepay-class providers; NMI-based gateways. Evaluate 2–3, pick one
preferred partner for the referral path.

### §6.3 Onboarding flow

1. Operator stamps `underwrites_regulated` with evidence (§5) after the
   tenant's underwriting approval lands — evidence note names the
   processor + approval doc.
2. Tenant connects the gateway credentials on the standard
   payment-gateways surface (`tenant_payment_gateways` row, verified).
3. Readout flips to `paid_pickup` on the next resolution — storefront,
   checkout, and §3.3 copy all follow.

## §7 Data model changes

```sql
-- orders
ALTER TABLE orders
  ADD COLUMN checkout_mode_new_marker varchar(20),  -- 'paid_pickup' value
  ADD COLUMN requires_age_verification boolean NOT NULL DEFAULT false,
  ADD COLUMN age_attestation         jsonb,
  ADD COLUMN age_verified_at         timestamptz,
  ADD COLUMN age_verified_by         varchar(255),
  ADD COLUMN age_verified_method     varchar(40),
  ADD COLUMN split_checkout_group_id varchar(40);
CREATE INDEX idx_orders_split_checkout_group ON orders(split_checkout_group_id);
CREATE INDEX idx_orders_requires_age_verification
  ON orders(requires_age_verification) WHERE requires_age_verification;

-- tenant_payment_gateways
ALTER TABLE tenant_payment_gateways
  ADD COLUMN underwrites_regulated boolean NOT NULL DEFAULT false,
  ADD COLUMN regulated_underwrite  jsonb;

-- registry
INSERT INTO surface_policies (id, display_name, channels, enforcement, active)
VALUES ('platform.age_gate', 'Age gate (platform storefront)',
        '{platform}', 'report', true);          -- enforce flip = Phase 1 ship
```

`checkout_mode` is varchar (not a PG enum — migration 440 added
`reserve_pickup` as a value on the same column), so `paid_pickup` is a
value addition, not a type change — but diff the live CHECK anyway
(enum-drift discipline).

## §8 Enforcement points (exhaustive)

| Surface | Change |
|---|---|
| Storefront + place/product surfaces | `platform.age_gate` interstitial for regulated tenants / `age.*`-tagged items (§2.1) |
| Checkout page | Attestation block (§2.2) when flagged lines/tenant-regulated; posture-driven leg display (§3); shipping step suppressed for flagged lines |
| `POST /checkout/reserve-preview` | Per-line `{flagged_item_ids, clean_item_ids, posture}` payload (§3) |
| `POST /checkout/orders` | Split write (§3); `fulfillment_method` pickup lock + `regulated_lines_pickup_only` refusal (§4.1); `age_attestation` required + stored (§2.2); `requires_age_verification` stamp (§4.2) |
| `SurfacePolicyService.resolveReadout` | `paid_pickup` state + `underwritten_gateway` field (§1) |
| `flaggedItemIdsForChannel(tenant,'payments')` | Unchanged — still enforce-only; `payments.tobacco` flip to `enforce` is a precondition ops decision (see Phases) |
| Merchant orders/Reservations queue | `paid_pickup` rows ("Pre-paid — verify ID") alongside reservations; redeem gated on `age_verified_*` (§4.2); decline→refund path |
| `tenant-orders.ts` redeem/cancel | Age-verification completion gate (§4.2) |
| `/account/orders` + `/carts` + guest confirmation | Posture chips, split-group display, ID-required messaging (§4.3) |
| `PATCH /api/admin/tenants/:id/gateways/:id/underwrite` | Operator stamp + evidence (§5), audit-logged |
| §3.3 copy conditioning + `regulatedCoveringCopy` | Third promise state: "shop online, pay online, verify ID at pickup" when `paid_pickup`; the existing "reserve-for-pickup" copy stays the non-underwritten truth |
| `platform_categories` / item flag derivation | Unchanged — attestation/verification layers sit on the same `policy_flags`/`age.*` tags |

## §9 Legal alignment

- **Merchant is seller of record and age-verifier of record.** The order's
  `age_attestation` + `age_verified_*` columns persist the two-party record:
  the shopper attested online, the merchant verified at handoff. Terms
  clause mirrors gating-spec §6: merchant warrants lawful sale + ID check;
  platform facilitates order/syndication and may gate.
- **Facilitation exposure is bounded by the stamp.** Online funds for a
  flagged item only ever flow through a connection an operator stamped
  with evidence of the merchant's own underwriting — the platform never
  settles regulated GMV through its own accounts.
- **The counter check is the compliance kernel.** Attestation online +
  physical ID verification at pickup is a stricter posture than the
  reference merchant's (attest-and-ship); it keeps state age-verification
  obligations on the party with the ID-checking duty — the store.
- **Dependencies caveat stands** (gating spec §2.7): transactional email
  carrying regulated product names/order details, analytics, and the
  card-brand rules inside the underwritten gateway itself — the partner's
  underwriter letter should be re-reviewed against our actual order flow
  (CNP + counter pickup) before `underwrites_regulated` is stamped.

## §10 Phases

- **Phase 0 (precondition, ops decision):** flip `payments.tobacco` to
  `enforcement='enforce'` on prd when the org is ready for real gating —
  today every policy is `report`, so nothing actually downgrades; the
  claim-side covering copy already promises reserve-for-pickup.
- **Phase 1 — attestation:** `platform.age_gate` row + storefront
  interstitial + checkout attestation block + `orders.age_attestation` /
  `requires_age_verification` stamps + suppress-shipping refusal.
  Works under the existing reservation posture.
- **Phase 2 — per-line split:** reserve-preview per-line payload +
  split-order write + grouped confirmation/queue display.
- **Phase 3 — `paid_pickup`:** `underwrites_regulated` column + admin
  stamp endpoint + paid leg for flagged lines + counter-verification
  completion gate + §3.3/copy conditioning updates + readout field.
- **Phase 4 — partner program + hardening:** preferred underwriter
  referral negotiated; merchant-facing "connect your high-risk gateway"
  onboarding docs; optional ID-scan/IDV at the counter
  (`age_verified_method='id_scan'`); org/chain rollup of pending
  verification-required pickups.

## Open questions

1. Does the platform ever want a **platform-level** underwritten gateway
   (one partner MID covering all regulated tenants)? Cleaner UX, deeper
   exposure — the tenant-BYO model keeps the platform at syndicator
   distance; revisit if the cohort outgrows per-tenant underwriting.
2. Underwriting letters sometimes demand **named age-verification
   vendors** (not just attestation). If the chosen partner requires a
   Veratad-class check at checkout, Phase 4's IDV moves earlier.
3. Should `paid_pickup` carry a **deposit-variant** (partial funds
   capture, settle remainder at counter) for merchants whose underwriter
   caps ticket sizes? Cheap to add later — `checkout_mode` is open.
4. Chain tenants: does an org-level underwritten gateway stamp apply to
   all member locations, or per-location MIDs? Fulfillment is
   per-location — the stamp probably should be too (leaning per-connection,
   which is already per-tenant).
