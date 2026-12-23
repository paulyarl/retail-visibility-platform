---
name: platform-motion-video
description: "Create or update VisibleShelf platform motion videos with the huashu-motion skill, using the repo and live site as project context. Use when asked to make a promo/launch/motion video for the platform, or to edit the films in motion/visibleshelf-launch and motion/visibleshelf-pos-flow."
version: 1.0.0
---

# Platform Motion Video (VisibleShelf × huashu-motion)

## When to use

Use this when the user asks for a motion video, launch film, promo, explainer, or animated social clip for **the platform** (VisibleShelf), or asks to change the existing film in `motion/visibleshelf-launch/`. The upstream skill is [huashu-motion](https://github.com/alchaincyf/huashu-motion) (MIT); this file is the platform-specific adapter and the record of what worked.

Do **not** invent a second film pipeline. huashu-motion is the renderer and the contract; this skill tells you where the platform's real material is and which huashu-motion gates and gotchas bit us.

## Existing films

| Path | What |
|---|---|
| `motion/visibleshelf-launch/index.html` | The first 30 s 16:9 composition (HTML + GSAP). The only root `*.html` composition in that project. |
| `motion/visibleshelf-launch/directions/` | Three direction key frames (`a.html` / `b.html` / `c.html`) and `directions.md`; A was chosen. |
| `motion/visibleshelf-launch/treatment.md` | Rhythm sheet, beat map, four stills, continuity chain. |
| `motion/visibleshelf-launch/materials.md` + `materials/` | Real material sources, what was found and what could not be got. |
| `motion/visibleshelf-launch/assets/` | Real logo, product photos, screenshots, Onest/Syne WOFF2, music track, `sound.wav`. |
| `motion/visibleshelf-launch/out/` | Renders (`visibleshelf-launch-vN.mp4`); current final is `v4.mp4` (30 s, 1920×1080, 30 fps, `--blur 3`). `out/share/` holds the GIF and `share.md`. |
| `motion/visibleshelf-launch/out/upload/` | Local upload package: `visibleshelf-launch-30s-16x9.mp4`, `thumbnail-hero-1280x720.png`, `youtube-upload.md` (YouTube title/description/tags + social captions). |
| `motion/visibleshelf-launch/out/social/` | Social posting kit: `social-posting-kit.md` (per-platform copy, hashtags, UTM links, checklist), `posts.json` (structured copy), `covers/` (platform-sized covers). |
| `motion/visibleshelf-launch/covers/` | Cover source HTML/CSS (`cover.css`, `cover-16x9.html`, `cover-1.91x1.html`, `cover-1x1.html`, `cover-4x5.html`, `cover-2x3.html`, `cover-9x16.html`, `cover-16x9-1600x900.html`). |
| `motion/visibleshelf-pos-flow/storyboard.md` | Second-film merchant storyboard: stocked but invisible → connect once → one product truth → public surfaces → counter pickup. |
| `motion/visibleshelf-pos-flow/index.html` | Second 30 s 16:9 composition about POS integrations flowing to public surfaces. |
| `motion/visibleshelf-pos-flow/treatment.md` + `materials.md` + `assets/` | Second-film rhythm/material notes and reused brand/music/product assets. |
| `motion/visibleshelf-pos-flow/out/` | Renders (`visibleshelf-pos-flow-vN.mp4`); current final is `v4.mp4` (30 s, 1920×1080, 30 fps, `--blur 3`). `out/share/` holds the GIF and `share.md`. |
| `motion/visibleshelf-pos-flow/out/upload/` | Local upload package: `visibleshelf-pos-flow-30s-16x9.mp4`, `thumbnail-hero-1280x720.png`, `youtube-upload.md`. |
| `motion/visibleshelf-pos-flow/out/social/` | Social posting kit: `social-posting-kit.md` (merchant-voice captions/descriptions/hashtags/checklist), `posts.json`, `covers/` (platform-sized covers). |
| `motion/visibleshelf-pos-flow/covers/` | Cover source HTML/CSS for the POS-flow film. |
| `motion/visibleshelf-launch-9x16/` | Vertical fork of the launch film (`om fork . ../visibleshelf-launch-9x16 --size 1080x1920`): 30 s, 1080×1920, 30 fps; current render `out/visibleshelf-launch-9x16-v4.mp4`. For Instagram Reels / TikTok / Shorts — true re-layout, not a crop. |
| `motion/visibleshelf-discovery-flip-9x16/` | Vertical fork of the discovery-flip film: 30.10 s, 1080×1920; render `out/visibleshelf-discovery-flip-9x16-v2.mp4`. Horizontal 3-card chain → vertical column, wall → horizontal bar, shopper dot travels down, proof stacked. QA clean except end-card hold (same as 16:9 baseline). |
| `motion/visibleshelf-pos-flow-9x16/` | Vertical fork of the pos-flow film: 30.00 s, 1080×1920; render `out/visibleshelf-pos-flow-9x16-v3.mp4`. Sources top-left → record top-right slides **down** (`y` tween) → surfaces fan up the left column; `pipesIn` fades on descent; pipesOut rise to the surfaces. QA clean except end-card hold. |
| `motion/visibleshelf-launch-invisible-shelf-9x16/` | Vertical fork of the invisible-shelf film: 30.00 s, 1080×1920; render `out/visibleshelf-launch-invisible-shelf-9x16-v1.mp4`. Same grammar as launch-9x16 (cols top, storefront bottom, dirCard top-right float, statSlab bottom). Camera retargeted to 1080×1920 world coords. QA clean except end-card hold. |
| `tmp/huashu-motion/` | Gitignored clone of the upstream repo. Re-clone if missing. |

The first film: **30.00 s · 1920×1080 · 30 fps · 120 BPM · Forward Motion · music + SFX · no narration**. Message: **“Your shelves, visible where neighbors search.”**

The second film (`motion/visibleshelf-pos-flow/`): **30.00 s · 1920×1080 · 30 fps · 120 BPM · Forward Motion · music + SFX · no narration**. Message: **“Your register is already the catalog — connect once, then one product truth reaches every public surface.”** The honest chain is Clover POS / Square POS / NRS pricebook / CSV / scan / manual entry → one record → storefront, directory, Google surfaces, QR → pickup at the counter.

**Distribution is local-only:** the films are stored locally under each project's `out/` folder (`motion/visibleshelf-launch/out/`, `motion/visibleshelf-pos-flow/out/`; gitignored on purpose) and are expected to be uploaded manually to YouTube or direct-uploaded to social channels. They are **not** embedded on the platform website, not in `apps/web/public`, and no app route or marketing page should display them. Do not add a website page for a film unless the user explicitly changes this rule.

## Setup (once per machine / clone)

```bash
# from repo root
git clone --depth 1 https://github.com/alchaincyf/huashu-motion.git tmp/huashu-motion
node tmp/huashu-motion/cli/om.js doctor          # Node, FFmpeg, Chrome/Edge
node tmp/huashu-motion/cli/om.js learn launch rhythm sound
```

Read the upstream skill before changing the film:

- `tmp/huashu-motion/skills/huashu-motion/SKILL.md`
- `.../references/director.md`, `contract.md`, `rhythm.md`, `colour.md`, `sound.md`, `depth.md`
- `.../references/library/README.md`, `library/formats.md`, `library/techniques.md`, `library/languages/cursor-demo.md`

`tmp/` is gitignored; do not commit the upstream clone.

**Windows gotcha (hit 2026-12-22):** Edge 159+ routes launches through a compat-layer relaunch — the `msedge.exe` process om spawns is a broker that starts the real browser with `--edge-skip-compat-layer-relaunch` and exits 0. om's CDP client sees the parent exit and every `om still`/`render`/`check` fails with `screenshot failed: Chrome exited (0)` (empty stderr). Fix applied locally: add `'--edge-skip-compat-layer-relaunch'` to `CHROME_FLAGS` in `tmp/huashu-motion/cli/lib/cdp.js` — the spawned process then is the browser, and real Chrome ignores the unknown flag. Re-apply after any re-clone of `tmp/huashu-motion` (or install real Chrome and set `OM_CHROME`).

## Gather the platform's real material

The film is made of the product, not mock-ups. Sources:

1. **Live public site** — `https://visibleshelf.com`:
   - `/` — “Your shelves, visible where neighbors search.”, “Stocked shelves shouldn't be a secret”, “The invisible shelf problem”, 163 shops / 521 products, the six-step journey (Found → Claimed → Connected → Visible → Chosen → Measured), pricing.
   - `/features` — “Make your physical shelves visible.”, capability chapters, Clover/Square/NRS pricebook/spreadsheet.
   - `/tenant/tid-25we5qgj` — the live demo storefront “Place Shelf — African Grocery Store”, 42 products, real product photos (Galactic Explorer Space Station Playset $49.99, Magnolia Home Cozy Corner Sectional Sofa $2999.99, Yellow Onions 2 lb Bag), real storefront UI.
   - `/directory` — real directory listings (Place Shelf, Money Saver International Food Market, Viet Hua Food Market — Madison Ave, Siddique's Farmers Market), statuses, “Visit Store →”.
2. **Repo brand tokens** — `apps/web/src/app/vs-home-redesign.css`:
   `--vs-paper #FAFAFA`, `--vs-plate #FFFFFF`, `--vs-ink #171717`, `--vs-ink-2 #404040`, `--vs-muted #525252`, `--vs-rule #D4D4D4`, `--vs-blue #2563EB`, `--vs-blue-dark #1D4ED8`, `--vs-blue-50 #EFF6FF`, `--vs-success-700 #15803D`, `--vs-success-50 #DCFCE7`; fonts **Onest** (body/headline) and **Syne** (display), loaded from Google Fonts. The public chrome is in `apps/web/src/components/PublicChromeHeader.tsx` and `apps/web/src/app/vs-public-chrome.css`. The Hallmark redesign adapter `.devin/skills/hallmark-platform-redesign/SKILL.md` records the wider brand context (Terrazzo direction); the live site's blue/paper/ink is what this film uses.
3. **Grab it into the project** (from whichever film project you are building):
   ```bash
   cd motion/<film-project>          # visibleshelf-launch or visibleshelf-pos-flow
   OM=../../tmp/huashu-motion/cli/om.js
   node $OM grab https://visibleshelf.com .
   node $OM grab https://visibleshelf.com/features .
   node $OM grab https://visibleshelf.com/tenant/tid-25we5qgj .
   node $OM grab https://visibleshelf.com/directory .
   ```
   `om grab` writes `materials/web-*/` and appends to `materials.md`. For the POS-flow film, also trace the integration copy in `apps/web/src/app/features/catalog/page.tsx` and `apps/web/src/app/features/visibility/page.tsx`: “Connect your inventory once”, “Every input becomes one record”, and “One record, every surface”.
4. **Copy real assets into `assets/`** (logo from the site icon, product photos, storefront/directory captures). Onest/Syne are not in huashu-motion's bundled fonts; download the latin WOFF2 from Google Fonts into `assets/fonts/`:
   ```bash
   # fetch css2?family=Onest:wght@400;500;700&family=Syne:wght@700 with a browser UA,
   # then download the "/* latin */" block URLs as Onest-400/500/700.woff2 and Syne-700.woff2
   ```
5. **What could not be got (keep honest):** a real Google Search/Shopping/Maps capture (Google pages are not scrapable headlessly here) and a confirmed price for the Yellow Onions product. The Google surface is a **code-built card using real store/product data**, labelled as a surface, not a Google screenshot; the onions card carries no price. Do not invent a price or metric.

## huashu-motion workflow (the gates)

Follow the upstream gates; do not skip them:

1. **Direct it** — `om learn launch rhythm sound`; read the product; write `materials.md` and look at every file.
2. **Three directions** — `directions/a.html`, `b.html`, `c.html`, each one real key frame rendered with `om still`; `directions.md` with the palette source lines; `om swatch directions.md`. Exactly one direction is depth. Ask the user to pick (we used `ask_user_question`; A was chosen). For VisibleShelf the message shape is workflow/transformation, personality bold/practical/friendly/high-contrast/new → **A · cursor-demo + kinetic-type** recommended; B kinetic-type poster; C CSS-3D `ui-space` depth.
3. **Storyboard the merchant arc** — for a new film, write `storyboard.md` before treatment/build. The POS-flow storyboard's arc is stocked but invisible → connect once → one product truth → public surfaces → shopper action at the counter. The user asked for this explicitly: “a relatable narrative arc that merchants can consume” and “a compelling storyboard before the motion design.”
4. **Treatment** — `treatment.md` before the full build: rhythm sheet, beat map, four stills, continuity chain.
5. **Build the hardest shot first** — the storefront/hero composition, at full resolution.
6. **Look at it** — `om check .` (0 errors), `om still . --at …`, look at the frames; after render `om qa .` and `om qa . --sheet`.
7. **Sound** — real track first (`om music build forward-motion`, `om music use forward-motion .`), then `om sound .`. Check the `energy` line.
8. **Studio** — `om studio . --no-open` and `om inbox` for live comments (optional in an autonomous run).
9. **Export** — `om render .` (iterate without blur; final optional `--blur`), `om qa .`, `om share .`.
10. **Harvest** — `om learn harvest .`.

## Social posting kit (launch film; added 2026-12-17)

The platform has profile pages on **YouTube, Facebook, Instagram, TikTok, LinkedIn (company), Pinterest, Threads, and X** that can consume the launch film. The kit is local-only, manual upload, **not** embedded on the website or any app route.

- Master: `out/upload/visibleshelf-launch-30s-16x9.mp4` (same as `out/visibleshelf-launch-v4.mp4`), 30.0 s, 1920×1080, 30 fps, H.264/AAC, −14 LUFS.
- Copy and posting checklist: `out/social/social-posting-kit.md`; structured mirror: `out/social/posts.json`.
- Covers in `out/social/covers/`:
  - YouTube `youtube-1280x720.png` (16:9)
  - Facebook `facebook-1200x630.png` and LinkedIn `linkedin-1200x630.png` (1.91:1; LinkedIn can also use the 1:1)
  - X `x-1600x900.png` (16:9)
  - Instagram feed `instagram-feed-1080x1080.png` (1:1) and `instagram-portrait-1080x1350.png` (4:5)
  - TikTok / Instagram Reels / YouTube Shorts `tiktok-reels-shorts-1080x1920.png` (9:16)
  - Pinterest `pinterest-1000x1500.png` (2:3)
- Cover source: `covers/cover-*.html` + `covers/cover.css`. Render from `motion/visibleshelf-launch/` with `om still covers/<file>.html --out out/social/covers/<name>.png`.
- **Gotcha:** `om still` reads `data-width`/`data-height` from the page to set the viewport; without them it defaults to 1920×1080. Every cover root (`#cover`) carries those attributes. The X 1600×900 cover is the 1280×720 layout with `zoom: 1.25` on the body; `om still` reports the 1600×900 viewport.
- Platform specs and copy:
  - YouTube: title, description, tags, category, thumbnail, end screen, 3–5 hashtags; UTM `utm_source=youtube`.
  - Facebook: long + short captions, 2–3 hashtags, 1200×630 cover; Reels wants 9:16.
  - Instagram: feed caption with link in bio, 8–12 hashtags, 4:5 or 1:1 cover; Reels caption + 9:16 cover.
  - TikTok: short caption, 4–6 hashtags, 9:16 cover, original sound (music embedded), link in bio; 9:16 cut preferred.
  - LinkedIn company page: professional caption, 3–5 hashtags, 1200×630 or 1:1 cover.
  - Pinterest: pin title, keyword-rich description, 2:3 cover, board suggestions, 4–6 hashtags.
  - Threads: short conversational post, 1–3 tags, 1:1 or 16:9 cover.
  - X: ≤280 chars, 2–3 hashtags, 1600×900 cover.
- UTM links use `utm_source=<channel>&utm_medium=video|social&utm_campaign=launch-film-2026-12`.
- **Voice:** all social copy follows `docs/MERCHANT_VOICE_GUIDE.md` (v1.0, Active). Brand in copy is **Visible Shelf** (the logo/wordmark and domain remain `VisibleShelf` / `visibleshelf.com`). Use the exact ladder names and one-liners (Get Found free — 5 product slots; Get Nearby $29/mo — 75 product slots, synced to Google Search, Shopping, and Maps; Get Seen $49/mo — designed storefront + Visible Shelf address), no banned phrases (platform, solution, unlock, seamless, omnichannel, digital presence, online visibility, etc.), 3–5 hashtags max (local + category: #independentretail #mainstreet #cloverpos), one CTA per post, and the guide's channel character ranges (LinkedIn 150–300, Instagram 125–200, Facebook 200–400, X/Threads ≤280). No invented merchant testimonials; the demo storefront is not tagged as a customer. `social-posting-kit.md` §15 is the voice checklist and §14 has peer-expert comment replies.
- **Vertical note:** the master is 16:9. A true 9:16 cut now exists — `motion/visibleshelf-launch-9x16/` (forked 2026-12-22, `out/visibleshelf-launch-9x16-v4.mp4`). The 9:16 cover is still the right thumbnail. Re-layout decisions recorded in the fork's inbox note `cecd490`: columns stack above the storefront (top 850 px), `.checks` rows hidden (they duplicate the topbar chip), dirCard floats top-right (730,215) so it never covers the claim CTA or store name, googleCard at (560,1120), liveStamp at (860,990), statSlab full-width at y 1340, kinetic lines 74 px centered stack, proof 2×2 grid + full-width slab + stamp, end left-column + product card at (560,1160) keeping bottom-right free for the signature. Gotchas: `om qa` flagged dead time where the camera held during the count-up / stamp-settle / kinetic slide — fixed with extra `cam.to` drift tweens and a `backgroundPosition` drift on `#kinetic` (a 16 px text slide is below the QA motion threshold — same fix applied in pos-flow-9x16: yoyo drifts ≥ 26 px + `backgroundPosition` on `#stop`); `--out` with a directory path fails EISDIR when `--at` has one time (pass a file name).
- Reproduce: update copy in `social-posting-kit.md` + `posts.json`; render covers with `om still`; verify every link has its channel UTM; upload manually; never add the film to the website/app routes.

### POS-flow social kit (added 2026-12-17)

- Master: `motion/visibleshelf-pos-flow/out/upload/visibleshelf-pos-flow-30s-16x9.mp4` (same as `out/visibleshelf-pos-flow-v4.mp4`), 30.0 s, 1920×1080, 30 fps, H.264/AAC, −14 LUFS.
- YouTube upload package: `out/upload/youtube-upload.md` + `out/upload/thumbnail-hero-1280x720.png`.
- Copy and posting checklist: `motion/visibleshelf-pos-flow/out/social/social-posting-kit.md`; structured mirror: `out/social/posts.json`.
- Covers in `out/social/covers/` use the same eight outputs as the launch kit: YouTube 1280×720, Facebook/LinkedIn 1200×630, X 1600×900, Instagram 1080×1080 and 1080×1350, TikTok/Reels/Shorts 1080×1920, Pinterest 1000×1500.
- Cover source: `motion/visibleshelf-pos-flow/covers/cover-*.html` + `cover.css`; render from `motion/visibleshelf-pos-flow/` with `om still covers/<file>.html --out out/social/covers/<name>.png`.
- Voice: the kit was aligned to `docs/MERCHANT_VOICE_GUIDE.md` §4/§11.1 after the user asked for consistency — say “works with your register,” not “POS integration”; one CTA per post; 3–5 hashtags; LinkedIn ≤300 chars, Instagram ≤200, Facebook ≤400, X/Threads ≤280; no banned phrases. Links land on `/features` with `utm_campaign=pos-flow-film-2026-12`.

## Iterative storyboard variant — The Invisible Shelf (added 2026-12-17)

A second narrative direction for the first film, captured as a script + one-page visual storyboard:

- Script: `motion/visibleshelf-launch/storyboard-variant-invisible-shelf.md` — 30 s, 16:9, 120 BPM; **bright shelf → lights out → dark “?” → re-light**; 9 on-screen lines, optional 30 s voice-over, 15 s vertical cutdown, production notes.
- Visual storyboard sheet: `motion/visibleshelf-launch/storyboard-variant/storyboard-sheet.png` (2400×1600) — 6 panels using the real frames.
- Variant key frames: `storyboard-variant/frame-bright-shelf-variant.png` (new opening: bright shelf + “You know exactly what's on your shelves.”) and `storyboard-variant/frame-dark-question-variant.png` (dark “?” + “Your neighbors don't.” + search bar “yellow onions near me” + faint shelf silhouette).
- Key change from film 1: start with the merchant's own lit shelf; move the dark `#storeVeil` “?” from the opening to the middle; the blue claim action is the first light back; the rest of the film's spine (claim → connect → three places → hero → proof → end) stays.
- **Rendered variant:** `motion/visibleshelf-launch-invisible-shelf/out/visibleshelf-launch-invisible-shelf-v5.mp4` — 30 s, 1920×1080, 30 fps; `om check` 0/0; `om qa` only the end-card hold. Final timings: bright 0–2 · dark 2–8 (lights out 2–4, search 4–6, bridge 6–8) · claim 8–10 · connect 10–14 · places 14–18 · hero 18–22 · proof 22–26 · end 26–30. The dark section needed visible motion to pass `om qa` (soft blue scan band, search-bar sweep, blinking cursor, slow content push); a 6 s static dark “?” reads as dead time.
- Build notes: fork the project (don't overwrite the first film); reuse the real storefront/product cards/directory card/`#storeVeil`; retime to 30 s / 15 bars; keep the dark section 2–4 s so it doesn't feel gloomy; the film must work muted.
- Storyboard-sheet gotcha: the sheet root needs `data-width="2400" data-height="1600"` for `om still`; same `data-width`/`data-height` rule as the covers.

### Future narrative ideas (recorded 2026-12-17)

1. **Product-driven store discovery (flip the funnel).** The issue with store-driven product discovery: the shopper must already know the store URL/location before discovering products on its shelf. The idea: make the product the entry point — a shopper searches for “yellow onions near me” or a Space Station playset, finds the product on Google Maps / Search / the directory, and the product listing drives traffic to the store (and pickup at the counter). The shelf is the source; the product is the door; the store is the destination. Recorded in `storyboard-variant-invisible-shelf.md` §12.1.
2. **The benefits of claiming a seed.** Already specified in `docs/LocalBiz/SEED_CLAIM_CONNECTIVE_FIXTURES.md` §3 (B1–B11), with `docs/LocalBiz/directory_presence_claim_handoff_spec.md` and `.devin/skills/directory-presence-seed-claim/SKILL.md`. Use these as the “what claiming unlocks” story, not as new claims: presence already exists; free website (storefront render + 5 product pages); products browsable within days; own `{slug}.visibleshelf.com` address; fix the record; you are the authority; taste bundle (flyer + QR, one year); proof of work; free forever; shoppers see what you carry; special hours. Honesty boundaries: “free website,” never “free online store”; omission never error; surface real disagreements, never plant them; everything on the platform is the claim, everything pushed to Google's surfaces is the subscription. Recorded in `storyboard-variant-invisible-shelf.md` §12.2.

## Build contract (what `om check` enforces)

- One root composition `index.html`; root `data-composition-id`, `data-width="1920"`, `data-height="1080"`. Drafts/directions live in subfolders.
- One paused GSAP timeline in `window.__timelines['film']`; timeline labels `scene:<id>`; leave `data-duration` off and end with `tl.to({}, { duration: V.endHold })`.
- Variables on `<html data-composition-variables='[…]'>` (JSON): `brand`, `cta`, `url`, `shops`, `products`, `paper`, `ink`, `blue`, `endHold`; bind with `data-var-text` and `var(--…)`. `OM.vars()` reads them.
- `data-om-id` on major objects; `data-om-var` for script-built text.
- `OM.music({ src, start: 0.37, … })` for the real track; `OM.sfx(name, at, { gain, dur })` on the landings; `OM.camera('#world')` for the storefront camera.
- Animate transforms (`x`, `y`, `scale`, `rotation`, `scaleX`) — never `left`/`top`/`width`.
- Use `fromTo` with both ends written and `immediateRender: false`; no `overwrite: true`; hide groups with `autoAlpha`/opacity, not a child `visibility`.
- Leave a free corner on the end frame for the automatic “Made with huashu-motion” signature (last 1.2 s). The current film leaves the bottom-right clear. Switch off only for commissioned client work (`data-om-signature="off"`).
- **Full-frame overlays** (`#kinetic`, `#proof`, `#end`, `#storeVeil`) need `data-layout-allow-occlusion`; also hide `#world` with `autoAlpha: 0` while an overlay is up, otherwise `om check` reports hidden-overlay text overlaps.

## Gotchas from the VisibleShelf films (2026-12-17)

1. **`om check` sees opacity-0 layers.** Hiding an overlay with only `opacity: 0` still produces text-overlap warnings against the world behind it. Use `autoAlpha` (GSAP) / `visibility: hidden` on the overlay, and set `#world { autoAlpha: 0 }` while `#kinetic`/`#proof` are up; restore at the hero. The `.overlay` CSS class starts `visibility: hidden`.
2. **Do not bind the storefront's local “42 products” to the platform-wide `products` variable (521).** Keep real local data static; `products`/`shops` are for the platform stats (163 / 521). The first build showed “Browse our complete catalog of 521 products” — wrong.
3. **`om check` flags the cursor covering text.** Move the cursor to blank areas/icons, or hide it (`autoAlpha: 0`) when it is not doing something; don't leave it parked over a product name or nav label.
4. **A scale pulse on the storefront can overlap the topbar.** Use `scale: 1.035` (or `transform-origin: top`) instead of `1.06` for the hero/places pulse.
5. **The `.secret-strike` child needed CSS `transform: scaleX(1) rotate(-1.6deg)`** (not `scaleX(0)`) plus the GSAP `set(scaleX: 0)`/`fromTo` draw; with CSS `scaleX(0)` the draw stayed invisible. Verify with a still at 0.4 s (hidden) and 2.2 s (visible).
6. **`om sound` `arrange: 'auto'` picked the track's outro for the 30 s film** (film 20–30 s ← track bars 96–100, energy 0.00) and gave a bad energy curve (`proof -20.1 dB`). Setting `start: 0.37` plays the track's first 30 s straight (fades 28→30 s), giving the intended rise/dip/peak: hook -21.2 · claim -17.6 · connect -15.7 · places -16.0 · stop -17.2 · hero -15.9 · proof -15.2 · end -16.4 dB RMS. With `start`, `om sound` reports first bar line 0.00 s and 120 BPM; `OM.downbeat(n)` is in film time (bar 0 = 0.0, bar 2 = 4.0, bar 9 = 18.0, bar 13 = 26.0). The track's drop is at 4.0 s (the connect push) and the bar-9 main lift is the hero at 18.0 s.
7. **The `start` option disables arrange** — the film ends on the track's fade, not its natural ending. That was the right trade for this 30 s cut; note it in `treatment.md` when changing.
8. **`om qa` flags the end-card hold** (`26.6–29.97 s`) as still ≥1 s; that is a reading hold/end card and is fine. Keep the hold ≥ 1.5 s.
9. **Render time is slow in this environment.** A 30 s 1080p render took ~90–140 s without blur; the exec tool caps a foreground wait at 4m40s, so run `om render .` in the background and poll `get_output`. `--blur` (subframes) will be slower; if it times out, keep the latest complete `out/*-vN.mp4` (the renderer never overwrites previous versions).
10. **`om render` refreshes the soundtrack first**; after any timing/scene change, re-run `om sound` (or just `om render`). `om check` lists cuts >80 ms off a beat — the current film has 7/7 cuts within 80 ms.
11. **The brand logo file** is the circular `assets/logo.png` (from the site's icon), used on paper/end card; the site header uses a Lucide `Store` icon in a bordered square, which is recreated inline in the storefront UI. The logo is never redrawn.
12. **Signatures and `om share`:** `om render` draws the automatic signature; `om share` makes the ≤10 MB GIF and `out/share/share.md`. Never post anything yourself.
13. **`om share` regenerates `share.md`.** If you run it again after a final render, rewrite the post copy — the command restores the agent comment.
14. **`om qa` treats real dead air as a failure.** The POS-flow cut initially had six ≥1 s stills between its UI beats. The fix was not to shorten every hold; it was to give each waiting stretch continuous micro-motion (slow drift, pulse, progress line, cursor travel) so the viewer still feels the system working. Reserve stillness for deliberate reading holds and the end card.
15. **New films should be sibling projects, not edits in place.** `motion/visibleshelf-pos-flow/` reuses the launch film's real logo/product/music/font assets but keeps its own `storyboard.md`, `treatment.md`, `materials.md`, `index.html`, and `out/visibleshelf-pos-flow-vN.mp4` lineage.

## Replication checklist

```bash
# from repo root — use whichever film project you are building/editing
cd motion/<film-project>            # visibleshelf-launch or visibleshelf-pos-flow
OM=../../tmp/huashu-motion/cli/om.js

node $OM check .                    # must be 0 errors (warnings: fix or note)
node $OM sound .                    # writes assets/sound.wav + assets/music.beats.json
node $OM render .                   # → out/<film-project>-vN.mp4 (iterate)
node $OM render . --blur 3          # final polished export when wanted
node $OM qa .                       # no pops; stills only on reading holds/end card
node $OM qa . --sheet               # read the contact sheets
node $OM share .                    # GIF + out/share/share.md
# launch film extras: out/upload/ package + out/social/ kit + covers/*.html renders
node $OM learn harvest .            # keep what this film taught
```

When editing the film:

- Keep the single `index.html` contract, the scene labels, the `OM.music` `start: 0.37` and the `OM.sfx` calls.
- Re-run `om check` after any layout/overlay change; re-run `om sound` after any timing change.
- Do not add invented numbers, prices, reviews, or a fake Google screenshot. New copy must trace to the live site or the repo; add it to `materials.md`.
- If the user asks for a different format (9:16, 15 s, narration), use `om fork` / a new project and re-run the gates; `om voice --text` for system narration.
- If the user points at a frame in the studio, use `om inbox` → `om look` → minimal edit → `om done` (the upstream comment loop).

## Upstream version check

The huashu-motion clone is at `tmp/huashu-motion` (v0.6.1 at time of writing). If the upstream skill says to check for updates, run `git -C tmp/huashu-motion ls-remote --tags --refs --sort=-v:refname origin 'v*'` and tell the user only if a newer tag exists; do not auto-pull.
