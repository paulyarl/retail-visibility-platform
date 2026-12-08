# Agency Partnership Spec

**Status:** Active (v1)  
**Date:** 2026-12-08  
**Owners:** Product / Partnerships  
**Related Surfaces & Specs:**
- `apps/web/src/app/terms/page.tsx` (§6 Authorized Agencies and Representatives)
- `apps/web/src/app/(platform)/settings/contact/page.tsx` (`partnerships` lane → `partnerships@visibleshelf.store`)
- `docs/LocalBiz/CLOVER_SWIS_MESSAGING_SPEC.md`
- `docs/LocalBiz/AUDIT_POS_PLATFORM_SIGNALS_SPEC.md`

---

## 1. Strategic Insight

Local marketing agencies and freelance social media managers already manage Canva flyers, Facebook/Instagram posting, and Google Business Profiles for dozens of independent retailers. Their biggest blind spot and retention risk:
- **Social-only effort is trapped:** Flyers posted to Facebook/Instagram sit behind a social login wall and carry no structured search signal for Google Search or Google Maps.
- **POS catalogs are disconnected:** Even when the client already uses Clover or Square (including Clover Online Ordering), the agency has no turnkey way to turn that POS catalog into **product-driven Google Maps (SWIS)** visibility.

VisibleShelf's multi-tenant architecture, directory flyers + instant ordering, Meta cross-posting, and read-only POS → Google SWIS sync make it a **turnkey agency hub** — turning an agency's existing creative and social retainer into measurable local search and walk-in traffic.

---

## 2. Agency Signals During Audits & Outreach

Look for these indicators when auditing or reviewing a prospect's social footprint:
- **Polished flyer cadence:** Consistent Canva-style promo flyers (e.g., weekly/bi-weekly specials) reposted repeatedly to stay visible in the feed.
- **Active engagement + POS link:** Steady customer check-ins alongside a `clover.com/online-ordering/*` or `*.square.site` link in the social **Links** block.
- **Agency footprint:** "Managed by / Site by" credit in the website footer, agency email in page contact info, or an agency/social manager replying to DMs.

---

## 3. Dual Motion: Direct-to-Merchant + Agency Pivot

1. **Reactive Pivot (from Merchant DMs):**
   - Send the pattern-interrupt DM (login wall + structured public flyer page + instant ordering).
   - If an **agency or social manager** replies on the merchant's behalf, pivot immediately:
     > *"Great — if you manage Nhyira's social/marketing, we also partner with agencies. VisibleShelf gives you one hub to publish your client flyers publicly (no Facebook login wall), cross-post to FB & IG, and connect their Clover/Square POS straight to Google Maps so your retainer drives measurable local search traffic. Happy to set up a quick demo for your client roster."*

2. **Proactive Agency Outreach:**
   - Target local social media agencies, Canva/flyer freelancers, and GBP consultants serving independent grocers, boutiques, and specialty markets.
   - **Core Pitch:** *"Stop letting your clients' promo flyers get buried behind Facebook's login wall. Use VisibleShelf as your client visibility hub — publish orderable public flyers, cross-post to Meta, and sync their Clover/Square POS inventory straight to Google Maps."*

---

## 4. Policy & Terms Guardrails (`apps/web/src/app/terms/page.tsx`)

To support agency-managed onboarding cleanly without ambiguity:
- **Client Authorization Required:** Agencies/representatives must have explicit authorization from the merchant before claiming a listing, connecting POS/Google/Meta accounts, or managing billing on the merchant's behalf.
- **Merchant Ownership Preserved:** The underlying merchant retains ownership of its business profile, product catalog, flyers, branding, and third-party OAuth credentials, and may request direct account transfer or revoke agency access at any time.
- **Compliance Responsibility:** Agencies are responsible for ensuring all client content, pricing, and availability published through the platform comply with VisibleShelf's Acceptable Use policy and applicable third-party terms (Google, Meta, Clover, Square).

---

## 5. Rollout Checklist

- [x] Persist Agency Partnership Spec (`docs/LocalBiz/AGENCY_PARTNERSHIP_SPEC.md`)
- [x] Add **Authorized Agencies and Representatives** section to `apps/web/src/app/terms/page.tsx`
- [ ] Soften anti-agency phrasing on `/features` and Pinterest copy when next refreshed (distinguish "expensive custom e-commerce dev" from local marketing agency partners)
- [ ] Add an optional "Agency Partner" callout or pre-selected topic link to `/settings/contact?topic=partnerships`
