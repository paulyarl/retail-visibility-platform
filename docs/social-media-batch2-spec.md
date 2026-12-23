---
title: Social Media Posting Specification — Batch 2 (Weeks 3–4)
version: 1.0
date: 2026-12-22
status: Ready for execution
voice_guide: docs/MERCHANT_VOICE_GUIDE.md (v1.1, Active)
brand_in_copy: Visible Shelf
distribution: Local-only manual upload. Do NOT embed films on website, apps/web/public, or any app route.
content_plan: C:\Users\pauly\.claude\skills\claude-skill-social-post\content_plan.md (updated 2026-12-22)
motion_skill: .devin/skills/platform-motion-video/SKILL.md
upstream_renderer: huashu-motion (https://github.com/alchaincyf/huashu-motion)
---

> **Live YouTube URL (Launch Film):** https://youtu.be/iBTSVLdJQBg
> **Status:** Published Dec 22, 2026 — End screen workaround applied (pinned comment + channel links)
> **YouTube Banner:** Template ready at `motion/visibleshelf-launch/covers/cover-banner.html` (2560×1440) — render pending (browser issue)
> **9:16 Vertical Cuts:** Pending — fork with `om fork ... --size 1080x1920` for Reels/Shorts/TikTok

# Social Media Posting Specification — Batch 2 (Weeks 3–4)

## Overview

**Batch 1** (Dec 22–Jan 4): Two 30-second motion films with full social kits (Launch + POS Flow).
**Batch 2** (Jan 5–18, 2027): Formula-driven organic posts using the 14-day content calendar (Mode A/B/C), topic bank from `content_plan.md`, and Merchant Voice Guide. No new motion films — repurposes existing assets + creates static/carousel posts.

**Platforms:**
- **Merchant-facing**: Facebook, Instagram (Feed + Reels), Threads, X
- **Partner-facing**: LinkedIn Company Page

**Cadence:** 3–4 posts/week per platform set (per `content_plan.md` frequency).

---

## Content Calendar — Weeks 3–4 (Jan 5–18, 2027)

Content plan continues from Day 15 (formulas repeat with new material). Days map to calendar dates:

| Day | Date | Formula | Platform(s) | Primary Goal | Topic Source |
|-----|------|---------|-------------|--------------|--------------|
| 15 | Mon Jan 5 | **Mode B** Package Upgrade | FB + IG + Threads | Package promo | "You've hit 5 products. Get Seen adds 200 slots + designed storefront. $49/mo." |
| 16 | Tue Jan 6 | **Mode A** Observation | LinkedIn | Partner insight | "Agency margins are tight. White-label gives you ~40% margin on our platform." |
| 17 | Wed Jan 7 | **Mode B** Feature Demo | FB + IG | Feature demo | "Sync your Google review monitoring. AI drafts, human approves. 100% response rate." |
| 18 | Thu Jan 8 | **Mode A** Observation | Threads + X | Value share | "Your products on Google Maps = free local advertising. Connect Square once, done." |
| 19 | Fri Jan 9 | **Mode B** Merchant Case | FB + IG + LinkedIn | Merchant case | "How Viet Hua Food Market increased foot traffic 23% with Google + storefront + POS sync." |
| 20 | Sat Jan 10 | **Mode C** Deep Dive | LinkedIn | Partner recruit | "Pilot: $0 wholesale for 3 clients, 90 days. You keep 100% margin. Certified in 9 hrs." |
| 21 | Sun Jan 11 | — | Rest | — | — |
| 22 | Mon Jan 12 | **Mode B** Seasonal | FB + IG + Threads | Seasonal prep | "February promos: Valentine's Day flyer + holiday hours auto-sync to Google. Ready in 10 min." |
| 23 | Tue Jan 13 | **Mode A** Observation | LinkedIn | Partner insight | "Chambers of Commerce need a digital partner, not another vendor. We co-brand the assets." |
| 24 | Wed Jan 14 | **Mode B** Feature Demo | FB + IG | Feature demo | "Flyer/weekly special: image-led, QR to order ahead, pickup at counter. Your kitchen, your schedule." |
| 25 | Thu Jan 15 | **Mode A** Observation | Threads + X | Value share | "No 'hours might differ' warnings. We sync your hours to Google automatically." |
| 26 | Fri Jan 16 | **Mode B** Review Mgmt | FB + LinkedIn | Feature demo | "Negative review auto-escalation: AI drafts response, you approve, we post. 100% rate in 1 hr." |
| 27 | Sat Jan 17 | **Mode C** Case Study | LinkedIn + FB | Merchant case | "How Siddique's Farmers Market increased foot traffic 23% with Google + storefront + POS sync." |
| 28 | Sun Jan 18 | — | Rest | — | — |

---

## Asset Reuse Strategy

**Existing motion assets to repurpose:**
| Asset | Source | Use in Batch 2 |
|-------|--------|----------------|
| Launch film 30s clips | `motion/visibleshelf-launch/out/upload/visibleshelf-launch-30s-16x9.mp4` | Cut into 3–5s clips for Reels/Shorts/Feed |
| POS Flow film clips | `motion/visibleshelf-pos-flow/out/upload/visibleshelf-pos-flow-30s-16x9.mp4` | Product sync demo clips |
| Covers (all platforms) | Both `out/social/covers/` folders | Static post images, carousel slides |
| Product cards | `motion/visibleshelf-launch/assets/` + storefront screenshots | Carousel product shots |
| Directory cards | Live site screenshots (`/directory`, `/tenant/tid-25we5qgj`) | Social proof images |

**New static assets to create:**
- Carousel slides (Instagram/FB/LinkedIn) — use cover HTML templates as base
- Single-image posts (X/Threads) — 16:9 or 1:1 crops from video frames
- Text-only posts (LinkedIn/Threads/X) — no image needed for pure observation posts

---

## Mode Specifications

### Mode A — Observation (Partner/Value Posts)
**Platforms:** LinkedIn (Partner), Threads, X (Merchant)
**Length:** LinkedIn 150–300 chars; Threads/X ≤280 chars
**Structure:** One fact/insight + optional link
**Voice:** Terse, peer-expert, no marketing speak
**Image:** Optional — single screenshot or none

**Template:**
```
[Observation about merchant reality / platform behavior / industry gap]
[Optional: "We handle this by..." or "Connect [POS] once → done."]
[Link with UTM if applicable]
#VisibleShelf #[local] #[category]
```

### Mode B — Package/Feature/Case/Seasonal (Merchant Posts)
**Platforms:** Facebook, Instagram (Feed + Reels), Threads
**Length:** FB 200–400; IG caption 125–200; Threads ≤280
**Structure:** Hook → proof/benefit → CTA
**Voice:** Warm, visual, merchant vocabulary
**Image/Video:** Required — carousel, single image, or Reel clip

**Template:**
```
[Hook: merchant outcome in their words]
[Proof: specific capability/number/merchant quote]
[CTA: "Start free — no card" / "Try Get Seen for 14 days" / "See how [Shop] did it"]
[Link with UTM or "Link in bio"]
#VisibleShelf #independentretail #mainstreet #ShopLocal #[category]
```

### Mode C — Deep Dive / Case Study / Recruit (Partner Posts)
**Platforms:** LinkedIn Company Page, Facebook (long-form)
**Length:** LinkedIn 150–300 (post) + article link; FB long-form
**Structure:** Problem → solution → proof → invitation
**Voice:** Professional, leadership-adjacent, lesson-forward
**Image:** Optional — screenshot, chart, or partner asset

**Template:**
```
[Problem statement in partner/merchant terms]
[How the platform solves it — specific mechanism]
[Proof: metric, case study, pilot result]
[Invitation: "Pilot: $0 wholesale 3 clients 90 days" / "Certified in 9 hrs"]
[Link with UTM]
#VisibleShelf #partnerprogram #[category]
```

---

## Post Content — Copy-Paste Ready

### Day 15 — Mon Jan 5 | Mode B Package Upgrade

**Platforms:** FB + IG + Threads

**FB Caption (320 chars):**
```
You've hit 5 products on Get Found. That's the ceiling for the free package.

Get Seen ($49/mo) adds:
• 200 product slots (not 5)
• A designed storefront with layouts, gallery, hours
• Your Visible Shelf address (you.visibleshelf.com)
• Everything in Get Nearby (Google sync, 75 slots)

No developer. No enterprise budget. 14-day trial — no card.

Try Get Seen: visibleshelf.com/packages
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**IG Caption (180 chars):**
```
5 products on Get Found? That's the limit.

Get Seen = 200 slots + designed storefront + your platform address. $49/mo. 14-day trial, no card.

Link in bio → Try Get Seen
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**Threads (265 chars):**
```
You've hit 5 products on Get Found — free tier ceiling.

Get Seen ($49/mo) unlocks 200 slots, a designed storefront, your platform address, and Google sync.

14-day trial. No card. visibleshelf.com/packages

#VisibleShelf #independentretail #mainstreet
```

**Asset:** Carousel — Slide 1: "5 products on Get Found" (storefront screenshot), Slide 2: "200 on Get Seen" (designed storefront), Slide 3: "Your address" (platform URL), Slide 4: CTA button

---

### Day 16 — Tue Jan 6 | Mode A Partner Insight

**Platform:** LinkedIn Company Page

**Caption (240 chars):**
```
Agency margins are tight. Most platforms take 30–50% rev-share on white-label.

Our Pilot: $0 wholesale for your first 3 clients, 90 days. You keep 100% margin. Certified in 9 hours.

We're not your vendor. We're your infrastructure.

Partner Pilot: visibleshelf.com/partner
#VisibleShelf #partnerprogram #agencylife
```

**Asset:** None needed (text-only observation post)

---

### Day 17 — Wed Jan 7 | Mode B Feature Demo

**Platforms:** FB + IG

**FB Caption (290 chars):**
```
Google review monitoring + AI-drafted responses = 100% response rate within 1 hour.

We monitor every new review. AI drafts a reply in your voice. You approve or edit. We post.

Never looks automated. Never misses a review.

Get Seen + Managed: $49/mo + review management.

Try it: visibleshelf.com/features
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**IG Caption (170 chars):**
```
Google reviews: monitored, drafted, approved by you, posted. 100% response rate in 1 hour.

AI drafts in your voice. You never miss a review.

Link in bio → Review management
#VisibleShelf #independentretail #ShopLocal
```

**Asset:** Reel (15s) — screen recording of review dashboard: notification → AI draft → approve → posted. Use POS Flow film clip of dashboard.

---

### Day 18 — Thu Jan 8 | Mode A Value Share

**Platforms:** Threads + X

**Threads (255 chars):**
```
Your products on Google Maps = free local advertising.

Connect Square (or Clover/NRS/spreadsheet) once. Your inventory syncs to Google Search, Shopping, Maps automatically.

Shoppers search "yellow onions near me" → your product appears → they visit your store.

Link in bio → Connect Square
#VisibleShelf #independentretail #mainstreet
```

**X (265 chars):**
```
Your products on Google Maps = free local advertising.

Connect Square once → inventory syncs to Google Search, Shopping, Maps automatically.

Shoppers search "yellow onions near me" → your product appears → they visit.

visibleshelf.com/features #VisibleShelf #independentretail
```

**Asset:** None needed

---

### Day 19 — Fri Jan 9 | Mode B Merchant Case

**Platforms:** FB + IG + LinkedIn

**FB Caption (350 chars):**
```
"How Viet Hua Food Market increased foot traffic 23% with Google + storefront + POS sync."

Before: Great Asian grocery on Madison Ave. Invisible on Google. Customers walked past.

After connecting Square once:
• 75 products synced to Google Maps/Search
• Designed storefront with gallery + hours
• Holiday hours auto-synced to Google
• "Customers say they found us because of the produce photos on Maps"

Result: 23% more foot traffic in 60 days. Free trial → Get Nearby ($29/mo).

See the case: visibleshelf.com/case-studies
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**IG Caption (195 chars):**
```
Viet Hua Food Market: 23% more foot traffic in 60 days.

Connected Square once → products on Google Maps + designed storefront.

"Customers found us because of the produce photos on Maps."

Link in bio → Case study
#VisibleShelf #independentretail #ShopLocal
```

**LinkedIn Caption (280 chars):**
```
Viet Hua Food Market (Madison Ave): 23% foot traffic lift in 60 days.

Connected Square POS → 75 products on Google Maps + designed storefront + auto-synced hours.

Key insight: shoppers found them via product photos on Maps — not the store name. The product IS the door.

Case study: visibleshelf.com/case-studies
#VisibleShelf #independentretail #mainstreet #cloverpos
```

**Asset:** Carousel — Slide 1: Store exterior, Slide 2: "Before" (no Google presence), Slide 3: "After" (Google Maps product cards), Slide 4: Storefront screenshot, Slide 5: "23% lift" stat, Slide 6: CTA

---

### Day 20 — Sat Jan 10 | Mode C Partner Recruit

**Platform:** LinkedIn Company Page

**Caption (270 chars):**
```
Pilot: $0 wholesale for your first 3 clients, 90 days. You keep 100% margin. Certified in 9 hours.

Three tiers:
• Certified — API access, co-branded assets, joint webinars
• Growth — $0 wholesale 3 clients/90d, dedicated support
• Strategic — custom rev-share, white-label domain, SSO, co-sell

We handle the infrastructure. You own the client relationship.

Apply: visibleshelf.com/partner
#VisibleShelf #partnerprogram #agencylife #whitelabel
```

**Asset:** None (text-only)

---

### Day 21 — Sun Jan 11 | Rest

---

### Day 22 — Mon Jan 12 | Mode B Seasonal

**Platforms:** FB + IG + Threads

**FB Caption (285 chars):**
```
February promos: Valentine's Day flyer + holiday hours auto-sync to Google. Ready in 10 minutes.

Create an image-led flyer (we have templates). Add your special. QR code links to order ahead for pickup.

Your holiday hours? Synced to Google automatically — no "hours might differ" warnings.

Get Seen ($49/mo) includes flyer templates + hours sync.

Try: visibleshelf.com/features
#VisibleShelf #independentretail #ShopLocal #ValentinesDay
```

**IG Caption (175 chars):**
```
Valentine's Day flyer + auto-synced holiday hours. Ready in 10 min.

Image-led flyer template + your special. QR → order ahead for pickup.

Hours sync to Google automatically.

Link in bio → Seasonal tools
#VisibleShelf #ShopLocal #ValentinesDay
```

**Threads (260 chars):**
```
February prep: Valentine's Day flyer + hours auto-synced to Google. 10 minutes.

Image-led flyer template. Your special. QR → order ahead, pickup at counter.

Hours sync to Google — no "hours might differ."

visibleshelf.com/features #VisibleShelf #ShopLocal
```

**Asset:** Carousel — Slide 1: Flyer template example, Slide 2: QR code → order ahead, Slide 3: Hours sync badge, Slide 4: CTA

---

### Day 23 — Tue Jan 13 | Mode A Partner Insight

**Platform:** LinkedIn Company Page

**Caption (250 chars):**
```
Chambers of Commerce need a digital partner, not another vendor.

We co-brand the assets. Joint webinars. Referral bonus. Your members get "works with [Clover/Square]" — not "buy our software."

Chamber partnership: visibleshelf.com/partner
#VisibleShelf #partnerprogram #chamberofcommerce #mainstreet
```

**Asset:** None

---

### Day 24 — Wed Jan 14 | Mode B Feature Demo

**Platforms:** FB + IG

**FB Caption (300 chars):**
```
Flyer/weekly special: image-led, QR to order ahead, pickup at counter. Your kitchen, your schedule.

Upload a photo of today's special. We generate the flyer with QR. Customers scan → order → pick up.

No delivery fleet. No 30% commission. Your kitchen, your schedule.

Get Seen includes flyer templates + QR ordering.

Try: visibleshelf.com/features
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**IG Caption (180 chars):**
```
Today's special → flyer with QR → customer scans → orders ahead → picks up at your counter.

No delivery fees. No commission. Your kitchen, your schedule.

Link in bio → Flyer tool
#VisibleShelf #ShopLocal #independentretail
```

**Asset:** Reel (15s) — phone recording: upload photo → flyer generates → QR appears → customer scans. Use existing storefront UI screen recordings.

---

### Day 25 — Thu Jan 15 | Mode A Value Share

**Platforms:** Threads + X

**Threads (255 chars):**
```
No "hours might differ" warnings. We sync your hours to Google automatically.

Regular hours, special holiday hours, split-day schedules — edit once in your dashboard, it pushes to Google Business Profile, your storefront, and the directory.

One edit. Every surface updated.

visibleshelf.com/features #VisibleShelf #independentretail
```

**X (258 chars):**
```
No "hours might differ" warnings. We sync your hours to Google automatically.

Regular, holiday, split-day — edit once, pushes to Google, storefront, directory.

One edit. Every surface.

visibleshelf.com/features #VisibleShelf #independentretail
```

**Asset:** None

---

### Day 26 — Fri Jan 16 | Mode B Review Management

**Platforms:** FB + LinkedIn

**FB Caption (295 chars):**
```
Negative review auto-escalation: AI drafts response, you approve, we post. 100% response rate within 1 hour.

We monitor every Google review. AI drafts in your voice. You approve or edit. We post.

Negative reviews auto-flagged for your attention first. Never looks automated.

Get Seen + Managed: review management included.

Try: visibleshelf.com/features
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**LinkedIn Caption (270 chars):**
```
Review management that actually works: 100% Google review response rate within 1 hour.

AI drafts in your voice → you approve → we post. Negative reviews escalated to you first.

No "thanks for your feedback" templates. Real responses. Merchant voice.

Case: Nhyira African Market — 47 reviews, 100% responded, 4.9★ maintained.

visibleshelf.com/features
#VisibleShelf #independentretail #reviewmanagement
```

**Asset:** None (text + stat screenshot optional)

---

### Day 27 — Sat Jan 17 | Mode C Case Study

**Platforms:** LinkedIn + FB

**LinkedIn Caption (280 chars):**
```
How Siddique's Farmers Market increased foot traffic 23% with Google + storefront + POS sync.

Before: Madison Ave produce market. Invisible on Google.

After connecting Clover POS:
• Products on Google Maps/Search (produce photos drive traffic)
• Designed storefront with gallery
• Auto-synced seasonal hours
• "Shoppers found us via mango photos on Maps"

23% foot traffic lift. Free trial → Get Nearby ($29/mo).

Case study: visibleshelf.com/case-studies
#VisibleShelf #independentretail #cloverpos #mainstreet
```

**FB Caption (320 chars):**
```
Siddique's Farmers Market (Madison Ave): 23% more foot traffic in 60 days.

Connected Clover POS once → produce on Google Maps + designed storefront.

"Shoppers found us via the mango photos on Maps." The product IS the door.

Free trial → Get Nearby ($29/mo).

Full case: visibleshelf.com/case-studies
#VisibleShelf #independentretail #mainstreet #ShopLocal
```

**Asset:** Carousel — Same structure as Day 19 case study, different store photos/stats

---

### Day 28 — Sun Jan 18 | Rest

---

## UTM Links — Batch 2

**Base domains:** `https://visibleshelf.com` (packages/features), `https://visibleshelf.com/partner`, `https://visibleshelf.com/case-studies`

| Channel | UTM Base |
|---------|----------|
| Facebook | `?utm_source=facebook&utm_medium=social&utm_campaign=batch2-2027-01` |
| Instagram | `?utm_source=instagram&utm_medium=social&utm_campaign=batch2-2027-01` (Link in bio) |
| LinkedIn | `?utm_source=linkedin&utm_medium=social&utm_campaign=batch2-2027-01` |
| Threads | `?utm_source=threads&utm_medium=social&utm_campaign=batch2-2027-01` |
| X | `?utm_source=x&utm_medium=social&utm_campaign=batch2-2027-01` |

---

## Asset Production Checklist

### From Existing Motion Assets (no new renders needed)
- [ ] Extract 3–5s clips from Launch film for Reels/Shorts
- [ ] Extract 3–5s clips from POS Flow film for feature demos
- [ ] Screenshot storefront/product cards for carousel slides
- [ ] Screenshot directory cards for social proof
- [ ] Crop covers to platform dimensions (already done in `out/social/covers/`)

### New Static Assets (create from templates)
- [ ] Carousel templates (Instagram/FB/LinkedIn) — use `covers/cover-1x1.html` as base
- [ ] Single-image posts (X/Threads) — crop video frames to 16:9 and 1:1
- [ ] Text-only posts — no image needed

### Reel/Short Clips (15–30s)
- [ ] Review dashboard flow (Day 17) — from POS Flow film dashboard shots
- [ ] Flyer generation flow (Day 24) — screen record storefront UI
- [ ] Product sync demo (Day 18 value share) — POS Flow film product card cascade

---

## Voice Compliance Checklist (per post)

- [ ] No banned phrases (§4 MERCHANT_VOICE_GUIDE.md)
- [ ] "Package" not "tier/plan/rung" in merchant copy
- [ ] Merchant vocabulary: "Get Found/Nearby/Seen", "works with your register", "Google listing"
- [ ] Leads with merchant outcome
- [ ] "You" > "We"
- [ ] Concrete prices, honest limits
- [ ] 3–5 hashtags max, local + category
- [ ] One CTA per post
- [ ] Character counts per platform

---

## Replication Notes

**To render new cover variants:**
```bash
cd motion/visibleshelf-launch   # or visibleshelf-pos-flow
OM=../../tmp/huashu-motion/cli/om.js
node $OM still covers/cover-1x1.html --out out/social/covers/instagram-feed-1080x1080.png
node $OM still covers/cover-4x5.html --out out/social/covers/instagram-portrait-1080x1350.png
```

**To extract video clips:**
```bash
# 3s clip from 12-15s (product cascade)
ffmpeg -i out/upload/visibleshelf-pos-flow-30s-16x9.mp4 -ss 12 -t 3 -c copy clip-product-cascade.mp4
```

**Content plan update (after 2 weeks):**
```bash
# In claude-skill-social-post directory
# Tell Claude: "review 一下" — it will read 戰績表, find top/bottom formulas, suggest adjustments
```

---

*End of Batch 2 Specification. Execute per calendar above.*