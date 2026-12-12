# Claim Workflow — Hallmark Redesign Spec

**Status:** proposed  
**Workflow:** `hallmark` redesign (full depth), adapted by `hallmark-platform-redesign`  
**Direction:** **Terrazzo (off-white)**, platform-adapted — documented platform colors win over the theme palette (see `.devin/skills/hallmark-platform-redesign/PLATFORM_REDESIGN_SPEC.md`)  
**Copy:** `copy: verbatim` — keep every word exactly as it is. Hallmark copy findings may be reported as notes only; no copy edits without explicit user approval.

> **Gap Check:** 2026-12-12 — Updated with findings from codebase audit (see §12 for full gap register)
> **Patch:** 2026-12-12 (review pass) — package-ladder D1 naming propagated (4 rungs, not the retired triad), stale baseline/copy claims corrected, Hallmark Floor conflicts resolved, tooling-availability errors fixed, missing claim-flow surfaces scoped, voice-guide sweep added (§14).

---

## 0. Decision Summary

The claim workflow spans three distinct surfaces that need Hallmark treatment:

| Surface | Current Route | Audience | Hallmark Scope |
|---------|---------------|----------|----------------|
| Seed claim entry + verification | `/place/claim/[token]` → `DirectoryClaimClient` | Public (business owners) | **Page scope** — editorial, trust-building, real material evidence |
| Claim success / upgrade handoff | `/place/claim/[token]` (state: `success`) | Newly-claimed owners | **Page scope** — catalog composition, mode cards as real product evidence |
| Signup wizard (seed-aware entry) | `/auth/signup/wizard` | Public (prospective merchants) | **Page scope** — settled picker, form as work surface |

> **Route note:** `/place/claim/[token]` is the live route — `apps/web/src/app/place/claim/[token]/page.tsx` renders `DirectoryClaimClient` directly. `/directory/claim/[token]` is a legacy client-side redirect. The implementation files physically live under `apps/web/src/app/directory/claim/[token]/` — edit there, verify at `/place/claim/…`.

The Terrazzo direction contributes:
- **Structure:** Square ruled cards, hard offsets, specification tables, hairline separators
- **Material:** Real listing/storefront/product records as evidence, not decorative shaders
- **Typography:** Syne for headings, Onest for body, JetBrains Mono for counts/prices
- **Color:** Platform primary blue (`#2563eb`/`#0066ff` reconciled), emerald success, amber attention — never the raw Hallmark rust as background wash
- **Motion:** State-driven only, reduced-motion fallback

---

## 1. Current Baseline (Evidence Captured)

From `.hallmark/capture/` and code review:

### Claim Entry (`/place/claim/[token]`)
- Mantine `Card` + `Container` with `max-w-sm` (narrow single column)
- Dark/blue gradient hero absent (good), but layout feels like a form stack, not a catalog page
- Loading/empty/error/claimed/rejected/misaligned/OTP/email/pending states all rendered as centered cards
- **Valid state** (unclaimed seed): Business name + category/location badge row → address/phone/SNAP rows → blue Alert with invite copy → ClaimSlugPicker → ClaimVerificationPanel (categories + attributes + consent) → optional corrections drawer → legal acceptance → gradient CTA button
- ClaimSlugPicker: radio pattern list (`/directory/{slug}` rows, Reserved/Taken markers) + Mantine `TextInput` custom entry with debounced availability check
- ClaimVerificationPanel: `DirectoryCategorySelectorAdapter` (Mantine Select), attribute Badges as toggles, custom attribute input, Checkbox consent
- No real listing evidence shown — the summary carries `logoUrl`, `businessHours`, `latitude`/`longitude`, `attributes`, `snapEbtReported` (no photo field exists), but only NAP rows render on the claim page
- Copy is verbatim per spec, but visual hierarchy doesn't distinguish "what you get free" vs "what's included with paid packages"

### Claim Success (state: `success`)
- Green check icon + "You own the listing for {businessName}" heading
- Password setup for OAuth-promoted owners (blocks entire action group until done)
- ClaimUpgradeTeaser: CONNECT_GATE_COPY State A (connect-first heading + "Connect your inventory" CTA); four package-rung cards (Get Nearby/Get Seen/Get Sales/Get Scale) collapsed behind the "See what else is possible" toggle; surfaceKey badges (`google`/`platform`/`commerce`/`scale`), taglines, prices, "Recommended" marker
- Add-ons strip (`PACKAGE_ADDONS`), product slots alert, multi-shelf confirmation badges
- CTA group: Upgrade (light variant), Dashboard (light), View Listing (light), Back (subtle)
- Session-aware hrefs: dashboard CTA routes through `/auth/login?returnTo=` when no Auth0 session; upgrade/connect/solution CTAs route through the signup wizard (`?lane=directory_claim`, email prefill)
- Container `size="lg"` only for success state; rung cards stack on mobile, `lg: 3`-across (four cards) on desktop

### Signup Wizard (`/auth/signup/wizard`)
- Two phases: SurfacePicker (Phase A) → Form (Phase B)
- SurfacePicker: Gateway row (Get Found free claim), four package cards (Get Nearby/Get Seen/Get Sales/Get Scale), Get Established one-time row, "Talk to us" tail
- SeedMatchCard appears inline when confident match: business name/address, "Claim your free listing" link, verification expectation line, package preview rows, "Not my business" dismiss
- Form: first/last name, business name (triggers seed lookup), city, business type, locations, email, phone
- TierRecap shows selected tier with "Change" link back to picker
- Custom CSS classes (`vs-picker`, `vs-pick-card`, `vs-match-card`, etc.) — not yet Terrazzo primitives

---

## 2. Redesign Goals

### 2.1 Claim Entry (`/place/claim/[token]`)
**Make the unclaimed listing feel like a real catalog entry the owner is stepping into.**

- Replace the form-stack layout with a **catalog-workbench composition**: show the actual listing content (logo-or-empty photo slot, sourced `businessHours`, `GoogleMapEmbed` from `latitude`/`longitude`, categories, attributes) as evidence, not just NAP rows — seeds carry **no photo gallery** (the summary exposes `logoUrl` only), so the image slot is logo-or-empty-state, never fake
- The verification panel becomes a **specification table** overlay on the listing — "Review and confirm the catalog record"
- Free vs. paid boundaries rendered as **catalog spec lines** (e.g., "Logo — included with Get Seen", "Gallery — included with Get Seen" — "unlock*" is §16.2-banned, names from `TIER_DISPLAY_NAMES`)
- Seed's real imagery (if any) or deliberate neutral empty state — no fake box icons
- Search/URL input (ClaimSlugPicker) as a prominent utility control, not a floating pill

### 2.2 Claim Success (`state: 'success'`)
**Make the upgrade choice feel like picking the next catalog surface, not a pricing page.**

- Four package-rung cards rendered as **catalog surface specimens** (flat-on, ruled, hard offset) — each shows what the directory entry *becomes* (rungs from `claimResult.upgradeOptions` → `FALLBACK_PACKAGE_RUNGS`: Get Nearby / Get Seen / Get Sales / Get Scale)
- **Disclosure preserved:** the rungs stay behind the verbatim "See what else is possible" toggle — CONNECT_LADDER_COPY_SPEC §5's connect-first State A gate is deliberate product behavior, not decoration. Expanding by default is a product decision (open decision §12.10 #11), not a design one
- **Confirmed categories shown per card** — "Your shelves: {primary}, {secondary…}" (from `summary.secondaryCategories`; comma-joined, new string — voice-checked and approval-listed per §14)
- "Recommended" as a spec callout, not a colored badge (`sortPackageRungs` keeps the primary rung first)
- Prices in JetBrains Mono tabular figures via `TIER_PRICING`, never hand-typed
- Primary CTA visually dominant (filled, not `variant="light"`)
- Full platform ladder as a compact specification footer, not a paragraph

### 2.3 Signup Wizard (`/auth/signup/wizard`)
**Replace the marketing deck with a settled catalog picker; make the form feel like a work surface.**

- SurfacePicker: gateway row + four rungs as **peer specimen cards** (Terrazzo sample-drawer), Get Established as a ruled row
- SeedMatchCard: claim-first card with a real listing preview built from fields `places/search` already returns (`logoUrl`/neutral slot, `latitude`/`longitude` → `GoogleMapEmbed` thumbnail, `description`, `snapEbtReported`, `attributes`, primary `category`) — **hours and secondary categories are not in the endpoint SELECT**; extending it is a separate decision (§12.10 #12). "Claim your free listing" stays the primary action
- Form: Onest body (`--vs-font-body`), Syne headings, JetBrains Mono for counts; explicit loading/empty/error/full states per field region
- Progress indicator: spec index "1 · Choose your surface — 2 · Your details" (already present)

---

## 3. Shared Primitives to Extract (Post-Proof)

After the proof slice passes gates, extract these as reusable Hallmark primitives:

| Primitive | Source | Use Cases |
|-----------|--------|-----------|
| `CatalogCard` | Claim success mode cards, SurfacePicker package cards | Mode/surface selection, tier cards, seed match preview |
| `SpecTable` | Claim verification panel, upgrade benefit rows | Field verification, feature comparison, attribute lists |
| `RuledSurface` | All catalog compositions | Listing preview, seed match, mode specimen |
| `HardOffsetCard` | Mode cards, seed match card | Elevated evidence cards |
| `TabularPrice` | All price displays | Tier prices, add-on prices, product counts |
| `SpecIndex` | Wizard progress | Step navigation, section headers |
| `UtilityInput` | ClaimSlugPicker, search | Prominent search/URL controls |

---

## 4. Slice Plan

### Slice 1 — Token Reconciliation (Prerequisite — gap-fill, not greenfield)
The public-chrome slices already did most of this: `--vs-ink`, `--vs-blue: #2563eb` (won over `#0066ff` — don't reopen), `--vs-font-display: Syne`, `--vs-font-body: Onest`, `--vs-font-mono: JetBrains Mono` are declared in `vs-home-redesign.css` with the Google Fonts `@import`. Slice 1 verifies the claim + wizard surfaces actually resolve these tokens (the root `--font-sans: Inter` token and the `layout.tsx` Geist load are still unreconciled) and fills any missing `--vs-*` tokens the new surfaces need — without breaking existing utility names.

### Slice 2 — Claim Entry Proof Surface (`/place/claim/[token]`)
**Target:** `apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx` + `ClaimVerificationPanel.tsx` + `ClaimSlugPicker.tsx`

**Changes:**
1. **Layout:** Replace `Container size="sm"` with a catalog container: header band (business name + category/location as spec chips) → ruled listing preview (photo gallery, hours, map, address, phone, SNAP badge, attributes as chips) → verification overlay (SpecTable: categories + attributes with consent row)
2. **ClaimSlugPicker:** Convert to `UtilityInput` — prominent, address-aware, inline save
3. **ClaimVerificationPanel:** Convert to `SpecTable` — categories as primary/secondary rows with known/pending badges, attributes as toggle chips grouped by source, custom attribute as add-row, consent as final spec line
4. **States:** loading/empty/error/claimed/rejected/misaligned/OTP/email/pending all use the same catalog container with state-specific content blocks
5. **Free vs. paid boundary:** Inline spec lines on the listing preview — e.g., "Logo — included with Get Seen" — display names from `TIER_DISPLAY_NAMES`. Never the word "unlock": `unlock*` is a §16.2 banned phrase and `app/directory` is inside the banned-phrases `MARKETING_SCOPE`, so it fails `pnpm test:banned-phrases` in strings **and comments** (§14)
6. **Copy:** Verbatim — only visual hierarchy and composition change

**Files to edit:**
- `DirectoryClaimClient.tsx` — layout, state rendering, component composition
- `ClaimVerificationPanel.tsx` → rewrite as SpecTable composition
- `ClaimSlugPicker.tsx` → rewrite as UtilityInput
- `DirectoryClaimListingEditor.tsx` → restyle the collapsed drawer to the same ruled composition (behavior, upload/geocode/hours/social handlers unchanged)
- `apps/web/src/app/directory/claim-verify/VerifyClaimClient.tsx` → restyle to match (same flow, small Mantine surface — §12.10 #15)
- Create: `apps/web/src/app/vs-claim-redesign.css` — Hallmark-stamped stylesheet per prior-slice convention (`vs-home-redesign.css` et al.); `components/hallmark/*.tsx` extraction waits for Slice 6 (§3)

### Slice 3 — Claim Success Proof Surface (`state: 'success'`)
**Target:** `DirectoryClaimClient.tsx` (success block, lines ~759–979)

**Changes:**
1. **Container:** Widen to `size="lg"` for the success state only (already done)
2. **Package-rung cards:** Rewrite as `CatalogCard` specimens **inside the existing "See what else is possible" disclosure** — flat-on, ruled, hard offset, Syne `displayName` heading, Onest tagline + `PACKAGE_UNLOCK_COPY` block, JetBrains Mono price
3. **Recommended marker:** Spec callout line, not colored badge
4. **Primary CTA:** Filled variant, visually dominant, first in group
5. **Platform ladder:** Compact specification footer (table or ruled list), not paragraph
6. **Password setup:** Unchanged — keep blocking behavior
7. **Session-aware hrefs:** Unchanged (dashboard → `/auth/login?returnTo=`; upgrade/connect/solutions → wizard `lane=directory_claim`)

**Files to edit:**
- `DirectoryClaimClient.tsx` (success block)
- Use `CatalogCard`, `TabularPrice`, `SpecTable` from Slice 2

### Slice 4 — Signup Wizard Proof Surface (`/auth/signup/wizard`)
**Target:** `apps/web/src/app/auth/signup/wizard/page.tsx` + `SurfacePicker.tsx` + `SeedMatchCard.tsx` + `TierRecap.tsx`

**Changes:**
1. **SurfacePicker:** Gateway row as `CatalogCard` (Get Found free tier), the four package rungs as peer `CatalogCard` specimens, Get Established as ruled row
2. **SeedMatchCard:** Real listing preview in `RuledSurface` scoped to what `places/search` returns (logo-or-empty slot, map thumbnail, description, SNAP + attribute chips — per §2.3 data decision), claim CTA as primary action, package preview as `SpecTable` rows
3. **Form:** `SpecTable` composition for field regions, explicit loading/empty/error/full states, JetBrains Mono for counts/locations
4. **Progress:** SpecIndex already present — verify styling
5. **Review form branch:** Same composition, different submit path

**Files to edit:**
- `page.tsx` — phase logic, composition
- `SurfacePicker.tsx` → rewrite using `CatalogCard`, `SpecTable`
- `SeedMatchCard.tsx` → rewrite using `RuledSurface`, `CatalogCard`, `SpecTable`
- `TierRecap.tsx` → rewrite as spec recap row

### Slice 5 — Admin Console Slice (Separate Track)
Per `PLATFORM_REDESIGN_SPEC.md` Group 3 — admin seed management pages (`/settings/admin/directory/presence-seeds/*`). Use app scope, operational tables, minimal ornament. Not part of this claim-workflow spec.

### Slice 6 — Rollout
Extract shared primitives from Slices 2–4 into `apps/web/src/components/hallmark/` (or `apps/web/src/components/ui/hallmark/`), migrate adjacent surfaces (TierUpgradeCard, upgrade page, directory entry layouts).

---

## 5. Detailed Component Specifications

### 5.1 CatalogCard (Mode/Surface Specimen)
```
┌─────────────────────────────────────┐
│  ████████████████████████████████  │  ← Hard offset shadow (subtle)
│  ┌───────────────────────────────┐ │
│  │ platform                      │ │  ← Spec label (lowercase mono, untracked — Floor 9)
│  │ Get Seen                      │ │  ← Syne heading (TIER_DISPLAY_NAMES)
│  │ ───────────────────────────── │ │  ← Hairline rule
│  │ A designed storefront that    │ │  ← Onest tagline (verbatim)
│  │ shows your work               │ │
│  │ ───────────────────────────── │ │
│  │ A designed storefront on your │ │  ← PACKAGE_UNLOCK_COPY verbatim block
│  │ Visible Shelf address —       │ │    (no invented bullet list)
│  │ gallery, hours and your       │ │
│  │ browsable catalog…            │ │
│  │ ───────────────────────────── │ │
│  │ Your shelves: African Grocery │ │  ← Confirmed categories, comma-joined
│  │   Store, International Market │ │    (new copy — §14 approval register)
│  │ ───────────────────────────── │ │
│  │ $49/mo          [Recommended] │ │  ← TabularPrice + spec callout
│  └───────────────────────────────┘ │
└─────────────────────────────────────┘
```
- Square corners (`rounded-none` or `rounded-[2px]`), hairline border (`border-neutral-200`)
- Hard offset: `shadow-[0_4px_0_0_rgba(0,0,0,0.08)]` (Terrazzo)
- `surfaceKey` as spec label — **lowercase, JetBrains Mono 12px, untracked** (Floor 9 bans uppercase/tracked-caps labels): `google` / `platform` / `commerce` / `scale`
- `displayName` ("Get Nearby"/"Get Seen"/"Get Sales"/"Get Scale") as Syne heading (text-lg/font-bold) — from `TIER_DISPLAY_NAMES`/the option payload, never hand-typed
- `tagline` as Onest body (text-sm/text-neutral-600)
- `PACKAGE_UNLOCK_COPY[tierKey]` rendered as a ruled spec block — **no invented bullet list** (a hand-written "✦ Logo / ✦ Gallery…" list is unapproved new copy and overlaps the `unlock*` ban; the unlock sentence is the verbatim source)
- **Confirmed categories (new copy, §14 register):** "Your shelves: {primary}, {secondary…}" from `summary.secondaryCategories` — comma-joined, not "·"-joined (Floor 10 bans middle-dot-joined meta strings in *new* text), and phrased as confirming, not enabling — they're already operator-seeded
- Price as JetBrains Mono tabular-nums text-xl
- `isPrimary` → "Recommended" as spec callout (text-xs/font-medium/text-blue-600, not badge)

### 5.2 SpecTable (Verification, Feature Comparison)
```
┌─────────────────────────────────────┐
│  Category                           │  ← Section header (Syne text-sm)
│  ─────────────────────────────────  │
│  Primary: African Grocery Store  known  │  ← Status = text tag + icon, never a bare dot
│  Secondary: International Market known  │    (Floor 10 bans decorative status dots)
│  Secondary: Caribbean Grocery   review  │  ← seeded → "known" (green), owner-typed → "review" (amber), + Add row
│  ─────────────────────────────────  │
│  Attributes                         │
│  ─────────────────────────────────  │
│  SNAP/EBT reported           [on]   │  ← Toggle chip (source badge)
│  Wheelchair accessible       [on]   │
│  Delivery available          [off]  │
│  + Add attribute  [________] [Add]  │  ← UtilityInput row
│  ─────────────────────────────────  │
│  ☐ I confirm the above accurately  │  ← Consent as final spec line
│     describes my business          │
└─────────────────────────────────────┘
```
- Hairline row separators (`border-t border-neutral-200`)
- Labels: sentence case, Onest, text-sm
- Values: JetBrains Mono for codes/counts, Onest for text
- **Secondary categories:** Pre-populated from seed; owner confirms/modifies/removes; new additions checked against vocab (known → green "known" tag, proposed → amber "review" tag — text-paired status, not color-only dots). Not "enabled" — they're already set by operator.
- Toggle chips: `Badge` variant `filled`/`outline`, blue/gray, clickable
- Source badges: `sourcePlatform` as text-xs/text-neutral-500 next to label
- Consent: Checkbox + label as final row, full width

### 5.3 RuledSurface (Listing Preview, Seed Match)
```
┌─────────────────────────────────────┐
│  ┌───────────────────────────────┐  │
│  │  [logoUrl / neutral empty]     │  │  ← 4:3 aspect, object-cover
│  └───────────────────────────────┘  │
│  ─────────────────────────────────  │
│  African Grocery Store              │  ← Syne heading
│  Grocery — Indianapolis, IN         │  ← Spec chips (category + location; no "·" joins in new text)
│  ─────────────────────────────────  │
│  [map-pin] 123 Main St, …           │  ← lucide/tabler icons 16px — wireframe
│  [phone] (317) 555-0123             │    glyphs are placeholders (Floor 11:
│  [cart] SNAP/EBT reported (as of…)  │    never emoji-as-icon)
│  [clock] Mon–Fri 9–6, …             │  ← businessHours spec table (sourced only)
│  [GoogleMapEmbed]                   │  ← existing component, lat/lng from summary
│  ✦ Logo — included with Get Seen    │  ← free/paid boundary ("unlock*" banned — §14)
│  ✦ Gallery — included with Get Seen │
└─────────────────────────────────────┘
```
- Square ruled card, hairline separators between sections
- **Photo slot reality:** seeds carry no imagery — `DirectoryClaimSummary` exposes `logoUrl` only, no gallery field. Slot renders the logo when present, else a deliberate neutral empty state (AI prompt "flat-on retail shelf catalog" as a labeled placeholder layer only)
- Spec chips: category + location as `Badge variant="light" color="gray"` with JetBrains Mono
- Rows: icon (lucide/tabler 16px) + label + value, Onest text-sm
- Free/paid boundary: `✦` bullet + feature name + "included with {TIER_DISPLAY_NAMES[tier]}" in text-neutral-500 — display names sourced, never hand-typed; "Get Seen" replaces any "Storefront" hand-copy

### 5.4 UtilityInput (ClaimSlugPicker, Search)
```
┌─────────────────────────────────────┐
│  Choose your public web address     │  ← Label verbatim (Onest text-sm/font-medium)
│  ┌───────────────────────────────┐  │
│  │ ○ african-grocery-indy         │  │  ← Radio pattern rows render
│  │   /directory/african-grocery-… │  │    `/directory/{slug}` (existing display)
│  │ ○ african-grocery-indianapolis │  │
│  │ ○ Or type your own… [________] │  │  ← custom entry + debounced check +
│  └───────────────────────────────┘  │    explicit "Use this address" action
│  Reserved / Taken markers on rows   │  ← existing `unavailableReason` display
└─────────────────────────────────────┘
```
- Prominent, not floating — full width in spec table row
- Radio pattern rows restyled as spec options (not loose chips): click = select + auto-save via `updateListing(token, { slug })`
- Custom entry keeps "Or type your own…" placeholder + debounced availability check + Reserved/Taken markers — verbatim
- Auto-save on blur/select (existing behavior)

### 5.5 TabularPrice
```tsx
<span className="font-mono tabular-nums text-xl">${price}/mo</span>
```
- JetBrains Mono, `font-variant-numeric: tabular-nums`
- Used everywhere prices appear

### 5.6 SpecIndex (Progress)
```tsx
<div className="flex items-center gap-4 text-sm">
  <span className="font-mono tabular-nums">1.</span>
  <span>Choose your surface</span>
  <span className="w-px h-4 bg-neutral-300" aria-hidden="true" />
  <span className="font-mono tabular-nums">2.</span>
  <span>Your details</span>
</div>
```
- Already present in wizard — verify Terrazzo styling (hairline separator, tabular nums)

---

## 6. State Mapping (Claim Entry)

| Current State | Hallmark Composition |
|---------------|---------------------|
| `loading` | RuledSurface skeleton (photo placeholder, text lines as gray bars) |
| `invalid` | Centered RuledSurface: alert icon (Syne), "Claim Link Not Found", back link |
| `expired` | Centered RuledSurface: clock icon, "Claim Link Expired", contact link |
| `claimed` | Centered RuledSurface: check icon, "Already Claimed", dashboard/view links |
| `rejected` | Centered RuledSurface: alert icon, "Claim Not Approved", support link |
| `misaligned` | Centered RuledSurface: alert icon, "Listing Under Review", contact link |
| `otp_sent` | RuledSurface: shield icon, "Verify Your Identity", PinInput as spec row, verify CTA |
| `email_sent` | RuledSurface: mail icon, "Check your email", resend link |
| `pending_approval` | RuledSurface: clock icon, "Claim Submitted for Review", proof upload as spec section, slug picker + corrections as spec sections |
| `valid` (unclaimed) | **Full catalog composition**: RuledSurface listing preview + SpecTable verification overlay |
| `success` | **CatalogCard rungs** (inside disclosure) + SpecTable ladder footer (Slice 3) |

> **Render access:** only `loading`/`invalid`/`expired` are reachable by URL alone (absent/bad token). `valid`, `otp_sent`, `email_sent`, `pending_approval`, `claimed`, `rejected`, `misaligned`, `success` need a token in the right lifecycle state. For `sloplint --render`: mint a disposable invite token on local/stg for `valid` + `otp_sent`, and add a dev-only `?state=<name>` fixture override (non-prod guard) for the rest — wire this in Slice 2 so every state is screenshot-verifiable.

---

## 7. Copy Preservation Contract

**All copy is verbatim.** The following strings must not change:

### Claim Entry (Valid State)
- "Unclaimed Directory Listing" (badge)
- Business name, category, city/state
- "Your listing is already assigned to N category shelves: …" (shows confirmed secondary categories from seed)
- Address, phone, SNAP/EBT rows
- Blue Alert: "You're already listed on the {city} {category} directory from public information…"
- ClaimSlugPicker placeholder/labels
- ClaimVerificationPanel: "Verify your business info", "Before claiming, please review…", "Categories", "Confirm the categories…", "Products & staples", "Confirm product lines…", "Attributes", "These details were found…", "Add an attribute", "I confirm that the categories and attributes above accurately describe my business."
- "What happens after you claim" list items (4 bullets)
- Legal acceptance checkbox label
- "Claim This Listing" button
- Signed-in / not-signed-in CTAs
- "Assembled from public business information. This listing has not been claimed yet."

### Claim Success
- "You own the listing for {businessName}"
- "Your free directory listing is live and shoppers can already find you. Choose a Presence Mode when you're ready for the full directory entry."
- Password setup alerts
- ClaimUpgradeTeaser: "Start free with a claimed listing", "Every option can add the others' capabilities…"
- Product slots alert copy
- Multi-shelf confirmation copy: "Your confirmed listing appears on N category shelves" with badge links (from claim verification confirmation)
- "See upgrade options", "Go to Dashboard", "View Listing", "Back to Directory"
- Session-aware footer copy

### Signup Wizard
- "Pick the package that fits"
- "Every paid package starts with connecting your inventory…"
- Gateway: "Get Found (Free)", "Already listed? Get 5 free product slots.", "Claim your free listing"
- Package cards: displayName, tagline, unlock copy, price
- Get Established: "Get Established", "$499 once", "A designed storefront, set up once — no catalog, no monthly bill"
- "Multiple locations or custom needs? Talk to us"
- Form heading: "Claim your store & bring your shelves online"
- Form subline: "Tell us about your physical retail store to activate your presence. Start free with a claimed listing."
- Field labels: First Name, Last Name, Business Name, City, Business Type, Number of Locations, Email Address, Phone Number
- Seed match: "We found a listing that may be yours", "Listed from public information. Unclaimed.", "Claim your free listing", "We'll verify it's your business. Usually a quick call or a document.", "Claiming opens your upgrade paths:", per-rung displayName/tagline/price rows, "Not my business"

> **§7 correction note:** an earlier draft pinned "Claiming confirms your categories: {primary} · {secondary…}" — that string does not exist in the codebase. It is now a *proposed addition* (§12.7, §12.10 #12), not protected copy.
- Note card: "Your Store, Your Inventory, Your Customers", "A claimed directory listing with 5 free shelf slots is free. Paid tiers open with a 14-day trial.", three bullet points
- "Already have an account? Sign in"

---

## 8. Verification Gates (Per Slice)

For each slice, must pass:

1. **Hallmark `sloplint --render`** with correct scope (tooling verified — `scripts/sloplint.mjs`, `capture.mjs`, `theme.mjs` exist and prior slices used them):
   - Claim entry/success: `--scope page --url http://localhost:3000/place/claim/<token>` (+ `?state=` fixture per §6 for non-default states)
   - Claim-verify: `--scope page --url http://localhost:3000/directory/claim-verify`
   - Wizard: `--scope page --url http://localhost:3000/auth/signup/wizard`
2. **Project checks:** `pnpm checkweb` + relevant Vitest files + **`pnpm test:banned-phrases`** (claim + signup files are already inside `MARKETING_SCOPE` — §14)
3. **FAIL count:** 0 (every FAIL fixed)
4. **REFLEX count:** 0 or explicitly waived with reason
5. **Copy findings:** Reported as notes only (no edits without approval); new strings land in the §14 added-copy register
6. **Responsive:** 390px mobile, 1440px desktop, 320px for claim/wizard critical flows
7. **Wiring preservation:** No route, form field, handler, test id, analytics event, or copy string changed unintentionally
8. **Hallmark bookkeeping:** every new `vs-*.css` carries the stamped header (stamp + critique + waive/dismissed lines); `theme.mjs log` entry per build; Picks block + voice-sweep block recorded in the slice handoff (prior-slice convention — see `.hallmark/` evidence)

---

## 9. File Summary

> Superseded by §13 (post-gap-check, post-review-patch). Kept for traceability.

### New Components (Hallmark Primitives — local to proof slices first)
```
apps/web/src/components/hallmark/
├── CatalogCard.tsx          # Mode/surface specimen card
├── SpecTable.tsx            # Verification, feature comparison
├── RuledSurface.tsx         # Listing preview, seed match
├── UtilityInput.tsx         # Prominent search/URL input
├── TabularPrice.tsx         # Price display (JetBrains Mono)
├── SpecIndex.tsx            # Progress stepper
└── HardOffsetCard.tsx       # Elevated evidence card base
```

### Modified Files (Slice 2 — Claim Entry)
```
apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx
apps/web/src/app/directory/claim/[token]/ClaimVerificationPanel.tsx  → rewrite
apps/web/src/app/directory/claim/[token]/ClaimSlugPicker.tsx         → rewrite
```

### Modified Files (Slice 3 — Claim Success)
```
apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx  (success block only)
```

### Modified Files (Slice 4 — Wizard)
```
apps/web/src/app/auth/signup/wizard/page.tsx
apps/web/src/components/signup/SurfacePicker.tsx        → rewrite
apps/web/src/components/signup/SeedMatchCard.tsx        → rewrite
apps/web/src/components/signup/TierRecap.tsx            → rewrite
```

### CSS/Token Updates (Slice 1)
```
apps/web/src/app/globals.css           # Token reconciliation, font stack
apps/web/tailwind.config.ts            # Terrazzo primitives (if needed)
```

---

## 10. Risks / Notes

- **Real imagery:** Seed listings have no photos at all — `DirectoryClaimSummary` exposes `logoUrl` only, no gallery field. Photo slots are logo-or-empty-state; AI prompts from `PLATFORM_REDESIGN_SPEC.md` §5 are a labeled placeholder layer, never fake box icons
- **Mantine → Hallmark migration:** Claim entry uses Mantine `Card`, `Container`, `Badge`, `Alert`, `PinInput`, `Checkbox`, `TextInput`, `Select` — rewrite as Hallmark primitives with same behavior/accessibility
- **Session detection:** `detectPlatformSession()` uses Auth0 cookie markers — unchanged
- **ClaimSlugPicker patterns:** Address-aware slug suggestions from `GET /api/public/directory/places/search` — preserve API contract
- **Attribute definitions:** Fetched per primary category from `GET /api/admin/directory-presence/attribute-definitions` — preserve
- **Two auth systems:** Customer JWT (claim flow) + Auth0 (platform session) — email is the join, unchanged
- **Dirty tree:** Unrelated modified files at review time — plan proceeds atop them

---

## 11. Acceptance Criteria (Aggregate)

1. Claim entry (`valid` state) renders as a catalog composition: real listing preview (logo-or-empty slot, hours, map, categories, attributes) + specification-table verification overlay
2. Claim success renders four package-rung cards as catalog surface specimens with verbatim unlock copy, tabular prices, dominant primary CTA — inside the preserved disclosure
3. Wizard SurfacePicker renders as settled catalog picker: gateway row + four rung specimens + Get Established ruled row
4. SeedMatchCard shows a real listing preview (logo-or-empty slot, map thumbnail, description/SNAP/attribute chips per §2.3 data decision) with claim-first CTA
5. All existing copy verbatim; added strings pass the §14 voice sweep and land in the added-copy register
6. `pnpm checkweb` + `pnpm test:banned-phrases` pass; Hallmark `sloplint --render` 0 FAIL per slice
7. 320px/390px/1440px validated per slice; non-default states rendered via the §6 fixture plan
8. Shared primitives extracted and reusable after Slice 4; each `vs-*.css` carries the Hallmark stamp header and a `theme.mjs log` entry

---

## 12. Gap Register (Codebase Audit — 2026-12-12)

This section documents discrepancies between the spec's assumptions and the actual codebase, requiring resolution before or during implementation.

### 12.1 API Contracts & Services

| Spec Assumption | Actual Codebase | Resolution |
|-----------------|-----------------|------------|
| `DirectoryClaimPublicService` has `getSlugPatterns` / `checkSlugAvailability` / `updateListing` | ✅ Confirmed in `apps/web/src/services/DirectoryClaimPublicService.ts` | No change needed |
| Claim slug patterns use `slugSingletonService.getAllSlugPatterns` with `place` surface | ✅ Confirmed in `apps/api/src/routes/directory-presence-public.ts:2265-2296` | No change needed |
| Claim slug check uses `slugSingletonService.checkPlaceSlugAvailability` | ✅ Confirmed in `apps/api/src/routes/directory-presence-public.ts:2298-2332` | No change needed |
| Claim listing update uses `PATCH /claim/:token/listing` | ✅ Confirmed in `apps/api/src/routes/directory-presence-public.ts:2102-2215` | No change needed |
| Claim logo upload uses `POST /claim/:token/logo` | ✅ Confirmed in `apps/api/src/routes/directory-presence-public.ts:2227-2257` | No change needed |
| Proof upload uses `POST /claim/:token/proof` | ✅ Confirmed in `apps/api/src/routes/directory-presence-public.ts:2029-2071` | No change needed |

### 12.2 Component Dependencies

| Spec Assumption | Actual Codebase | Resolution |
|-----------------|-----------------|------------|
| ClaimVerificationPanel uses `DirectoryCategorySelectorAdapter` | ✅ Confirmed in `ClaimVerificationPanel.tsx` | Adapter wraps `CategorySelectorMulti` — must be rewritten as SpecTable |
| ClaimVerificationPanel fetches attribute definitions per primary category | ✅ Confirmed — `getAttributeDefinitions(category)` call | Preserve API contract |
| ClaimSlugPicker uses address-aware slug patterns from `/slug-patterns` | ✅ Confirmed — radio list + custom entry with debounced check | Rewrite as UtilityInput, preserve behavior |
| DirectoryClaimListingEditor handles hours, logo, social, geocode | ✅ Confirmed — comprehensive editor | Not in Slice 2 scope (collapsed drawer) |
| TierUpgradeCard reads `DirectoryPresenceUpgradeService.getUpgradeOptions` | ✅ Confirmed — same endpoint as claim success uses | Shared copy source (`package-ladder.ts`) verified |

### 12.3 Shared Copy Source (package-ladder.ts)

| Spec Assumption | Actual Codebase | Resolution |
|-----------------|-----------------|------------|
| `FALLBACK_PACKAGE_RUNGS` has 4 tiers: discovery, storefront, omnichannel, professional | ✅ Confirmed — triad (V3.1 Entry Presence) retired in merchant-communication pivot D1 | Spec §5.1 CatalogCard must render these 4, not 3 |
| `PACKAGE_UNLOCK_COPY` keys match tierKeys exactly | ✅ Confirmed | Use directly |
| `CONNECT_GATE_COPY` has State A (claim moment) and State B (connected) | ✅ Confirmed — claim screen is always State A | Preserve |
| `GATEWAY_UPGRADE_SOLUTIONS` = Clover + Square POS | ✅ Confirmed | Preserve |
| `PACKAGE_ADDONS` = 10 add-ons | ✅ Confirmed | Preserve |
| `sortPackageRungs` puts `isPrimary` first | ✅ Confirmed | Preserve |

### 12.4 Backend Upgrade Options

| Spec Assumption | Actual Codebase | Resolution |
|-----------------|-----------------|------------|
| `buildTenantUpgradeOptions` returns gateway rungs for `directory_presence` | ✅ Confirmed in `DirectoryPresenceUpgradeOptionsService.ts:132-153` | No change |
| Gateway rungs = discovery, storefront, omnichannel, professional | ✅ Confirmed — `tier_key: { in: [...] }` query | Matches `FALLBACK_PACKAGE_RUNGS` |
| `GATEWAY_PACKAGE_RUNGS` maps tierKey → surfaceKey/surface/tagline/primary | ✅ Confirmed | Surface labels: google/platform/commerce/scale |
| `solutions` populated only for gateway | ✅ Confirmed | Preserve |

### 12.5 Missing from Spec (Must Add)

| Gap | Location | Required Action |
|-----|----------|-----------------|
| `DirectoryClaimListingEditor` not in Slice 2 file list | §9 File Summary | Add to modified files (collapsed drawer rewrite) |
| `CategorySelectorMulti` (wrapped by DirectoryCategorySelectorAdapter) | ClaimVerificationPanel | Must be rewritten as SpecTable component |
| `DirectoryCategorySelectorAdapter` merges `platform_categories` + `mkt_service_categories_list` | `DirectoryCategorySelectorAdapter.tsx` | Preserve vocab merge in SpecTable |
| Seed match in wizard uses `useSeedMatch` hook | `apps/web/src/lib/signup/useSeedMatch.ts` | Verify hook exists and API contract |
| `DirectoryCategorySelectorAdapter` allows `allowCreateNew` for operators | `DirectoryCategorySelectorAdapter.tsx:15-21` | Claim flow uses public vocab only — preserve `allowCreateNew={false}` default |
| ~~Hallmark reference theme file not found~~ | ✅ `references/themes/terrazzo.md` exists at the skill path | Resolved — audit error; theme file is present |
| `sloplint`/`capture`/`theme` script paths | ✅ All exist under `…/hallmark/scripts/` and have run for ~6 prior slices (`.hallmark/` evidence: public-chrome, home, directory, place-about, commerce, tenant, admin 5/5b, items 6) | Keep `sloplint --render` gates as written |

### 12.6 State Coverage Verification

| DirectoryClaimClient State | Handled in Spec §6 | Notes |
|---------------------------|-------------------|-------|
| `loading` | ✅ | RuledSurface skeleton |
| `invalid` | ✅ | Centered RuledSurface |
| `expired` | ✅ | Centered RuledSurface |
| `claimed` | ✅ | Centered RuledSurface |
| `rejected` | ✅ | Centered RuledSurface |
| `misaligned` | ✅ | Centered RuledSurface |
| `otp_sent` | ✅ | RuledSurface + PinInput spec row |
| `email_sent` | ✅ | RuledSurface + resend link |
| `pending_approval` | ✅ | RuledSurface + proof upload + slug/corrections |
| `valid` (unclaimed) | ✅ | **Full catalog composition** (primary target) |
| `success` | ✅ | **CatalogCard rungs (4) + SpecTable ladder** (Slice 3, inside disclosure) |

### 12.7 Multi-Category Shelf Placement (Actual Behavior — Not Proposed Design)

**Important:** The `MULTI_CATEGORY_SHELF_PLACEMENT_AND_CLAIM_CTA_SPEC.md` describes a *proposed design* with a "claim gate" where secondaries don't render pre-claim. **That is not the current behavior.**

**Current actual behavior:**
1. **Operator sets secondary categories on seeds** — Create Seed form (`new/page.tsx`) uses `DirectoryCategorySelectorAdapter` with `allowCreateNew={true}`. Secondary categories are intentionally cleared when loading from queue/campaign (lines 339, 437), then operator manually adds them before creating the seed.
2. **Claim workflow allows confirmation + modification** — `ClaimVerificationPanel` receives `summary.secondaryCategories` and lets the owner confirm/modify via the same adapter with `allowCreateNew={false}` (only existing vocab). `DirectoryClaimListingEditor` (collapsed drawer) also allows editing.
3. **Secondaries render on claim page** — `DirectoryClaimClient.tsx` valid state shows secondary category badges and shelf count line (lines 996-1007).

**Hallmark integration (corrected):**
- **SpecTable verification overlay:** Secondary categories shown as confirmable/modifiable rows (pre-populated from seed). Known labels get green dot; owner-typed unknown labels get amber clock (proposed → operator review). Owner can remove seeded secondaries, add new ones from vocab. Not "enabling" — they're already set by operator.
- **CatalogCard specimens (success screen):** Each card lists confirmed categories as spec lines: "Your shelves: {primary} · {secondary…}" (from claim verification confirmation).
- **SeedMatchCard (wizard):** Keep the verbatim "Claiming opens your upgrade paths:" + package rows. A "Claiming confirms your categories: {primary}, {secondary…}" line is a *proposed addition* — it needs `secondary_categories` in the places/search SELECT (not returned today; only `dps.category` primary comes back) plus §14 voice approval. Track as open decision §12.10 #12 — don't bake it into the verbatim contract.
- **Copy:** No "enabling" language — just "confirm the categories your listing appears on."

### 12.8 Verification Gates Adjustment

| Spec Gate | Status | Adjustment |
|-----------|--------|------------|
| Hallmark `sloplint --render` | ✅ Tools exist and prior slices ran them | Keep as written; add `pnpm test:banned-phrases` (§14) and the §6 state-fixture plan |
| `pnpm checkweb` | ✅ Standard | Keep |
| Vitest files | ✅ Standard | Keep |
| Copy findings as notes | ✅ `copy: verbatim` | Keep |
| Responsive 320/390/1440 | ✅ Standard | Keep |
| Wiring preservation | ✅ Standard | Keep |

### 12.9 File Path Corrections

| Spec Path | Actual Path | Correction |
|-----------|-------------|------------|
| `apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx` | ✅ Correct | — |
| `apps/web/src/app/directory/claim/[token]/ClaimVerificationPanel.tsx` | ✅ Correct | — |
| `apps/web/src/app/directory/claim/[token]/ClaimSlugPicker.tsx` | ✅ Correct | — |
| `apps/web/src/app/directory/claim/[token]/DirectoryClaimListingEditor.tsx` | ✅ Correct | Add to Slice 2 modified files |
| `apps/web/src/app/auth/signup/wizard/page.tsx` | ✅ Correct | — |
| `apps/web/src/components/signup/SurfacePicker.tsx` | ✅ Correct | — |
| `apps/web/src/components/signup/SeedMatchCard.tsx` | ✅ Correct | — |
| `apps/web/src/components/signup/TierRecap.tsx` | ✅ Correct | — |
| `apps/web/src/components/dashboard/TierUpgradeCard.tsx` | ✅ Correct | Adjacent surface for rollout |
| `apps/web/src/lib/package-ladder.ts` | ✅ Correct | Shared copy source |
| `apps/api/src/services/DirectoryPresenceUpgradeOptionsService.ts` | ✅ Correct | Backend source |
| `apps/api/src/routes/directory-presence-public.ts` | ✅ Correct | API endpoints |

### 12.10 Open Decisions

> **Decision walkthrough 2026-12-12:** items #11–15 below were walked interactively and resolved. Items #11/#12/#14/#15 resolved to the recommended option; added-copy strings approved (see #12 note + §14). Remaining open: #3 (PinInput implementation choice), #4–10 (preservation requirements, not decisions — verify at implementation).

1. ~~**Hallmark tooling availability**~~ — **Resolved:** `sloplint.mjs`, `capture.mjs`, `theme.mjs` all exist and prior slices ran them (`theme.mjs photos`/`log`, `capture.mjs`, `sloplint --render`). Gates stay as written.

2. ~~**Font loading**~~ — **Mostly resolved:** Syne + Onest already load via `vs-home-redesign.css` (`@import` Google Fonts) and `--vs-font-display`/`--vs-font-body`/`--vs-font-mono` are declared. Slice 1 verifies the claim/wizard surfaces actually resolve these tokens (vs. `--font-sans: Inter`/Geist in `layout.tsx`) rather than re-importing fonts.

3. **Mantine component migration:** Claim entry uses Mantine `PinInput`, `Checkbox`, `TextInput`, `Select`, `Badge`, `Alert`, `Card`, `Container`. These must be replaced with Hallmark primitives (HTML + CSS) while preserving accessibility. The `PinInput` for OTP is the most complex — consider keeping Mantine `PinInput` only for this if no Hallmark equivalent exists in Slice 2.

4. **DirectoryCategorySelectorAdapter → SpecTable:** The adapter merges two vocab sources and supports search/create. The SpecTable must preserve: primary select, multi-select secondary, search with remote+local merge, `allowCreateNew` flag (false for claim flow).

5. **ClaimSlugPicker custom entry:** The "type your own" flow with debounced availability check and explicit "Use this address" button must be preserved exactly in UtilityInput.

6. **Attribute toggle chips:** ClaimVerificationPanel renders attributes as clickable Badges with source badges. SpecTable must preserve: toggle on/off, source label (text-xs/text-neutral-500), custom attribute add-row.

7. **Logo upload in claim flow:** `DirectoryClaimListingEditor` uploads logo immediately on pick via `uploadClaimLogo`. This is a pre-claim capability — verify it works with token auth (no platform session).

8. **Geocode button:** `DirectoryClaimListingEditor` has "Get Coordinates" button calling `geocodeAddress`. Preserve in collapsed drawer.

9. **Hours editor:** Full per-day grid with timezone select. Preserve in collapsed drawer.

10. **Social links:** Dynamic add/remove rows. Preserve in collapsed drawer.

11. ~~**Mode-card disclosure (Slice 3)**~~ — **DECIDED (user, 2026-12-12):** keep the disclosure. Specimens render inside the existing "See what else is possible" toggle — connect-first State A preserved, no behavior change.

12. ~~**SeedMatchCard data scope**~~ — **DECIDED (user, 2026-12-12):** frontend-only. Preview consumes fields `places/search` already returns (`logoUrl`, `latitude`/`longitude` → map thumbnail, `description`, `snapEbtReported`, `attributes`, `category`); no endpoint SELECT extension, so no `business_hours`/`secondary_categories` and the "confirms your categories" line stays out of SeedMatchCard. **Added-copy strings approved in the same pass:** "Your shelves: {primary}, {secondary…}" (success rung cards — data available via `summary.secondaryCategories`), "included with {`TIER_DISPLAY_NAMES[…]`}" boundary lines, "known"/"review" status text-tags.

13. ~~**Claim-page photo slot**~~ — **DECIDED:** `logoUrl` when present, else the deliberate neutral empty state — no seed gallery exists to render.

14. ~~**Onest/Inter scope**~~ — **DECIDED:** claim + wizard adopt `--vs-font-body` (Onest, already loaded by `vs-home-redesign.css`) like the public-chrome slices; no per-surface font forks. `--vs-blue: #2563eb` already won the primary-blue reconciliation — don't reopen it.

15. ~~**Claim-verify inclusion**~~ — **DECIDED:** `/directory/claim-verify` (`VerifyClaimClient`) restyle folds into Slice 2 — same flow, small surface.

16. **`UnclaimedDirectoryBanner` (out of scope, decided):** the public-listing claim CTA that feeds this flow. Redesigns with the directory-entry surfaces in a later slice — record the boundary in the handoff.

17. **`/marketing/claim/[token]` (out of scope, decided):** a different claim flow (marketing-ops claim requests), not the seed-claim path. Named here to prevent scope confusion.

18. ~~**State fixtures (§6)**~~ — **DECIDED (user, 2026-12-12):** dev-only `?state=<name>` query override in `DirectoryClaimClient`, non-production guard (e.g., `process.env.NODE_ENV !== 'production'`), with a fixture summary so all 11 states are sloplint-renderable. Wired in Slice 2.

---

## 13. Updated File Summary (Post-Gap Check, Post-Review Patch)

### New Components (Slice 6 extraction targets — proof slices style via `vs-*.css` classes first, per prior-slice convention)
```
apps/web/src/components/hallmark/
├── CatalogCard.tsx          # Package-rung / surface specimen card
├── SpecTable.tsx            # Verification, feature comparison
├── RuledSurface.tsx         # Listing preview, seed match
├── UtilityInput.tsx         # Prominent search/URL input
├── TabularPrice.tsx         # Price display (JetBrains Mono)
├── SpecIndex.tsx            # Progress stepper
└── HardOffsetCard.tsx       # Elevated evidence card base
```

### Modified Files (Slice 2 — Claim Entry)
```
apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx
apps/web/src/app/directory/claim/[token]/ClaimVerificationPanel.tsx  → rewrite as SpecTable
apps/web/src/app/directory/claim/[token]/ClaimSlugPicker.tsx         → rewrite as UtilityInput
apps/web/src/app/directory/claim/[token]/DirectoryClaimListingEditor.tsx  → restyle collapsed drawer
apps/web/src/app/directory/claim-verify/VerifyClaimClient.tsx             → restyle (§12.10 #15)
```

### Modified Files (Slice 3 — Claim Success)
```
apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx  (success block only)
```

### Modified Files (Slice 4 — Wizard)
```
apps/web/src/app/auth/signup/wizard/page.tsx
apps/web/src/components/signup/SurfacePicker.tsx        → rewrite using CatalogCard, SpecTable
apps/web/src/components/signup/SeedMatchCard.tsx        → rewrite using RuledSurface, CatalogCard, SpecTable
apps/web/src/components/signup/TierRecap.tsx            → rewrite as spec recap row
```

### CSS/Token Updates (Slice 1 — gap-fill, not greenfield)
```
apps/web/src/app/vs-claim-redesign.css    # Slice 2/3 styles — Hallmark stamp header required
apps/web/src/app/vs-signup-redesign.css   # Slice 4 styles (or extend vs-home-redesign.css, where
                                          # vs-picker/vs-match/vs-recap already live)
apps/web/src/app/globals.css              # Gap-fill only — --vs-ink/--vs-blue/--vs-font-*
                                          # (Syne/Onest/JetBrains Mono) already declared in
                                          # vs-home-redesign.css; verify coverage for
                                          # claim/wizard surfaces, don't re-deal tokens
apps/web/tailwind.config.ts               # Terrazzo primitives (if needed)
```
---

## 14. Voice Guide Cleanup Sweep (Copy Audit — Report-Only Under `copy: verbatim`)

`copy: verbatim` locks every existing string, but this redesign **adds** visible copy ("Your shelves:", spec-label rows, free/paid boundary lines, empty-state text) and the pinned corpus itself carries post-pivot vocabulary drift. One sweep covers both, governed by `docs/MERCHANT_VOICE_GUIDE.md` and enforced mechanically by `pnpm test:banned-phrases`.

### 14.1 Hard gate (blocks merge)

- **`pnpm test:banned-phrases` must pass per slice.** `BANNED_PHRASES` (`apps/web/src/lib/copy/banned-phrases.ts`) covers `unlock*`, `onboarding`, `ecosystem`, `leverage`, `empower`, etc., and the test scans comments too — "a banned word in a comment is where the next piece of copy gets drafted from."
- **Scope is already binding:** `app/directory` (covers `app/directory/claim/*` and `app/directory/claim-verify/*`), `app/place` (the live claim route's page file), `components/signup`, and `lib/package-ladder.ts` are all inside `MARKETING_SCOPE` — every file this spec touches is lint-covered. Identifiers like `PACKAGE_UNLOCK_COPY` survive on word boundaries, but no "unlock" in strings, comments, or spec-line copy.
- **Every new string runs the guide's §8 checklist:** merchant vocabulary (§4 — "your storefront," "your register," "your shelves"; never "tenant," "provisioning," "omnichannel"), outcome-first phrasing (§5), concrete prices via `TIER_PRICING`/`PUBLIC_PRICING`, honest limits.
- **New strings are not grandfathered.** Each lands in an *added-copy register* in the slice handoff — string, surface, reason — for explicit approval. Verbatim protects existing copy; additions need the same rigor at write time, not a retrofit later.

### 14.2 Sweep inventory (existing pinned copy — flag, don't edit)

| Finding | Location | Voice issue | Disposition |
|---------|----------|-------------|-------------|
| "Choose a Presence Mode…" | claim success body (`DirectoryClaimClient`) | "Presence Mode" is retired Entry Presence vocabulary; the public ladder is Found→Nearby→Seen→Sales→Scale | Register for a copy-approval batch; stays verbatim this redesign |
| "Entry Presence" / "triad" | comments in `DirectoryClaimClient` (`ClaimUpgradeTeaser`), `package-ladder.ts`, service docs | Internal vocabulary drift — misleading but not merchant-facing | Optional comment hygiene during rewrite (comments aren't copy, but keep terms greppable) |
| "Claiming opens your upgrade paths:" | `SeedMatchCard` | Slightly SaaS-ish ("upgrade paths") but coherent and accurate | Keep verbatim; revisit in the copy-approval batch |
| "·"-joined meta strings | `TierRecap` termsLine ("14-day free trial · no card required · ends as Get Found"), shelf-count line, `{category} · {city}, {state}` header | Floor 10 vs verbatim — existing strings win | Keep verbatim; **do not propagate `·` into any new strings** |
| "unlocks with {tier}" | §2.1/§5.3 proposed boundary lines (pre-patch) | `unlock*` is §16.2-banned | Write "included with {`TIER_DISPLAY_NAMES[…]`}" instead |
| "Your shelves: {primary}, {secondary…}" | proposed addition (success rung cards, §5.1) | New copy — comma-joined, sentence case, confirming-not-enabling | Approve via added-copy register |
| Spec/section labels | new `surfaceKey` labels, SpecIndex, SpecTable headers | Guide §4 + Floor 9 | All new labels sentence case; spec labels lowercase mono, untracked |
| "Claim Link Not Found" / state headings | non-default state blocks | Check sentence case + guide §6 (error = what happened + what to do) | Verify against pinned copy; report drift as notes |

### 14.3 Deliverable

Each slice handoff appends a **Voice sweep** block:

1. `pnpm test:banned-phrases` result (must be green).
2. **Added-copy register** — every new visible string, its surface, and approval status.
3. **Pinned-copy drift notes** — verbatim strings that conflict with the guide (the §14.2 table, extended as found). These ship unchanged; they queue for the next copy-approval batch. Nothing in §14.2 is edited without explicit user approval — the sweep produces the list, the user decides.
