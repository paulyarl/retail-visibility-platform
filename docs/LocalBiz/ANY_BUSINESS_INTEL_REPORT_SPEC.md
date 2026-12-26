# Any-Business Intel Report — Spec

Status: proposed (2026-12-25)
Related: `docs/LocalBiz/AUTOMATED_SEED_INTELLIGENCE_REPORT_SPEC.md` · `docs/LocalBiz/WEBSITE_GAP_OWNER_REPORT_SPEC.md` · `docs/ORG_PACKAGE_REALIGNMENT_SPEC.md`

## 1. Motivation

The Get Found card now markets "Free business intel report on request" (`PUBLIC_FEATURES.found`). Today's report machinery can honor that for seeds and prospects — not for arbitrary businesses (a claimed tenant, a queue prospect with no campaign, a business marketing ops wants to court). The architecture doesn't need new report machinery; it needs an entity contract.

## 2. Verified substrate (what already exists)

**The triad is real.** Every report lane reduces to three inputs:

| Input | Substrate |
|---|---|
| Intelligence profile | resolved identity + `directory_field_provenance` + market context (seed lane) / campaign display fields + archetypes (prospect lane) |
| Campaign | `mkt_campaigns_list` `scope='business'` rows grouped under `business_prospect_id` |
| Business audit | `mkt_audits_list` rows — `business_analysis`, `category_identification`, chapter sources in `REPORTABLE_AUDIT_SOURCES` |

**Two lanes already exist:**
- `ProspectReportService.assembleReport(businessProspectId, allowedChapters, tier)` — entity-general: sibling campaigns → per-source chapter builders → `ProspectReportDto` → HMAC token links (`mintLinkCode`, `prospect-report-public.ts`). `initializeProspectFromCampaign` backfills `business_prospect_id` on first share.
- `SeedIntelligenceReportService.buildReport` — funnel lane: same triad via `resolveSeedAuditChain`, plus seed-shaped sections (claim_summary, verification_activity, identity_reconciliation, source_summary, delta_summary) persisted immutably in `mkt_seed_intelligence_reports`.

**Seed sections are progressive enhancement, not prerequisite.** The business-facing sections (identity, market classification, platform presence, category fit, signals, narrative, next actions, audit highlights) resolve from the triad. The funnel sections light up when `seed_id` exists. A report can therefore *converge* into the seed lane when the business gets seeded — it never blocks on it.

## 3. The model — ReportSubject

Any business is reportable once it has: **one business-scope campaign + one reportable audit + a prospect id.** The entity key is `business_prospect_id` (the existing grouping primitive); the seed id and tenant id are *attributes of the subject*, not the report's key.

Entity coverage:

| Subject | campaign | prospect id | audit | gap |
|---|---|---|---|---|
| Seed | linked via `directory_seed_campaign_links` | via campaign | audit chain | none — exists today |
| Prospect w/ campaigns | exists | exists | exists/mintable | none — exists today |
| Queue prospect, no campaign | mint one | `initializeProspectFromCampaign` | run `business_analysis` | synthesis path (M1) |
| Tenant | mint a service campaign (tenant-linked) | same | same | synthesis path (M1) |
| Arbitrary business | mint one | same | same | synthesis path (M1) |

**Serving lane:** the ProspectReport lane (`assembleReport` + token links). The seed lane stays the funnel report — when a subject has a seed, its funnel surfaces stay seed-shaped (claim nudge, locked-teaser logic); when it doesn't, the same chapters serve through the prospect token link.

## 4. Request & delivery flow ("on request")

**Premise: every subject has public identity.** A business on Google has a GBP profile — the profile input of the triad is always obtainable from public data; no subject is too thin to start on.

**Request channels** (the prospect queue is the unified worklist — see G1):

| Channel | Mechanics |
|---|---|
| Seed report CTA | `POST /api/public/marketing/seed/{seedId}/report/request-full-audit` → `recordFullAuditRequest` → `seed_report.full_audit_requested` on `claim_activity` + CRM alert. **Exists today** — announce draft, call-script context (`full_audit_requested` link var), preview payload, and seed detail all already read it back. |
| Direct signup checkbox | `/auth/signup/wizard` — "Send me my free business intel report". `useSeedMatch` resolves a match → POST the existing endpoint; no match → enqueue `source_kind='intel_report_request'` with the signup fields in `business_snapshot` (G6). |
| Tenant portal | portal surface → enqueue `intel_report_request` with `tenant_id` in `business_snapshot` — resolve stamps the tenant link + `campaign_origin='upsell'` on the minted campaign. |
| Operator action | `POST /api/marketing-ops/report-requests` — enqueues the same `intel_report_request` row (seed-linked via `seed_id` when the subject has a seed). |

Then: **operator review** (generate = run `business_analysis` — pipeline spend, operator-gated; serve = latest audit fresh enough) → **assemble + mint** (`assembleReport` → `mintLinkCode`; tier=full for claimed tenants, free-tier teaser clamp for unclaimed/prospect subjects) → **deliver** via the requesting channel.

**Report naming:** owner-facing name stays "Business Visibility Report" (the prospect lane's established name); the card bullet's "business intel report" is marketing shorthand for the same artifact.

## 5. "Seed this business" — the welcomed upsell

Seeds are directory inventory and the claim on-ramp; minting is clicks away via existing paths (`createSeedsForProvingGround`, `createFromCampaign`/`linkCampaign`).

- Reports whose subject has no seed render an operator action: "Seed this business" — mints the seed (queue-entry or campaign-side path by subject type) and links it into the campaign family (`directory_seed_campaign_links`).
- On the next report version, the seed-shaped sections populate — the subject's report converges into the funnel lane with claim tracking.
- For tenants: the seed-report surface already serves post-claim (`ClaimedReportCta`) — no new surface needed when the tenant was originally seeded.

## 6. Funnel polarity — resolved

Seed reports funnel toward *claim*; tenant reports funnel toward *upgrade*. Implemented as **CTA polarity**, not section gating: `resolveReportCta` (née `resolveClaimCta`) checks `tenant_id` on the sibling family first — a tenant-linked subject's report carries `cta.kind='upgrade'` → `/t/{tenantId}/settings/subscription/upgrade` ("See your upgrade options"); seeded unclaimed subjects keep `kind='claim'` → the live claim-token URL; else `contact`. The locked-chapter teasers + PDF render the matching verb ("Claim to unlock" / "Upgrade to unlock" / "Unlock"). zod enum extended `'claim'|'contact'|'upgrade'`. Full section-level gating remains future work if a second subject type exercises the same chapters with different content needs.

**Direct-path hint.** The report is request-driven, not seed-driven — non-tenant subjects can always enter via direct signup even when claim isn't the resolved door ("three ways in — same account", mirroring `/features`). The prospect-report footer renders a quiet "Or sign up directly → `/auth/signup`" sibling for `claim` + `contact` kinds (claim copy notes the wizard's `useSeedMatch` reconverges a seeded business into the claim card); `upgrade` gets none — tenants are already inside. Same line in the PDF footer. The **seed report keeps claim primary** (claim *is* the direct path for the seeded owner — creates the account + adopts the listing, with `claim_activity` attribution) but carries a quieter sibling line under the claim card — "Not your business — or prefer a fresh start? Sign up for your own free report" — because the report circulates as a marketing artifact to viewers who aren't this business; shown in both unclaimed and claimed states.

## 7. Milestones

| # | Work |
|---|---|
| M1 | Triad synthesis: `ReportSubjectService.resolveSubject` (seed→linked/spawned campaign, queue→`createCampaignFromQueue`, tenant→`tenant_id` lookup or mint+`upsell` origin, arbitrary→enqueue+promote) → `resolveProspectIdForCampaign` + request ledger (`mkt_prospect_queue` with `source_kind='intel_report_request'`, migration 445) + request/resolve routes. Generate/serve reuse `POST /prompts/executions` + the existing preview/share endpoints (G4). |
| M2 | Serve: `assembleReport` + `mintLinkCode` + delivery channel (tenant portal surface; prospect outreach touch) + `report.requested`/`report.delivered` events — **request+delivery surfaces shipped**: signup wizard "Send me my free business intel report" checkbox → `Phase1Data.requestIntelReport` + `seedRef.seedId` → post-`completePhase1` `POST /api/tenants/:id/intel-report/request` (review-mode fires it directly); public `POST /api/public/marketing/intel-report-request` (seed-linked rows also fire the `full_audit_requested` chain when a published report exists); dashboard `IntelReportCard` on `TenantDashboardV2` driven by `GET /api/tenants/:id/intel-report` (none→offer / requested→pending / ready→`/r/pr/{code}` link). Open: operator generate→deliver marking, `report.requested`/`report.delivered` events |
| M3 | Subject-aware funnel: upsell-vs-claim section gating; "Seed this business" operator action on seedless subjects — **action shipped**: `POST /report-subjects/seed` → `seedSubject({campaignId, queueEntryId?, publish?})` — family-aware idempotency (`linkedSeedId` spans the `business_prospect_id` sibling group), `createFromCampaign` manual lane, `seed_id` stamped back on the request row, 409 `non_primary_sibling` with the primary pointer. Resolved subjects report `seedId` so the action shows only when seedless. **Cockpit surface shipped**: `intel_report_request` rows render in the queue worklist (`SOURCE_KIND_LABELS` + `ProspectSourceKind` sync); `ProspectQueueDetailDrawer` carries an "Intel report request" section — Resolve → campaign/readiness (chapters, audit freshness), "Seed this business" on seedless resolved subjects. `createCampaignFromQueue` guards seed-linked request rows → seed family reuse (no double-mint) server-side, so the generic Create action is also safe. **Funnel polarity shipped** (§6): `cta.kind='upgrade'` for tenant-linked subjects → `/t/{tenantId}/settings/subscription/upgrade` across the web teaser/footer + PDF. |
| M4 | Extraction (optional): shared section builders keyed on the triad — only if the second entity type justifies it |

## 8. Gap sweep (verified 2026-12-25)

**Verified true:** `assembleReport(businessProspectId, allowedChapters, tier, opts, ctx)` — tier=free clamps to first chapter + locked teasers, null → 404. `REPORTABLE_AUDIT_SOURCES` (business_analysis + website_positioning). `initializeProspectFromCampaign` auto-mints prospect id; `resolveProspectIdForCampaign` wraps it. `mintToken` + `mintLinkCode` + operator share endpoint `GET /campaigns/:id/prospect-report/share` + panel preview `GET /campaigns/:id/prospect-report`. Synthesis primitives all exist: `createCampaignFromSeed` (`POST /presence-seeds/:id/spawn-campaign`), `createCampaignFromQueue` (`POST /prospect-queue/:id/create-campaign`), `createCampaign(input)` accepting `tenantId` + `businessProspectId`. Audit run = `POST /prompts/executions` → `MarketingExecutionService.executeSingle` → `mkt_audits_list` row; cockpit `AuditRunPanel` wraps it (internal run or external-import lane). `useSeedMatch` exists in the signup wizard. `mkt_campaigns_list` has `tenant_id` + `campaign_origin`.

**Corrections to earlier assumptions:**

- **G1 — "same ledger event" is wrong for seedless subjects.** `recordFullAuditRequest` is seed-keyed: `appendClaimActivity(seedId)` + a seed-joined CRM alert — there is no subject-level request ledger. **`mkt_prospect_queue` is the natural one** — a queue row *is* "this business needs operator attention": `addToQueue` dedupes against existing campaigns (returns `kind:'campaign_exists'` + campaignId), `business_snapshot` carries identity, `seed_id` pre-links seed subjects, `status` is the worklist state, and `POST /prospect-queue/:id/create-campaign` is already the promote-to-triad action. Needs `source_kind='intel_report_request'` → migration to extend `chk_prospect_queue_source_kind`.
- **G2 — `campaign_origin` is `'prospect'|'upsell'` only** and `createCampaign` doesn't accept it (update-only, `MarketingCampaignService.ts` ~2798). The `origin='intel_report'` flag idea is unnecessary: use `'prospect'` (queue/arbitrary) / `'upsell'` (tenant-linked) and let the queue row's `source_kind` carry provenance.
- **G3 — Reuse-or-mint dedupe is already built.** `addToQueue` checks title+city+state vs existing business campaigns before inserting; `createCampaign` has a separate structural-signature 409 (`findDuplicateCampaign`). Resolution order matters: enqueue first (dedupe) → promote.
- **G4 — Serving is not M2's problem.** Preview + share endpoints exist for any campaign with a reportable audit. The only new orchestration is subject→campaign resolution + the request ledger.
- **G5 — Live constraint drift found (pre-existing, repaired in 445).** `chk_prospect_queue_source_kind` (last synced migration 424) lacks `'search_batch'` — `seo-demand-admin.ts:472` inserts it (`POST /api/admin/seo-demand/signals/queue` currently 500s on the CHECK). The zod `prospectQueueAddSchema` enum lacks `'directory_lead_gen'` (harmless — that path inserts via `addToQueue` directly, bypassing the route).
- **G6 — Signup-checkbox carrier.** On seed match → existing `request-full-audit` endpoint. On no-match → enqueue `intel_report_request` with the signup fields in `business_snapshot`; the operator's resolve does the rest. Tenants enqueue with `tenant_id` in `business_snapshot`; the resolve helper stamps `tenant_id` + `campaign_origin='upsell'` on the minted campaign.

## 9. Open questions

- **Audit freshness policy** — "serve existing" vs rerun: age threshold? Cost gate is operator-side either way.
- **Tenant self-serve** — may a tenant trigger their own report (portal button) or strictly operator-run? Self-serve needs a rate limit + audit-reuse-only (no fresh pipeline spend).
- **Link TTL** — prospect tokens are HMAC-signed without expiry today; tenant links may want session-bound instead.
- **Queue-prospect campaigns** — minting a bare campaign row for a queue entry that has none: which playbook/scope fields, and does it pollute campaign lists (flag as `origin='intel_report'`?).
- **Direct-signup articulation** — ~~the `/features` CTAs all route to `/auth/signup?package=*`, but nothing tells the merchant "you can sign up directly — you don't have to wait for us to find you"~~ **DONE**: a "Three ways in — same account either way" section on `/features` (after the hero) articulates the three entry lanes — we-found-you claim (`/directory`), direct signup (`/auth/signup`), multi-location (`/contact`) — and every feature detail page (catalog, visibility, storefront, reputation, commerce) carries an "Or sign up directly →" link after its claim CTA. Deposits/website/multi-location already route straight to `/auth/signup`.
