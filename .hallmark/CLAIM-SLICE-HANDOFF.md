# Claim workflow — Hallmark/Terrazzo redesign — completed state

Spec: `docs/LocalBiz/CLAIM_WORKFLOW_HALLMARK_REDESIGN_SPEC.md` (decisions #11–15, #18 closed 2026-12-12 via interactive walkthrough).

## Shipped

- **`apps/web/src/app/vs-claim-redesign.css`** (new, ~580 lines) — stamped Terrazzo sheet for the whole claim flow. Own `:root` token block (warn/err/teal/shelf channels); no color literals outside tokens. Imported from `globals.css` after `vs-home-redesign.css` so its `!important` anchor overrides win the (0,2,1) tie against `.vs-place-module a:not([class*="bg-"])` (the claim page lives inside place-module chrome).
- **`DirectoryClaimClient.tsx`** — full rewrite to the catalog composition: RuledSurface preview band (logo-or-empty photo slot + `GoogleMapEmbed` thumbnail), SpecTable verification, dev-only `?state=` fixture rendering all 11 PageStates (spec decision #18 — `NODE_ENV !== 'production'` guard + fixture summary), success block with 4 rung specimens kept inside the "See what else is possible" disclosure (decision #11).
- **`ClaimVerificationPanel.tsx`** — SpecTable composition, same state machine, verbatim copy. Status read as text-tags (`--known/--review/--pending/--taken/--current`), not bare dots (Floor 10).
- **`ClaimSlugPicker.tsx`** — UtilityInput composition; verbatim "Choose your public web address" label + `/directory/{slug}` display.
- **`DirectoryClaimListingEditor.tsx`** — light chrome restyle (Mantine `Card` wrapper removed → plain section).
- **`VerifyClaimClient.tsx`** (`/directory/claim-verify`) — restyled into the claim sheet.
- **Wizard (Slice 4)** — `useSeedMatch` carries `logoUrl/lat/lng/description/snapEbt/attributes/category` through from `places/search` (decision #12, frontend-only — no endpoint change); `SeedMatchCard` renders an evidence band (logo/map/description/SNAP/attributes); `vs-match-*` styles added to `vs-home-redesign.css`.
- **`GoogleMapEmbed.tsx`** — iframe `tabIndex={-1}` + `aria-hidden`: Tab focus enters iframe internals in Chrome so the element never matches `:focus`/`:focus-visible` — no CSS ring is possible; removing it from tab order fixed gate 26a (the directions link remains the keyboard path).

## Sweep fixes (shared sheets/components)

- `vs-home-redesign.css` — 30 gate-48 color literals in prior slices' `.vs-directory-module`/`.vs-place-module`/`.vs-faq-page` blocks tokenized (value-preserving: new `--vs-mod-*`, `--vs-unclaimed-*`, `--vs-shadow-*` tokens); 6 uppercase-tracked labels (`.vs-spec-index`, `.vs-pick-badge`, `.vs-pick-ladder-title`, `.vs-recap-label`, `.vs-match-kicker`, `.vs-match-packages-title`) dropped tracking + caps per Floor 9; `.vs-signup-wizard`/auth surfaces got the 3px ink `:focus-visible` ring (26a FAILs on "Talk to us"/"Sign in").
- `shared/CategorySelectorMulti.tsx` — "Add Secondary Category" button `whitespace-nowrap` (gate 49a at 320px). NOTE: the claim imports this via `DirectoryCategorySelectorAdapter`, NOT `directory/DirectoryCategorySelectorMulti` (which also got the same nowrap fix — it appears unused by the claim flow but shares the identical button).
- Claim scope now overrides `--mantine-color-dimmed → var(--vs-ink-2)` (Mantine dimmed ≈3.3:1 → fails Floor) and darkens Mantine/Tailwind field borders to `--vs-muted` (edges were ~1.5:1).

## Gotchas for future slices

- `vercel dev` (`pnpm dev:vercel-local`) does NOT work on this Windows session — `EPERM symlink` in the builder cache even with `VERCEL_ORG_ID`. Working dev command: **`pnpm dev:local`** (doppler local config, next :3000 + tsx API :4000). Plain `next dev` 500s on every page (Auth0 `DomainResolutionError` without Doppler env).
- Next dev serves stale component bundles after editing shared components — if a rendered class list doesn't match source, kill :3000/:4000 PIDs, `rm -rf apps/web/.next`, restart.
- The `.vs-place-module` chrome wraps the claim page — its `a:not([class*="bg-"]) !important` link rule out-specifies single-class button selectors. Anchor-styled buttons in claim scope need `.vs-claim a.<cls>` overrides.
- Gate 49a FAILs any `<button>` whose label wraps 2 lines regardless of context (tagName check) — shorten or `whitespace-nowrap`.
- Sloplint render: `CHROME_PATH='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'`; puppeteer-core resolves via `createRequire`/`npm root -g` (`C:\Users\pauly\AppData\Roaming\npm\node_modules`).

## Verification evidence

- `pnpm checkweb` — exit 0.
- `pnpm test:banned-phrases` (apps/web) — 3/3.
- `npx vitest run src/app/directory` — 2 files, 3/3.
- `sloplint --render --scope page --genre modern-minimal` on `vs-claim-redesign.css`:
  - `?state=valid` — **0 FAIL**, 6 REFLEX, 2 WARN, 4 NOTE
  - `?state=success` — 0 FAIL · `otp_sent` — 0 FAIL · `pending_approval` — 0 FAIL · `email_sent` — 0 FAIL · `invalid` — 0 FAIL · `expired` — 0 FAIL · `error` — 0 FAIL
  - `/directory/claim-verify` — 0 FAIL
- `sloplint --render` on `vs-home-redesign.css` + `/auth/signup/wizard` — **0 FAIL** (was 37 FAIL before the sweep).
- Screenshots banked in `.hallmark/shots/` (`localhost-3000-place-claim-demo-token-state-*`, `directory-claim-verify`, `auth-signup-wizard`).

## Remaining advisories (accepted, waived in sheet header)

- REFLEX 64 mono label voice (`.vs-claim-label/chip`, `.vs-rung-label`) — platform Terrazzo label voice, same as `.vs-pick-*`/`.vs-recap-*`.
- REFLEX 39b control heights 38–41px — app-UI band (32–40px + 44px hit area), not marketing.
- REFLEX 59/78, NOTE 44c/58/77/79 — marketing-scroll rules (section gaps, hero mass, word counts) on a work surface.
- WARN F19 four font weights in use; F20 orphan row on dynamic chip content; WARN 40 "Save Listing Updates" label over Mantine gradient inside the kept editor drawer.

## §14 voice-sweep block

- `pnpm test:banned-phrases` — **3/3 pass** (test scans comments too; `app/directory`, `app/place`, `components/signup` inside MARKETING_SCOPE).
- Added-copy register (all approved per spec §14.2): "Your shelves: {primary}, {secondary…}" (comma-joined, Floor 10); "Your listing is already assigned to {n} category shelves: {list}" (comma-joined — a `·` join slipped in at implementation and was corrected post-review); status text-tags ("known", "pending review", "new category — we'll review it before it goes live"); "no photo yet" empty-slot label; structural labels "Listing preview", "Categories", "Attributes", "Products & staples".
- Post-review cut: the "Photo gallery — included with Get Seen" / "Your own domain — included with Get Scale" boundary lines were removed from the listing-preview band — user rule: on a claim page everything in the seed's record preview belongs to the seed; tier-boundary copy lives on the rung specimens instead.
- Pinned-copy drift (queued for future copy-approval batch, unchanged verbatim): "Presence Mode" in success body; "Entry Presence"/"triad" comments; existing `·`-joined strings (e.g., "Mon–Fri 9:00–18:00" range, chip joins).

## Out of scope (spec §12.10)

- `UnclaimedDirectoryBanner` (#16) and `/marketing/claim/*` (#17) bounded out.
- `components/hallmark/` primitive extraction — Slice 6.
- PinInput stays Mantine (decision #3 pending — revisit if OTP needs deeper styling).
