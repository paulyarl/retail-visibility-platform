# Slice 5 — Admin console — completed state

## Completed structural core
- `settings/admin/tenants/page.tsx` converted from tenant cards to a dense
  records table: name, mono ID, subscription tier, effective subscription
  status, location status, organization, created, and a row-detail action.
- Added `TenantDetailDrawer`: right-side `role="dialog"` panel with backdrop,
  focus transfer, focus trap, Escape close, body scroll lock, tenant facts,
  inherited-status explanation, and the six tenant action links.
- Table loading is now ruled skeleton rows (`animate-pulse
  motion-reduce:animate-none`); loading counts are skeletons rather than fake
  zeroes.
- Filters and pagination are URL-backed (`q`, `organization`, `subscription`,
  `tier`, `location`, `page`). Search input is debounced before
  `router.replace`, avoiding one authenticated navigation per keystroke.
- Mobile filter layout is two-up; the table remains horizontally scrollable
  inside its own container.
- Users rollout proof: skeleton stats/table rows, no loading-time `0 of 0` or
  zero-valued filter counts, compact two-up mobile metric cards, sentence-case
  untracked table headers, solid blue identity surface, focus-visible controls,
  scoped transitions.
- Jobs rollout proof: skeleton metrics/table rows, compact copy-safe meta
  separators, focus-visible controls, and Mantine badges forced away from the
  library's uppercase transform.

## Preserved wiring and copy
- Tenant data still comes from `platformHomeService.getTenants()`; Refresh
  reuses the same loader.
- `getEffectiveSubscriptionStatus` / `getSubscriptionTier` organization
  inheritance logic is unchanged.
- Existing filter semantics, pagination size, tenant action destinations,
  modal/action wiring on users/jobs, and operational copy are preserved.
- The only intentional wording change remains the sloplint-required punctuation
  cleanup in jobs copy from the prior pass.
- Palette-token WARN 74 remains deferred to the rollout slice per spec.

## Verification evidence
- `pnpm checkweb` — exit 0.
- Static sloplint command:
  `node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs <three admin pages> --genre modern-minimal --scope app`
  result banked in `.hallmark/slice5-sloplint-after-final.json`:
  0 FAIL, 0 REFLEX, 2 deferred WARN 74 palette-token findings.
- Rendered interaction verification: `.hallmark/verify-slice5.mjs` against
  `http://localhost:3000` passed with no page errors. Checks covered:
  - tenants loaded with 20 visible rows / 74 total;
  - typing `super` produced URL `?q=super` and 3 filtered rows;
  - drawer opened with tenant title, focus inside the dialog, six action links,
    and Escape close;
  - phone table overflow is contained to the table scroller;
  - users loaded 10 rows and no fake `0 of 0 users` state;
  - jobs loaded 53 rows and sampled badges compute `text-transform: none`.
- Captures banked in `.hallmark/staging-verify/`:
  - `slice5-tenants-desktop.png`
  - `slice5-tenants-url-filter-desktop.png`
  - `slice5-tenant-drawer-desktop.png`
  - `slice5-tenants-phone.png`
  - `slice5-tenant-drawer-phone.png`
  - `slice5-users-desktop.png` / `slice5-users-phone.png`
  - `slice5-jobs-desktop.png` / `slice5-jobs-phone.png`

## Remaining notes / out of scope
- Captures expose pre-existing platform-shell mobile crowding in the tenant
  switcher/breadcrumb area; not caused by this slice and not expanded into.
- Users/jobs are rollout-proof sweeps, not full operational redesigns.
- Dashboard hydration slowness, tenant CRM/onboarding redesign, and inquiry
  activity-history metadata filtering remain adjacent open threads.
