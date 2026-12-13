# Agency Engagement & Partnership Specification
## From Pitch → Partner → White-Label Platform

**Status:** v2 — Structural Alignment with Chain/Organization Architecture  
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
- **Pilot terms:** Free for 90 days, then negotiate — no preset post-pilot price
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

### 2.1 Partnership Tiers (Mapped to Chain Tiers)

| Agency Tier | Chain Tier Equivalent | Requirements | Benefits | Rev Share |
|-------------|----------------------|-------------|----------|-----------|
| **Certified Partner** | `chain_starter` (10 locations, 50K SKUs) | 3+ clients live, complete certification | Partner portal access, co-branded assets, priority support | 20% Year 1, 15% renewal |
| **Growth Partner** | `chain_professional` (25 locations, 150K SKUs) | 10+ clients live, $5k+ MRR sourced | Dedicated partner manager, joint GTM planning, co-marketing budget | 25% Year 1, 20% renewal |
| **Strategic Partner** | `chain_enterprise` (100 locations, 500K SKUs) | 25+ clients live, $15k+ MRR sourced | Revenue share on upsells, white-label path eligibility, executive sponsor | 30% Year 1, 25% renewal |

**Tier Enforcement:** Agency tier stored in `organizations_list.metadata.agencyTier`. Partner portal features gated by `organization_options` module keys (e.g., `org_tab_co_marketing` for Growth+, `org_tab_white_label` for Strategic).

### 2.2 Certification Program
**Curriculum (Self-Paced + Live Sessions):**
1. **Platform Fundamentals** (2 hrs) — Architecture, tiers, capabilities, POS integrations
2. **Client Onboarding Mastery** (3 hrs) — Claim flow, POS connect, catalog sync, Google checklist
3. **Agency Workflows** (2 hrs) — Multi-client dashboard, bulk operations, reporting, white-label settings
4. **Sales & Positioning** (2 hrs) — Pitch deck, objection handling, pricing, competitive differentiation
5. **Advanced: Google SWIS & Merchant Center** (2 hrs) — Deep dive on local inventory feeds

**Certification Requirements:**
- Pass written assessment (80%+)
- Onboard 2 pilot clients to `discovery` tier or above
- Submit 1 case study with metrics
- Annual recertification (1 new feature module)

### 2.3 Partner Portal (`/partner`) — Org Dashboard Variant
**Capabilities (reused from Organization Dashboard):**
- Client roster management (view all linked tenants) → `/org/tenants` pattern
- Bulk operations (claim, connect POS, upgrade tiers) → `org_propagation_*` keys
- Revenue dashboard (MRR sourced, trials, conversions, payouts) → consolidated analytics
- Co-branded asset library (pitch decks, one-pagers, email templates) → org branding control
- Support ticketing (priority routing) → existing CRM alerts
- Certification progress tracking → new, but fits org-scoped settings
- Referral link generator (`?ref=partner_{id}`) → existing QR/short-link system

**UI Components Reused:**
| Partner Portal View | Org Dashboard Source |
|---------------------|---------------------|
| `/partner/clients` | `/org/tenants` (tenant list + actions) |
| `/partner/analytics` | Org consolidated analytics |
| `/partner/branding` | `/org/branding` (`org_branding_control`) |
| `/partner/billing` | Org billing overview + wholesale invoice |
| `/partner/certification` | New tab in org dashboard shell |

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
- **Fully branded platform** at `platform.agencydomain.com` (CNAME → platform, powered by `storefront_domains_flexible` + `org_branding_control`)
- **Agency-owned merchant relationships** — merchants sign agreements with agency; `tenant.organizationId` links to agency's `organizations_list` row
- **Platform handles infrastructure** — hosting, POS integrations, Google APIs, compliance (shared engine)
- **Agency controls pricing & packaging** — sets own retail tiers via org-scoped package template; wholesale billed by platform

**What Platform Retains:**
- Core engine (multi-tenant, POS sync, Google feeds, checkout) — single shared codebase
- POS partnerships (Clover, Square, NRS) — agency inherits platform contracts
- Google API compliance — platform manages OAuth, policy, rate limits (agency uses platform app)
- Infrastructure scaling — platform handles capacity, uptime, security

**Structural Identity:** White-label agency = `organizations_list` row with `metadata.type = 'agency'` + hero tenant flagged `metadata.isHeroLocation` + `org_branding_control` + `storefront_domains_flexible` keys. Zero new tables.

### 3.2 Technical Implementation (Org Architecture Pattern)
```
Agency White-Label Instance = organizations_list row (type: 'agency')
├── Custom Domain → CNAME to platform (storefront_domains_flexible)
├── Agency Branding → org_branding_control (logo, colors, email templates)
├── Agency Tiers & Pricing → Org-scoped package template (get_franchised pattern)
├── Agency Merchant Onboarding → Propagation keys (org_propagation_*) + hero tenant flow
├── Agency Support Channel → CRM alerts routing (existing)
├── Platform Core (shared) → POS sync, Google feeds, checkout, multi-location
└── Platform Integrations (shared) → Clover, Square, NRS, Google, Meta
```

**Isolation Model (identical to chain):**
- **Data:** `tenant.organizationId` FK — agency only sees their merchants (RLS on org_id)
- **Config:** Agency controls tier definitions via org-scoped package; feature flags via `organization_options` module
- **Billing:** Agency pays platform wholesale (org subscription); agency bills merchants retail
- **Support:** Tier 1 = agency (partner portal), Tier 2 = platform (SLA-backed)

**No new tables, no new capability modules, no new resolvers.**

### 3.3 White-Label Commercial Terms
| Component | Terms |
|-----------|-------|
| **Platform Fee** | $49/mo per active merchant (wholesale) — includes all POS sync, Google feeds, checkout |
| **Minimum Commitment** | 25 merchants or $1,225/mo floor |
| **Setup Fee** | $5,000 one-time (branding, domain, config, training) |
| **Rev Share on Upsells** | 30% to agency on BSaaS add-ons, multi-location upgrades |
| **Contract Term** | 12 months, auto-renew |
| **SLA** | 99.9% uptime, <4hr critical response, <24hr standard |

### 3.4 White-Label Eligibility Gate
Agency must demonstrate:
- [ ] **Strategic Partner** tier achieved (25+ clients, $15k+ MRR)
- [ ] **Operational Maturity** — dedicated CSM/ops person for platform
- [ ] **Technical Capability** — can manage DNS, SSL, email deliverability
- [ ] **Compliance Readiness** — merchant agreements, data processing addenda
- [ ] **Volume Commitment** — signed 12-month minimum

---

## Agency-Specific Product Configurations

### 4.1 Agency Tier Mapping (Wholesale) — Per-Client Pricing

Agency sets retail pricing per client via org-scoped package template. Platform bills agency wholesale per `tenant.organizationId`.

| Platform Package | Wholesale Price | Suggested Retail | Agency Margin | Org Module Key |
|------------------|-----------------|------------------|---------------|----------------|
| **Get Found** (Free) | $0 | Free (lead gen) | — | — |
| **Get Established** | $149 one-time | $299-499 | 50-70% | `established_storefront` (BSaaS) |
| **Get Nearby** (`discovery`) | $24/mo | $49-99/mo | 50-75% | `integration_gmc_sync` |
| **Get Seen** (`storefront`) | $49/mo | $99-199/mo | 50-75% | `storefront_layouts_editorial` |
| **Get Sales** (`omnichannel`) | $74/mo | $149-299/mo | 50-75% | `commerce_deposit` + `commerce_full` |
| **Get Scale** (`professional`) | $149/mo | $299-499/mo | 50-70% | `integration_gbp` + `social_posting` |
| **Launch Pack** | $149 one-time | $299-499 | 50-70% | `launch_pack` (BSaaS) |
| **Managed+** | $49/mo | $99-199/mo | 50-75% | `managed_plus` (BSaaS) |
| **Multi-Location** | +$24/loc (Nearby) / +$74/loc (Sales) | +$49-149/loc | 50% | `organization_options` |

**Agency Controls:** Each client merchant gets `metadata.packageKey` + `metadata.wholesalePrice`. Agency can override per-client via partner portal (propagation keys).

### 4.2 Agency Feature Gates (Configurable) — Org Module Keys

Agency controls which features are available to their merchants via `organization_options` module keys (propagated to member tenants):

| Agency Feature | Org Capability Key | Propagates To Tenant As |
|----------------|-------------------|------------------------|
| POS Sync (Clover) | `org_propagation_integration_clover` | `integration_clover` |
| POS Sync (Square) | `org_propagation_integration_square` | `integration_square` |
| POS Sync (NRS) | `org_propagation_integration_nrs` | `integration_nrs` |
| Google SWIS / Merchant Center | `org_propagation_integration_gmc_sync` | `integration_gmc_sync` |
| Google Business Profile | `org_propagation_integration_gbp` | `integration_gbp` |
| Storefront (PWA) | `org_propagation_storefront_enabled` | `storefront_enabled` |
| Storefront Layout (Editorial) | `org_propagation_storefront_layouts_editorial` | `storefront_layouts_editorial` |
| Storefront Layout (Immersive) | `org_propagation_storefront_layouts_immersive` | `storefront_layouts_immersive` |
| Deposit Checkout | `org_propagation_commerce_deposit` | `commerce_deposit` |
| Full Payment | `org_propagation_commerce_full` | `commerce_full` |
| BOPIS/Curbside | `org_propagation_fulfillment_pickup` + `fulfillment_delivery` | `fulfillment_pickup` + `fulfillment_delivery` |
| **Automated Review Management** | `org_propagation_gbp_ai_response` | `gbp_ai_response` |
| **Full Google Profile Management** | `org_propagation_gbp_posts_scheduler` | `gbp_posts_scheduler` |
| **GBP Media Management** | `org_propagation_gbp_media_upload` | `gbp_media_upload` |
| **GBP Q&A Management** | `org_propagation_gbp_qa` | `gbp_qa` |
| **GBP Hours/Holiday Sync** | `org_propagation_gbp_hours_sync` | `gbp_hours_sync` |
| Social Cross-Posting | `org_propagation_social_posting` | `social_posting` |
| Directory Presence | `org_propagation_directory_entry_*` | `directory_entry_*` |
| Multi-Location | `org_propagation_organization_options` | (org-scoped, not propagated) |

**Agency Portal UI:** Checkbox grid in `/partner/clients/[id]/features` → writes to hero tenant's `tenant_feature_purchases` with `source='org_propagation'`. EffectiveCapabilityResolver merges tier + org propagation + tenant purchases.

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

### 4.3 Agency Branding Points
| Surface | Customizable |
|---------|-------------|
| Login / Signup pages | ✅ Logo, colors, copy, hero |
| Merchant Dashboard | ✅ Logo, colors, "Powered by" footer |
| Storefront (PWA) | ✅ Logo, colors, domain, favicon |
| Email Notifications | ✅ From name, reply-to, template |
| PDF Reports | ✅ Logo, colors, agency contact |
| Public Directory | ❌ Platform-branded (SEO asset) |
| Google/Meta OAuth | ❌ Platform app (policy requirement) |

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
Month 5: $5k+ MRR → Co-selling rhythm → Referral program active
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
| Strategic Partners | 1 | 50% |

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
- **All gated by `gbp_management` capability module** — agencies resell via BSaaS catalog with 20-30% rev share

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
6. **Rev Share & Payments** — Calculation, timing, audit rights, currency
7. **Term & Termination** — 12-month auto-renew, 60-day notice, data return
8. **Liability** — Cap at 12 months fees, mutual indemnification
9. **White-Label Addendum** — Separate exhibit for white-label partners

### 8.2 Merchant Authorization (Per AGENCY_PARTNERSHIP_SPEC.md)
- **Client Authorization Required:** Agencies must have explicit authorization from merchant before claiming listing, connecting POS/Google/Meta, or managing billing
- **Merchant Ownership Preserved:** Merchant retains ownership of profile, catalog, flyers, branding, OAuth credentials; may request direct transfer or revoke agency access anytime
- **Compliance Responsibility:** Agencies responsible for client content, pricing, availability compliance with platform AUP and third-party terms (Google, Meta, Clover, Square)

### 8.3 Terms of Service Integration
**Platform ToS (§6 Authorized Agencies):**
- Agencies/representatives must have explicit merchant authorization
- Merchant retains ownership and may revoke access at any time
- Agencies comply with AUP and third-party terms
- Platform may suspend agency access for violations

---

## Technology Integration Points

### 9.1 Agency API (Future)
**Planned Endpoints:**
- `GET /api/partner/merchants` — List all linked tenants
- `POST /api/partner/merchants` — Create/claim new merchant
- `PATCH /api/partner/merchants/{id}` — Update tier, features, settings
- `GET /api/partner/analytics` — Aggregated performance metrics
- `POST /api/partner/webhooks` — Register for events (claim, upgrade, churn)

### 9.2 SSO & Identity
- **Agency Portal:** SAML/OIDC SSO (Okta, Azure AD, Google Workspace)
- **Merchant Portal:** Agency-branded login (subdomain), delegated admin
- **Platform Admin:** Platform team accesses via partner portal with audit trail

### 9.3 Billing & Payouts
- **Wholesale Invoice:** Monthly, net-30, detailed by merchant/tier
- **Rev-Share Payout:** Monthly, net-30 after merchant payment clears
- **Currency:** USD (multi-currency roadmap)
- **Tax:** Agency provides W-9/W-8BEN; platform issues 1099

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
| **Avg MRR per Partner** | $500 | $1,200 |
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
| **Merchant confusion** (who owns relationship) | Medium | Medium | Clear branding, merchant-facing "managed by [Agency]" badge, direct support path |
| **Platform dependency** (agency can't leave) | Low | High | Data export, merchant transfer process, no lock-in contracts |
| **Quality dilution** (bad agency actors) | Medium | High | Certification requirements, merchant NPS monitoring, suspension process |
| **Channel conflict** (platform direct-sells to agency merchants) | Medium | High | Deal registration, clear rules: agency owns relationship, platform doesn't poach |
| **Compliance violations** (agency misuses merchant data) | Low | Critical | DPA, audit rights, immediate suspension for violations, insurance requirement |

---

## Implementation Roadmap

### Phase 1: Foundation (Months 1-2)
- [ ] Finalize Agency Agreement & DPA
- [ ] Build Partner Portal v1 (roster, revenue, assets)
- [ ] Create Certification Program curriculum + LMS
- [ ] Develop Agency Pitch Deck & Battle Cards
- [ ] Launch Pilot Program (10 agencies)
- [ ] Establish Partner Success team (1 PM + 1 Enablement)

### Phase 2: Scale (Months 3-6)
- [ ] Certify 25+ agencies
- [ ] Launch Co-Marketing Program (joint webinars, case studies)
- [ ] Enable POS Vendor Co-Sell (Clover, Square, NRS)
- [ ] Build Agency API v1 (roster, analytics, webhooks)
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

The platform's existing **chain/organization architecture** provides the structural foundation for agencies. No new data models are required — agencies map 1:1 to the existing organization entity.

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

Agency capabilities resolve exactly like chain capabilities:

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
│   Earn 20-30% recurring revenue on every client."
├── Primary CTA: "Start Partner Certification" → /auth/signup?package=partner_certified
└── Secondary CTA: "See How It Works" → #demo

Trust Bar
├── "50+ agencies | 500+ client locations | $2M+ partner revenue"
├── Partner logos (anonymized or with permission)
└── "Built on the same engine powering [Chain X], [Chain Y]"

Three-Tier Value Stack
├── Tier 1: Certified Partner (Free to start)
│   ├── 20% rev share Year 1
│   ├── Partner portal access
│   ├── Co-branded assets
│   └── Certification included
├── Tier 2: Growth Partner
│   ├── 25% rev share Year 1
│   ├── Dedicated partner manager
│   ├── Joint GTM planning
│   └── Co-marketing budget
└── Tier 3: Strategic Partner
    ├── 30% rev share Year 1
    ├── White-label platform eligibility
    ├── Executive sponsor
    └── Revenue share on upsells

How It Works (3-Step Visual)
├── Step 1: "Certify" — Complete 9-hr certification (self-paced + live)
├── Step 2: "Onboard Clients" — Claim → Connect POS → Google live (15 min/client)
└── Step 3: "Earn" — 20-30% recurring revenue + client retention

Client Outcomes (Proof)
├── Case Study 1: "Agency X added $4,200/mo MRR with 12 clients"
├── Case Study 2: "Client Y: 40% more foot traffic via Google Maps"
├── Case Study 3: "Agency Z: 90% client retention vs 60% industry avg"
└── Metrics: "Avg 15 min onboarding | 5-slot free start | Zero double-entry"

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
├── "What's the catch on pricing?" → Wholesale $24-74/mo, you set retail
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
| `ThreePackageSelector` | `PartnerTierSelector` (Certified/Growth/Strategic) |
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
- `/settings/contact` (Partnerships category) → pre-fills `/partner` interest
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
apps/web/src/components/partner/PartnerTierSelector.tsx
apps/web/src/components/partner/PartnerProofStrip.tsx
apps/web/src/components/partner/PartnerServiceStrip.tsx
apps/web/src/components/partner/CertificationTermsCard.tsx
apps/web/src/components/partner/PartnerAddOnsStrip.tsx
apps/web/src/components/partner/PartnerCapabilityModal.tsx
```

**Reused Infrastructure:**
- `PUBLIC_PRICING` constants → `PARTNER_PUBLIC_PRICING` (wholesale prices)
- `MerchantProof` CMS collection → `PartnerProof` collection
- `ThreePackageSelector` pattern → `PartnerTierSelector`
- Authentication flow → `?package=partner_certified` parameter

### 8. SEO & Content Strategy

**Target Keywords:**
- "agency partner program local SEO"
- "white label local SEO platform"
- "Google Business Profile reseller program"
- "marketing agency recurring revenue"
- "POS reseller partner program"

**Content Assets (Phase 1):**
- 10 case studies (agency + merchant outcomes)
- Certification curriculum (public syllabus)
- Partner agreement (plain-language summary)
- Wholesale pricing calculator
- Comparison: "Yext/Birdeye vs VisibleShelf for Agencies"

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
| **Directness** | High | "Wholesale: $24-74/mo. You set retail." — not "Competitive wholesale pricing with flexible retail margins" |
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
| Recurring revenue share | **20-30% recurring revenue** | Outcome, not "commission" or "rev share" |
| Wholesale cost | **$24-74/mo per client** | Concrete, per-client |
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
| "Our partner program provides recurring revenue..." | "You earn 20-30% recurring revenue on every client you onboard." |
| "The Certified tier includes partner portal access..." | "Certified gets you the partner portal, co-branded assets, and 20% rev share — free to start." |
| "We offer white-label at the Strategic tier..." | "Strategic unlocks white-label: your brand, your domain, your pricing." |

#### Use "You" More Than "We"

| Weak | Strong |
|------|--------|
| "We give you 20% revenue share." | "You earn 20% recurring revenue on every client." |
| "Our platform handles the tech for your clients." | "Your clients' inventory syncs automatically — you don't manage the tech." |
| "We handle billing and payouts." | "You bill your clients retail. We invoice you wholesale. Net-30 both ways." |

#### Make Pricing Concrete

| Weak | Strong |
|------|--------|
| "Competitive wholesale pricing" | "Wholesale: $24/mo (Get Nearby), $49/mo (Get Seen), $74/mo (Get Sales). You set retail." |
| "Custom enterprise pricing" | "25+ clients? Strategic tier — white-label + 30% rev share + executive sponsor." |

#### Frame Limits Honestly

| Weak | Strong |
|------|--------|
| "Unlimited clients*" | "No client caps at any tier. Strategic adds white-label." |
| "Full platform access" | "Certified: full portal + all client features. Growth: +co-marketing + dedicated PM. Strategic: +white-label + API." |

### 5. Surface-Specific Guidance (Partner)

#### Public Partner Landing (`/partner`)
- **Headlines:** Revenue outcome + proof. "Earn 20-30% recurring on every client." Not "Join our partner ecosystem."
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
- **Empty states:** What to do + why. "Add your first client — they get 5 free products, you earn 20%."
- **Upgrade prompts:** Contextual + specific. "You have 10 clients on Certified. Growth adds dedicated PM + co-marketing budget. 25% rev share."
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
| **Certified** | Free to start. 20% recurring revenue. | • Partner portal + co-branded assets<br>• Full client feature set (Get Found → Get Sales)<br>• 9-hr free certification included | "10+ clients? Growth adds dedicated PM + 25% rev share." |
| **Growth** | Dedicated support. 25% recurring revenue. | • Everything in Certified<br>• Dedicated Partner Manager + joint GTM<br>• Co-marketing budget ($1k/qtr) | "25+ clients? Strategic unlocks white-label + 30% rev share." |
| **Strategic** | White-label ready. 30% recurring revenue. | • Everything in Growth<br>• White-label platform (your brand, your domain)<br>• Executive sponsor + API access | "50+ clients? Talk to us — custom volume terms." |

**GBP Management Add-On (All Tiers):**
> "Automated review responses + Google Posts scheduler + Media upload + Q&A management + Hours sync — all via direct Google API. Resell via BSaaS catalog at 20-30% rev share."

### 7. Channel Adaptations (Partner)

| Channel | Length | Structure | Voice Shift |
|---------|--------|-----------|-------------|
| **LinkedIn (Partner Announcements)** | 150-300 chars | Hook → agency proof → CTA | Professional peer; "agency" not "you" |
| **Partner Newsletter** | 300-500 words | One insight + one action + one metric | Direct; "You earned X" / "New: Y" |
| **Partner Portal In-App** | 90-140 chars | [Context] [Benefit] [CTA] | Actionable; "3 clients ready for upgrade → 25% rev share" |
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
**Subheadline:** Publish their flyers publicly. Sync their POS inventory to Google Maps. Earn 20–30% recurring revenue on every client.  
**Primary CTA:** Start free certification (9 hours) → `/auth/signup?package=partner_certified`  
**Secondary CTA:** Book partner demo → `#demo`

#### Trust Bar
> 50+ agencies • 500+ client locations • $2M+ partner revenue  
> Built on the same engine powering national chains

#### Three-Tier Value Stack

**Certified Partner — Free to start**  
*20% recurring revenue • Full partner portal • Co-branded assets • 9-hr certification included*  
[Get Certified Free]

**Growth Partner**  
*25% recurring revenue • Dedicated partner manager • Joint GTM planning • $1k/qtr co-marketing budget*  
[Apply for Growth]

**Strategic Partner**  
*30% recurring revenue • White-label platform (your brand, your domain) • Executive sponsor • API access*  
[Talk to Us]

#### How It Works (3 Steps)

**Step 1: Certify**  
Complete 9-hour certification (self-paced + live office hours). Free. Certificate on completion.

**Step 2: Onboard Clients**  
Claim their listing → Connect their POS (Clover/Square/NRS) → Live on Google Maps. 15 minutes per client.

**Step 3: Earn**  
20–30% recurring revenue on every client. You bill retail. We invoice wholesale. Net-30 both ways.

#### Client Outcomes (Proof)

| Agency | Clients Added | MRR Added | Client Outcome |
|--------|--------------|-----------|----------------|
| Main Street Digital | 12 | $4,200/mo | 40% more foot traffic via Google Maps |
| Local SEO Pros | 8 | $2,800/mo | 90% client retention vs 60% industry avg |
| Neighborhood Marketing | 15 | $5,100/mo | Clients get 5 free products + storefront |

> "Avg 15 min onboarding • 5-slot free start • Zero double-entry"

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
Wholesale: $24/mo (Get Nearby), $49/mo (Get Seen), $74/mo (Get Sales). You set retail — most agencies charge $49–299/mo. No hidden fees.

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
**Subheadline:** 50–75% margins on every tier. No hidden fees. Cancel anytime.

#### Pricing Table

| Platform Package | Wholesale | Suggested Retail | Your Margin | Includes |
|------------------|-----------|------------------|-------------|----------|
| **Get Found** | Free | Free (lead gen) | — | 5 products, Google listing, basic hours |
| **Get Established** | $149 one-time | $299–499 | 50–70% | Designed storefront, no catalog/checkout |
| **Get Nearby** | $24/mo | $49–99/mo | 50–75% | 75 products, Google SWIS, Google Maps |
| **Get Seen** | $49/mo | $99–199/mo | 50–75% | 200 products, designed storefront, PWA |
| **Get Sales** | $74/mo | $149–299/mo | 50–75% | Deposits, full payments, QR ordering, BOPIS |
| **Get Scale** | $149/mo | $299–499/mo | 50–70% | GBP reviews, social posting, custom domain |

#### Add-Ons (Wholesale)

| Add-On | Wholesale | Suggested Retail | Margin |
|--------|-----------|------------------|--------|
| **Launch Pack** (setup) | $149 one-time | $299–499 | 50–70% |
| **Managed+** (monthly mgmt) | $49/mo | $99–199/mo | 50–75% |
| **Multi-Location** | +$24/loc (Nearby) / +$74/loc (Sales) | +$49–149/loc | 50% |

#### Margin Calculator (Interactive)
> **Your retail price:** [$49/mo] → **Your margin:** 50% → **Your profit:** $25/mo per client  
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
- $15k+ MRR sourced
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

**Main Street Digital — 12 Clients, $4,200/mo MRR**  
*Vertical: Local social media agency • Size: 4 people • Location: Indianapolis*  

**The Challenge:**  
Clients posting flyers to Facebook/Instagram — locked behind login wall, zero Google visibility.  

**The Solution:**  
Onboarded 12 clients in 6 weeks. Connected 8 to Clover/Square POS. Activated Google SWIS.  

**Results (90 Days):**
- $4,200/mo new recurring revenue (25% rev share)
- 40% avg foot traffic increase for clients via Google Maps
- 92% client retention (vs 65% prior)
- 3 clients upgraded to Get Sales (deposit checkout)

> "The multi-client dashboard means I onboard a client in 15 minutes. Bulk POS connect saves hours. My clients see foot traffic; I see recurring revenue." — Sarah Chen, Founder  

[Read Full Case Study]

---

### 6. `/partner/resources` — Asset Library (Gated)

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
| "What's the catch on pricing?" | "Wholesale: $24/mo for Google sync + storefront. You retail at $49–99. 50%+ margin. No hidden fees. Cancel anytime." |
| "We don't want to manage billing" | "Consolidated billing — you pay us wholesale, invoice your clients retail. Or we can white-label checkout for your brand." |

---

### 7. `/partner/faq` — Expanded FAQ

#### Categories

**Getting Started**
- How long does certification take? (9 hours core, free, self-paced)
- Do I need technical skills? (No — built for marketers)
- What's the pilot program? (3 clients, 90 days, free, full features)

**Pricing & Revenue**
- What are wholesale prices? ($24–149/mo per client)
- How does rev-share work? (20–30% of client retail, paid net-30)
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
- When can I white-label? (Strategic tier: 25+ clients, $15k+ MRR)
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
1. **Claim** — Find their listing in our directory (or add it free)
2. **Connect** — Approve Clover/Square/NRS OAuth (or upload CSV)
3. **Live** — Products on their storefront + Google Maps in minutes  
**Outcome:** Client has live storefront + Google visibility. You earn 20%.  
[Watch 15-min Onboarding Demo]

#### Step 3: Earn (Month 1+)
**20–30% recurring • You bill retail • We invoice wholesale**  
- Client pays you $49–299/mo
- We invoice you $24–74/mo (net-30)
- You keep the difference (50–75% margin)
- Rev-share paid net-30 after client clears  
**Outcome:** Predictable recurring revenue. Client retention ↑.  
[Calculate Your Margin]

#### Support During Ramp
- Dedicated Slack channel (Certified+)
- Partner Manager intro call (Week 1)
- Bi-weekly office hours (live Q&A)
- Co-marketing budget unlocks at Growth (10+ clients)

---

### 10. Component Copy Patterns (Reusable)

#### PartnerTierSelector (replaces ThreePackageSelector)
| Tier | Price | Headline | 3 Bullets | CTA |
|------|-------|----------|-----------|-----|
| Certified | Free | Free to start. 20% recurring. | • Partner portal + co-branded assets<br>• Full client features (Get Found → Get Sales)<br>• 9-hr free certification | Get Certified Free |
| Growth | Qualify | 10+ clients. 25% recurring. | • Everything in Certified<br>• Dedicated PM + joint GTM<br>• $1k/qtr co-marketing budget | Apply for Growth |
| Strategic | Qualify | 25+ clients. 30% recurring. | • Everything in Growth<br>• White-label platform<br>• Executive sponsor + API | Talk to Us |

#### PartnerProofStrip (replaces MerchantProofStrip)
> "We added $4,200/mo MRR with 12 clients in 90 days. Clients see 40% more foot traffic. Our retention went from 65% to 92%."  
> — Sarah Chen, Founder, Main Street Digital (12 clients, Certified)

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
│  → 20% rev share on all clients                            │
│  → Co-branded assets unlocked                              │
│  → Pilot program: 3 clients free for 90 days               │
└────────────────────────────────────────────────────────────┘
```

---

*End of Draft Copy — All copy subject to Partner Voice Guide governance. Implementation team patches for component integration, dynamic pricing injection, and authentication flow wiring.*

---

## Engagement Communication Scripts

*All scripts governed by Partner Voice Guide. Subject to patch by implementation team. Variables in `{{BRACES}}` are injected at send time.*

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
> You earn 20% recurring revenue on every client. Certification is 9 hours, free.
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
> One client onboarding = 15 minutes. You bill $49–299/mo. We invoice you $24–74/mo. You keep the margin.
>
> Open to a quick call this week?
>
> {{sender_name}}

**Email 3 (Day 7) — Case Study**
> **Subject:** How Main Street Digital added $4,200/mo MRR
>
> Hi {{first_name}},
>
> Main Street Digital (4-person agency, Indianapolis) onboarded 12 clients in 6 weeks using VisibleShelf.
>
> Results:
> - $4,200/mo new recurring revenue (25% rev share)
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
> If it becomes one, certification is free (9 hours) and you earn 20% recurring on every client.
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
> Agencies earn 20–30% recurring. Certification free (9 hours).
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

> **Note:** {{first_name}}, saw {{agency_name}}'s work with {{vertical}} clients. We help agencies turn client flyers + POS into Google Maps revenue. 20% recurring, free cert. Connect?

---

#### 1.4 LinkedIn DM — Post-Accept (Value-First)

> Thanks for connecting, {{first_name}}.
>
> Quick observation: {{agency_name}}'s clients in {{vertical}} are posting great flyers to Facebook/IG — but they're invisible to Google search.
>
> We help agencies publish those flyers publicly + sync POS inventory to Google Maps. Agencies earn 20% recurring. Free 9-hr certification.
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
> 3. **Pilot Program** — First 3 clients free for 90 days. Full features, 20% rev share.
> 4. **Partner Manager** — {{pm_name}} will reach out Week 1 for intro call.
>
> **Your revenue math:**
> - Wholesale: $24–74/mo per client
> - You set retail: $49–299/mo
> - Your margin: 50–75%
> - Rev-share: 20% (Certified), 25% (Growth), 30% (Strategic)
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
> - 20% recurring revenue on all clients
> - Co-branded assets library
> - Pilot program: 3 clients free × 90 days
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
> {{client_name}} added to your pilot. They're on the 90-day free pilot (full features, 20% rev share).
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
> **Breakdown:**
> {{#each clients}}
> - {{name}} ({{tier}}) — ${{wholesale}} wholesale → ${{retail}} retail = ${{margin}} margin ({{rev_share}}% rev share)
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

> **Subject:** {{client_name}} ready for upgrade → 25% rev share
>
> Hi {{first_name}},
>
> {{client_name}} has hit 5/5 products on Get Found. They're ready for Get Nearby ($49/mo retail → $24/mo wholesale = $25 margin + 20% rev share).
>
> **One-click upgrade:** Partner Portal → Clients → {{client_name}} → "Upgrade to Get Nearby"
>
> At 10 clients, you unlock Growth tier: 25% rev share + dedicated PM + $1k/qtr co-marketing.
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
> - 25% recurring revenue (was 20%)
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
> {{agency_name}} hit 25 clients / $15k MRR — you qualify for **Strategic Partner** and white-label.
>
> **Strategic unlocks:**
> - 30% recurring revenue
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
- Lead with agency revenue outcome: "You earn 20-30% recurring..."
- Prices concrete: "Wholesale $24-74/mo. You set retail."
- Limits honest: "No client caps. Strategic adds white-label."

VOCABULARY_LOCK (few-shot):
User: "How do I provision a tenant?"
Agent: "You onboard a client. 15 minutes: Claim → Connect POS → Live. No provisioning needed."

User: "What's the ecosystem like?"
Agent: "Partner program has three tiers: Certified (free, 20%), Growth (10+ clients, 25%), Strategic (25+ clients, 30% + white-label)."

CONTEXT INJECTION (auto-populated per session):
- Agency: {{agency_name}} ({{client_count}} clients, {{tier}} tier)
- MRR: ${{mrr}} | Rev share: {{rev_share}}% | Wholesale: ${{wholesale_per_client}}/mo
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
Agent: "Partner Portal → Clients → 'Add Client' → Claim their listing (or add free) → Connect POS (Clover/Square/NRS OAuth or CSV) → Live. 15 minutes. You earn 20% recurring. Want me to walk you through it live? Office hours {{schedule}}."

User: "What's my margin on Get Seen?"
Agent: "Wholesale: $49/mo. You set retail — most agencies charge $99-199/mo. Your margin: 50-75%. At your current {{client_count}} clients, that's ${{calc_margin}}/mo."

User: "When do I get Growth tier?"
Agent: "10 active clients. You're at {{client_count}}. {{10 - client_count}} to go. Growth = 25% rev share + dedicated PM + $1k/qtr co-marketing budget."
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

**Events:**
- `partner_page_view` (page, section)
- `partner_cta_click` (cta_type, tier)
- `partner_certification_start` (source)
- `partner_demo_request` (tier_interest)
- `partner_agreement_download` (version)

**Attribution:**
- `utm_source=partner_landing` on all outbound links
- `?ref=partner_landing` on signup
- First-touch = partner landing; Last-touch = certification enrollment

```typescript
// Chain resolution (existing)
GET /api/organizations/:orgId/effective-capabilities
→ org's tier bag (organizations_list.subscription_tier → organization_options)
  + hero tenant's org_* feature purchases

// Agency resolution (identical)
GET /api/partner/:agencyId/effective-capabilities
→ agency's tier bag + agency portal tenant's org_* purchases
```

**No new resolver logic needed** — `EffectiveCapabilityResolver` already handles org-scoped capability aggregation.

### Package Mapping

The `get_franchised` package (org-scope, tier-null) is the **direct template for agency packages**:

| Franchised Package | Agency Package Equivalent |
|--------------------|---------------------------|
| `meta.scope: 'organization'` | Agency packages are org-scoped |
| Applies to hero tenant | Applies to agency portal tenant |
| Grants full `organization_options` module | Grants full agency management surface |
| Per-location pricing | Per-client wholesale pricing |
| Chain tiers (`chain_starter/professional/enterprise`) | Agency tiers (Certified/Growth/Strategic) |

### Data Model Reuse

```prisma
// Existing organization model — zero changes for agency
model organizations_list {
  id                 String   @id @default(cuid())
  name               String
  subscriptionTier   String   // chain_starter | chain_professional | chain_enterprise
  maxLocations       Int
  maxTotalSKUs       Int
  subscriptionStatus String
  // Agency metadata
  metadata           Json?    // { type: 'chain' | 'agency', agencyTier: 'certified' | 'growth' | 'strategic' }
}

model Tenant {
  // ... existing fields
  organizationId     String?  // Links merchant to agency (or chain)
  // Agency-specific
  metadata           Json?    // { managedByAgency: true, agencyId, packageKey, wholesalePrice }
}
```

### Partner Portal = Org Dashboard

The agency **Partner Portal** (`/partner`) is a branded variant of the existing **Organization Dashboard**:

| Org Dashboard Feature | Partner Portal Equivalent |
|-----------------------|---------------------------|
| Tenant roster (`/org/tenants`) | Client roster (`/partner/clients`) |
| Per-location tier management | Per-client package/tier management |
| Propagation controls | Bulk actions (claim, connect POS, upgrade) |
| Consolidated analytics | Aggregated client performance |
| Branding control | White-label configuration |
| Billing overview | Wholesale invoice + rev-share payouts |

### White-Label = Org Branding Control + Custom Domain

The existing `org_branding_control` + `storefront_domains_flexible` keys power white-label:

- **Custom domain** → Agency CNAME to platform (`platform.agency.com`)
- **Branding** → Logo, colors, email templates via `org_branding_control`
- **Merchant portal** → Agency-branded login at subdomain
- **OAuth** → Platform app (policy), but agency-branded consent screen

### Implementation Advantage

**Zero schema changes, zero new capability modules.** The agency program reuses:
1. `organizations_list` entity
2. `tenant.organizationId` foreign key
3. `organization_options` capability module
4. Hero tenant pattern for agency portal
5. Org-scoped package template (`get_franchised` pattern)
6. Propagation keys for bulk operations
7. Org dashboard components → Partner Portal
8. Org branding control → White-label config

The only net-new work is **portal theming, agency-specific copy, and commercial terms** — the platform engine is already built.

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
| "What's the catch on pricing?" | "Wholesale: $24/mo for Google sync + storefront. You retail at $49-99. 50%+ margin. No hidden fees. Cancel anytime." |
| "We don't want to manage billing" | "Consolidated billing — you pay us wholesale, invoice your clients retail. Or we can white-label checkout for your brand." |

---

## Appendix B: Agency Onboarding Checklist

### B.1 Pre-Signature
- [ ] Agency profile completed (size, verticals, tech stack, current tools)
- [ ] Merchant authorization process documented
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

## Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| v1.0 | 2026-12-13 | Product/Partnerships | Initial consolidated specification |

---

*This document is the single source of truth for agency engagement strategy. All partner-facing materials, contracts, enablement content, and product configuration should derive from this spec.*