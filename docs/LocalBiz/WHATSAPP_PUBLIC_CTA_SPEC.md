# WhatsApp Public CTA Spec — click-to-chat on all public surfaces

**Status**: design approved in principle; implementation not started.
**Date**: 2026-12-16
**Related**: `WHATSAPP_CHANNEL_INTEGRATION_SPEC.md` (the Meta Cloud API *bot
channel* — a separate concern; this spec does not modify it).

## Mission

Emit a merchant WhatsApp contact action on every public surface — **place,
directory, storefront, product** — the way competitor sites (e.g. UENI) do.
Simple, functional, easy for merchants to understand, and controllable by a
capability key flip.

The shopper journey this serves:

> shopper finds product/listing → asks merchant on WhatsApp → merchant
> confirms → **shopper picks up in store**.

This is merchant click-to-chat (`wa.me`), NOT the platform Meta bot. No Cloud
API dependency, no webhook routing, no conversation lifecycle. The merchant
receives the message in their own WhatsApp.

## Layout-variant requirement (binding)

**All layout variants of every surface must support the placement.** Wiring
the CTA into only the default layout is a failed implementation. Current
variant inventory (re-verify at implementation time):

| Surface | Variants |
|---|---|
| Directory entry `/directory/[slug]` | `DirectoryEntryPremiumLayout`, `DirectoryEntryImmersiveLayout`, `DirectoryEntryEditorialLayout`, `DirectoryEntryClassicLayout` (4) |
| Storefront `/tenant/[id]` | `StorefrontEditorialLayout`, `StorefrontImmersiveLayout` (2) |
| Shop profile `/shops/[slug]` | `ShopProfileClient` |
| Place entry `/place/[slug]` | `PlaceEntryEditorialLayout` (1 today; any future variant inherits the requirement) |
| Product `/products/[id]` | `ProductShowcaseLayout`, `ProductQuickCommerceLayout`, `ProductDigitalLayout` (3) |

Preferred implementation shape: one shared `<PublicWhatsAppCta>` component +
one placement per layout-variant action zone (hero action row, contact strip,
sticky purchase bar, etc.), so each variant composes the same component rather
than re-implementing it.

## Product model

One merchant-facing concept: **"Show a WhatsApp button so customers can ask
questions."**

Merchant controls (existing — reuse, do not rebuild):

1. **WhatsApp Button** — on/off (`whatsapp_display`)
2. **WhatsApp number** — explicit E.164 digits (`whatsapp_number`)
3. Help text: "Customers can message this number. We never use your listing
   phone unless you enter it here."

No number, no button. **Never infer WhatsApp from the NAP phone.**

## Capability rule

Reuse existing contract keys — no new fixture keys needed:

```ts
canUseWhatsApp =
  tierHas('directory_entry_whatsapp_enabled')
  || tierHas('directory_entry_whatsapp_on')   // legacy OR-alias during migration

vetoed = tierHas('directory_entry_whatsapp_disabled')  // absolute veto

visible =
  canUseWhatsApp
  && !vetoed
  && merchant.whatsapp_display !== false
  && isValidWhatsAppNumber(merchant.whatsapp_number)
```

Two independent controls:

- **Capability key** — platform/tier/operator control (the flip)
- **Merchant toggle + number** — owner consent/control

⚠️ This is a deliberate change from the current consent-gated-not-tier-gated
behavior pinned in `apps/api/src/tests/directory-entry-whatsapp.test.ts`.
Implementation must update that test and the resolver notes intentionally.
`shared/tier-contract.json` remains canonical — edit the fixture first if any
key semantics change, then regenerate.

## CTA behavior

```text
https://wa.me/<digits>?text=<url-encoded-prefill>
```

Prefill templates per surface:

| Surface | Button label | Prefill |
|---|---|---|
| Directory entry | Chat on WhatsApp | `Hi <business>, I found your listing on VisibleShelf and wanted to ask a question.` |
| Storefront / shop | Message the store | `Hi <business>, I found your storefront and wanted to ask a question.` |
| Product | Ask if available | `Hi <business>, is <product name> available right now?` (+ product URL) |
| Place (claimed only) | Chat on WhatsApp | `Hi <business>, I found your listing on VisibleShelf and wanted to ask a question.` |

Place surfaces: emit only when the listing is **claimed/owner-controlled**
with an owner-opted-in number. Unclaimed seeds never emit WhatsApp contact.

Product cards/grids: detail pages first; compact card-level action is a later
polish decision, not phase 1.

## Analytics

One event: `whatsapp_cta_clicked` with `surface`, `tenant_id`,
`listing_id`/`product_id`. **Never log the phone number.**

## Rollout slices

1. **Foundation** — resolver change (`directory_entry_whatsapp_enabled`
   positive gate, `_on` OR-alias, `_disabled` veto), shared
   `<PublicWhatsAppCta>` component with per-surface prefill + tracking,
   resolver output `whatsappCta: { visible, number }` propagated in public
   payloads. Update `directory-entry-whatsapp.test.ts`.
2. **Surfaces** — wire into ALL layout variants per the binding table:
   4 directory layouts, 2 storefront layouts + shop profile, place entry,
   3 product layouts.
3. **Polish** — merchant settings preview, optional card-level compact action,
   documentation of merchant-facing help text.

## Explicit non-goals (phase 1)

- No Meta Cloud API / bot-channel changes
- No WhatsApp on unclaimed seed pages
- No inferring number from NAP phone
- No pickup reservation state machine
- No full-width floating bubble widget — the CTA lives in each surface's
  existing action zones
- No copy rewrites beyond button labels/prefills

## Verification contract

- `pnpm checkweb` / `pnpm checkapi` exit 0
- Updated + new vitest: resolver gate tests (key on/off/veto), component
  prefill encoding per surface, claimed-only place gating
- Rendered verification of every layout variant in the binding table with
  capability on+number set (button present, correct href), capability off
  (absent), merchant toggle off (absent), no number (absent)
- Variant matrix must be evidenced per-variant, not assumed

## Pickup — execution brief (run this when implementing the spec)

```text
Implement the WhatsApp public CTA per docs/LocalBiz/WHATSAPP_PUBLIC_CTA_SPEC.md.

First invoke the `skill-saas-factory`, `backend-dev-guidelines`, and
`directory-presence-seed-claim` skills, then follow this brief.

Key constraints:
- Reuse whatsapp_display / whatsapp_number merchant settings and the existing
  directory_entry_whatsapp_* capability keys. No new fixture keys, no DB
  migration expected.
- Positive gate: directory_entry_whatsapp_enabled (OR legacy _on alias);
  directory_entry_whatsapp_disabled is an absolute veto. This intentionally
  changes the consent-only behavior pinned in
  apps/api/src/tests/directory-entry-whatsapp.test.ts — update that test.
- ALL layout variants must support the placement: 4 directory entry layouts,
  2 storefront layouts + ShopProfileClient, PlaceEntryEditorialLayout, and all
  3 product layouts. One shared <PublicWhatsAppCta> component composed into
  each variant's action zone.
- wa.me click-to-chat only; never infer number from listing phone; claimed
  place surfaces only; never log the number in analytics.
- Copy verbatim except the new button labels and prefill templates in the spec
  table.
- Run the spec's verification contract: typechecks, vitest gate tests, and
  per-variant rendered evidence (on/off/toggle-off/no-number states).
- Do not touch the Meta Cloud API bot channel, unclaimed seed pages, checkout,
  or pickup reservation logic.
- Do not commit unless asked; user commits themselves.
```
