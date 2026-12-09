---
name: hallmark-platform-redesign
description: "Use when redesigning VisibleShelf public, catalog, storefront, or authenticated app surfaces with Hallmark. Encodes the platform's inferred brief, chosen Terrazzo direction, scope routing, evidence-preservation rules, commands, and verification gates."
version: 1.0.0
---

# VisibleShelf Hallmark Platform Redesign

## When to use

Use this skill when the user asks for a Hallmark redesign/audit of VisibleShelf, or asks to apply the adopted Hallmark workflow to this platform. Always invoke the upstream `hallmark` skill first; this file is the platform-specific adapter, not a replacement for Hallmark.

Print the active skill before each step in the form the user requested:

```text
Skill: `hallmark` — <what this step is doing and why>
```

State the chosen design style before redesign work begins: **Terrazzo (off-white)**.

## Inferred Hallmark brief

The user said to proceed without intake questions. Treat these as the standing brief unless the user overrides them:

- **Audience:** independent and local retailers, especially merchants who need visibility without a developer or agency.
- **Use / job:** claim a free listing, connect inventory, or sign up so products become visible on the platform and Google.
- **Material:** the real product is the strongest material: live directory and storefront evidence, real retailer/product counts only when already present, real listing records, product/catalog images, screenshots captured from the running app. Never invent metrics, quotes, logos, testimonials, or customer counts.
- **Tone:** competent, warm, plain, local, and materially specific — not generic blue SaaS.
- **Genre:** modern-minimal for the platform/SaaS whole; app screens use Hallmark's app-screen scope.

## Chosen direction

**Theme: Terrazzo (off-white), dealt 1/3** from seed `visibleshelf-redesign-independent-local-f3a9·e45f09b8·2026-12-09·r0`.

Why this pick:

- VisibleShelf is fundamentally a product/catalog system; Terrazzo's sample-drawer, specification-table, and flat-on product material fit that reality better than Coral's invoicing/paperwork metaphor.
- Coral was the strongest SaaS match but risks becoming another warm-neutral SaaS template; Ink fit “local” but is too civic/editorial for a commercial catalog platform.
- Terrazzo gives a distinctive retail-catalog language: off-white paper, near-black ink, Syne display, Onest body, JetBrains Mono for SKUs/counts, square ruled surfaces, hard offsets, specification tables, and one rust signal.
- Preserve the VisibleShelf name/logo assets as product identity. The current Google-blue palette is an implementation theme, not a locked VisibleShelf brand system, so it may be replaced.

Theme reference: `C:\Users\pauly\.agents\skills\hallmark\references\themes\terrazzo.md`.

## Anatomy draw for the public homepage

Draw `cf0d8c` produced: **Bento Grid · Settled hero · slab nav · colophon footer**.

Use it as a starting point, not a literal template. The draw suggested ending on a code sample; VisibleShelf's material refuses that pick because the primary audience is retailers, not developers. Approved swap: end with a real listing/storefront record, claim flow, or directory proof instead of a code sample. Name that swap in the Picks block.

For catalog/directory surfaces, prefer Terrazzo's specification-table and sample-card range over a generic bento/grid when the content is a list of businesses or products.

## Scope routing

### Public marketing and catalog surfaces — full Hallmark redesign

Examples: `/`, `/features`, `/directory`, directory layout variants, public storefronts, public product pages, claim/add-business pages.

Rules:

- Preserve all content, facts, prices, routes, links, forms, handlers, ids, test hooks, analytics calls, and data wiring unless the user explicitly approves a file-level structural plan.
- Full depth means composition and system may change; content and wiring stay.
- Marketing pages use Hallmark page scope. Directory/search/listing management screens may use app scope when they are work surfaces rather than editorial pages.
- The signature should be the platform's real object: a listing/storefront/product record made visible, not a decorative shader or abstract shelf graphic.

### Authenticated app screens — Hallmark app scope

Examples: tenant dashboard, items/inventory, settings, admin, marketing ops, CRM, scan tools, support operations.

Rules:

- Run with `--scope app`; no hero, no marketing macrostructure, no decorative reveal.
- Terrazzo contributes palette, type, radius, surfaces, rules, and restraint — not brochure layout.
- Use tables before cards for records, 32–40px controls with 44px hit targets, restrained rust accent, URL-backed state, skeleton/empty/error/full states, and the project's own shell unless a shell redesign is explicitly approved.

### Shared design system — controlled migration

Do not rewrite the whole platform in one pass. Migrate in this order:

1. Establish token compatibility in `apps/web/src/app/globals.css` and the Tailwind theme without breaking existing utility names.
2. Redesign one public proof surface (`/directory` or `/`) end-to-end.
3. Extract reusable primitives only after the proof surface passes gates.
4. Roll primitives into adjacent public surfaces, then authenticated app screens.

## Current baseline observations

Evidence captured in `.hallmark/capture/` on 2026-12-09:

- `/` uses a dark animated shelf shader, duplicated navigation chrome, a tracked-caps eyebrow, a typewriter headline, and little real product evidence in the first viewport.
- `/directory` uses a large blue/purple gradient hero, generic “Discover Local Stores” copy, placeholder cube imagery, rounded cards, decorative icons, and tracked-caps filter labels.
- Styling is split across Tailwind v4 CSS tokens, a legacy Tailwind config, Mantine, inline styles, and component-local utility recipes. `Geist` is loaded while `--font-sans` names Inter; primary blues differ between token systems.
- Dark-mode CSS exists but project notes say no element currently receives the `dark` class; do not treat dark mode as functional without verification.

These are baseline findings, not permission to delete routes/components or rewrite logic.

## Required workflow

### 0. Scope and safety

1. Name the exact target routes/files before editing.
2. Check `git status`; if the tree is dirty, ask the user whether to proceed atop it or wait for commit/stash. Never commit/stash for them unless explicitly asked.
3. No file deletion, route removal, component-tree replacement, or test edits without an approved file-level plan.
4. Preserve copy facts and wiring. Tighten only wording that Hallmark copy gates name, and list before/after in handoff.

### 1. Pre-flight and evidence

Read the target components, nearby primitives, global CSS, Tailwind/Mantine theme configuration, layouts, and data ownership. Cache the result in `.hallmark/preflight.json`.

Capture the running product whenever possible:

```bash
# from repo root; Edge is an accepted Chromium executable when Chrome is absent
CHROME_PATH='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' \
  node /c/Users/pauly/.agents/skills/hallmark/scripts/capture.mjs \
  http://localhost:3000/directory --out .hallmark/capture --name directory --sizes desktop,phone
```

Windows/Git Bash gotcha: do not pass a bare `/` route through `--routes`; MSYS may rewrite it to `C:/Program Files/Git/`. For the homepage, pass the root URL as the capture target and omit `--routes`, or use an explicit `http://localhost:3000/` target.

### 2. Before record

For framework routes, start the app and render through the dev server. Suitable commands in this repo:

```bash
pnpm dev:local
# or, when env is already present in the shell:
cd apps/web && pnpm dev
```

Record before state:

```bash
node /c/Users/pauly/.agents/skills/hallmark/scripts/sloplint.mjs \
  <target-files-or-dirs> --genre modern-minimal --render --before \
  --url http://localhost:3000/<route>
```


## Grouped platform spec

Read `PLATFORM_REDESIGN_SPEC.md` in this skill directory before any platform redesign. It defines the three audience groups — public-facing, tenant-facing, and admin-facing — the documented platform color themes, verbatim-copy rule, scope routing, implementation slices, and AI photo-asset prompts.

## Sweep and handoff requirements

After each implementation slice, run Hallmark `sloplint --render` with the correct page/component/app scope, then the narrow project checks (`pnpm checkweb` and relevant Vitest files). Fix every FAIL; fix or waive every REFLEX. Because the user locked copy verbatim, copy findings are notes only unless the user approves wording changes. Handoff must list files changed, wiring/copy preservation, exact gate counts, screenshots, generated-asset slots, and the next migration slice.
