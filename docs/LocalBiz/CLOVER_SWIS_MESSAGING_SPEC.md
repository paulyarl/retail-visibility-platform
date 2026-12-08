# Clover → Google SWIS Messaging Spec

**Status:** Active (v1)  
**Date:** 2026-12-08  
**Owners:** Product / Marketing  
**Related Specs & Surfaces:**
- `docs/LocalBiz/CLOVER_APP_MARKET_SPEC.md` (Clover App Market listing & Pointy comparison)
- `docs/CLOVER_POS_STRATEGIC_ANALYSIS.md` (Free-integration economics & channel play)
- `apps/web/src/app/solutions/clover-storefront/page.tsx` (`/solutions/clover-storefront`)
- `apps/web/src/app/compare/clover-vs-shopify/page.tsx` (`/compare/clover-vs-shopify`)

---

## 1. The Core Insight

Clover already gives merchants **Clover Online Ordering** (e.g., `clover.com/online-ordering/<merchant-slug>`), which turns their POS catalog into a hosted ordering link.

**What Clover Online Ordering does:**
- Gives existing customers a web link to browse and order from the merchant's Clover catalog.

**What Clover Online Ordering does NOT do:**
- It does **not** syndicate live, in-stock shelf inventory to **Google Maps** or **Google Search** via **Google See What's In Store (SWIS)** / Google Merchant Center Local Inventory.
- Shoppers searching Google Maps for *"plantain chips near me"* or *"[product] in stock nearby"* never see a Clover Online Ordering page as live local inventory on the merchant's Google Business Profile.

**VisibleShelf's role:**  
VisibleShelf is the missing bridge between **Clover POS** and **Google Maps / SWIS**. Merchants keep their Clover register and Clover Online Ordering link — VisibleShelf reads their live Clover inventory and makes it visible to nearby shoppers on Google Maps and Google Search.

---

## 2. Positioning: Store-Driven vs. Product-Driven (Complementary, Not Replacement)

Never pitch VisibleShelf as replacing Clover or Clover Online Ordering. Pitch it as **the product-driven discovery engine that feeds customers to their store**:

> **Clover Online Ordering is store-driven** — it only works when a customer already knows your store and has your online ordering URL.  
> **VisibleShelf is product-driven** — your products on Google Maps and Google Search bring new local shoppers *to* your store and online ordering storefront.

### Comparison Matrix (Clover Online Ordering vs. VisibleShelf)

| Capability | Clover Online Ordering | VisibleShelf + Clover |
|---|---|---|
| **Primary audience** | Existing customers with your link | Nearby shoppers searching Google Maps & Search |
| **Google "See What's In Store" (SWIS)** | Not included | Included (Google Merchant Center local inventory feed) |
| **Google Maps product visibility** | Link only (if added manually) | Live in-stock products surfaced on your Google listing |
| **Inventory source** | Clover POS | Same Clover POS (read-only OAuth, `/item_stocks` sync) |
| **Double data entry** | None | None |
| **Product photos & presentation** | POS-bound | Merchant-controlled photos & descriptions (never overwritten by sync) |
| **Coexistence** | — | Runs alongside Clover Online Ordering |

---

## 3. Messaging Pillars & Truthfulness Guardrails

Every claim in public copy, App Market listings, and outreach must match the implemented connector (`apps/api/src/services/clover-oauth.ts`, `apps/api/src/jobs/clover-stock-sync.ts`):

1. **Zero double-entry, read-only POS connection**
   - Uses read-only Clover OAuth (`merchant_r`, `inventory_r`).
   - Pulls authoritative stock counts from `/v3/merchants/{m}/item_stocks` (not the denormalized `/items.stockCount` field).
2. **Google Maps & Search discovery (SWIS)**
   - Synced inventory feeds Google SWIS / Merchant Center so nearby searchers see real-time in-stock items.
3. **Merchant-owned presentation layer**
   - Clover's REST API does not expose item images; VisibleShelf provides the photo and rich-description layer, and Clover sync never overwrites merchant-uploaded photos or platform-only catalog items.
4. **Transparent pricing**
   - Free directory claim ($0) to get listed.
   - Paid plans start at **$29/mo** (`discovery` / SWIS), **$39/mo** (`presence` / Storefront+), and **$59/mo** (`storefront`), with Clover POS sync included across all three tiers.
   - Do **not** cite unverified marketplace traffic numbers (e.g., avoid legacy `"50K+ shoppers"` claims).

---

## 4. Copy Bank

### Hero Headlines
- **Primary (`/solutions/clover-storefront`):**  
  *Clover puts your menu online. VisibleShelf puts your shelves on Google Maps.*
- **Subheadline:**  
  *Clover Online Ordering gives regulars a link to buy. VisibleShelf connects your live Clover inventory to Google's "See What's In Store" (SWIS) so nearby shoppers searching for products find your store on Google Maps — automatically, with zero double-entry.*

### Short Pitch (Outreach / Discovery Calls / SMS)
- *"We noticed you're already using Clover — including Clover Online Ordering. Clover gives your regulars a link, but it doesn't push your live inventory into Google Maps 'See What's In Store.' VisibleShelf connects to your Clover POS in one click so local shoppers searching Google Maps see what's actually on your shelf today."*

### Direct Pitch: Merchants with an Active `clover.com/online-ordering/*` Link
**Why this cohort is tier-1:**
- **POS confirmed:** Live `clover.com/online-ordering/<slug>` proves they run Clover POS and already entered their catalog.
- **Intent confirmed:** They are already paying for Clover's Restaurant Growth plan ($89.95/mo software) or a Retail online-store add-on because they want online orders.
- **Clear bottleneck:** Clover Online Ordering is **store-driven** — it only converts shoppers who already know the store's URL. VisibleShelf is **product-driven**, turning their existing Clover catalog into Google Maps & Google Search product listings that send *new* nearby shoppers back to their store and online ordering link.

**Outreach script (Email / DM / Call Opener):**
> *"I saw your Clover Online Ordering page (`clover.com/online-ordering/<slug>`) — your catalog is already set up nicely. The one gap with Clover Online Ordering is that it's store-driven: customers only find it if they already know your link. VisibleShelf connects to your Clover POS with read-only OAuth (zero re-entry) and puts your live products on Google Maps and Google Search ('See What's In Store'), so nearby shoppers searching for what you carry get sent straight to your store and online ordering page."*

**Social DM / Messenger script (for active Facebook/Instagram pages with `clover.com` in Links + seed claim link):**
> *"Hey [Store Name] — saw your Clover Online Ordering link on your page, your catalog is already nicely set up. One quick observation: Clover's ordering link is store-driven (great for regulars who already know your URL), but when someone nearby searches Google Maps for a specific item on your shelf, Clover doesn't push your live inventory into Google Maps. We built VisibleShelf to bridge that gap — read-only connection to your Clover POS (zero re-entry, never touches your register) so your in-stock products show up on Google Maps and bring new local shoppers to your store and Clover ordering page. Your store is already listed in our local directory here if you want to take a look or claim it free: [seed claim / directory URL]."*

**Multi-Gap 3-Bullet Teaser (when a merchant has multiple visible gaps — lets them self-select before unpacking details):**
> *"Hey [Store Name] — noticed 3 quick things while looking at your store today:*
> - *Your [latest flyer / special] is locked behind Facebook's login wall*
> - *Your Clover Online Ordering link isn't feeding your products into Google Maps*
> - *Shoppers can't pre-order straight from your flyers on the open web*
>
> *We already put a public preview page up for your store here: [seed claim / directory URL]. Happy to share details on whichever one matters most to you."*

**Retail Growth upsell angle (for Clover Retail merchants *without* Online Ordering):**
- Clover's Retail Growth plan ($84.95/mo) excludes no-fee online ordering and treats building an online store as a paid add-on. VisibleShelf gives them **product-driven Google Maps visibility ($29/mo)** and a **full storefront ($59/mo)** synced directly from their existing Clover POS — for less than adding another Clover module, with Google discovery built in.

### Pre-Dressed Seed Demo Playbook (Social Login-Wall + Flyer + 5 Free Slots)
When a Clover merchant is actively posting promo flyers on Facebook/Instagram (e.g., weekend specials / pre-order packs), those flyers are **locked behind the social platform's login wall** for anyone arriving from Google or without an account.

**Before sending the DM (high-intent founding-merchant motion):**
1. **Temporarily enable / dress the merchant's existing seed** with their public promo flyer(s) so they immediately see their own store live on the open web (no login wall).
2. **Demonstrate instant flyer ordering** directly from the directory flyer.
3. **Pitch the 5 free product slots** included when they claim their seed — plus 1-click read-only Clover POS sync when they're ready to put their full shelf on Google Maps.

### Objection Handling

| Merchant says… | Response |
|---|---|
| *"I already have Clover Online Ordering."* | *"Clover Online Ordering is great for customers who already know your store or have your link. VisibleShelf doesn't replace it — we connect that same Clover inventory to Google Maps and Google Search (SWIS) so new local shoppers discover you when they search for products you carry."* |
| *"I don't want to manage another catalog."* | *"You don't have to. Connect Clover once with read-only OAuth and your items and stock counts sync automatically. Anything you add or sell at the register updates without re-entering a single SKU."* |
| *"Will it mess up my Clover POS?"* | *"No. The connection only requests read-only permissions (`merchant_r` and `inventory_r`) — it never writes to or alters your Clover register."* |

---

## 5. Surface Rollout Checklist

- [x] Persist messaging spec (`docs/LocalBiz/CLOVER_SWIS_MESSAGING_SPEC.md`)
- [x] Sharpen `/solutions/clover-storefront` (`apps/web/src/app/solutions/clover-storefront/page.tsx`) around Clover Online Ordering → Google Maps / SWIS gap
- [ ] Align `/compare/clover-vs-shopify` if needed when refreshing Pinterest landing pages
- [ ] Reference this spec in pre-claim/post-claim Clover outreach templates
