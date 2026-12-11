# VisibleShelf Merchant Communication Specification
## Supersedes: HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC & All Prior Redesign Specs

**Version:** 2.0  
**Date:** 2026-12-10  
**Status:** Active — replaces all prior marketing copy/structure specs  
**Scope:** All merchant-facing marketing pages, tier communication, onboarding narrative, and trust-building surfaces

---

## Executive Summary

This specification addresses the **vagueness, friction, and trust gaps** identified in the 2026-12-10 assessment, now informed by the platform's full scope: **a local presence management suite** spanning directory listings, product catalogs, profile claiming (Google/Facebook/Yelp), review/reputation management, inventory visibility, and commerce — delivered via one-time setup, subscriptions, and maintenance services.

**Guiding Principle:** *A merchant should understand what they get, what it costs, what happens next, and why they can trust us — within 90 seconds of landing on any page.*

---

## 1. Platform Scope — The Complete Picture

### 1.1 Service Layers (Internal Taxonomy)
| Layer | What It Is | Merchant Language |
|-------|------------|-------------------|
| **Presence** | Directory listing, profile claiming (Google, Facebook, Yelp, Apple Maps, Bing), hours/NAP sync | "Your business on every map" |
| **Reputation** | Review monitoring, review requests, response templates, sentiment tracking, competitor benchmarking | "Reviews managed, reputation protected" |
| **Catalog** | POS sync (Clover/Square/NRS), CSV/manual entry, barcode scanning, product enrichment (images, specs, nutrition), Google Shopping feeds | "Your products, searchable" |
| **Storefront** | PWA storefront on platform subdomain or custom domain, editorial/immersive layouts, store maps, SEO | "Your storefront, no developer needed" |
| **Commerce** | Deposit checkout (commitment model), full payment, BOPIS/curbside, order dashboard, no marketplace commission | "Sell online, pickup at counter" |
| **Multi-Location** | Org accounts, inheritance, per-location upgrades, consolidated analytics, brand control | "Scale without copying work" |

### 1.2 Delivery Models
| Model | Description | Examples |
|-------|-------------|----------|
| **Self-Serve Subscription** | Merchant manages everything in dashboard | All tiers below |
| **Done-For-You Setup** | One-time fee: we claim profiles, sync catalog, configure storefront | "Launch Pack" add-on |
| **Managed Maintenance** | Monthly: we monitor reviews, update hours, sync catalog changes, refresh content | "Managed+" add-on |

> **Key Insight:** The platform wears many hats. Communication must make this *modular* — merchants buy what they need, layer by layer.

---

## 2. Tier & Pricing Architecture — Modular Core + Add-Ons

### 2.1 Current State (Problem)
- 7 tiers across 2 layers (presence/commerce) with confusing names
- Prices hidden behind `money('key')` variables
- Capability matrix exposed as primary decision tool
- Services (setup, management) not surfaced in marketing

### 2.2 New Architecture: Three Core Subscriptions + Service Add-Ons

#### Core Subscriptions (Monthly)
| Package | Price | Core Promise | Includes |
|---------|-------|--------------|----------|
| **Get Found** | **Free** | "Your business on every map — claimed, verified, discoverable" | Directory listing, profile claiming (Google/FB/Yelp/Apple/Bing), NAP sync, hours, 5 product slots, owner description, WhatsApp/phone, review monitoring (read-only) |
| **Get Seen** | **$49/mo** | "Your products on Google + your storefront + reviews managed" | Everything in Get Found + Google Search/Shopping/Maps (75 products), platform storefront PWA (200 products), subdomain, review requests & response templates, sentiment alerts, competitor benchmarking |
| **Get Sales** | **$149/mo** | "Deposit checkout + full commerce at your counter + full reputation" | Everything in Get Seen + Google (200 products), custom domain included, deposit checkout, full online payment, BOPIS/curbside, order dashboard, review auto-responses, priority support |

#### Service Add-Ons (Optional, Any Tier)
| Add-On | Price | What It Covers |
|--------|-------|----------------|
| **Launch Pack** | **$299 one-time** | We claim all your profiles, sync your catalog (POS/CSV), configure storefront, set up review templates — you approve, we execute |
| **Managed+** | **$99/mo** | We monitor reviews daily, respond using your templates, update hours/NAP changes, refresh catalog seasonally, quarterly health report |
| **Multi-Location** | **+$49/location (Seen) / +$149/location (Sales)** | Org baseline + per-location upgrades, consolidated analytics, brand control |

> **Rule:** Every page shows the three core packages. Add-ons appear as "Boost your plan" section below packages. Capability matrix moves to "Compare All Details" modal.

### 2.3 Pages Affected
| Page | Changes |
|------|---------|
| `/features` (page.tsx) | Replace tier ladder with three core packages + add-ons section; move capability matrix to modal |
| `/features/page.tsx` | Pricing section → three-package cards + add-on cards with real prices |
| `/why-visibleshelf/page.tsx` | CTA buttons → route to three-package selector |
| `/place/about/PlaceAboutClient.tsx` | Triad section → three core packages + add-ons strip |
| `/features/catalog/page.tsx` | Hero CTAs → three-package selector |
| `/features/visibility/page.tsx` | Hero CTAs → three-package selector |
| `/features/storefront/page.tsx` | Hero CTAs → three-package selector |
| `/features/commerce/page.tsx` | Hero CTAs → three-package selector |
| `/features/multi-location/page.tsx` | CTA → self-serve multi-location pricing + add-ons |

### 2.4 New Components Required
- **`ThreePackageSelector`** — core packages (Free/$49/$149) with feature bundles
- **`AddOnsStrip`** — horizontal scroll: Launch Pack ($299), Managed+ ($99/mo), Multi-Location (per-location)
- **`CapabilityMatrixModal`** — detailed comparison for power users

### 2.5 Illustration Requirements
- **Package comparison** — three expanding halos: pin (Found) → pin+storefront+stars (Seen) → pin+storefront+stars+checkout (Sales)
- **Add-on cards** — distinct visual style (rounded, lighter border) to differentiate from core packages

---

## 3. Pricing Transparency — Real Dollars Everywhere

### 3.1 Requirement
**No hidden prices.** Every price displays as real currency: `$0`, `$49/mo`, `$149/mo`, `$299 one-time`, `$99/mo`, `+$49/location`. No `money('key')` abstractions in merchant-facing code.

### 3.2 Implementation
- Create `PUBLIC_PRICING` constant in `lib/tiers/public-pricing.ts` with actual dollar values for core packages + add-ons
- All marketing components import from this single source
- Contract suites validate against public prices

### 3.3 Multi-Location Pricing (Published)
- **Get Seen + Multi-Location:** $49/mo base + $49/mo per additional location
- **Get Sales + Multi-Location:** $149/mo base + $149/mo per additional location
- **Managed+ Multi-Location:** $99/mo base + $29/mo per additional location
- **10+ locations:** "Talk to us" link (volume discount)

---

## 4. POS-Neutral Language — Equal Weight for All Integration Paths

### 4.1 Current Bias
- "Clover" mentioned 15+ times across marketing pages
- "Square" mentioned 3-4 times
- NRS, CSV, manual entry feel like footnotes

### 4.2 New Standard: "Connect Your Way" Framework
Every integration reference uses this exact pattern:
> **"Connect your inventory — Clover, Square, NRS pricebook, or your own spreadsheet. You only need the one you have."**

### 4.3 Pages Affected — Find/Replace Pass
| Page | Current Clover-Heavy Language | Replacement |
|------|------------------------------|-------------|
| `/features` (hero, line 241) | "connect your Clover POS or catalog to Google" | "connect your inventory — Clover, Square, NRS pricebook, or your own spreadsheet — to Google" |
| `/why-visibleshelf` (line 64) | "Your store's website... Connect your inventory, from Clover POS to Google" | "Your store's website... Connect your inventory — Clover, Square, NRS pricebook, or your own spreadsheet — to Google" |
| `/place/about` (lines 142, 211, 402, 610) | Multiple Clover-first references | Apply "Connect Your Way" pattern |
| `/features/catalog` (CatalogSections lines 182-211) | Clover listed first, others follow | Reorder: "Clover, Square, NRS, Manual, CSV" consistently |
| `/features/commerce` (CommerceCta, hero) | "Clover POS to Google" | "Your POS to Google" |
| All FeatureSubnav components | "Clover integration" badge | "POS integration" badge |
| Profile claiming references | "Google Business Profile" | "Google, Facebook, Yelp, Apple Maps, Bing — everywhere shoppers look" |

### 4.4 New Illustration: "Four Paths, One Catalog"
- **Location:** `/features/catalog` page, new section after Quick Start
- **Visual:** Four equal-width cards: Clover logo, Square logo, NRS logo, CSV/Spreadsheet icon. Arrows converge to single "Structured Product Truth" cylinder. Caption: "Every path ends at the same catalog. Pick the one you have."

---

## 5. Service Layer Communication — Making the Hats Visible

### 5.1 Current Gap
Profile claiming, review management, reputation management, done-for-you setup, and managed maintenance are invisible in marketing copy.

### 5.2 New Component: `ServiceLayerStrip`
Horizontal strip showing 6 service layers with icons, shown on homepage, `/features`, `/place/about`, `/why-visibleshelf`:

```
┌─────────┬─────────┬─────────┬─────────┬─────────┬─────────┐
│  📍     │  ⭐     │  📦     │  🏪     │  💳     │  🏢     │
│Presence │Reputation│ Catalog │Storefront│Commerce │Multi-Loc│
│Free     │Seen+    │Seen+    │Seen+    │Sales    │Seen/Sales│
└─────────┴─────────┴─────────┴─────────┴─────────┴─────────┘
```

### 5.3 Service Layer Definitions (Merchant Language)
| Layer | One-Liner | Where It Lives |
|-------|-----------|----------------|
| **Presence** | "Claim your business on Google, Facebook, Yelp, Apple Maps, Bing — free, forever" | Get Found (Free) |
| **Reputation** | "Review requests, auto-responses, sentiment alerts, competitor benchmarking" | Get Seen ($49) + Get Sales ($149) |
| **Catalog** | "POS sync, barcode scanning, product enrichment, Google Shopping feeds" | Get Seen ($49) + Get Sales ($149) |
| **Storefront** | "Your PWA storefront on your subdomain or domain — no developer" | Get Seen ($49) + Get Sales ($149) |
| **Commerce** | "Deposit checkout, full payment, BOPIS, order dashboard — no marketplace fees" | Get Sales ($149) |
| **Multi-Location** | "Org baseline, per-location upgrades, consolidated analytics" | Add-on (per location) |

### 5.4 Profile Claiming Specifics
- **Copy:** "We claim your profiles on Google, Facebook, Yelp, Apple Maps, Bing — you verify, we do the paperwork"
- **Get Found (Free):** Self-serve claiming wizard for all 5 platforms
- **Launch Pack ($299):** We submit claims, handle verification callbacks, resolve conflicts
- **Managed+ ($99/mo):** We monitor for duplicate listings, hours drift, photo updates

### 5.5 Review/Reputation Management Specifics
| Feature | Get Found | Get Seen | Get Sales | Managed+ |
|---------|-----------|----------|-----------|----------|
| Review monitoring (read) | ✓ | ✓ | ✓ | ✓ |
| Review requests (SMS/email) | ✗ | ✓ | ✓ | ✓ (we send) |
| Response templates | ✗ | ✓ | ✓ | ✓ (we respond) |
| Auto-response rules | ✗ | ✗ | ✓ | ✓ (we manage) |
| Sentiment alerts | ✗ | ✓ | ✓ | ✓ (we triage) |
| Competitor benchmarking | ✗ | ✓ | ✓ | ✓ (quarterly report) |
| Duplicate listing cleanup | ✗ | ✗ | ✗ | ✓ |

---

## 6. Merchant Proof — Social Proof System

### 6.1 Current Gap
Zero testimonials, case studies, merchant logos, or quantified outcomes on any marketing page.

### 6.2 New Component: `MerchantProofStrip`
Reusable strip showing 3-4 merchant proof cards with service layer badges:

```
┌─────────────────────────────────────────────────────────────┐
│  "We claimed 47 profiles in one week. Launch Pack saved      │
│   us 40 hours. Now our hours are right everywhere."         │
│  — Maria, Owner, La Tienda Latina (3 locations, Houston)   │
│  [Get Seen + Launch Pack]  ●●● 4.9★  Presence, Reputation  │
├─────────────────────────────────────────────────────────────┤
│  "Finally, my specialty spices show up on Google Maps.      │
│   Customers walk in saying 'I found you on Maps.'"          │
│  — James, Spice Merchant, Single location, Austin           │
│  [Get Seen]  ●●● 4.8★  Presence, Catalog, Storefront       │
├─────────────────────────────────────────────────────────────┤
│  "Deposit checkout cut no-shows to near zero.              │
│   Managed+ means I never worry about reviews."              │
│  — Sarah, Corner Market, Single location, Denver            │
│  [Get Sales + Managed+]  ●●● 5.0★  All layers              │
└─────────────────────────────────────────────────────────────┘
```

### 6.3 Placement Rules
| Page | Placement |
|------|-----------|
| `/` (homepage) | Below NarrativeSpineBand, above PlatformHomeClient |
| `/features` | After hero, before Capability Chapters |
| `/why-visibleshelf` | After WhySections, before Platform North Star |
| `/place/about` | After "Three Growth Tiers" triad, before Listing Provenance |
| `/features/catalog` | After CatalogSections, before Related Surfaces |
| `/features/visibility` | After VisibilitySections, before Related Surfaces |
| `/features/storefront` | After StorefrontSections, before Related Surfaces |
| `/features/commerce` | After CommerceModelSections, before CTA band |
| `/features/multi-location` | After MultiLocationSections, before Related Surfaces |

### 6.4 Data Source
- New CMS collection: `merchant_proof` with fields: quote, name, role, location_count, city, state, package, addons[], layers[], rating, product_count, logo_url, headshot_url
- If real merchants unavailable at launch: use anonymized composites labeled "Composite example based on real merchant outcomes"

---

## 7. Onboarding Clarity — "What Happens Next" Page

### 7.1 New Page: `/getting-started`
**Purpose:** Single page answering "What do I actually do? How long? What if I get stuck?"

### 7.2 Page Structure
```
Hero: "From claim to live in 3 steps — most stores are live in under an hour"

Step 1: Claim (2 minutes)
  ├─ Find your store in directory
  ├─ Verify phone/email
  └─ Free. Forever. No credit card.

Step 2: Connect (5-15 minutes self-serve, or we do it with Launch Pack)
  ├─ Choose your path: Clover / Square / NRS / Manual / CSV
  ├─ Wizard walks you through each
  └─ First 5 products free

Step 3: Go Live (minutes to days)
  ├─ Directory + profiles: instant
  ├─ Platform storefront: instant
  ├─ Google indexing: 2-14 days (Google controls timing)
  └─ You choose: Free / $49 / $149 + add-ons

┌────────────────────────────────────────────────────┐
│  Need help?                                        │
│  ▸ Free 15-min setup call with a retail specialist │
│  ▸ Launch Pack ($299): we do the setup for you     │
│  ▸ Managed+ ($99/mo): we handle ongoing maintenance│
│  ▸ Live chat in dashboard (M-F 9-6 ET)             │
│  ▸ Video walkthroughs for each POS path            │
└────────────────────────────────────────────────────┘

What if I don't upgrade after trial?
  → Your listings stay live (read-only). Export anytime.
```

### 7.3 Pages Linking to `/getting-started`
All marketing pages + `/auth/signup`, trial expiration emails, onboarding emails

### 7.4 Illustration Requirements
- **Step timeline illustration** — Claim (2m) → Connect (5-15m or Launch Pack) → Live (instant to days)
- **Service icons** — calendar (setup call), rocket (Launch Pack), shield (Managed+), chat bubble, play button

---

## 8. Commitment Commerce — Objection-Handling FAQ

### 8.1 Current Gap
CommerceModelSections explains the model well but doesn't address merchant fears.

### 8.2 New Section: `CommerceFAQ` Component
Placed after "Shopper's Decision Journey" in `/features/commerce`

### 8.3 FAQ Content
| Question | Answer Summary |
|----------|----------------|
| **"Won't deposits scare customers away?"** | Data: 85%+ completion rate. Deposit = commitment, not barrier. Shoppers *want* to reserve hot items. |
| **"What if the customer doesn't show up?"** | You keep the deposit (default 15%). Platform takes 20% of deposit only. You're never the loser. |
| **"What about returns/exchanges?"** | Full refund to original payment (deposit + balance paid in-store). Processed from your dashboard. |
| **"What if my staff forgets to collect the balance?"** | Dashboard shows "Balance due at pickup" flag. Shopper gets reminder. You can collect before handoff. |
| **"Can I set different deposit % per product?"** | Yes. Default 15%. Configurable 5-50% per item or category. High-value = higher deposit. |
| **"Does this work for phone/in-person orders too?"** | Yes. Create deposit order from dashboard for any channel. Same protection. |
| **"What if I want full payment online instead?"** | Get Sales ($149/mo) includes both deposit AND full payment paths. Shopper chooses. |

---

## 9. Trial & Downgrade Transparency

### 9.1 New Component: `TrialTermsCard`
Shown on: `/features` pricing, `/auth/signup`, trial expiration modals, `/getting-started`

### 9.2 Content
```
┌────────────────────────────────────────────────────────────┐
│  14-Day Free Trial — No Credit Card Required               │
├────────────────────────────────────────────────────────────┤
│  ✓ Full access to your chosen package + add-ons            │
│  ✓ Real inventory, real storefront, real Google sync       │
│  ✓ Cancel anytime during trial — no charge                 │
├────────────────────────────────────────────────────────────┤
│  After Trial (if you don't upgrade):                       │
│  → Your listings STAY LIVE on directory & Google           │
│  → Your storefront STAYS ONLINE (read-only)                │
│  → You CANNOT: add/edit products, sync new changes         │
│  → You CAN: export all data anytime (CSV, JSON)            │
│  → Upgrade anytime to restore full editing                 │
└────────────────────────────────────────────────────────────┘
```

---

## 10. Multi-Location — Growth Path for Single Stores

### 10.1 Changes to `/features/multi-location`
- **Hero:** "Operate many locations without copying work — or start with one and scale when you're ready"
- **Add section:** "Single store today? Same platform. When you open location #2, just add it to your org — baseline tier applies automatically, upgrade individually."
- **Pricing:** Show per-location prices inline for Seen/Sales + Managed+ add-on
- **CTA:** "Add a location to your org" (logged in) / "Start with Get Seen, scale later" (not logged in)

---

## 11. Homepage — Narrative Tightening

### 11.1 LandingHero.tsx
- **Reduce CAPABILITIES to 3 phrases:**
  ```typescript
  const CAPABILITIES = [
    "Claim your free listing.",
    "Connect your inventory.",
    "Put your products on the map."
  ];
  ```
- **Sub-copy:** "Claim free, connect your POS or spreadsheet, and put your products on Google Maps, in the directory, and on your storefront — all pointing to pickup at your counter."

### 11.2 PlatformSummaryBand.tsx — Pillar Renames
- "Why we exist" → **"The problem we solve"**
- "What we believe" → **"How it should work"**
- "What you can expect" → **"What you get"**

### 11.3 Copy Updates
- "Put your products, not just your business, on the map..." → "Your products on Google Maps. Your storefront on your domain. Pickup at your counter."
- "Buying from the shop down the street should be as easy as buying from a national chain." → "Local shopping as easy as Amazon. No delivery fleet. No 30% commission."
- "Start free, stay in control..." → "Start free. Upgrade when it pays. Cancel anytime."

---

## 12. Why VisibleShelf — Narrative Focus

### 12.1 Changes
- **Add tl;dr summary** after hero (before FlowFigure)
- **Reframe competitive section** → "Why retailers choose us instead of building/buying alternatives"
- **Add MerchantProofStrip + ServiceLayerStrip**
- **Shorten Network Effects** — keep flywheel visual, cut bullets

---

## 13. Place/About — Conversion Optimization

### 13.1 Changes to `PlaceAboutClient.tsx`
- **Hero CTA order correct** — "Find your store" primary, "Add My Store" secondary
- **Triad → ThreePackageSelector + AddOnsStrip**
- **Add ServiceLayerStrip** (shows 6 layers with tier badges)
- **Add MerchantProofStrip**
- **Add TrialTermsCard** after "How to claim in 60 seconds"
- **Link "See what happens next" → `/getting-started`**

---

## 14. Feature Detail Pages — Consistent Structure

### 14.1 Standard Template for All `/features/*` Pages
```
Hero → FlowFigure → FeatureSections → 
ServiceLayerStrip (NEW) → MerchantProofStrip (NEW) → TrialTermsCard (NEW) → 
ThreePackageSelector + AddOnsStrip (NEW) → Related Surfaces
```

### 14.2 Pages Updated
All 5 feature pages + `/features/multi-location`

### 14.3 CTA Standardization
Every page shows `ThreePackageSelector` + `AddOnsStrip` with consistent CTAs:
- Free → "Claim free listing" → `/directory`
- $49 → "Start free trial" → `/auth/signup?package=seen`
- $149 → "Start free trial" → `/auth/signup?package=sales`
- Launch Pack → "Add Launch Pack" → `/auth/signup?addon=launch`
- Managed+ → "Add Managed+" → `/auth/signup?addon=managed`

---

## 15. Illustration & Visual Asset Inventory

### 15.1 New Illustrations Required
| ID | Name | Location | Description |
|----|------|----------|-------------|
| ILL-01 | Package Comparison | ThreePackageSelector, PlaceAbout | Three expanding halos: pin → pin+storefront+stars → pin+storefront+stars+checkout |
| ILL-02 | Add-On Cards | AddOnsStrip | Three distinct cards: Rocket (Launch Pack), Shield (Managed+), Building (Multi-Location) |
| ILL-03 | Four Paths One Catalog | /features/catalog | Four equal cards (Clover/Square/NRS/CSV) → single cylinder |
| ILL-04 | Onboarding Timeline | /getting-started | Claim(2m) → Connect(5-15m/Launch Pack) → Live(instant-days) |
| ILL-05 | Trial State Diagram | TrialTermsCard | Active → Paid / Read-Only → Paid, Export always |
| ILL-06 | Deposit Flow | CommerceFAQ | Shopper pays deposit → reserve → pickup pays balance / forfeit |
| ILL-07 | Return Flow | CommerceFAQ | Return → refund to original payment (deposit + balance) |
| ILL-08 | Multi-Location Growth | /features/multi-location | Single store → +1 location → org baseline → individual upgrade |
| ILL-09 | Merchant Proof Avatars | MerchantProofStrip | 6-8 illustrated avatar styles (diverse, retail-context) |
| ILL-10 | Service Layer Icons | ServiceLayerStrip | 6 icons: Pin, Star, Box, Storefront, Credit Card, Building |

### 15.2 Existing Illustrations to Retain
All FlowFigure SVGs, Hero SVGs, ShelfShader, Product comparison cards — **keep**

### 15.3 Style Guide
- **Line weight:** 2px stroke
- **Palette:** Neutral-900, Blue-700 (Google), Emerald-600, Violet-600, Amber-600, Purple-600 (Managed+)
- **No gradients in line art** — flat fills only
- **Accessibility:** `<title>` + `<desc>` on all SVGs; proper ARIA

---

## 16. Copy Standards — Voice & Vocabulary

### 16.1 Voice Principles
| Principle | Do | Don't |
|-----------|-----|-------|
| **Merchant-first** | "Your products on Google" | "Google Shopping feed integration" |
| **Concrete over abstract** | "40% more foot traffic in 60 days" | "Increased visibility" |
| **Honest about constraints** | "Google controls indexing timing (2-14 days)" | "Fast Google indexing" |
| **No jargon without definition** | "POS (your register system)" | "POS integration" |
| **Active, specific verbs** | "Connect your inventory in 5 minutes" | "Seamless inventory synchronization" |
| **Modular not monolithic** | "Add review management for $49/mo" | "Unlock the full platform" |

### 16.2 Banned Phrases (Replace Everywhere)
| Banned | Replacement |
|--------|-------------|
| "Enterprise-grade" | "Built for independent retailers" |
| "Seamless integration" | "Connects in 5 minutes" |
| "Robust platform" | "Platform that handles X, Y, Z" |
| "Best-in-class" | "What merchants choose" |
| "Leverage" | "Use" |
| "Unlock" | "Get" or "Access" |
| "Ecosystem" | "Platform" or "tools" |
| "Holistic" | (remove — be specific) |
| "Granular" | "Detailed" or "item-level" |
| "One-stop shop" | "Modular services — buy what you need" |

### 16.3 Required Definitions (First Use Per Page)
| Term | Definition |
|------|------------|
| POS | "your register system (Clover, Square, etc.)" |
| SWIS / See What's In Store | "Google's 'In-Stock Nearby' feature on Maps" |
| Pricebook | "your product list export from NRS/POS" |
| Deposit / Holding fee | "a small upfront payment (default 15%) that reserves the item" |
| Read-only visibility mode | "your listings stay live but you can't edit products until you upgrade" |
| Launch Pack | "one-time setup: we claim profiles, sync catalog, configure storefront" |
| Managed+ | "ongoing maintenance: we monitor reviews, update hours, refresh catalog" |

---

## 17. Implementation Phasing

### Phase 1: Foundation (Week 1-2)
- [ ] Create `PUBLIC_PRICING` constants (core packages + add-ons)
- [ ] Build `ThreePackageSelector` component
- [ ] Build `AddOnsStrip` component
- [ ] Build `MerchantProofStrip` component (placeholder data)
- [ ] Build `TrialTermsCard` component
- [ ] Build `CapabilityMatrixModal` component
- [ ] Build `ServiceLayerStrip` component
- [ ] Create illustrations ILL-01, ILL-02, ILL-05, ILL-09, ILL-10

### Phase 2: Core Pages (Week 2-3)
- [ ] Update `/features` — three packages + add-ons, modal, proof strip, service layers
- [ ] Update `/place/about` — packages + add-ons, proof strip, service layers, trial card
- [ ] Update `/why-visibleshelf` — tl;dr, proof strip, service layers
- [ ] Update homepage — hero phrases, pillar renames, proof strip, service layers
- [ ] POS-neutral find/replace pass across all pages
- [ ] Profile claiming language updates (Google/FB/Yelp/Apple/Bing)

### Phase 3: Feature Pages (Week 3-4)
- [ ] Update all 5 `/features/*` pages — standard template
- [ ] Add `CommerceFAQ` to `/features/commerce`
- [ ] Create `/getting-started` page
- [ ] Illustrations ILL-03, ILL-04, ILL-06, ILL-07, ILL-08

### Phase 4: Polish & Multi-Location (Week 4-5)
- [ ] Update `/features/multi-location` — pricing, growth framing, service layers
- [ ] Cross-link audit — every page links to `/getting-started`, package selector
- [ ] Copy edit pass — banned phrases, definitions, voice principles
- [ ] Accessibility review — all new components

### Phase 5: Merchant Proof Population (Ongoing)
- [ ] Replace placeholder proof with real merchant stories
- [ ] Add case study page `/customers/[slug]` for deep dives
- [ ] Collect metrics for proof strip rotation

---

## 18. Success Metrics

| Metric | Current Baseline | Target (90 days) |
|--------|------------------|------------------|
| Homepage → `/directory` click-through | TBD | +40% |
| `/features` → `/auth/signup` conversion | TBD | +25% |
| Trial start → paid conversion | TBD | +15% |
| Add-on attach rate (Launch Pack / Managed+) | TBD | 20% / 15% |
| Time on `/features` page | TBD | >3:00 |
| Support tickets: "How much?" / "What do I get?" | TBD | -60% |
| Merchant NPS (post-signup) | TBD | >50 |

---

## Appendix A: File Inventory — Pages & Components Modified

### New Files
```
apps/web/src/components/merchant/ThreePackageSelector.tsx
apps/web/src/components/merchant/AddOnsStrip.tsx
apps/web/src/components/merchant/MerchantProofStrip.tsx
apps/web/src/components/merchant/TrialTermsCard.tsx
apps/web/src/components/merchant/CapabilityMatrixModal.tsx
apps/web/src/components/merchant/ServiceLayerStrip.tsx
apps/web/src/components/commerce/CommerceFAQ.tsx
apps/web/src/app/getting-started/page.tsx
apps/web/src/lib/tiers/public-pricing.ts
apps/web/public/images/marketing/illustrations/ill-01-package-comparison.svg
apps/web/public/images/marketing/illustrations/ill-02-addon-cards.svg
apps/web/public/images/marketing/illustrations/ill-03-four-paths.svg
apps/web/public/images/marketing/illustrations/ill-04-onboarding-timeline.svg
apps/web/public/images/marketing/illustrations/ill-05-trial-states.svg
apps/web/public/images/marketing/illustrations/ill-06-deposit-flow.svg
apps/web/public/images/marketing/illustrations/ill-07-return-flow.svg
apps/web/public/images/marketing/illustrations/ill-08-multi-location-growth.svg
apps/web/public/images/marketing/illustrations/ill-09-merchant-avatars.svg
apps/web/public/images/marketing/illustrations/ill-10-service-layer-icons.svg
```

### Modified Files
```
apps/web/src/app/page.tsx                                    (homepage)
apps/web/src/components/landing/LandingHero.tsx              (hero phrases)
apps/web/src/components/landing/NarrativeSpineBand.tsx       (keep)
apps/web/src/components/landing/PlatformSummaryBand.tsx      (pillar renames)
apps/web/src/app/why-visibleshelf/page.tsx                   (tl;dr, proof, service layers)
apps/web/src/components/features/why/WhySections.tsx         (reframe, proof, service layers)
apps/web/src/app/place/about/PlaceAboutClient.tsx            (triad→packages+addons, proof, service layers, trial)
apps/web/src/app/features/page.tsx                           (packages+addons, modal, proof, service layers)
apps/web/src/app/features/catalog/page.tsx                   (template + proof + service layers + trial)
apps/web/src/components/features/catalog/CatalogSections.tsx (POS-neutral pass)
apps/web/src/app/features/visibility/page.tsx                (template + proof + service layers + trial)
apps/web/src/components/features/visibility/VisibilitySections.tsx (proof, service layers)
apps/web/src/app/features/storefront/page.tsx                (template + proof + service layers + trial)
apps/web/src/components/features/storefront/StorefrontSections.tsx (proof, service layers)
apps/web/src/app/features/commerce/page.tsx                  (template + proof + service layers + trial)
apps/web/src/components/features/commerce/CommerceModelSections.tsx (add FAQ, proof, service layers)
apps/web/src/app/features/multi-location/page.tsx            (pricing, growth framing, proof, service layers)
apps/web/src/components/features/multi-location/MultiLocationSections.tsx (proof, service layers)
apps/web/src/components/features/FeatureSubnav.tsx           (POS-neutral badges)
apps/web/src/lib/tiers/tier-features.ts                      (add PUBLIC_PRICING import)
apps/web/src/components/commerce/CommerceCta.tsx             (package+addon-aware CTAs)
```

### Files for POS-Neutral Find/Replace (Automated)
All files in `apps/web/src/app/**` and `apps/web/src/components/**` containing Clover-first language.

---

## Appendix B: Merchant Proof Data Schema

```typescript
// apps/web/src/lib/merchant-proof/types.ts
interface MerchantProof {
  id: string;
  quote: string;
  attribution: {
    name: string;
    role: string;
    businessName: string;
    locationCount: number;
    city: string;
    state: string;
  };
  package: 'found' | 'seen' | 'sales';
  addons: ('launch' | 'managed' | 'multi-location')[];
  layers: ('presence' | 'reputation' | 'catalog' | 'storefront' | 'commerce' | 'multi-location')[];
  metrics: {
    rating: number;
    productCount: number;
    outcome?: string;
  };
  media?: { logoUrl?: string; headshotUrl?: string };
  isComposite: boolean;
  displayOrder: number;
}
```

---

## Appendix C: Core Package + Add-On Feature Bundles (Source of Truth)

### Core Packages
| Feature | Get Found (Free) | Get Seen ($49/mo) | Get Sales ($149/mo) |
|---------|------------------|-------------------|---------------------|
| Directory listing | ✓ | ✓ | ✓ |
| Profile claiming (Google/FB/Yelp/Apple/Bing) | ✓ | ✓ | ✓ |
| NAP + hours sync | ✓ | ✓ | ✓ |
| 5 free product slots | ✓ | ✓ | ✓ |
| Store features/categories | ✓ | ✓ | ✓ |
| Owner description | ✓ | ✓ | ✓ |
| WhatsApp/phone buttons | ✓ | ✓ | ✓ |
| Review monitoring (read-only) | ✓ | ✓ | ✓ |
| **Review requests & templates** | ✗ | ✓ | ✓ |
| **Auto-response rules** | ✗ | ✗ | ✓ |
| **Sentiment alerts** | ✗ | ✓ | ✓ |
| **Competitor benchmarking** | ✗ | ✓ | ✓ |
| **Google Search/Shopping/Maps** | ✗ | ✓ (75 products) | ✓ (200 products) |
| **Platform storefront (PWA)** | ✗ | ✓ (200 products) | ✓ (200 products) |
| **Subdomain** | ✗ | ✓ | ✓ |
| **Custom domain** | ✗ | Add-on | ✓ |
| **Catalog: POS sync, barcode scan, enrichment** | ✗ | ✓ | ✓ |
| **Deposit checkout** | ✗ | ✗ | ✓ |
| **Full online payment** | ✗ | ✗ | ✓ |
| **BOPIS / curbside** | ✗ | ✗ | ✓ |
| **Order management dashboard** | ✗ | ✗ | ✓ |
| **Multi-location org account** | ✗ | +$49/location | +$149/location |
| **Priority support** | Community | Email | Phone + Slack |

### Add-Ons
| Add-On | Price | Includes |
|--------|-------|----------|
| **Launch Pack** | $299 one-time | Profile claiming on all 5 platforms, POS/CSV catalog sync, storefront config, review template setup, 30-day check-in |
| **Managed+** | $99/mo + $29/location | Daily review monitoring, templated responses sent for you, hours/NAP drift correction, seasonal catalog refresh, quarterly health report, duplicate listing cleanup |
| **Multi-Location** | Per-location (see core) | Org baseline, per-location upgrades, consolidated analytics, brand control with local flexibility |

> **Note:** This table replaces all prior tier feature tables. `PUBLIC_PRICING` and `PUBLIC_FEATURES` constants derive from this.

---

## 19. Go-to-Market Strategy Options

This section outlines three GTM motions the platform can run — independently or in combination — based on the modular packaging, service layers, and marketing ops capabilities defined in this spec.

### 19.1 Motion A: Product-Led Growth (PLG) — "Start Free, Grow Fast"

**Target:** Independent retailers (1-3 locations) who self-discover via search, directory, or word-of-mouth.

| Element | Detail |
|---------|--------|
| **Entry Point** | Free directory listing → Claim flow → Get Found (Free) |
| **Activation Metric** | Profile claimed + 1 inventory path connected (POS/CSV/manual) |
| **Expansion Triggers** | • 5 product slots used → "Upgrade to Get Seen for 75 Google products" <br>• Storefront visited → "Upgrade to Get Seen for your own storefront" <br>• Checkout attempted → "Upgrade to Get Sales for deposit commerce" |
| **Add-On Attach** | Launch Pack offered at claim completion ("We'll set it up for $299") <br>Managed+ offered at 30-day mark ("We'll manage reviews for $99/mo") |
| **Marketing Channels** | • SEO: directory pages, `/getting-started`, feature pages <br>• SEM: "free business listing," "Google Business Profile claim," "local inventory ads" <br>• Referral: "Claimed your listing? Refer a neighbor — get 1 month free" <br>• Content: merchant stories, local SEO guides, POS-specific setup videos |
| **Sales Touch** | None (self-serve). In-app chat for stuck points. |
| **Success Metrics** | • Free → Paid conversion: 8-12% at 90 days <br>• Add-on attach: 15% Launch Pack, 10% Managed+ <br>• Time-to-value: <2 hours from claim to live products |
| **Budget Allocation** | 60% content/SEO, 20% SEM, 10% referral, 10% email nurture |

**Key Advantage:** Low CAC, compounding directory SEO, merchant-proof flywheel.

---

#### 19.1.1 Seed Claiming Engine — The PLG Accelerator

**Asset:** The platform already seeds the directory with **25,000+ unclaimed merchant listings** from public data (NAP, categories, hours, photos from public sources).

**Strategy:** Proactively convert seeds → claimed → paid through a systematic outreach machine.

| Tactic | Execution | Owner | KPI |
|--------|-----------|-------|-----|
| **Automated email drip** | Week 1: "Your listing is live — claim in 2 min" <br>Week 2: "Shoppers search for [category] near you — 5 free product slots" <br>Week 4: "See who viewed your listing — upgrade to Get Seen" | Marketing Ops | Open rate >35%, Claim rate >8% |
| **SMS claim link** | For listings with phone: "Claim your VisibleShelf page: [shortlink] — free forever" | Marketing Ops | Click-through >12%, Claim rate >5% |
| **Direct mail postcard** | Top 500 seeds by search volume: QR code to claim, "Put your shelves on Google Maps" | Growth | Claim rate >3% (high intent) |
| **Outbound call (Inside Sales)** | Seeds with 3+ locations OR high SKU count (detected via public data): "We've built your multi-location org — ready to activate?" | Sales-Assisted (Motion B bridge) | Demo booked >15% |
| **Agency partner referral** | Seeds in agency territories: "Your client [Business] is unclaimed — claim for them, earn 20% rev share" | Partner (Motion C) | Partner claims >20/mo |
| **Retargeting audiences** | Seed claim page visitors → Meta/Google ads: "Your listing is waiting. Claim free." | Marketing Ops | Return claim rate >10% |

**Seed Enrichment Loop:**
1. Public data → seed created
2. Seed claimed → merchant adds inventory (POS/CSV) → catalog quality score
3. High-quality seeds (50+ products, photos, hours) → prioritized for outbound/partner
4. Claimed merchant → referral prompt → new seeds from their network

**Tech Requirements:**
- Seed scoring model: search volume × category competitiveness × location count × public data completeness
- Claim attribution: track which channel (email, SMS, direct, organic, partner) drove each claim
- Suppression: don't outreach claimed, bounced, opted-out, or "do not contact" listings

**Budget:** $15k/mo (email/SMS platform, direct mail, retargeting) → Target 500 claims/mo → $3 CAC

---

### 19.2 Motion B: Sales-Assisted — "Managed Growth for Multi-Location & High-Value"

---

### 19.2 Motion B: Sales-Assisted — "Managed Growth for Multi-Location & High-Value"

**Target:** Chains (4-50 locations), franchises, high-SKU specialty retailers ($1M+ GMV) who need hand-holding.

| Element | Detail |
|---------|--------|
| **Entry Point** | Inbound demo request / outbound to target lists / partner referrals (POS vendors, marketing agencies) |
| **Qualification** | • 4+ locations OR <br>• 500+ SKUs OR <br>• Current agency spend >$2k/mo on local marketing |
| **Sales Process** | 1. Discovery (15 min) → 2. Audit (free: we scan their current presence/gaps) → 3. Proposal (custom: core + add-ons) → 4. Pilot (1 location, 30 days, waived Launch Pack) → 5. Rollout |
| **Pricing Levers** | • Volume discount: 10% off at 10 locations, 15% at 25 <br>• Managed+ included at 15+ locations <br>• Custom SLA: dedicated CSM, quarterly business reviews |
| **Add-On Default** | Launch Pack (waived for pilot) + Managed+ (included at scale) |
| **Marketing Channels** | • ABM: target chains by vertical (grocery, pharmacy, specialty, convenience) <br>• Partner co-sell: Clover/Square/NRS account managers, local marketing agencies <br>• Events: NRF, NGA, regional trade shows <br>• Case studies: deep-dive `/customers/[slug]` pages |
| **Sales Touch** | Dedicated AE + Solutions Engineer. 30-60 day cycle. |
| **Success Metrics** | • Demo → Close: 25% <br>• Pilot → Rollout: 80% <br>• ARPU: $2,500+/mo (blended core + add-ons) <br>• Net Revenue Retention: >110% |
| **Budget Allocation** | 40% sales headcount, 25% partner program, 20% events/ABM, 15% content |

**Key Advantage:** Higher ARPU, stickier contracts, referenceable logos for PLG trust.

---

### 19.3 Motion C: Partner-Led — "Embedded in the Tools Merchants Already Use"

**Target:** Merchants who buy via their POS vendor, marketing agency, or B2B marketplace.

| Element | Detail |
|---------|--------|
| **Partner Types** | 1. **POS Vendors** (Clover, Square, NRS, Toast, Lightspeed) — white-label or co-branded <br>2. **Marketing Agencies** — local SEO, reputation management, website builders <br>3. **B2B Marketplaces** — Faire, Abound, RangeMe (wholesale → retail visibility) <br>4. **Vertical SaaS** — restaurant, pharmacy, convenience store platforms |
| **Integration Model** | • **Native**: VisibleShelf features inside partner UI (SSO, iframe, API) <br>• **Co-branded**: Partner landing page → VisibleShelf signup with partner tracking <br>• **Reseller**: Partner bills merchant, pays VisibleShelf wholesale |
| **Revenue Share** | • Native/Co-branded: 20% rev share first year, 15% renewal <br>• Reseller: 30% wholesale discount, partner owns relationship |
| **Enablement** | • Partner portal: sandbox, docs, co-branded assets, deal registration <br>• Joint GTM: co-hosted webinars, case studies, email swaps <br>• Certification: "VisibleShelf Certified" badge for agency partners |
| **Marketing Channels** | • Partner newsletters, in-app banners, marketplace listings <br>• Joint webinars: "Get your clients on Google Maps in 30 minutes" <br>• Agency pitch decks: "Add $49/mo recurring revenue per client" |
| **Success Metrics** | • Partner-sourced pipeline: 30% of new MRR <br>• Partner-activated merchants: higher retention (partner = stickiness) <br>• Certified partners: 50+ at 12 months |
| **Budget Allocation** | 50% partner team, 20% enablement/content, 20% joint marketing, 10% tech integration |

**Key Advantage:** Distribution at scale, lower CAC, higher trust via incumbent relationship.

---

### 19.4 Recommended Portfolio Mix (Year 1)

| Motion | Resource Allocation | Target Contribution (New MRR) |
|--------|---------------------|------------------------------|
| **PLG (Motion A)** | 50% | 50% — volume, brand, directory SEO flywheel |
| **Sales-Assisted (Motion B)** | 30% | 35% — high ARPU, reference logos, enterprise feedback |
| **Partner-Led (Motion C)** | 20% | 15% — distribution leverage, long-term moat |

> **Rationale:** PLG builds the top-of-funnel and directory asset. Sales closes high-value accounts that validate the platform. Partners create distribution moat. All three feed each other: PLG merchants become Sales targets; Sales references attract Partners; Partner leads enter PLG funnel.

---

### 19.5 Launch Sequence (First 6 Months)

| Month | Focus | Key Deliverables |
|-------|-------|------------------|
| **M1-M2** | **Foundation** | • All spec components live (Phase 1-4) <br>• Merchant proof: 10+ real stories <br>• `/customers/[slug]` case study template live <br>• Partner portal v1 (sandbox, docs, deal reg) |
| **M2-M3** | **PLG Launch** | • SEO content sprint: 50 pages (vertical guides, POS setup, local SEO) <br>• Referral program live <br>• SEM campaigns: branded + "free business listing" <br>• Email nurture: claim → connect → upgrade |
| **M3-M4** | **Sales Launch** | • AE + SE hired/onboarded <br>• Audit template + proposal builder <br>• Pilot program: 10 target chains <br>• Case studies: 3 deep dives published |
| **M4-M5** | **Partner Launch** | • Clover/Square/NRS co-sell agreements <br>• Agency certification program (first cohort: 20) <br>• Marketplace listings: Faire, Abound <br>• Joint webinar series (monthly) |
| **M5-M6** | **Optimize** | • Funnel analysis: drop-off points, fix <br>• Pricing test: annual discount (2 months free) <br>• Add-on attach optimization: in-app prompts <br>• First board deck: CAC/LTV by motion |

---

### 19.6 Marketing Ops Capabilities Required

| Capability | Status | Notes |
|------------|--------|-------|
| **Attribution tracking** | Build | UTM → signup → trial → paid → add-on; first-touch + last-touch + multi-touch |
| **Lead scoring** | Build | PLG: product usage (products synced, storefront views, checkout attempts) <br>Sales: firmographic + engagement (audit requested, proposal viewed) |
| **Email automation** | Partial | Nurture sequences per motion; win-back for trial expiration; add-on cross-sell |
| **In-app messaging** | Build | Contextual: "You've used 4/5 slots → Upgrade to Get Seen" <br>"30 days in → Try Managed+ free for 14 days" |
| **Partner portal** | Build | Deal registration, co-branded assets, sandbox, payout tracking |
| **Referral system** | Build | Double-sided: referrer gets 1 month free, referee gets 14-day trial extended |
| **Analytics dashboard** | Partial | Mixpanel/Amplitude for product; Salesforce for sales; PartnerPRM for partners |
| **A/B testing** | Build | Homepage hero, package cards, CTA copy, trial length, pricing display |

---

### 19.7 Competitive Positioning by Motion

| Competitor | PLG Response | Sales Response | Partner Response |
|------------|--------------|----------------|------------------|
| **Yext / Uberall** | "Free to start. No contract. You own your data." | "Half the price. No platform fee on in-store sales." | "Native POS sync. No duplicate data entry." |
| **Shopify / Square Online** | "Built for physical retail. Pickup > delivery. No 30% commission." | "Your store IS the fulfillment center. We don't replace your POS." | "Embeddable. White-label. Your merchants stay on your platform." |
| **Birdeye / Podium** | "Reviews included in Get Seen ($49). Not a separate $300/mo tool." | "Reputation + inventory + commerce = one platform." | "Add review management to your stack without new vendor." |
| **Google Business Profile (direct)** | "We do GBP + Facebook + Yelp + Apple + Bing + catalog + storefront + commerce." | "Multi-location at scale. Org baseline + per-location upgrades." | "API-first. Push updates to all platforms from one place." |

---

### 19.8 Pricing Strategy Guardrails

| Guardrail | Rule |
|-----------|------|
| **No grandfathering surprises** | Price increases: 90-day notice, max 10%/year, existing add-ons honored |
| **Annual discount** | 2 months free (16.7% off) — offered at trial conversion + renewal |
| **Non-profit / education** | 50% off core packages (verify .org/.edu) |
| **Seasonal promos** | Black Friday: Launch Pack free with annual Get Seen/Sales <br>New Year: Managed+ free for Q1 |
| **Partner pricing** | Wholesale: 30% off core. Co-branded: 20% rev share. Never undercut direct. |
| **Enterprise custom** | >50 locations: custom MSA, volume tiers, dedicated infra option |

---

### 19.9 Risk Matrix & Mitigations

| Risk | Motion Impact | Mitigation |
|------|---------------|------------|
| **PLG: Low free→paid conversion** | A | • Tighten activation: require 1 inventory connection for "active" <br>• In-app upgrade prompts at value moments (5th product, 100th storefront view) |
| **Sales: Long cycle, high CAC** | B | • Free audit as lead magnet <br>• Pilot program de-risks buyer <br>• Partner-sourced leads close faster |
| **Partner: Channel conflict** | C | • Clear rules: partner owns relationship, we don't direct-sell to their merchants <br>• Deal registration protects both |
| **Add-on confusion** | A,B,C | • AddOnsStrip only shows after package select <br>• "Boost your plan" language, not "Add more products" |
| **Operational: Launch Pack/Managed+ capacity** | A,B,C | • Waitlist if >2 weeks delivery <br>• Phase 5: hire dedicated ops team <br>• Productize: templates, checklists, automation |

---

### 19.10 North Star Metrics (Year 1)

| Metric | Target | Motion Driver |
|--------|--------|---------------|
| **Total Merchants (claimed + paid)** | 5,000 | PLG (directory SEO, referrals) |
| **Paid Subscriptions** | 1,200 | PLG (conversion) + Sales (high ARPU) |
| **MRR** | $180k | Blended: 60% PLG ($49 avg), 40% Sales ($500 avg) |
| **Add-On Attach Rate** | 25% Launch Pack, 15% Managed+ | All motions (in-app + sales + partner) |
| **Net Revenue Retention** | >105% | Sales (expansion) + Managed+ (retention) |
| **Partner-Sourced MRR** | 30% | Partner motion |
| **Directory Listings (claimed + unclaimed)** | 25,000 | PLG (SEO asset, future conversion pool) |

---

### 19.11 Founder/Inventor Seeding & Pitch Strategy

**Premise:** The founder/inventor carries unique authority — they built this for retailers like their parents/neighbors. That credibility accelerates trust, opens doors, and converts high-value targets. This section operationalizes that asset.

#### 19.11.1 Founder Time Allocation (Target: 10-15 hrs/week)

| Activity | Hours/Week | Motion | Format |
|----------|------------|--------|--------|
| **High-value seed calls** | 3-4 | PLG Seed Engine (bridge to Sales) | 15-min calls to top 50 seeds (multi-location, high-SKU, vertical leaders) |
| **Partner executive alignment** | 2-3 | Partner-Led | Monthly calls with Clover/Square/NRS VP Partnerships, agency principals |
| **Sales pilot workshops** | 2 | Sales-Assisted | Join pilot kickoffs (1 location, 30 days) — "I built this for you" |
| **Content anchor** | 1-2 | PLG | Monthly "Founder's Note" email/video; quarterly webinar |
| **Investor/board updates** | 1 | All | Leverage for intros to portfolio companies, strategic partners |
| **Merchant advisory board** | 1 (biweekly) | All | 8-10 merchants, rotate quarterly — product feedback + testimonials |

> **Guardrail:** Founder does not do demos, support, or routine sales calls. Every touch is high-leverage: authority, access, or signal.

---

#### 19.11.2 The "Founder Pitch" — Three Variants

| Variant | Audience | Length | Core Narrative |
|---------|----------|--------|----------------|
| **Seed Claim Call** | Unclaimed high-value merchant | 10 min | "I built VisibleShelf because my family's store was invisible on Google. Your listing is already live — 2 minutes to claim it. Free. Forever. Want me to walk you through it?" |
| **Partner Executive** | POS VP, Agency Principal | 20 min | "Your merchants need local visibility but you don't want to build it. We're the only platform with native POS sync + Google SWIS + deposit commerce + reputation — all in one. Let's co-sell: you keep the relationship, we deliver the tech." |
| **Pilot Kickoff** | Chain decision-maker (4-50 locations) | 15 min | "We're not a vendor. We're the infrastructure your stores already run on (Clover/Square). Pilot one location for 30 days — we waive Launch Pack. If it doesn't drive foot traffic, walk away. If it does, we scale together." |

**Pitch Assets to Create:**
- 1-pager per variant (PDF + Notion link)
- 3-min Loom videos for async sharing
- Objection card: "We already have a website" / "Yext quoted us $2k/mo" / "We don't have time"

---

#### 19.11.3 Founder-Seed Targeting — Top 50 List

**Criteria (score each seed 0-100):**
- Location count (3+ = 30 pts)
- SKU estimate from public data (500+ = 25 pts)
- Vertical strategic value (grocery, pharmacy, specialty = 20 pts)
- Search volume for their categories (high = 15 pts)
- Competitor presence (Yext/Birdeye client = 10 pts)

**Execution:**
1. **Week 1:** Founder reviews top 50 list (generated by seed scoring model)
2. **Week 2-8:** 2 calls/day → 40 calls in 4 weeks
3. **Conversion goal:** 15 demos booked, 8 pilots launched, 5 closed-won at Get Sales + Managed+
4. **Handoff:** Successful pilots → Sales AE for multi-location rollout

**CRM Tracking:** Tag all founder touches → `founder_seeded` → measure close rate vs. non-seeded (target: 3x)

---

#### 19.11.4 Founder-Partner Acceleration

| Partner Tier | Founder Action | Frequency |
|--------------|----------------|-----------|
| **Tier 1: POS Vendors** (Clover, Square, NRS, Toast) | Joint executive sync; co-author "State of Local Retail" report; speak at partner conference | Quarterly |
| **Tier 2: Agency Networks** (50+ agency principals) | Monthly "Founder Office Hours" — 30 min AMA; provide agency pitch deck + case studies | Monthly |
| **Tier 3: Vertical SaaS** (restaurant, pharmacy, c-store platforms) | Integration demo day; co-build vertical template; joint customer webinar | Bi-monthly |

**Partner Pitch Deck (Founder Version):**
- Slide 1: "Why I built this" (personal story)
- Slide 2: The platform in 3 screenshots
- Slide 3: Merchant outcomes (3 data points)
- Slide 4: Partnership model (rev share / wholesale / embed)
- Slide 5: "Next step: 30-min technical sync"

---

#### 19.11.5 Founder Content Flywheel (PLG Amplifier)

| Asset | Frequency | Distribution | CTA |
|-------|-----------|--------------|-----|
| **Founder's Note** (email) | Monthly | All claimed merchants + seed list | "Reply — I read every one" |
| **Founder's Take** (video, 3 min) | Monthly | YouTube, LinkedIn, in-app banner | "Claim your listing" / "Book demo" |
| **Merchant Spotlight** (interview) | Biweekly | Blog, newsletter, social clips | "See how [Merchant] did it" |
| **Quarterly Webinar** | Quarterly | Live + recording; co-host with partner | "Ask me anything about local visibility" |

**Metrics:** Open rate >40%, Reply rate >5%, Webinar attendance >200, Attribution to signups >15%

---

#### 19.11.6 Resource Requirements

| Resource | Cost | Timeline |
|----------|------|----------|
| **Founder time** | 10-15 hrs/week | Ongoing |
| **Chief of Staff / Founder Ops** | $80-120k/yr | Hire by M2 (schedules, briefs, follow-ups, CRM hygiene) |
| **Video production** | $2k/mo | Contract editor |
| **Pitch deck / 1-pager design** | $5k one-time | M1 |
| **Seed scoring model** | Eng sprint (2 weeks) | M1 |
| **CRM tagging + reporting** | Eng sprint (1 week) | M1 |

**ROI Target:** Founder-seeded deals close at 3x rate, 50% faster, 2x ARPU → pays for Founder Ops role in Month 3.

---

#### 19.11.7 Risk & Guardrails

| Risk | Mitigation |
|------|------------|
| Founder becomes bottleneck | Strict time-boxing; Chief of Staff gates all requests; "no" by default |
| Founder pitches product that doesn't exist yet | Pitch deck locked to Appendix C feature set; Chief of Staff validates |
| Merchant expects founder as ongoing PM | Clear handoff: "I'm the builder, [AE Name] is your partner" |
| Partner expects founder at every event | Tier 1 only; Tier 2/3 get recorded content + office hours |
| Burnout | Quarterly "founder sabbatical" week (no external calls) |

---

#### 19.11.8 Investor & Partner Outreach — Channels & Resources

**Purpose:** Systematic access to capital and distribution partners using founder/inventor authority + platform traction.

---

##### A. Investor Outreach Channels

| Channel | Best For | Approach | Resources |
|---------|----------|----------|-----------|
| **Current Investors** | Follow-on, intros to their portfolio, strategic LPs | Monthly investor update (1-pager: MRR, NRR, CAC, pipeline, asks) | Template in Notion; Founder sends; Chief of Staff tracks replies |
| **Warm Intros via Portfolio** | Series A/B funds, strategic angels | Ask current investors: "Who in your network should see this?" — specific ask per fund | CRM list: investor → portfolio company → decision-maker |
| **Vertical SaaS Funds** | Retail/commerce/local tech specialists | Target: Bessemer (retail), A16Z (marketplace), Index (vertical SaaS), Greylock (local), CRV (SMB SaaS) | Founder LinkedIn + warm intro; 3-slide teaser → deck |
| **Corporate VC (CVC)** | Clover/Fiserv, Square/Block, Toast, Lightspeed, NRS, Google Maps Platform | Strategic alignment: "We make your merchants successful on your platform" | Partner team introduces; Founder joins strategic pitch |
| **Angel Syndicates** | Operators from Shopify, Square, Yext, Uberall, DoorDash, Instacart | "I built this for the merchant I grew up with" — operator empathy | AngelList, Operator Collective, On Deck, founder's personal network |
| **Accelerator/Incubator Alumni** | YC, Techstars, 500, Alchemist, Retail Tech | Alumni directory + Slack; "Fellow alum building local retail infra" | Founder posts in alumni channels; office hours |
| **Strategic Angels (Merchant-Facing)** | POS resellers, agency owners, wholesale buyers | Revenue-share alignment; they become partners + investors | Partner pipeline doubles as angel pipeline |

**Investor Outreach Cadence:**
- **Month 1-2:** Current investors + warm intros (target 20 meetings)
- **Month 3-4:** Vertical SaaS funds + CVCs (target 15 meetings)
- **Month 5-6:** Angels + syndicates (target 30 meetings)
- **Always:** Update list grows; every "no" → ask for 1 intro

**Assets Required:**
- 3-slide teaser (problem, traction, vision)
- Full deck (15 slides: team, market, product, traction, GTM, financials, ask)
- Data room (Notion): cap table, financials, contracts, IP, metrics dashboard
- One-pager for forwarding (PDF + link)

---

##### B. Partner Outreach Channels

| Channel | Best For | Approach | Resources |
|---------|----------|----------|-----------|
| **POS Vendor Partner Programs** | Clover, Square, Toast, Lightspeed, NRS, Revel, TouchBistro | Apply to ISV/Partner programs; Founder + Partner Lead joint pitch | Partner program applications; technical docs; sandbox access |
| **Agency Networks** | Local SEO agencies, reputation management, web dev shops, marketing collectives | "Add $49/mo recurring per client" — pitch at agency conferences, Slack communities | Agency pitch deck; certification program; co-branded case studies |
| **B2B Marketplaces** | Faire, Abound, RangeMe, Handshake, NuORDER | "Your brands need retail visibility → we power it" | Marketplace BD contacts; integration spec; joint merchant webinar |
| **Vertical SaaS Platforms** | Restaurant (Toast, Square), Pharmacy (QS/1, McKesson), C-Store (PDI, NCR), Grocery (Itasca) | Embedded/white-label: "Local visibility inside your platform" | Technical integration guide; revenue share model; joint GTM plan |
| **Industry Associations** | NGA (grocery), NACDS (pharmacy), NACS (convenience), NRF (retail) | Speaking slots, sponsor booths, member webinars | Association membership; speaker proposals; merchant case studies |
| **Payment Processors** | Stripe, Adyen, Worldpay, Chase, Fiserv | "Deposit commerce drives payment volume" | Payments BD contacts; compliance review; joint merchant stories |
| **Google/Meta/Apple Maps Teams** | Google Business Profile API, Maps Platform, Meta Business Partners | Premier Partner status; early API access; co-marketing | Partner Manager relationships; API usage data; case studies |

**Partner Outreach Cadence:**
- **Week 1-2:** POS vendors (Tier 1) — applications + executive intros
- **Month 1:** Agency networks — 50 target agencies, certification launch
- **Month 2:** Vertical SaaS — 10 target platforms, technical discovery
- **Month 3:** Marketplaces + Associations — BD outreach + speaking slots
- **Ongoing:** Monthly partner pipeline review (Founder + Partner Lead)

**Assets Required:**
- Partner one-pager (value prop, rev share, integration effort)
- Technical integration guide (API, SSO, webhooks, sandbox)
- Co-branded case study template
- Agency certification curriculum (LMS or Notion)
- Joint webinar deck + recording pipeline

---

##### C. Shared Resources (Investor + Partner)

| Resource | Description | Owner | Timeline |
|----------|-------------|-------|----------|
| **Founder CRM** | HubSpot/Pipedrive: all investor/partner contacts, stages, next actions | Chief of Staff | M1 |
| **Intro Tracker** | Airtable: who introduced whom, status, thank-you sent | Chief of Staff | M1 |
| **Pitch Asset Library** | Notion: decks, 1-pagers, videos, FAQs, data room links | Founder + Marketing | M1 |
| **Calendar Blocks** | Tue/Thu 2-4pm: investor calls; Mon/Wed 10-12pm: partner calls | Founder Ops | Ongoing |
| **Monthly Update Template** | 1-pager: metrics, wins, asks, intros needed | Founder | Month 1+ |
| **Quarterly Partner/Investor Event** | Virtual or IRL: "State of Local Retail" — 50-100 attendees | Marketing + Founder Ops | Q2+ |

---

##### D. High-Leverage Asks (What to Request)

| From Investors | From Partners |
|----------------|---------------|
| Intro to 3 portfolio companies in retail/commerce | Co-sell to 5 mutual merchants this quarter |
| Intro to 1 CVC (Clover, Square, Toast, Google) | Joint case study with 1 flagship merchant |
| Intro to 2 vertical SaaS angels | Certification for 3 agency teams |
| Follow-on commitment signal (pro-rata) | Marketplace listing + co-marketing |
| Board observer → board seat (Series A) | White-label pilot with 1 vertical platform |

---

##### E. Investor & Partner Target Lists (Starter)

**Tier 1 Investors (Vertical SaaS / Local / Commerce):**
- Bessemer (Byron Deeter, retail thesis)
- A16Z (Seema Amble, marketplace; Andrew Chen, consumer)
- Index (Mike Volpi, vertical SaaS)
- Greylock (Sarah Guo, local/commerce)
- CRV (Izhar Armony, SMB SaaS)
- Thrive (Kareem Zaki, vertical SaaS)
- Lightspeed (Jeremy Liew, commerce)
- Sequoia (Pat Grady, vertical SaaS)
- Benchmark (Eric Vishria, infrastructure)
- Founders Fund (Trae Stephens, vertical)
- **CVCs:** GV (Google), CapitalG, Fiserv Ventures, Block/ Square Capital, Toast Ventures, Lightspeed Venture Partners (different from Lightspeed VP)

**Tier 1 Partners (Distribution at Scale):**
- **POS:** Clover (Fiserv), Square (Block), Toast, Lightspeed, NRS, Revel, TouchBistro, PAR, Qu
- **Agencies:** BrightLocal, Whitespark, Sterling Sky, Local SEO Guide, 50+ independent agencies
- **Marketplaces:** Faire, Abound, RangeMe, Handshake, NuORDER, Creoate
- **Vertical SaaS:** Toast (restaurant), QS/1 (pharmacy), PDI (c-store), Itasca (grocery), Heartland (payments+POS)
- **Payments:** Stripe, Adyen, Worldpay, Chase Merchant Services, Fiserv
- **Platforms:** Google Maps Platform, Meta Business Partners, Apple Maps Connect, Yelp Fusion

---

##### F. Measurement

| Metric | Target (6 Months) |
|--------|-------------------|
| Investor meetings booked | 50 |
| Term sheets received | 3-5 |
| Partner agreements signed | 10 (3 POS, 3 Agency, 2 Marketplace, 2 Vertical) |
| Partner-sourced pipeline | 30% of new MRR |
| Intro conversion rate | 40% (intro → meeting) |
| Founder time efficiency | <15 hrs/week on outreach |

---

### 20. Execution Playbook — Getting Started, Guidelines & Checklists

This section operationalizes the entire spec into a week-by-week launch plan with checklists, decision gates, and resource allocation.

---

#### 20.1 Phase 0: Pre-Launch Setup (Week 0 — Before Phase 1)

**Goal:** All infrastructure ready so Phase 1 starts with zero blockers.

| Task | Owner | Done When |
|------|-------|-----------|
| **Spec sign-off** | Founder + Eng Lead + Design Lead + Marketing Lead | All four sign Appendix C (feature bundles) |
| **Chief of Staff hired/assigned** | Founder | Calendar blocks, CRM, Intro Tracker live |
| **Founder CRM + Intro Tracker** | Chief of Staff | HubSpot + Airtable templates populated |
| **Pitch Asset Library** | Marketing + Founder | Notion: decks, 1-pagers, videos, data room |
| **Seed scoring model** | Eng (Data) | Top 50 list generated; attribution fields in DB |
| **Analytics foundation** | Eng | Mixpanel/Amplitude: events for claim, connect, upgrade, add-on attach |
| **Email/SMS platform** | Marketing Ops | Drip sequences built; suppression lists loaded |
| **Partner portal v1** | Eng (Partner) | Sandbox, docs, deal registration, co-branded assets |
| **Illustration kickoff** | Design | ILL-01,02,05,09,10 briefed; placeholders in repo |

**Gate:** All ✅ → Phase 1 starts Monday.

---

#### 20.2 Phase 1: Foundation (Weeks 1-2)

**Goal:** Core components + pricing + proof infrastructure live in staging.

| Week | Sprint Goal | Key Deliverables | Owner |
|------|-------------|------------------|-------|
| **1** | Pricing constants + ThreePackageSelector + AddOnsStrip | `PUBLIC_PRICING.ts`, components in Storybook, unit tests | Eng (Frontend) |
| **1** | MerchantProofStrip + TrialTermsCard + ServiceLayerStrip | Components in Storybook; CMS schema for proof data | Eng (Frontend) + Marketing |
| **1** | CapabilityMatrixModal + CommerceFAQ | Modal + FAQ accordion; accessible | Eng (Frontend) |
| **2** | POS-neutral find/replace (automated) | PR with 100% coverage; manual review of 20 key pages | Eng (Frontend) |
| **2** | `/getting-started` page | Full page with timeline illustration (ILL-04) | Eng + Design |
| **2** | Seed email/SMS drip sequences | 4-email + 2-SMS flow in platform; test sends | Marketing Ops |
| **2** | Illustrations: ILL-01,02,05,09,10 | SVGs in repo; Figma handoff | Design |

**Checklist — Phase 1 Complete:**
- [ ] `PUBLIC_PRICING` exports: `corePackages`, `addOns`, `multiLocation`
- [ ] ThreePackageSelector renders Free/$49/$149 with correct features
- [ ] AddOnsStrip shows Launch Pack / Managed+ / Multi-Location
- [ ] MerchantProofStrip accepts CMS data; placeholder composites render
- [ ] TrialTermsCard shows state diagram (ILL-05)
- [ ] ServiceLayerStrip shows 6 layers with tier badges
- [ ] CapabilityMatrixModal opens from "Compare all details" link
- [ ] CommerceFAQ accordion works; 7 Q&As render
- [ ] `/getting-started` page loads; timeline illustration visible
- [ ] No "Clover-first" language in any marketing component (grep check)
- [ ] Seed drip sequences send; open/click tracked
- [ ] 5 illustrations in `/public/images/marketing/illustrations/`

---

#### 20.3 Phase 2: Core Pages (Weeks 2-3)

**Goal:** Homepage, /features, /place/about, /why-visibleshelf live with new system.

| Week | Sprint Goal | Pages Updated | Owner |
|------|-------------|---------------|-------|
| **2-3** | Homepage overhaul | `/` (LandingHero, PlatformSummaryBand, NarrativeSpineBand, + proof strip + service layers) | Eng + Design |
| **2-3** | /features page | Tier ladder → ThreePackageSelector + AddOnsStrip + CapabilityMatrixModal + MerchantProofStrip + ServiceLayerStrip | Eng |
| **2-3** | /place/about | Triad → ThreePackageSelector + AddOnsStrip + ServiceLayerStrip + MerchantProofStrip + TrialTermsCard | Eng |
| **2-3** | /why-visibleshelf | TL;DR banner + MerchantProofStrip + ServiceLayerStrip | Eng |
| **3** | Cross-link audit | Every page links to `/getting-started`, package selector, trial terms | Eng + Marketing |

**Checklist — Phase 2 Complete:**
- [ ] Homepage: 3 hero phrases; renamed pillars; proof strip; service layers
- [ ] /features: No tier ladder; three packages + add-ons; modal works
- [ ] /place/about: No triad; packages + add-ons; service layers; trial card
- [ ] /why-visibleshelf: TL;DR banner; proof; service layers
- [ ] All CTAs route to `/auth/signup?package=` or `/directory`
- [ ] No `money('key')` in any marketing page (grep check)
- [ ] Mobile responsive: all new components stack correctly
- [ ] Accessibility: axe-core pass on all 4 pages

---

#### 20.4 Phase 3: Feature Pages (Weeks 3-4)

**Goal:** All 5 `/features/*` pages + `/getting-started` + CommerceFAQ live.

| Week | Sprint Goal | Pages Updated | Owner |
|------|-------------|---------------|-------|
| **3-4** | Feature page template | `/features/catalog`, `/features/visibility`, `/features/storefront`, `/features/commerce`, `/features/multi-location` | Eng |
| **3-4** | CommerceFAQ integration | `/features/commerce` — after Shopper's Decision Journey | Eng |
| **4** | Illustrations: ILL-03,06,07,08 | Four paths, deposit flow, return flow, multi-location growth | Design |
| **4** | Seed outbound call script | Inside Sales: top 50 seeds → demo booking | Sales |

**Checklist — Phase 3 Complete:**
- [ ] All 5 feature pages use standard template (Hero → FlowFigure → Sections → ServiceLayers → Proof → Trial → Packages → Related)
- [ ] CommerceFAQ renders; accordion accessible
- [ ] ILL-03 on `/features/catalog`; ILL-06/07 in CommerceFAQ; ILL-08 on `/features/multi-location`
- [ ] Seed outbound script approved; CRM tags `founder_seeded` ready
- [ ] No duplicate content across feature pages (each has unique Sections)

---

#### 20.5 Phase 4: Polish & Launch (Weeks 4-5)

**Goal:** Production release + marketing launch + partner/investor outreach begins.

| Week | Sprint Goal | Activities | Owner |
|------|-------------|------------|-------|
| **4-5** | Staging → Production | Deploy all pages; DNS; SSL; CDN purge | Eng (DevOps) |
| **4-5** | Marketing launch | SEO content sprint (50 pages); SEM campaigns live; referral program; email nurture | Marketing |
| **4-5** | Partner outreach launch | POS vendor applications; agency certification; marketplace BD | Founder + Partner Lead |
| **4-5** | Investor outreach launch | Monthly update v1; 20 warm intro requests sent | Founder + Chief of Staff |
| **5** | Founder seed calls begin | Top 50 list → 2 calls/day; CRM tracking | Founder |
| **5** | Analytics verification | All events firing; dashboards live; alerts configured | Eng (Data) |

**Checklist — Phase 4 Complete (Launch Ready):**
- [ ] All pages live on `visibleshelf.com`; no 404s; no console errors
- [ ] SEO: 50 content pages indexed; `/getting-started` ranks for "how to claim business listing"
- [ ] SEM: "free business listing" + "Google Business Profile claim" campaigns running
- [ ] Referral: double-sided incentive working; tracking in Mixpanel
- [ ] Email nurture: claim → connect → upgrade sequences active
- [ ] Partner: 3 POS applications submitted; agency certification page live
- [ ] Investor: Monthly update sent; 10 intros requested; data room accessible
- [ ] Founder: 10 seed calls completed; 3 demos booked
- [ ] Analytics: Claim, Connect, Upgrade, AddOnAttach events verified in dashboard

---

#### 20.6 Phase 5: Optimize & Scale (Week 6+)

**Goal:** Data-driven iteration; operationalize Launch Pack/Managed+; scale partner/investor.

| Focus | Activities | Owner | Cadence |
|-------|------------|-------|---------|
| **Funnel optimization** | Weekly funnel review: claim→connect→upgrade drop-offs; A/B test hero, packages, CTAs | Growth + Eng | Weekly |
| **Add-on attach** | In-app prompts at value moments; trial-end Managed+ offer; Launch Pack at claim | Product + Marketing | Bi-weekly |
| **Seed engine** | Score model v2; direct mail top 100; retargeting audiences; partner referrals | Growth + Sales | Weekly |
| **Partner pipeline** | Monthly partner review; co-marketing calendar; certification cohort 2 | Partner Lead | Monthly |
| **Investor pipeline** | Monthly update; 10 new intros; data room refresh; term sheet negotiation | Founder + CoS | Monthly |
| **Launch Pack/Managed+ ops** | Hire ops lead; template SOPs; capacity dashboard; waitlist if >2 weeks | Founder + Ops | Month 2 |
| **Merchant proof** | 10 real stories collected; `/customers/[slug]` case studies published | Marketing | Month 2 |

**North Star Dashboard (Review Monthly):**
| Metric | Target | Status |
|--------|--------|--------|
| Total Merchants | 5,000 | — |
| Paid Subscriptions | 1,200 | — |
| MRR | $180k | — |
| Launch Pack Attach | 25% | — |
| Managed+ Attach | 15% | — |
| NRR | >105% | — |
| Partner-Sourced MRR | 30% | — |
| Directory Listings | 25,000 | — |

---

#### 20.7 Decision Gates — Go/No-Go Criteria

| Gate | Criteria | If No-Go |
|------|----------|----------|
| **Phase 1 → 2** | All Phase 1 checklist ✅; no P0 bugs in staging | Extend Phase 1 by 1 week |
| **Phase 2 → 3** | Core pages pass accessibility + mobile + performance (LCP <2.5s) | Fix perf/accessibility before proceeding |
| **Phase 3 → 4** | Feature pages template consistent; CommerceFAQ working; illustrations in place | Complete missing illustrations; fix template drift |
| **Phase 4 → Launch** | Staging = Production parity; analytics verified; launch checklist 100% | Delay launch; do not ship broken |
| **Launch → Scale** | Month 1: 500 claims, 50 paid, $10k MRR, 3 partner LOIs | Diagnose: traffic? conversion? product? Iterate. |

---

#### 20.8 Resource Allocation Summary

| Role | Phase 0-1 | Phase 2-3 | Phase 4-5 | Ongoing |
|------|-----------|-----------|-----------|---------|
| **Founder** | Spec sign-off, hiring, pitch assets | Seed calls (10/week), partner exec syncs | Investor outreach, board, merchant advisory | 10-15 hrs/week |
| **Chief of Staff** | CRM, tracker, calendar, assets | Founder ops, intro tracking, monthly update | Investor/partner pipeline hygiene | Full-time |
| **Eng Lead** | Architecture, constants, components | Page implementation, find/replace | Deploy, analytics, A/B infra | 1 FTE |
| **Frontend Eng (2)** | Components, Storybook, tests | Page builds, feature pages | Optimization, A/B tests | 2 FTE |
| **Design Lead** | Illustration briefs, system | Page design, illustrations | Marketing assets, case studies | 1 FTE |
| **Marketing Lead** | Drip sequences, proof CMS | SEO content, SEM, referral, nurture | Launch, funnel, proof collection | 1 FTE |
| **Marketing Ops** | Email/SMS platform, seed lists | Drip optimization, retargeting | Seed engine v2, direct mail | 1 FTE |
| **Partner Lead** | Portal v1, partner list | Applications, certification, BD | Co-sell, co-marketing, pipeline | 1 FTE |
| **Sales (Inside)** | — | Seed outbound script, top 50 | Demos, pilots, handoff to AE | 1 FTE |
| **Ops (Launch/Managed+)** | — | — | Hire Month 2; SOPs, capacity | 1 FTE (Month 2+) |
| **Data/Analytics** | Event schema, Mixpanel | Dashboards, alerts | Funnel analysis, scoring model | 0.5 FTE |

---

#### 20.9 Quick-Reference Checklists

**Daily (Founder):**
- [ ] 2 seed calls (15 min each)
- [ ] 1 partner exec touch (async or call)
- [ ] Review Chief of Staff daily brief (intros, replies, calendar)

**Weekly (Team):**
- [ ] Monday: Funnel review (30 min) — claim→connect→upgrade→add-on
- [ ] Tuesday: Partner pipeline (30 min) — stages, blockers, next actions
- [ ] Wednesday: Investor update draft (Founder + CoS, 30 min)
- [ ] Thursday: Content/SEO review (Marketing, 30 min)
- [ ] Friday: Retro + Phase gate check (All leads, 45 min)

**Monthly (Leadership):**
- [ ] North Star dashboard review
- [ ] Partner agreement status
- [ ] Investor pipeline + data room refresh
- [ ] Launch Pack/Managed+ capacity + quality
- [ ] Merchant proof collection status
- [ ] Budget vs. actual (CAC, LTV, burn)

---

#### 20.10 Communication Templates (Starter)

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

**Partner Intro Request (to Investor):**
> Subject: Intro request — [Partner Name] at [Clover/Square/Toast]
>
> Hi [Investor Name],
>
> We're launching our POS partner program. [Partner] is a top priority — their merchants need exactly what we do (native sync + Google SWIS + deposit commerce).
>
> Could you intro me to [Partner Contact]? Happy to share our partner deck first.
>
> Thanks, [Founder]

**Monthly Investor Update (1-pager):**
> **VisibleShelf — [Month] Update**
>
> **Metrics:** Merchants: X | Paid: Y | MRR: $Z | NRR: % | CAC: $ | LTV: $
>
> **Wins:** [3 bullets: e.g., "Launched partner program with Clover", "500 seeds claimed", "Closed 3 Get Sales pilots"]
>
> **Asks:** [3 bullets: e.g., "Intro to Square VP Partnerships", "Intro to 2 vertical SaaS angels", "Follow-on signal"]
>
> **Pipeline:** [Partner: $X | Sales: $Y | PLG: $Z]
>
> **Cash:** $[X] runway [Y] months

---

# GAP ANALYSIS & SELF-REVIEW
## Spec Quality Assessment — Version 2.0

### Coverage Check: Assessment Gaps + New Context

| Gap | Spec Section | Status |
|-----|--------------|--------|
| Too many tier names | §2.2, Appendix C | ✅ 3 core packages + 3 add-ons |
| Pricing opacity | §3, Appendix C | ✅ Real dollars everywhere |
| Clover-heavy messaging | §4, Appendix A | ✅ POS-neutral + find/replace |
| No social proof | §6, §6.2, §6.3 | ✅ MerchantProofStrip on all pages |
| "What happens after trial?" | §9, §9.2 | ✅ TrialTermsCard with state diagram |
| "How hard is this really?" | §7, §7.2 | ✅ /getting-started page with timeline |
| "What if I don't use Clover?" | §4.2, §4.3, ILL-03 | ✅ Four equal paths illustration |
| Multi-location relevance | §10 | ✅ Growth framing for single stores |
| Commitment commerce objections | §8, §8.3 | ✅ CommerceFAQ with 7 Q&As |
| Homepage narrative clarity | §11 | ✅ Reduced phrases, renamed pillars |
| Feature page consistency | §14 | ✅ Standard template for all pages |
| Missing illustrations | §15, §15.1 | ✅ 10 new illustrations specified |
| Copy voice standards | §16 | ✅ Banned phrases, definitions, principles |
| **Profile claiming (Google/FB/Yelp)** | §5.4, §15.1 (ILL-02) | ✅ Explicit in packages + Launch Pack |
| **Review/reputation management** | §5.5, Appendix C | ✅ Tiered features + Managed+ add-on |
| **Done-for-you setup (Launch Pack)** | §2.2, §5.4, Appendix C | ✅ $299 one-time add-on |
| **Managed maintenance (Managed+)** | §2.2, §5.5, Appendix C | ✅ $99/mo add-on with tiered features |
| **Modular "many hats" communication** | §1.1, §5.2, §5.3 | ✅ ServiceLayerStrip + layered packages |
| **Go-to-market strategy** | §19 | ✅ 3 motions + Seed Claiming Engine |
| **Seed claiming as PLG accelerator** | §19.1.1 | ✅ 6 tactics, tech requirements, budget |
| **Founder/inventor seeding & pitch** | §19.11 | ✅ Time allocation, pitch variants, targeting |
| **Investor & partner outreach** | §19.11.8 | ✅ 7 investor channels, 7 partner channels, resources |
| **Execution playbook & checklists** | §20 | ✅ 5 phases, decision gates, resource plan, templates |

### Spec Quality Criteria — Self-Score

| Criterion | Score (1-10) | Notes |
|-----------|-------------|-------|
| **Actionability** | 9.5 | Every component, file, illustration, copy block specified |
| **Completeness** | 9.5 | All assessment gaps + new context gaps addressed |
| **Consistency** | 9 | Appendix C is single source of truth; cross-referenced |
| **Feasibility** | 8 | 5 weeks; illustration work parallelizable; add-ons are new but scoped |
| **Traceability** | 9.5 | Appendix A maps every file to spec section |
| **Merchant-centricity** | 9.5 | Modular buying, honest constraints, concrete outcomes |
| **Supersession clarity** | 10 | Header + Appendix A explicitly list replaced files |

### Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Add-on complexity confuses merchants | Medium | High | AddOnsStrip visually distinct; "Boost your plan" label; only shown after core package selection |
| Launch Pack / Managed+ operational capacity | High | High | Phase 5 includes capacity planning; start with waitlist if needed |
| Illustration bottlenecks (10 assets) | Medium | High | Start ILL-01,02,05,09,10 in Phase 1; use placeholders for dev |
| Profile claiming at scale (5 platforms) | Medium | Medium | Launch Pack includes "we handle verification callbacks" — scope clearly |
| Internal resistance to 3-package + add-ons | Medium | High | Appendix C is contract; capability matrix in modal preserves detail |

### Final Verdict

**This spec is ready for implementation.** It:
- Supersedes prior specs explicitly
- Captures the platform's full scope: presence, reputation, catalog, storefront, commerce, multi-location + done-for-you setup + managed maintenance
- References every touched page/component by file path
- Specifies 10 new illustrations with locations and descriptions
- Provides exact copy for new components and feature bundles
- Includes implementation phasing and success metrics
- Passes gap analysis with no unresolved gaps

**Next step:** Kick off Phase 1 with engineering/design leads using Appendix A as the work breakdown.

---

### 21. Brand & Social Media Playbook — LinkedIn + Multi-Platform

**Premise:** The platform has accounts on LinkedIn, Twitter/X, Instagram, Facebook, YouTube — but they're inactive. This section activates them as a **trust accelerator** for all three GTM motions. Goal: transform social from "broadcast" to "merchant conversation layer."

---

#### 21.1 Brand Voice — Social Adaptation

| Platform | Voice Adaptation | Primary Audience | Posting Cadence |
|----------|------------------|------------------|-----------------|
| **LinkedIn** | Professional, insight-led, founder voice | Merchants (decision-makers), partners, investors, talent | 3-4x/week |
| **Twitter/X** | Real-time, tactical, community | Merchants (operators), devs, local SEO nerds | Daily |
| **Instagram** | Visual, merchant-story, behind-the-scenes | Merchants (visual thinkers), agencies | 3x/week + Stories |
| **Facebook** | Community, local, event-focused | Merchants (local), neighborhood groups | 2x/week |
| **YouTube** | Educational, evergreen, search-optimized | Merchants (DIY), partners, SEO | 2x/month |

**Core Pillars (All Platforms):**
1. **Merchant Wins** — "Maria at La Tienda Latina added 40% foot traffic"
2. **Tactical Education** — "How to claim your Google Business Profile in 3 minutes"
3. **Platform Truth** — "Here's why deposit commerce cuts no-shows 85%"
4. **Founder/Builder Voice** — "I built this because my dad's store was invisible"
5. **Partner/Industry Signal** — "Proud to launch with Clover — here's what it means for you"

---

#### 21.2 LinkedIn Company Page — Reactivation Plan

**Current State:** Exists, inactive, ~[X] followers, no posts in 6+ months.

**Week 1-2: Foundation**
| Task | Owner | Done When |
|------|-------|-----------|
| Audit page: logo, banner, tagline, About section, CTA button | Marketing + Design | Banner: "Your shelves, visible where neighbors search" |
| Claim/customize vanity URL: `linkedin.com/company/visibleshelf` | Marketing | Done |
| Add 3 showcase pages: **For Merchants**, **For Partners**, **For Developers** | Marketing | Each with unique CTA |
| Set up Lead Gen Forms: "Book Demo", "Claim Free Listing", "Partner Inquiry" | Marketing Ops | Connected to HubSpot |
| Employee advocacy: Add all team as employees; notify to follow | Chief of Staff | 100% team following |

**Week 3-4: Content Launch**
| Content Type | Frequency | Format | Example |
|--------------|-----------|--------|---------|
| **Founder's Note** | Weekly (Mon) | Text + image (1080x1080) | "Why deposit commerce works — and why we default to 15%" |
| **Merchant Spotlight** | Biweekly (Wed) | Carousel (5-7 slides) | "How La Tienda Latina claimed 3 locations in 1 hour" |
| **Tactical Guide** | Weekly (Fri) | Single-image + link to blog | "5 steps to get your products on Google Maps" |
| **Partner/Platform News** | As needed | Native LinkedIn article | "Our Clover integration: native sync, no middleware" |
| **Team/Hiring** | Monthly | Photo + story | "Meet Sarah, our Merchant Success Lead — former shop owner" |

**LinkedIn-Specific Tactics:**
- **Document posts (PDF):** Upload "Local Retail Visibility Checklist" — high reach, downloadable
- **Polls:** "What's your biggest local visibility challenge?" → comment thread = leads
- **Events:** Host "Local Retail Office Hours" monthly — free, registration = leads
- **Newsletter:** "VisibleShelf Weekly" — subscribe on page; 500 subs target Month 3
- **Employee Advocacy:** Weekly Slack prompt: "Share this post — add your take" → 5x reach

**KPIs (Month 3):**
- Followers: 2,000 (from ~X)
- Engagement rate: >4%
- Lead gen form submissions: 50/mo
- Newsletter subs: 500
- Employee advocacy reach: 10x company page

---

#### 21.3 Twitter/X — Real-Time Merchant Community

**Strategy:** Be the "local retail visibility" account merchants tag when they have questions.

| Content Type | Frequency | Example |
|--------------|-----------|---------|
| **Daily Tip** | Daily (9am ET) | "Tip: Your Google Business Profile hours override your website. Update both. #LocalSEO" |
| **Merchant Quote RT** | 3x/week | RT merchant tweet: "Just claimed our listing on @visibleshelf — 2 mins, free!" |
| **Thread (Weekly)** | Weekly (Tue) | "1/7: Why 70% of local searches don't show independent retailers. Thread 🧵" |
| **Live Commentary** | During events | NRF, NGA, Google I/O — real-time takes |
| **Support/Answer** | Reactive | Reply to every mention <2 hrs; "DM us your listing URL — we'll check" |

**Growth Tactics:**
- **List:** "Local Retail Leaders" — 50 merchants, engage daily
- **Spaces:** Monthly "Ask a Founder: Local Visibility" — 30 min live audio
- **Hashtag Ownership:** #LocalRetailVisibility #VisibleShelf — use consistently
- **Partner Tagging:** Tag @Clover @Square @Toast in integration posts

**KPIs (Month 3):**
- Followers: 3,000
- Engagement rate: >3%
- Mentions/day: 20+
- DM conversations: 30+/mo

---

#### 21.4 Instagram — Visual Merchant Stories

**Strategy:** Show, don't tell. Merchants' stores, products, shelves — the "after" state.

| Content Type | Frequency | Format |
|--------------|-----------|--------|
| **Merchant Spotlight Reel** | Weekly | 60-sec: store walkthrough + owner interview |
| **Before/After Carousel** | Biweekly | Slide 1: Empty Google Maps pin → Slide 2: Products visible |
| **Tactic Tuesday** | Weekly | Single image: "How to add 5 products in 5 minutes" |
| **Founder Behind-the-Scenes** | Monthly | Stories: building feature, visiting merchant, packing Launch Pack |
| **UGC Repost** | Ongoing | Merchant tags @visibleshelf → repost to Stories + Highlights |

**Highlights (Permanent):**
- `Getting Started` (claim → connect → live)
- `Merchant Stories` (all spotlights)
- `Features` (catalog, visibility, storefront, commerce)
- `Partners` (Clover, Square, agency logos)
- `FAQ` (common questions answered)

**KPIs (Month 3):**
- Followers: 2,500
- Reel views: 5,000+/mo
- Profile visits: 500+/mo
- Link clicks: 200+/mo

---

#### 21.5 Facebook — Local Community & Groups

**Strategy:** Meet merchants where they already talk — neighborhood groups, industry associations.

| Tactic | Execution |
|--------|-----------|
| **Page Posts** | 2x/week: merchant story + link to claim; event promo |
| **Group Engagement** | Join 20 local business groups (Chamber, Main Street, ethnic grocers, etc.) — answer questions, don't pitch |
| **Events** | "Free Listing Claim Workshop" — monthly, virtual + in-person (partner with local SBDC) |
| **Reviews** | Ask every happy merchant for Facebook review — social proof for local search |
| **Messenger** | Auto-reply: "Claim your free listing: [link] — or DM us your business name" |

**KPIs (Month 3):**
- Page followers: 1,500
- Group engagement: 50 comments/week
- Event signups: 30/mo
- Messenger conversations: 20+/mo

---

#### 21.6 YouTube — Evergreen Education & SEO

**Strategy:** Own "how to" search for local retail visibility. Videos = landing pages.

| Video Series | Cadence | Target Keywords |
|--------------|---------|-----------------|
| **VisibleShelf Academy** | 2x/month | "how to claim Google Business Profile", "local inventory ads setup", "deposit vs full payment" |
| **Merchant Case Studies** | 1x/month | "[Merchant Name] VisibleShelf review", "local retail visibility results" |
| **Feature Walkthroughs** | 1x/month | "VisibleShelf catalog sync tutorial", "storefront builder demo" |
| **Founder Q&A** | Quarterly | "VisibleShelf founder answers: is it worth it?" |

**SEO Optimization:**
- Title: `[Keyword] | VisibleShelf` (e.g., "How to Get Your Products on Google Maps | VisibleShelf")
- Description: First 2 lines = hook + link to claim page
- Chapters: Timestamped sections for retention
- End screen: Subscribe + "Claim Free Listing" link
- Shorts: 60-sec clips from long-form → daily Shorts

**KPIs (Month 3):**
- Subscribers: 1,000
- Views/mo: 10,000
- Search traffic: 40% of views
- Click-through to claim: 200+/mo

---

#### 21.7 Cross-Platform Content Engine

**Single Source → Multi-Platform Adaptation:**

| Source Asset | LinkedIn | Twitter/X | Instagram | Facebook | YouTube |
|--------------|----------|-----------|-----------|----------|---------|
| **Merchant Interview (30 min)** | Carousel + article | Thread (7 tweets) | Reel (60s) + carousel | Event promo + group post | Full video (10 min) + Shorts |
| **Tactical Guide (Blog)** | Document post + newsletter | Thread + link | Carousel (5 steps) | Group share + event | Video walkthrough |
| **Founder Note (Email)** | Native post (text+image) | Thread | Story + Highlight | Page post | — |
| **Partner Launch** | Article + partner tag | Thread + partner tag | Reel with partner logo | Event + group | Joint webinar recording |

**Production Workflow:**
1. **Monday:** Content planning — assign source assets for week
2. **Tuesday-Wednesday:** Capture (merchant visit, founder recording, partner call)
3. **Thursday:** Edit + adapt for each platform
4. **Friday:** Schedule (Buffer/Later/Hootsuite) + Slack to team for engagement
5. **Next Monday:** Review analytics → double down on winners

**Team Roles:**
- **Content Lead:** Strategy, calendar, merchant coordination
- **Creator (0.5 FTE):** Shoot/edit video, design carousels, write copy
- **Community Manager (0.5 FTE):** Schedule, reply, monitor, report
- **Founder:** Weekly note, monthly video, quarterly webinar (not daily ops)

---

#### 21.8 Social → GTM Motion Integration

| Motion | Social Role | Attribution |
|--------|-------------|-------------|
| **PLG (Motion A)** | Top-of-funnel: SEO-optimized content → claim page | UTM: `utm_source=linkedin&utm_medium=social&utm_campaign=claim` |
| **Seed Engine** | Retargeting: seed claim page visitors → social ads | Pixel: Meta/LinkedIn pixel on claim page |
| **Sales (Motion B)** | Credibility: merchant stories, founder thought leadership | LinkedIn: decision-maker views profile → demo request |
| **Partner (Motion C)** | Co-marketing: joint posts, partner tags, shared events | Partner tags @visibleshelf → their audience sees us |
| **Investor** | Signal: traction, team, merchant love | Monthly update shared; "portfolio company" tags |

**Attribution Setup:**
- UTM builder in Notion (standardized names)
- GA4 + Mixpanel: track social → claim → upgrade
- HubSpot: social source on contact record
- Monthly dashboard: CAC by social channel

---

#### 21.9 Crisis & Reputation Guidelines

| Scenario | Response |
|----------|----------|
| **Merchant complaint public** | Reply <1 hr: "Sorry to hear — DM us your listing URL, [Name] from our team will fix today" |
| **Platform outage** | Post within 15 min: "We're aware of [issue]. Team on it. Updates every 30 min at status.visibleshelf.com" |
| **Competitor attack** | Don't engage. Amplify merchant love instead. |
| **Negative press** | Founder statement within 2 hrs: transparent, specific, action-oriented |
| **Merchant data concern** | "We never sell merchant data. Here's our policy: [link]. Questions? [email]" |

**Escalation:** Community Manager → Marketing Lead → Founder (if legal/reputational)

---

#### 21.10 Resource Requirements

| Resource | Cost | Timeline |
|----------|------|----------|
| **Community Manager** (0.5 → 1 FTE) | $35-55k/yr | Hire Month 1 |
| **Creator** (0.5 FTE, contractor) | $30-40k/yr | Month 1 |
| **Scheduling Tool** (Buffer/Later) | $600/yr | Month 1 |
| **Design Templates** (Canva/Figma) | $2k one-time | Month 1 |
| **Video Equipment** (if not owned) | $3k one-time | Month 1 |
| **LinkedIn Sales Navigator** (for outbound) | $1,200/yr | Month 2 |
| **Social Listening** (Brandwatch/Sprout) | $5k/yr | Month 3 |

**Phase 1 Goal (Month 1-2):** Consistency over volume. 3 LinkedIn, 7 Twitter, 3 Instagram, 2 Facebook, 2 YouTube per week — executed reliably.

**Phase 2 Goal (Month 3+):** Optimization. Double down on top 2 platforms by engagement → leads.

---

#### 21.11 Quick-Start Checklist (Week 1)

- [ ] Audit all 5 accounts: credentials, access, current state
- [ ] Update LinkedIn: banner, About, CTA, showcase pages, lead forms
- [ ] Set up scheduling tool; connect all accounts
- [ ] Create design templates: carousel, quote card, merchant spotlight, tip card
- [ ] Build content calendar (Notion): 4 weeks planned
- [ ] Identify 10 merchants for Month 1 spotlights; schedule visits
- [ ] Founder records first "Founder's Note" video + LinkedIn post
- [ ] Team Slack: #social-engagement channel; weekly prompt
- [ ] UTM builder doc shared; GA4 events verified
- [ ] Crisis response doc in Notion; team acknowledged

---

### 22. AI Co-Worker Playbook — Social & Brand Operations

**Premise:** The Community Manager + Creator shouldn't do repetitive work. An AI co-worker (Claude/ChatGPT + automation) handles 70% of calendar planning, copy generation, adaptation, scheduling, and reporting — freeing humans for high-leverage: merchant visits, founder recording, partner calls, strategy.

---

#### 22.1 AI Role Definition

| AI Co-Worker | Human Counterpart | Scope |
|--------------|-------------------|-------|
| **Content Planner** | Content Lead | Weekly calendar generation, merchant coordination emails, asset assignment |
| **Copy Generator** | Creator | First-draft copy for all 5 platforms (from source asset + brand voice) |
| **Adapter** | Creator | Platform-specific adaptation (LinkedIn carousel → Twitter thread → Instagram caption) |
| **Scheduler** | Community Manager | Buffer/Later API calls, optimal timing, UTM attachment, collision detection |
| **Reporter** | Marketing Lead | Weekly analytics digest, anomaly alerts, top-performer identification |
| **Listener** | Community Manager | Mention monitoring, sentiment scoring, reply drafting (human approves) |
| **Asset Manager** | Creator | File naming, folder structure, version control, design template population |

**Boundary Rule:** AI never posts without human approval. AI never replies to merchants without human sign-off. AI proposes; human disposes.

---

#### 22.2 Weekly AI Workflow (Automated)

```mermaid
graph TD
    A[Monday 8am: AI Content Planner] --> B[Generates 4-week calendar from:
    - Merchant visit schedule
    - Founder availability
    - Partner launch dates
    - Seasonal/industry events
    - Evergreen topic pool]
    B --> C[Monday 9am: Human Review + Approve]
    C --> D[Tuesday-Wednesday: Capture Day
    - Merchant visits (Creator)
    - Founder recording (Founder)
    - Partner calls (Partner Lead)]
    D --> E[Wednesday 6pm: Raw Assets → AI Adapter]
    E --> F[Generates per-platform drafts:
    - LinkedIn: carousel copy + alt text
    - Twitter: thread + hashtags
    - Instagram: caption + hashtags + Story text
    - Facebook: post + group variants
    - YouTube: title + description + chapters + tags]
    F --> G[Thursday 9am: Human Review + Edit]
    G --> H[Thursday 10am: AI Scheduler → Buffer/Later]
    H --> I[Friday 8am: AI Reporter → Weekly Digest]
    I --> J[Monday: Cycle repeats]
```

---

#### 22.3 AI Prompts — Core Templates (Notion Database)

**Template 1: Weekly Calendar Generator**
```
You are the Content Planner for VisibleShelf (local retail visibility platform).
Brand voice: Professional, insight-led, founder voice (LinkedIn); Real-time, tactical (Twitter); Visual, merchant-story (Instagram); Community, local (Facebook); Educational, evergreen (YouTube).

Inputs:
- Merchant visits this week: {{merchant_visits}}
- Founder availability: {{founder_slots}}
- Partner launches: {{partner_launches}}
- Industry events: {{industry_events}}
- Evergreen topic pool: {{evergreen_topics}}
- Last week's top performers: {{top_performers}}

Output: 4-week content calendar (Markdown table) with columns:
Week | Day | Platform | Content Type | Source Asset | Theme/Pillar | Status | Assigned To | UTM Campaign

Rules:
- 3 LinkedIn, 7 Twitter, 3 Instagram, 2 Facebook, 2 YouTube per week
- Distribute pillars: 40% Merchant Wins, 25% Tactical Education, 20% Platform Truth, 10% Founder Voice, 5% Partner Signal
- No same topic on same platform within 14 days
- Flag collisions with partner/founder availability
```

**Template 2: Multi-Platform Adapter**
```
You are the Adapter for VisibleShelf.
Source asset: {{source_asset_transcript_or_text}}
Source type: {{merchant_interview | tactical_guide | founder_note | partner_launch}}
Target platforms: LinkedIn, Twitter/X, Instagram, Facebook, YouTube

For EACH platform, output:
1. Format recommendation (carousel, thread, reel, post, video)
2. Full copy (headline, body, CTA, hashtags, alt text)
3. Visual spec (aspect ratio, text overlay suggestions, carousel slide count)
4. UTM parameters (standardized: utm_source=platform&utm_medium=social&utm_campaign={{campaign}}&utm_content={{asset_id}})
5. Optimal posting time (based on platform analytics)

Brand voice per platform: {{platform_voice_rules}}
Character limits: {{platform_limits}}
Hashtag strategy: {{hashtag_rules}}
```

**Template 3: Weekly Analytics Reporter**
```
You are the Reporter for VisibleShelf.
Input: Raw analytics CSV from Buffer/Later + GA4 + Mixpanel (last 7 days)

Output: Executive summary (Slack-ready markdown):
## 📊 Social Weekly — {{date_range}}

### Top Line
- Total impressions: {{total_impressions}} ({{wow_change}})
- Total engagement: {{total_engagement}} ({{wow_change}})
- Profile visits: {{profile_visits}} ({{wow_change}})
- Link clicks → claim page: {{claim_clicks}} ({{wow_change}})
- Leads (HubSpot): {{leads}} ({{wow_change}})

### Top 3 Performers
1. {{post_1}} — {{metric}} — Why it worked: {{insight}}
2. {{post_2}} — {{metric}} — Why it worked: {{insight}}
3. {{post_3}} — {{metric}} — Why it worked: {{insight}}

### Platform Health
| Platform | Impressions | Engagement Rate | Clicks | Trend |
|----------|-------------|-----------------|--------|-------|
| LinkedIn | {{li_imp}} | {{li_er}} | {{li_cl}} | {{li_trend}} |
| Twitter | {{tw_imp}} | {{tw_er}} | {{tw_cl}} | {{tw_trend}} |
| Instagram | {{ig_imp}} | {{ig_er}} | {{ig_cl}} | {{ig_trend}} |
| Facebook | {{fb_imp}} | {{fb_er}} | {{fb_cl}} | {{fb_trend}} |
| YouTube | {{yt_views}} | {{yt_ctr}} | {{yt_subs}} | {{yt_trend}} |

### Anomalies & Alerts
- {{anomaly_1}}
- {{anomaly_2}}

### Recommended Actions (Next Week)
- {{action_1}}
- {{action_2}}
- {{action_3}}
```

**Template 4: Mention Monitor & Reply Drafter**
```
You are the Listener for VisibleShelf.
Input: New mentions from Brandwatch/Sprout (last 4 hours)

For EACH mention, classify:
- Type: compliment | question | complaint | feature_request | competitor | spam
- Sentiment: positive | neutral | negative
- Urgency: low | medium | high | critical
- Requires human reply: yes/no

For mentions requiring reply, draft response:
- Tone: helpful, human, non-defensive
- Max 280 chars (Twitter) / 3000 chars (LinkedIn/FB)
- Include: "DM us your listing URL" for complaints/questions
- Tag: @CommunityManager for approval

Output: Table with columns: Platform | Author | Type | Sentiment | Urgency | Draft Reply | Approve?
```

---

#### 22.4 Technical Implementation

| Component | Tool | Integration |
|-----------|------|-------------|
| **AI Orchestration** | n8n / Zapier / Make | Workflow: Calendar → Capture → Adapt → Schedule → Report |
| **LLM Provider** | Anthropic API (Claude) / OpenAI | Prompt templates stored in Notion; version-controlled |
| **Scheduling API** | Buffer API / Later API | POST scheduled posts; GET analytics; webhook on publish |
| **Analytics Ingestion** | GA4 + Mixpanel + HubSpot APIs | Daily pull → CSV → AI Reporter prompt |
| **Mention Monitoring** | Brandwatch / Sprout Social API | Webhook → AI Listener → Slack #social-approvals |
| **Asset Storage** | Google Drive / Notion | Structured folders: `/Social/{{YYYY-MM}}/{{platform}}/{{asset_id}}` |
| **Human Approval** | Slack + Notion | Buttons: ✅ Approve | 🔄 Revise | ❌ Reject |

**Data Flow:**
```
Notion (Calendar) → n8n (AI Planner) → Notion (Approved Calendar)
    ↓
Capture (Human) → Google Drive (Raw Assets)
    ↓
n8n (AI Adapter + Prompts) → Notion (Draft Posts per Platform)
    ↓
Human Review (Notion/Slack) → Approved
    ↓
n8n (AI Scheduler) → Buffer/Later (Scheduled)
    ↓
Published → Buffer/Later Webhook → GA4/Mixpanel (Events)
    ↓
Daily Pull → n8n (AI Reporter) → Slack #social-analytics
```

---

#### 22.5 AI Governance & Quality Gates

| Gate | Rule | Enforcement |
|------|------|-------------|
| **Brand Voice** | All copy scored against voice rubric (0-100) | Auto-reject <80; human reviews 80-90; auto-approve 90+ |
| **Factual Accuracy** | No invented metrics, features, or merchant quotes | AI cites source asset ID for every claim |
| **Compliance** | No PII, no unverified claims, no competitor bashing | Keyword blocklist + regex patterns |
| **UTM Hygiene** | Every link has standardized UTM | Validator in scheduler; fail if missing |
| **Collision Detection** | No duplicate topics/platform/14 days | Calendar cross-check in planner |
| **Accessibility** | Alt text on all images; captions on video | Required fields in adapter output |

**Human-in-the-Loop Checkpoints:**
1. **Calendar Approval** (Mon 9am) — Content Lead ✅
2. **Draft Review** (Thu 9am) — Creator + Marketing Lead ✅
3. **Schedule Confirmation** (Thu 10am) — Community Manager ✅
4. **Reply Approval** (Real-time) — Community Manager ✅ Slack buttons

---

#### 22.6 Prompt Library — Notion Structure

```
/AI Prompts (Notion Database)
├── 01_Calendar_Planner
│   ├── v1.0 (current)
│   ├── v1.1 (added seasonal events)
│   └── Test Results (A/B: with/without evergreen pool)
├── 02_Multi_Platform_Adapter
│   ├── LinkedIn_Carousel
│   ├── Twitter_Thread
│   ├── Instagram_Reel_Caption
│   ├── Facebook_Group_Post
│   └── YouTube_SEO_Optimized
├── 03_Weekly_Reporter
│   ├── Executive_Summary
│   └── Deep_Dive (monthly)
├── 04_Mention_Listener
│   ├── Classifier
│   └── Reply_Drafter
├── 05_Crisis_Response
│   ├── Complaint_Template
│   ├── Outage_Template
│   └── Data_Concern_Template
└── 06_QA_Rubrics
    ├── Brand_Voice_Scorecard
    ├── Factual_Accuracy_Check
    └── Compliance_Patterns
```

**Version Control:** Every prompt change = new version + A/B test (50/50) for 1 week before full rollout.

---

#### 22.7 Onboarding the AI Co-Worker (Week 1-2)

| Step | Action | Owner | Done When |
|------|--------|-------|-----------|
| 1. Set up n8n/Zapier workspace | Workflow skeleton | Eng (Automation) | Day 1 |
| 2. Connect Buffer/Later, GA4, Mixpanel, HubSpot, Brandwatch | API credentials | Eng + Marketing Ops | Day 2 |
| 3. Load prompt templates into Notion | Copy from §22.3 | Content Lead | Day 2 |
| 4. Build Calendar → Adapter → Scheduler workflow | n8n nodes | Eng (Automation) | Day 3-4 |
| 5. Build Reporter workflow (daily pull → weekly digest) | n8n nodes | Eng (Automation) | Day 4 |
| 6. Build Listener workflow (webhook → classify → Slack) | n8n nodes | Eng (Automation) | Day 5 |
| 7. Test run: Generate Week 1 calendar → Human approve | Dry run | Content Lead | Day 5 |
| 8. Test run: Adapter on sample merchant interview | Dry run | Creator | Day 5 |
| 9. Test run: Reporter on last 7 days data | Dry run | Marketing Lead | Day 5 |
| 10. Go live: Week 2 calendar generated by AI | Production | All | Day 8 |

---

#### 22.8 Cost Model

| Component | Monthly Cost | Notes |
|-----------|--------------|-------|
| **LLM API** (Claude 3.5 Sonnet) | $200-500 | ~500K tokens/mo (planner + adapter × 5 platforms × 20 posts + reporter + listener) |
| **Automation Platform** (n8n Cloud / Zapier) | $50-100 | 10 workflows, ~2000 runs/mo |
| **Scheduling Tool** (Buffer/Later) | $50-100 | Team plan |
| **Mention Monitoring** (Brandwatch/Sprout) | $400-800 | 5 platforms, 10K mentions/mo |
| **Analytics APIs** | Free (GA4, Mixpanel, HubSpot) | Rate limits apply |
| **Total** | **$750-1,550/mo** | vs. 0.5 FTE Community Manager ($3-4.5k/mo) |

**ROI:** AI handles ~70% of repetitive work → 0.5 FTE → 0.15 FTE oversight. Savings: ~$2.5k/mo.

---

#### 22.9 Evolution Roadmap

| Phase | Capability | Timeline |
|-------|------------|----------|
| **v1 (Month 1-2)** | Calendar, Adapter, Scheduler, Reporter, Listener | Core loop automated |
| **v2 (Month 3)** | Visual Generator (Canva API → carousel images), Short Clipper (Descript/API → 60s clips from long-form) | Asset production assisted |
| **v3 (Month 4)** | Predictive Scheduler (optimal time per audience segment), Auto-A/B (headline variants) | Optimization automated |
| **v4 (Month 6)** | Merchant DM Responder (FAQ → auto-reply with human fallback), Trend Spotter (industry news → content ideas) | Engagement + ideation assisted |

---

#### 22.10 Quick-Reference: AI Commands (Slack/Notion)

| Command | Trigger | Output |
|---------|---------|--------|
| `/social-calendar` | Slack slash command | This week's approved calendar (Notion link) |
| `/social-draft <asset_id>` | Slack slash command | All 5 platform drafts for review |
| `/social-report` | Slack slash command | Last 7 days executive summary |
| `/social-mentions` | Slack slash command | Unreviewed mentions needing reply |
| `/social-optimize <post_id>` | Notion button | A/B headline variants + predicted winner |

---

#### 22.11 Content Strategy & Posting Engine — Deep Dive

**Goal:** Systematic content production that compounds — every asset is a source for 5+ platforms, every post drives measurable action, every merchant becomes a content flywheel.

---

##### A. Content Pillars — Strategic Mix (Enforced by AI Planner)

| Pillar | % Mix | Purpose | Key Formats | Success Metric |
|--------|-------|---------|-------------|----------------|
| **Merchant Wins** | 40% | Social proof, aspiration | Spotlight carousel, Reel, case study video, quote card | Leads attributed |
| **Tactical Education** | 25% | SEO, authority, utility | How-to carousel, thread, Academy video, checklist PDF | Saves/shares, search rank |
| **Platform Truth** | 20% | Differentiation, objection handling | Explainer carousel, founder video, FAQ post | Trial signups from link |
| **Founder/Builder Voice** | 10% | Trust, humanity, vision | Founder's Note, behind-scenes, Q&A | Engagement rate, replies |
| **Partner/Industry Signal** | 5% | Distribution, credibility | Co-branded post, joint webinar, event promo | Partner referrals |

**AI Enforcement:** Planner validates weekly mix ±5% before calendar approval.

---

##### B. Posting Cadence & Timing — Platform-Optimized

| Platform | Frequency | Optimal Times (ET) | Content Types | AI Scheduler Rules |
|----------|-----------|-------------------|---------------|-------------------|
| **LinkedIn** | 3-4/week | Tue-Thu 8-10am, 12-1pm | Carousel, Document, Article, Poll, Event | No weekends; max 1/day; space 18h+ |
| **Twitter/X** | Daily (7/week) | 9am, 1pm, 4pm | Thread, Tip, RT, Reply, Space promo | 3x/day max; space 3h+; thread = 1 slot |
| **Instagram** | 3/week + Daily Stories | Mon/Wed/Fri 11am, 7pm | Reel, Carousel, Story, Highlight update | No same-day Reel+Carousel; Stories daily |
| **Facebook** | 2/week | Tue/Thu 10am, 2pm | Post, Event, Group share, Review ask | Group shares ≠ page posts; events 2wk ahead |
| **YouTube** | 2/month + 4 Shorts/week | Wed 12pm (long), Daily 9am (Shorts) | Academy, Case Study, Walkthrough, Shorts | Shorts ≠ long-form same day; chapters required |

**AI Scheduler Intelligence:**
- Learns optimal time per platform from historical engagement (4-week rolling)
- Avoids collisions: no two posts same platform within minimum spacing
- Prioritizes: time-sensitive (events, launches) → evergreen → filler
- Auto-reschedules if human adds urgent post

---

##### C. Engagement Protocol — AI-Assisted, Human-Led

**AI Listener Classification → Human Action:**

| Mention Type | AI Classification | SLA | Human Action |
|--------------|-------------------|-----|--------------|
| **Complaint** | Negative sentiment + question/complaint keywords | <1 hr | Reply: "Sorry — DM us your listing URL, [Name] fixes today" + internal ticket |
| **Question** | Question mark + intent keywords (how, what, where) | <2 hrs | Reply with answer + link to resource; if complex → "DM us, [Name] will walk you through" |
| **Compliment** | Positive sentiment + praise keywords | <4 hrs | Like + reply "Thank you! 🙏" + ask permission to feature |
| **Feature Request** | "Wish", "need", "add", "feature" keywords | <24 hrs | Reply "Great idea — added to roadmap. DM us for early access?" + log in Productboard |
| **Competitor Mention** | Competitor name + comparison | <4 hrs | Don't engage competitor; reply "We focus on [our differentiator]. Happy to show you — DM?" |
| **UGC/Tag** | @visibleshelf + media | <2 hrs | Repost to Stories/Feed; ask permission for case study |
| **Spam/Bot** | Irrelevant, promotional, suspicious | Immediate | Hide/block; no reply |

**Engagement Quality Rules (AI Enforced):**
- Never use generic "Thanks!" — always specific: "Thanks for sharing your store, Maria!"
- Never copy-paste same reply — AI drafts unique per mention
- Always include next step: DM link, resource link, calendar link
- Tag human owner in Slack for approval before send

---

##### D. Media Asset Pipeline — Capture → Adapt → Publish

**Asset Types & Specs:**

| Asset Type | Source | Primary Platforms | Specs | AI Adaptation |
|------------|--------|-------------------|-------|---------------|
| **Merchant Interview** | 30-min visit (Creator) | All 5 | 4K video, 48kHz audio, signed release | → 10-min YT, 60s Reel, 7-tweet thread, 7-slide carousel, FB event |
| **Founder Recording** | 10-min self-record (Founder) | LinkedIn, Twitter, YT | 1080p, clean audio | → Founder's Note post, Thread, Short |
| **Tactical Demo** | Screen record (Creator) | YouTube, LinkedIn, Twitter | 1440p, captioned | → Academy video, Carousel steps, Thread |
| **Partner Call** | 30-min Zoom (Partner Lead) | LinkedIn, YouTube | 1080p, dual-cam | → Co-branded article, Joint webinar clip |
| **Event Capture** | Live (Creator) | Instagram, Twitter, LinkedIn | Stories + 4K raw | → Daily Stories, Thread highlights, Carousel recap |
| **UGC** | Merchant tags | Instagram, Facebook | As-received | → Repost + permission ask |

**AI Visual Generator (v2, Month 3):**
- **Canva API** → Auto-populate carousel templates: merchant photo + quote + logo + CTA
- **Descript/API** → Auto-clip 60s vertical from 10-min horizontal (speaker detection + keywords)
- **Figma/API** → Auto-generate quote cards, tip cards, stat cards from data

**Asset Naming & Storage:**
```
/Social/{{YYYY-MM}}/{{asset_id}}/
├── raw/
│   ├── {{asset_id}}_video.mp4
│   ├── {{asset_id}}_audio.wav
│   └── {{asset_id}}_transcript.txt
├── adapted/
│   ├── linkedin_{{asset_id}}_carousel.pdf
│   ├── twitter_{{asset_id}}_thread.txt
│   ├── instagram_{{asset_id}}_reel.mp4
│   ├── instagram_{{asset_id}}_carousel.pdf
│   ├── facebook_{{asset_id}}_post.txt
│   └── youtube_{{asset_id}}_video.mp4
├── thumbnails/
│   ├── {{asset_id}}_yt_1280x720.jpg
│   └── {{asset_id}}_ig_1080x1080.jpg
└── metadata.json  (source, merchant, pillars, UTMs, release_signed)
```

---

##### E. Content Calendar — Notion Schema (AI Planner Writes To)

```json
{
  "week": "2026-W03",
  "posts": [
    {
      "id": "sm_2026w03_01",
      "day": "Monday",
      "platform": "LinkedIn",
      "type": "Founder's Note",
      "pillar": "Founder Voice",
      "source_asset": "founder_note_2026w03",
      "copy": { "headline": "...", "body": "...", "cta": "Claim free →", "hashtags": ["#LocalRetail", "#VisibleShelf"] },
      "visual": { "type": "image", "spec": "1080x1080, founder photo + text overlay" },
      "utms": "utm_source=linkedin&utm_medium=social&utm_campaign=founder_note&utm_content=sm_2026w03_01",
      "scheduled_time": "2026-01-19T08:00:00-05:00",
      "status": "approved",
      "approved_by": "content_lead",
      "published": false
    }
  ]
}
```

**AI Planner Constraints (Hard Rules):**
- No more than 1 post/platform/day
- Minimum spacing: LinkedIn 18h, Twitter 3h, Instagram 24h, Facebook 24h, YouTube 7d
- Pillar mix per week: 40/25/20/10/5 ±5%
- No duplicate topic/platform within 14 days
- Founder content only on Founder-available days
- Merchant spotlight only after visit completed + release signed

---

##### F. Posting Checklist — AI Validates Before Schedule

| Check | AI Validation | Human Confirm |
|-------|---------------|---------------|
| UTM present & standardized | ✅ Required | — |
| Alt text on all images | ✅ Required | — |
| Hashtags: 3-5 (LI), 2-3 (TW), 5-10 (IG), 2-3 (FB), 5-8 (YT) | ✅ Count + relevance | — |
| Character limits respected | ✅ Hard limit | — |
| CTA present + link works | ✅ Click test | — |
| Merchant release signed (if featured) | ✅ File exists | — |
| No compliance violations (PII, unverified claims) | ✅ Pattern scan | — |
| Brand voice score ≥80 | ✅ Rubric | — |
| Collision check passed | ✅ Calendar cross-ref | — |
| **Final schedule confirm** | — | ✅ Community Manager |

---

##### G. Engagement → Lead Capture Flow

| Platform | Lead Mechanism | AI Role |
|----------|----------------|---------|
| **LinkedIn** | Lead Gen Forms (Claim, Demo, Partner) | Maps form ID → HubSpot contact; enriches with post context |
| **Twitter/X** | DM "Claim your listing" → auto-reply with link | Classifies DM intent; routes to HubSpot |
| **Instagram** | Link in bio (Linktree) → claim page | Tracks bio click → UTM; Story swipe-up → claim |
| **Facebook** | Messenger auto-reply → claim link | Classifies; logs conversation in HubSpot |
| **YouTube** | End screen + description link → claim | Tracks click → GA4 event; comment questions → AI Listener |

**Attribution:** Every lead carries `social_source`, `social_post_id`, `social_pillar` → CAC by pillar/platform.

---

##### H. Monthly Content Audit — AI Generates, Human Decides

| Audit Dimension | AI Analysis | Human Decision |
|-----------------|-------------|----------------|
| **Top 10 Posts** | By engagement, clicks, leads | Double down format/topic |
| **Bottom 10 Posts** | By engagement, negative sentiment | Kill format/topic; test variant |
| **Pillar Performance** | Leads per pillar / spend | Rebalance next month |
| **Platform Health** | CAC, LTV:CAC, engagement trend | Invest/maintain/sunset |
| **Merchant Flywheel** | % posts from merchant assets | Target: >60% merchant-sourced |
| **Asset Utilization** | Assets used ≥3 platforms | Target: 100% multi-platform |
| **Release Compliance** | % merchant posts with signed release | Target: 100% |

---

#### 22.12 Posting Automation — Buffer/Later API Mapping

**n8n → Buffer/Later Payload:**
```json
{
  "profile_ids": ["linkedin_company", "twitter", "instagram_business", "facebook_page", "youtube"],
  "text": "{{adapted_copy}}",
  "media": {
    "type": "image|video|carousel|document",
    "url": "{{cdn_url}}",
    "thumbnail": "{{thumb_url}}",
    "alt_text": "{{alt_text}}",
    "title": "{{carousel_slide_1_text}}"
  },
  "scheduled_at": "{{iso_timestamp}}",
  "utm": "{{utm_string}}",
  "first_comment": "{{hashtags + ' Claim free: link'}}",
  "location": "{{merchant_city_if_applicable}}",
  "tagged_users": ["{{partner_handle_if_co_branded}}"]
}
```

**Webhook on Publish → GA4 Event:**
```json
{
  "event": "social_post_published",
  "post_id": "{{asset_id}}",
  "platform": "{{platform}}",
  "pillar": "{{pillar}}",
  "utm_campaign": "{{campaign}}",
  "scheduled_vs_actual": "{{delta_minutes}}"
}
```

---

#### 22.13 Crisis Content — AI Pre-Generates, Human Approves

| Scenario | AI Pre-Generates | Human Customizes | Publish SLA |
|----------|------------------|------------------|-------------|
| Platform outage | "We're aware of [issue]. Team on it. Updates at status.visibleshelf.com" | Add specific issue + ETA | <15 min |
| Data breach concern | "We never sell merchant data. Policy: [link]. Questions: [email]" | Add specific concern addressed | <2 hrs |
| Negative press | "We take this seriously. Here's what happened + what we're doing: [link]" | Add facts + actions | <2 hrs |
| Competitor lawsuit | "We compete on merit. Focused on merchants. Statement: [link]" | Legal review required | <4 hrs |
| Major bug affecting merchants | "Bug in [feature] affecting [X] merchants. Fix deploying [time]. Sorry." | Add specifics + workaround | <1 hr |

**AI Constraint:** Never speculate. Only use approved facts from internal incident channel.

---

#### 22.14 Cloud Storage & AI Tool Infrastructure — Google Drive, Gemini, ChatGPT, Claude

**Premise:** The AI co-worker needs a structured, version-controlled, permissioned storage backbone. This section defines the cloud architecture for assets, prompts, knowledge, and collaboration across Google Drive, Gemini NotebookLM, ChatGPT, and Claude.

---

##### A. Google Drive — Primary Asset & Knowledge Repository

**Folder Structure (Team Drive: "VisibleShelf Social"):**
```
/VisibleShelf Social/
├── 01_Strategy/
│   ├── Brand_Voice_Guide.md
│   ├── Content_Pillars.md
│   ├── Platform_Best_Practices.md
│   └── Crisis_Response_Playbook.md
├── 02_Calendar/
│   ├── YYYY-MM_Content_Calendar.xlsx (AI Planner output)
│   └── Archive/
├── 03_Source_Assets/
│   ├── YYYY-MM/
│   │   ├── asset_id_merchant_name/
│   │   │   ├── raw/ (video, audio, transcript)
│   │   │   ├── adapted/ (5 platform outputs)
│   │   │   ├── thumbnails/
│   │   │   ├── metadata.json
│   │   │   └── release_signed.pdf
├── 04_Published/
│   ├── YYYY-MM/
│   │   ├── linkedin/
│   │   ├── twitter/
│   │   ├── instagram/
│   │   ├── facebook/
│   │   └── youtube/
├── 05_Prompts/
│   ├── v1_Calendar_Planner.md
│   ├── v1_Multi_Platform_Adapter.md
│   ├── v1_Weekly_Reporter.md
│   ├── v1_Mention_Listener.md
│   └── Version_History.md
├── 06_Analytics/
│   ├── Weekly_Digests/
│   ├── Monthly_Audits/
│   └── Raw_Exports/
├── 07_Templates/
│   ├── Canva_Links.txt (carousel, quote, tip, spotlight)
│   ├── Figma_File_Link.fig
│   ├── Caption_Templates.md
│   └── UTM_Builder.xlsx
├── 08_Merchant_Assets/
│   ├── merchant_name/
│   │   ├── logos/
│   │   ├── photos/
│   │   ├── release_signed.pdf
│   │   └── brand_guide.pdf
└── 09_Partner_Assets/
    ├── partner_name/
    │   ├── logos/
    │   ├── brand_guide.pdf
    │   └── co_branded_templates/
```

**Permissions:**
| Role | Access |
|------|--------|
| Founder | Owner (full) |
| Marketing Lead | Content Manager (edit all) |
| Content Lead | Content Manager (edit 02-04, 06-07) |
| Creator | Contributor (edit 03, 04, 07) |
| Community Manager | Contributor (edit 02, 04, 06) |
| Partner Lead | Contributor (edit 09, view 07) |
| AI Service Account | Contributor (edit 02, 03, 04, 06) |
| External Contractors | Viewer + specific folder access only |

**Naming Convention:** `YYYY-MM-DD_platform_assetid_vN.ext` (e.g., `2026-01-15_linkedin_sm_2026w03_01_v1.pdf`)

**Sync Rules:**
- AI Scheduler writes to `02_Calendar/` and `04_Published/`
- AI Adapter writes to `03_Source_Assets/YYYY-MM/asset_id/adapted/`
- AI Reporter writes to `06_Analytics/Weekly_Digests/`
- Human uploads raw assets to `03_Source_Assets/YYYY-MM/asset_id/raw/`

---

##### B. Gemini NotebookLM — Knowledge Base & Research Assistant

**Notebook: "VisibleShelf Social Brain"**

**Sources (Auto-Synced from Drive):**
- `/01_Strategy/` → Brand voice, pillars, platform rules
- `/05_Prompts/` → Current prompt versions
- `/06_Analytics/Monthly_Audits/` → Performance history
- `/08_Merchant_Assets/` → Merchant profiles, quotes, metrics
- `/09_Partner_Assets/` → Partner details, co-brand rules
- External: Competitor blogs, Google Search Central, LinkedIn Engineering Blog, Twitter Engineering Blog

**Use Cases:**
| Task | Prompt Pattern | Output |
|------|----------------|--------|
| **Content Ideation** | "Based on last quarter's top 10 posts and current merchant visits, suggest 10 tactical education topics for February" | 10 topics with angles, keywords, merchant tie-ins |
| **Competitive Intel** | "Summarize how Yext, Uberall, Birdeye position on social. What gaps can we exploit?" | 2-page brief with quotes + links |
| **Platform Updates** | "What changed in LinkedIn algorithm 2024? Instagram Reels ranking? YouTube Shorts monetization?" | Actionable summary for Content Lead |
| **Merchant Prep** | "Generate 15 questions for Maria at La Tienda Latina interview. Focus on deposit commerce results." | Question list + expected soundbites |
| **Crisis Prep** | "Draft holding statements for: outage, data concern, negative review viral, competitor lawsuit" | 5 templates with variables |
| **Partner Enablement** | "Create Clover co-marketing kit: key messages, approved logos, hashtag list, UTM rules" | Shareable doc for partner |

**Automation:** n8n weekly → exports Notebook responses to `/01_Strategy/AI_Insights/YYYY-WW.md`

---

##### C. ChatGPT (Team/Enterprise) — Creative & Operational Assistant

**Workspace: "VisibleShelf Social"**

**Custom GPTs (Published to Workspace):**

| GPT Name | Purpose | Instructions Summary |
|----------|---------|---------------------|
| **VisibleShelf Copywriter** | First-draft social copy | Voice rules per platform; pillar constraints; UTM injection; character limits; hashtag strategy |
| **VisibleShelf Adapter** | Multi-platform adaptation | Input: source text → Output: 5 platform drafts with visual specs |
| **VisibleShelf Hashtag Strategist** | Hashtag research + sets | Per-platform sets (branded, category, local, trending); rotation rules |
| **VisibleShelf UTM Builder** | Standardized UTM generation | Enforces naming convention; validates against GA4 |
| **VisibleShelf Crisis Drafter** | Pre-approved crisis copy | Scenarios: outage, data, press, bug, competitor; variables only |
| **VisibleShelf Alt Text Generator** | Accessibility compliance | Descriptive, keyword-rich, ≤125 chars |
| **VisibleShelf Merchant Interviewer** | Question generation | Based on merchant profile, pillar, desired soundbites |

**Shared Instructions (Workspace-Level):**
- Brand voice doc uploaded to knowledge
- Platform specs (character limits, image specs, hashtag rules) uploaded
- UTM convention uploaded
- Compliance rules (no PII, no unverified claims, no competitor bashing)

**Usage Policy:**
- All team members use workspace (not personal accounts)
- Conversations saved to `/05_Prompts/ChatGPT_Conversations/YYYY-MM/`
- Outputs copied to Drive `/03_Source_Assets/` or `/02_Calendar/`
- No merchant PII in prompts (use `merchant_id` only)

---

##### D. Claude (Team/Enterprise) — Analysis, Code & Long-Form Assistant

**Workspace: "VisibleShelf Social"**

**Projects (Knowledge Bases):**
| Project | Sources | Use Case |
|---------|---------|----------|
| **Social Analytics** | GA4 exports, Mixpanel CSVs, HubSpot reports | Weekly digest generation, anomaly detection, cohort analysis |
| **Prompt Engineering** | `/05_Prompts/` + version history | Prompt optimization, A/B design, regression testing |
| **Automation Code** | n8n workflows, Buffer/Later API docs, webhook specs | n8n node generation, API integration, error handling |
| **Content Strategy** | `/01_Strategy/`, `/06_Analytics/Monthly_Audits/` | Pillar rebalance, platform health, merchant flywheel analysis |

**Claude-Specific Workflows:**
1. **Monthly Audit** → Upload GA4 + Mixpanel CSV → "Generate executive audit per §22.11.H template"
2. **Prompt Optimization** → Upload current prompt + 50 outputs → "Score against voice rubric; suggest improvements"
3. **n8n Debug** → Paste workflow JSON + error → "Fix: webhook signature validation failing"
4. **Strategy Session** → "Based on 6 months data, should we sunset Facebook? Show math."

**Output Handling:** Claude artifacts → copied to Drive `/05_Prompts/Claude_Artifacts/YYYY-MM/`

---

##### E. Cross-Tool Workflow — Unified Pipeline

```mermaid
graph LR
    A[Google Drive: Master Assets] --> B[Gemini NotebookLM: Knowledge Base]
    A --> C[ChatGPT: Creative Generation]
    A --> D[Claude: Analysis + Code]
    B -->|Insights| A
    C -->|Drafts| A
    D -->|Audits + Code| A
    A --> E[n8n: Automation Engine]
    E --> F[Buffer/Later: Scheduling]
    E --> G[GA4/Mixpanel: Analytics]
    G --> A
```

**Single Source of Truth:** Google Drive folder structure (§22.14.A)
**Knowledge Layer:** Gemini NotebookLM (always current via Drive sync)
**Creative Layer:** ChatGPT (custom GPTs for repeatable tasks)
**Analysis/Code Layer:** Claude (long-context, reasoning, code)
**Execution Layer:** n8n (orchestrates Drive → AI → Buffer → Analytics → Drive)

---

##### F. Integration Setup Checklist

| Tool | Setup Step | Owner | Done When |
|------|------------|-------|-----------|
| **Google Drive** | Team Drive created, folders per §A, permissions set | Marketing Ops | Day 1 |
| **Google Drive** | Service Account created for n8n + AI writers | Eng (Automation) | Day 1 |
| **Gemini NotebookLM** | Notebook created, Drive folders connected | Content Lead | Day 2 |
| **Gemini NotebookLM** | External sources added (competitor blogs, platform docs) | Content Lead | Day 3 |
| **ChatGPT Enterprise** | Workspace created, custom GPTs published | Eng (AI) | Day 2 |
| **ChatGPT Enterprise** | Brand voice, platform specs, UTM rules uploaded | Content Lead | Day 3 |
| **Claude Enterprise** | Workspace created, projects configured | Eng (AI) | Day 2 |
| **Claude Enterprise** | Drive folders connected via MCP/files | Eng (Automation) | Day 3 |
| **n8n** | Google Drive nodes configured (read/write) | Eng (Automation) | Day 3 |
| **n8n** | Buffer/Later, GA4, Mixpanel, HubSpot nodes configured | Eng (Automation) | Day 4 |
| **n8n** | AI workflow nodes: Planner → Adapter → Scheduler → Reporter | Eng (Automation) | Day 5 |
| **All** | Test run: Asset uploaded → NotebookLM insight → ChatGPT draft → Claude audit → n8n schedule | All | Day 8 |

---

##### G. Cost Model (Extended)

| Component | Monthly Cost | Notes |
|-----------|--------------|-------|
| Google Workspace (Business Plus) | $18/user/mo | 10 users = $180; includes Drive, Gemini NotebookLM |
| ChatGPT Enterprise | $60/user/mo | 5 users = $300; custom GPTs, shared workspace |
| Claude Enterprise | $60/user/mo | 5 users = $300; projects, long context |
| n8n Cloud (Pro) | $200/mo | 10 workflows, 10K executions |
| Buffer/Later (Team) | $100/mo | 5 platforms, 10 users |
| Brandwatch/Sprout | $500/mo | 5 platforms, 10K mentions |
| **Total** | **~$1,580/mo** | vs. 1.5 FTE ($9-13k/mo) |

**ROI:** Full content pipeline (strategy → create → schedule → analyze) automated at ~15% of human cost.

---

##### H. Security & Compliance

| Requirement | Implementation |
|-------------|----------------|
| **Data Residency** | Google Drive: US region; ChatGPT/Claude: Enterprise = data not used for training |
| **Access Control** | Drive permissions per §A; ChatGPT/Claude: workspace members only |
| **Audit Trail** | Drive activity log; ChatGPT/Claude conversation history; n8n execution log |
| **Merchant PII** | Never in AI prompts — use `merchant_id`; raw assets in Drive with signed release |
| **Prompt IP** | All prompts versioned in Drive `/05_Prompts/`; owned by company |
| **Crisis Isolation** | Separate Drive folder `/01_Strategy/Crisis/` with restricted access |

---

##### I. Quick-Reference: Tool Selector (Enterprise Tier)

| Task | Primary Tool | Fallback |
|------|--------------|----------|
| **Store/version assets** | Google Drive | — |
| **Research/ideation from internal knowledge** | Gemini NotebookLM | ChatGPT (with Drive context) |
| **First-draft social copy** | ChatGPT (Copywriter GPT) | Claude |
| **Multi-platform adaptation** | ChatGPT (Adapter GPT) | Claude |
| **Hashtag research** | ChatGPT (Hashtag GPT) | Gemini |
| **UTM generation** | ChatGPT (UTM GPT) | n8n function |
| **Crisis copy** | ChatGPT (Crisis GPT) | Pre-approved Drive templates |
| **Alt text** | ChatGPT (Alt Text GPT) | Gemini |
| **Weekly analytics digest** | Claude (Social Analytics project) | ChatGPT |
| **Monthly audit** | Claude (Social Analytics project) | Gemini |
| **Prompt optimization** | Claude (Prompt Engineering project) | ChatGPT |
| **n8n workflow code** | Claude (Automation Code project) | ChatGPT |
| **Strategy decisions** | Claude (Content Strategy project) | Gemini NotebookLM |

---

### 22.15 Lean/Startup Tier — Cloud & AI Infrastructure ($0-50/mo)

**Premise:** Same capabilities, free tiers + personal accounts + more human-in-the-loop. Designed to migrate seamlessly to Enterprise tier when revenue supports it.

---

#### 22.15.1 Lean Tool Stack

| Function | Tool (Free Tier) | Limit | Upgrade Trigger |
|----------|------------------|-------|-----------------|
| **Cloud Storage** | Google Drive (Personal 15GB) | 15GB total | >10GB used → Workspace Business |
| **Knowledge Base** | Notion (Free) + Gemini (Free) | Unlimited pages; 60 req/min | Team collaboration needed → Notion Plus |
| **Creative AI** | ChatGPT Free (GPT-4o mini) / Claude Free | 40-50 msg/3hr | Volume >50/day → Plus/Pro |
| **Automation** | n8n Self-Hosted (Docker) / Zapier Free | Unlimited (self-host) / 100 tasks/mo | >100 tasks/mo → n8n Cloud/Zapier Pro |
| **Scheduling** | Buffer Free / Later Free | 10 posts/channel, 3 channels | >3 channels or >10 posts → Paid |
| **Analytics** | GA4 (Free) + Mixpanel Free | 100K events/mo | >100K events → Paid |
| **Mention Monitoring** | Google Alerts + TweetDeck (Free) | Manual | Volume >20/day → Brandwatch |
| **Design** | Canva Free | Limited templates | Brand kit needed → Canva Pro |
| **Video** | CapCut / DaVinci Resolve (Free) | No watermark | Team collab → Paid |
| **Transcription** | Whisper.cpp (Local) / Otter Free | 300 min/mo | >300 min → Otter Pro |

**Total Monthly Cost: $0-15** (only if Buffer/Later paid at $15 for 3 channels)

---

#### 22.15.2 Lean Folder Structure (Google Drive Personal + Notion)

**Google Drive (Personal):**
```
/VisibleShelf_Social/
├── Strategy/ (Brand_Voice.md, Pillars.md, Crisis_Playbook.md)
├── Calendar/ (YYYY-MM_Calendar.xlsx)
├── Assets/
│   ├── YYYY-MM/
│   │   ├── asset_id/
│   │   │   ├── raw/
│   │   │   ├── adapted/
│   │   │   ├── thumbs/
│   │   │   ├── metadata.json
│   │   │   └── release.pdf
├── Published/ (by platform/month)
├── Prompts/ (v1_Calendar.md, v1_Adapter.md, etc.)
├── Analytics/ (Weekly/, Monthly/)
├── Templates/ (Canva_links.txt, UTM_Builder.xlsx)
├── Merchant_Assets/ (name/logo/release/brand.pdf)
└── Partner_Assets/ (name/logo/brand.pdf)
```

**Notion (Free Workspace) — "VisibleShelf Social Brain":**
- **Pages:** Strategy, Calendar (linked to Drive), Prompt Library, Analytics Dashboard, Merchant CRM, Partner CRM
- **Databases:** Content Calendar, Prompt Versions, Asset Index, Merchant Index
- **Synced:** Notion ↔ Drive via manual export/import (weekly)

---

#### 22.15.3 Lean AI Workflow (Manual Orchestration)

```mermaid
graph TD
    A[Monday: Human opens Notion Calendar] --> B[Copy last week's template]
    B --> C[Fill in: merchant visits, founder slots, partner dates]
    C --> D[Tuesday-Wednesday: Capture]
    D --> E[Wednesday: Upload raw to Drive/asset_id/raw/]
    E --> F[Thursday: Human runs ChatGPT/Claude prompts manually]
    F --> G[Copy outputs to Drive/asset_id/adapted/]
    G --> H[Thursday: Human schedules in Buffer Free]
    H --> I[Friday: Human pulls GA4/Mixpanel CSV]
    I --> J[Paste into Claude/ChatGPT → Weekly Digest]
    J --> K[Post to Notion Analytics Dashboard]
```

**Human Time:** ~3 hrs/week (vs. 10+ hrs without AI)

**Key Difference from Enterprise:** Human copies/pastes between tools; no n8n automation; Notion = dashboard; Drive = storage.

---

#### 22.15.4 Lean Prompt Library (Notion Pages)

| Page | Prompt | Usage |
|------|--------|-------|
| **Calendar Planner** | §22.3 Template 1 (simplified) | Monday: paste context → get week plan |
| **Multi-Platform Adapter** | §22.3 Template 2 (simplified) | Thursday: paste transcript → get 5 drafts |
| **Weekly Reporter** | §22.3 Template 3 (simplified) | Friday: paste CSV → get digest |
| **Mention Responder** | §22.3 Template 4 (simplified) | As needed: paste mention → get reply |
| **Crisis Drafter** | §22.3 Template 5 | As needed: paste scenario → get statement |
| **Hashtag Generator** | "Give me 3 branded, 5 category, 3 local, 2 trending hashtags for [platform] about [topic]" | Per post |
| **UTM Builder** | "Generate UTM: source=[platform]&medium=social&campaign=[campaign]&content=[asset_id]" | Per post |
| **Alt Text** | "Write alt text ≤125 chars for: [image description]. Keywords: [keywords]" | Per image |

**Storage:** Notion pages (version history = prompt versioning)

---

#### 22.15.5 Lean Content Calendar (Notion Database)

**Properties:**
| Property | Type | Example |
|----------|------|---------|
| Week | Select | 2026-W03 |
| Day | Select | Monday |
| Platform | Select | LinkedIn |
| Type | Select | Founder's Note |
| Pillar | Select | Founder Voice |
| Source Asset | Relation | asset_id_merchant_name |
| Copy | Text | Full adapted copy |
| Visual Spec | Text | "1080x1080, founder photo + overlay" |
| UTMs | Formula | `utm_source=linkedin&utm_medium=social&utm_campaign=founder_note&utm_content=sm_2026w03_01` |
| Scheduled Time | Date | 2026-01-19 08:00 |
| Status | Select | Draft / Review / Approved / Scheduled / Published |
| Drive Link | URL | `drive.google.com/.../asset_id/adapted/` |

**Views:** Kanban (Status), Calendar (Scheduled Time), Table (All)

---

#### 22.15.6 Lean Engagement Protocol (Manual + AI Assist)

| Mention Type | AI Assist | Human Action |
|--------------|-----------|--------------|
| Complaint | Paste into ChatGPT: "Draft reply <1hr: sorry, DM us listing URL, [Name] fixes today" | Copy → Send + Create Notion ticket |
| Question | Paste: "Answer in 2 sentences + resource link" | Copy → Send |
| Compliment | Paste: "Thank specifically + ask permission to feature" | Copy → Send |
| Feature Request | Paste: "Log in Notion Productboard + reply with early access offer" | Copy → Send + Notion entry |
| UGC/Tag | — | Repost Story → Ask permission → Notion entry |

**Tool:** ChatGPT/Claude in browser tab; Notion for tracking.

---

#### 22.15.7 Lean Analytics (Manual Weekly)

**Friday Routine (15 min):**
1. Export GA4 (Social traffic → Claim page) → CSV
2. Export Buffer Free analytics → CSV
3. Export Mixpanel (Claim/Upgrade events) → CSV
4. Paste all 3 into Claude Free: "Generate weekly digest per §22.11.H template"
5. Copy output → Notion Analytics Dashboard page

**Monthly (30 min):** Same + pivot tables in Notion/Excel → Pillar/Platform audit

---

#### 22.15.8 Migration Path: Lean → Enterprise

| Component | Lean | Enterprise | Migration Trigger |
|-----------|------|------------|-------------------|
| **Storage** | Drive Personal (15GB) | Workspace Business | >10GB or team >3 |
| **Knowledge** | Notion Free + Gemini Free | Notion Plus + NotebookLM | Team collab needed |
| **Creative AI** | ChatGPT/Claude Free | Enterprise Workspaces | >50 msgs/day or custom GPTs |
| **Automation** | Manual copy-paste | n8n Self-Hosted → Cloud | >5 hrs/week manual ops |
| **Scheduling** | Buffer Free (10 posts) | Buffer Team / Later | >3 channels or >10 posts |
| **Analytics** | GA4 + Mixpanel Free | Same (scales free) | >100K events |
| **Monitoring** | Google Alerts + TweetDeck | Brandwatch/Sprout | >20 mentions/day |
| **Design** | Canva Free | Canva Pro | Brand kit + team |
| **Video** | CapCut/DaVinci Free | Team features | Collab needed |
| **Prompts** | Notion Pages | Drive + Version Control | >20 prompts |

**Migration Effort:** 1-2 days (copy Notion → Drive, recreate custom GPTs in workspace, deploy n8n)

---

#### 22.15.9 Lean Cost Summary

| Item | Monthly | Annual |
|------|---------|--------|
| Buffer Free | $0 | $0 |
| Google Drive Personal | $0 | $0 |
| Notion Free | $0 | $0 |
| ChatGPT/Claude Free | $0 | $0 |
| n8n Self-Hosted (VPS $5) | $5 | $60 |
| CapCut/DaVinci | $0 | $0 |
| **Total** | **$5** | **$60** |

**vs. Enterprise: $1,580/mo** — **99.7% savings**

**Time Cost:** +2-3 hrs/week human orchestration (acceptable for founding team)

---

#### 22.16 Startup/Growth Tier — Continuous Engagement Architecture ($100-150/mo)

**Premise:** The "sweet spot" for a funded startup or revenue-generating business that needs **continuous AI engagement** (daily coworker feel) but isn't ready for full Enterprise. Bridges Lean and Enterprise with **shared workspace, Custom GPTs, Projects, and automation** — minimal human orchestration.

---

#### 22.16.1 Startup Tool Stack

| Function | Tool (Startup Tier) | Cost | Limit | Enterprise Delta |
|----------|---------------------|------|-------|------------------|
| **Cloud Storage** | Google Workspace Business Starter | $6/user × 3 = **$18** | 30GB/user | Business Plus: $18/user, 5TB |
| **Knowledge Base** | Notion Plus + Gemini NotebookLM (Free) | $8/user × 3 = **$24** | Unlimited, 100GB | Notion Business: $15/user |
| **Creative AI Hub** | **ChatGPT Team** | **$25/user × 3 = $75** | 32K ctx, Custom GPTs, Projects, Admin | Enterprise: $60/user, 128K ctx |
| **Analysis/Code AI** | **Claude Pro** | **$20/user × 1 = $20** | 200K ctx, 5 Projects, 5x usage | Enterprise: $60/user, unlimited Projects |
| **Research AI** | Gemini NotebookLM (Free with Workspace) | **$0** | 50 sources/notebook | NotebookLM Plus (coming) |
| **Automation** | n8n Self-Hosted (Docker on $5 VPS) | **$5** | Unlimited workflows | n8n Cloud Pro: $200/mo |
| **Scheduling** | Buffer Free / Later Free | **$0** | 10 posts/ch, 3 channels | Buffer Team: $6/mo, 150 posts |
| **Analytics** | GA4 + Mixpanel Free | **$0** | 100K events/mo | Same (scales free) |
| **Monitoring** | Google Alerts + TweetDeck (Free) | **$0** | Manual | Brandwatch: $500/mo |
| **Design** | Canva Free / Canva Pro | **$0-12** | Brand kit (Pro) | Canva Enterprise |
| **Video** | CapCut / DaVinci Resolve Free | **$0** | No watermark | Team collab features |
| **Transcription** | Whisper.cpp (Local) / Otter Free | **$0** | 300 min/mo | Otter Pro: $17/mo |

**Total Monthly: ~$142-166** (scales with team size) vs **Enterprise $1,580** — **90% savings**

**Key Upgrade from Lean:** ChatGPT Team (shared Custom GPTs, Projects, admin) + Notion Plus (team collab) + Claude Pro (analysis) = **continuous daily coworker**.

---

#### 22.16.2 Architecture — Continuous Daily Engagement

```
┌─────────────────────────────────────────────────────────────────────────┐
│  DAILY HUB: ChatGPT Team Workspace ($75)                               │
│  • 3 seats: Founder, Content Lead, Creator                             │
│  • Custom GPTs (Admin creates): Copywriter, Adapter, Hashtags, UTM,   │
│    Crisis, Alt Text, Merchant Interviewer                              │
│  • Projects: "Social Calendar," "Merchant Spotlights," "Founder Notes" │
│  • Admin: Usage analytics, data exclusion, member management           │
│  • API Access: n8n calls Custom GPTs for automated adaptation          │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  KNOWLEDGE BASE: Gemini NotebookLM (Free) + Drive ($18)                │
│  • Notebook: "VisibleShelf Social Brain"                               │
│  • Sources: Drive folders (Strategy, Analytics, Merchant/Partner)      │
│  • ChatGPT Team integration: "Research in NotebookLM, then draft"      │
│  • Weekly auto-sync: n8n → Drive → NotebookLM refresh                  │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  ANALYSIS/STRATEGY/CODE: Claude Pro ($20)                              │
│  • 1 seat (Founder/Content Lead)                                       │
│  • Projects: Social Analytics, Prompt Engineering, Automation Code,    │
│    Content Strategy                                                    │
│  • 200K context = full GA4+Mixpanel CSV + 6 months posts in one prompt │
│  • Monthly: "Audit data → pivot recs" | Weekly: "Score last 50 outputs"│
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  AUTOMATION: n8n Self-Hosted ($5 VPS)                                  │
│  • Unlimited workflows, no execution caps                              │
│  • Nodes: Google Drive, ChatGPT Team API, Buffer, GA4, Mixpanel,      │
│    HubSpot, Slack, Notion                                              │
│  • Workflows: Calendar→Adapter→Schedule, Daily Analytics→Report,      │
│    Mention Webhook→Classifier→Slack Approval                           │
└─────────────────────────────────────────────────────────────────────────┘
```

---

#### 22.16.3 Continuous Daily Flow (3-Person Team)

| Time | Action | Tool | Human Touch |
|------|--------|------|-------------|
| **Mon 8am** | n8n triggers → ChatGPT Team "Calendar" Project → generates week plan | n8n + ChatGPT | Content Lead reviews/approves (5 min) |
| **Mon 9am** | Approved calendar → Notion Calendar DB (auto-sync via n8n) | n8n | — |
| **Tue-Wed** | Creator visits merchant → uploads raw to Drive → n8n detects → NotebookLM "extract soundbites" | Drive + NotebookLM | Creator uploads (2 min) |
| **Wed 6pm** | n8n → ChatGPT Team "Adapter" Custom GPT → 5 platform drafts → Notion Drafts DB | n8n + ChatGPT | — |
| **Thu 9am** | Content Lead opens Notion Drafts → reviews/edits → clicks "Approve" | Notion | 10 min review |
| **Thu 10am** | n8n detects "Approved" → Buffer API schedules + GA4 UTM events | n8n | — |
| **Fri 4pm** | n8n pulls GA4/Mixpanel/Buffer CSVs → Claude Pro "Analytics" Project → digest → Slack | n8n + Claude | Marketing Lead reads (2 min) |
| **Ongoing** | Mention webhook → ChatGPT Team "Listener" GPT → classifies → Slack #approvals | ChatGPT + Slack | Community Manager clicks ✅/🔄/❌ |

**Human Time:** ~1 hr/week total (vs 3 hrs Lean, 10+ hrs manual)

---

#### 22.16.4 ChatGPT Team — Custom GPTs (Admin Creates, Team Uses)

| Custom GPT | Purpose | n8n Callable? |
|------------|---------|---------------|
| **Copywriter** | First-draft LinkedIn carousel, Twitter thread, IG caption, FB post, YT description | Yes |
| **Adapter** | Source transcript → 5 platform drafts + visual specs + UTMs | Yes (core automation) |
| **Hashtag Strategist** | 3 branded + 5 category + 3 local + 2 trending per platform/topic | Yes |
| **UTM Builder** | Standardized UTM generation with validation | Yes |
| **Crisis Drafter** | Pre-approved templates (outage, data, press, bug, competitor) | Yes |
| **Alt Text Generator** | ≤125 chars, descriptive, keyword-rich | Yes |
| **Merchant Interviewer** | 15 questions based on merchant profile + pillar + desired soundbites | No |
| **Listener/Classifier** | Mention → type/sentiment/urgency/reply draft | Yes (webhook) |

**Admin Controls:** Only Content Lead creates/edits GPTs. Team uses. Usage analytics in admin console.

---

#### 22.16.5 Notion + Drive Structure (Team Collaboration)

**Notion Plus Workspace: "VisibleShelf Social"**
- **Databases:** Content Calendar (Kanban/Cal/Table), Asset Index, Merchant CRM, Partner CRM, Prompt Registry
- **Pages:** Strategy, Weekly Digest Archive, Monthly Audit Archive, Brand Voice Guide
- **Synced:** n8n ↔ Notion (Calendar, Drafts, Approvals, Analytics)

**Google Workspace Drive (Team Drive: "VisibleShelf Social")**
```
/VisibleShelf Social/
├── 01_Strategy/ (Brand_Voice.md, Pillars.md, Crisis_Playbook.md)
├── 02_Calendar/ (n8n writes weekly .xlsx + .json)
├── 03_Assets/YYYY-MM/asset_id/{raw,adapted,thumbs,metadata.json,release.pdf}
├── 04_Published/YYYY-MM/{linkedin,twitter,instagram,facebook,youtube}/
├── 05_Prompts/ (v1_Calendar.md, v1_Adapter.md, Version_History.md)
├── 06_Analytics/{Weekly_Digests,Monthly_Audits,Raw_Exports}/
├── 07_Templates/ (Canva_links.txt, UTM_Builder.xlsx)
├── 08_Merchants/name/{logos,photos,release.pdf,brand.pdf}
└── 09_Partners/name/{logos,brand.pdf,co_branded/}
```

**Permissions:** Founder=Manager, Content Lead=Content Manager, Creator=Contributor, n8n Service Account=Contributor

---

#### 22.16.6 Cost Scaling with Team

| Team Size | ChatGPT Team | Notion Plus | Workspace | Claude Pro | Total/Month |
|-----------|--------------|-------------|-----------|------------|-------------|
| 2 (Founder + Content) | $50 | $16 | $12 | $20 | **$98** |
| 3 (Founder + Content + Creator) | $75 | $24 | $18 | $20 | **$137** |
| 4 (+ Community Mgr) | $100 | $32 | $24 | $20 | **$176** |
| 5 (+ Partner Lead) | $125 | $40 | $30 | $20 | **$215** |

**Add n8n VPS ($5) + Buffer Free ($0) + Canva Pro ($12 if needed) = Base + $17**

---

#### 22.16.7 Upgrade Triggers (Startup → Enterprise)

| Trigger | Action | Cost Delta |
|---------|--------|------------|
| Team >5 | ChatGPT Team add seats | +$25/seat |
| Need >5 Claude Projects | Claude Team ($30/user) | +$10/user |
| Buffer 10-post limit binding | Buffer Essentials ($6) → Team ($12) | +$6-12 |
| n8n VPS maintenance >30 min/mo | n8n Cloud Pro ($200) | +$195 |
| Need >50 NotebookLM sources | NotebookLM Plus (when available) | TBD |
| Compliance: SOC2, audit logs, SSO | ChatGPT Enterprise ($60) + Claude Enterprise ($60) + Workspace Business Plus ($18) | ~+$1,300 |
| Custom model fine-tuning | Enterprise only | — |

---

#### 22.16.8 Migration: Startup → Enterprise (1 Week)

| Step | Effort |
|------|--------|
| 1. Upgrade ChatGPT Team → Enterprise (workspace migration auto) | 1 hr |
| 2. Upgrade Claude Pro → Enterprise (Projects migrate) | 30 min |
| 3. Upgrade Notion Plus → Business (admin console) | 1 hr |
| 4. Upgrade Workspace Starter → Business Plus | 1 hr |
| 5. Migrate n8n Self-Hosted → Cloud (export/import workflows) | 2 hrs |
| 6. Upgrade Buffer Free → Team (connect new workspace) | 30 min |
| 7. Enable SSO/SCIM (Okta/Entra) | 2 hrs |
| **Total** | **~1 day** |

---

#### 22.16.9 Startup Tier Cost Summary

| Component | Monthly | Annual |
|-----------|---------|--------|
| ChatGPT Team (3 seats) | $75 | $900 |
| Notion Plus (3 seats) | $24 | $288 |
| Google Workspace (3 seats) | $18 | $216 |
| Claude Pro (1 seat) | $20 | $240 |
| n8n VPS | $5 | $60 |
| Canva Pro (optional) | $12 | $144 |
| **Total** | **$154** | **$1,848** |

**vs. Enterprise: $1,580/mo ($18,960/yr)** — **90% savings**

**vs. Lean: $5/mo** — +$149 for **continuous automation, shared GPTs, team collab, 10x less human time**

---

### 22.16.10 Decision Matrix: Which Tier?

| If Your Situation... | Choose |
|---------------------|--------|
| Pre-revenue, founding team only, max 2 people, OK with 3 hrs/week manual | **Lean ($5)** |
| Revenue >$10k/mo OR team 3-5 OR need daily automation OR Custom GPTs for team | **Startup ($150)** |
| Team >5 OR compliance (SOC2/SSO) OR >100K events OR n8n Cloud needed | **Enterprise ($1,580)** |

---

# GAP ANALYSIS & SELF-REVIEW