# Slice 5 — Admin console — state at handoff

## Done (commit e0ab358dc, on staging)
- Admin tenants index surgical pass: emoji stripped from all status/tier/filter
  badges and labels, ID values mono, rows keyboard-accessible (role=link, tabIndex,
  Enter), focus-visible ring, transition-all scoped. sloplint: 0 FAIL.
  REFLEX (:active/:disabled) waived — Mantine Buttons carry library states;
  WARN 74 palette deferred to rollout slice per spec.

## Before-captures banked
- .hallmark/staging-verify/stg-settings-admin-{tenants,users,jobs}-desktop.png

## Remaining structural work (the actual slice core)
1. Dense table conversion — tenants index is a card list; spec requires
   "tables before cards for records". Columns: name, mono ID, tier, effective
   subscription status, location status, org, created. Preserve all filter
   wiring, pagination, inheritance logic (getEffectiveSubscriptionStatus /
   getSubscriptionTier are load-bearing).
2. Detail drawer pattern — row click currently does window.location.href to
   /tenants?id=X (full reload). Spec wants a detail drawer pattern; the CRM
   inquiry detail page (/settings/admin/crm/inquiries/[inquiryId]) is the
   style reference already in inventory.
3. URL-backed filter state — filters currently useState-only, lost on refresh.
4. Skeleton rows instead of Spinner (same fake-loading class as slice 4 fix).
5. users/jobs indexes — same emoji/badge sweep likely needed; check before
   captures for evidence.
6. Admin shell: evaluate whether admin pages should adopt the vs-tenant-shell
   rail treatment or keep platform chrome — spec says project's own shell
   unless explicitly approved.

## Verification infra notes
- capture-staging.mjs now reverses MSYS drive-letter mangling internally;
  still pass MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' for safety.
- Session cookie: .hallmark/prd-session-cookie.txt — paste ONLY the __session
  value (5-segment JWE), never the whole cookie jar. Expires ~daily.
- capture-phone.mjs = 390px variant.
