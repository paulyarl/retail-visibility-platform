# Hallmark handoff — Organization dashboard (org workbench)

**Surface:** `/settings/organization` · Group 2 tenant-facing · app scope · genre modern-minimal · Terrazzo platform tokens (`--vs-t-*`)
**Agency dependency:** `AGENCY_ENGAGEMENT_SPEC.md` — Partner Portal = this dashboard (roster→clients, propagation→bulk ops). All primitives are org-workbench generic, nothing chain-specific.

## Score

- **Before:** 42 FAIL · 3 reflex (74×32) · 40 warns — `apps/web/src/app/(platform)/settings/organization` + `components/organization/`
- **After:** **0 FAIL · 3 reflex (waived) · 35 warns** (74 palette-in-Tailwind, waived — tokens live in CSS vars)
- **Kept:** 89/89 handlers, 31/31 links, 1/1 field — verified by source audit against `.hallmark/before.json` and live render

## What changed

**New system:** `apps/web/src/app/vs-org-redesign.css` (scope `.vs-org-dashboard`) — ruled panels, spec strips, roster table, chips, meter, page buttons, focus-visible rings, reduced-motion clamp. Token fixes landed in `vs-tenant-redesign.css` (`--vs-t-row-hover` self-reference, `--vs-t-radius`, `--vs-t-font-mono` were used-but-undefined).

**Signature:** `OrgLocationTable` is now a real `<table>` (Location / SKUs / Pool share / Mix / actions) — the same object the partner portal calls "clients". Hero chip, tabular figures, 96px pool-share meter, kept pagination + all 3 row actions.

**Spec strips:** `OrgHeroLocationBanner` (was amber gradient banner) and `OrgKpiGrid` (was 4 icon-tile KpiCards) are now `.vs-org-strip` cells — labels + figures + status chips, no hero imagery.

**URL state:** `?tab=` now drives and records the active tab (`handleTabChange` in `OrganizationDashboard`, all `onNavigate`/`onTabChange` wired through it). Verified live: `?tab=locations` loads the table; clicking Team writes `?tab=team`.

**Swept everywhere:** framer-motion wrappers (22 files), `uppercase tracking-*` labels, `transition-all`, decorative colored dots, pastel icon chips → neutral bordered tiles, gradients (banner, FAB, buttons, plan header, avatar) → flat / one action blue, emoji status → lucide icons + text chips, `rounded-2xl` → `rounded-lg`, indigo/violet/rose action surfaces → action blue, em-dashes/`...`/`unlock` buzzword → merchant-voice copy.

## Merchant-voice copy deltas (verbatim lock exception, user-requested)

| Where | Was | Now |
|---|---|---|
| KpiGrid subscription fallback | `UNKNOWN` | `No plan` |
| BillingCard badge | `UNKNOWN` when status unset | badge hidden when unset |
| PropCard action | `Configure →` | `Configure` |
| LockedTab | `to unlock this feature` | `to use this feature` |
| CapabilityRollup | `{name} — All Capabilities` | `All capabilities ({name})` |
| PropagationPanel | `products skipped — {n}` | `products skipped: {n}` |
| Roster header col | `% of total pool` (per row) | `Pool share` (col head) |
| Modal | `Syncing...` | `Syncing…` (true ellipsis) |
| UsageGauges | `You've/You're` | typographic `’` |

## Iteration-pass fixes (post-first-render)

- `class*="bg-*-50"` substring selectors were blanking `bg-*-500` data fills (product-mix bar rendered invisible) → whole-token `class~=` matching. Verified computed style: `rgb(250,250,250)` → `oklch(0.623 0.214 259.815)`.
- `bg-rose-500`/`bg-orange-*` converged to action blue via token selectors (substring would have caught `-50` chips).
- Employee-distribution bar and selection-card `key` restored after motion-strip.

## Files

- **Created:** `apps/web/src/app/vs-org-redesign.css`
- **Edited:** `globals.css` (import), `vs-tenant-redesign.css` (3 token fixes), `OrganizationDashboard.tsx` (scope class, `?tab=` state, gradient→filled), 33 org components, `settings/organization/commerce/page.tsx`
- **Deleted:** none
- **Captures:** `.hallmark/org-after/` (14 shots, 1440×900 + 390×844 × 7 tabs); probes `probe-mix.mjs`, `probe-tab.mjs`; lint `final-sloplint-org.txt`; records `before.json`/`after-org.json`

## Known keeps / next slice

- `AnimatePresence` remains in `OrgCapabilityRollup` (presence-only, not layout animation).
- `--vs-t-*` palette still Tailwind-palette in markup (warn-74 waived — tokens are CSS vars).
- Next: reuse `.vs-org-*` primitives for `/partner` portal variant; add certification tab; commerce page is thin (single config card) — could pull per-location commerce status into a roster column later.
