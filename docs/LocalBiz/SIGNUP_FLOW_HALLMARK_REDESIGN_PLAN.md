# Signup Flow — Hallmark Redesign Plan

Status: proposed · 2026-12-10
Workflow: `hallmark` redesign (full depth), adapted by `hallmark-platform-redesign`
Direction: **Terrazzo (off-white)**, platform-adapted — documented platform colors win over the theme palette (see `.devin/skills/hallmark-platform-redesign/PLATFORM_REDESIGN_SPEC.md`)
Copy: **lock lifted for this flow only** — every changed line is listed in §8 (before/after)

## 0. Decisions locked in review

1. **Deck replaced by a conditional one-screen picker.** `?tier=`/`?lane=` entrants land directly on the form with a tier recap; everyone else sees one screen: free-claim gateway row → Entry Presence triad (three peer modes) → growth ladder. The 8-slide deck is removed; its claims already live on `/` and `/features`.
2. **Full flow end-to-end** — entry redirects, wizard, claim→wizard lane, onboarding continuity, markup-to-tokens.
3. **Seed-aware, claim-first.** A confident seed match replaces the tier picker with a claim card (primary action: claim the listing at `/place/{slug}`) plus the Entry Presence triad as the "what claiming unlocks" preview. No parallel-signup path on a confident match — avoids duplicate tenants. "Not my business" dismisses to the generic picker.
4. **Form gains a City field** — powers the seed lookup (seeds are city-scoped per market batch) and feeds Phase-2 address data.
5. **Claim flow is a wizard trigger source** (`lanes.directory_claim`) — claim-success CTAs for no-session owners point at `/auth/signup/wizard?lane=directory_claim&tier=<mode>` instead of `/auth/login`.
6. **Claim approval gets a minimum-verification gate** — the tooling (proof attachments, verification worksheet, bound-contact OTP, inbox proof) exists but approve currently requires nothing beyond `status='pending'`.

## 1. Current flow (as built)

```
CTA entry (23 files)  ?tier=<id> | ?lane=<id> | ?ref / UTM
        │
/signup ──client redirect──▶ /auth/signup ──client redirect──▶ /auth/signup/wizard
/register ──client redirect──▶ /auth/signup          (4 URLs, 3 spinner flashes)
        │
wizard: steps 1–8 = benefit deck (~520 words) · step 9 = data form
        │  step 9 modes: loading / review-form (returning user w/ tenant) / new-user form
        ▼
/auth/login?screen_hint=signup&returnTo=/onboarding   (Auth0 hosted)
        ▼
/auth/callback → /onboarding (phase-1: re-asks the same fields, different business-type vocab)
        ▼
/t/[tenantId]/onboarding (phase-2 OnboardingWizard)
        └─ lane exit (clover_market → integrations?clover=installed; directory_claim → dashboard, unwired)

Parallel claim surface (unaware of the wizard):
/place/{slug} → /c/{shortCode}|/place/claim/{token}|#claim-inquiry
        → /directory/claim/{token} → customer auth → accept (promotes customer → users row + user_tenants OWNER)
        → success screen: triad preview; no-session CTAs → /auth/login?returnTo=…
```

## 2. Findings this plan settles

| # | Finding | Settled by |
|---|---|---|
| S1 | Four URLs of client-side spinner for one destination | Slice 1 |
| S2 | 8 marketing slides inside the conversion flow | Slice 2 |
| S3 | Tier asked twice (CTA param → deck → dropdown) | Slice 2 |
| S4 | Free tier's real entry is claim, not signup | Slices 2+3 |
| S5 | Review form duplicates ~180 lines, copy drifted | Slice 2 |
| S6 | Dead "Welcome aboard" step (unreachable) | Slice 2 |
| S7 | Same data collected twice (wizard + /onboarding) | Slices 2+6 |
| S8 | Mid-flow visual discontinuity (onboarding not covered by overlay) | Slice 6 |
| S9 | Fragile attribute-selector overrides in vs-home-redesign.css | Slice 7 |
| S10 | 9-dot stepper + ★ glyph, 28px targets | Slice 2 |
| S11 | Wizard not seed-aware (S3/S4 combined) | Slice 3 |
| S12 | Claim→wizard lane defined but unwired | Slice 4 |
| S13 | `/api/auth/onboarding` returns `tenant:null` for existing-tenant users → drops to `/tenants` | Slice 4 |
| S14 | `approveClaimRequest` has no minimum-evidence gate | Slice 5 |

## 3. Slice 1 — Entry redirects (server-side)

Four client-redirect pages become server components using `redirect()` with `searchParams` forwarded:

| Route | Redirects to |
|---|---|
| `/signup` | `/auth/signup/wizard` + search |
| `/auth/signup` | `/auth/signup/wizard` + search |
| `/register` | `/auth/signup/wizard` + search (currently drops search — fixed) |
| `/login` | `/auth/login` + search (preserves `returnTo`) |

Kills three spinner flashes, the no-JS dead end, and three divergent "Redirecting to…" strings. Pages drop `"use client"` entirely.

## 4. Slice 2 — Wizard restructure

`apps/web/src/app/auth/signup/wizard/page.tsx` rewritten into two phases on one page:

- **Phase A — surface picker** (rendered only when no `?tier=`/`?lane=`):
  - **Gateway row** — "Claim your free listing" → starts the form in free mode (the business-name field is the lookup input — see Slice 3).
  - **Triad** — three peer mode cards (Storefront `$39`/primary, Nearby `$29`, Storefront+ `$59`), copy from `FALLBACK_PRESENCE_MODES` + `MODE_UNLOCK_COPY` (`lib/presence-modes.ts`) — the same source the claim screen and `TierUpgradeCard` read.
  - **Growth ladder** — compact secondary rows for Commitment/E-commerce/Omnichannel/Enterprise using `TIER_DISPLAY_NAMES` + `TIER_PRICING`.
  - Selecting any option sets `preferredTier` and advances to Phase B.
- **Phase B — form** (`Claim your store & bring your shelves online` — copy kept):
  - Recap card of the picked tier ("change" returns to Phase A); recap only when a pick exists.
  - Fields: first/last name, business name, **city** (new), business type, locations, email (prefilled from `?email=` when present — claim handoff), phone.
  - `businessTypes` → shared constant `lib/onboarding/business-types.ts` (the wizard's six values win: retail/grocery/convenience/restaurant/pharmacy/other — platform is retail-scoped); `/onboarding` switches to it in Slice 6.
  - Tier `<select>` removed — the picker's selection IS `preferredTier`; recap "change" is the only path back.
  - Submit → `savePhase1` (same keys + `city`, `seedRef`) → `/auth/login?screen_hint=signup&returnTo=/onboarding&login_hint=<email>` (verify SDK passthrough; harmless if dropped).
  - Review-form branch (`showReviewForm`) folds into the same markup — one form, different submit path.
- Deleted: 8-slide deck (`benefitSteps`), 9-dot stepper + ★, "Skip to Signup", dead success block, duplicated form.
- Progress: two-stage spec index ("1 · Choose your surface — 2 · Your details") rendered only when Phase A is shown.
- Keeps: field names/ids, `savePhase1` payload keys, UTM capture, lane parse + `RESERVED_PARAMS`, existing-user check (now keyed to the form phase), `updateTenant` call shape, `laneExit`, all 23 entry hrefs.
- Orphaned assets: 17 PNGs in `public/images/wizard/` remain on disk (no deletion); note for later cleanup.

## 5. Slice 3 — Seed awareness (Direction A)

New hook `lib/signup/useSeedMatch.ts` + `components/signup/SeedMatchCard.tsx`:

- **Lookup** — debounce `businessName` ≥3 chars → `GET /api/public/directory/places/search?q=<name>&city=<city>&perPage=5`. Public endpoint, no auth; returns only unclaimed seeds (`listing_origin='directory_seed'` flips to `'claimed'` on claim — claimed listings drop out automatically).
- **Confidence** — client-side rank: normalized-name equality > name-contains + city equality > tsvector hit. Top candidate above threshold wins; below threshold → no card.
- **Match card** (claim-first): business name, address, city/state, "Listed from public information — unclaimed" line, primary CTA **"Claim your free listing"** → `/place/{slug}` (the seed page resolves `/c/{shortCode}` vs `#claim-inquiry` itself — no API change required). Triad preview below as what claiming unlocks. "Not my business" dismiss → generic picker.
- **Expectation copy**: one line on the card — "We'll verify it's your business — usually a quick call or a document." (matches Slice 5).
- **State**: `phase1.seedRef = { slug, listingId, businessName }` + `lane: { id: 'directory_claim' }` on claim-path continue; `Phase1Data` gains `city?: string` and `seedRef?`. If they complete signup instead, onboarding re-surfaces "you still have an unclaimed listing".
- Optional (v1.1): add `claimShortCode`/`status` to the search payload to deep-link `/c/{code}` directly — flagged, not required.

## 6. Slice 4 — Claim → wizard lane (Direction B)

`app/directory/claim/[token]/DirectoryClaimClient.tsx` (~lines 755–776):

- `!hasPlatformSession`: mode CTAs (`upgradePath`, `solutionHref`, connect CTA) → `/auth/signup/wizard?lane=directory_claim&tier=<mode>&email=<customer.email>`. Dashboard CTA keeps `/auth/login?returnTo=…` (a no-session owner may legitimately hold Auth0 or credentials login — `/auth/signin`).
- `hasPlatformSession` paths unchanged.
- `lib/onboarding/lanes.ts`: `directory_claim.exit` → `/t/${id}/settings/subscription/upgrade?src=claim_wizard` (lands on the live upgrade-options surface carrying the mode context), comment updated.
- **Existing-tenant fix**: `apps/api/src/routes/onboarding.ts` — when `user_tenants` already exists, return that tenant's `{id, name}` in the response (additive; today returns `tenant:null` and the page falls to `/tenants`). `app/(platform)/onboarding/page.tsx` — after `completeOnboarding`, when `result.tenant` is null resolve `user.tenants[0]` → `postTenantDest(id)`.
- Identity join is **email-based**: `?email=` prefills the wizard's email field; copy on the claim CTA says "use the email you claimed with".

## 7. Slice 5 — Claim minimum-verification gate

Today's approve path requires only `status='pending'`. Tooling exists (`directory_claim_attachments`, `verification_method` worksheet, bound-email OTP, inbox proof); nothing is required.

**Guard in `DirectoryClaimService.approveClaimRequest`** (before token consume):

Approve refuses (`verification_required`) unless at least one holds:
1. `verification_method` set — operator saved the worksheet (phone call to the listed number, email to bound/domain address, document review, in-person, website check, other-with-notes), OR
2. ≥1 row in `directory_claim_attachments` for the request, OR
3. Bound-contact match — `LOWER(dcr.customer_email) = LOWER(dct.bound_email)` when a bound email exists (equivalent to the OTP proof without OTP configured).

**Bound-token OTP path is unchanged** — OTP to the bound contact is already self-verifying (`control` class); the gate applies only to the operator-approval path, which had no floor. This matches `CLAIM_VERIFICATION_SIGNALS_SPEC.md`'s spirit (signal classes) without making evidence a universal claim blocker: the owner can always satisfy it (a call, a photo, a document).

**Admin UX** (`presence-seeds/page.tsx` pending-claims panel): surface the `verification_required` error inline — "Record a verification method or review a proof file before approving" — the Verify modal and attachment list already sit beside the button.

**Operator-present claims (relaxed protocol).** The worksheet's `verification_method` enum already carries `in_person` and `phone` — an operator live with the owner *is* the evidence, so operator presence satisfies the gate with no bypass. Two sub-cases:

- *Owner clicks through while the operator guides* — no new code; worksheet satisfies the gate.
- *Operator files on the owner's behalf* — new admin action `POST /presence-seeds/:id/claim-requests` (body: `method`, `notes`, claimant `customer_email`) that creates the pending request with the worksheet pre-satisfied, skipping the migration-358 inbox round-trip (the operator's live verification is the stronger proof). **The floor stays at identity binding**: the owner still authenticates before the `user_tenants` OWNER row is written — approval consumes the token and flips the seed only; no claim is ever bound to a principal who never logged in. The claimant then completes the claim from the emailed/pending link, or the operator approves once they see the owner signed in — either way the bind requires a real session.

**v1.1 candidates (flagged, not in this slice):** `domain_email` auto-signal (claimant domain == seed website domain → auto-satisfy + `verified` stamp); claimant phone == `bound_phone` match; SMS OTP (spec keeps SMS manual).

## 8. Copy changes (before → after)

| Surface | Before | After | Reason |
|---|---|---|---|
| Wizard steps 1–8 | 8 benefit slides (~520 words) | One picker screen | deck removed; pitch lives on `/`/`/features` |
| Deck nav | "Skip to Signup" | — (removed) | user is already in signup |
| Slide title | "Discovery — Get Found on Google" | triad card "Nearby — Put your products on Google" | `TIER_DISPLAY_NAMES` + `ENTRY_PRESENCE_MODES` tagline |
| Slide title | "Storefront — Own Your Digital Presence" (presence) | triad card "Storefront — Sell with deposit checkout" (primary) | display name + tagline |
| Slide title | "Storefront Checkout — In-Store Pickup & Direct Orders" (ecommerce) | ladder row "E-commerce" | display name; no Storefront-name collision |
| (none) | `storefront` tier had no slide | triad card "Storefront+ — Showcase your full catalog" | the skipped tier |
| Tier block heading ×2 | "Which tier fits your goals?" / "…store goals?" | "Pick the surface that fits" | unify + mirrors triad header |
| Select label | `Directory Presence (Free)` literal | `${TIER_DISPLAY_NAMES.directory_presence} — Free` | contract constant |
| Enterprise highlight | "Multi-location network • Centralized inventory • Enterprise analytics" | comma-separated or 3-line list | Floor 63 (middle-dot meta string) |
| Stepper | "Step X of 9" + 9 dots + ★ | "1 · Choose your surface — 2 · Your details" | spec-index chrome |
| Success step | "Welcome aboard." | — (dead code removed) | unreachable |
| Match card (new) | — | "We found a listing that may be yours" / "Claim your free listing" / "Not my business" / verification-expectation line | seed awareness |
| Claim CTA (no session) | `/auth/login` dead end | wizard link + "use the email you claimed with" | lane trigger |
| Onboarding business types | emoji-icon buttons (🏪🍽️🔧🛒📦), different vocab | shared list, no emoji | Floor 47a + S7 |
| Redirect pages | 3 spinner strings | — (server redirects) | S1 |

Form heading "Claim your store & bring your shelves online" and subline kept as-is — already good Hallmark copy.

## 9. Files

**Edit:**
- `apps/web/src/app/signup/page.tsx`, `app/auth/signup/page.tsx`, `app/register/page.tsx`, `app/login/page.tsx` — server redirects
- `apps/web/src/app/auth/signup/wizard/page.tsx` — restructure (deck out, picker+form)
- `apps/web/src/app/directory/claim/[token]/DirectoryClaimClient.tsx` — lane CTAs
- `apps/web/src/lib/onboarding/lanes.ts` — `directory_claim` exit + comment
- `apps/web/src/services/OnboardingStateService.ts` — `Phase1Data` +`city`, +`seedRef`
- `apps/web/src/app/(platform)/onboarding/page.tsx` — shared business types, no emoji, existing-tenant routing
- `apps/web/src/components/onboarding/OnboardingWizard.tsx` — app-scope token pass
- `apps/api/src/routes/onboarding.ts` — return existing tenant
- `apps/api/src/services/DirectoryClaimService.ts` — approve-time verification guard + operator-filed request path
- `apps/api/src/routes/directory-presence-admin.ts` — `POST /presence-seeds/:id/claim-requests` (operator-filed request)
- `apps/web/src/app/(platform)/settings/admin/directory/presence-seeds/page.tsx` — surface `verification_required` + "file on behalf" action
- `apps/web/src/app/vs-home-redesign.css` — retire `.vs-signup-wizard` overrides as markup migrates

**Create:**
- `apps/web/src/lib/onboarding/business-types.ts` — canonical list
- `apps/web/src/lib/signup/useSeedMatch.ts` — debounced lookup + confidence rank
- `apps/web/src/components/signup/SurfacePicker.tsx`, `SeedMatchCard.tsx`, `TierRecap.tsx`

**Delete:** none (17 orphaned `public/images/wizard/*.png` remain; flag for cleanup later)

## 10. Wiring preservation contract

Must not change: every form field `name`/`id`/`type`, `savePhase1`/`getPhase1` key shapes (additive `city`/`seedRef` only), UTM capture + attribution payload, lane parse + `RESERVED_PARAMS`, `?tier=`/`?lane=`/`?ref=` params on all 23 entry hrefs, the Auth0 handoff URL shape (`screen_hint=signup`, `returnTo=/onboarding`; `login_hint` appended additively), `updateTenant` payload shape, `laneExit`, claim-token/OTP/verification APIs, rate limits, ALTCHA.

## 11. Verification

- `pnpm checkweb` + `pnpm checkapi` (API touches: onboarding.ts, DirectoryClaimService.ts)
- `cd apps/web && npx vitest run` — no tests cover these pages; FeaturesShowcase.test pins triad labels — we reuse `presence-modes.ts` copy so no drift
- Hallmark `sloplint --render --url` on `/auth/signup/wizard` in each state: bare, `?tier=presence`, `?lane=clover_market`, seed-match (needs a seeded DB — stage on stg if local lacks seeds)
- Manual paths: `/signup` chain; claim-success → wizard lane → onboarding → upgrade exit; approve-claim guard (reject without evidence, pass with worksheet or attachment); existing-tenant onboarding destination
- Compare record `.hallmark/compare.html`; every kept-item FAIL restored or stamped

## 12. Risks / notes

- `login_hint` passthrough on the Auth0 SDK `/auth/login` route — verify; harmless if the param is dropped.
- Email is the identity join for claim→signup; a different signup email orphans the claimed tenant — prefill + the "use the email you claimed with" line mitigate, not eliminate.
- Seed lookup covers published/invited seeds only; a name collision on an already-claimed tenant simply doesn't match (correct — can't claim what's claimed).
- Two auth systems remain untouched: `/auth/signin` (NextAuth credentials — the claim-promoted owner path) and `/auth/login` (Auth0). Email is the join between them.
- Dirty tree at review time: `features/page.tsx`, `PlaceAboutClient.tsx`, `why-visibleshelf/page.tsx`, `NARRATIVE_COPY_APPROVAL_MATRIX.md` modified — unrelated; plan proceeds atop them.
