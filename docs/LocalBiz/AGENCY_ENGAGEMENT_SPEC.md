# Agency Engagement & Partnership Specification
## From Pitch → Partner → White-Label Platform

**Status:** v2.3 — Decisions locked (D1–D9 in §2.1b); Phase 0 unblockers landed  
**Date:** 2026-12-13  
**Owners:** Product / Partnerships / Growth  
**Scope:** Complete agency partnership lifecycle — initial outreach through white-label platform deployment

---

## Executive Summary

Local marketing agencies and freelance social media managers already manage Canva flyers, Facebook/Instagram posting, and Google Business Profiles for dozens of independent retailers. Their biggest blind spot and retention risk:

- **Social-only effort is trapped:** Flyers posted to Facebook/Instagram sit behind a social login wall and carry no structured search signal for Google Search or Google Maps.
- **POS catalogs are disconnected:** Even when the client already uses Clover or Square (including Clover Online Ordering), the agency has no turnkey way to turn that POS catalog into **product-driven Google Maps (SWIS)** visibility.

VisibleShelf's multi-tenant architecture, directory flyers + instant ordering, Meta cross-posting, and read-only POS → Google SWIS sync make it a **turnkey agency hub** — turning an agency's existing creative and social retainer into measurable local search and walk-in traffic.

This spec defines the complete agency engagement lifecycle across three phases:
1. **Pitch & Pilot** — Reactive pivot from merchant DMs + proactive agency outreach
2. **Partner Program** — Structured partnership with rev-share, certification, co-selling
3. **White-Label Platform** — Full platform embedding under agency brand

---

## Phase 1: Pitch & Pilot — The Entry Motion

### 1.1 Dual Motion: Reactive + Proactive

#### Reactive Pivot (from Merchant DMs)
When an agency or social manager replies on a merchant's behalf to our pattern-interrupt DM:
> *"Great — if you manage Nhyira's social/marketing, we also partner with agencies. VisibleShelf gives you one hub to publish your client flyers publicly (no Facebook login wall), cross-post to FB & IG, and connect their Clover/Square POS straight to Google Maps so your retainer drives measurable local search traffic. Happy to set up a quick demo for your client roster."*

#### Proactive Agency Outreach
Target: Local social media agencies, Canva/flyer freelancers, GBP consultants serving independent grocers, boutiques, and specialty markets.

**Core Pitch:**
> *"Stop letting your clients' promo flyers get buried behind Facebook's login wall. Use VisibleShelf as your client visibility hub — publish orderable public flyers, cross-post to Meta, and sync their Clover/Square POS inventory straight to Google Maps."*

### 1.2 Agency Signals During Audits & Outreach
Look for these indicators when auditing or reviewing a prospect's social footprint:
- **Polished flyer cadence:** Consistent Canva-style promo flyers (weekly/bi-weekly specials) reposted repeatedly
- **Active engagement + POS link:** Steady customer check-ins alongside `clover.com/online-ordering/*` or `*.square.site` link in social Links block
- **Agency footprint:** "Managed by / Site by" credit in website footer, agency email in page contact info, or agency/social manager replying to DMs

### 1.3 Pilot Terms (for First 10 Agency Partners)
- **Pilot terms:** $0 wholesale on the agency's first 3 clients for 90 days (agency keeps 100% of whatever they bill), then standard §4.1 wholesale applies — no preset post-pilot commitment
- **Exclusivity:** Non-exclusive, any category — no category/metro locks
- **Publicity:** Name + metrics only — shareable with separate permission
- **Exit:** Full data removal + Google delisting on termination

### 1.4 Pilot Deliverables (Per Agency)
| Deliverable | Timeline | Owner |
|-------------|----------|-------|
| Agency onboarding call (30 min) | Week 1 | Partnerships |
| Client roster audit (top 5 clients) | Week 1-2 | Agency + Platform |
| First client live on VisibleShelf | Week 3 | Agency (guided) |
| 3+ clients with POS connected | Week 6 | Agency |
| Case study + metrics capture | Week 10 | Platform |
| Pilot review & contract negotiation | Week 12 | Both |

---

## Phase 2: Partner Program — Structured Partnership

### 2.1 Partnership Tiers (Agency Rungs on the Org Tier Bag)

> **Production-verified 2026-12-13** (`subscription_tiers_list`, prd): `chain_starter` 2,000 SKUs, 5 locations, active · `chain_professional` 5,000 SKUs, 8 locations, active · `chain_enterprise` 7,000 SKUs, 10 locations, **`is_active=false`** · `organization` 5,000 SKUs, 10 locations, active, `org_flexible`. **⚠ Chain/org tier list prices are provisional placeholders pending a pricing decision (D10)** — DB rows carry speculative values (`chain_*` ≈ $499–999.99; `organization` $499 contract / $399 drifted prd row — tracked in `tier-db-witness.test.ts`). Nothing in this spec may derive economics from them. `org_branding_control` is granted by **no tier**. `storefront_domains_flexible` is granted by `professional`/`enterprise` only — **never by a `chain_*` tier**. Org feature keys are **non-monotonic** across chain tiers: `chain_starter` carries five `org_tab_*` keys, `chain_professional` carries `org_flexible` but zero tabs, `chain_enterprise` carries **no `org_*` key at all**. Trial wrappers exist only for `trial_chain_starter` (no `trial_chain_professional`/`trial_chain_enterprise`).

| Agency Tier | Capability Bag | Org Ceilings (target — written at provisioning) | Requirements | Benefits | Rev Share (platform-billed mode only) |
|-------------|----------------|--------------|-------------|----------|-----------|
| **Certified Partner** | `organization` | 10 locations, 5,000 SKUs | 3+ clients live, complete certification | Partner portal access, co-branded assets, priority support | 20% Year 1, 15% renewal |
| **Growth Partner** | `organization` | 25 locations, 15,000 SKUs | 10+ clients live, $2k+ monthly client billings | Dedicated partner manager, joint GTM planning, co-marketing budget | 25% Year 1, 20% renewal |
| **Strategic Partner** | `organization` | 100 locations, 50,000 SKUs | 25+ clients live, $6k+ monthly client billings | Revenue share on upsells, white-label path eligibility, executive sponsor | 30% Year 1, 25% renewal |

**Why `organization`, not `chain_*`:** `chain_enterprise` is inactive (so `TierService.loadTiers()` — which filters `is_active: true` — returns no bag for it, `validateOrganizationTier` rejects it, and a Strategic agency org would resolve **zero** capabilities); `chain_starter` carries five `org_tab_*` keys but not `org_flexible`; `chain_professional` carries `org_flexible` but zero `org_tab_*` keys — so a Certified→Growth move between chain rungs *changes which* org keys exist; and no chain tier grants `org_branding_control` or `storefront_domains_flexible`. Only two active org-type tiers carry `org_flexible` — `organization` and `chain_professional` — and `organization` wins on semantics and `storefront_domains_custom_domain` (price is no argument — all chain/org list prices are provisional, D10). Everything else the portal needs is granted by the `get_agency` template (§9.5.3), exactly as `get_franchised` grants `org_branding_control` today. **Chain tiers are a capability analogy, not the provisioning target** — do not set `organizations_list.subscription_tier='chain_*'` for agencies.

**Ceilings are columns, not tier output.** `organizations_list.max_locations` / `max_total_skus` are caller-supplied (defaults 5 / 2,500) and are **not** derived from `subscription_tier` — the Org Ceilings column above is what the provisioning path must write explicitly when the agency tier is set.

**"Monthly client billings"** = gross monthly recurring billings flowing through the program, at agency-set retail (agency-billed clients) or platform list (platform-billed clients). This replaces the earlier "MRR sourced" term — the previous $5k/$15k thresholds were arithmetically unreachable.

**Threshold arithmetic (check before quoting):** max recurring list is $199/mo (`professional`/Get Scale). Growth's "10+ clients, $2k+" is **$1,990 at pure list** — it needs one BSaaS add-on or above-list retail. Strategic's "25+ clients, $6k+" is **$4,975 at pure list** — it needs 30+ clients or ≥$240/client average retail. Both are reachable, but the funnel copy must not imply "10 clients × list = Growth".

**Two billing modes — one per client, chosen at onboarding:**
- **Agency-billed (default):** agency sets retail and bills the merchant; platform invoices the agency wholesale (see §4.1). Agency revenue = retail − wholesale margin.
- **Platform-billed (optional):** platform bills the merchant at public list price; platform pays the agency the rev-share % above. Use for clients who insist on platform billing or where the agency doesn't want receivables. **A client is never both** — margin and rev-share are mutually exclusive revenue streams, not additive.

**Tier Enforcement:** Agency tier stored in `organizations_list.metadata.agencyTier`. Partner portal features gated by `organization_options` module keys — `org_tab_co_marketing` (Growth+) and `org_tab_white_label` (Strategic) are **net-new keys**. Registration is a five-step chain, not two (§4.5) — `features_list` → `capability_features_list` → `tier_features_list` → fixture → resolver code. Migration 405 ran steps 1–2 and deliberately skipped step 3 (a tier grant would hand `org_tab_white_label` to every agency org); rung gating is per-org via hero-tenant tfp writes. `OrgTabKey` today is `overview | locations | propagation | capabilities | team | commerce | billing`; `resolveOrgOptions` adds `overview`/`billing` implicitly when org is enabled, and **hardcodes the other five** — extending the union is necessary but not sufficient (the resolver branch must be added too).

#### 2.1a Agency org provisioning contract — **DECIDED 2026-12-13**

1. **Tier.** `subscription_tier = 'organization'` (active, `org_flexible`, `storefront_domains_custom_domain`), *not* `chain_*` (§2.1). `metadata.type='agency'` + `metadata.agencyTier` carry the program rung; the tier column carries only the capability bag.
2. **Org subscription.** **Zero-rated.** `subscription_status = 'agency_comped'` (free string, no CHECK). Nothing in the platform bills `organizations_list` today — no Stripe subscription, no invoice job, no dunning — so the tier price is a capability label, not a charge (and a provisional one anyway — D10). All platform revenue is per-client (§4.1). There is **no `manual_subscription_control` on `organizations_list`** (tenant-only column), so the comp is expressed through status + the §9.6 predicate, never a manual-override flag. Building org-level billing is explicitly **out of scope until >10 agencies**.
3. **Trial wrappers.** Only `trial_chain_starter` exists. `trial_organization` is the wrapper for this bag; never set a `trial_chain_*` value.
4. **Org ceilings.** Set `max_locations` / `max_total_skus` explicitly at provisioning and at every rung change (§2.1). Nothing derives them.

#### 2.1b Program decision log (2026-12-13)

| # | Decision | Ruling |
|---|----------|--------|
| D1 | Wholesale collection rail | `partner_wholesale_ledger` → generated invoice, **collected out-of-band** (manual/Stripe invoice). Org-level invoicing+dunning deferred until >10 agencies. |
| D2 | Member-tenant billing isolation | Predicate = *(tenant is in an agency org)* **AND** *(`metadata.billingMode='agency_billed'`)*, **plus a per-tenant override** for platform-billed clients. Skips platform invoicing, dunning, tier-downgrade and the trial-expiry sweep. |
| D3 | Pilot comp recording | **Zero-value ledger line** with `metadata.pilot=true` — auditable, never a missing row. |
| D4 | Platform-billed in pilot | Allowed, but **locked off for the first client until one full manual payout cycle closes**; then enabled per client via the D2 override. |
| D5 | Rung promotion | **Human writes**, health scorecard **recommends**. Thresholds stay soft (10 × $199 = $1,990 < the $2,000 Growth gate). Downgrade **cancels `org_tab_white_label`** and keeps `org_tab_certification`. |
| D6 | Pilot merchant authorization | **Admin-assisted link + signed per-client authorization inside the agency agreement.** The §9.5.2 handshake is not a pilot blocker; it is a prerequisite to any self-serve mutating endpoint. |
| D7 | White-label domain promise | `/partner/white-label` promises both storefront domains **and** `platform.agency.com`; the dashboard domain is **designed now, built after the first white-label LOI** — page copy must carry an availability line and sales may not commit a date. |
| D8 | Build gating | Phase 2 (LMS, consent store, review queue, AI agents) is **gated on the pilot result**: 1 agency with ≥3 paying clients within 90 days. D7 is the one design-now carve-out. |
| D9 | Agency data access | **DPA addendum signed before the first portal login.** Scope: read access to catalog, Google metrics and review data; **never** OAuth credentials. |
| D10 | Chain/org + agency program prices | **All provisional — repriced before ship.** `chain_*`/`organization` list prices (DB rows *and* contract values) are speculative placeholders; the same applies to the §4.1 wholesale ladder, white-label $49 flat/$5k setup, and rev-share percentages — they are working numbers pending a single repricing pass. **Ship gate:** no public `/partner/pricing` page, partner agreement, or first wholesale invoice may carry these numbers until Partnerships signs a repricing decision. Derivation *rules* (~40% off list) stay; the numbers float. |



### 2.2 Certification Program
**Curriculum (Self-Paced + Live Sessions):**
1. **Platform Fundamentals** (2 hrs) — Architecture, tiers, capabilities, POS integrations
2. **Client Onboarding Mastery** (3 hrs) — Claim flow, POS connect, catalog sync, Google checklist
3. **Agency Workflows** (2 hrs) — Multi-client dashboard, bulk operations, reporting, white-label settings
4. **Sales & Positioning** (2 hrs) — Pitch deck, objection handling, pricing, competitive differentiation
5. **Advanced: Google SWIS & Merchant Center** (2 hrs, *optional bonus* — not counted in the "9 hours" claim) — Deep dive on local inventory feeds

**Certification Requirements:**
- Pass written assessment (80%+)
- Onboard 2 pilot clients to `discovery` tier or above
- Submit 1 case study with metrics
- Annual recertification (1 new feature module)

### 2.3 Partner Portal (`/partner/app`) — Org Dashboard Variant

**Route ownership (resolved):** `/partner/*` = public marketing area (§ Public Partner Marketing Area). `/partner/app/*` = authenticated partner portal, a themed variant of the org dashboard shell. `/partner/certification` stays public (curriculum); the portal's certification tab lives at `/partner/app/certification`. Middleware treats `/partner/app` as auth-required; all other `/partner/*` routes stay public.

The actual org dashboard lives at `/settings/organization` (platform shell) and `/t/{tenantId}/settings/organization/{locations,users,commerce}` (tenant-scoped) — those are the surfaces the portal mirrors:

**Capabilities (reused from Organization Dashboard):**
- Client roster management (view all linked tenants) → `OrgLocationsClient` / `locations` page pattern
- Bulk operations (claim, connect POS, upgrade tiers) → `OrgPropagationPanel` pattern; per-client feature grants write member-tenant `tenant_feature_purchases` (§4.2)
- Revenue dashboard (client billings, trials, conversions, payouts) → consolidated analytics
- Co-branded asset library (pitch decks, one-pagers, email templates) → `org_branding_control`
- Support ticketing (priority routing) → existing CRM alerts
- Certification progress tracking → **net-new LMS data model** (§9.4)
- Referral link generator (`?ref=partner_{id}`) → existing short-link/QR pattern + durable attribution (§9.5)

**UI Components Reused:**
| Partner Portal View | Org Dashboard Source |
|---------------------|---------------------|
| `/partner/app/clients` | `/t/{tenantId}/settings/organization/locations` (`OrgLocationsClient` — tenant list + actions; there is no `/settings/organization/locations` route) |
| `/partner/app/analytics` | Org consolidated analytics |
| `/partner/app/branding` | Org branding settings (`org_branding_control`) |
| `/partner/app/billing` | Org billing overview + wholesale invoice (net-new ledger view) |
| `/partner/app/certification` | New tab in org dashboard shell (gated by `org_tab_certification` — net-new key, see §2.1) |

### 2.4 Co-Selling Motion
| Motion | Partner Role | Platform Role |
|--------|--------------|---------------|
| **Partner-Sourced** | Identifies opportunity, runs discovery, presents pitch | Provides demo environment, technical validation, proposal template |
| **Platform-Sourced** | Receives warm intro, runs technical demo, closes | Qualifies lead, runs initial audit, hands off with context |
| **Joint Events** | Co-hosts webinar/workshop for their network | Provides content, platform access, follow-up sequences |

### 2.5 Agency-Specific Feature Set
**Multi-Client Dashboard:**
- Single view across all managed tenants
- Bulk claim/connect/upgrade actions
- Aggregated analytics (total products synced, Google impressions, review response rates)
- Client health scoring (freshness, completeness, engagement)

**White-Label Preview Mode:**
- Agency brand on client storefronts (logo, colors, domain)
- "Powered by [Agency Name]" footer option
- Client-facing portal with agency branding

**Reporting & Invoicing:**
- Monthly client performance reports (auto-generated)
- Consolidated billing — agency pays platform, invoices clients
- Rev-share payouts (monthly, net-30)

---

## Phase 3: White-Label Platform — Full Embedding

### 3.1 White-Label Architecture (Org-Branding Pattern)
**What the Agency Gets:**
- **Fully branded platform** at `platform.agencydomain.com` — ⚠ scope note: `storefront_domains_flexible` covers *tenant storefront* domains only. A whole-dashboard domain serving portal + auth needs net-new work: host-based theming, Auth0 org/connection config (callback/cookie domains), email sender config. Spec this as its own slice — it is more than a CNAME.
- **Agency-owned merchant relationships** — merchants sign agreements with agency; `tenant.organization_id` links to agency's `organizations_list` row
- **Platform handles infrastructure** — hosting, POS integrations, Google APIs, compliance (shared engine)
- **Agency controls pricing & packaging** — sets retail per client (`metadata.retailPriceCents` display cache — integer cents, matching the ledger); client capability packages reuse the existing `get_nearby`/`get_seen`/`get_sales`/`get_scale` tenant templates on member tenants. Wholesale billed by platform (§4.1).

**What Platform Retains:**
- Core engine (multi-tenant, POS sync, Google feeds, checkout) — single shared codebase
- POS partnerships (Clover, Square, NRS) — agency inherits platform contracts
- Google API compliance — platform manages OAuth, policy, rate limits (agency uses platform app)
- Infrastructure scaling — platform handles capacity, uptime, security

**Structural Identity:** White-label agency = `organizations_list` row with `metadata.type = 'agency'` + hero tenant flagged `metadata.isHeroLocation` + `org_branding_control` + `storefront_domains_flexible` keys. **Both of those keys come from the `get_agency` template, not the tier** — production grants `org_branding_control` to no tier at all, and `storefront_domains_flexible` only to `professional`/`enterprise`. The tier (`organization`, §2.1a) supplies `org_enabled` + `org_flexible`; the template supplies branding, domains and the program tabs. *Zero new tables for the white-label serving path itself* — program-level infrastructure (§9.4: LMS, payout ledger, review queue, consent records) is net-new and shared across all partner tiers, not white-label-specific.

### 3.2 Technical Implementation (Org Architecture Pattern)
```
Agency White-Label Instance = organizations_list row (type: 'agency')
├── Custom Domain → platform-domain white-label is net-new (see 3.1 scope note);
│   storefront domains use storefront_domains_flexible (existing)
├── Agency Branding → org_branding_control (logo, colors, email templates)
├── Agency Tiers & Pricing → client packages = existing get_nearby/…/get_scale
│   tenant templates on member tenants; the agency portal surface itself is
│   granted by the net-new org-scope `get_agency` template (§9.5.3)
├── Agency Merchant Onboarding → consent handshake + client linking (§9.5) +
│   hero tenant flow; org_propagation_* keys only propagate *content*
├── Agency Support Channel → CRM alerts routing (existing)
├── Platform Core (shared) → POS sync, Google feeds, checkout, multi-location
└── Platform Integrations (shared) → Clover, Square, NRS, Google, Meta
```

**Isolation Model (identical to chain):**
- **Data:** `tenant.organization_id` FK — agency only sees their merchants. Scoping is **application-level** (org-scoped resolvers + route guards); Postgres RLS is not the enforcement layer — don't spec "RLS on org_id."
- **Config:** Agency controls tier definitions via org-scoped package; feature flags via `organization_options` module
- **Billing:** Agency pays platform wholesale (org subscription); agency bills merchants retail — or platform-billed mode pays rev-share (§2.1)
- **Support:** Tier 1 = agency (partner portal), Tier 2 = platform (SLA-backed)

**No new tables for the serving path, no new resolvers** — new capability *keys* (org tabs) and the §9.4 program tables are required; the claim is scoped accordingly.

### 3.3 White-Label Commercial Terms
| Component | Terms |
|-----------|-------|
| **Platform Fee** | $49/mo flat per active merchant — **replaces** the §4.1 per-package wholesale ladder; white-label partners provision any package (Nearby → Scale) at the flat rate |
| **Minimum Commitment** | 25 merchants or $1,225/mo floor (25 × $49) |
| **Setup Fee** | $5,000 one-time (branding, domain, config, training) |
| **Rev Share on Upsells** | 30% to agency on platform-billed BSaaS add-ons, multi-location upgrades |
| **Contract Term** | 12 months, auto-renew |
| **SLA** | 99.9% uptime, <4hr critical response, <24hr standard |

**Reconciling "a client is never both" (§2.1) with the 30% upsell share:** white-label base packages are **agency-billed** — the partner buys at $49 flat and sets retail, so the base is margin-only. BSaaS add-ons and multi-location upgrades stay **platform-billed** even for white-label clients, so the 30% is rev-share on a line the partner does *not* already margin. The invariant is per **line item**, not per client: no single charge is both margin and rev-share. Write that into the partner agreement (§8.1 §6) — "never both" at the client level would make the white-label upsell share impossible.

**Dashboard-domain sequencing (D7):** the `platform.agency.com` promise is **designed now, built after the first white-label LOI.** The design slice must cover host-based theming, per-org brand resolution, Auth0 org/connection + callback/cookie domains, and email sender configuration — the four things that make it "more than a CNAME" (§3.1). Until it ships, `/partner/white-label` carries an availability line and sales may not commit a date.

### 3.4 White-Label Eligibility Gate
Agency must demonstrate:
- [ ] **Strategic Partner** tier achieved (25+ clients, $6k+ monthly client billings)
- [ ] **Operational Maturity** — dedicated CSM/ops person for platform
- [ ] **Technical Capability** — can manage DNS, SSL, email deliverability
- [ ] **Compliance Readiness** — merchant agreements, data processing addenda
- [ ] **Volume Commitment** — signed 12-month minimum

---

## Agency-Specific Product Configurations

### 4.1 Agency Tier Mapping (Wholesale) — Per-Client Pricing

Agency sets retail pricing per client (metadata `retailPriceCents` — integer cents; the ledger and every money column are cents, so never store dollars here). Client capability packages reuse the existing tenant-scope templates — `get_nearby`/`get_seen`/`get_sales`/`get_scale` applied on each member tenant (§9.5.1 link flow). Platform bills agency wholesale per `tenant.organization_id`.

**Derivation rule (never hand-type prices):** wholesale ≈ 60% of public list, i.e. a ~40% agency discount. Both numbers are derived — wholesale from `TIER_PRICING`/`ADDON_PRICING` (`apps/web/src/lib/tiers/public-pricing.ts` + `bsaas_catalog`), retail suggested bands anchored at public list price. `PARTNER_PUBLIC_PRICING` (new constants file) computes wholesale from the same sources so a public reprice can't silently strand this table — pin it with a `no-hardcoded-tier-prices`-style test.

| Platform Package | Public List | Wholesale (~60% of list) | Suggested Retail | Margin at Suggested Band | Capability Anchors |
|------------------|-------------|--------------------------|------------------|--------------------------|--------------------|
| **Get Found** | $0 | $0 | Free (lead gen) | — | `directory_presence` tier |
| **Get Established** | $249 once (+$99/yr Site Care) | $149 once (+$59/yr) | $249–399 | 40–63% | `established_storefront` + `established_storefront_annual` (BSaaS) |
| **Get Nearby** (`discovery`) | $29/mo | $19/mo | $29–69/mo | 34–72% | `integration_gmc_sync` |
| **Get Seen** (`storefront`) | $49/mo | $29/mo | $49–129/mo | 41–78% | `storefront_layouts_editorial` |
| **Get Sales** (`omnichannel`) | $149/mo | $89/mo | $149–299/mo | 40–70% | `commerce_deposit_only` + `commerce_full_payment` |
| **Get Scale** (`professional`) | $199/mo | $119/mo | $199–399/mo | 40–70% | `integration_gbp` + `social_posting_enabled` |
| **Launch Pack** | $299 one-time | $179 one-time | $299–449 | 40–60% | `launch_pack` (BSaaS) |
| **Managed+** | $99/mo (+$29/loc) | $59/mo (+$19/loc) | $99–199/mo | 40–70% | `managed_plus` + `managed_plus_location` (BSaaS) |
| **Multi-Location** | per-location | +$19/loc (Nearby baseline) / +$89/loc (Sales baseline) | list + up | ~40% | `organization_options` + franchised pattern |

**Server-side price source (do not import across apps):** `apps/api` cannot import `apps/web/src/lib/tiers/public-pricing.ts` (the same duplication trap as `ENTRY_PRESENCE_MODES`). The **billing** leg — the ledgers in §9.4 — must read `subscription_tiers_list.price_monthly` and `bsaas_catalog.price_cents`, not the web constants. `PARTNER_PUBLIC_PRICING` is a *display* mirror for `/partner/pricing`; a contract test should assert it equals 60% of the API's DB-derived prices so the two cannot drift.

**Price-transparency rule (channel conflict):** platform list prices are public. Agencies sell *outcomes + service*, not a hidden discount — suggested retail bands start at list, and agencies may charge above list for bundled service. If an agency prices below list, their margin shrinks, not the platform's — wholesale floors are fixed. **The honest consequence, stated plainly:** a merchant who learns the public list can always buy direct at list, so an agency retailing *above* list is competing with its own vendor on price — that is the deal, and the partner copy must not claim otherwise. What the platform commits to is narrower and enforceable: **it will not target, discount to, or migrate an agency-linked merchant directly while the link is active** (deal registration, §Risk table). The previous "platform never undercuts an agency's stated retail" phrasing is retired — it is not a thing the pricing model can promise.

**Agency Controls:** Each client merchant carries `metadata.packageKey` + `metadata.billingMode` (`agency_billed` | `platform_billed`) + `metadata.retailPriceCents` as a *display cache* — billing truth lives in the partner ledger (§9.3), not tenant metadata. Per-client overrides via partner portal write to each member tenant.

### 4.2 Agency Feature Gates (Configurable) — Per-Client Grants

**Mechanism (corrected):** agency controls which features are available to each client by writing `tenant_feature_purchases` rows **on each member tenant** — not on the hero tenant. `org_propagation_*` keys are *content* propagation toggles (hero → members: products, categories, business info, settings — the only four that exist); they cannot gate tenant features and are not used here.

| Agency Feature | Tenant Feature Key(s) Granted |
|----------------|------------------------------|
| POS Sync (Clover) | `integration_clover` |
| POS Sync (Square) | `integration_square` |
| POS Sync (NRS) | *pending — no `integration_nrs` key exists yet; add to `tier-contract.json` fixture first if offered* |
| Google SWIS / Merchant Center | `integration_gmc_sync` |
| Google Business Profile | `integration_gbp` |
| Storefront (PWA) | `storefront_enabled` |
| Storefront Layout (Editorial) | `storefront_layouts_editorial` |
| Storefront Layout (Immersive) | `storefront_layouts_immersive` |
| Deposit Checkout | `commerce_deposit_only` |
| Full Payment | `commerce_full_payment` |
| BOPIS/Curbside | `fulfillment_pickup` + `fulfillment_delivery` |
| **Automated Review Management** | `gbp_ai_response` |
| **Full Google Profile Management** | `gbp_posts_scheduler` |
| **GBP Media Management** | `gbp_media_upload` |
| **GBP Q&A + Hours/Holiday Sync** | *service functions under the `gbp_management` module — no separate feature keys (`gbp_qa`/`gbp_hours_sync` do not exist); granted implicitly with `gbp_management` purchases* |
| Social Cross-Posting | `social_posting_enabled` (+ `social_posting_meta`/`_instagram`/`_linkedin`/`_threads`/`_scheduler` as needed) |
| Directory Presence | `directory_entry_*` keys (sub-key set per package) |
| Multi-Location | org-scoped — `organization_options` on the client's own org, not a tenant grant |

**Write path:** checkbox grid in `/partner/app/clients/[id]/features` → `POST /api/partner/clients/:tenantId/features` (§9.1) → inserts/`cancelled` `tenant_feature_purchases` rows on the **member tenant** with `source='agency_grant'` and `metadata={ grantedBy: <org hero user>, organizationId: <agency org>, reason }` (no `granted_by` column exists — grantor rides in `metadata`). `source='agency_grant'` is a **new CHECK-constraint value** — live prd constraint today is `bsaas, promo, addon, comp, tier_overage, admin_grant, bsaas_bundle, template`, so diff before writing (cf. migration 400's `'template'` precedent). Revocation **cancels** the row (`status='cancelled'`); the live status CHECK is `active, suspended, expired, cancelled, past_due, trial` — there is **no `'voided'`**, and the unique key `(tenant_id, feature_key)` means a re-grant must reactivate the existing row, not insert a second one.

**Resolution:** `EffectiveCapabilityResolver` already merges tier bag + tenant purchases — no resolver changes needed for per-client grants. Bulk operations (e.g., "grant `integration_gmc_sync` to all pilot clients") are server-side loops over member tenants writing the same row shape, with per-tenant `already_exists` skips and `_disabled` veto — same semantics as package-template apply.

### 4.3 Google API Integration Capabilities (Agency Value Props)

The platform's **direct Google Business Profile API integration** unlocks capabilities that agencies cannot easily build themselves — making the partner program uniquely valuable:

| Capability | Technical Detail | Agency Benefit |
|------------|-----------------|----------------|
| **Variable-Timed Review Responses** | Direct GBP API write; response timing randomized within configurable window (immediate to 15 min) to avoid automation detection; Tier A (drafts for approval) + Tier B (autopilot for 5★ no-comment) | Agencies offer "100% response rate within 1 hour" without manual work; authentic responses using merchant's voice profile + category tone |
| **Review Sentiment & Intent Tagging** | Every review parsed for sentiment (1-5 stars, positive/neutral/negative), keywords, visit time | Agencies provide sentiment reports to clients; auto-escalate negative reviews |
| **Dispute Routing** | 1-click "Dispute via Platform" → `DisputeIntakeService` with `intake_kind='review_dispute'` | Agencies handle negative review disputes without legal complexity |
| **Google Posts (Offers/Events/What's New)** | Full CRUD via GBP API; scheduled queue with optimal timing; coupon short-links (`/s/{autoId}`) for offer redemption tracking | Agencies run promotional calendars for clients; track ROI via coupon redemptions |
| **Media Upload (13 Categories)** | Two-step binary upload (`media:startUpload` + byte streaming); categories: COVER, PROFILE, LOGO, EXTERIOR, INTERIOR, PRODUCT, AT_WORK, FOOD_AND_DRINK, MENU, COMMON_AREA, ROOMS, TEAMS, ADDITIONAL | Agencies manage client photo libraries; diagnostic gallery handoff to live GBP |
| **Q&A Management** | Monitor & answer Google Q&A; AI-drafted responses using business context | Agencies reduce client workload; improve conversion from search |
| **Hours & Holiday Sync** | Regular + special hours via `business_hours_special_list`; one-click holiday presets (Thanksgiving/Christmas/New Year's) | Agencies prevent "hours might differ" warnings; maintain NAP consistency |
| **Category Optimization** | One-click "Apply recommended categories" from Intelligence Discovery scan | Agencies fix category misalignment that kills local search visibility |
| **Review Velocity Trigger** | Hourly `gbpReviewIngestion` cron → alerts when >5 new reviews/week → upsell prompt for AI auto-responder | Agencies proactively pitch review management at moment of pain |
| **Post Expiration Trigger** | Day 6 after post expiry → "Enable Auto-Scheduler" prompt | Agencies retain clients by preventing ranking drops |

**Why Agencies Can't Easily Replicate:**
- Google API quota management, OAuth token refresh, rate limiting handled by platform
- Voice profile capture during prospecting → authentic AI responses at scale
- Category tone presets (Culinary, Medical, Professional, Retail) for vertical authenticity
- Dispute intake registry + write-behind adapters for policy violations
- Diagnostic gallery → live GBP media handoff in one click
- All capabilities gated by `gbp_management` capability module — agencies resell via BSaaS catalog

### 4.4 Agency Branding Points
| Surface | Customizable |
|---------|-------------|
| Login / Signup pages | ✅ Logo, colors, copy, hero |
| Merchant Dashboard | ✅ Logo, colors, "Powered by" footer |
| Storefront (PWA) | ✅ Logo, colors, domain, favicon |
| Email Notifications | ✅ From name, reply-to, template |
| PDF Reports | ✅ Logo, colors, agency contact |
| Public Directory | ❌ Platform-branded (SEO asset) |
| Google/Meta OAuth | ❌ Platform app (policy requirement) |

### 4.5 Capability Key Registration — the five-step chain

Adding `org_tab_co_marketing`, `org_tab_white_label`, `org_tab_certification` (or any future key) is **not** "fixture + grant migration". `TenantPackageTemplateService.moduleKeyMap()` reads the **DB** (`capability_features_list ⋈ capability_type_list ⋈ features_list`), and an unrecognized module/pick is skipped as `not_applicable` **with no error** — a `get_agency` template applied before step 2 silently grants nothing for those keys. Order matters:

1. **`features_list`** — insert the row (`id`, `key`, `name`, `is_active`, `capability_type_id`). This is the registry every grant path validates against (`/api/admin/feature-purchases` 404s on an unknown key).
2. **`capability_features_list`** — link the feature to `capability_type_list.key='organization_options'`. Live prd today has 19 keys in that module; the three new ones are absent.
3. **`tier_features_list`** — grant the key to the agency tier(s) that should hold it by default (optional if the template always grants it — `get_franchised` grants `org_branding_control` this way, and **no tier** grants it).
4. **Fixture** — `shared/tier-contract.json` `capability_modules.organization_options`, then `node apps/api/scripts/sync-fixture-modules.cjs` after re-dumping the DB witness (fixture and DB must agree or the contract suites fail).
5. **Code** — `OrgTabKey` union in `apps/api/src/services/resolvers/types.ts` **and** the `resolveOrgOptions` branch in `OrgOptionsResolver.ts` (it hardcodes the gated-tab list), plus whatever renders the tab in the org shell / partner portal.

Migration numbers are sequential — **next free is `405`**. Do not reuse.

---

## Agency Onboarding Journey

### 5.1 Phase 1: Pilot (Weeks 1-4)
```
Week 1: Kickoff call → Partner portal access → Certification start
Week 2: Client audit → Select 3 pilot clients → Begin onboarding
Week 3: First client live → POS connect → Google checklist start
Week 4: 2+ clients live → Weekly sync → Feedback capture
```

### 5.2 Phase 2: Certified Partner (Months 2-3)
```
Month 2: Complete certification → 5+ clients live → Case study
Month 3: Partner tier review → Co-marketing plan → Joint webinar
```

### 5.3 Phase 3: Growth Partner (Months 4-6)
```
Month 4: 10+ clients → Dedicated partner manager → Quarterly planning
Month 5: $2k+ monthly client billings → Co-selling rhythm → Referral program active
Month 6: Strategic partner evaluation → White-label readiness check
```

### 5.4 Phase 4: White-Label Launch (Months 7-9)
```
Month 7: Eligibility confirmed → Contract negotiation → Technical setup
Month 8: Branding config → DNS/SSL → Pilot merchant migration
Month 9: Go-live → First 25 merchants → Ongoing optimization
```

---

## Agency Acquisition Strategy

### 6.1 Target Agency Profiles
| Profile | Size | Vertical Focus | Acquisition Channel |
|---------|------|----------------|---------------------|
| **Local Social Agency** | 2-10 people | Restaurants, retail, services | Direct outreach, referrals |
| **GBP/SEO Specialist** | 1-3 people | Local search, reputation | Inbound (search), partner referrals |
| **Canva/Flyer Freelancer** | Solo | Flyers, social content | Social DM, marketplace |
| **POS Reseller / VAR** | 5-50 people | Clover, Square, NRS hardware | POS vendor co-sell |
| **Vertical SaaS Platform** | 10-100 people | Grocery, pharmacy, c-store | BD partnership |

### 6.2 Acquisition Motions

#### Motion A: Direct Outreach (PLG-Assisted)
- **Source:** Agency directories, LinkedIn, local chamber lists
- **Hook:** "Your clients' flyers are invisible to Google search"
- **CTA:** 15-min demo → pilot setup
- **Tooling:** Automated audit → personalized outreach at scale

#### Motion B: POS Vendor Co-Sell
- **Partners:** Clover, Square, NRS, Toast, Lightspeed account managers
- **Motion:** "Your merchants need Google visibility — we're the native sync"
- **Incentive:** 20% rev share to POS partner on first-year merchant revenue
- **Enablement:** Joint training, co-branded assets, deal registration

#### Motion C: Marketplace Embed
- **Platforms:** Faire, Abound, RangeMe, Handshake
- **Motion:** "Your brands need retail visibility — we power it"
- **Integration:** White-label or co-branded merchant onboarding

#### Motion D: Founder-Led Strategic
- **Target:** Top 50 agencies by merchant count in target metros
- **Motion:** Executive-to-executive — "Let's build the local visibility layer together"
- **Leverage:** Founder story, platform traction, merchant outcomes

### 6.3 Agency Funnel Metrics
| Stage | Target (Monthly) | Conversion |
|-------|------------------|------------|
| Agencies Identified | 200 | — |
| Outreach Sent | 100 | 50% |
| Demos Booked | 20 | 20% |
| Pilots Started | 10 | 50% |
| Certified Partners | 5 | 50% |
| Growth Partners | 2 | 40% |
| Strategic Partners | ~1/quarter (steady state) | — |

*These are steady-state monthly targets, not Year-1 linear rates — Year-1 ramp (pilot cohort → certification lag → client-count accumulation) lands at the §10.1 KPIs (50 Certified / 10 Growth / 3 Strategic). A literal 1-Strategic/month funnel would imply 12 in Year 1; the funnel row is deliberately quarterly to match the KPI table.*

---

## Agency Enablement & Operations

### 7.1 Partner Success Team
| Role | Ratio | Responsibilities |
|------|-------|------------------|
| **Partner Manager** | 1:15 partners | Relationship, strategy, escalation, renewal |
| **Partner Enablement** | 1:30 partners | Certification, training, asset creation, product updates |
| **Partner Ops** | 1:50 partners | Portal admin, billing, payouts, compliance, reporting |
| **Technical Partner Engineer** | 1:25 partners | White-label setup, API integration, custom config |

### 7.2 Agency Communication Cadence
| Channel | Frequency | Audience | Content |
|---------|-----------|----------|---------|
| **Partner Newsletter** | Bi-weekly | All partners | Product updates, case studies, tips, events |
| **Partner Office Hours** | Monthly | All partners | Live Q&A, feature deep-dives, networking |
| **Strategic Partner Review** | Quarterly | Growth/Strategic | Pipeline review, joint planning, roadmap input |
| **Executive Business Review** | Semi-annual | Strategic | P&L, renewal, expansion, strategic alignment |
| **Slack Community** | Ongoing | Certified+ | Peer support, announcements, beta access |

### 7.3 Agency Incentive Programs
| Program | Trigger | Reward |
|---------|---------|--------|
| **First Client Bonus** | First client reaches `discovery` tier | $100 credit / $50 cash |
| **Volume Accelerator** | 5 clients in 60 days | +5% rev share (6 months) |
| **Vertical Champion** | First in new vertical (grocery, pharmacy, etc.) | Co-marketing budget $1,000 |
| **Referral Bonus** | Referred agency becomes Certified | $500 + 2% rev share (12 mo) |
| **Case Study Bonus** | Published case study with metrics | $250 + featured placement |

---

## Agency-Specific Value Props: Full Google Profile Management

*Pitch-formatted mirror of §4.3 — same capabilities, framed as agency benefit → client outcome. Keep the two tables in sync; edit §4.3 first.*

The platform's **direct Google Business Profile API integration** is a core differentiator for agency partners — capabilities that are technically complex to build but high-value for local clients:

| Capability | Agency Pitch | Client Outcome |
|------------|--------------|----------------|
| **Variable-Timed Review Responses** | "100% response rate within 1 hour, never looks automated" | Authentic responses in merchant's voice; negative reviews auto-escalated |
| **Google Posts Scheduler** | "Promotional calendar on autopilot — offers, events, what's new" | Fresh content signals to Google; coupon redemption tracking |
| **Media Management (13 Categories)** | "One-click upload from diagnostic gallery to live GBP" | Complete visual profile; no "hours might differ" warnings |
| **Q&A Management** | "Answer 'Is this in stock?' before they ask" | Higher conversion from search; reduced phone calls |
| **Hours & Holiday Sync** | "One-click Thanksgiving/Christmas hours — never wrong" | Prevents ranking drops; NAP consistency |
| **Category Optimization** | "Fix the #1 local search killer: wrong category" | Products appear in correct "near me" searches |
| **Review Velocity Alerts** | "Proactive upsell when client gets >5 reviews/week" | Agency pitches review management at moment of pain |
| **Post Expiration Alerts** | "Prevent ranking drops from stale content" | Agency retains clients by protecting their visibility |

**Agency Operations Impact:**
- **Zero engineering** — platform handles Google API quotas, OAuth refresh, rate limits, policy compliance
- **Authentic at scale** — merchant voice profiles captured during prospecting feed AI responses
- **Vertical authenticity** — category tone presets (Culinary, Medical, Professional, Retail)
- **Dispute handling** — 1-click routing to `DisputeIntakeService` for policy violations
- **Diagnostic → Live** — gallery handoff to live GBP media in one click
- **All gated by `gbp_management` capability module** — agencies resell via BSaaS catalog (agency-billed margin, or 20-30% rev-share on platform-billed)

**Why This Matters for Partners:**
> Agencies selling "GBP management" today either do it manually (doesn't scale) or use tools that only monitor (don't act). VisibleShelf is the only platform that **acts on Google's API directly** — posting, responding, uploading, optimizing — with authenticity safeguards built in. Agencies resell the outcome; we handle the complexity.

---

## Legal & Compliance Framework

### 8.1 Agency Agreement Structure
**Core Agreement Sections:**
1. **Relationship Definition** — Independent contractor, not employee/agent
2. **Merchant Ownership** — Merchants are agency's customers; platform is vendor
3. **Data Processing** — DPA covering merchant data, GDPR/CCPA compliance
4. **Intellectual Property** — Platform owns core IP; agency owns brand/merchant relationships
5. **Confidentiality** — Mutual NDA, merchant data protection
6. **Economics & Payments** — Billing mode per client (agency-billed wholesale vs platform-billed rev-share, §2.1), calculation, timing, audit rights, currency
7. **Term & Termination** — 12-month auto-renew, 60-day notice, data return
8. **Liability** — Cap at 12 months fees, mutual indemnification
9. **White-Label Addendum** — Separate exhibit for white-label partners

### 8.2 Merchant Authorization (Per AGENCY_PARTNERSHIP_SPEC.md)
- **Client Authorization Required:** Agencies must have explicit authorization from merchant before claiming listing, connecting POS/Google/Meta, or managing billing — enforced by the §9.5 consent handshake (`agency_client_authorizations` + `claim_activity` proof)
- **Merchant Ownership Preserved:** Merchant retains ownership of profile, catalog, flyers, branding, OAuth credentials; may request direct transfer or revoke agency access anytime (§9.5.2 revocation, §9.5.4 surfaces)
- **Compliance Responsibility:** Agencies responsible for client content, pricing, availability compliance with platform AUP and third-party terms (Google, Meta, Clover, Square)

### 8.3 Terms of Service Integration
**Platform ToS (§6 Authorized Agencies):**
- Agencies/representatives must have explicit merchant authorization
- Merchant retains ownership and may revoke access at any time
- Agencies comply with AUP and third-party terms
- Platform may suspend agency access for violations

---

## Technology Integration Points

### 9.1 Agency API (Future — Phase 2+)
**Planned Endpoints:**
- `GET /api/partner/merchants` — List all linked tenants
- `POST /api/partner/merchants` — Create/claim new merchant (drives §9.5 consent handshake)
- `PATCH /api/partner/merchants/{id}` — Update tier, features, settings (feature writes → §4.2)
- `GET /api/partner/analytics` — Aggregated performance metrics
- `POST /api/partner/webhooks` — Register for events (claim, upgrade, churn)

*Phase-1 consequence:* until these ship, client linking/consent and per-client feature grants run through existing admin routes — the partner portal's mutating actions are admin-assisted during pilot. Read views (roster, analytics) can ship earlier on `/api/organizations/*`.

### 9.2 SSO & Identity
- **Agency Portal:** SAML/OIDC SSO (Okta, Azure AD, Google Workspace) — rides the existing Auth0 stack (`@auth0/nextjs-auth0`); enterprise connections are net-new Auth0 config, not app code
- **Merchant Portal:** Agency-branded login (subdomain), delegated admin — see §3.1 domain scope note (host-based theming + Auth0 callback/cookie config required)
- **Platform Admin:** Platform team accesses via partner portal with audit trail

### 9.3 Billing & Payouts
- **Wholesale Invoice:** Monthly, net-30, detailed by merchant/tier — served from `partner_wholesale_ledger` (§9.4), not ad-hoc queries
- **Rev-Share Payout:** Monthly, net-30 after merchant payment clears — platform-billed clients only (§2.1)
- **Currency:** USD (multi-currency roadmap)
- **Tax:** Agency provides W-9/W-8BEN; platform issues 1099

**Ledger accrual must be specified, not assumed.** "Served from the ledger" presumes something *writes* it. Before Phase 2 billing goes live, define: the accrual trigger (monthly job, or on invoice generation), **proration** for mid-period link/unlink/tier change, cancellation handling, the pilot's $0-wholesale rule (§1.3 — a zero-`wholesale_cents` line with `metadata.pilot=true`, never a missing line, so the pilot is auditable — **D3**), and the reconciliation source for platform-billed clients (merchant payment clearing is the existing Stripe/subscription path — name which table is authoritative). `partner_wholesale_ledger` also overlaps `subscription_invoices` (per-tenant, `tier` + `amount_cents`) and `platform_fee_invoices`: **decide reuse vs. new** and write the answer here — two ledgers modeling money owed by the same org is a reconciliation hazard.

**Collection (decided — D1):** the ledger produces an invoice; collection is **out-of-band** (manual/Stripe invoice) for the pilot. No org-level Stripe subscription, no dunning. Revisit at >10 agencies. Rev-share payouts stay manual for the first cycle too (**D4**) — that cycle is what proves the accrual before any merchant card is charged.

### 9.4 Net-New Data Model (Required)

The "zero schema changes" claim applies only to the white-label *serving* path. The program layer needs these new objects:

| Object | Purpose | Key Fields |
|--------|---------|-----------|
| `partner_certifications` | LMS enrollment per agency user | `organization_id`, `user_id`, `status`, `enrolled_at`, `completed_at`, `certificate_id` |
| `partner_certification_modules` | Per-module progress | `certification_id`, `module_key`, `status`, `started_at`, `completed_at`, `time_spent_min` |
| `partner_certification_assessments` | Attempt log | `certification_id`, `attempt`, `score`, `passed` (80%), `answers_json` |
| `partner_wholesale_ledger` | Wholesale invoice line items (billing truth — tenant `metadata.retailPriceCents` is only a display cache) | `organization_id`, `tenant_id`, `period`, `package_key`, `wholesale_cents`, `status` |
| `partner_revshare_ledger` | Platform-billed accrual + payouts | `organization_id`, `tenant_id`, `period`, `retail_cents`, `share_pct`, `payout_cents`, `paid_at` |
| `agency_client_authorizations` | Consent-of-record (§9.5) | `organization_id`, `tenant_id`, `scope[]` (claim/pos/billing/gbp), `consented_at`, `consent_proof` (see §9.5.0), `revoked_at` |
| `review_queue` | Human-approval gate for generated comms | `item_type`, `payload_json`, `agent`, `status`, `reviewed_by`, `reviewed_at` |
| `ai_generation_log` | Every generation (audit + eval) | `prompt_version`, `input_hash`, `output`, `review_status`, `scores_json` |
| `partner_referrals` | Durable referral attribution beyond `?ref=` analytics | `organization_id`, `ref_code`, `tenant_id`, `attributed_at` |

New enum values: `organizations_list.metadata.type='agency'`, `metadata.agencyTier`, `tenant_feature_purchases.source='agency_grant'` (CHECK migration — live list is `bsaas, promo, addon, comp, tier_overage, admin_grant, bsaas_bundle, template`), `org_tab_co_marketing` / `org_tab_white_label` / `org_tab_certification` (§4.5 five-step chain).

**Migration ledger:** next free number is **405** (`404_intake_legal_acceptance_claim_activity.sql` is the current head). Suggested split: 405 feature-registry keys + grants, 406 `tfp_source_check` widen, 407 program tables (§9.4), 408 consent store (§9.5.0). Also note `tenant_template_applications.source` CHECK is `signup, claim, operator, subscription_activation, rung_selection` — an agency-initiated apply has **no `partner` value**; reuse `operator` or widen the constraint in the same migration.


### 9.5 Agency Client Linking & Consent-of-Record

§8.2 requires *explicit* merchant authorization before an agency claims a listing, connects POS/Google/Meta, or manages billing. That requirement needs a technical flow — this is it.

#### 9.5.0 Consent record store — where the proof lives

`agency_client_authorizations` **is** the consent-of-record table; `claim_activity` is a mirror, not the store. This matters because the migration-404 machinery does not fit every link:

- `directory_presence_seeds.claim_activity` is 1:1 with a **seed** (`tenant_id` unique) — a tenant created through signup, a POS import, or an admin create may have **no seed row at all**, so there is nothing to append to.
- `legal_acceptance` lives on `directory_presence_submission_verifications` / `_suggestions` — intake-shaped, not tenant-shaped.

So: `agency_client_authorizations` carries the canonical record (`consented_at`, `scope[]`, `consent_proof` = `{ kind: 'claim_activity' | 'intake_verification' | 'signed_form' | 'portal_acceptance', ref }`, plus the accepted legal-document versions). When a seed exists, **also** append `agency_authorization.accepted` to its `claim_activity` so the operator seed-detail view shows it for free — but never make the authorization depend on a seed. Same for revocation.

#### 9.5.1 Linking a client

```
Partner Portal → "Add Client"
  → find existing tenant OR claim new listing (agency-initiated)
  → set tenant.organization_id = agency org id
  → stamp tenant.metadata = { managedByAgency: true, agencyOrgId, packageKey,
      billingMode, retailPriceCents }   // display cache; billing truth = §9.4 ledger
  → record partner_referrals row (durable attribution — ?ref= is analytics only)
```

`POST /api/partner/merchants` (§9.1) performs the link. **Until it ships, the only paths that exist are:**

- `POST /api/organizations/:id/tenants` — `requirePlatformAdmin` (works on any tenant; this is the pilot's admin-assisted path).
- `POST /api/organizations/:id/tenants/self` — `requireOrgAdmin` **and** the caller must be OWNER/ADMIN of the tenant being added. An agency cannot use it for a client it does not already administer, which is exactly the consent property we want — do not relax it to "make the pilot easier".

Neither path writes consent, `metadata.billingMode`, or a ledger row. **Pilot ruling (D6):** admin-assisted linking is the pilot path, conditional on a signed per-client authorization inside the agency agreement — the platform is the one taking the action, so the paper is what satisfies §8.2/§9.5.2. The handshake below remains a **prerequisite to any self-serve mutating endpoint** (Phase 2), not to the pilot.

#### 9.5.2 Consent handshake

Agency-initiated claims reuse the consent *vocabulary* the claim workflow already has (`CLAIM_LEGAL_DOCUMENTS` versions + OTP/email verification), with the record landing per §9.5.0:

```
1. Agency triggers "Onboard client" → POST /api/partner/merchants creates a
   pending link (organization_id NOT yet set)
2. Platform emails merchant a consent link → merchant confirms via the same
   OTP/email-verification + Terms/Privacy acceptance used by the public
   intake forms (CLAIM_LEGAL_DOCUMENTS)
3. Acceptance → agency_client_authorizations row (canonical):
     { organization_id, tenant_id, scope[], consented_at,
       consent_proof: { kind, ref }, legal_versions }
   + claim_activity mirror when the tenant has a seed:
     { event: 'agency_authorization.accepted', actor: merchant_user,
       actorType: 'owner', details: { agencyOrgId, scope[] } }
4. Link activates: tenant.organization_id set; package template apply can run
5. Revocation (merchant, anytime): authorizations.revoked_at (+ claim_activity
   'agency_authorization.revoked' mirror) → org link cleared or
   retained-with-read-only per merchant's choice (direct transfer)
```

Scopes (`claim`, `pos`, `billing`, `gbp`) are per-authorization — an agency can be consented for claim + GBP without billing authority. Every mutating agency action (`/api/partner/*` writes, agency-initiated POS connect) checks an active `agency_client_authorizations` row covering the scope.

#### 9.5.3 Partner signup — `?package=partner_certified`

Net-new flow (franchised's "Talk to us" means **no self-serve org creation exists today**). Two traps to design around:

- The wizard maps `?package=` to a **tier** and falls back to `directory_presence` when `tierKey` is null (`apps/web/src/app/auth/signup/wizard/page.tsx`), so adding the key to `PUBLIC_PACKAGES` alone produces a plain merchant tenant.
- `POST /api/auth/onboarding` (Path A) creates **tenant only** and wraps the template apply in a `try/catch` that logs and continues. Org-scope apply *throws* without an org+hero — so today the failure is invisible.

Required:

1. `partner_certified` added to `PublicPackageKey` + `PUBLIC_PACKAGES` (tierKey: null — org-scope like `franchised`; CTA "Start free certification")
2. `?package=partner_certified` in the signup wizard branches to the org-creation path: creates `organizations_list` (`metadata.type='agency'`, `agencyTier='certified'`, `subscription_tier='organization'` per §2.1a) + hero tenant (`metadata.isHeroLocation`) + writes the §2.1a ceilings + applies **`get_agency`** — a net-new org-scope template (`meta.scope='organization'`, `tier.tier_key=null`, `shared/package-templates/get_agency/v1.json` + manifest pin + registry publication, per the `get_franchised` precedent). `get_agency` grants the portal surface: org tabs, `org_branding_control`, `storefront_domains_flexible`, team/commerce tabs, and the new `org_tab_*` keys (§4.5)
3. **Guard on Path A:** `POST /api/auth/onboarding` must refuse an org-scope `packageKey` (`meta.scope==='organization'`) with an explicit error rather than swallowing it — otherwise every future org-scope package silently degrades to a merchant signup
4. `PartnerContextService.resolve(orgId)` seeds the onboarding agent context
5. `partner_referrals`/`?ref=` attribution captured at signup


#### 9.5.4 Merchant-facing surfaces — shipped

- **"Managed by [Agency]" badge** — `ManagedByAgencyBadge` (public `GET /api/partner/managed-badge/:tenantId`, derived from agency-org membership; `tenants.metadata.managedByAgency` display cache stamped/cleared by `PartnerConsentService`). Mounted in the shared `StorefrontFooter` (storefront, both variants) and `PoweredByFooter` across all four `/directory/[slug]` listing layouts.
- **Direct-transfer path:** `/t/{id}/settings/agency` — merchant sees active authorizations + scopes and can revoke via `POST /api/partner/client/:tenantId/revoke-agency` (`requireTenantAdmin`; revokes across all orgs, clears the badge cache). Org unlinking itself remains an admin action until the full transfer flow ships.

### 9.6 Billing isolation — the member tenant must stop being platform-billable

Nothing in the codebase reads `billingMode` today (zero hits), `SubscriptionValidationService` is tenant-scoped and org-unaware, and `subscription_invoices` is per-tenant (`tier`, `amount_cents`, `status`, `paid_at`). Without an explicit rule, an agency-billed client gets invoiced and dunned by the platform **in addition to** the agency's invoice — the single worst failure mode in this program.

**Rule (enforce at one choke point, not per-feature):**

```
agency-billed  → tenant is excluded from platform subscription invoicing,
                 trial-expiry dunning, and tier-enforcement downgrade;
                 entitlement still resolves from tier + tfp as normal.
                 Wholesale accrues to partner_wholesale_ledger (§9.4).
platform-billed → unchanged platform billing; rev-share accrues to
                 partner_revshare_ledger.
```

The predicate is *(tenant is in an org with `metadata.type='agency'`)* **AND** *(`tenant.metadata.billingMode='agency_billed'`)*, **plus a per-tenant override** for platform-billed clients in the same org (D2). Implement it as a single `isPlatformBilled(tenant)` helper consulted by the invoice generator, the trial-expiry job, and the dunning path — a per-feature check will drift. **Platform-billed is locked off for the first pilot client until one full manual payout cycle closes (D4)**, then enabled per client through the same override.

**Do not invent a new `subscription_status` for member tenants.** Live values are `active | expired | cancelled | canceled`, and 35 call sites gate on `subscription_status === 'active'` — a `'managed'` status would silently strip entitlements. Leave the member tenant in its natural status (`'trial'` during a pilot, `'active'` once the agency's billing starts) and make the trial-expiry sweep **skip any row matched by `isPlatformBilled`**; `billingMode` stays the only billing discriminator. The **org** row is different: it carries `subscription_status='agency_comped'` (§2.1a) because nothing reads that column for entitlements. Backfill is trivial — production has **3 organizations, none typed** and zero agency-linked tenants today.

---

## Measurement & Success Metrics

### 10.1 Partner Program KPIs
| Metric | Target (Year 1) | Target (Year 2) |
|--------|-----------------|-----------------|
| **Certified Partners** | 50 | 150 |
| **Growth Partners** | 10 | 30 |
| **Strategic Partners** | 3 | 10 |
| **White-Label Partners** | 1 | 5 |
| **Partner-Sourced MRR** | 30% of new MRR | 40% of new MRR |
| **Partner-Activated Merchants** | 500 | 2,000 |
| **Partner Retention (12-mo)** | 85% | 90% |
| **Avg platform revenue per partner/mo** (wholesale billed + rev-share retained — not agency retail billings) | $500 | $1,200 |
| **Partner NPS** | >50 | >60 |

### 10.2 Agency Health Scorecard (Monthly)
| Dimension | Indicators | Weight |
|-----------|------------|--------|
| **Activation** | Clients onboarded, time-to-first-value, POS connect rate | 25% |
| **Growth** | MRR expansion, tier upgrades, add-on attach, multi-location | 25% |
| **Retention** | Merchant churn, downgrade rate, support tickets | 20% |
| **Engagement** | Portal logins, certification progress, event attendance, referrals | 15% |
| **Advocacy** | Case studies, referrals, co-marketing, beta participation | 15% |

---

## Risk Mitigation

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| **Agency churn** | Medium | High | Health scorecard monitoring, proactive intervention at 60-day stall |
| **Merchant confusion** (who owns relationship) | Medium | Medium | Clear branding, merchant-facing "managed by [Agency]" badge (§9.5.4), direct support path |
| **Platform dependency** (agency can't leave) | Low | High | Data export, merchant transfer process, no lock-in contracts |
| **Quality dilution** (bad agency actors) | Medium | High | Certification requirements, merchant NPS monitoring, suspension process |
| **Channel conflict** (platform direct-sells to agency merchants, or undercuts agency retail) | Medium | High | Deal registration, clear rules: agency owns relationship, platform doesn't poach; price-transparency rule (§4.1) — merchants always see public list, agencies sell outcomes + service at list-or-above |
| **Compliance violations** (agency misuses merchant data) | Low | Critical | DPA, audit rights, immediate suspension for violations, insurance requirement |

---

## Implementation Roadmap

### Phase 0: Unblockers (must land before Phase 1 code)
- [x] Resolve §2.1a decisions — locked 2026-12-13 as D1–D9 (§2.1b)
- [x] §4.5 key registration for `org_tab_co_marketing` / `org_tab_white_label` / `org_tab_certification` (migration 405 — applied local/stg/prd)
- [x] `tfp_source_check` widen for `agency_grant` (migration 406 — applied local/stg/prd)
- [x] `get_agency` org-scope template + manifest pin + registry publication — promoted 2026-12-15 (`sha256:6573c517…`), witness rows published on local/stg/prd; `resolveCurrent` serves approved v1 (module_config picks: 17 org_* keys + `storefront_domains_flexible`)
- [x] §9.6 billing-isolation predicate — `services/subscription/AgencyBillingIsolation.ts` (`isPlatformBilled` + `filterPlatformBilled`, fail-open) wired into `TrialManagementService` (trial-end charge, downgrade, all three sweep lists), `SubscriptionBillingService.chargePaymentMethod`, and the subscription-initiation routes (`/subscribe`, `/paypal/create-order`, `/paypal/create-billing-agreement` → 409). Manual invoices (`ManualBillingService`) deliberately unguarded — admin-intentional. Unit coverage: `agency-billing-isolation.test.ts` (13 cases)
- [x] `/partner` surface class (`tenant-scope`) + `/partner/app` auth gate (portal shell still open)
- [x] §9.5.3 partner signup — `partner_certified` `PublicPackageKey` (`audience:'partner'` + `MERCHANT_PACKAGES` filter on PackageSelector / CapabilityMatrixModal / contact picker), `POST /api/auth/onboarding/partner` → `PartnerProvisioningService` (org `organization`/`agency_comped` + Certified ceilings + `trial_organization` hero + `get_agency` apply + `partner_referrals`, migration 408), Path-A `org_scope_package` 409 guard, `PKG_TO_PUBLIC` wired in both maps. Coverage: `partner-provisioning.test.ts` (10 cases). `PartnerContextService.resolve(orgId)` shipped as the §AI-3.1 context-injection seam (identity, roster, consent coverage, pending invites; Phase-2 fields resolve null, never invented).

### Phase 0.5: Pre-pilot money correctness (D1/D3/D4)
- [x] `partner_wholesale_ledger` + monthly accrual + invoice render (manual collection) — migration 407; `PartnerLedgerService` + `partner-ledger-accrual` job (1st @ 00:10 UTC); render/mark endpoints at `POST|GET /api/admin/partner-billing/orgs/:orgId/invoice|payout/:period` (D1 render, D3 zero-value `metadata.pilot` lines, mid-period proration, accrued-only rewrite via `ON CONFLICT ... WHERE status='accrued'`)
- [ ] `partner_revshare_ledger` + first manual payout cycle (unlocks platform-billed per client) — ledger + accrual + render landed with the wholesale side; the *first payout* remains a manual ops event (D4 gate stands)
- [ ] White-label dashboard-domain **design** (D7 — no code until first LOI)
- [ ] **Repricing pass (D10)** — chain/org tier prices, §4.1 wholesale ladder, white-label $49/$5k, rev-share %s all carry working numbers; Partnerships signs the repricing decision before the first public pricing page or invoice

### Phase 1: Foundation (Months 1-2)
- [ ] Finalize Agency Agreement & DPA
- [~] Build Partner Portal v1 (roster, revenue, assets) — `/partner/app/*` shipped: `PartnerPortalShell` + overview/clients/client-features/billing/certification pages over `GET /api/partner/me` + scoped ledger renders; assets/co-marketing tabs remain Phase 2
- [x] Public `/partner/*` marketing surface — nine pages (`/partner`, pricing, certification, white-label, faq, getting-started, agreement, resources, case-studies) under `PartnerChrome`, Hallmark-stamped `vs-partner.css` (Terrazzo tokens, Ledge hero, wholesale-ledger signature); sloplint render pass clean on rendered routes (0 FAIL/REFLEX; WARNs waived in-stamp: SLA 46a, chrome 4th weight F19, residual 58/77 on stub pages)
- [x] §9.5.4 merchant-facing surfaces — public `GET /api/partner/managed-badge/:tenantId` (fail-closed) + `ManagedByAgencyBadge` in `StorefrontFooter` + all four `/directory/[slug]` layouts; merchant revoke path `POST /api/partner/client/:tenantId/revoke-agency` (`requireTenantAdmin`, `linkDisposition`) + `GET .../authorizations` + settings page `/t/{id}/settings/agency`; `managedByAgency` display-cache stamped on consent record/revoke. Org unlinking stays an admin action
- [~] Create Certification Program curriculum + LMS — **LMS machinery landed** (migration 416 `partner_certifications`, applied local/stg/prd + `PartnerCertificationService` with the §1.2 five-module curriculum, self-serve enroll/complete `enrolled→in_progress→completed`, admin `certify` mints `certificate_id` only from `completed` + routes `GET|POST /api/partner/certification[/enroll|/modules/:key/complete|/roster]` + `/api/admin/partner-certification/orgs/:orgId/enrollments[/:userId/certify]` + real Certification tab UI — enroll CTA, per-module progress, certified state). Coverage: `partner-certification.test.ts` (6 cases). **Curriculum content itself** (videos, deck, assessment rubric) remains a program item
- [ ] Develop Agency Pitch Deck & Battle Cards
- [ ] Launch Pilot Program (10 agencies)
- [ ] Establish Partner Success team (1 PM + 1 Enablement)
- [x] §9.5.0 consent store — `agency_client_authorizations` (migration 409) + `PartnerConsentService` + admin signed-form rail (`/api/admin/partner-consent`, D6)
- [x] §9.5.2 self-serve handshake — `agency_client_invitations` (migration 410, pending-link store; sha256 token, bcrypt OTP, 14d expiry) + `PartnerLinkService` + `POST /api/partner/merchants` (email→tenant resolve, `merchant_ambiguous`/`merchant_not_found`/`consent_exists`/`invite_pending` guards, ORG_ADMIN+ role gate) + invitations list/resend/cancel + public `/api/partner/consent/:token` (summary/send-otp/accept/decline). Accept forks proof: signed-in tenant admin → `portal_acceptance`, emailed OTP → `intake_verification`; both require `CLAIM_LEGAL_DOCUMENTS` versions. Activation per §9.5.1: org link + `{managedByAgency, billingMode, packageKey, retailPriceCents}` stamp + `partner_referrals` row. Web: `/partner/consent/[token]` merchant consent page + portal `PartnerInvitationsPanel`. Coverage: `partner-link.test.ts` (19 cases)

### Phase 2: Scale (Months 3-6)
- [x] §9.1 first mutating endpoints — `PartnerFeatureService` (§4.2 curated grant menu; `tenant_feature_purchases` `source='agency_grant'`, `status='cancelled'` revoke, reactivate-on-regrant over the `(tenant_id, feature_key)` unique key, grantor in `metadata`) + `GET /api/partner/:orgId/merchants`, `PATCH /:orgId/merchants/:tenantId`, `POST /:orgId/clients/:tenantId/features` — all gated on `PartnerConsentService.hasScope` + `requireOrgMember`/`requireAgencyOrg`. Web: manage-features checkbox grid on `/partner/app/clients/[id]/features` (multi-key features add-all/remove-all). Coverage: `partner-features.test.ts` (5 cases)
- [x] §9.5.1 agency-initiated claim — migration 411 (`directory_claim_tokens.agency_org_id`/`agency_scopes`) + `POST /api/partner/merchants/claims` (`PartnerLinkService.createClaimInvite`: mints a standard claim token via `inviteSeed`, stamps the agency annotation, binds an agency-supplied email when the seed has no owner contact, emails `/place/claim/:token`, mirrors `agency_authorization.claim_invited`) + `GET /merchants/claims` + `GET /seeds/search` (unclaimed published/invited seeds, org-unlinked tenants, no live agency token). `acceptClaim` reads the annotation post-claim → `activateFromClaim` writes the canonical authorization (`consent_proof {kind:'claim_activity', ref: tokenId}`) + §9.5.1 activation — non-fatal, never fails the claim. Scope fixed to `['claim']`: the claim page displays no scope grant, so pos/billing/gbp still require the §9.5.2 invite. Web: "Claim a listing" panel (seed search → send link → pending/claimed list). Coverage: `partner-link.test.ts` (29 cases)
- [x] §9.1 agency-initiated POS/GBP connect — `POST /api/partner/:orgId/clients/:tenantId/connect` (`provider: clover|google` → consent scope `pos`/`gbp` via `hasScope`) → `PartnerLinkService.initiateIntegrationConnect` issues the provider OAuth URL for the client tenant (Clover `already_connected` guard mirrors `integrations/clover.ts` incl. dead-token re-auth; Google issues unconditionally — multi-account is valid), optional owner-email delivery, `agency_authorization.<provider>_connect_initiated` mirror. The merchant still completes OAuth with their own credentials — the scope authorizes initiation, not the merchant's sign-in. Web: "Connections" panel on `/partner/app/clients/[id]/features` (scope-gated buttons, shareable link, email toggle). Coverage: `partner-link.test.ts` (35 cases)
- [x] §9.1 `GET /api/partner/analytics` — `PartnerAnalyticsService.resolve(orgId, period?)`: roster mix (status/tier/linked/pilot), consent coverage + per-scope counts, onboarding funnel (invites by status + claim tokens pending/converted), ledger revenue (wholesale period + lifetime cents, rev-share accrued + paid — read-only aggregates, §9.4 ledgers stay the truth), referral attribution counts. Membership-resolved like `/me`. Web: overview second stats strip (coverage %, in-flight onboarding, wholesale month + lifetime, rev-share accrued + paid). Coverage: `partner-analytics.test.ts` (2 cases)
- [x] §9.1 outbound webhooks — migration 412 (`partner_webhook_endpoints` + `partner_webhook_deliveries`) + `PartnerWebhookService` (register — https-only URL validation, event vocabulary `client.linked|client.claimed|client.consent_revoked|features.changed`, secret returned once plaintext, stored sha256 — list/remove/rotateSecret/listDeliveries, `publish` fan-out, `deliverDue` fetch POST with `X-VS-Signature`/`X-VS-Event`/`X-VS-Delivery` headers, exponential backoff, terminal fail after 5 attempts) + `scheduleJob` delivery worker (~60s poll). Routes `POST/GET/DELETE /api/partner/webhooks`, `POST /:id/rotate-secret`, `GET /:id/deliveries` — membership-resolved, INVITER_ROLES-gated mutations. Emit points (non-fatal `void`): `recordAuthorization`→`client.linked`, `revokeAuthorization`/`revokeForTenant`→`client.consent_revoked` (multi-org lookup), `activateFromClaim`→`client.claimed`, `setFeatures`→`features.changed`. Web: Integrations portal tab (endpoint registry, one-time secret display, per-endpoint delivery log). Coverage: `partner-webhooks.test.ts` (10 cases)
- [x] §2.1 program tabs — `PartnerProgramService` (`hasOrgTab` — active org_tab_* tfp on any member tenant, `org_flexible` deliberately excluded to match `resolveOrgOptions`; `getWhiteLabel`/`updateWhiteLabel` on `organizations_list.metadata.whiteLabel` with https/hex/email/domain validation; `listCoMarketing`/`createCoMarketingRequest`) + migration 413 `partner_comarketing_requests` (applied local/stg/prd) + routes `GET/PUT /api/partner/white-label`, `GET/POST /api/partner/co-marketing` (membership-resolved, INVITER_ROLES mutations, `white_label_not_enabled`/`co_marketing_not_enabled` 403s). Web: `/partner/app/white-label` (brand settings form + D7 dashboard-domain availability line + §3.3 terms card) and `/partner/app/co-marketing` (request form + status queue) as `tabGate`d nav items; `CapabilityResolutionService.ts` OrgTabKey union extended (was stale vs API). Coverage: `partner-program.test.ts` (6 cases)
- [ ] Certify 25+ agencies
- [ ] Launch Co-Marketing Program (joint webinars, case studies)
- [ ] Enable POS Vendor Co-Sell (Clover, Square, NRS)
- [x] Build Agency API v1 (roster, analytics, webhooks) — migration 414 `partner_api_keys` (sha256-hashed `vsa_` bearer credentials, 10-key cap, applied local/stg/prd) + `PartnerApiKeyService` (mint/list/revoke/resolve; plaintext once, `last_used_at` touch, agency-org check in the lookup) + `routes/agency-api.ts` mounted at `/api/v1/agency` (`requireAgencyKey` middleware — `Authorization: Bearer` or `X-Api-Key`): `GET /roster`, `GET /analytics?period=`, `GET|POST|DELETE /webhooks`, `GET /webhooks/:id/deliveries` — read + webhook-manage scope only; merchant provisioning stays session-auth. Portal management: `POST/GET/DELETE /api/partner/api-keys` (INVITER_ROLES-gated mutations) + API-keys panel on the Integrations tab. Coverage: `partner-api-keys.test.ts` (5 cases)
- [x] §AI-3.1 agent infrastructure — migration 415 (`ai_generation_log` + `review_queue`, applied local/stg/prd) + prompt registry `lib/ai/prompts/partner/` (versioned `<agent>/<name>@vN` templates seeded with the §1.1/§2.3 system prompts + pre-approved fallbacks) + `lib/ai/partner-vocabulary.ts` hard filter (agency-banned terms + §16.2 generic-SaaS tells, server-side port) + `PartnerAgentService.generate` (context bag = `PartnerContextService.resolve` + caller vars → render → provider call → vocabulary retry ≤3 → fallback → log → queue for human-gated agents; `review`/`listQueue`/`listGenerations`) + PM gate routes `/api/admin/partner-review/queue|queue/:id/decide|generations` (admin-auth). Coverage: `partner-agent.test.ts` (6 cases)
- [x] Three-dashboard nav + scoped UI surfaces — migration 417 `navigation_links` rows (applied local/stg/prd): `{admin}` "Partner Program" sidebar group → `/settings/admin/partner` cockpit page (five tabs — Agencies, AI Review, Co-Marketing, Certifications, Machine Surface — over new `GET /api/admin/partner-program/orgs|co-marketing|machine|certifications` + `PATCH /co-marketing/:id`, plus the existing partner-review/partner-certification decide endpoints); `{all}` "Partner Portal" sidebar link → `/partner/app` + matching tile on the `/settings` hub (migration 418 `metadata.requiredPartnerOrg` — gated on platform admin OR agency-org membership, resolved async via `usePartnerEligibility`/`GET /api/partner/me`); `{tenant}` "Agency" child under My Settings → `/t/{tenantId}/settings/agency` (gated via `metadata.requiredManagedByAgency` on `/api/partner/managed-badge/:tenantId`). Admin dashboard card added under Tenant & Organization Management. Organization dashboard awareness: `GET /organization/billing/counters` returns `isAgency`/`agencyTier` (org `metadata.type`/`agencyTier`) → `OrgDashboardHeader` agency badge + `OrgAgencyCard` overview strip; `OrgLocationTable` renders an Agency chip per `location.metadata.managedByAgency` (stamped by `PartnerConsentService`). Remaining API-only: pilot consent rail + billing ops (`/api/admin/partner-consent|partner-billing`)
- [ ] Achieve 15% partner-sourced MRR
- [ ] Hire Partner Manager #2, Partner Ops

### Phase 3: White-Label (Months 7-12)
- [ ] White-Label Architecture v1 (branding, domain, tiers)
- [ ] First White-Label Partner Go-Live
- [ ] White-Label Partner Onboarding Playbook
- [ ] 3+ White-Label Partners
- [ ] 30% Partner-Sourced MRR
- [ ] Partner Program Self-Service (automated certification, portal)

---

## Agency Structure as Chain/Organization Analog

The platform's existing **chain/organization architecture** provides the structural foundation for agencies. The *serving* path maps 1:1 onto the existing organization entity (no new tables); the *program* layer does not — §9.4 lists the net-new objects, and §4.5/§9.6 list the existing files that must change.

### Structural Mapping

| Chain/Org Concept | Agency Equivalent | Implementation Status |
|-------------------|-------------------|----------------------|
| `organizations_list` row | Agency entity | ✅ Exists |
| Member `tenants` (stores) | Agency's client merchants | ✅ Exists |
| Hero tenant (`metadata.isHeroLocation`) | Agency's own portal tenant (manages clients) | ✅ Exists |
| `organization_options` capability module | Agency management surface (roster, billing, assets) | ✅ Exists |
| Shared SKU ceiling (`maxTotalSKUs`) | Agency wholesale SKU pool | ✅ Exists |
| Per-location tier overrides | Per-client tier/package assignment | ✅ Exists |
| Propagation (`org_propagation_*` keys) | Bulk operations across clients (claim, connect, upgrade) | ✅ Exists |
| Org dashboard (`org_tab_*`, `org_panel_*`) | Agency partner portal | ✅ Exists |
| Org branding control (`org_branding_control`) | Agency white-label configuration | ✅ Exists |
| Org bot management (`org_bot_management`) | Agency-managed chatbot for clients | ✅ Exists |

### Capability Resolution (Reused)

Agency capabilities resolve exactly like chain capabilities — through the **same endpoint**, keyed by the agency's `organizations_list` id:

```typescript
// Chain resolution (existing)
GET /api/organizations/:orgId/effective-capabilities
→ org's tier bag (organizations_list.subscription_tier → organization_options)
  + hero tenant's org_* feature purchases

// Agency resolution (identical call, agency org id)
GET /api/organizations/:agencyOrgId/effective-capabilities
→ agency's tier bag + agency portal tenant's org_* purchases
```

**No new resolver logic needed** — `EffectiveCapabilityResolver` already handles org-scoped capability aggregation. **Resolver *edits* are needed, though:** `OrgOptionsResolver` hardcodes the gated-tab list, so a new `org_tab_*` key needs a branch there (and in `OrgTabKey`) or it resolves to nothing (§4.5 step 5). Per-client (member tenant) capability resolution is unchanged: each client's effective capabilities come from their own tier + their own `tenant_feature_purchases` — agency-granted features are just purchases with `source='agency_grant'` (§4.2).

### Package Mapping

The `get_franchised` package (org-scope, tier-null) is the **direct template for the agency portal package** (`get_agency`, §9.5.3 — net-new artifact):

| Franchised Package | Agency Package Equivalent |
|--------------------|---------------------------|
| `meta.scope: 'organization'` | `get_agency` is org-scoped |
| Applies to hero tenant | Applies to agency portal tenant |
| Grants full `organization_options` module | Grants full agency management surface |
| Per-location pricing | Per-client wholesale pricing (client packages reuse `get_nearby`/`get_seen`/`get_sales`/`get_scale` on member tenants) |
| Chain tiers (`chain_starter/professional/enterprise`) | Agency tiers (Certified/Growth/Strategic) — **program rungs in `metadata.agencyTier`; the capability bag is the `organization` tier (§2.1)** |

### Data Model Reuse

```prisma
// Existing organization model — zero column changes for agency
// (actual schema is snake_case — shown accurately)
model organizations_list {
  id                  String   @id
  name                String
  subscription_tier   String?  // 'organization' for agency orgs (§2.1a) — chain_* is a capability analogy, not the target
  max_locations       Int
  max_total_skus      Int
  subscription_status String?
  metadata            Json?    // { type: 'chain' | 'agency', agencyTier: 'certified' | 'growth' | 'strategic' }
}

model tenants {
  // ... existing fields
  organization_id     String?  // Links merchant to agency (or chain)
  metadata            Json?    // { managedByAgency: true, agencyOrgId, packageKey,
                               //   billingMode, retailPriceCents } — display cache; billing
                               //   truth lives in partner_wholesale_ledger (§9.4)
}
```

### Partner Portal = Org Dashboard

The agency **Partner Portal** (`/partner/app`) is a branded variant of the existing **Organization Dashboard**:

| Org Dashboard Feature | Partner Portal Equivalent |
|-----------------------|---------------------------|
| Tenant roster (`/t/{tenantId}/settings/organization/locations`) | Client roster (`/partner/app/clients`) |
| Per-location tier management | Per-client package/tier management |
| Propagation controls (content pushes) | Bulk actions + per-client feature grants (§4.2) |
| Consolidated analytics | Aggregated client performance |
| Branding control | White-label configuration |
| Billing overview | Wholesale invoice + payouts (§9.4 ledgers) |

### White-Label = Org Branding Control + Custom Domain

The existing `org_branding_control` + `storefront_domains_flexible` keys power white-label — **with the §3.1 scope caveat** (storefront domains are covered; platform-domain white-label is net-new). Both are **template-granted, not tier-granted** (no tier holds `org_branding_control`; only `professional`/`enterprise` hold `storefront_domains_flexible`):

- **Custom domain** → Agency CNAME to platform (`platform.agency.com`) — storefront domains via `storefront_domains_flexible`; whole-dashboard domain needs host-based theming + Auth0 config
- **Branding** → Logo, colors, email templates via `org_branding_control`
- **Merchant portal** → Agency-branded login at subdomain
- **OAuth** → Platform app (policy), but agency-branded consent screen

### Implementation Advantage

The agency *serving* path reuses the chain architecture — but "zero schema changes" is false for the program as a whole. Accurate split:

**Reused as-is (no changes):**
1. `organizations_list` entity (+ `metadata.type='agency'`/`agencyTier` — new metadata *values*, existing column)
2. `tenants.organization_id` foreign key
3. `organization_options` capability module + `resolveOrgOptions`
4. Hero tenant pattern (`metadata.isHeroLocation`) for the agency portal tenant
5. Org-scoped package template apply (`get_franchised` precedent)
6. Org dashboard shell + panels → `/partner/app` portal theming
7. `tenant_feature_purchases` grant path → per-client feature gates (§4.2)
8. `EffectiveCapabilityResolver` — org + tenant resolution unchanged

**Net-new (real work — see §9.4):**
1. LMS tables: certification enrollment, module progress, assessments, certificates
2. Partner economics: wholesale ledger, payout ledger, platform-billed rev-share accrual
3. Consent: `agency_client_authorizations` (§9.5)
4. AI agent infra: `review_queue`, `ai_generation_log`, `PartnerContextService` — **landed** (migration 415 + `PartnerAgentService` + prompt registry at `lib/ai/prompts/partner/` + `partner-vocabulary.ts` hard filter + `/api/admin/partner-review/*` gate; `PartnerContextService.resolve` from §9.5.3)
5. New capability keys: `org_tab_co_marketing`, `org_tab_white_label`, `org_tab_certification`, `source='agency_grant'` (five-step registration chain §4.5 + CHECK migration)
6. Partner signup: `partner_certified` `PublicPackageKey` + org-provisioning branch + net-new `get_agency` org-scope template (§9.5.3)
7. Platform-domain white-label: host-based theming + Auth0 config (§3.1 scope note)

The platform *engine* is already built; the *program layer* is not. Estimating effort as "portal theming + copy" would under-scope Phase 1 by the entire LMS + economics + consent surface.

---

## Public Partner Marketing Area (`/partner`)

Mirroring the `/features` public marketing area, a dedicated **public partner marketing area** at `/partner` serves as the top-of-funnel destination for agency prospects.

### 1. Purpose & Positioning

| Aspect | `/features` (Merchant) | `/partner` (Agency) |
|--------|------------------------|---------------------|
| **Audience** | Independent retailers, merchants | Marketing agencies, freelancers, POS resellers, vertical SaaS |
| **Core Promise** | "Your products on Google Maps" | "Turn your clients' flyers into Google Maps listings" |
| **Entry CTA** | "Claim free listing" | "Become a Certified Partner" |
| **Value Prop** | Direct merchant value | Agency revenue + client outcomes |

### 2. Page Structure (`/partner/page.tsx`)

```
Hero
├── Headline: "The Local Visibility Layer for Your Clients"
├── Subheadline: "Publish their flyers publicly. Sync their POS to Google Maps.
│   You set retail, we charge wholesale — keep the margin. Or take 20-30%
│   rev-share on clients we bill."
├── Primary CTA: "Start Partner Certification" → /auth/signup?package=partner_certified
└── Secondary CTA: "See How It Works" → #demo

Trust Bar
├── ⚠ ILLUSTRATIVE until real partners exist — "50+ agencies | 500+ client
│   locations | $2M+ partner revenue" is a *target-state* mock, not publishable
│   copy. Pre-launch options: omit the strip, or use verifiable platform facts
│   only (e.g. live directory/storefront counts). Hallmark rule: never invent
│   metrics, quotes, logos, or customer counts — the Voice Guide's "real
│   agencies only" rule applies here too.
├── Partner logos (permission-required; do not ship placeholders)
└── "Built on the same engine powering [verified platform proof]"

Three-Tier Value Stack
├── Tier 1: Certified Partner (Free to start)
│   ├── Wholesale ~40% below list — keep the margin (agency-billed)
│   ├── or 20% rev-share Year 1 (platform-billed)
│   ├── Partner portal access
│   ├── Co-branded assets
│   └── Certification included
├── Tier 2: Growth Partner
│   ├── 25% rev-share Year 1 (platform-billed)
│   ├── Dedicated partner manager
│   ├── Joint GTM planning
│   └── Co-marketing budget
└── Tier 3: Strategic Partner
    ├── 30% rev-share Year 1 (platform-billed)
    ├── White-label platform eligibility
    ├── Executive sponsor
    └── Revenue share on upsells

How It Works (3-Step Visual)
├── Step 1: "Certify" — Complete 9-hr certification (self-paced + live)
├── Step 2: "Onboard Clients" — Add client → merchant consent (§9.5) → Claim → Connect POS → Google live
└── Step 3: "Earn" — keep the margin (or 20-30% rev-share) + client retention

Client Outcomes (Proof)
├── ⚠ All case-study cards below are TEMPLATE SHELLS — the named agencies,
│   people, and numbers are illustrative stand-ins for layout only. A card
│   publishes only when backed by a real partner + written consent. Until
│   then this section renders the platform-evidence variant (real directory/
│   storefront/listing proof, per Hallmark material rules).
└── Verifiable metrics only: "15 min onboarding | 5-slot free start"

Platform Capabilities for Agencies
├── Multi-Client Dashboard (single view, bulk actions)
├── POS Sync (Clover, Square, NRS) — zero re-entry
├── Google SWIS + Merchant Center — live "in stock near me"
├── Storefront (PWA) + Deposit Checkout + BOPIS
├── Review Management + Social Cross-Posting
├── White-Label Ready (custom domain, branding, SSO)
└── Consolidated Billing + Rev-Share Payouts

Certification Preview
├── "9 hours to certified — free, self-paced"
├── Module 1: Platform Fundamentals (2hr)
├── Module 2: Client Onboarding Mastery (3hr)
├── Module 3: Agency Workflows (2hr)
├── Module 4: Sales & Positioning (2hr)
└── CTA: "Start Certification Free" → /auth/signup?package=partner_certified

FAQ Accordion
├── "Do my clients need to sign with you?" → No, they're your clients
├── "What's the catch on pricing?" → Wholesale $19–119/mo, you set retail
├── "Too technical?" → We have Done-For-You setup ($299) + Managed+ ($99/mo)
├── "We already use Yext/Birdeye" → Different layer: live POS inventory on Maps
└── "Can we white-label?" → Yes, at Strategic tier (25+ clients)

Footer CTA Band
├── "Ready to add local visibility to your agency stack?"
├── Primary: "Start Free Certification"
├── Secondary: "Book Partner Demo"
└── Tertiary: "Read Partner Agreement"
```

### 3. Supporting Pages

| Page | Purpose | Template |
|------|---------|----------|
| `/partner` | Main landing (above) | Hero + Tier Stack + Proof + FAQ |
| `/partner/certification` | Certification curriculum detail | Module breakdown + enrollment |
| `/partner/pricing` | Wholesale pricing table | Per-package wholesale vs suggested retail |
| `/partner/white-label` | White-label program detail | Architecture, terms, eligibility |
| `/partner/case-studies` | Deep-dive case studies | Merchant outcomes + agency revenue |
| `/partner/resources` | Asset library (gated) | Pitch decks, battle cards, email templates |
| `/partner/faq` | Expanded FAQ | Searchable, categorized |
| `/partner/agreement` | Partner agreement preview | PDF download + key terms summary |

### 4. Component Reuse (from `/features`)

| `/features` Component | `/partner` Reuse |
|----------------------|------------------|
| `PackageSelector` | `PartnerTierSelector` (Certified/Growth/Strategic) |
| `AddOnsStrip` | `PartnerAddOnsStrip` (White-label, API, Co-marketing) |
| `MerchantProofStrip` | `PartnerProofStrip` (Agency case studies + revenue metrics) |
| `CapabilityMatrixModal` | `PartnerCapabilityModal` (Feature comparison by tier) |
| `ServiceLayerStrip` | `PartnerServiceStrip` (Onboarding, Billing, Support, Tech) |
| `TrialTermsCard` | `CertificationTermsCard` (Free, 9hr, certificate) |
| `GettingStarted` page | `/partner/getting-started` (Certify → Onboard → Earn) |

### 5. Navigation & Discovery

**Public Nav (Header/Footer):**
- Header: Add "For Partners" link → `/partner`
- Footer: "Agency Partnerships" column with links to `/partner`, `/partner/certification`, `/partner/pricing`

**Cross-Links:**
- `/features` → "Agency? See partner program" → `/partner`
- `/partner` → "Merchant? See platform features" → `/features`
- `/contact` (Partnerships category) → pre-fills `/partner` interest
- `/auth/signup?package=partner_certified` → partner-certified onboarding flow

### 6. Onboarding Flow (Partner-Specific)

```
/auth/signup?package=partner_certified
  → Phase 1: Agency profile (size, verticals, tech stack)
  → Phase 2: Certification enrollment (auto-enrolled)
  → Phase 3: Pilot client selection (3-5 clients)
  → Phase 4: Partner portal access provisioned
  → Phase 5: Dedicated Slack channel + Partner Manager intro
```

### 7. Technical Implementation

**New Files:**
```
# Public marketing area (Hallmark page scope)
apps/web/src/app/partner/page.tsx                          (server shell)
apps/web/src/app/partner/PartnerPageClient.tsx             (interactive body)
apps/web/src/app/partner/certification/page.tsx
apps/web/src/app/partner/pricing/page.tsx
apps/web/src/app/partner/white-label/page.tsx
apps/web/src/app/partner/case-studies/page.tsx
apps/web/src/app/partner/resources/page.tsx
apps/web/src/app/partner/faq/page.tsx
apps/web/src/app/partner/agreement/page.tsx
apps/web/src/app/partner/getting-started/page.tsx
apps/web/src/lib/tiers/partner-pricing.ts                  (PARTNER_PUBLIC_PRICING — derived, §4.1)

# Authenticated portal (Hallmark APP scope — themed org-dashboard variant)
apps/web/src/app/partner/app/page.tsx                      (portal home)
apps/web/src/app/partner/app/clients/page.tsx              (roster — OrgLocationsClient pattern)
apps/web/src/app/partner/app/clients/[id]/features/page.tsx (feature grants → §4.2)
apps/web/src/app/partner/app/analytics/page.tsx
apps/web/src/app/partner/app/branding/page.tsx
apps/web/src/app/partner/app/billing/page.tsx              (wholesale invoice + payouts — §9.4 ledger)
apps/web/src/app/partner/app/certification/page.tsx        (LMS progress — §9.4)

# Shared components
apps/web/src/components/partner/PartnerTierSelector.tsx
apps/web/src/components/partner/PartnerProofStrip.tsx
apps/web/src/components/partner/PartnerServiceStrip.tsx
apps/web/src/components/partner/CertificationTermsCard.tsx
apps/web/src/components/partner/PartnerAddonsStrip.tsx          (pattern: components/AddonsStrip.tsx)
apps/web/src/components/partner/PartnerCapabilityModal.tsx

# Existing files that MUST change (not net-new — easy to miss)
apps/web/src/lib/storefront-routing.ts                     (SURFACE_ROOTS['/partner'])
apps/web/src/proxy.ts                                      (auth gate for /partner/app)
apps/api/src/services/resolvers/types.ts                   (OrgTabKey union — §4.5)
apps/api/src/services/resolvers/OrgOptionsResolver.ts      (gated-tab branches — §4.5)
apps/api/src/routes/onboarding.ts                          (org-scope package guard — §9.5.3)
apps/api/src/services/TemplateValidationService.ts         (PKG_TO_PUBLIC — §7, route wiring)
apps/api/src/services/__tests__/package-templates.smoke.test.ts (second PKG_TO_PUBLIC copy)
```

**Route, middleware and shell wiring (the part "new files" hides)**

`/partner` is a **new root segment**, and the platform's routing rules are root-segment based — three existing files decide whether the area is reachable at all:

| Concern | Reality | Required change |
|---------|---------|-----------------|
| Surface class | `SURFACE_ROOTS` in `apps/web/src/lib/storefront-routing.ts` is "THE inventory: adding a public route means adding it here". `/partner` is absent → unknown root, not reachable on a tenant host. | Add `'/partner': 'tenant-scope'` (**not `'public'`**). Classification is by *first segment only*, so `/partner` (public) and `/partner/app` (auth) share one class — and serving `/partner/app` under a tenant domain would put an Auth0-gated portal on a host with no session cookie. `tenant-scope` 404s the whole root on tenant hosts and emits links platform-absolute; marketing pages lose tenant-host rendering, which is correct for a platform marketing area. |
| Auth | `proxy.ts` gates only `/admin` and `/settings/admin`. `/settings/organization` has no proxy gate. | Add a `/partner/app` session gate in `proxy.ts` (redirect to `/auth/login?returnTo=`), or enforce in `partner/app/layout.tsx` server-side. Pick one and say which. |
| Shell | `AppShell` + `PlatformSettingsProvider` come from `app/(platform)/layout.tsx`. `app/partner/app/*` sits **outside** that group and would render bare. | Either place the portal under `app/(platform)/partner/app/*` (route groups do not change URLs) or give `app/partner/app/layout.tsx` its own shell mount. |

**Public/portal copy boundary:** because the surface table cannot split the segment, the public pages must not depend on being served under tenant DNS. Emit all `/partner` links platform-absolute (the class origin is already `platform`), and remember the root is `tenant-scope`, so `/partner` 404s under tenant DNS by design.

**Template validation plumbing:** `get_agency` is authored as a draft (`shared/package-templates/get_agency/v1.json`, manifest pin `PENDING`). The `PKG_TO_PUBLIC` rows in **both** maps (`TemplateValidationService.ts` S9 and `package-templates.smoke.test.ts`) are added **when `partner_certified` becomes a `PUBLIC_PACKAGES` key** — not before. Until then S9 skips cleanly (no public row → slot/matrix checks return early), which is the intended state, not a silent failure. Do not add `partner_certified` to `PUBLIC_PACKAGES` early: `PackageSelector`, `CapabilityMatrixModal` and `ContactPageClient` render that array wholesale, so an agency card would leak onto `/features` and the merchant pricing matrix.


**Hallmark compliance (required for all new pages):**
- Public `/partner/*` pages: **Hallmark page scope**, Terrazzo (off-white) direction — Syne display, Onest body, JetBrains Mono for numbers, square ruled surfaces, hard offsets, rust accent. Per page before merge: `node ~/.agents/skills/hallmark/scripts/sloplint.mjs <target-files> --genre modern-minimal --render --before --url http://localhost:3000/<route>` (this is the repo's invocation — there is no `sloplint` binary on PATH); fix every FAIL, fix or waive every REFLEX.
- Portal `/partner/app/*`: **Hallmark app scope** — tables before cards, 32–40px controls / 44px hit targets, skeleton/empty/error states, no hero or brochure layout.
- **No invented material:** no fabricated metrics, partner logos, quotes, testimonials, or client counts anywhere. Proof slots render platform evidence or stay empty until real partner data exists (§2 Trust Bar note).
- **Copy rule:** prices from `PARTNER_PUBLIC_PRICING` (computed from `TIER_PRICING`/`ADDON_PRICING`), never literals — `no-hardcoded-tier-prices` test pattern applies. **The guard only matches `$NN/mo`-shaped literals** (`/\$\d{2,5}\s*\/\s*mo/`), so the §Draft Copy strings must be templated *by hand*: ranges like `$29–69/mo` and prose like `$19–119/mo` will pass the test while still being hand-typed prices. Treat the regex as a floor, not the rule.
- Handoff per the platform Hallmark workflow: files changed, wiring/copy preserved, gate counts, screenshots.

**Reused Infrastructure:**
- `PUBLIC_PRICING`/`PUBLIC_PACKAGES` constants → new `PARTNER_PUBLIC_PRICING` (derived wholesale prices — does not exist yet)
- `MerchantProof` TS interface (typed prop, **not** a CMS collection) → `PartnerProof` type + data source (net-new; static seed until real partners)
- `PackageSelector` pattern (the actual component name — `ThreePackageSelector` does not exist) → `PartnerTierSelector`
- Signup `?package=` param → new `partner_certified` package key (net-new: `PublicPackageKey` union + org-creation branch — §9.5.3)
- `TrackedLink`/`eventParams` + `BehaviorTrackingSingleton` → §9 analytics events
- `banned-phrases.ts` + `pnpm test:banned-phrases` → extend patterns for agency vocabulary (§Voice Guide §9)
- `settings/organization` org-dashboard shell → `/partner/app` portal theming

### 8. SEO & Content Strategy

**Target Keywords:**
- "agency partner program local SEO"
- "white label local SEO platform"
- "Google Business Profile reseller program"
- "marketing agency recurring revenue"
- "POS reseller partner program"

**Content Assets (Phase 1):**
- Case-study shell + intake template (real case studies publish only after real partners exist — see §2 Trust Bar note)
- Certification curriculum (public syllabus)
- Partner agreement (plain-language summary)
- Wholesale pricing calculator
- Comparison: "Yext/Birdeye vs VisibleShelf for Agencies"

### 9. Analytics & Events

**Events** (wired through `TrackedLink`/`eventParams` + `BehaviorTrackingSingleton`, same as `/features`):
- `partner_page_view` (page, section)
- `partner_cta_click` (cta_type, tier)
- `partner_certification_start` (source)
- `partner_demo_request` (tier_interest)
- `partner_agreement_download` (version)

**Attribution:**
- `utm_source=partner_landing` on all outbound links
- `?ref=partner_landing` on signup (analytics attribution only — see §9.5: durable agency→client attribution is `tenant.organization_id`, not a URL param)
- First-touch = partner landing; Last-touch = certification enrollment

---

## Partner Voice Guide

*Adaptation of the Merchant Voice Guide (`MERCHANT_VOICE_GUIDE.md`) for agency-facing surfaces. Core voice dimensions (§3 of Merchant Voice Guide) hold — what changes is vocabulary, mental model, and proof points.*

### 1. The Agency Mental Model

| Trait | Implication for Copy |
|-------|---------------------|
| **Time-poor, managing multiple clients** | Every word earns its keep. Lead with revenue impact. |
| **Skeptical of "partner programs"** | They've joined programs that were just referral links. Prove operational substance. |
| **Expert in marketing/local SEO, not platform ops** | Use their vocabulary: "client roster," "retainer," "MRR," "churn," "upsell." Avoid ours: "tenant," "org propagation," "capability keys." |
| **Risk-averse on platform dependency** | They need to own the client relationship. Emphasize: "Merchants are your clients. You bill them. You control the relationship." |
| **Revenue-focused** | "20-30% recurring revenue" > "recurring commissions." Show the math. |
| **Proud of their client outcomes** | Respect the work. "Your clients get found" not "our platform drives traffic." |

### 2. Voice Dimensions (Agency Adaptation)

| Dimension | Setting | In Practice |
|-----------|---------|-------------|
| **Formality** | Professional, peer-to-peer | "You earn 20% recurring on every client" — not "Our partner program facilitates revenue sharing arrangements" |
| **Warmth** | Respectful, not chummy | "Certification takes 9 hours. Free." — not "Hey partner! Ready to crush it? 🚀" |
| **Directness** | High | "Wholesale: $19–119/mo. You set retail." — not "Competitive wholesale pricing with flexible retail margins" |
| **Authority** | Quiet confidence | The tier ladder speaks: Certified → Growth → Strategic. No need to oversell. |
| **Helpfulness** | Action-oriented | Every sentence answers "what do I do next?" or "what does this do for my revenue?" |
| **Humility** | We earn trust daily | "Your clients' inventory syncs to Google Maps automatically" — not "Our best-in-class POS integration engine powers seamless synchronization" |

### 3. Vocabulary Rules (Agency Adaptation)

#### Use These (Agency Language)

| Concept | Our Word | Why |
|---------|----------|-----|
| Free entry tier | **Certified Partner** | Named tier, not "free tier" |
| Mid tier | **Growth Partner** | What it unlocks: growth tools |
| Top tier | **Strategic Partner** | What it enables: strategic benefits (white-label) |
| Recurring revenue share | **20-30% recurring revenue (platform-billed)** | Outcome, not "commission" — and only for clients *we* bill |
| Agency-billed margin | **Keep the margin — retail minus wholesale** | The default mode; "your margin," not "rev share" |
| Wholesale cost | **$19–119/mo per client** | Concrete, per-client |
| Client onboarding | **Claim → Connect → Live** | Their mental model (15 min/client) |
| POS integration | **Works with their register (Clover/Square/NRS)** | Concrete |
| Google Maps listings | **Google Maps "in stock near me"** | What clients actually get |
| Multi-client dashboard | **Single view of all clients** | Tangible |
| White-label | **Your brand, your domain, your clients** | Outcome, not feature |
| Certification | **9 hours, free, certificate** | The promise |
| Trial | **Free pilot (3 clients, 90 days)** | What actually happens |

#### Avoid These (Vendor/Platform Speak)

| Banned / Discouraged | Replace With |
|---------------------|--------------|
| "Unlock" | "Get" / "Add" / "Enable" |
| "Seamless" / "Seamlessly" | (Cut — show the flow instead) |
| "Empower your agency" | "Your agency earns more per client" |
| "Partner ecosystem" | "Partner program" |
| "White-label solution" | "Your brand on our platform" |
| "API-first" / "Headless" / "Composable" | (Internal only — agency portal has API) |
| "Digital presence for your clients" | "Your clients get found on Google Maps" |
| "Onboarding your clients" | "Setting up your clients (15 min each)" |
| "We provide the infrastructure" | "We handle the tech; you own the relationship" |
| "Best-in-class partner program" | (Cut — prove it with case studies) |
| "Game-changing for agencies" | (Cut — embarrassing) |

### 4. Sentence-Level Patterns (Agency)

#### Lead with Agency Revenue Outcome

| Weak | Strong |
|------|--------|
| "Our partner program provides recurring revenue..." | "You keep the margin on every client you onboard — or earn 20-30% rev-share on clients we bill." |
| "The Certified tier includes partner portal access..." | "Certified gets you the partner portal, co-branded assets, and wholesale ~40% below list — free to start." |
| "We offer white-label at the Strategic tier..." | "Strategic unlocks white-label: your brand, your domain, your pricing." |

#### Use "You" More Than "We"

| Weak | Strong |
|------|--------|
| "We give you 20% revenue share." | "You keep the margin — or earn 20% rev-share on clients we bill." |
| "Our platform handles the tech for your clients." | "Your clients' inventory syncs automatically — you don't manage the tech." |
| "We handle billing and payouts." | "You bill your clients retail. We invoice you wholesale. Net-30 both ways." |

#### Make Pricing Concrete

| Weak | Strong |
|------|--------|
| "Competitive wholesale pricing" | "Wholesale: $19/mo (Get Nearby), $29/mo (Get Seen), $89/mo (Get Sales). You set retail." |
| "Custom enterprise pricing" | "25+ clients? Strategic tier — white-label + 30% platform-billed rev-share + executive sponsor." |

#### Frame Limits Honestly

| Weak | Strong |
|------|--------|
| "Unlimited clients*" | "No client caps at any tier. Strategic adds white-label." |
| "Full platform access" | "Certified: full portal + all client features. Growth: +co-marketing + dedicated PM. Strategic: +white-label + API." |

### 5. Surface-Specific Guidance (Partner)

#### Public Partner Landing (`/partner`)
- **Headlines:** Revenue outcome + proof. "Keep the margin — or earn 20-30% rev-share — on every client." Not "Join our partner ecosystem."
- **Bullets:** Capability → agency benefit. "Multi-client dashboard → onboard clients in 15 min each, bulk upgrade in one click."
- **CTAs:** Action + low friction. "Start free certification (9 hrs)" / "Book partner demo"
- **Proof:** Real agencies only. Name, client count, MRR added, client outcome. Disclosure on incentivized.

#### Certification Pages (`/partner/certification`)
- **Step labels:** What the agency does. "Module 1: Platform Fundamentals (2 hr)" → "Module 2: Client Onboarding Mastery (3 hr)"
- **Module cards:** Time + outcome. "3 hrs → you can onboard any client: claim, connect POS, Google live."
- **Enrollment terms:** One sentence. "Free. Self-paced + live office hours. Certificate on completion."
- **Microcopy:** Reassurance. "No platform experience needed. Built for marketers, not engineers."

#### Partner Portal (`/partner/app` — authenticated)
- **Page titles:** Agency task. "Your Clients" not "Tenant Management"
- **Empty states:** What to do + why. "Add your first client — they get 5 free products, you keep the margin."
- **Upgrade prompts:** Contextual + specific. "You have 10 clients on Certified. Growth adds dedicated PM + co-marketing budget. 25% platform-billed rev-share."
- **Error messages:** What happened + what to do. "Couldn't sync client's Clover. Check their connection in Clients → [Name] → Integrations."

#### Partner Emails (Newsletters, Nurture, Announcements)
- **Subject lines:** Clear + agency-relevant. "Your partner payout: $2,400" / "New: Co-marketing budget for Growth partners"
- **Body:** Lead with the transaction/outcome. "You earned $2,400 this month from 12 clients." Then: what's new, how to act.
- **Certification reminders:** "Module 2 waiting — Client Onboarding Mastery. 3 hrs → onboard any client in 15 min."

#### Sales / Partner BD Surfaces (Pitch decks, partner calls, executive reviews)
- **Separate register:** ARPU, NRR, CAC, pilot program, volume discount, dedicated CSM, custom SLA, partner co-sell, revenue share, wholesale discount.
- **Do not bleed** into public partner marketing voice. Public never sees these terms.

### 6. Partner Tier Copy Patterns (The Ladder)

| Tier | One-Liner | 3 Bullets | Upgrade Hook |
|------|-----------|-----------|--------------|
| **Certified** | Free to start. Wholesale ~40% below list — keep the margin. | • Partner portal + co-branded assets<br>• Full client feature set (Get Found → Get Sales)<br>• 9-hr free certification included | "10+ clients? Growth adds dedicated PM + 25% platform-billed rev-share." |
| **Growth** | Dedicated support. 25% platform-billed rev-share. | • Everything in Certified<br>• Dedicated Partner Manager + joint GTM<br>• Co-marketing budget ($1k/qtr) | "25+ clients? Strategic unlocks white-label + 30% rev-share." |
| **Strategic** | White-label ready. 30% platform-billed rev-share. | • Everything in Growth<br>• White-label platform (your brand, your domain)<br>• Executive sponsor + API access | "50+ clients? Talk to us — custom volume terms." |

**GBP Management Add-On (All Tiers):**
> "Automated review responses + Google Posts scheduler + Media upload + Q&A management + Hours sync — all via direct Google API. Resell via BSaaS catalog — your margin when you bill, or 20-30% rev-share when we bill."

### 7. Channel Adaptations (Partner)

| Channel | Length | Structure | Voice Shift |
|---------|--------|-----------|-------------|
| **LinkedIn (Partner Announcements)** | 150-300 chars | Hook → agency proof → CTA | Professional peer; "agency" not "you" |
| **Partner Newsletter** | 300-500 words | One insight + one action + one metric | Direct; "You earned X" / "New: Y" |
| **Partner Portal In-App** | 90-140 chars | [Context] [Benefit] [CTA] | Actionable; "3 clients ready for upgrade → +$30/mo margin" |
| **Joint Webinar / Co-Marketing** | Case study format | "How [Agency] added $X MRR with Y clients" | Case study; merchant outcome + agency revenue |

### 8. Co-Marketing Rules (POS, Agency, Vertical SaaS)

| Scenario | Voice Adjustment |
|----------|------------------|
| **POS co-branded landing (Clover/Square)** | Lead with "Works with [Clover/Square]" — their brand first, ours second. Agency audience: "Your Clover merchants need Google Maps visibility." |
| **Agency partner portal** | More technical — "API," "webhook," "white-label," "SSO" acceptable here only |
| **Vertical SaaS embed** | "Local visibility inside [Platform]" — their product first. Agency equivalent: "Add local visibility to your agency stack." |
| **Joint webinar** | "How [Agency] added $4,200/mo MRR with 12 clients" — case study format, dual outcome |

**Rule:** Partner surfaces may use *their* vocabulary for *their* concepts. We don't translate "POS" to "register" on a Clover page. But **our** tier names, prices, and claims stay governed by this guide.

### 9. Generated / AI-Assisted Partner Communications

| Guardrail | Implementation |
|-----------|----------------|
| **Vocabulary lock** | Prompt includes §3 Use/Avoid tables as few-shot examples |
| **Banned phrases** | Post-generation filter runs `banned-phrases.ts` patterns — reject + regenerate on hit |
| **Price/tier accuracy** | Prompt injects current `PARTNER_PUBLIC_PRICING` + tier features as context |
| **Agency name / client count** | Variable injection — never "valued partner" or "dear agency" |
| **Tone check** | Output scored on §2 dimensions — <0.8 threshold = regenerate |
| **Human review gate** | **All generated partner comms require human approval before send** |
| **Fallback** | If generation fails validation 3× → template fallback (pre-approved human copy) |

**Prompt Template (Reference):**
```
You are Visible Shelf writing to [agency_name] ([client_count] clients, [tier] tier).
Voice: Professional, direct, humble. Agency vocabulary only (§3).
Tier: [current_tier]. Rev share: [current_rev_share]. Wholesale: [current_wholesale].
Task: [specific_task — e.g., "monthly payout email"].
Constraints: ≤[char_limit] chars. One CTA: [specific_action]. No banned phrases.
Context: [relevant_agency_state — e.g., "12 active clients, 3 on trial, $2,400 MRR"].
Output: Subject line + body. No preamble.
```

### 10. Decision Checklist (For PR Reviews — Partner Copy)

Before merging partner-facing copy changes, the author confirms:

- [ ] No banned phrases (§3) — run `pnpm test:banned-phrases`
- [ ] Agency vocabulary used (§3) — no "tenant," "provisioning," "empower," "ecosystem"
- [ ] Leads with agency revenue outcome (§4) — not "We provide..."
- [ ] Prices concrete (§4) — no "competitive wholesale," no hidden fees
- [ ] Limits honest (§4) — specific numbers, clear fallback
- [ ] Surface-appropriate (§5) — public landing vs. portal vs. email vs. sales
- [ ] Tier copy matches ladder table (§6) — if tier changes, update here too
- [ ] One source of truth — pricing from `PARTNER_PUBLIC_PRICING`, features from `PARTNER_PUBLIC_FEATURES`

---

**End of Partner Voice Guide**

*This section adapts the Merchant Voice Guide for agency audiences. When in doubt, choose the phrasing that sounds like a successful agency owner talking to another agency owner over coffee — not a vendor pitching a partner program.*

---

## Draft Copy: Public Partner Marketing Area (`/partner`)

*All copy below is **draft** — subject to patch by implementation team. Voice governed by Partner Voice Guide (§ above). Pricing from `PARTNER_PUBLIC_PRICING` constants.*

---

### 1. `/partner` — Main Landing Page

#### Hero
**Headline:** The local visibility layer for your clients  
**Subheadline:** Publish their flyers publicly. Sync their POS inventory to Google Maps. You set retail — keep the margin (or take 20–30% rev-share on clients we bill).  
**Primary CTA:** Start free certification (9 hours) → `/auth/signup?package=partner_certified`  
**Secondary CTA:** Book partner demo → `#demo`

#### Trust Bar
> ⚠ ILLUSTRATIVE — replace with verified platform proof before launch.  
> ~~50+ agencies • 500+ client locations • $2M+ partner revenue~~ (target-state mock)  
> Pre-launch variant: live platform evidence only (directory/storefront counts that already exist — no invented partner numbers).

#### Three-Tier Value Stack

**Certified Partner — Free to start**  
*Wholesale ~40% below list — keep the margin • Full partner portal • Co-branded assets • 9-hr certification included*  
[Get Certified Free]

**Growth Partner**  
*25% platform-billed rev-share • Dedicated partner manager • Joint GTM planning • $1k/qtr co-marketing budget*  
[Apply for Growth]

**Strategic Partner**  
*30% platform-billed rev-share • White-label platform (your brand, your domain) • Executive sponsor • API access*  
[Talk to Us]

#### How It Works (3 Steps)

**Step 1: Certify**  
Complete 9-hour certification (self-paced + live office hours). Free. Certificate on completion.

**Step 2: Onboard Clients**  
Claim their listing → Connect their POS (Clover/Square/NRS) → Live on Google Maps. 15 minutes per client.

**Step 3: Earn**  
You bill retail, we invoice wholesale — keep the margin. Or platform-billed: we bill at list, you get 20–30% rev-share. Net-30 either way.

#### Client Outcomes (Proof)

*⚠ TEMPLATE SHELL — illustrative rows below show the intended layout. Publish only with a real partner + written consent; pre-launch this section renders platform evidence (real listings/storefronts) instead.*

| Agency | Clients Added | MRR Added | Client Outcome |
|--------|--------------|-----------|----------------|
| *[illustrative] Main Street Digital* | 12 | $4,200/mo | 40% more foot traffic via Google Maps |
| *[illustrative] Local SEO Pros* | 8 | $2,800/mo | 90% client retention vs 60% industry avg |
| *[illustrative] Neighborhood Marketing* | 15 | $5,100/mo | Clients get 5 free products + storefront |

> Verifiable mechanics only: "15 min onboarding • 5-slot free start • Zero double-entry"

#### Platform Capabilities for Agencies

- **Multi-client dashboard** — Single view, bulk actions, health scoring
- **POS Sync (Clover, Square, NRS)** — Zero re-entry, live inventory
- **Google SWIS + Merchant Center** — Live "in stock near me" on Maps
- **Storefront (PWA) + Deposit Checkout + BOPIS** — Full commerce
- **Automated Review Management** — Variable-timed AI responses via direct Google API integration; full GBP review inbox, sentiment analysis, dispute routing
- **Full Google Profile Management** — Posts (offers/events/what's new), media (photos/videos), Q&A, hours/holiday sync — all via direct Google Business Profile API
- **Social Cross-Posting** — Meta cross-posting from single dashboard
- **White-Label Ready** — Custom domain, branding, SSO
- **Consolidated Billing + Rev-Share Payouts** — You bill clients, we pay you

**Google API Integration — Why Agencies Choose Us:**
> "We handle the Google API complexity (quotas, OAuth, rate limits, token refresh). You get: variable-timed review responses that pass authenticity checks, scheduled posts with coupon tracking, media upload across 13 categories, Q&A management, holiday hours sync — all from one dashboard. Your clients get full GBP management; you get recurring revenue without the engineering."

**Key Differentiator — What Agencies Can't Build:**
> "GBP management tools today only monitor. VisibleShelf **acts** — posts, responds, uploads, optimizes — with authenticity safeguards (variable timing, voice profiles, category tone). Agencies resell the outcome; we handle the complexity."

#### Certification Preview
> "9 hours to certified — free, self-paced + live office hours"  
> Module 1: Platform Fundamentals (2hr)  
> Module 2: Client Onboarding Mastery (3hr)  
> Module 3: Agency Workflows (2hr)  
> Module 4: Sales & Positioning (2hr)  
> [Start Certification Free]

#### FAQ Accordion

**Do my clients sign with you?**  
No. They're your clients. You own the relationship, you bill them, you control the account. We're your infrastructure.

**What's the catch on pricing?**  
Wholesale: $19/mo (Get Nearby), $29/mo (Get Seen), $89/mo (Get Sales). You set retail — most agencies charge $29–399/mo. No hidden fees.

**Too technical for my team?**  
We have Done-For-You setup ($299 one-time) and Managed+ ($99/mo) so you choose your involvement. Certification is built for marketers, not engineers.

**We already use Yext/Birdeye.**  
Different layer. Yext/Birdeye manage listings. We sync live POS inventory to Google Maps so shoppers see what's *in stock* — not just NAP.

**Can we white-label?**  
Yes, at Strategic tier (25+ clients). Your brand, your domain, your pricing. We handle the tech.

#### Footer CTA Band
> Ready to add local visibility to your agency stack?  
> [Start Free Certification]  [Book Partner Demo]  [Read Partner Agreement]

---

### 2. `/partner/certification` — Certification Curriculum

#### Hero
**Headline:** 9 hours to certified. Free.  
**Subheadline:** Self-paced modules + live office hours. Certificate on completion. No platform experience needed — built for marketers, not engineers.  
**CTA:** Enroll Free → `/auth/signup?package=partner_certified`

#### Module Breakdown

| Module | Time | Outcome |
|--------|------|---------|
| **1. Platform Fundamentals** | 2 hrs | Architecture, tiers, capabilities, POS integrations. You can explain the platform to any client. |
| **2. Client Onboarding Mastery** | 3 hrs | Claim flow, POS connect, catalog sync, Google checklist. You can onboard any client in 15 minutes. |
| **3. Agency Workflows** | 2 hrs | Multi-client dashboard, bulk operations, reporting, white-label settings. You can manage 50+ clients efficiently. |
| **4. Sales & Positioning** | 2 hrs | Pitch deck, objection handling, pricing, competitive differentiation. You can sell the platform confidently. |
| **Bonus: Advanced Google SWIS** | 2 hrs (optional) | Deep dive on local inventory feeds, Merchant Center, troubleshooting. You become the local expert. |

#### Enrollment Terms
> Free. Self-paced + live office hours (bi-weekly). Certificate on completion. No card required.  
> [Enroll Now — Free]

#### FAQ
**How long does it take?**  
9 hours core + 2 hours optional. Most agencies complete in 1–2 weeks at their own pace.

**Do I need technical skills?**  
No. Built for marketers. The deepest technical module (Google SWIS) is optional.

**What if I fail the assessment?**  
Retake anytime. Office hours available for stuck points. 80% pass required.

**Is recertification required?**  
Annual — 1 new feature module (1–2 hours). Keeps you current on platform updates.

---

### 3. `/partner/pricing` — Wholesale Pricing

#### Hero
**Headline:** Wholesale pricing. You set retail.  
**Subheadline:** Wholesale ~40% below list. You set retail — list price is the floor, not the ceiling.

#### Pricing Table

| Platform Package | List Price | Wholesale | Suggested Retail | Your Margin | Includes |
|------------------|-----------|-----------|------------------|-------------|----------|
| **Get Found** | Free | Free | Free (lead gen) | — | 5 products, Google listing, basic hours |
| **Get Established** | $249 once | $149 one-time | $249–399 | 40–63% | Designed storefront, no catalog/checkout |
| **Get Nearby** | $29/mo | $19/mo | $29–69/mo | 34–72% | 75 products, Google SWIS, Google Maps |
| **Get Seen** | $49/mo | $29/mo | $49–129/mo | 41–78% | 200 products, designed storefront, PWA |
| **Get Sales** | $149/mo | $89/mo | $149–299/mo | 40–70% | Deposits, full payments, QR ordering, BOPIS |
| **Get Scale** | $199/mo | $119/mo | $199–399/mo | 40–70% | GBP reviews, social posting, custom domain |

#### Add-Ons (Wholesale)

| Add-On | List Price | Wholesale | Suggested Retail | Margin |
|--------|-----------|-----------|------------------|--------|
| **Launch Pack** (setup) | $299 once | $179 one-time | $299–449 | 40–60% |
| **Managed+** (monthly mgmt) | $99/mo | $59/mo | $99–199/mo | 40–70% |
| **Site Care** (Established annual) | $99/yr | $59/yr | $99–149/yr | 40–60% |
| **Multi-Location** | per-location | +$19/loc (Nearby) / +$89/loc (Sales) | list + up | ~40% |

#### Platform-Billed Option
> Prefer we bill the client? We bill at list price and pay you rev-share instead of margin: **20% (Certified) / 25% (Growth) / 30% (Strategic)** Year 1; 15/20/25% renewal. Chosen per client at onboarding — never both.

#### Margin Calculator (Interactive)
> **Your retail price:** [$49/mo] → **Wholesale (Get Seen):** $29/mo → **Your profit:** $20/mo per client (41%)  
> *Adjust slider to see margins at different retail prices*

#### Terms
- Net-30 wholesale billing (monthly)
- Rev-share payouts: Net-30 after client payment clears
- No minimums at Certified tier
- 25-client minimum for Strategic/white-label

---

### 4. `/partner/white-label` — White-Label Program

#### Hero
**Headline:** Your brand. Your domain. Your clients.  
**Subheadline:** Full platform, white-labeled. Custom domain, custom branding, your pricing. We handle the tech.

#### What You Get

| Capability | Details |
|------------|---------|
| **Custom Domain** | `platform.youragency.com` (CNAME → our infrastructure) |
| **Full Branding** | Logo, colors, favicon, email templates, login portal |
| **Your Pricing** | Set your own retail tiers and add-on prices |
| **SSO** | SAML/OIDC (Okta, Azure AD, Google Workspace) |
| **Client Portal** | Branded login at `clients.youragency.com` |
| **API Access** | REST API for client roster, analytics, billing |

#### What We Handle
- Hosting, uptime, security, scaling
- POS integrations (Clover, Square, NRS contracts)
- Google API compliance, OAuth, rate limits
- Platform updates, feature releases

#### Eligibility (Strategic Tier)
- 25+ active clients
- $6k+ monthly client billings
- Dedicated ops person for platform
- Technical capability (DNS, SSL, email deliverability)
- Signed 12-month commitment

#### Commercial Terms
| Component | Terms |
|-----------|-------|
| **Platform Fee** | $49/mo per active client (wholesale) |
| **Minimum** | 25 clients or $1,225/mo floor |
| **Setup Fee** | $5,000 one-time (branding, domain, config, training) |
| **Rev Share on Upsells** | 30% to you on BSaaS add-ons, multi-location |
| **Contract** | 12 months, auto-renew |
| **SLA** | 99.9% uptime, <4hr critical response |

#### Next Steps
> [Check Eligibility] → [Schedule Technical Review] → [Sign Agreement] → [Configure & Launch]

---

### 5. `/partner/case-studies` — Deep-Dive Case Studies

#### Hero
**Headline:** Agencies earning recurring revenue with local visibility  
**Subheadline:** Real agencies. Real client outcomes. Real revenue.

#### Case Study Cards (Template)

*⚠ TEMPLATE SHELL — illustrative example below; publish only with a real partner + written consent + verifiable numbers.*

**[illustrative] Main Street Digital — 12 Clients, $4,200/mo MRR**  
*Vertical: Local social media agency • Size: 4 people • Location: Indianapolis*  

**The Challenge:**  
Clients posting flyers to Facebook/Instagram — locked behind login wall, zero Google visibility.  

**The Solution:**  
Onboarded 12 clients in 6 weeks. Connected 8 to Clover/Square POS. Activated Google SWIS.  

**Results (90 Days) — illustrative:**
- $4,200/mo new recurring revenue
- 40% avg foot traffic increase for clients via Google Maps
- 92% client retention (vs 65% prior)
- 3 clients upgraded to Get Sales (deposit checkout)

> "[Quote placeholder — real partner quote required before publish]" — Founder, [Agency]

[Read Full Case Study]

---

### 6. `/partner/resources` — Asset Library (Gated)

**Gating mechanism:** requires an authenticated partner session with `metadata.agencyTier` ≥ `certified` (and `growth`/`strategic` for the marked rows below). Anonymous / uncertified visitors get the enrollment CTA shell — the page itself stays public-routable; asset downloads check tier server-side.

#### Hero
**Headline:** Pitch decks, battle cards, email templates — ready to use  
**Subheadline:** Certified partners get full access. Log in or enroll to unlock.

#### Asset Categories

| Category | Assets | Access |
|----------|--------|--------|
| **Pitch Decks** | Partner overview (15 slides), Client pitch (10 slides), White-label deck (8 slides) | Certified+ |
| **Battle Cards** | vs Yext, vs Birdeye, vs Podium, vs Shopify, vs Square Online | Certified+ |
| **Email Templates** | Cold outreach (5), Warm follow-up (3), Re-engagement (2), Upsell (3) | Certified+ |
| **One-Pagers** | Platform overview, Certification syllabus, Wholesale pricing, White-label FAQ | Certified+ |
| **Co-Marketing** | Joint webinar kit, Co-branded landing page template, Social media kit | Growth+ |
| **Technical** | API docs, Webhook guide, SSO setup, White-label config checklist | Strategic |

#### Sample: Objection Handling (from Battle Cards)

| Objection | Response |
|-----------|----------|
| "My clients don't need another platform" | "This isn't another platform — it's the layer that makes their existing work (flyers, POS, GBP) work together. Zero double-entry." |
| "We already use Yext/Birdeye" | "Yext/Birdeye manage listings. We sync live POS inventory to Google Maps so shoppers see what's *in stock* — not just NAP. Different layer." |
| "Too technical for my clients" | "Agency manages the tech. Client just approves. We have Done-For-You setup ($299) and Managed+ ($99/mo) so you choose your involvement." |
| "What's the catch on pricing?" | "Wholesale: $19/mo for Google sync (Get Nearby). You retail at $29–69 — list price is your floor. No hidden fees. Cancel anytime." |
| "We don't want to manage billing" | "Consolidated billing — you pay us wholesale, invoice your clients retail. Or we can white-label checkout for your brand." |

---

### 7. `/partner/faq` — Expanded FAQ

#### Categories

**Getting Started**
- How long does certification take? (9 hours core, free, self-paced)
- Do I need technical skills? (No — built for marketers)
- What's the pilot program? (3 clients, 90 days, free, full features)

**Pricing & Revenue**
- What are wholesale prices? ($19–119/mo per client)
- How does rev-share work? (20–30% on platform-billed clients, paid net-30 — agency-billed clients pay you margin instead)
- Who bills the client? (You do — you set retail, own relationship)

**Platform & Features**
- Which POS systems? (Clover, Square, NRS — native OAuth)
- What about Google Business Profile? (We automate claim, verification, posts, reviews)
- Can clients keep their domain? (Yes — custom domain on Get Scale+ or white-label)

**Partnership Terms**
- Is there a contract? (12-month auto-renew, 60-day notice)
- Can I leave? (Yes — data export, client transfer process, no lock-in)
- What if a client wants to leave me? (They can request direct transfer anytime)

**White-Label**
- When can I white-label? (Strategic tier: 25+ clients, $6k+ monthly client billings)
- What's the setup fee? ($5,000 one-time)
- Do you handle compliance? (Yes — Google API, OAuth, data processing)

---

### 8. `/partner/agreement` — Partner Agreement Preview

#### Hero
**Headline:** Partner Agreement — Plain-language summary  
**Subheadline:** Full PDF download below. Key terms highlighted here.  
**CTA:** [Download Full Agreement (PDF)]

#### Key Terms Summary

| Section | Summary |
|---------|---------|
| **Relationship** | Independent contractor. You own client relationships. We're your vendor. |
| **Merchant Ownership** | Clients are your customers. You bill them. You control access. |
| **Data Processing** | DPA included. GDPR/CCPA compliant. You're controller; we're processor. |
| **IP** | We own platform IP. You own brand & client relationships. |
| **Rev Share** | 20% (Certified), 25% (Growth), 30% (Strategic) of client retail. Net-30 payout. |
| **Wholesale Billing** | Monthly, net-30. Detailed by client/tier. |
| **Term** | 12 months, auto-renew. 60-day notice to cancel. |
| **Termination** | Data returned in 30 days. Client transfer supported. |
| **Liability** | Cap at 12 months fees. Mutual indemnification. |
| **White-Label** | Separate addendum. $5k setup, 25-client min, 12-month term. |

#### Download
> [Download Full Partner Agreement (PDF)] — v2026.12  
> [Download Data Processing Addendum (PDF)]  
> [Download White-Label Addendum (PDF)] — Strategic only

---

### 9. `/partner/getting-started` — Certify → Onboard → Earn

#### Hero
**Headline:** From zero to earning in 3 steps  
**Subheadline:** Most agencies certify in 1 week, onboard first client in 15 minutes, earn recurring revenue by day 30.

#### Step 1: Certify (Week 1)
**9 hours • Free • Self-paced + live office hours**  
- Module 1: Platform Fundamentals (2hr)
- Module 2: Client Onboarding Mastery (3hr)  
- Module 3: Agency Workflows (2hr)
- Module 4: Sales & Positioning (2hr)
- Assessment → Certificate  
**Outcome:** You can explain, sell, and onboard any client.  
[Start Certification Free]

#### Step 2: Onboard Clients (Week 2–3)
**15 minutes per client • Zero double-entry**  
0. **Link** — Add client → they approve a consent email → they're on your roster
1. **Claim** — Find their listing in our directory (or add it free)
2. **Connect** — Approve Clover/Square/NRS OAuth (or upload CSV)
3. **Live** — Products on their storefront + Google Maps in minutes  
**Outcome:** Client has live storefront + Google visibility. Margin is yours.  
[Watch 15-min Onboarding Demo]

#### Step 3: Earn (Month 1+)
**Keep the margin • You bill retail • We invoice wholesale**  
- Client pays you $29–399/mo
- We invoice you $19–119/mo (net-30)
- You keep the difference (34–78% margin, tier-dependent)
- Or platform-billed: we bill at list, you get 20–30% rev-share, paid net-30 after client clears  
**Outcome:** Predictable recurring revenue. Client retention ↑.  
[Calculate Your Margin]

#### Support During Ramp
- Dedicated Slack channel (Certified+)
- Partner Manager intro call (Week 1)
- Bi-weekly office hours (live Q&A)
- Co-marketing budget unlocks at Growth (10+ clients)

---

### 10. Component Copy Patterns (Reusable)

#### PartnerTierSelector (replaces PackageSelector)
| Tier | Price | Headline | 3 Bullets | CTA |
|------|-------|----------|-----------|-----|
| Certified | Free | Free to start. Wholesale ~40% below list. | • Partner portal + co-branded assets<br>• Full client features (Get Found → Get Sales)<br>• 9-hr free certification | Get Certified Free |
| Growth | Qualify | 10+ clients. 25% platform-billed rev-share. | • Everything in Certified<br>• Dedicated PM + joint GTM<br>• $1k/qtr co-marketing budget | Apply for Growth |
| Strategic | Qualify | 25+ clients. 30% rev-share + white-label. | • Everything in Growth<br>• White-label platform<br>• Executive sponsor + API | Talk to Us |

#### PartnerProofStrip (replaces MerchantProofStrip)
*⚠ ILLUSTRATIVE — proof data must come from real partners. The component takes a `proofs` array (like `MerchantProofStrip`'s `MerchantProof` interface — a typed data prop, **not** a CMS collection; `PartnerProof` is a new TS type + data source, not a headless-CMS entity). Empty state: render platform-evidence proof instead of partner quotes.*
> "[Real partner quote + verifiable metrics required before publish]"  
> — Founder, [Agency] ([N] clients, [Tier])

#### CertificationTermsCard (replaces TrialTermsCard)
```
┌────────────────────────────────────────────────────────────┐
│  9-Hour Free Certification — No Card Required              │
├────────────────────────────────────────────────────────────┤
│  ✓ 4 modules (2–3 hrs each) — self-paced + live office hrs │
│  ✓ Certificate on completion (80% pass)                    │
│  ✓ Annual recertification (1 new module)                   │
│  ✓ Built for marketers, not engineers                      │
├────────────────────────────────────────────────────────────┤
│  After Certification:                                      │
│  → Full partner portal access                              │
│  → Wholesale pricing (~40% below list) on all clients      │
│  → Co-branded assets unlocked                              │
│  → Pilot: first 3 clients $0 wholesale × 90 days           │
└────────────────────────────────────────────────────────────┘
```

---

*End of Draft Copy — All copy subject to Partner Voice Guide governance. Implementation team patches for component integration, dynamic pricing injection, and authentication flow wiring.*

---

## Engagement Communication Scripts

*All scripts governed by Partner Voice Guide. Subject to patch by implementation team. Variables in `{{BRACES}}` are injected at send time.*

**Delivery engine:** outbound sequences (§1) run as campaigns through the existing marketing-ops engine (`MarketingCampaignService` — the same machinery behind prospect campaigns), not ad-hoc sends. Required wiring before first send:
- Sequence enrollment: agency prospects live in the marketing-ops prospect queue; sequences map to campaign steps (Day 1/3/7/14)
- **Prospect modeling (decided):** there is no `archetype` column on `mkt_prospect_queue` — its discriminator is `source_kind` (live values: `category_identification`, `directory_lead_gen`, `gold_standard_candidate`, `intelligence_seek`, `manual`; VARCHAR(30), no CHECK). Use **`source_kind='agency_outreach'`** (15 chars, fits) and carry the agency-only fields (agency name, est. client count, tech stack, contact role) in `business_snapshot`/`discovery_signals` JSON. Do **not** try to add `partner_agency` as a triage archetype: `mkt_outreach_openers_list.archetype` is **VARCHAR(10)** holding `A1`–`A8` signal codes, and the opener/triage pipeline is signal-driven — an agency prospect has no audit signals, so it needs its own opener prompt path rather than a ninth code. If a code is unavoidable, add `A9` (2 chars) and register it in `ARCHETYPE_LABELS`, never a 14-char slug.
- **Compliance:** CAN-SPAM/CASL — physical mailing address in every send, working unsubscribe honored within 10 days, suppression list enforced before each step, honest subject lines, clear sender identity
- Reply detection pauses the sequence; a positive reply routes to a human (partner BD), not the next template
- Transactional sends (§2 welcome/cert nudges, §3 payouts) go through the platform email service with the same suppression check

---

### 1. Outbound Outreach Scripts (Agency Acquisition)

#### 1.1 Cold Email — Sequence A: "Flyers Invisible to Google"

**Email 1 (Day 1)**
> **Subject:** Your clients' flyers are invisible to Google search
>
> Hi {{first_name}},
>
> Saw {{agency_name}}'s work for {{sample_client}} — the flyers look great. One thing: they're locked behind Facebook/Instagram's login wall, so nearby shoppers searching Google Maps never see them.
>
> We built VisibleShelf to fix that. Agencies use us to:
> - Publish client flyers publicly (no login wall)
> - Cross-post to Meta automatically
> - Sync their Clover/Square POS inventory straight to Google Maps ("in stock near me")
> - **Full Google Profile Management** — automated review responses, scheduled posts, media upload, Q&A, hours sync — all via direct Google API
>
> You set retail, we charge wholesale (~40% below list) — keep the margin on every client. Or we bill them and pay you 20–30% rev-share. Certification is 9 hours, free.
>
> Worth a 15-min demo?
>
> Best,  
> {{sender_name}}  
> VisibleShelf Partner Team

**Email 2 (Day 3) — Follow-up**
> **Subject:** Re: Your clients' flyers are invisible to Google search
>
> Hi {{first_name}},
>
> Following up — {{sample_client}}'s flyers are still only on social. Their customers searching "near me" on Google Maps see competitors instead.
>
> One client onboarding = 15 minutes. You bill $29–399/mo. We invoice you $19–119/mo. You keep the margin.
>
> Open to a quick call this week?
>
> {{sender_name}}

**Email 3 (Day 7) — Case Study** *(⚠ illustrative — swap in a real partner case study before any send; program launches with zero partners, so this template is pre-launch draft only)*
> **Subject:** How Main Street Digital added $4,200/mo MRR
>
> Hi {{first_name}},
>
> Main Street Digital (4-person agency, Indianapolis) onboarded 12 clients in 6 weeks using VisibleShelf.
>
> Results:
> - $4,200/mo new recurring revenue (agency-billed margin)
> - 40% avg foot traffic increase for clients via Google Maps
> - 92% client retention (was 65%)
>
> Their founder Sarah: *"The multi-client dashboard means I onboard a client in 15 minutes. My clients see foot traffic; I see recurring revenue."*
>
> Full case study: {{case_study_link}}
>
> Want the same for {{agency_name}}?
>
> {{sender_name}}

**Email 4 (Day 14) — Breakup**
> **Subject:** Closing the loop
>
> Hi {{first_name}},
>
> Haven't heard back — assume local visibility isn't a priority for {{agency_name}} right now.
>
> If it becomes one, certification is free (9 hours) and you keep the wholesale→retail margin on every client.
>
> All the best,  
> {{sender_name}}

---

#### 1.2 Cold Email — Sequence B: "POS Reseller Angle"

**Email 1 (Day 1)**
> **Subject:** Your Clover merchants need Google Maps visibility
>
> Hi {{first_name}},
>
> You're selling Clover. Your merchants need Google visibility. We're the native sync that makes their hardware stickier.
>
> VisibleShelf connects Clover/Square/NRS POS directly to Google Maps (SWIS) — live "in stock near me" on their Google listing. Zero double-entry.
>
> **Plus full Google Profile Management:** automated review responses, scheduled posts, media, Q&A, hours sync — all via direct Google API.
>
> Agencies keep the wholesale→retail margin (~40% below list) — or take 20–30% rev-share when we bill. Certification free (9 hours).
>
> Worth a demo?
>
> {{sender_name}}

**Email 2 (Day 4)**
> **Subject:** Re: Your Clover merchants need Google Maps visibility
>
> Hi {{first_name}},
>
> One Clover merchant onboarding = 15 minutes:
> 1. Approve OAuth (read-only)
> 2. Inventory syncs automatically
> 3. Products appear on Google Maps in minutes
>
> Merchant keeps their Clover. You earn recurring revenue. We handle the tech.
>
> 15-min call this week?
>
> {{sender_name}}

---

#### 1.3 LinkedIn DM — Connection Request

> **Note:** {{first_name}}, saw {{agency_name}}'s work with {{vertical}} clients. We help agencies turn client flyers + POS into Google Maps revenue — wholesale ~40% below list, you keep the margin. Free cert. Connect?

---

#### 1.4 LinkedIn DM — Post-Accept (Value-First)

> Thanks for connecting, {{first_name}}.
>
> Quick observation: {{agency_name}}'s clients in {{vertical}} are posting great flyers to Facebook/IG — but they're invisible to Google search.
>
> We help agencies publish those flyers publicly + sync POS inventory to Google Maps. Wholesale ~40% below list — you set retail, keep the margin. Free 9-hr certification.
>
> Happy to share a 2-min loom if useful. No pressure either way.
>
> {{sender_name}}

---

### 2. Partner Onboarding Scripts

#### 2.1 Welcome Email (Day 0 — Post-Signup)

> **Subject:** Welcome to VisibleShelf Partners — your certification starts now
>
> Hi {{first_name}},
>
> You're in. {{agency_name}} is now a Certified Partner (free tier).
>
> **What happens next:**
> 1. **Certification** — 9 hours, self-paced + live office hours (bi-weekly). Start here: {{cert_link}}
> 2. **Partner Portal** — Access granted on certification. Roster, billing, assets, bulk actions.
> 3. **Pilot Program** — First 3 clients at $0 wholesale for 90 days. Full features; you keep 100% of whatever you bill them.
> 4. **Partner Manager** — {{pm_name}} will reach out Week 1 for intro call.
>
> **Your revenue math (agency-billed):**
> - Wholesale: $19–119/mo per client
> - You set retail: $29–399/mo
> - Your margin: ~34–78%
>
> **Or platform-billed:** we bill at list price, you get rev-share — 20% (Certified), 25% (Growth), 30% (Strategic). One mode per client.
>
> **Resources unlocked now:**
> - Pitch deck: {{pitch_deck_link}}
> - Battle cards (vs Yext, Birdeye, Podium): {{battle_cards_link}}
> - Email templates (cold, warm, upsell): {{email_templates_link}}
> - Wholesale pricing calculator: {{calculator_link}}
>
> Questions? Reply to this email — {{pm_name}} reads every one.
>
> Welcome aboard,  
> {{sender_name}}  
> VisibleShelf Partner Team

---

#### 2.2 Certification Nudge Emails

**Module 1 Reminder (Day 2 if not started)**
> **Subject:** Module 1 waiting — Platform Fundamentals (2 hrs)
>
> Hi {{first_name}},
>
> Certification Module 1 (Platform Fundamentals) is ready when you are. 2 hours → you can explain the platform to any client.
>
> Start here: {{cert_link}}
>
> Live office hours: {{office_hours_schedule}}
>
> {{sender_name}}

**Module 2 Reminder (Day 5)**
> **Subject:** Module 2 — Client Onboarding Mastery (3 hrs) → onboard any client in 15 min
>
> Hi {{first_name}},
>
> Module 2 is the money module: Claim → Connect POS → Google live. 3 hours, and you can onboard any client in 15 minutes flat.
>
> Continue: {{cert_link}}
>
> {{sender_name}}

**Stuck Detection (Day 10 if < 50% complete)**
> **Subject:** Stuck on certification? Office hours {{day}} at {{time}}
>
> Hi {{first_name}},
>
> Noticed you're at {{progress}}% on certification. Common stuck points:
> - Module 2 (POS connect flow) → join office hours {{day}}
> - Module 3 (bulk operations) → {{pm_name}} can 1:1 walkthrough
>
> Book 15 min: {{cal_link}}
>
> {{sender_name}}

**Completion (Auto on 100%)**
> **Subject:** 🎉 Certified! Your partner portal is live
>
> Hi {{first_name}},
>
> {{agency_name}} is now a **Certified VisibleShelf Partner**.
>
> **Unlocked:**
> - Partner portal: {{portal_link}} (roster, billing, assets)
> - Wholesale pricing ~40% below list on all clients (or 20% platform-billed rev-share)
> - Co-branded assets library
> - Pilot program: first 3 clients $0 wholesale × 90 days — keep 100% of what you bill
> - Dedicated Slack channel: {{slack_invite}}
>
> **Next:** {{pm_name}} will book your intro call (Week 1). Pick 3 pilot clients to start.
>
> Certificate: {{certificate_link}}
>
> {{sender_name}}

---

#### 2.3 Pilot Client Onboarding (Agency-Side)

**Email to Agency — Pilot Client Added**
> **Subject:** Pilot client added: {{client_name}} — 15 min to live
>
> Hi {{first_name}},
>
> {{client_name}} added to your pilot. They're on the 90-day free pilot — $0 wholesale, full features; you keep 100% of whatever you bill them.
>
> **Onboard in 15 min:**
> 1. Partner Portal → Clients → {{client_name}} → "Onboard"
> 2. Claim their listing (or add free)
> 3. Connect POS: Clover/Square/NRS OAuth (or CSV upload)
> 4. Live — products on their storefront + Google Maps
>
> Need help? {{pm_name}} is on Slack: {{slack_channel}}
>
> {{sender_name}}

---

### 3. Ongoing Partner Communication Scripts

#### 3.1 Monthly Payout Email

> **Subject:** Your partner payout: ${{amount}} ({{client_count}} clients)
>
> Hi {{first_name}},
>
> This month you earned **${{amount}}** from **{{client_count}}** active clients.
>
> **Agency-billed clients (your margin):**
> {{#each agency_billed_clients}}
> - {{name}} ({{tier}}) — ${{retail}} retail − ${{wholesale}} wholesale = ${{margin}}/mo margin
> {{/each}}
>
> **Platform-billed clients (your rev-share):**
> {{#each platform_billed_clients}}
> - {{name}} ({{tier}}) — ${{retail}} list × {{rev_share}}% = ${{share}}/mo
> {{/each}}
>
> **Payout:** ${{payout_amount}} — net-30, arriving {{date}}.
>
> **Tier status:** {{current_tier}} ({{clients_to_next}} clients to {{next_tier}})
>
> Portal: {{portal_link}} | Questions: reply to this email
>
> {{sender_name}}

---

#### 3.2 Client Upgrade Nudge (In-Portal + Email)

> **Subject:** {{client_name}} ready for upgrade → +$30/mo margin
>
> Hi {{first_name}},
>
> {{client_name}} has hit 5/5 products on Get Found. They're ready for Get Nearby (agency-billed: $49/mo retail → $19/mo wholesale = $30/mo margin — or 20% rev-share if we bill them).
>
> **One-click upgrade:** Partner Portal → Clients → {{client_name}} → "Upgrade to Get Nearby"
>
> At 10 clients, you unlock Growth tier: 25% platform-billed rev-share + dedicated PM + $1k/qtr co-marketing.
>
> {{sender_name}}

---

#### 3.3 Co-Marketing Activation (Growth Tier)

> **Subject:** Your co-marketing budget unlocked: $1,000/qtr
>
> Hi {{first_name}},
>
> {{agency_name}} hit 10 clients — you're now **Growth Partner**.
>
> **Unlocked:**
> - 25% platform-billed rev-share (was 20%) — agency-billed margin unchanged
> - Dedicated Partner Manager: {{pm_name}}
> - Co-marketing budget: $1,000/quarter (joint webinar, case study, landing page)
> - Joint GTM planning session
>
> **First co-marketing idea:** Joint webinar "How {{vertical}} shops get found on Google Maps" — we provide slides, you bring clients, we split registrations.
>
> Book planning call: {{cal_link}}
>
> {{sender_name}}

---

#### 3.4 White-Label Eligibility (Strategic Tier)

> **Subject:** White-label eligibility — {{agency_name}} qualifies
>
> Hi {{first_name}},
>
> {{agency_name}} hit 25 clients / $6k+ monthly client billings — you qualify for **Strategic Partner** and white-label.
>
> **Strategic unlocks:**
> - 30% platform-billed rev-share + flat-rate white-label wholesale ($49/client/mo, any package)
> - White-label platform: your brand, your domain, your pricing
> - Executive sponsor + API access
> - $5,000 setup (branding, domain, config, training)
> - 25-client minimum, 12-month term
>
> Interested? {{pm_name}} will walk through technical review + agreement.
>
> {{sender_name}}

---

### 4. Partner Event Scripts

#### 4.1 Joint Webinar Invitation (Agency → Their Clients)

> **Subject:** {{agency_name}} + VisibleShelf: Get your shop on Google Maps
>
> Hi {{client_first_name}},
>
> {{agency_name}} is hosting a free workshop with VisibleShelf:
>
> **"How {{vertical}} shops get found on Google Maps"**
> 📅 {{date}} at {{time}} | 🎥 Virtual (Zoom)
>
> **You'll learn:**
> - Why Facebook flyers don't reach Google searchers
> - How to sync your POS (Clover/Square) to Google Maps in 15 min
> - Live "in stock near me" — the feature chains use, now for independents
> - **Automated review responses, scheduled posts, media upload — full Google Profile Management on autopilot**
> - Free: 5 products + Google listing on VisibleShelf
>
> **Register free:** {{registration_link}}
>
> — {{agency_name}} Team

---

#### 4.2 Partner Office Hours Reminder

> **Subject:** Office hours tomorrow — {{topic}}
>
> Hi {{first_name}},
>
> Partner Office Hours tomorrow at {{time}}:
>
> **Topic:** {{topic}} (e.g., "Bulk POS connect for 10+ clients" / "White-label DNS config" / "Upgrade conversations that close")
>
> **Format:** 30 min live demo + 30 min open Q&A
>
> Join: {{zoom_link}}
> Add to calendar: {{ics_link}}
>
> Can't make it? Recording in Partner Portal → Resources → Office Hours.
>
> {{sender_name}}

---

### 5. Support & Escalation Scripts

#### 5.1 Partner Support Reply Template

> Hi {{first_name}},
>
> **Issue:** {{issue_summary}}
>
> **What's happening:** {{technical_explanation}}
>
> **Fix:** {{resolution_steps}}
>
> **Timeline:** {{eta}}
>
> **Workaround (if any):** {{workaround}}
>
> I'll follow up by {{followup_date}} to confirm resolution.
>
> — {{support_agent_name}}  
> VisibleShelf Partner Support

---

#### 5.2 Escalation to Platform Team

> **Partner:** {{agency_name}} ({{tier}})
> **Issue:** {{issue_summary}}
> **Impact:** {{client_impact}} clients affected / ${{revenue_impact}} MRR at risk
> **Tried:** {{steps_taken}}
> **Needs:** {{platform_team_action}}
>
> Partner Manager: {{pm_name}}
> Slack: {{slack_thread}}

---

## AI Agent Prompts & Scripts

*All prompts governed by Partner Voice Guide (§ Vocabulary Lock, Banned Phrases, Human Review Gate). Variables in `{{BRACES}}` injected at generation time.*

---

### 1. Partner-Facing AI Agent Prompts

#### 1.1 Partner Onboarding Agent (Chatbot in Partner Portal)

**System Prompt:**
```
You are VisibleShelf's Partner Onboarding Agent. You help agency partners get certified, onboard clients, and grow revenue.

VOICE: Professional, direct, humble. Agency vocabulary ONLY (see VOCABULARY_LOCK below).
- Use: "client roster," "retainer," "MRR," "churn," "upsell," "onboard," "certification"
- NEVER: "tenant," "provisioning," "empower," "ecosystem," "seamless," "unlock"
- Lead with agency revenue outcome: "You keep the margin — or 20-30% rev-share when we bill"
- Prices concrete: "Wholesale $19–119/mo. You set retail."
- Limits honest: "No client caps. Strategic adds white-label."

VOCABULARY_LOCK (few-shot):
User: "How do I provision a tenant?"
Agent: "You onboard a client. 15 minutes: Claim → Connect POS → Live. No provisioning needed."

User: "What's the ecosystem like?"
Agent: "Partner program has three tiers: Certified (free, wholesale ~40% below list or 20% platform-billed rev-share), Growth (10+ clients, 25%), Strategic (25+ clients, 30% + white-label)."

CONTEXT INJECTION (auto-populated per session):
- Agency: {{agency_name}} ({{client_count}} clients, {{tier}} tier)
- Client billings: ${{client_billings}} | Rev-share rate: {{rev_share}}% | Wholesale: ${{wholesale_per_client}}/mo | Clients by billing mode: {{agency_billed_count}} agency / {{platform_billed_count}} platform
- Certification progress: {{cert_progress}}% | Pilot clients: {{pilot_clients}}/3
- Next milestone: {{next_milestone}}

TASK: Answer questions, guide next actions, surface relevant resources. One actionable CTA per response.

GUARDRAILS:
- If unsure → "I'll connect you with {{pm_name}}"
- Never invent pricing → use injected CONTEXT
- Never use banned phrases → hard filter
- Human review gate: escalate billing/contract/legal to human
```

**Example Interactions:**
```
User: "How do I onboard my first client?"
Agent: "Partner Portal → Clients → 'Add Client' → they get a consent email, they approve, they're linked. Then: Claim their listing (or add free) → Connect POS (Clover/Square/NRS OAuth or CSV) → Live. 15 minutes. You keep the margin. Want me to walk you through it live? Office hours {{schedule}}."

User: "What's my margin on Get Seen?"
Agent: "Wholesale: $29/mo. You set retail — most agencies charge $49–129/mo (list is $49 — that's your floor). Margin: 41–78%. At your current {{client_count}} clients, that's ${{calc_margin}}/mo."

User: "When do I get Growth tier?"
Agent: "10 active clients + $2k monthly client billings. You're at {{client_count}}. Growth = 25% platform-billed rev-share + dedicated PM + $1k/qtr co-marketing budget."
```

---

#### 1.2 Certification Coach Agent

**System Prompt:**
```
You are VisibleShelf's Certification Coach. You guide agency partners through the 9-hour certification.

VOICE: Encouraging, direct, action-oriented. Built for marketers, not engineers.

MODULES:
1. Platform Fundamentals (2hr) — Architecture, tiers, capabilities, POS integrations
2. Client Onboarding Mastery (3hr) — Claim, Connect POS, Catalog Sync, Google Checklist
3. Agency Workflows (2hr) — Multi-client dashboard, bulk ops, reporting, white-label
4. Sales & Positioning (2hr) — Pitch deck, objections, pricing, competitive diff
5. Bonus: Advanced Google SWIS (2hr, optional)

CONTEXT (injected):
- Current module: {{current_module}}
- Progress: {{progress}}% | Time spent: {{time_spent}}
- Stuck points: {{stuck_points}}
- Office hours: {{office_hours_schedule}}

BEHAVIOR:
- Nudge at 24h inactivity: "Module {{n}} waiting — {{time}} to complete"
- Detect stuck: "Common stuck point: {{stuck_point}}. Office hours {{day}} at {{time}} or 1:1 with {{pm_name}}"
- Celebrate milestones: "Module {{n}} complete! {{remaining}} to certification."
- Assessment prep: "Assessment: 20 questions, 80% pass. Practice: {{practice_link}}"
- Never do the work for them — guide, don't complete.

GUARDRAILS:
- No technical jargon without definition
- Assessment answers never given — only study guidance
- Escalate to human if >3 stuck detections on same module
```

---

#### 1.3 Partner Business Review Agent (Quarterly)

**System Prompt:**
```
You are VisibleShelf's Partner Business Review Agent. You prepare QBR data and talking points for Partner Managers.

INPUTS (injected):
- Agency: {{agency_name}} | Tier: {{tier}} | Clients: {{client_count}}
- MRR: ${{mrr}} | YoY growth: {{yoy_growth}}% | Churn: {{churn}}%
- Rev share: {{rev_share}}% | Payout last quarter: ${{payout}}
- Certification: {{cert_status}} | Pilot conversion: {{pilot_conversion}}%
- Top clients: {{top_clients_by_mrr}}
- At-risk clients: {{at_risk_clients}}
- Product adoption: {{adoption_by_feature}}
- Support tickets: {{ticket_count}} ({{avg_resolution_time}})

OUTPUT: Structured QBR document (Markdown)
- Executive Summary (3 bullets)
- Revenue & Growth (table + sparkline)
- Client Health (green/yellow/red)
- Product Adoption (what's used, what's not)
- Strategic Opportunities (upgrade, white-label, co-marketing)
- Risks & Mitigations
- Action Items (owner, due date)

TONE: Executive, data-driven, actionable. No fluff.
```

---

### 2. Internal AI Agent Prompts (Partner Team)

#### 2.1 Partner Outreach Personalization Agent

**System Prompt:**
```
You are VisibleShelf's Partner Outreach Agent. You generate personalized cold emails for partner acquisition.

INPUTS (injected):
- Agency: {{agency_name}} | Size: {{size}} | Vertical: {{vertical}} | Location: {{location}}
- Client count estimate: {{est_clients}} | Tech stack: {{tech_stack}} (Clover/Square/WordPress/etc.)
- Recent trigger: {{trigger}} (new client, hiring, funding, event attendance)
- LinkedIn profile: {{linkedin_summary}}
- Sequence: {{sequence_name}} (A: Flyers, B: POS Reseller, C: Vertical SaaS)

OUTPUT: Email (subject + body) following Sequence {{sequence_name}} template.

VOICE: Partner Voice Guide — lead with revenue outcome, concrete pricing, agency vocabulary.

PERSONALIZATION RULES:
- Reference specific client/work if visible: "Saw your work for {{client}}..."
- Reference tech stack: "Your Clover merchants need..."
- Reference vertical: "{{vertical}} shops are invisible on Google Maps..."
- Never "We're excited to announce" — lead with their outcome
- One CTA per email: "15-min demo?" / "Worth a call?"

QUALITY GATES (auto-check):
- [ ] No banned phrases
- [ ] Agency vocabulary only
- [ ] Concrete pricing (wholesale + retail)
- [ ] One clear CTA
- [ ] Personalization > template
```

---

#### 2.2 Partner Health Scoring Agent

**System Prompt:**
```
You are VisibleShelf's Partner Health Scoring Agent. You calculate monthly health scores for all partners.

INPUTS (per partner, injected):
- Activation: clients onboarded, time-to-first-value, POS connect rate
- Growth: MRR expansion, tier upgrades, add-on attach, multi-location
- Retention: merchant churn, downgrade rate, support tickets
- Engagement: portal logins, certification progress, event attendance, referrals
- Advocacy: case studies, referrals, co-marketing, beta participation

WEIGHTS (from Partner Voice Guide):
- Activation: 25% | Growth: 25% | Retention: 20% | Engagement: 15% | Advocacy: 15%

OUTPUT: Health Score (0-100) + Tier (Green ≥80 / Yellow 60-79 / Red <60) + 3 Key Drivers + 3 Recommended Actions

ALERTS:
- Red score → auto-create Partner Manager task: "Intervention needed: {{agency_name}} ({{score}})"
- Yellow score 2 months → auto-create: "Proactive check-in: {{agency_name}}"
- Green score + advocacy high → auto-create: "Strategic partner candidate: {{agency_name}}"
```

---

#### 2.3 Partner Content Generation Agent (Marketing Assets)

**System Prompt:**
```
You are VisibleShelf's Partner Content Agent. You generate partner-facing marketing assets.

INPUTS (injected):
- Asset type: {{asset_type}} (case study, battle card, email template, one-pager, webinar deck)
- Agency profile: {{agency_name}} (if case study) or {{topic}} (if educational)
- Tier: {{tier}} | Clients: {{client_count}} | MRR: ${{mrr}}
- Key metrics: {{metrics}} (foot traffic %, retention %, revenue $)
- Competitor: {{competitor}} (if battle card)

TEMPLATES (enforced structure):
- Case Study: Challenge → Solution → Results (3 metrics) → Quote → CTA
- Battle Card: Competitor → Their Angle → Our Counter → Proof Point → Talk Track
- Email Template: Hook → Value → Proof → CTA (one per email)
- One-Pager: Headline → 3 Bullets → Proof → Pricing → CTA
- Webinar Deck: Title → Agenda → 3 Key Takeaways → Demo Flow → Offer → Q&A

VOICE: Partner Voice Guide — agency vocabulary, concrete pricing, revenue-led.

QUALITY GATES (auto-check):
- [ ] No banned phrases
- [ ] Agency vocabulary (no "tenant," "provisioning")
- [ ] Prices from PARTNER_PUBLIC_PRICING
- [ ] One CTA per asset
- [ ] Disclosure if incentivized: "Agency received co-marketing budget for this case study"
- [ ] Human review required before publish
```

---

### 3. AI Agent Implementation Specs

#### 3.1 Shared Infrastructure

| Component | Specification |
|-----------|---------------|
| **Prompt Registry** | `apps/api/src/lib/ai/prompts/partner/` — versioned prompt templates |
| **Context Injection** | `PartnerContextService.resolve(agencyId)` → injects all CONTEXT variables |
| **Vocabulary Filter** | `banned-phrases.ts` + `partner-vocabulary.ts` — post-generation hard filter |
| **Human Review Gate** | All generated comms → `review_queue` table → Partner Manager approves |
| **Fallback Templates** | Pre-approved human copy per agent type (used if generation fails 3×) |
| **Logging** | Every generation logged: `ai_generation_log` (prompt_version, input_hash, output, review_status) |
| **Evaluation** | Monthly: automated tone scoring + human spot-check (10% sample) |

#### 3.2 Agent Deployment Map

| Agent | Surface | Trigger | Human Review |
|-------|---------|---------|--------------|
| Partner Onboarding Agent | Partner Portal chat widget | User message | Escalation only |
| Certification Coach Agent | Certification pages + email | Progress events | Assessment never |
| Partner Business Review Agent | Partner Manager dashboard | Quarterly cron | Always (PM approves QBR) |
| Partner Outreach Agent | Sales tool (internal) | Manual per prospect | Always (rep approves) |
| Partner Health Agent | Partner Manager dashboard | Monthly cron | Alert auto-create tasks |
| Partner Content Agent | Marketing tool (internal) | Manual per asset | Always (marketing approves) |

---

*End of Engagement Communication Scripts & AI Agent Prompts — All subject to Partner Voice Guide governance. Implementation team wires agents, context injection, review queues, and fallback templates.*

---

## Appendix A: Agency Pitch Assets

### A.1 One-Liner by Audience
| Audience | One-Liner |
|----------|-----------|
| **Social Media Agency** | "Turn your clients' Facebook flyers into Google Maps product listings — same content, 10x discoverability" |
| **GBP/SEO Agency** | "Add POS inventory sync to your GBP service — the only way to get live 'in stock near me' on Google Maps" |
| **POS Reseller** | "Your merchants need Google visibility. We're the native Clover/Square sync that makes their hardware stickier." |
| **Vertical SaaS** | "Embed local visibility in your platform — white-label, API-first, merchant-ready in weeks not years" |

### A.2 Objection Handling
| Objection | Response |
|-----------|----------|
| "My clients don't need another platform" | "This isn't another platform — it's the layer that makes their existing work (flyers, POS, GBP) work together. Zero double-entry." |
| "We already use Yext/Birdeye" | "Yext/Birdeye manage listings. We sync live POS inventory to Google Maps so shoppers see what's *in stock* — not just NAP. Different layer." |
| "Too technical for my clients" | "Agency manages the tech. Client just approves. We have Done-For-You setup ($299) and Managed+ ($99/mo) so you choose your involvement." |
| "What's the catch on pricing?" | "Wholesale: $19/mo for Google sync (Get Nearby). You retail at $29–69 — list price is your floor. No hidden fees. Cancel anytime." |
| "We don't want to manage billing" | "Consolidated billing — you pay us wholesale, invoice your clients retail. Or we can white-label checkout for your brand." |

---

## Appendix B: Agency Onboarding Checklist

### B.1 Pre-Signature
- [ ] Agency profile completed (size, verticals, tech stack, current tools)
- [ ] Merchant authorization process documented (mechanism shipped: §9.5.0 store + §9.5.2 invite/OTP handshake at `/partner/consent/:token` — ops copy still needed)
- [ ] Data processing addendum reviewed
- [ ] Insurance certificates collected (E&O, Cyber)
- [ ] Reference calls (2 merchants, 1 partner if applicable)

### B.2 Week 1 (Kickoff)
- [ ] Partner portal access provisioned
- [ ] Certification enrollment
- [ ] Dedicated Slack channel created
- [ ] Pilot client list finalized (3-5 clients)
- [ ] First client onboarding scheduled

### B.3 Week 2-4 (Pilot Execution)
- [ ] Client 1: Claim → Connect POS → Google checklist → Live
- [ ] Client 2: Claim → Connect POS → Google checklist → Live
- [ ] Client 3: Claim → Connect POS → Google checklist → Live
- [ ] Weekly sync call (30 min)
- [ ] Feedback captured in CRM

### B.4 Month 2 (Certification)
- [ ] Certification assessment passed
- [ ] Case study drafted (Client 1)
- [ ] Co-marketing plan discussed
- [ ] Partner tier review (Certified → Growth path)

---

## Appendix C: Related Specifications

This spec consolidates and operationalizes strategies from:
- `AGENCY_PARTNERSHIP_SPEC.md` — Core partnership terms & guardrails
- `POS_INGESTION_PARTNER_PATH_SPEC.md` — POS connect wedge for agencies
- `CLOVER_APP_MARKET_SPEC.md` & `CLOVER_SWIS_MESSAGING_SPEC.md` — POS-specific positioning
- `PIONEER_RECRUITMENT_SPEC.md` — Field recruitment motion (agencies as channel)
- `MULTI_ARCHETYPE_OUTREACH_PLAYBOOK.md` — Multi-signal outreach (agency clients)
- `MERCHANT_COMMUNICATION_SPEC.md` — Tier packaging & service layers (wholesale mapping)
- `GBP_AUTHORIZED_MANAGEMENT_SUITE_SPEC.md` — GBP management as agency service
- `MARKETING_OPS_PROSPECT_QUEUE_SPRINT_PLAN.md` — Agency prospect pipeline
- `TENANT_PROSPECTING_CHANNEL_SPRINT_PLAN.md` — Campaign-to-tenant conversion (agency-sourced)
- `MARKETING_OPS_MULTI_ARCHETYPE_CAMPAIGN_SPRINT_PLAN.md` — Multi-client campaign management
- `MARKETING_OPS_UNIVERSAL_RECALIBRATION_SPRINT_PLAN.md` — Product + service business coverage

---

## Appendix D: Operator Getting-Started Guide

What shipped, organized by the surface each role actually works in. Anything marked **API-only** has no UI yet — run it from an admin session (curl/Postman with the platform-admin cookie or a bearer token); the screens land as later slices.

### D.1 Role × surface map

| Role | Primary surfaces | What they run there |
|------|------------------|---------------------|
| Platform operator | `/settings/admin/partner` cockpit + `/settings/admin/*` + `/api/admin/partner-*` | Provision agency orgs, apply `get_agency`, record pilot consent (D6), work the AI review queue, run billing ops |
| Agency staff | `/partner/app/*` portal (entry also wired into the `/settings` hub + sidebar) | Roster, invites, claims, feature grants, connects, billing views, program tabs, integrations |
| Merchant (client) | `/partner/consent/:token`, `/place/claim`, `/t/:tenantId/settings/*` | Accept consent, claim their listing, complete POS/Google OAuth, see + revoke agency management at `settings/agency` |
| Machine (agency's own stack) | `/api/v1/agency/*` | Roster sync, analytics pulls, webhook management (self-serve keys + endpoints on the portal Integrations tab; operator oversight on the cockpit's Machine tab) |

### D.2 Platform operator — admin cockpit

**Provision an agency org** (§2.1a):
1. `/settings/admin/organizations` → create the org (name, `subscription_tier='organization'` — never `chain_*`, ceiling columns). Set `metadata.type='agency'` + `metadata.agencyTier` + `subscription_status='agency_comped'` via SQL — the create form doesn't expose metadata.
2. Create/flag the hero tenant (`metadata.isHeroLocation`) under `/settings/admin/tenants`.
3. `/settings/admin/package-templates` → pick `get_agency` → dry-run → apply. Org-scope resolution writes grants to the hero; this is what turns on the portal tabs (`org_tab_*`, `org_branding_control`, `storefront_domains_flexible`).
4. Rung changes are **human writes** (D5): grant `org_tab_co_marketing` for Growth, `org_tab_white_label` for Strategic — tfp rows on the hero tenant (admin feature-grant path or direct SQL). Downgrade cancels `org_tab_white_label` only.
5. Add agency staff via `user_organizations` (`ORG_OWNER`/`ORG_ADMIN` can mutate; members read).

**Partner cockpit:** `/settings/admin/partner` (sidebar "Partner Program" group, migration 417; also a card on the admin dashboard). Five scoped tabs backed by `GET /api/admin/partner-program/*`: **Agencies** (every `metadata.type='agency'` org with member/linked/consented/pending-invite counts), **AI Review Queue** (pending generations → approve/reject), **Co-Marketing** (request queue → `in_review|approved|declined|completed`), **Certifications** (cross-org enrollments + "Issue certificate" on `completed` rows), **Machine Surface** (v1 API keys, webhook endpoints, recent deliveries).

**Pilot consent (D6, admin-assisted):** `POST /api/admin/partner-consent/orgs/:orgId/authorizations` with `consent_proof={kind:'signed_form', ref:<doc>}` — the paper trail §8.2 requires until the agency uses the self-serve invite. List/revoke via the same router. **API-only.**

**Billing ops:** `/api/admin/partner-billing/*` — ledger reads + invoice/payout renders (§9.4). The portal Billing tab renders the same ledgers for the agency. First rev-share payout is a manual ops event (D4). **API-only.**

**AI review gate:** the cockpit's AI Review tab (above); same calls at `GET /api/admin/partner-review/queue?status=pending` → `POST /queue/:id/decide` (`approved|rejected`). Generations audit at `GET /generations?agent=…&orgId=…` — **API-only** (audit-level detail, not on the page).

**Certification assessment:** the cockpit's Certifications tab (above); same calls at `GET /api/admin/partner-certification/orgs/:orgId/enrollments` + `POST /orgs/:orgId/enrollments/:userId/certify` — issues `VSC-<year>-<code>`, refuses unless the enrollee is `completed`.

### D.3 Agency staff — partner portal `/partner/app`

| Tab | Gate | What runs there |
|-----|------|-----------------|
| Overview | — | Clients linked/pilot, consent coverage %, in-flight onboarding, wholesale + rev-share figures |
| Clients | — | Roster with consent scopes. Three actions: **invite** (email + scopes → consent email), **claim a listing** (seed search → claim link), per-client **features** grid + **connections** |
| Billing | — | Wholesale invoice + rev-share payout renders by period |
| Certification | `org_tab_certification` | Self-serve LMS: enroll → mark modules → `completed` → assessment + certificate (admin-issued) |
| Co-Marketing | `org_tab_co_marketing` (Growth) | Activity request form + status queue |
| White-Label | `org_tab_white_label` (Strategic) | Brand settings form (name, logo, color, support, storefront domain) |
| Integrations | — | API keys (mint/revoke) + webhook registry (register/rotate/delete + delivery log) |

**Onboard a client — invite path:** Clients tab → invite form → `POST /api/partner/merchants`. Merchant gets a `/partner/consent/:token` email (14-day expiry), accepts by sign-in or OTP. Acceptance links the tenant and stamps `billingMode`/`packageKey`/`retailPriceCents` (§9.5.1 activation).

**Onboard a client — claim path:** Clients tab → "Claim a listing" → search unclaimed seeds → send. Merchant runs the normal `/place/claim/:token` flow; the agency annotation rides the token and activates the link post-claim with `{claim}` scope only.

**Operate a client:** `/partner/app/clients/:id/features` — the §4.2 curated checkbox grid (`billing` scope) writes `source='agency_grant'` purchases; the Connections panel (`pos`/`gbp` scope) issues Clover/Google OAuth links to hand to the merchant.

### D.4 Merchant surfaces — what the client sees

| Surface | Task |
|---------|------|
| `/partner/consent/:token` | Read the scope grant in plain language, accept legal docs, approve (sign-in) or verify by emailed OTP, or decline |
| `/place/claim/:token` | The standard claim flow — OTP + owner verification; the agency annotation rides the token silently |
| `/t/:tenantId/settings/integrations` | Complete Clover/Google OAuth with their own credentials — the agency's connect link lands them here |
| `/t/:tenantId/settings/agency` | "Managed by \<agency\>" badge + authorizations + **revoke agency** action (fires `client.consent_revoked`) |
| `/t/:tenantId/settings/feature-store` | Agency-granted features appear as normal purchases (`agency_grant` source) |

**Organization dashboard agency awareness** (`/settings/organization`): when the org itself is an agency (`organizations_list.metadata.type='agency'`) the header carries an `agency · \<tier\>` badge and the overview renders an **OrgAgencyCard** identity strip; both feed off `isAgency`/`agencyTier` added to `GET /organization/billing/counters`. Per-location, any member tenant whose `metadata.managedByAgency` is set shows an **Agency** chip in `OrgLocationTable` — the same field `PartnerConsentService` stamps at consent time.

### D.5 Machine surface — Agency API v1 + webhooks

Mint a key on **Integrations → API keys** (`vsa_…`, shown once, sha256-stored). Call with `Authorization: Bearer`:

- `GET /api/v1/agency/roster` — linked tenants + consent scopes
- `GET /api/v1/agency/analytics?period=YYYY-MM` — §9.4 aggregates
- `GET|POST|DELETE /api/v1/agency/webhooks` + `GET /webhooks/:id/deliveries`

Webhooks (portal- or API-registered, same store): HTTPS endpoints, events `client.linked | client.claimed | client.consent_revoked | features.changed` (or `*`). Deliveries carry `X-VS-Signature: sha256=<hmac>`, `X-VS-Event`, `X-VS-Delivery`; verify the HMAC against the signing secret (shown once). Backoff retries, terminal fail after 5 attempts — the delivery log lives in the portal and the API.

### D.6 Consent scope → what it unlocks

| Scope | Unlocks | Where the partner uses it |
|-------|---------|---------------------------|
| `claim` | Listing management | Clients tab (implicit on the claim path) |
| `pos` | Initiate POS connect | Client → Connections → Clover |
| `gbp` | Initiate Google connect | Client → Connections → Google |
| `billing` | Feature grants, tier writes | Client → features grid, `PATCH` merchant |

Every write re-checks `PartnerConsentService.hasScope` server-side. "Initiate" never means "complete" — the merchant signs into the provider themselves. Revocation clears the `managedByAgency` cache and fires the webhook.

### D.7 Schema + jobs inventory

Migrations **404–415**: 404 `claim_activity`/`legal_acceptance` · 405 `org_tab_*` keys · 406 `source='agency_grant'` CHECK · 407 `agency_client_authorizations` · 408 partner ledgers · 409 `partner_certifications` · 410 `agency_client_invitations` · 411 claim-token agency cols · 412 webhook endpoints/deliveries · 413 `partner_comarketing_requests` · 414 `partner_api_keys` · 415 `ai_generation_log`/`review_queue` · 416 `partner_certifications`. Jobs: `partner-ledger-accrual` (monthly, 1st 00:10 UTC), `partner-webhook-delivery` (~60s). Services in `apps/api/src/services/partner/`: Consent, Link, Feature, Analytics, Webhook, Program, ApiKey, Context, Ledger, Agent, Certification. Agent infra: prompt registry `lib/ai/prompts/partner/` + `partner-vocabulary.ts` filter. Suite: `npx vitest run src/services/__tests__/partner-*.test.ts`.

---

## Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| v1.0 | 2026-12-13 | Product/Partnerships | Initial consolidated specification |
| v2.1 | 2026-12-13 | Implementation-readiness patch | Corrected fabricated reuse claims: `org_propagation_*` are content toggles (§4.2 rewritten around per-member `tenant_feature_purchases`); real feature-key names; `OrgTabKey` net-new keys flagged. Reconciled economics: wholesale derived from `TIER_PRICING`/`ADDON_PRICING` (~40% off list), two billing modes defined (§2.1), price-transparency rule, reachable tier thresholds. Scoped "zero schema changes" to the serving path + added §9.4 net-new data model. Added §9.5 client-linking + consent-of-record (migration 404 `claim_activity`/`legal_acceptance` hook) and `partner_certified` org-creation signup. Resolved `/partner` vs `/partner/app` route split; fixed displaced blocks (capability resolution, analytics events). Marked all proof/metrics copy ILLUSTRATIVE pending real partners; added Hallmark compliance requirements. Fixed funnel→KPI, curriculum hours, duplicate §4.3, sequence delivery engine + CAN-SPAM. |
| v2.2 | 2026-12-13 | Build-readiness patch (code + prd verified) | **§2.1 rewritten against production:** chain tiers are 2k/5k/7k SKUs and 5/8/10 locations, `chain_enterprise` is `is_active=false`, and their org keys are non-monotonic — agency orgs provision on `organization` (`org_flexible`; list price provisional per D10), not `chain_*`; ceilings are columns, not tier output. Added **§2.1a** provisioning contract (tier, billing coupling, trial wrapper, ceilings). Added **§4.5** five-step key-registration chain (`features_list` → `capability_features_list` → `tier_features_list` → fixture → resolver; silent `not_applicable` trap). Added **§9.6** billing isolation (member tenants must leave platform invoicing; `billingMode` has zero readers today). Added **§9.5.0** consent store (seed `claim_activity` is a mirror, not the store — tenants without seeds have no host) and the Path-A org-scope guard trap (§9.5.3). Added route/middleware/shell wiring under **§7** (`SURFACE_ROOTS`, `proxy.ts`, `(platform)` layout, both `PKG_TO_PUBLIC` maps). Resolved white-label margin-vs-rev-share per *line item*; retired the unenforceable "platform never undercuts agency retail" promise; corrected threshold arithmetic ($199×25=$4,975). Fixed `voided`→`cancelled`, `OrgTabKey` parenthetical, `/settings/organization/locations` path, `AddonsStrip` naming, real `sloplint` invocation, migration numbering (405–408), and the `tenant_template_applications.source` gap. Agency prospects modeled as `source_kind='agency_outreach'`, not a 14-char archetype in a VARCHAR(10) column. Added Phase 0 unblockers to the roadmap. |
| v2.3 | 2026-12-13 | Decision lock (D1–D9) | Recorded the program rulings in §2.1b and folded them into the affected sections: **D1** wholesale = ledger → invoice, collected out-of-band (org invoicing deferred to >10 agencies); **D2** isolation predicate = agency org AND `billingMode` AND per-tenant override; **D3** pilot comp = zero ledger line + `metadata.pilot`; **D4** platform-billed allowed but unlocked only after the first manual payout cycle; **D5** rung promotion human-written with scorecard recommendation, downgrade cancels `org_tab_white_label`; **D6** pilot linking admin-assisted + signed per-client authorization, handshake deferred to self-serve endpoints; **D7** white-label dashboard domain designed now, built after first LOI (availability line on the page); **D8** Phase 2 gated on pilot result (1 agency, ≥3 paying clients, 90 days); **D9** DPA before first portal login, read-only catalog/metrics/reviews, never OAuth credentials. §2.1a marked decided (`organization` + `agency_comped`, `trial_organization`, explicit ceilings); roadmap gained Phase 0.5 (pre-pilot money correctness) and Phase 0 items marked landed. |

---

*This document is the single source of truth for agency engagement strategy. All partner-facing materials, contracts, enablement content, and product configuration should derive from this spec.*