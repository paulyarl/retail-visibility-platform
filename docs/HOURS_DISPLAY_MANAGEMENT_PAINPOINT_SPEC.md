# Hours Handling & Display Management — Pain-Point Narrative + Content Source Spec

**Status:** Source-of-truth content spec — every derivative asset (social posts, feature pages, video scripts) pulls claims, proof points, and copy fragments from here. Do not paraphrase claims without checking §3 first.

**Evidence audit:** 2026-12-27, against the current web/API implementations. This audit tightened the original draft: it corrects the surface count, separates engine output from what each surface actually renders, and blocks unconditional freshness/QR/holiday claims. Technical proof does **not** prove a Kloudz outcome, a production configuration, or a live-tenant metric.

**Origin:** Operator reflection, 2026-12-27 — "one key benefit Kloudz gained is robust hours handling and display management. Shopify's handling is all hacky, non-componentized. This platform has animated store status, a schedule grid, and status projection on store cards — a rare combination."

**Companion docs:** `docs/BUSINESS_HOURS_FEATURE.md` (schema, endpoints, flags) and `docs/HOLIDAY_SPECIAL_HOURS_SPEC.md` (special-hours behavior) are the technical references. This doc is the *narrative + content + claim-governance* layer. Where they disagree with current code, stop publishing the claim and record the discrepancy in §9.

**Audit delta:** C1–C29 now carry explicit claim boundaries. The inventory corrects the old "~19 surfaces" to **23 badge-rendering component files**, separates full engine labels from visible badge text, and gates universal freshness/QR/holiday/Shopify claims. The old unconditional claims were wrong or unprovable, not merely imprecise.

**Improvement register:** §9 contains **19 gaps** (G1–G19), with five **P0 launch blockers** (G1–G5), plus required owners, acceptance criteria, and a regression matrix. §10 adds the claim ledger, Kloudz evidence packet, and publish checklist. Treat open P0s as blockers for the affected claim, not as a requirement to delay an unrelated safe architectural story.

---

## 1. The pain point

"Are you open?" is a small question with an operations problem behind it. A merchant may have weekly hours, split shifts, holiday exceptions, and a temporary closure—and customers may encounter that information on a directory card, product page, storefront, map, QR landing, or assistant answer.

**The pain to prove, without assuming it is universal:** a stale or ambiguous answer can send a customer to a closed door, create avoidable calls/messages, and force staff to reconcile multiple surfaces. "Hundreds of times a week," "five places," "customers drove 20 minutes," and any causal outcome are hypotheses until Kloudz (or another named merchant) supplies evidence.

**Kloudz framing (fill before publishing):**

- [VERIFY] Kloudz's actual schedule complexity — late-night smoke-shop hours, holiday/seasonal variance, multi-period days?
- [VERIFY] What they used before (Shopify) and what broke — stale hours? customer complaints? manual edits per surface? Capture the setup/apps rather than attributing everything to Shopify core.
- [VERIFY] Any measurable outcome — fewer "are you open" calls/DMs, hours edits per month, successful GBP sync events, or raw/unique QR scans. Define the baseline, period, source, and denominator before citing any number
- [VERIFY] Approved quote or paraphrase from the owner, including permission to use the name/logo and the channel

Do not invent these numbers. Sections below carry `[VERIFY]` markers where real evidence is required; §10 turns them into an evidence packet.

---

## 2. The thesis

> Hours aren't just text on a page — they're a managed schedule that can drive a computed state across supported cards, with structured special hours, location-level overrides, and conditional Google write-back.

**The rare combination** (the three legs to prove, without assuming each is enabled everywhere):

1. **Animated live status** — a four-state machine (`open` / `closed` / `opening-soon` / `closing-soon`), each state with its own animation and a human-readable engine label ("Open now • Closes at 9:00 PM EST"). Some surfaces show the full label; the shared badge itself exposes it as the `title` beside a short state word.
2. **A real schedule grid** — 7-day week, today highlighted, multi-period days, special hours with dates and notes, timezone-aware formatting. The two display components differ: tenant-timezone status is not the same as viewer-local "today" highlighting.
3. **Status projection across the journey** — 23 badge-rendering component files, spanning supported directory cards, product surfaces, trending lists, directory entries, and storefront headers. The customer can see a state *before clicking*, when that surface is enabled and has status data.

Any one of these exists elsewhere. The defensible differentiator is the shared state model + management workflow + broad projection—not an unsupported claim that every route or tenant is identical.

**The kicker — the status can be shareable.** A QR-capable directory entry can encode its live entry URL, with `source=qr` added by the renderer. When `directory_entry.qr_enabled` and the relevant layout/config permit it, the merchant downloads the PNG, posts it, and scans land on current entry content rather than a baked-in hours image. The QR is a durable pointer; **the destination is only as current as its schedule, caches, and publication state**. *When enabled, store status is a QR scan away.*

---

## 3. Verified capability inventory

Every row below is confirmed in code as of the evidence audit. **"Exists" is not the same as "enabled for this tenant" or "visible on every surface."** Cite the safe wording, not the most expansive interpretation. File references are anchors, not permanent line numbers; re-run the proof before a campaign refresh.

| # | Capability | Proof | Claim boundary |
|---|-----------|-------|----------------|
| C1 | Four-state status with human labels — "Open now • Closes at 9:00 PM EST", "Closing soon", "Closed • Opens tomorrow at 9:00 AM", "Hours not listed yet" for a store with no configured hours | `computeStoreStatus`, `apps/api/src/lib/hours-utils.ts` and mirrored web implementation | These are **engine labels**. Closed-today cases can return only `Closed` or `Closed today (special hours)`; the no-hours case returns a distinct `unlisted` state with `Hours not listed yet` — neutral gray treatment, not the closed/red one, so "no schedule" never reads as "shut". See G1/G2. Do not promise a next opening on every closed state. |
| C2 | Animated badge — pulse (open), ping (opening/closing soon), bounce (closed); emoji + color + Mantine Badge | `apps/web/src/components/storefront/HoursStatusBadge.tsx` | The badge renders short defaults (`Open`, `Opening`, `Closing`, `Closed`). The full sentence is in `title` here, not visible badge text. Surfaces with `showLabel={false}` may render only the emoji. No badge-level `prefers-reduced-motion` handling is verified. |
| C3 | 30-minute "soon" thresholds — opening-soon / closing-soon fire within 30 min of the boundary | `hours-utils.ts` (`untilClose <= 30`, opening check) | The public status route uses a 900-second in-memory cache (despite a `// 5 minutes` comment); authenticated routes use a 5-minute cache. Browser caching adds more delay, so the visitor-visible transition is not an exact-boundary guarantee. Closing-soon remains `isOpen: true`. |
| C4 | Timezone-aware computation and labels — tenant timezone is used to derive the local date/time and abbreviation | `HoursStatusService.ts`; `hours-utils.ts`; `getTenantBusinessHours` in `business-hours-utils.ts` | Timezone falls back to listing state, then `America/New_York`; it is not independently verified against the street address. A merchant must confirm it. Abbreviation may vary by runtime locale. |
| C5 | Multi-period days and overnight ranges are represented; overnight tails are carried into the next day | `business_hours_list.periods`; `business_hours_special_list.period_index`; `hours-utils.ts` carried ranges | Storage/computation support is not universal editor/import support. The Google-paste parser currently keeps only the first range (G6), and `00:00–23:59` is not a true 24-hour model (G7). |
| C6 | Special hours are first-class rows — date, closed flag, custom open/close, note, `holiday_key`, `occasion_label`, `period_index`, `recurs_annually` | `business-hours.ts` `mapSpecialRow`; `business_hours_special_list` | `recurs_annually` is persisted/displayed metadata. There is no runtime recurrence expansion in the status resolver; users must apply/regenerate future dates (G3). |
| C7 | Holiday preset packs resolve dates server-side (`us_federal`, `retail_season`, `winter_holidays`) | `shared/holiday-presets.json`; `apps/api/src/lib/holiday-presets.ts`; `GET /tenant/:id/holiday-presets` | Packs supply candidate dates, not automatic closures. Applying a preset/filling hours and saving remains a merchant/operator action. |
| C8 | Non-active location status overrides hours and can carry closure reason, reopening date, and directory/storefront visibility metadata | `inline-tenant.ts` public status route; `business-hours.ts` authenticated status route; `utils/location-status` | Do not reduce this to `temporarily_closed`: `inactive`, `closed`, and `archived` also enter the non-active branch. Public cards can therefore say only `Closed`; directory visibility is a separate contract (G2/G8). |
| C9 | 7-day schedule grid — today highlight + "Today" chip, multi-period join, special-hours block | `apps/web/src/components/shared/BusinessHoursDisplay.tsx` | "Today" in this component is computed in the **viewer's** timezone, not the tenant's; special rows here cover today + 7 days. Use `BusinessHoursCollapsible` for the richer occasion-grouped display. |
| C10 | Collapsible hours card with weekly schedule and occasion-grouped special hours | `apps/web/src/components/storefront/BusinessHoursCollapsible.tsx` | It is open by default despite the component name. Its `compact` prop is layout density, not collapsed-by-default behavior. Times omit per-row timezone and append the abbreviation once in the weekly rows. |
| C11 | Google-paste import — paste a GBP "Hours" block into the shared editor path | `GoogleHoursPaste.tsx` + `lib/business-hours.parseGoogleHoursPaste` | Say **"paste → parse → review → save"**, not "one click, fully synced." The parser fills a one-range/day draft; split ranges take the first range; 24-hour becomes `00:00–23:59`; the caller saves and may sync later. Verify the resulting schedule before publishing. |
| C12 | Shared `BusinessHoursEditor` component is used in prospect/campaign/seed contexts; tenant settings uses a different `HoursEditor` plus the shared paste panel | `apps/web/src/components/business-hours/BusinessHoursEditor.tsx`; `apps/web/src/components/hours/HoursEditor.tsx`; `SpecialHoursCalendar.tsx` | Prove the exact four-hop journey in §10/G18 before claiming "one canonical editor across the funnel." A shared paste panel does not make the full editor, schema, validation, or save behavior identical. |
| C13 | Directory cards can fetch status and render a badge | `UnifiedStoreCard.tsx` (`useStoreStatus(listing.tenantId, true)`) | Public `useStoreStatus` fetches once per tenant ID; no polling. No status is not an error state—the badge may simply render nothing. Use "on supported directory cards," not "every card." |
| C14 | 25 source files currently reference `HoursStatusBadge`; 23 are render/usage files after excluding the badge itself and `SmartProductCard`, which only imports the type | `rg -l "HoursStatusBadge" apps/web/src`, audited 2026-12-27 | Publish **"23 badge-rendering components/files"**, not "~19 surfaces" or "every surface." A file count is not a unique user-facing route count and does not prove enablement/tenant-fit. Multiple files can render on one page. |
| C15 | In-flight promise dedup + 15-minute browser TTL + server status caches reduce repeated work | `HoursStatusService.ts`; `apps/api/src/routes/inline-tenant.ts` (`memoryCache`, 900 seconds); `business-hours.ts` (`CACHE_TTL`, 5 minutes) | There is no verified cross-card batch endpoint or SSR deduplication guarantee. Concurrent dedup does not mean sequential cache hits for 50 cards share one request. Public code uses an in-memory cache while write paths clear the cache-service key; say "built for grid-scale caching," not an unqualified "50 cards = 1 computation" or "edits refresh immediately" (G4). |
| C16 | Saving regular/special hours can fire capability-gated GBP regular + special sync; success stamps `last_synced_at` | `business-hours.ts`; `GBPBusinessInfoSync.syncBusinessHours` / `syncSpecialHours`; `isGBPHoursSyncAllowed` | Writes are fire-and-forget and can skip/fail. The save response does not prove Google has updated. "Synced to Google" must be qualified: "can sync when GBP is linked and capability-eligible; status is observable." Verify a live successful sync for claims. |
| C17 | Hours edits enqueue an hours-embedding refresh for the AI assistant | `business-hours.ts` → `BotKnowledgeEmbeddingService.refreshHoursEmbeddings` | This refreshes source knowledge; it does not guarantee every answer is correct. "Keeps the bot's hours knowledge current" is safe only with the eventual/async caveat and a live Q&A test. |
| C18 | Org `lock` mode rejects member regular/special-hours edits with 403 | `business-hours.ts`; `OrgPropagationPolicyService` | This proves governance on these write endpoints, not org-wide ownership of GBP, QR, embeds, or every downstream cache. Don't claim every location surface updates atomically. |
| C19 | Onboarding includes a `BusinessHoursStep` | `apps/web/src/components/onboarding/BusinessHoursStep.tsx` | Component presence does not prove completion, requiredness, or conversion. Say "hours capture exists in onboarding," not "every merchant starts with complete hours." It defaults to Mon–Fri `9:00 AM - 5:00 PM`, Sat/Sun `Closed`, so defaults are not proof of the merchant's real schedule. |
| C20 | Some hooks support periodic refresh | `useStoreStatusEnhanced.ts` (5-minute polling); `useStoreStatus.ts` (15-minute polling only for private scope) | **Do not claim live public cards poll every 5 minutes.** `useStoreStatusEnhanced` currently has no callers, and public `useStoreStatus` fetches once per tenant ID. Freshness must be tested at the actual surface (G4). |
| C21 | Directory QR can encode the canonical entry URL plus `source=qr`; PNG download is available | `TenantQRCode.tsx`; `entrySections.tsx`; layout-level `qr-share` zones | Say **"QR-capable when the directory QR option is enabled."** `qrEnabled` can hide it; status-panel mode can hide the shared/classic zone; the three non-classic layouts have their own gated renderers. It is not on every entry by default. |
| C22 | QR rendering supports resolution/logo/styling through resolved tier/purchase capabilities and merchant preferences | `StorefrontQrResolver.ts`; `TenantQRCode.tsx` | The generated filename is `qr-<downloadName>-<size>px.png`, with page-type prefix when supplied—not `directory-<name>-<size>px.png`. Export/error-correction/logo availability must be read from effective state, not inferred from tier name alone. |
| C23 | Directory QR scans are measured when a landing retains `?source=qr`; the hook records `consumer: 'merchant'` | `useQrScanTracking`; `entrySections.tsx`; `app/t/[tenantId]/settings/storefront-qr/analytics/` | "Measured" is not "measured well" or "drives sales." No dedupe across reloads, attribution window, bot filtering, unique-scanner definition, or conversion definition is established here. See G9. |
| C24 | The `TenantQRCode` family is reused across multiple surfaces | `rg TenantQRCode`; `app/i/[shortCode]/page.tsx` | Enumerate each surface's route/config before claiming receipts/promos/gallery support. Reuse of a component is not proof of live enablement. |
| C25 | `storefront_qr_logo` participates in the capability resolver and can unlock the `qr_logo` merchant preference | `StorefrontQrResolver.ts`; `TenantQRCode.tsx`; capability-resolution path | The resolver receives a feature bag; this document does not independently prove the exact tier/addon/admin-grant source for a given tenant. Verify effective entitlement + merchant pref + tenant logo + export size together. |
| C26 | QR resolution, styling, custom colors, gradients, analytics, and content-type keys are independently represented in effective state | `StorefrontQrResolver.ts`; `TenantQRCode.tsx` | "Independently purchasable" is a commercial packaging claim, not established by a resolver. Confirm catalog SKUs/tier mapping before using that phrase. Styled output may be delegated to `StyledTenantQR`. |
| C27 | Public status endpoint handles location override, canonical hours fallback, special hours, and status cache | `apps/api/src/routes/inline-tenant.ts`; `getTenantBusinessHours` | Canonical `business_hours_list` falls back to seed listing/profile hours only when periods are empty. This is why an unclaimed seed need not render a false "Closed." Do not describe all sources as one synchronized store. |
| C28 | Special-hours editor validates equal endpoints, same-date overlap, and stamps ordered `period_index` values | `apps/web/src/components/hours/SpecialHoursCalendar.tsx` | This is client-side editor validation, not proof of a database/API invariant for all write paths. Overnight overlap handling treats post-midnight as the following day. |
| C29 | Next-year preset regeneration copies keyed holiday templates into the next year for review/save | `SpecialHoursCalendar.tsx` (`repeatNextYear`) | It adds missing dates to the editor; it does not save automatically, does not move manual non-keyed rows, and can choose one row as the template. "The page remembers" is unsafe without this workflow. |
| C30 | Multi-day continuous specials — `end_date` on a special row makes an open row a continuous interval (`date @ open` → `end_date @ close`) and a closed row a closed span over every covered date | `business_hours_special_list.end_date` (migration 454); `expandSpecial` in `hours-utils.ts` (both mirrors); `SpecialHoursCalendar` Multi-day toggle | The engine expands a span into per-date rows, so the label names the real close day ("Closes Sunday at 6:00 PM EST") or "Closed through Sunday", never an all-day-close at midnight. GBP sync converts spans to per-day open→close segments — a middle day renders as an all-day period, not one literal interval; claims show the per-day wording. `end_date` must be after `date` or the row stays single-day; a single 24-hour *day* is still G7 territory. |

### The Shopify contrast (unverified competitor framing — gated)

**Not yet verified.** This document has not audited Shopify core, a representative theme, installed apps, or Kloudz's actual prior stack. Do not publish categorical claims such as "Shopify gives you only a text box," "it cannot sync," or "no app ships all three." Shopify's native data model, theme behavior, app extensions, and GBP integrations can vary by setup and change over time.

**Safe architectural contrast until a competitor review is attached:**

> VisibleShelf models a weekly schedule, special-date rows, and location-level availability as structured data, computes a display state, and projects that state into supported cards and storefront surfaces. The pitch is the integrated operating model, not a claim that no other tool can solve an individual piece.

If a competitor comparison is required, capture the theme/app/setup, date, source links or screenshots, and the exact tested behavior; keep paid copy on the architectural contrast unless legal/editorial approves the comparison. "A text field where a state machine should be" remains a positioning line, not a verified statement about every Shopify store.

---

## 4. Message hierarchy

- **Headline:** Your hours are a state, not a string.
- **Subhead:** One managed schedule, computed in your configured timezone and projected across supported cards and storefronts—with structured special hours and optional Google write-back when the connection and capabilities are on.
- **Proof ladder (pick 2–3 per asset; obey each claim boundary):**
  1. "Open now • Closes at 9:00 PM EST" is a human-readable engine label, not a boolean; show a surface that actually renders it (C1/C2)
  2. **23 badge-rendering component files** span directory, product, trending, entry, and storefront code paths; this is not a count of unique pages (C14)
  3. Paste Google hours into a draft → review split/24-hour days → save → optionally sync to an eligible linked GBP (C11 + C16)
  4. Multi-period and overnight computation, special-date rows, holiday date presets, and configured-timezone labels (C4–C7)
  5. One save path can trigger GBP sync and refresh the assistant's hours knowledge; both are async/conditional and need live verification (C16/C17)
  6. When directory QR is enabled, a downloaded PNG points to the live entry with scan attribution—not to hours frozen inside the image (C21–C23)
  7. Logo, styling, resolution, and analytics are resolved from effective QR capabilities + merchant preferences; packaging language must match the catalog (C22/C25/C26)
  8. A special date can outlast the day — a continuous event holds the open state until its end-date close ("Closes Sunday at 6:00 PM EST"); a closed span names the reopening (C30)

---

## 5. Copy bank — graduated lengths

All fragments are draft-grade; `{{verify}}` = needs a real number/quote from §1 before publishing. **Copy rewrite note:** replace any lingering "every / always / forever / automatically / free / one-click" wording with the qualified forms below before use. The older fragments in §5h and the channel matrix are angle seeds, not pre-cleared claims.

**Distribution mechanic — a live QR can ride an asset.** Use the merchant's directory QR only when `qrEnabled` is true on the published entry and the layout renders it. Use a platform demo QR only after verifying its canonical slug, state, and owner. Put `source=qr` on the destination and test it on the actual channel: feeds, stories, video end-cards, and print all crop differently. A QR works only when the user can scan the medium; do not say "no link sticker needed" on a phone-only IG story. QR scans measure landings, not guaranteed sales. Keep a visible fallback URL and alt text for accessibility/repairs.

### 5a. One-liners / hooks

- Your store's hours are more than a text field. They're a computed state.
- "Are you open?" can be answered on supported cards before anyone clicks.
- Hours built to know what time it is in your configured timezone.
- Open, closing soon, closed — computed and projected across 23 badge-rendering components.
- Structured hours: a schedule, special dates, and a live display state.
- Your schedule, managed once and projected to supported storefront, directory, and product surfaces.
- Holiday presets give you the dates; you set the hours and save them.
- A 48-hour event doesn't flip closed at midnight — the badge keeps the real close.
- "Closed through Sunday" — a multi-day closure that names the day it ends.
- When directory QR is enabled, the answer is a scan away.
- Download the QR once. It keeps pointing at your current entry—not a frozen hours image.
- The QR isn't a screenshot of your hours. It's a link to the live entry.
- Change the schedule once; supported surfaces read the updated source as their caches refresh.
- With the right QR capabilities and settings, your logo can travel inside your QR.
- Scan the demo. Check the state. Verify the time.
- Every demo should prove the feature—not just describe it.
- The "why didn't we think of this" utility: a schedule that computes a state.
- Obvious in hindsight — "are you open" was never a text-field problem.

### 5b. Short post (X / Threads, ~280 chars)

> Your hours are more than a text blob.
>
> VisibleShelf computes open, closing-soon, opening-soon, and closed states for supported cards and storefronts.
>
> Paste your Google hours into a draft, review it, save, and—when GBP is linked and eligible—sync back.
>
> "Open now • Closes at 9:00 PM EST" is the kind of sentence the engine can produce; show it on a surface that renders it.

**QR variant:**

> Your directory can carry a QR code that opens your live entry—not a screenshot of your hours.
>
> When QR is enabled, download it from your directory page and test it on the channel or print piece where you'll use it.
>
> Scans land on the current entry with `source=qr` attribution.
>
> One pointer. Current schedule. No hours baked into the image.

### 5c. Medium post (LinkedIn company page / FB / IG caption)

**Draft — publish only after the §10 evidence pack is complete for the claims in this asset.**

> "Are you open?" is a recurring customer question. The operational problem is not just answering it—it is keeping the answer consistent when the schedule changes.
>
> VisibleShelf treats hours as structured schedule data: weekly periods, special-date rows, and a location-level availability override. It computes four display states in the configured timezone and projects them into supported cards and storefront surfaces.
>
> The management workflow is paste → parse → review → save. Holiday packs provide dates to configure, not automatic closures. When a linked Google Business Profile is capability-eligible, saves can write regular and special hours back; the assistant's hours knowledge can refresh asynchronously too.
>
> For merchants, the point is simple: manage the schedule as data, then inspect what customers see on the surfaces that matter—directory card, product surface, entry page, storefront, and, when enabled, a QR destination.
>
> {{verify: Kloudz line — only the schedule complexity, prior workflow, and observed outcome that the owner has approved.}}

### 5d. Long-form lede (LinkedIn article / blog / changelog)

**"Are you open?" is an operations question disguised as a simple line of text.**

> Hours look simple until the real world gets involved: timezones, post-midnight closes, split shifts, holiday exceptions, and temporary closures. The implementation choice is not merely where the text lives—it is whether the schedule can drive a state, a grid, and an operational workflow.
>
> VisibleShelf's answer is a shared hours model: weekly periods, special-date rows, and a location-level override feed a four-state engine. The engine's label is projected into supported cards and storefronts; the same management path can update a linked Google profile and refresh assistant knowledge when the tenant is eligible.
>
> Here's where the architecture helps—and where the current caveats are.

*(Walk the state machine → schedule grid → projection → conditional sync. Use the §9 test matrix as the honesty check. Close with Kloudz only after §1 and §10 are complete.)*

### 5e. Feature-page section copy (/features or platform pages)

**Hours that stay connected to the schedule**

> Set weekly periods, add special-date hours, or paste a Google block into a draft for review. VisibleShelf computes a four-state status in the configured timezone and projects it into supported directory, product, entry, and storefront surfaces.

> - Animated open / opening-soon / closing-soon / closed states, with human-readable labels on surfaces that render them
> - Multi-period and overnight computation; special dates with notes and holiday date presets
> - Multi-day specials: a continuous event stays open to its end-date close; a closure spans dates and names the reopening (GBP receives per-day segments)
> - Non-active location status with optional closure reason and reopening date
> - Optional, capability-gated Google Business Profile write-back and asynchronous assistant-hours refresh
> - Directory QR when enabled: a downloadable pointer to the entry, with `source=qr` attribution
> - Logo, styling, resolution, and analytics options driven by effective QR capabilities and merchant settings
> - Org `lock` governance for regular and special-hours edits

*Publish notes:* link this block to a tested tenant, not a mockup. If a listed surface/option is disabled for that tenant, either enable it for the demo with approval or remove the visual claim. "Live" means subject to the documented cache/poll behavior, not instant on every page.

**Merchant-voice prompts — NOT testimonials.** These are interview prompts for obtaining real quotes, not publishable copy. Replace every line with the owner's actual words and workflow evidence, or label it clearly as illustrative platform copy; never put quotation marks around an unattributed draft. Ground each retained line in §1 and §10.

> "Walk me through the last time you changed your hours."
>
> "What do customers see on your store card right now? Can we record it?"
>
> "Show us a late-night or split-shift day and how you enter it."
>
> "How do you handle Thanksgiving or another special date each year?"
>
> "When the store closed unexpectedly, where did you put the reason and reopening date?"
>
> "Can we verify the Google and assistant results after that hours change?"
>
> "Where have you posted the QR, and what does a scan open on your phone?"
>
> "Is your logo enabled in the QR settings, and may we show that export?"
>
> "{{verify: Kloudz owner quote — the real one always beats the written ones}}"

**Voice rules for this variant:** short sentences, concrete times/places ("Friday nights," "Instagram," "the door"), no platform jargon (never "capability," "resolver," "sync" — merchants say "it just updated"), and no invented outcomes. Map each approved line to C1, C11, C5, C6/C7/C29, C8, C16/C17, C21/C23, and C25 in order. If the actual workflow exposes a gap, keep the gap visible rather than scripting around it.

### 5f. Hashtag bank — grouped, mix by channel

Pick 3–5 for LinkedIn/X, 5–10 for IG/TikTok — never the wall. One branded tag + one or two from each relevant group.

**Branded (always-on):**
`#VisibleShelf` `#VisibleShelfDirectory`

**Feature-core:**
`#StoreHours` `#OpenNow` `#BusinessHours` `#LiveStatus` `#ScanToShare` `#QRcode` `#QRcodeMarketing`

**Pain point / angle:**
`#AreYouOpen` `#NeverClosedOnGoogle` `#HoursThatWork` `#RetailTech` `#SmallBusinessTools`

**Audience:**
`#LocalBusiness` `#ShopLocal` `#SmallBusinessOwner` `#RetailLife` `#SmokeShop` `#ConvenienceStore` `#MainStreet`

**Adjacent reach (use sparingly, 1 max per post):**
`#LocalSEO` `#GoogleBusinessProfile` `#DigitalStorefront` `#RetailMarketing` `#Ecommerce`

**Platform notes:** IG Reels/TikTok — lead with `#SmallBusiness`/`#LocalBusiness` + one niche tag (`#SmokeShop` for Kloudz-voiced content), branded tag last. LinkedIn — 3 max, drop the playful ones. X — 1–2 max, `#AreYouOpen` reads natively. `#OpenNow` and `#ScanToShare` are ours to own — use consistently so they accumulate.

### 5g. Short video / TikTok / Reels / Shorts — script beats

**15s — "The text blob"**
1. (0–3s) Screen: a plain schedule line. VO/text: "Hours are more than a line of text."
2. (3–8s) Cut to a directory grid with supported badges/short labels. Text: "One schedule, projected into the journey." If the captured surface does not visibly render the full sentence, do not overlay it as if it did.
3. (8–15s) Use a staged test clock/tenant or two separately recorded states. Text: "The engine knows the configured store time." Do not wait on a live 30-minute edge and do not imply the public card is guaranteed to flip at the exact boundary; cache/poll timing is part of the test.

**30s — "One paste"**
1. Hook: "Start with the hours block you already have."
2. Show Google paste → parse → **review** the populated grid. Include a split-range or 24-hour fixture so the caveat is visible; correct the draft before save.
3. Show the badge on a supported store card.
4. Show a verified GBP sync result/timestamp only for an eligible linked test tenant. Text: "Managed once. Projected across supported surfaces; Google sync when connected and eligible."
5. CTA card + caption notes on cache/enablement.

**60s — "Are you open?"**
1. Hook: customer POV — label it **dramatization**, not a Kloudz quote: "I drove 20 minutes. They were closed." Use the real customer story only if Kloudz supplies one.
2. The state machine: four states, animated; name the fixture/test clock.
3. The grid: tenant-local today highlighted, special hours with a note.
4. The projection: badge on directory → product surface → storefront, with the actual full/short labels at each stop.
5. The sync: only with live evidence, show GBP save→result and a bot answer after refresh; otherwise say "conditional write-back + async knowledge refresh" and show the pending/eligibility state.
6. {{verify}} Kloudz outro only after §1/§10: "Kloudz — open late, right on time." Otherwise use "Set the schedule. Verify the surface."

**20s — "The QR that knows"**
1. (0–4s) Phone POV: QR code on a scannable print piece or a second-device feed. Text: "This QR opens the live entry—not a frozen hours image."
2. (4–10s) Scan → directory entry loads → show the actual badge/label on that entry. Include the URL/landing only if it is customer-safe.
3. (10–16s) Show two separately captured states (for example 8:45 and 9:15) and disclose "recorded at two times; status refresh is subject to cache/poll timing." Do not imply the same static card flips instantly.
4. (16–20s) Text: "One pointer. Current entry." → merchant downloads from an entry where QR is enabled. Put the fallback URL in the caption.

**Production notes for motion work:** use `platform-motion-video` / `product-demo-video` skills; the badge's own animations (pulse/ping) should carry the motion — don't fake it in After Effects, screen-record the real CSS.

### 5h. Per-state angles — four schedule states, plus the honest fifth

The badge isn't one feature; it's four different conversations — plus a fifth that answers before any schedule exists. Each state is its own angle, its own emotion, its own post. Content series framing: **"The four states of open"** (the schedule states), with `unlisted` as the standalone pre-schedule post.

| State | Customer moment | Angle | Animation reads as | Copy seed |
|---|---|---|---|---|
| **open** | "Can I go now?" → yes | Reassurance — the default invitation. The pulse reads as alive; do not infer sales lift. | `animate-pulse` — steady, breathing, alive | "The green dot is a computed state, not decoration." / "Open on the surfaces that are connected to your schedule." |
| **closing-soon** | "Can I still make it?" | Urgency — a real boundary approaching (30-min engine threshold, C3), not a fabricated countdown. Cache delay means "closing soon" can also appear at/just past close in some paths; test it. | `animate-ping` — a signal going out | "It's 8:45. The schedule is already inside the 30-minute window." / "Real closing time, computed—not a fake timer." |
| **opening-soon** | "Should I wait / come back shortly?" | Anticipation — a scheduled opening within 30 minutes. It does not know whether staff/lights are actually ready. | `animate-ping` — waking up, warming up | "Opens at 9. At 8:35, the entry can say opening soon." |
| **closed** | "When can I come?" | Next-step potential. The regular-hours path can include the next opening, but special-closed/location-closed paths may stop at "Closed" (G1/G2). | `animate-bounce` — playful; see §8 note on stills | "Closed • Opens tomorrow at 9 AM" only for a fixture where that exact label is verified. Otherwise: "Closed—with the weekly schedule one tap away." |
| **unlisted** | "Is it open? Nobody has said." | Honesty — a distinct neutral state before any schedule exists; never borrows red "closed," and doubles as a claim/hours-set nudge on unclaimed surfaces (C1). | none — static gray | "No schedule, no guess — 'Hours not listed yet' until the merchant sets them." |

**Meta-angle:** the differentiator is a shared state model, not a claim that the page is "never wrong." Timezone configuration, stale inputs, caches, and missing hours can all make a state unhelpful. Show the management path that fixes the input, not just the pretty badge.

**Series hooks (one post per state, or a 4-slide carousel):**
- Slide/post 1: green pulse — "State one: open, computed from the schedule."
- Slide/post 2: orange ping — "State two: the close is inside the 30-minute window."
- Slide/post 3: blue ping — "State three: the next opening is inside the 30-minute window."
- Slide/post 4: red — "State four: closed. Show the next opening only when the engine actually returned it."

**Campaign math:** four states × 23 badge-rendering component files = a content matrix to test, not 92 unique pages or 92 guaranteed placements. Pick the surfaces that matter to the merchant and capture the real enabled tenant.

**Per-state tags** (mix with §5f audience/branded tags — one state tag per post):

| State | Tags |
|---|---|
| open | `#OpenNow` `#WereOpen` `#ComeOnIn` |
| closing-soon | `#ClosingSoon` `#LastCall` `#DontMissIt` `#GetHereBefore` |
| opening-soon | `#OpeningSoon` `#SeeYouAt9` `#DoorsOpen` |
| closed | `#SeeYouTomorrow` `#BackAtIt` `#OpenTomorrow` |

`#WereOpen` and `#OpenNow` carry the series — `#LastCall`/`#DontMissIt` already have urgency culture on TikTok/IG.

---

## 6. Visual evidence — shot / screen-record list

For screenshots, b-roll, and feature-page imagery. **The components exist today; a shot is not evidence until it is captured on a named environment and tenant with the relevant options enabled.** Use synthetic fixtures for adversarial edge cases and a real demo/Kloudz only for production proof. Record build/date, tenant slug, timezone, viewport, URL, capability/config state, and whether the clock or fixture was staged.

- [ ] Directory grid with supported cards in mixed states; capture short badge text and full label separately where both exist
- [ ] Badge close-up in each state: pulse / ping / bounce; also capture the `animate={false}` / reduced-motion treatment after G10 lands
- [ ] A state transition with the exact engine boundary and observed display boundary recorded (cache/poll delay visible in the notes)
- [ ] `BusinessHoursDisplay` grid — tenant-vs-viewer "today" case, multi-period day, special-hours block
- [ ] `BusinessHoursCollapsible` on a storefront sidebar, including collapsed/expanded behavior and mobile wrapping
- [ ] Google paste → parse → populated draft → review/edit → save. Include split-range and 24-hour fixtures so the limitations are not hidden
- [ ] Special-hours editor with holiday preset picker and next-year regeneration review/save (`C29`)
- [ ] Non-active location status with reason + reopening date on both a public entry and card; note any directory visibility change
- [ ] Same tenant's status on: directory card → product surface → storefront header, with the actual label/short badge at each stop
- [ ] {{verify}} Kloudz's actual storefront + directory card in production, with approval to publish the tenant's name/data
- [ ] `qr-share` zone only when the chosen entry/layout is enabled; capture disabled state as evidence for G8
- [ ] Downloaded QR PNG at the actual entitled resolution; record logo capability + merchant pref + filename (`C22/C25`)
- [ ] Phone-scan → entry loads → badge/label visible, with a second device, `source=qr` preserved, and fallback URL captured
- [ ] Styled QR variant if enabled; check logo/scan reliability at the final print/export size, not just on-screen
- [ ] QR scan analytics page — define unique scans vs raw events, date range, bots/reloads policy, and timezone before citing a metric
- [ ] Keyboard/screen-reader pass: status text/aria label, tooltip-only information, QR alt/fallback, and reduced-motion behavior
- [ ] Mobile narrow viewport and long-label cases: split shifts, `Closed today (special hours)`, location reason, reopening date, non-English/long note
- [ ] Cache invalidation proof: edit hours → public API → each target surface, with time-to-visible recorded (G4)

---

## 7. Channel adaptation matrix

| Channel | Length source | Angle | Notes |
|---|---|---|---|
| X / Threads | 5a–5b | "state not a string" contrarian hook | Use two recorded states, not an implied exact-time flip. 1–2 tags; no unverified metrics. |
| LinkedIn company | 5c | engineering-crafted UX, merchant pain | No named competitor or categorical Shopify claim without the §8 evidence pack. |
| LinkedIn article | 5d | architecture-as-differentiator essay | Include caveats + link to a reproducible demo; avoid "most platforms answer with a string" unless researched. |
| FB / IG | 5c trimmed | customer POV | A carousel of four states must show real labels; do not script next-opening copy for closed-today/no-hours cases. |
| TikTok / Reels / Shorts | 5g | demo-driven, text overlays | The previous matrix pointed to hashtags (5f); use scripts 5g. "15s performs best" is a hypothesis to test, not a fact. |
| /features page | 5e (+approved voice variant) | capability bullets, proof-linked | No merchant quotation marks until an approved quote exists. Capture every listed surface in the release. |
| Sales / outreach | 5e + C11/C16 | "paste, review, save; sync when eligible" | Verify GBP eligibility and show the actual sync result—never "live everywhere" as a guarantee. |
| Upsell / upgrade prompts | C25–C26 | logo + styled QR as the visible gain | Confirm SKU/tier packaging before "free," "purchase," "upgrade," or "one-tap." Never imply a free QR exists for a tenant whose `qrEnabled` is false. |
| IG story / physical print | QR PNG + 5a QR lines | "a pointer, not a frozen hours image" | Test on the actual medium; on a phone story, provide a link sticker/fallback rather than asking the user to scan the same screen. |
| In-store / door decal | QR PNG | "scan to open the current entry" | Add human-readable short URL, opening schedule fallback, and a print-size scan test. Avoid "always right" if the schedule can go stale. |
| Case study | 5d + §1 | Kloudz before/after | Blocked until §1 [VERIFY], §10 evidence pack, and owner approval are complete. |
| Analytics report | C23 + §10 measurement plan | what scans actually mean | Blocked until raw-event vs unique-scan definitions, date range, and data quality are documented. |

---

## 8. Claim discipline

- Claims C1–C30 are code-verified only within their stated boundaries. The 23-component count and 30-minute engine threshold are exact as of the audit; **unique surface count is unverified**, cache timing varies, and a code path is not proof of tenant enablement.
- Replace banned absolutes—**every, all, always, forever, never wrong, automatically, one click, live everywhere, free, independently purchasable**—with the qualified wording in §3–§5. If the sentence would be false for one disabled tenant or one cache window, rewrite it.
- "Live" means "computed from the current source subject to the documented cache/poll path." It never means real-time guaranteed on every device. Never edit a recording to imply an exact transition the surface did not show.
- The status answers "what do the shared hours say," not "is the door open right now." It reflects the configured schedule plus special dates and location status — a store closed unexpectedly still shows the schedule's answer until the merchant updates it. Never claim the badge knows physical reality; the honest frame is that temporary closures and special dates are how reality gets back in.
- The full engine label and the visible badge text are different claims. Cite the surface that renders the sentence, not only `HoursStatusBadge`, which puts it in `title`.
- Kloudz specifics are **[VERIFY]** — no fabricated metrics, quotes, outcomes, or merchant-voice testimonials. If evidence can't be obtained, ship the feature story without the case-study wrapper.
- Competitive framing stays architectural ("a string vs. a computed state") until a setup-specific comparison exists. No named-competitor disparagement in paid/boosted content.
- The badge's `closed` state uses `animate-bounce`; `prefers-reduced-motion` and a screen-reader text alternative are open G10 requirements, not implicit product facts. `animate={false}` is a capture prop, not evidence that the public default respects a user preference.

---

## 9. Gap register — close before making the stronger claim

**Priority definitions:** **P0** = blocks public launch of the related claim or risks showing a customer the wrong availability. **P1** = blocks scale/paid campaign or the case-study metric. **P2** = improves differentiation, maintainability, or proof quality. Gaps are product/spec work items, not permission to describe the desired behavior as shipped.

| ID | Pri | Gap + customer/content risk | Required improvement | Owner | Done when |
|---|---|---|---|---|---|
| G1 | **P0** | **Special hours do not reliably win over regular hours.** `computeStoreStatus` checks regular ranges first, then specials. A special open day can be reported open inside regular hours even when the special window differs; a special-closed day returns `Closed today (special hours)` without a next opening. The engine also supports both a day-map and `periods`; the API builds both, but the engine uses `periods` exclusively when present, so fixture tests must exercise the real shape. | Define precedence explicitly: a non-empty special-date set replaces that date's regular schedule; closed special is terminal for that date; overnight tails are handled by service date. Collapse dual regular representations or define one canonical form, then implement once in the shared API/web engine or make web consume API output. | Hours/API + Web | Fixture matrix in §9.1 passes in both API and web using the real `{timezone, periods, special}` payload: special shorter day, special longer day, special split, closed special, special overnight into a regular morning, location override. Add a direct legacy day-map fixture too. Closed-special UI has a defined next-step label. |
| G2 | **P0** | **The "closed state always sells the next visit" promise is false.** Special-closed and no-hours cases return no next opening; non-active location can return only `Closed`; location visibility may remove the entry. | Add a `nextOpenAt`/reason code to the status contract where knowable; distinguish `temporarily_closed`, `closed`, `not_configured`, `no_upcoming_hours`, and ordinary closed. Keep closure/visibility governance ahead of marketing. | API + Product | Every branch returns a documented state/label/next action; card/entry tests cover special-closed, no-hours, inactive, closed, archived, and reopening date. No "never a dead end" copy without the next action rendered. |
| G3 | **P0** | **Annual recurrence is not automatic.** `recurs_annually` is stored but the resolver reads exact dates; next-year regeneration is a manual editor action and does not auto-save. | Either implement deterministic annual materialization (with holiday-rule resolution and idempotent writes) or rename the flag/UI as a review aid. Add year-boundary tests and an explicit last-generated-year indicator. | Hours/API + UX | A tenant with a keyed annual holiday has next year's rows without re-entry, or the UI clearly says "not yet generated"; Dec 31/Jan 1 and movable holidays pass; no silent stale year. |
| G4 | **P0** | **Freshness is inconsistent.** Public `useStoreStatus` fetches once, the 5-minute enhanced hook has no callers, and server/client caches differ. Exact 30-minute transitions and "change once, right everywhere" are not guaranteed. | Establish a surface freshness SLO; use visibility-aware polling/revalidate-on-focus where live status matters, invalidate server cache on every write path (including org propagation/location status), and expose `computedAt`/`staleAt` in the API. | Web + API | For each target route, record p50/p95 time from save/boundary → correct visible status. Public no-reload behavior either meets the chosen SLO or copy says "after refresh/cache expiry." All mutation paths invalidate the same cache namespace. |
| G5 | **P0** | **Three sources of truth can disagree.** `business_hours_list`, seed listing/profile fallback, and `tenant_business_profiles_list.hours` coexist; status uses canonical-only-if-nonempty fallback while GBP reads canonical directly. | Define source ownership per tenant state (seed vs claimed), deterministic precedence, and a drift detector/repair path. Return `source`/`sourceVersion` in public status; mark fallback data as unverified for claims. | Data/API | A fixture with conflicting stores resolves by the documented rule on status, grid, GBP sync, and assistant refresh; drift is observable; editing the intended source updates all intended projections. |
| G6 | **P1** | **Google paste loses split ranges and rich exceptions.** `parseHoursLine` keeps only the first range and returns a one-period/day model; special hours, notes, holiday keys, and timezone are not parsed. | Add preview warnings and a multi-period/date exception model to the parser. Never silently discard additional ranges. Preserve original text for audit; require review before apply. | Web/Hours UX | Parser fixtures cover two ranges/day, overnight, closed, 24h, holidays, notes, malformed text, and day ranges. Discarding any token produces a visible warning; "split shifts included" is true for the import path or explicitly scoped out. |
| G7 | **P1** | **`Open 24 hours` is modeled as `00:00–23:59`.** That leaves a one-minute closed gap and cannot express a true 24-hour service day. | Add explicit `is24Hours`/all-day semantics (or equivalent) through editor, status, grid, GBP sync, and display; handle DST and midnight labels deliberately. | API + Web | A 24-hour fixture is open at 23:59, 00:00, and across DST transitions; no "closes at 11:59 PM" copy; GBP conversion is tested. |
| G8 | **P1** | **QR availability is configuration-dependent, but the content implied universal availability.** `qrEnabled`, layout zones, status panels, and styled/classic branches differ. | Build a surface/eligibility matrix (directory entry layout × status panel × QR option × capability × merchant pref). Return one resolved reason code for hidden/fallback states. Capture it in the demo checklist. | Directory/QR + Content | Each of the four entry layouts is tested in enabled/disabled/status-panel states; published claims match actual rendering; QR upsell never precedes base availability. |
| G9 | **P1** | **QR analytics are raw landing events, not a case-study metric.** The hook fires once per page load with `source=qr`, but reload duplication, bots, unique scanners, attribution, and conversions are not defined in this spec. | Define the event contract and dedupe key, timestamp/timezone, source/medium/campaign dimensions, consent/privacy posture, retention, and conversion linkage. Add dashboards with raw vs unique counts and data-quality notes. | Analytics + Data | A test scan lands once per the dedupe rule, survives navigation/QR rendering, and reconciles to dashboard totals; Kloudz metric has date range, denominator, and "not sales attribution" caveat unless conversion proof exists. |
| G10 | **P1** | **Motion/status accessibility is unproven.** The badge uses emoji/color/animation; full labels may be tooltip-only; no badge-level reduced-motion handling was verified. | Add a text alternative that exposes the full label to assistive tech without requiring hover, `prefers-reduced-motion` CSS/behavior, non-color state cues, and accessible QR fallback/alt text. Review contrast for filled/light variants. | Web/Design System | Keyboard + screen reader get state and full label; reduced motion disables pulse/ping/bounce while preserving state; mobile/touch does not hide critical information in `title`; WCAG contrast checks pass. |
| G11 | **P1** | **"23 components" is not a verified route inventory.** Counting files can overstate distinct surfaces and hide tenant-specific conditional rendering. | Create a machine-readable route/surface manifest: route, component, visibility predicate, data source, refresh mechanism, full-label vs short badge, and test owner. | Web Platform + Content | The manifest drives a smoke suite and replaces file-count copy with an exact route count; every route in the campaign has a passing screenshot/test. |
| G12 | **P1** | **Mutation side effects can be reported as success before they settle.** GBP sync and bot refresh are fire-and-forget; GBP failure/skip is not represented in the save response. `last_synced_at` is not a universal success signal. | Return/persist per-channel sync state (`pending/success/skipped/failed`, attempted_at, error code), retry/backoff, idempotent propagation, and a merchant-visible repair action. | Integrations/API | A demo save can prove pending→success, and a forced GBP failure shows actionable failure without blocking the local save. Assistant refresh has a completion marker and smoke question. |
| G13 | **P2** | **Client validation is not a shared invariant.** Special editor catches equal/overlap, but direct API/import/org propagation paths may not. Timezone fallback can be wrong for multi-zone states. | Validate periods server-side: canonical time format, open≠close unless explicit 24h, overlap/adjacency rules, timezone IANA validity, special precedence, and bounded periods/dates. Require confirmation when inferred timezone is ambiguous. | API/Data | All write paths reject the same invalid fixture; multi-zone state fixtures require a merchant choice; API errors are actionable; fuzz/property tests cover overnight ranges. |
| G14 | **P2** | **Kloudz evidence has no artifact schema or owner.** The original spec lists questions but no collection method, baseline, sample size, or consent. | Create the §10 evidence pack: approved quote, schedule screenshots, prior workflow, production URLs, sync/bot test, analytics export, baseline/period, and owner sign-off. | Content/CS + Kloudz owner | §1 and §10 are complete, every number maps to an artifact, and owner approval is attached. Otherwise publish feature-only, without Kloudz attribution. |
| G15 | **P2** | **The Shopify comparison is unverified and likely to be challenged.** Core/theme/apps/setup vary. | Attach a dated, setup-specific comparison or remove the competitor from copy. Lead with the tested architecture, not a categorical universal. | Content/Product Marketing | Every competitor sentence has a reproducible source and setup; paid copy uses only the approved architectural contrast. |
| G16 | **P1** | **Schedule grids can disagree about "today" and upcoming exceptions.** `BusinessHoursDisplay` computes the today highlight in the viewer's timezone, while status uses the tenant timezone; its simple special list covers only today + 7 days. | Use a shared tenant-date formatter for status/grid, label the timezone basis, and make the upcoming horizon deliberate (7-day quick view vs occasion planner). Add empty/closed/all-day distinctions and overflow behavior for long notes. | Web/Hours UX | A viewer in a different timezone from the tenant sees the same service date for status and grid; upcoming 8/30/45-day fixtures follow the documented horizon; no wrong "Today" chip. |
| G17 | **P1** | **Onboarding hours are a separate, prefilled one-range/day string model.** `BusinessHoursStep` defaults to Mon–Fri 9–5 / weekend Closed and has no shared multi-period editor. Defaults or fallback conversion can be mistaken for real merchant input. | Mark defaults as editable suggestions, require explicit confirmation, track provenance (`default` vs `merchant_entered` vs `imported`), and test the full onboarding→canonical/profile→public status path. Add multi-period handoff or a clear "configure later" state. | Onboarding + Data/API | A new tenant is not reported as having a verified real schedule until the user confirms it; defaults, empty, overnight, split, and timezone fixtures converge to the same source; completion analytics distinguish default acceptance from entry. |
| G18 | **P1** | **"One canonical editor" is only partially true.** `BusinessHoursEditor` covers prospect/campaign/seed contexts, but tenant settings uses `HoursEditor` + `SpecialHoursCalendar`; the shared piece there is the Google-paste panel/parser, not the full editor or schema. | Publish an editor/route matrix and converge shared validation/provenance semantics, or share the whole editor where practical. Ensure tenant settings round-trips multi-period, special, overnight, and imported-draft cases without loss. | Web/Hours UX | A fixture moves queue→campaign→seed→tenant with an explicit diff at each transition; any lossy conversion is visible and tested; the claim names the actual shared surface. |
| G19 | **P1** | **Empty schedules/exceptions may not clear Google.** GBP sync returns `skipped` when regular periods or special rows are empty, so deleting the last local special/regular schedule is not proof that old Google data was removed. | Define explicit tombstone/clear payloads for GBP regular and special hours, distinguish "nothing configured" from "skip because no change," and verify response/state after deletion. | Integrations/API | Create→sync→delete→sync removes the corresponding GBP data or reports a deliberate policy; no stale hours remain after a confirmed clear. |

### 9.1 Required engine fixture matrix (P0 regression contract)

Use a fixed clock and tenant timezone; assert both the API result and the web result, then render the result on the real badge surface. "Pass" requires `isOpen`, `status`, exact label, source, and visible treatment—not only a boolean.

| Fixture | Example time (tenant tz) | Required behavior to define/assert |
|---|---|---|
| Regular same-day | Mon 09:00–17:00; Mon 12:00 | `open`, `isOpen=true`, close label; not closing-soon until the defined threshold. Send through both the real `{periods}` shape and the legacy day-map shape; the API also builds a day map, but `periods` takes precedence in the engine. |
| Closing threshold | Mon 16:29 / 16:30 / 17:00 | `open` before threshold; `closing-soon` at 16:30; post-close next opening after 17:00. Assert inclusive/exclusive boundaries. Cache-delayed display is measured separately. |
| Opening threshold | Tue 08:29 / 08:30 / 09:00 | `closed` before 08:30; `opening-soon` at 08:30; `open` at 09:00; `isOpen` stays false during opening-soon. |
| Split shift | Wed 09:00–14:00, 17:00–21:00; Wed 15:00 / 16:45 / 20:45 | Closed between periods with next opening; opening-soon at 16:30; closing-soon at 20:30; no overlapping/next-opening contradiction. |
| Overnight | Fri 18:00–02:00; Sat 01:59 / 02:00 / 02:01 | Friday evening open and closing-soon; Saturday tail open until 02:00, then closed/next opening. Do not attribute Saturday's tail to Saturday's own regular range. |
| Special shorter/longer | Regular Mon 09:00–21:00; special Mon 11:00–15:00; Mon 10:00 / 12:00 / 16:00 | All three times follow the special schedule after G1; output identifies special hours without losing next-opening behavior. |
| Special split | Special Mon 10:00–13:00, 17:00–20:00; Mon 14:00 / 16:45 / 19:45 | Special periods, not regular periods, drive the result; period order follows `period_index`. |
| Special closed | Regular Mon 09:00–17:00; special Mon closed + note; any Mon time | Closed all day even if regular hours cover "now"; note is safe text; next action follows G2 rather than inventing an opening. |
| Special overnight | Special Sat 20:00–02:00; regular Sun 09:00–12:00; Sun 01:00 / 03:00 / 10:00 | Tail uses Saturday special; Sunday regular does not overwrite it at midnight; after 02:00 resolves Sunday's next opening. |
| Multi-day continuous span | Special Fri 09:00 → Sun 18:00 (`end_date`); Fri 08:00 / Sat 15:00 / Sun 17:45 | Friday pre-open → opening-soon only inside the 30-min window; all Saturday → open with "Closes Sunday at 6:00 PM"; Sunday 17:45 → closing-soon. Interval length stays truthful — 48h gets the marathon label, shorter spans do not. Closed spans mark every covered date closed and reopen past `end_date`. GBP payload is per-day segments, not a multi-day record. |
| Location override | location `inactive`/`closed`/`archived`, reason + reopening date, regular hours open now | Location branch wins in API; card/entry visibility follows location policy; label shows reason/reopening only when present; no contradictory hours badge. |
| No hours vs closed all week | tenant A no periods; tenant B periods only next week/none in 7 days | Distinct documented reason/next action; neither is presented as "closed with next opening" unless true. |
| 24 hours | explicit all-day fixture after G7 | Open at every minute including 23:59/00:00; no 1-minute gap; DST behavior documented. |
| Timezone + DST | Same instant in tenant tz and viewer tz; spring-forward/fall-back dates | Tenant local date/time drives status; DST abbreviation and nonexistent/repeated local times are handled or explicitly rejected. |
| Annual holiday | Thanksgiving/Black Friday and Winter pack across Dec 31/Jan 1 | Correct resolved date/year; recurrence/materialization rule from G3; no manual date drift. |
| Empty/malformed data | invalid time, unknown timezone, missing close, overlapping periods, special with null times | No crash/no false open; stable fallback and server validation; error is loggable/repairable. |

---

## 10. Evidence pack + publish gate

No asset ships on code references alone. A **claim owner** must attach this pack (or a clearly linked equivalent) to the campaign/PR. "Not obtained" means the related claim or wrapper is removed, not filled with plausible copy.

### 10.1 Claim ledger

| Field | Required entry |
|---|---|
| Claim ID + exact sentence | C# plus the literal published wording, not a paraphrase |
| Environment/build | local/stg/prd, commit or build ID, date captured |
| Subject | demo tenant or Kloudz; tenant ID/slug; production URL; consent for name/logo/data |
| Configuration | timezone, regular/special schedule, location status, directory/entry options, QR/tier/capability state, GBP connection |
| Evidence | screenshot/video/API response/test output/analytics export with stable link and timestamp |
| Measurement | numerator, denominator, date range, timezone, attribution rule, sample size, baseline (if any) |
| Reviewer | engineer for code, operator for workflow, owner for quote, product marketing for wording |
| Expiry | date to re-verify; earlier if routes, flags, cache, pricing, or tier contract change |

### 10.2 Kloudz packet (all `[VERIFY]` items)

- [ ] Owner-approved schedule complexity: late-night, overnight, split shift, holiday/seasonal variance—only what is actually observed.
- [ ] Prior platform/workflow and failure mode; no categorical Shopify claim without G15 evidence.
- [ ] Before/after workflow: time to update, number of destinations checked, errors/support requests. If no baseline exists, say "not measured."
- [ ] Production directory entry, storefront, product surface, and QR state captured with approval; do not expose private analytics or tenant-only data.
- [ ] GBP save→pending/success result and assistant answer after refresh, if those claims are used.
- [ ] QR export: entitlement, resolution, logo pref, filename, destination, physical scan test, fallback URL.
- [ ] Analytics export with raw events and unique-scan definition; do not report scans as visits, foot traffic, calls avoided, or revenue without a valid design.
- [ ] Approved quote/paraphrase with attribution, date, channel, and revocation/contact owner.

### 10.3 Publish checklist

- [ ] Every number resolves to C# or an attached artifact; "~19" has been removed; 23 is described as component files only.
- [ ] Every absolute is either removed or proven for the exact tenant/config/surface.
- [ ] Full labels are captured on surfaces that visibly render them; badge-only captures use short labels honestly.
- [ ] Closed-state and special-hours claims pass the §9.1 matrix; any open P0 invalidates the affected claim.
- [ ] Freshness language matches measured surface behavior; no universal "computed every minute" or "5-minute polling."
- [ ] GBP/AI claims include eligibility and async state, and the live evidence is attached.
- [ ] QR claims include enablement/layout checks, scan test, fallback URL, and measurement caveats.
- [ ] Demo media uses real CSS; no fabricated transition, cursor, timestamp, sync result, or analytics overlay.
- [ ] Accessibility evidence covers reduced motion, non-color cues, screen reader/full label, touch tooltip alternative, QR alt/fallback.
- [ ] Owner/engineering/product-marketing approvals and expiry dates are recorded.

### 10.4 Default fallback when evidence is missing

Ship the safe architectural story, not the case study: **"VisibleShelf models hours as structured schedule data and computes a four-state display across supported surfaces. Special-date configuration, location overrides, conditional GBP write-back, and QR sharing are available in the product; the exact enabled setup is shown in the demo."** Link to the tested demo and omit outcomes, competitor names, and universal counts.

---

## 11. Proposed enhancement — shared status core + holiday-aware state

**Status: implemented 2026-12-27** (option 2a — mirror + parity-pinned corpus). Shipped: shared vocabulary module `apps/web/src/lib/store-status.ts` (types + `STATUS_CONFIG` + `OCCASION_CONFIG` + `resolveStatusVisual`); `occasion` field plumbed DB → `hours.special` → `computeStoreStatus` → `StoreStatus` → badge (`vs-twinkle` keyframe + `prefers-reduced-motion` kill-switch for all badge animations — partial G10 progress); **G1 precedence fixed** — a non-empty special set now replaces the service date's regular schedule; **G2 closed-special** now carries a `Reopens …` next-opening label. Parity contract: `shared/hours-status-fixtures.json` (22 cases) → `apps/api/src/lib/__tests__/hours-status-parity.test.ts` + `apps/web/src/lib/hours-status-parity.test.ts` — drift between mirrors is now a failing test. Remaining from the original proposal: `packages/*` workspace unification (2b, deferred) and G2's structured `nextOpenAt` field (label-text only for now).

### 11.1 Extract the four-state core into a shared module

The state machine currently exists as *three copies of the vocabulary* and *two copies of the logic*:

- `HoursStatus` union type declared separately in `HoursStatusService.ts`, `useStoreStatus.ts`, `HoursStatusBadge.tsx`
- `STATUS_CONFIG` (color/emoji/animation per state) embedded inside `HoursStatusBadge.tsx` — the visual contract is trapped in one component
- `computeStoreStatus` mirrored `apps/api/src/lib/hours-utils.ts` ↔ `apps/web/src/lib/hours-utils.ts` — and **the mirrors have already drifted** (`minutesToLabel` diverged: API composes the tz abbreviation inline; web builds `timeStr` then appends; web copy carries commented `console.log`s). Functionally near-identical today, silently divergent tomorrow — every future state/label tweak must land twice or the API label and the web-rendered label disagree.

**Extraction, in repo-convention terms:**

1. **Status vocabulary module (web, one file):** `lib/store-status.ts` — exports the `StoreStatus`/`HoursStatus` types, `STATUS_CONFIG`, and the future `OCCASION_CONFIG`. Badge, both hooks, the service, and any future renderer import from it. The badge becomes a *renderer* of the config, not the owner of it — unlocks variant renderers (dot-only, chip, emoji-free a11y mode) without touching the vocabulary.
2. **Compute core — two honest options:**
   - **Keep the mirror, pin it with tests** (cheap): a shared fixture test asserting `computeStoreStatus` parity on the same input corpus — the mirror stays per the repo's `rootDir` convention but drift becomes a failing test, not a surprise.
   - **`packages/*` workspace package** (real sharing): `packages/store-status-core` exporting the pure function + types. `apps/api` can't import repo-root `shared/*.ts` (`rootDir: "src"`), so a workspace package is the *only* sanctioned path to a single copy — same mechanism the repo prescribes for cross-app TS.
3. **Recommendation:** do (1) + (2a) now; (2b) when the holiday upgrade lands, since it extends the vocabulary anyway — one migration instead of two drift-pins.

### 11.2 Holiday-aware status on the extracted core

**Idea:** special-hours rows already carry `holiday_key` / `occasion_label` / `recurs_annually` — the status path just drops them. When a `closedSpecial` row has an occasion, the badge renders a themed state instead of generic closed: 🎄 Christmas Day, 🦃 Thanksgiving, 🎆 July 4th — with the occasion in the label. Occasion-tagged *open* ranges get the same treatment ("Open now 🎄 • Closes at 2 PM — Christmas Eve hours").

**Plumbing gap is ~2 lines:** `mapSpecialRow` returns the occasion fields, but both status endpoints' `hours.special` maps drop them (`business-hours.ts` L420-427, ~L516). Pass `holidayKey`/`occasionLabel` through; attach `occasion: { key?, label }` in the `closedSpecial` branch (and optionally the special-range open branches).

**Design (additive, backward-safe):**

- `StoreStatus` gains `occasion?: { key?: string; label?: string }` — keep `status: 'closed'` unchanged so existing `status`-consumers are untouched; no fifth union member needed.
- `OCCASION_CONFIG` keyed by `holiday_key` — a *closed dictionary*: `shared/holiday-presets.json` defines the full vocab (us_federal 11, retail_season 8, winter_holidays 4). `occasion_label`-only custom occasions → generic ✨/📅 treatment on the label text; `note`-only rows → today's plain treatment.
- Label upgrade: "Closed for Christmas Day • Reopens Friday at 9 AM" — worth reordering the early return to run the next-open loop (closed-for-holiday + when-we're-back is the complete answer).
- Edge cases: multi-day closures resolve each day's own key; occasion flip at midnight is well inside the 5-min server / 15-min client cache windows.

**Recommendation — keep it free:** it's derived delight on data the merchant already entered; gating festive rendering would punish exactly the merchants who did the work. No tier/capability gate.

### 11.3 Content payoff

The badge self-decorates ~20 dates/year across every surface it projects to — a zero-effort seasonal engine ("your storefront dresses for the holidays"). Extends §5h with a fifth state-angle ("closed, but festive"), per-holiday tags (`#MerryChristmas` `#HappyThanksgiving` `#BlackFriday`), and one more shot-list entry: a holiday-keyed closed day → themed badge on a directory card.

**Effort:** ~2 lines API plumbing + ~15 lines in the shared core + `OCCASION_CONFIG` + type field. The extraction in 11.1 is the only non-trivial part — and it's the part that makes every future state cheaper.
