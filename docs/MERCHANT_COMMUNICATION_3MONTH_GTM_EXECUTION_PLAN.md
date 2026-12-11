# Merchant Communication — 3-Month GTM Execution Plan

**Source:** `MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md` (patched, reality-grounded) + `MERCHANT_COMMUNICATION_SPEC.md` §19–21 (GTM motions, playbooks)
**Date:** 2026-12-11
**Status:** Active — integrates Phase 0 truth work with 3 GTM motions
**Horizon:** Months 1–3 (Weeks 1–12) — Foundation through PLG/Sales launch

---

## Executive Summary

This plan merges two realities:
1. **Patched plan Phase 0** (Weeks 0–2): Fixture edits, migration 395, claim-screen mirror, billing checks — **non-negotiable prerequisites**
2. **Proposed spec GTM motions** (§19–21): PLG (Motion A), Sales-Assisted (Motion B), Partner-Led (Motion C) — **revenue motions**

**Priority Order:** Phase 0 → PLG Foundation → Sales Launch → Partner Launch. Partner motion defers to Month 3+ per patched plan resource allocation (20%).

---

## Month 1: Foundation & PLG Launch (Weeks 1–4)

### Week 0–1: Phase 0 Truth Work (Blocks Everything)

| ID | Task | Owner | Done When | Gate Dependency |
|----|------|-------|-----------|-----------------|
| 0.1 | Tenant census verification | Eng (Data) | Confirmed: 0 presence, 0 commitment, 1 ecommerce, 177 directory_presence, 2 discovery, 2 omnichannel, 2 professional, 2 enterprise, 1 organization, 1 chain_starter | — |
| 0.2 | Claims verification queue | Marketing + Eng | 5 slots locked; reputation = GBP only; deposit stats cite-or-strip; indexing claim kept; expired_trial → directory_presence | 0.1 |
| 0.3 | Fixture edit (`tier-contract.json`) | Eng Lead | pricing.storefront=49; 5 display_names; 3 tiers → inactive_legacy; sku_ceilings.directory_presence=5; surface_files registered | 0.2 |
| 0.4 | Migration ~395 | Eng Lead | subscription_tiers_list updated; tenant moves (ecommerce→omnichannel); 5 bsaas_catalog rows (launch_pack, managed_plus, established_storefront, established_storefront_annual, custom_domain_addon); grant wiring per migration 367 | 0.3 |
| 0.5 | Regenerate contract artifacts | Eng Lead | `sync-fixture-modules.cjs`, `gen-tier-doc-blocks.cjs --write`, `prisma:generate` | 0.4 |
| 0.6 | Claim-screen remap | Eng (Frontend) | ENTRY_PRESENCE_MODES, SurfacePicker, SeedMatchCard, TierRecap offer 5 packages + Established; signup wizard realigned | 0.5 |
| 0.7 | Billing mapping check | Eng (Billing) | SubscriptionBillingService derives from tier row; per-location line items feasibility confirmed | 0.5 |
| 0.8 | Metrics baseline instrumentation | Eng (Data) | Events: claim, connect, upgrade, addon_attach, trial_start, trial_expire, page_view | 0.5 |
| 0.9 | Product-free storefront audit (D5) | Eng + Design | Editorial/immersive layouts render with zero products; capability keys enumerated; one-time grant durable | 0.5 |
| 0.10 | Founding Merchant kickoff (D6) | Marketing | Pioneer recruitment activated; founding_merchant coupon/grant path instrumented; merchant_proof CMS schema deployed (Appendix B) | 0.5 |
| 0.11 | Banned-phrase lint | Eng (Frontend) | Vitest guard + 4 new phrases; SWIS definition fixed | 0.5 |
| 0.12 | Copy governance (D7 hybrid) | Marketing | NARRATIVE_COPY_APPROVAL_MATRIX.md active; SALES_COPY_REGISTER.md created (10 phrases) | 0.5 |
| **0.5.1–0.5.10** | **Patched Plan Gap Closure** | **Various** | **All 10 operator rulings implemented** (see execution plan §0.5) | **0.1–0.12** |

**Phase 0 Gate:** `pnpm test` + `pnpm checkapi` + `pnpm checkweb` green; contract suites pass against new fixture.

---

### Week 1–2: Phase 1 Components (Parallel with Phase 0 Tail)

| ID | Component | Owner | Acceptance |
|----|-----------|-------|------------|
| 1.1 | `PUBLIC_PRICING.ts` (5 sub + established) | Eng (Frontend) | Exports corePackages, addOns, multiLocation; no hardcoded literals |
| 1.2 | `PackageSelector.tsx` (5 halos + Established card) | Eng + Design | Renders Free/Nearby/Seen/Sales/Scale + one-time card; "Recommended" on Seen |
| 1.3 | `AddOnsStrip.tsx` | Eng | Launch Pack, Managed+, Custom Domain, Multi-Location; distinct visual style |
| 1.4 | `MerchantProofStrip.tsx` | Eng | Real CMS data only; graceful empty state; incentive_disclosed badge |
| 1.5 | `TrialTermsCard.tsx` | Eng | 14-day no-card → Get Found read-only; ILL-05 state diagram |
| 1.6 | `CapabilityMatrixModal.tsx` | Eng | 5-package comparison; accessible |
| 1.7 | `ServiceLayerStrip.tsx` | Eng | 6 layers with tier badges (ILL-10 icons) |
| 1.8 | `CommerceFAQ.tsx` | Eng | 7 Q&As; gated on 0.2 deposit verdict |
| 1.9 | `/getting-started` page | Eng + Design | Hero + 3-step timeline (ILL-04) + help panel |
| 1.10 | POS-neutral find/replace | Eng | 100% coverage PR; 20 key pages manual review |
| 1.11 | Seed email/SMS drip (4+2) | Marketing Ops | Sequences in platform; test sends tracked |
| 1.12 | Illustrations ILL-01,02,05,09,10 | Design Lead | SVGs in repo; Figma handoff; Hallmark skill per §15.3 |

**Phase 1 Gate:** All components in Storybook; unit tests pass; no "Clover-first" language; seed drips sending.

---

### Week 2–3: Phase 2 Core Pages + PLG Soft Launch

| ID | Page | Changes | Owner |
|----|------|---------|-------|
| 2.1 | Homepage (`/`) | 3 hero phrases; renamed pillars; ProofStrip + ServiceLayers | Eng + Design |
| 2.2 | `/features` | 5 packages + AddOnsStrip + Modal + Proof + ServiceLayers | Eng |
| 2.3 | `/place/about` | Triad→PackageSelector+AddOns+ServiceLayers+Proof+TrialCard | Eng |
| 2.4 | `/why-visibleshelf` | TL;DR banner + Proof + ServiceLayers | Eng |
| 2.5 | Cross-link audit | Every page → `/getting-started`, selector, trial terms | Eng + Marketing |

**PLG Soft Launch Checklist (Week 3):**
- [ ] SEO: 10 priority pages indexed (`/getting-started`, `/features`, vertical guides)
- [ ] SEM: "free business listing" + "Google Business Profile claim" campaigns live ($2k test budget)
- [ ] Seed drip: Email #1–2 + SMS #1 sending to top 500 seeds; open/click tracked
- [ ] Referral program: Double-sided incentive coded; tracking in Mixpanel
- [ ] Analytics: Claim, Connect, Upgrade, AddOnAttach events verified in dashboard
- [ ] Founder: 5 seed calls completed (top 50 list from scoring model)

---

### Week 3–4: Phase 3 Feature Pages + Seed Engine Harden

| ID | Page | Owner |
|----|------|-------|
| 3.1 | `/features/catalog` (+ ILL-03 four paths) | Eng |
| 3.2 | `/features/visibility` | Eng |
| 3.3 | `/features/storefront` | Eng |
| 3.4 | `/features/commerce` (+ CommerceFAQ + ILL-06/07) | Eng |
| 3.5 | `/features/multi-location` (pricing + ILL-08) | Eng |

**Seed Engine Hardening (Week 4):**
- [ ] Seed scoring model v1 in production (search vol × category comp × loc count × data completeness)
- [ ] Claim attribution fields in DB (channel: email/SMS/direct/organic/partner)
- [ ] Suppression lists loaded (claimed, bounced, opted-out, DNC)
- [ ] Direct mail: Top 100 seeds postcards printed/mailed
- [ ] Retargeting: Meta/Google pixel on claim page; audiences built
- [ ] Founder: 15 seed calls completed; 5 demos booked; 2 pilots launched

---

## Month 2: PLG Scale + Sales Launch (Weeks 5–8)

### Week 5–6: PLG Optimization + Sales Foundation

| Motion | Focus | Key Activities | Owner |
|--------|-------|----------------|-------|
| **PLG (A)** | Funnel optimization | Weekly funnel review: claim→connect→upgrade drop-offs; A/B test hero, package cards, CTAs | Growth + Eng |
| **PLG (A)** | Add-on attach | In-app prompts at value moments (5th product, 100th storefront view); trial-end Managed+ offer | Product + Marketing |
| **PLG (A)** | Seed engine v2 | Score model refinement; direct mail top 100; retargeting optimization; partner referrals | Growth + Sales |
| **Sales (B)** | Team hire/onboard | AE + SE hired; audit template + proposal builder ready | Founder + CoS |
| **Sales (B)** | Pilot program | 10 target chains identified; 30-day pilot with waived Launch Pack | Sales AE |
| **Sales (B)** | Case studies | 3 deep dives published to `/customers/[slug]` | Marketing |

**Month 2 PLG Targets:**
- 500 claims/mo (from seed engine + organic)
- 50 paid subscriptions (8–12% free→paid at 90 days)
- $10k MRR (blended PLG + early Sales)
- 15% Launch Pack attach, 10% Managed+ attach

**Month 2 Sales Targets:**
- 10 pilot programs launched
- 3 closed-won at Get Sales + Managed+
- Pipeline: $50k ARR qualified

---

### Week 7–8: PLG Content Sprint + Sales Motion Live

| Activity | Owner | Deliverable |
|----------|-------|-------------|
| SEO content sprint (50 pages) | Marketing | Vertical guides, POS setup, local SEO — indexed |
| SEM campaign optimization | Marketing Ops | CAC <$50; ROAS >3x |
| Email nurture: claim→connect→upgrade | Marketing Ops | 7-sequence flow live; open >35%, click >8% |
| Founder seed calls | Founder | 2/day → 40 calls; 15 demos, 8 pilots, 5 closed |
| Partner portal v1 | Eng (Partner) | Sandbox, docs, deal reg, co-branded assets live |
| Agency certification launch | Partner Lead | 20 agencies in cohort 1; curriculum in Notion |

---

## Month 3: Partner Launch + Optimization (Weeks 9–12)

### Week 9–10: Partner Motion (C) Launch

| Channel | Action | Owner | Target |
|---------|--------|-------|--------|
| **POS Vendors (Tier 1)** | Clover/Square/NRS ISV applications submitted; executive intros | Founder + Partner Lead | 3 applications |
| **Agency Networks** | Certification cohort 2 (20 agencies); co-branded case studies | Partner Lead | 20 certified |
| **Marketplaces** | Faire/Abound BD outreach; joint merchant webinar | Partner Lead | 2 listings |
| **Vertical SaaS** | 10 platforms technical discovery; integration guides | Partner Lead | 10 discovery calls |
| **Associations** | NGA/NACDS/NACS speaking proposals submitted | Marketing | 3 slots |

**Founder Partner Acceleration (Month 3):**
- Tier 1: Quarterly exec sync scheduled; "State of Local Retail" report outlined
- Tier 2: Monthly "Founder Office Hours" (30 min AMA) launched
- Tier 3: Bi-monthly integration demo day scheduled

---

### Week 11–12: Optimization & Scale Systems

| Focus | Activity | Owner | Cadence |
|-------|----------|-------|---------|
| **Funnel** | Weekly funnel review; A/B test results → implement winners | Growth + Eng | Weekly |
| **Add-on attach** | In-app prompt optimization; trial-end Managed+ free 14-day | Product + Marketing | Bi-weekly |
| **Seed engine** | Score model v3; direct mail top 500; retargeting lookalikes | Growth + Sales | Weekly |
| **Partner pipeline** | Monthly review; co-marketing calendar; certification cohort 3 | Partner Lead | Monthly |
| **Investor pipeline** | Monthly update; 10 new intros; data room refresh | Founder + CoS | Monthly |
| **Launch Pack/Managed+ ops** | Ops lead hired; SOPs templated; capacity dashboard live | Founder + Ops | Month 3 |
| **Merchant proof** | 10 real stories collected; 5 case studies published | Marketing | Month 3 |

---

## North Star Dashboard — Month 3 Targets

| Metric | Month 1 | Month 2 | Month 3 | Motion Driver |
|--------|---------|---------|---------|---------------|
| Total Merchants (claimed + paid) | 500 | 2,000 | 5,000 | PLG |
| Paid Subscriptions | 20 | 100 | 1,200 | PLG + Sales |
| MRR | $1k | $15k | $180k | Blended |
| Launch Pack Attach | 10% | 20% | 25% | All |
| Managed+ Attach | 5% | 10% | 15% | All |
| Net Revenue Retention | — | >100% | >105% | Sales + Managed+ |
| Partner-Sourced MRR | 0% | 5% | 30% | Partner |
| Directory Listings | 5,000 | 15,000 | 25,000 | PLG |

---

## Resource Allocation (3-Month View)

| Role | Month 1 | Month 2 | Month 3 | Notes |
|------|---------|---------|---------|-------|
| **Founder** | Phase 0 sign-off, hiring, pitch assets, seed calls (10/wk) | Seed calls (10/wk), partner exec syncs, pilot workshops | Investor outreach, board, merchant advisory, partner acceleration | 10–15 hrs/wk |
| **Chief of Staff** | CRM, tracker, calendar, assets, intro tracking | Founder ops, monthly update, investor pipeline | Partner/investor pipeline hygiene | Full-time |
| **Eng Lead** | Architecture, Phase 0 migration, constants | Page implementation, find/replace | Deploy, analytics, A/B infra | 1 FTE |
| **Frontend Eng (2)** | Components, Storybook, tests, Phase 0 claim-screen | Page builds, feature pages, A/B tests | Optimization, partner portal v2 | 2 FTE |
| **Design Lead** | Illustration briefs (10), system, Phase 1 components | Page design, remaining illustrations (ILL-03,04,06,07,08) | Marketing assets, case studies | 1 FTE |
| **Marketing Lead** | Drip sequences, proof CMS, Phase 0 copy governance | SEO content, SEM, referral, nurture, PLG launch | Launch, funnel, proof collection | 1 FTE |
| **Marketing Ops** | Email/SMS platform, seed lists, Phase 0 claims queue | Drip optimization, retargeting, seed engine v2 | Seed engine v3, direct mail | 1 FTE |
| **Partner Lead** | Portal v1, partner list, Tier 1 applications | Applications, certification, BD, co-marketing | Co-sell, pipeline, cohort 3 | 1 FTE |
| **Sales (Inside)** | — | Seed outbound, top 50, demos, pilots | Demos, pilots, handoff to AE | 1 FTE (M2+) |
| **Ops (Launch/Managed+)** | — | — | Hire Month 2; SOPs, capacity, waitlist | 1 FTE (M2+) |
| **Data/Analytics** | Event schema, Mixpanel, Phase 0 metrics baseline | Dashboards, alerts, funnel analysis | Scoring model, attribution, North Star | 0.5 FTE |

---

## Decision Gates (Go/No-Go)

| Gate | Timing | Criteria | If No-Go |
|------|--------|----------|----------|
| **Phase 0 → 1** | End Week 1 | All 0.1–0.12 + 0.5.1–0.5.10 ✅; tests green | Extend Phase 0 by 1 week |
| **Phase 1 → 2** | End Week 2 | All Phase 1 components in Storybook; no P0 bugs | Extend Phase 1 by 1 week |
| **Phase 2 → 3** | End Week 3 | Core pages pass a11y + mobile + perf (LCP <2.5s) | Fix perf/a11y before proceeding |
| **Phase 3 → Launch** | End Week 4 | Staging = Prod parity; analytics verified; launch checklist 100% | Delay launch; do not ship broken |
| **Launch → Scale** | End Month 1 | 500 claims, 50 paid, $10k MRR, 3 partner LOIs | Diagnose: traffic? conversion? product? Iterate |
| **Month 2 → 3** | End Month 2 | 2k merchants, 100 paid, $15k MRR, 10 pilots | Diagnose PLG/Sales motion; adjust resource allocation |
| **Month 3 Review** | End Month 3 | 5k merchants, 1.2k paid, $180k MRR, 30% partner-sourced | Board deck: CAC/LTV by motion; Series A readiness |

---

## Risk Register — Top 5 with Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| **Phase 0 migration breaks trial expiration** | High | Critical | 0.5.1–0.5.2 rulings locked; migration 395 tested in staging with trial tenants |
| **Launch Pack/Managed+ ops capacity exceeded** | High | High | Waitlist if >2 weeks delivery; hire ops lead Month 2; productize SOPs Month 3 |
| **PLG free→paid conversion <8%** | Medium | High | Tighten activation (require 1 inventory connection); in-app prompts at value moments |
| **Partner channel conflict (direct vs partner)** | Medium | Medium | Clear rules: partner owns relationship; deal registration protects both |
| **Illustration bottleneck (10 SVGs)** | Medium | High | Design Lead owns all; Hallmark skill generates line-art; placeholders for dev |

---

## Quick-Start Checklists

### Daily (Founder)
- [ ] 2 seed calls (15 min each)
- [ ] 1 partner exec touch (async or call)
- [ ] Review Chief of Staff daily brief (intros, replies, calendar)

### Weekly (Team)
- [ ] Monday: Funnel review (30 min) — claim→connect→upgrade→add-on
- [ ] Tuesday: Partner pipeline (30 min) — stages, blockers, next actions
- [ ] Wednesday: Investor update draft (Founder + CoS, 30 min)
- [ ] Thursday: Content/SEO review (Marketing, 30 min)
- [ ] Friday: Retro + Phase gate check (All leads, 45 min)

### Monthly (Leadership)
- [ ] North Star dashboard review
- [ ] Partner agreement status
- [ ] Investor pipeline + data room refresh
- [ ] Launch Pack/Managed+ capacity + quality
- [ ] Merchant proof collection status
- [ ] Budget vs. actual (CAC, LTV, burn)

---

## Communication Templates (Starter)

**Seed Email #1 (Day 1):**
> Subject: Your VisibleShelf listing is live — claim it in 2 minutes
>
> Hi [Name],
>
> We've created a free listing for [Business Name] at [Address] using public information. It's live now at visibleshelf.com/directory/[slug].
>
> Claim it free: [link] — takes 2 minutes. You'll control your hours, photos, description, and 5 free product slots.
>
> Questions? Reply to this email — I read every one.
>
> — [Founder Name], Founder

**Monthly Investor Update (1-pager):**
> **VisibleShelf — [Month] Update**
>
> **Metrics:** Merchants: X | Paid: Y | MRR: $Z | NRR: % | CAC: $ | LTV: $
>
> **Wins:** [3 bullets]
>
> **Asks:** [3 bullets: e.g., "Intro to Square VP Partnerships", "Intro to 2 vertical SaaS angels", "Follow-on signal"]
>
> **Pipeline:** [Partner: $X | Sales: $Y | PLG: $Z]
>
> **Cash:** $[X] runway [Y] months

---

## Appendix: Phase 0.5 Operator Rulings (Locked 2026-12-11)

| # | Decision | Ruling |
|---|----------|--------|
| 0.5.1 | `expired_trial` repoint | `directory_presence` (Get Found) |
| 0.5.2 | Trial wrapper remap | All demoted → `trial_discovery` (Get Nearby) |
| 0.5.3 | SKU ceiling enforcement | Phase 1: UI only (render "5 slots"); enforcement backlogged |
| 0.5.4 | Wizard copy author | Marketing owns `SIGNUP_WIZARD_COPY.md` (matrix gate) |
| 0.5.5 | Illustration ownership | Design Lead owns all 10 (Hallmark skill, §15.3) |
| 0.5.6 | Profile claiming audit | Engineering grep (2hr); output `CLAIM_PLATFORM_AUDIT.md` |
| 0.5.7 | `merchant_proof` schema | Adopt proposed Appendix B exactly; seed 10 founding merchants |
| 0.5.8 | Custom domain grant | Mirror `gbp_managed_service` pattern (migration 367) |
| 0.5.9 | Per-location billing | Run 0.7 check first; defer UI if billing can't support |
| 0.5.10 | Sales copy register | Minimal `SALES_COPY_REGISTER.md` (10 divergent phrases) |

---

**Next Action:** Phase 0 kickoff — assign owners, set calendar, begin tenant census (0.1) and claims verification (0.2) in parallel.