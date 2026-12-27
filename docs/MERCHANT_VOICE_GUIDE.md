# Merchant Voice Guide

**Version:** 1.1
**Status:** Active — governs all merchant-facing copy
**Owner:** Product Marketing
**Review cadence:** Quarterly (or when ladder/packaging changes)

---

## 1. Purpose

This guide defines how Visible Shelf speaks to independent retail merchants across every surface: marketing pages, signup flows, in-product UI, transactional emails, support replies, and sales conversations. It exists so that anyone writing for merchants — PMs, designers, engineers, support, sales — produces coherent copy without needing a central reviewer on every line.

It is **not** a brand manifesto. It is a working tool: specific enough to decide between two phrasings in a PR, durable enough to survive packaging pivots.

---

## 2. The Merchant Mental Model

Before tone, understand the reader.

| Trait | Implication for copy |
|-------|---------------------|
| **Time-poor** | Every word earns its keep. Lead with the answer. |
| **Skeptical of SaaS** | They've been sold "easy" tools that weren't. Prove it, don't claim it. |
| **Expert in their business, not tech** | Use their vocabulary: "foot traffic," "register," "back office," "seasonal." Avoid ours: "onboarding," "provisioning," "tenant." |
| **Risk-averse on recurring costs** | Free = free. Trial = no card. Price = what shows on the invoice. No surprises. |
| **Local-first** | They serve neighbors. "Get Found" means "people walking by see me." Not "digital presence." |
| **Proud of their craft** | Respect the work. "Your storefront" not "your landing page." |

---

## 3. Voice Dimensions

| Dimension | Setting | In practice |
|-----------|---------|-------------|
| **Formality** | Professional, not stiff | "We'll help you claim your Google listing" — not "We facilitate the claiming process for your Google Business Profile" |
| **Warmth** | Warm, not chummy | "Get Found puts your business on the map — free, no card required" — not "Hey there! Ready to get discovered? 🎉" |
| **Directness** | High | "5 product slots on Get Found" — not "Unlock your product potential with our Found tier" |
| **Authority** | Quiet confidence | The ladder speaks: Found → Nearby → Seen → Deposits → Sales → Scale. No need to oversell. |
| **Helpfulness** | Action-oriented | Every sentence answers "what do I do next?" or "what does this do for me?" |
| **Humility** | We earn trust daily | "We monitor your Google reviews and draft responses" — not "Our AI-powered reputation engine dominates the competition" |

---

## 4. Vocabulary Rules

### The Merchant Word Is "Package"

To the merchant, **the package is the tier.** There is no distinction to explain: what the codebase calls a tier (`subscription_tiers_list`, `TIER_PRICING`, the tier contract) is, on every merchant-facing surface, simply the package they picked.

- **Merchant-facing:** "package" — "Pick your package," "your Get Seen package," "move up to Get Sales."
- **Internal-only:** "tier," "plan," "subscription level," "rung," "ladder," "presence mode." These live in code, schemas, specs, and internal docs (including this one) — never in copy a merchant can read: no UI labels, emails, support replies, pricing pages, or ads.
- **PR test:** if the string can render on a merchant surface, "tier/plan" is wrong. "Upgrade your tier" → "Move up to Get Seen." "Choose a plan" → "Pick your package."

### Use These (Merchant Language)

| Concept | Our Word | Why |
|---------|----------|-----|
| Free | **Get Found** | Named package, not "free plan" |
| $29/mo | **Get Nearby** | What it does: nearby shoppers find you |
| $49/mo | **Get Seen** | What it adds: a designed storefront |
| $99/mo | **Get Deposits** | What it enables: take deposits online — budget-aware commerce |
| $149/mo | **Get Sales** | What it enables: take money online |
| $199/mo | **Get Scale** | What you get: the full toolset |
| One-time designed page | **Get Established** — "a designed website" | Merchants say website; "your storefront" stays for the hosted catalog surface (Get Seen+) |
| Multi-location / chain | **Get Chain Bronze / Silver / Gold** | Org-wide, per-location — Talk to us; the rung fits the chain's size |
| Franchise / licensed locations | **Get Franchised** | Org-wide, per-location — Talk to us; brand governance, white label, co-marketing |
| Google Business Profile | **Google listing** or **Google Maps listing** | What merchants call it |
| Product catalog | **Your products** / **Your inventory** | Their mental model |
| POS integration | **Works with your register** / **Connects to [Clover/Square/NRS]** | Concrete |
| Online orders | **Take orders online** / **Deposits & payments** | Outcome, not feature |
| Multi-location | **Multiple locations** / **Each additional location** | Plain |
| Custom domain | **Your own domain** (e.g., `yourshop.com`) | Tangible |
| Platform subdomain | **Your Visible Shelf address** (e.g., `yourshop.visibleshelf.com`) | Concrete |
| Trial | **14-day trial, no card** | The promise |
| Trial expiry | **Reverts to Get Found (read-only)** | What actually happens |

### Avoid These (SaaS/Marketing Speak)

| Banned / Discouraged | Replace With |
|---------------------|--------------|
| "Tier" / "Plan" / "Subscription level" | "Package" (or the package name — "Get Seen") |
| "Rung" / "Ladder" / "Presence mode" | "Package" / "the next package up" |
| "Unlock" | "Get" / "Add" / "Enable" |
| "Seamless" / "Seamlessly" | (Cut — show the flow instead) |
| "Robust" / "Powerful" / "Comprehensive" | Specific capability |
| "Empower" / "Supercharge" / "Elevate" | What it does |
| "Solution" / "Platform" / "Ecosystem" | Product name or feature |
| "Omnichannel" | "Sell online and in-store" |
| "Headless" / "Composable" / "API-first" | (Never — internal only) |
| "Digital presence" / "Online visibility" | "Get found on Google" / "Your storefront" |
| "Onboarding" | "Setup" / "Get started" |
| "Provisioning" / "Tenant" / "Instance" | (Never — internal only) |
| "Best-in-class" / "Industry-leading" / "Cutting-edge" | (Cut — prove it) |
| "Game-changing" / "Next-level" / "Revolutionary" | (Cut — embarrassing) |
| "We're excited to announce" | "Now you can..." / "New: ..." |

---

## 5. Sentence-Level Patterns

### Lead with the Merchant's Outcome

| Weak | Strong |
|------|--------|
| "Our platform provides a storefront builder..." | "Build your storefront in minutes — no code, no designer needed." |
| "The Get Seen package includes..." | "Get Seen adds a designed storefront with your hours, gallery, and platform address." |
| "We offer Google review monitoring..." | "We monitor your Google reviews and draft responses for you." |

### Use "You" More Than "We"

| Weak | Strong |
|------|--------|
| "We give you 5 product slots." | "You get 5 product slots on Get Found." |
| "Our system automatically syncs..." | "Your inventory stays in sync automatically." |
| "We handle the technical setup." | "Setup takes 10 minutes — we handle the technical parts." |

### Make Prices Concrete

| Weak | Strong |
|------|--------|
| "Affordable pricing starting at $29" | "$29/mo for Get Nearby. $49/mo for Get Seen. No hidden fees." |
| "Contact us for enterprise pricing" | "10+ locations? Talk to us — we'll build a custom package." |

### Frame Limits Honestly

| Weak | Strong |
|------|--------|
| "Unlimited products*" (footnote: fair use) | "200 product slots on Get Seen. Need more? Get Scale." |
| "Full access during trial" | "14-day trial of your chosen package — no card. Then reverts to Get Found (read-only)." |

---

## 6. Surface-Specific Guidance

### Marketing Pages (`/features`, `/why-visibleshelf`, homepage)
- **Headlines:** Outcome + proof. "Get found nearby — free." Not "Discover the power of local visibility."
- **Bullets:** Capability → merchant benefit. "Google review monitoring + AI-drafted responses → never miss a review, reply in seconds."
- **CTAs:** Action + low friction. "Start free — no card" / "Try Get Seen for 14 days"
- **Proof:** Real merchants only. Name, business, photo, specific outcome. Disclosure on incentivized testimonials.

### Signup / Claim Flow (`/auth/signup`, claim wizard)
- **Step labels:** What the merchant does. "Claim your listing" → "Pick your package" → "Add your products"
- **Package cards:** Name + price + 3 key things you get. No feature matrices here.
- **Trial terms:** One sentence. "14-day trial of Get Seen — no card. After trial, you revert to Get Found (read-only)."
- **Microcopy:** Reassurance at friction points. "We only use this to verify your business on Google."

### In-Product UI (Dashboard, settings, upgrade prompts)
- **Page titles:** Merchant task. "Your Products" not "Product Management"
- **Empty states:** What to do + why. "Add your first product — it appears on your storefront and Google."
- **Upgrade prompts:** Contextual + specific. "You've hit 5 products. Get Seen gives you 200 slots + a designed storefront. $49/mo."
- **Error messages:** What happened + what to do. "Couldn't sync with Square. Check your connection in Settings → Integrations."

### Transactional Emails (receipts, trial expiry, renewal, invoice)
- **Subject lines:** Clear + merchant-relevant. "Your Get Seen receipt — $49.00" / "Trial ending tomorrow — what happens next"
- **Body:** Lead with the transaction. "You were charged $49.00 for Get Seen (Sep 1–30)." Then: what they get, how to manage/cancel.
- **Trial expiry:** "Your Get Seen trial ends tomorrow. Your account reverts to Get Found (read-only). Your products and storefront stay saved — upgrade anytime to restore full access."

### Support Replies
- **Tone:** Peer expert, not tier-1 script. "Here's what's happening..." not "Thank you for contacting Visible Shelf support."
- **Structure:** Answer → context → next step. No "for your reference" boilerplate.
- **Escalation:** "I'm looping in [name] who handles this — you'll hear from them by [time]."

### Sales / Investor Surfaces (Pitch decks, sales calls, ARR discussions)
- **Separate register** (see `SALES_COPY_REGISTER.md`): ARPU, NRR, CAC, pilot program, volume discount, dedicated CSM, custom SLA, partner co-sell, revenue share, wholesale discount.
- **Do not bleed** into merchant marketing voice. Merchant never sees these terms.

---

## 7. Package Copy Patterns (The Ladder)

Each rung has a **one-liner** (headline), **three bullets** (what you get), and **upgrade hook** (why move up).

| Package | One-Liner | 3 Bullets | Upgrade Hook |
|---------|-----------|-----------|--------------|
| **Get Found** | Free. Your business, listed. | • Claim & verify your listing<br>• 5 product slots on the map<br>• Your own web address<br>• Basic hours & contact info | "Need more products or a storefront? Get Nearby — $29/mo." |
| **Get Nearby** | Get found by nearby shoppers on Google. | • Everything in Get Found<br>• 75 product slots<br>• Your products synced to Google | "Want a designed storefront? Get Seen — $49/mo." |
| **Get Seen** | A designed storefront that shows your work. | • Everything in Get Nearby<br>• Designed layouts, gallery & hours<br>• Your Visible Shelf address (`you.visibleshelf.com`) | "Ready to take deposits online? Get Deposits — $99/mo." |
| **Get Deposits** | Take deposits online — reserve now, pay the rest at pickup. | • Everything in Get Seen<br>• Deposit checkout via Stripe<br>• Reserve-with-deposit orders | "Need full payments & QR ordering? Get Sales — $149/mo." |
| **Get Sales** | Take deposits & payments — online & in-store. | • Everything in Get Deposits<br>• Full payments & QR ordering<br>• Works with your register (Clover, Square, NRS, more)<br>• Your own domain (+$10/mo) | "Multiple locations or the full toolset? Get Scale — $199/mo." |
| **Get Scale** | Every tool, all included. | • Everything in Get Sales<br>• Your own domain included<br>• Google review management + AI-drafted responses<br>• Social posting & full design flexibility | "Multi-location or franchise? Talk to us — we'll build a custom package." |
| **Get Established** | One-time payment. A designed website, done. | • Editorial & immersive layouts, gallery, hours<br>• Your Visible Shelf address (`you.visibleshelf.com`)<br>• No catalog, no checkout, no subscription<br>• $99/yr Site Care keeps it current | "Need catalog & checkout later? Upgrade to Get Seen — $49/mo." |
| **Get Chain Bronze** | Every location, same facts — hours, info, catalog. | • Set hours once — every store gets them<br>• Products & categories sync across stores<br>• One dashboard for all your locations | Sales-assisted — "Talk to us." |
| **Get Chain Silver** | Your catalog, brand & team — set once, everywhere. | • Everything in Bronze<br>• Brand, profile & team sync<br>• Cross-location shopper search & nearest-store checkout | Sales-assisted — "Talk to us." |
| **Get Chain Gold** | Governance-grade control for bigger chains. | • Everything in Silver<br>• Governance controls & advanced propagation<br>• API access & dedicated account management | Sales-assisted — "Talk to us." |
| **Get Franchised** | Your brand, licensed locations — the franchise umbrella. | • Brand book pushed to every location — lock, default or suggest per channel<br>• White-label portal under your brand<br>• Co-marketing with your operators | Sales-assisted — "Talk to us." |

---

## 8. Decision Checklist (For PR Reviews)

Before merging copy changes, the author confirms:

- [ ] No banned phrases (§4) — run `pnpm test:banned-phrases`
- [ ] Merchant word is "package" (§4) — no "tier," "plan," "rung," or "ladder" in anything a merchant can read
- [ ] Merchant vocabulary used (§4) — no "tenant," "provisioning," "omnichannel"
- [ ] Leads with merchant outcome (§5) — not "We provide..."
- [ ] Prices concrete (§5) — no "starting at," no hidden fees
- [ ] Limits honest (§5) — specific numbers, clear fallback
- [ ] Surface-appropriate (§6) — marketing vs. in-product vs. email vs. support
- [ ] Package copy matches ladder table (§7) — if rung changes, update here too
- [ ] One source of truth — pricing from `PUBLIC_PRICING`, feature claims from `PUBLIC_FEATURES`

---

## 9. Maintenance

| Trigger | Action |
|---------|--------|
| New package / reprice / rung added | Update §7 ladder table + `PUBLIC_PRICING` + `PUBLIC_FEATURES` + this guide's examples |
| Banned phrase discovered in the wild | Add to §4 + `banned-phrases.ts` + regression test |
| New surface type (e.g., SMS, push, in-app modal) | Add row to §6 with 3–5 examples |
| Quarterly review | Spot-check 10 random merchant-facing strings against this guide; update examples if drift found |

---

## 10. Related Artifacts

| Artifact | Purpose |
|----------|---------|
| `NARRATIVE_COPY_APPROVAL_MATRIX.md` | Per-row publish gate (marketing copy) — includes Tone ✓ column |
| `SALES_COPY_REGISTER.md` | Divergent vocabulary for sales/investor surfaces |
| `apps/web/src/lib/tiers/public-pricing.ts` | Single source: `PUBLIC_PRICING`, `PUBLIC_FEATURES`, `PUBLIC_PACKAGES` |
| `src/lib/copy/banned-phrases.ts` | Enforced list + pattern test |
| `MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md` | Historical context for current ladder (v2) |

---

## 11. Channel Adaptations

The core voice (§3) holds everywhere. What changes per channel: **length, structure, visual pairing, and regulatory constraints**.

### 11.1 Social Media (Organic)

| Platform | Length | Structure | Visual Pairing | Voice Shift |
|----------|--------|-----------|----------------|-------------|
| **LinkedIn** | 150–300 chars | Hook → proof → CTA | Merchant photo + storefront screenshot | Slightly more professional; "merchant" not "you" |
| **Instagram** | 125–200 chars (caption) | Visual-first; 1 insight + 1 action | Reel/carousel of merchant's store | Warm, visual; "Your storefront looks like this" |
| **Facebook** | 200–400 chars | Community tone; question or tip | Local photo + map pin | Neighborly; "Shops on Main St are using..." |
| **X / Threads** | ≤280 chars | One fact + link | None or single screenshot | Terse; "Get Found = free Google listing. No card." |
| **TikTok / Reels** | 3–7 sec hook + 30–60 sec | Demo → outcome → "Link in bio" | Screen-recorded merchant flow | Show, don't tell. Zero marketing speak. |

**Universal social rules:**
- **Never** "We're excited to announce" — lead with what the merchant *gets*
- **Tag the merchant** (with permission) — their name > our brand
- **One CTA per post** — "Try Get Seen free" or "See how [Shop] set up their storefront"
- **Hashtags:** 3–5 max, local + category (#independentretail #mainstreet #cloverpos)
- **Comments:** Reply like support (§6) — peer expert, answer → context → next step

### 11.2 Paid Social / Ads

| Format | Headline | Primary Text | CTA |
|--------|----------|--------------|-----|
| **Static image** | "Free Google listing for your shop" | "Claim it in 5 min. No card. 5 products free forever." | "Get Found Free" |
| **Carousel** | Card 1: "Get Found — Free"<br>Card 2: "Get Nearby — $29"<br>Card 3: "Get Seen — $49" | Each card: 1 outcome + 1 proof point | "Pick Your Package" |
| **Video (15s)** | On-screen text: "Your shop on Google Maps" | VO: "Claim free. Add products. Get found." | "Start Free" |

**Ad constraints:**
- No "unlock," "seamless," "empower" — banned phrases apply to ads too
- Price in creative = price on landing page (no "starting at")
- Landing page must match ad promise exactly (message match)

### 11.3 Email Marketing (Newsletters, Nurture, Announcements)

| Type | Subject Line | Preview Text | Body Structure |
|------|--------------|--------------|----------------|
| **Weekly tip** | "One thing: [Specific tip]" | "Takes 2 min → more foot traffic" | Tip → why it works → 1-click action |
| **Feature launch** | "New: [Merchant outcome]" | "[Package] merchants get this now" | What → who it's for → how to enable |
| **Seasonal** | "Prepping for [Holiday/Season]?" | "Your storefront ready in 10 min" | Checklist → template link → upgrade nudge if gated |
| **Re-engagement** | "Your storefront is waiting" | "Products saved. Pick up where you left off." | Direct login link → what's preserved → trial offer if eligible |

**Email rules:**
- **From name:** "Visible Shelf" (not "Team" or "Marketing")
- **Reply-to:** monitored support address — merchants reply
- **Unsubscribe:** one-click, honored instantly, no "sorry to see you go" theater
- **Frequency:** ≤1/wk marketing; transactional separate (see §6)

### 11.4 SMS / Push / In-App Notifications

| Channel | Max Length | Template | Example |
|---------|------------|----------|---------|
| **SMS** | 160 chars | `[Action needed] [What] [Link]` | "Your Get Seen trial ends tomorrow. Upgrade to keep your storefront live: visib.ly/upgrade" |
| **Push** | 90 chars | `[Package] [Event] → [Action]` | "Get Nearby: 3 new reviews → Reply in dashboard" |
| **In-app banner** | 140 chars | `[Context] [Benefit] [CTA]` | "You're at 5/5 products. Get Seen adds 200 slots + storefront. $49/mo → Upgrade" |

**Rules:**
- **Opt-in only** — merchant chose this channel for this purpose
- **Actionable** — every notification has a tap target that completes the task
- **No marketing fluff** — "New blog post!" never qualifies
- **Respect quiet hours** — 8pm–8am local (use `tenants.timezone`)

### 11.5 Generated / AI-Assisted Communications

**Scope:** Any merchant-facing text produced by LLM (support drafts, onboarding emails, review responses, social replies, chatbot).

| Guardrail | Implementation |
|-----------|----------------|
| **Vocabulary lock** | Prompt includes §4 Use/Avoid tables as few-shot examples |
| **Banned phrases** | Post-generation filter runs `banned-phrases.ts` patterns — reject + regenerate on hit |
| **Price/limit accuracy** | Prompt injects current `PUBLIC_PRICING` + `PUBLIC_FEATURES` as context; generation validates against them |
| **Merchant name / business** | Variable injection — never "valued customer" or "dear merchant" |
| **Tone check** | Output scored on §3 dimensions (automated rubric) — <0.8 threshold = regenerate |
| **Human review gate** | **All generated comms require human approval before send** — no auto-send |
| **Disclosure** | AI-drafted review responses (Launch Pack/Managed+) carry: "Drafted with AI — reviewed by our team" |
| **Fallback** | If generation fails validation 3× → template fallback (pre-approved human copy) |

**Prompt template (reference for engineers):**
```
You are Visible Shelf writing to [merchant_name] at [business_name].
Voice: Professional, warm, direct, humble. Merchant vocabulary only (§4).
Package: [current_package]. Price: [current_price]. Limits: [current_limits].
Task: [specific_task — e.g., "trial ending tomorrow email"].
Constraints: ≤[char_limit] chars. One CTA: [specific_action]. No banned phrases.
Context: [relevant_merchant_state — e.g., "5 products added, storefront published"].
Output: Subject line + body. No preamble.
```

### 11.6 Partner / Co-Marketing (POS, Agency, Chamber of Commerce)

| Scenario | Voice Adjustment |
|----------|------------------|
| **POS co-branded landing page** | Lead with "Works with [Clover/Square/Toast]" — their brand first, ours second |
| **Agency partner portal** | More technical — "API," "webhook," "white-label" acceptable here only |
| **Chamber / local org email** | Community tone — "Main Street shops in [City] get..." — local proof, local CTA |
| **Joint webinar** | "How [Shop] increased foot traffic 23% with Google + storefront" — case study format |

**Rule:** Partner surfaces may use *their* vocabulary for *their* concepts. We don't translate "POS" to "register" on a Clover page. But **our** product names, prices, and claims stay governed by this guide.

**Vocabulary split on partner surfaces:**
- **Client offerings are packages.** What a partner provisions for a client merchant is the merchant's package — "client packages," "the Get Seen package" — never "client tier."
- **Program membership is a level.** The partner program rungs (Certified / Growth / Strategic) render as "levels" on `/partner` surfaces — "Certified level," "move up a level." "Tier," "rung," and "ladder" stay internal (`agencyTier`, `PARTNER_TIERS`) there too.
- **Partner Certification is a package card** (`partner_certified` in `PUBLIC_PACKAGES`) — it renders on partner surfaces only, never merchant pickers (`audience: 'partner'`).

---

**End of Guide**

*This document governs. When in doubt, choose the phrasing that sounds like a competent retailer talking to another retailer over coffee — not a vendor pitching a prospect.*