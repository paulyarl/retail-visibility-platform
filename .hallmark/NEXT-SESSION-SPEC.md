# Session Spec — Slice 5 structural completion (admin console)

**Mission**: complete the admin console slice (slice 5 of the Hallmark platform
redesign). The surgical pass is done; the structural core remains. Invoke the
`hallmark-platform-redesign` skill first. Theme: Terrazzo app-scope, platform
colors. Copy verbatim except sloplint-named wording.

## Starting state (verify with git log before trusting)

- On staging: `e0ab358dc` surgical pass — admin tenants index emoji-free,
  keyboard-accessible rows, mono IDs, 0 FAIL sloplint. `b95a12177` slice-4
  dashboard skeleton fix (the pattern to copy for loading states).
- Before-captures banked: `.hallmark/staging-verify/stg-settings-admin-{tenants,users,jobs}-desktop.png`
- Handoff details: `.hallmark/SLICE5-HANDOFF.md`

## Work items in priority order

1. **Dense table conversion** — `apps/web/src/app/(platform)/settings/admin/tenants/page.tsx`
   (499 lines). Currently a card list; spec: tables before cards. Columns: name,
   mono ID, tier, effective subscription status, location status, org, created.
   PRESERVE: all filter wiring, pagination, `getEffectiveSubscriptionStatus` /
   `getSubscriptionTier` inheritance logic — load-bearing, org subscription
   inheritance is subtle (see comments in file).
2. **Detail drawer pattern** — row click currently `window.location.href` to
   `/tenants?id=X` (full reload). Build the drawer pattern; style reference
   already in inventory: `/settings/admin/crm/inquiries/[inquiryId]`.
   Keep keyboard access added in the surgical pass.
3. **Skeleton rows** instead of Spinner — copy the slice-4 pattern
   (`animate-pulse motion-reduce:animate-none` on ruled bars, never fake zeros).
4. **URL-backed filters** — searchParams, currently useState-only.
5. **users/jobs index sweep** — same emoji/badge/density treatment; before
   captures exist. Then the slice is complete per spec: one operational index
   (tenants) + detail drawer pattern, with users/jobs as the rollout proof.

## Verification infrastructure (hard-won, do not rediscover)

- `node .hallmark/capture-staging.mjs <baseUrl> <comma-routes>` — signed-in
  captures. ALWAYS prefix env: `MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'
  CHROME_PATH='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'`
  (Git Bash mangles leading `/x/` args into drive letters; script also reverse-
  mangling internally now, belt+suspenders).
- Session cookie: paste ONLY the `__session` value (5-segment JWE, no quotes,
  no name prefix) into `.hallmark/prd-session-cookie.txt`. Expires ~daily —
  symptom of expiry: every route 200s to auth0 login page. DevTools →
  Application → Cookies on visibleshelf.store. NEVER paste the whole cookie jar
  or any password.
- `capture-phone.mjs` = 390px variant. Both validate against production
  (visibleshelf.store) with user `yarlmoment@gmail.com` (PLATFORM_ADMIN).
- Gates per slice: sloplint `--scope app` 0 FAIL (REFLEX waived only with
  reason), `pnpm checkweb` exit 0, desktop+phone captures, wiring/copy intact.
- Palette-token WARNs (74) are deferred to rollout slice — waive, don't fix.

## Adjacent open threads (not slice 5, don't expand scope)

- Dashboard hydration slowness: 6+ parallel client queries, panels spin ~9s on
  cold staging. `dashboard-consolidated` endpoint exists; adoption is partial.
- Tenant CRM pages + onboarding wizard are the remaining un-redesigned tenant
  surfaces (post-slice-5 candidates).
- Inquiry activity-history cross-contamination risk: tenant detail page filters
  loosely on `inquiry_created`; should key on metadata.inquiry_id at volume.
