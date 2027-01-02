# Directory Presence Seed & Claim

## Purpose

The Directory Presence light tier (`directory_presence`) lets the platform seed unclaimed directory listings from public information, publish them as shopper-facing entries, and let business owners claim them — converting a seed tenant into a normal customer relationship without losing NAP (name/address/phone) identity.

This skill covers the seed/claim workflow: creating seed tenants, publishing listings, minting claim tokens, and the public claim flow.

## Architecture

### Tier

- `tier_key`: `directory_presence`
- Invite-only, zero-price, visibility-only
- Below `discovery`/`starter` in the tier hierarchy
- `max_skus`: 5 (the 5 free product slots are a **claim incentive** — unclaimed seeds publish none; a DB trigger forces operator-written products on unclaimed seed tenants to `item_status='inactive'`, migration 319), `max_locations`: 1
- No Stripe customer or billing flow
- Enabled capabilities: `directory_entry_enabled`, `directory_entry_layout_classic`, `directory_entry_hours_on`, `directory_entry_map_on`, `directory_entry_contact_on`, `directory_entry_qr_on`, `storefront_enabled`, `storefront_retail`, `directory_visibility_snap_ebt`
- Disabled: `storefront_online`, `storefront_flexible`, `storefront_policies`, checkout, coupons, product types/options

### Tenant Model

Seed tenants use real tenant rows (not demo flags):
- `org_standing_mode = 'directory_seed'`
- `subscription_tier = 'directory_presence'`
- `subscription_status = 'active'` (free-forever gateway — never 'trial', which would enter the paid-trial 14-day auto-expiry machinery)
- `directory_visible = true`
- `tenants.is_demo` is NOT set (reserved for demo-store clones)

On claim, `org_standing_mode` flips from `directory_seed` to `independent`. The tenant keeps its `directory_presence` tier until the owner upgrades.

### Seed/Provenance/Claim Tables

- `directory_presence_seeds` — operator-facing seed record per unclaimed listing
- `directory_field_provenance` — per-field source evidence (name, address, phone, snap_ebt, hours)
- `directory_claim_tokens` — single-use tokens for claiming a seed
- `directory_claim_otps` — OTP codes for tokens bound to owner contact (`bound_email`/`bound_phone`)
- `directory_claim_requests` — operator-review queue for unbound tokens (migration 246)
- `directory_claim_request_verifications` — claimant proof-of-inbox: pending claims only file a request row after the emailed link is clicked (migration 358)

### ID Prefixes

- `dll-` — directory listing IDs
- `dps-` — directory presence seed IDs
- `dfp-` — directory field provenance IDs
- `dct-` — directory claim token IDs

### SNAP/EBT Contract

- Feature key: `directory_visibility_snap_ebt`
- `snap_ebt_badge_enabled`: tier capability
- `snap_ebt_visible`: tier capability AND sourced evidence AND merchant has not suppressed
- Public copy: "SNAP/EBT reported" with an `as_of` date
- Never infer SNAP/EBT from category labels (African, halal, international)
- Allowed evidence: SNAP retailer list, owner confirmation after claim, in-store photo reviewed by ops

## Key Files

### Migrations (gitignored, applied manually)

- `database/migrations/206_directory_presence_tier.sql` — tier + capability features
- `database/migrations/207_directory_visibility_snap_ebt.sql` — SNAP columns + feature
- `database/migrations/208_directory_presence_seed.sql` — seed/provenance/claim-token tables
- `database/migrations/209_indianapolis_african_grocery_seeds.sql` — initial 10 Indianapolis seeds
- `database/migrations/358_claim_request_email_verification.sql` — claimant proof-of-inbox table

### Backend

- `apps/api/src/lib/id-generator.ts` — `generateDirectoryListingId`, `generateDirectoryPresenceSeedId`, `generateDirectoryFieldProvenanceId`, `generateDirectoryClaimTokenId`, `generateDirectoryClaimTokenString`
- `apps/api/src/services/DirectoryPresenceSeedService.ts` — admin seed CRUD, publish, invite, update fields; `composeCampaignSeoPacket` (shared SEO packet composer) + `previewCampaignSeo` (form prefill)
- `apps/api/src/services/directory/SeedSeoComposer.ts` — pure deterministic SEO packet composer (meta title, description, keywords, secondary categories, same_as, schema hint) shared by `createFromCampaign` and the manual form's seo-preview
- `apps/api/src/services/directory/listingAttributes.ts` — shared sourced-attribute normalize/extract/dedupe pipeline (one `DirectoryListingAttribute` shape across every attribute surface)
- `apps/api/src/services/DirectoryClaimService.ts` — public claim token summary + accept (accept embeds the gateway upgrade preview)
- `apps/api/src/services/DirectoryPresenceUpgradeOptionsService.ts` — shared builder for the Entry Presence gateway triad / tier-ladder options (used by both the upgrade-options route and the claim accept response)
- `apps/api/src/routes/directory-presence-upgrade.ts` — `GET/POST /api/tenant/:tenantId/upgrade(/options)` (GET is a thin auth + membership wrapper around the shared builder)
- `apps/api/src/routes/directory-presence-admin.ts` — admin routes at `/api/admin/directory-presence`
- `apps/api/src/routes/directory-presence-public.ts` — public routes at `/api/public/directory`
- `apps/api/src/services/resolvers/DirectoryEntryOptionsResolver.ts` — SNAP badge resolution
- `apps/api/src/routes/directory-entry-options-settings.ts` — `snap_ebt_display` setting

### Frontend

- `apps/web/src/services/DirectoryClaimPublicService.ts` — public claim service (accept result carries the embedded upgrade preview)
- `apps/web/src/services/DirectoryPresenceUpgradeService.ts` — authenticated upgrade options/upgrade wrapper (only usable with a platform Auth0 session)
- `apps/web/src/services/DirectoryPresenceAdminService.ts` — admin seed management service
- `apps/web/src/app/directory/claim/[token]/` — public claim page
- `apps/web/src/app/(platform)/settings/admin/directory/presence-seeds/` — admin seeds page
- `apps/web/src/app/(platform)/settings/admin/directory/presence-seeds/new/page.tsx` — Create Seed form with load-from-prospect picker + SEO Enrichment section
- `apps/web/src/components/directory/UnclaimedDirectoryBanner.tsx` — unclaimed listing banner

## API Endpoints

### Admin (requires PLATFORM_ADMIN)

- `GET /api/admin/directory-presence/presence-seeds` — list seeds (filters: seedBatch, status, city, category)
- `GET /api/admin/directory-presence/presence-seeds/templated-descriptions` — worklist of live (non-claimed/non-suppressed) seeds still rendering the composer's template description (template-lane provenance stamps `seed_seo_composer`/`market_enrichment`/`linked_campaign`/`intelligence_profile`, no provenance row, or literal `"<name> is a …"`+disclosure shape despite a non-narrative audit stamp; the shape fallback is bounded to composer-sized output and never applies to `category_identification`/`business_analysis`/`discovery_scan` narrative provenance, because clamped analyst copy can be one long sentence; `override_by` excluded). Each row carries the seed's linked campaigns with non-stub `business_analysis` audit flags. Operator flow: `POST /:id/spawn-campaign` (business-scope, `linkRole: 'primary'` auto-demotes a non-business incumbent) → run the business audit on the campaign → `resharpenSeedsForCampaign` writes the enriched description/keywords/same_as. Page: `presence-seeds/templated-descriptions`.
- `GET /api/admin/directory-presence/presence-seeds/seo-preview?campaignId=<id>` — compose the SEO packet (meta title, description, keywords, secondary categories, same_as) from the campaign's latest `business_analysis` audit without creating anything. Degrades to Tier A campaign facts when no audit exists (`seoEnrichment` null). Declared before `/presence-seeds/:id` so `seo-preview` is not swallowed as an id. Used by the Create Seed form.
- `GET /api/admin/directory-presence/presence-seeds/:id` — seed detail with provenance + tokens (includes the raw `token` string for each claim token so operators can recover a claim link after issuing)
- `POST /api/admin/directory-presence/presence-seeds` — create seed (tenant + listing + provenance). Also accepts optional SEO enrichment fields: `description` (≤500), `keywords` (≤15), `sameAs` (≤50), `seoEnrichment` (stored on the seed's `seo_enrichment` JSON)
- `POST /api/admin/directory-presence/presence-seeds/:id/publish` — publish listing
- `POST /api/admin/directory-presence/presence-seeds/:id/invite` — mint claim token (90-day default)
- `PATCH /api/admin/directory-presence/presence-seeds/:id/fields` — update sourced fields + provenance
- `POST /api/admin/directory-presence/presence-seeds/:id/resolve-verification` — record verification against the seed (the cockpit's Verify record modal, `ResolveVerificationModal` mode `'seed'`). Verified NAP → `applyVerificationBackfill` (shared with `resolveCampaignVerification`); social/directory URLs merge into `directory_listings_list.same_as`; owner contact → `dps.owner_*` + `contact_status` upgrade; connected call stamps `outreach_status` + logs a touch
- `PATCH /api/admin/directory-presence/presence-seeds/:id/status` — directly change seed status (body: `{ status: 'draft' | 'published' | 'invited' | 'claimed' | 'suppressed' }`). Does NOT consume tokens or flip `org_standing_mode`; use `DirectoryClaimService.acceptClaim` for the real claim flow.
- `POST /api/admin/directory-presence/presence-seeds/:id/test-claim` — **testing-only** claim switch (body: `{ claimed: boolean }`, `DirectoryClaimService.setTestClaimed`). `claimed:true` runs the acceptClaim side-effect set minus claimant parts (org_standing_mode → `independent`, listing_origin → `claimed`, subdomain, profile populate, promo grants, report refresh, campaign propagation — no token consumed, no OWNER row, no notifications). `claimed:false` reverts to live-unclaimed (status `published`, origin/disclaimer restored from the claim-activity stash, `seed_claim` grants removed) and refuses `real_claim_present` when a consumed token or OWNER membership exists. Guards: `published`/`invited` → claim, `claimed` → unclaim. Cockpit: the "Test claim" toggle on the seed detail page (the dropdown's raw `claimed` option delegates here too). **Status is the listing's visibility contract** (same coupling as the tenant directory unpublish endpoint): `draft`/`suppressed` also set `directory_listings_list.is_published=false` + `directory_settings_list.is_published=false`, so the direct `/directory/:slug` URL goes dark too — not just the status-gated browse reads. `'published'` delegates to `publishSeed` (readiness gate + `published_at` + settings sync), so `seed_already_claimed`/`seed_not_publishable:*` can surface. `invited`/`claimed` are bookkeeping-only — the invite/accept flows manage the flag.
- `POST /api/admin/directory-presence/presence-seeds/:id/tokens/:tokenId/revoke` — revoke a claim token (marks `consumed_at = now()`, `consumed_by = 'platform:revoked:<actorId>'`). If the seed was `invited` and no other active tokens remain, auto-flips the seed back to `published`.

### Public (no auth for GET, auth for POST)

- `GET /api/public/directory/claim/:token` — public token summary (includes `claimRequestStatus` for the pending/rejected revisit screens and `claimEmailVerificationPending` to restore the "check your email" screen)
- `POST /api/public/directory/claim/:token/initiate` — initiate claim: sends the bound OTP (`verificationRequired`), files the operator-approval request, or emails a claimant-confirmation link (`claimantVerificationRequired`, migration 358)
- `POST /api/public/directory/claim/:token/accept` — bind owner (requires customer auth). Response embeds the gateway upgrade preview (`currentTier`, `isGatewayUpgrade`, `upgradeOptions[]`) so the success screen can render Entry Presence mode cards without a platform (Auth0) session.
- `POST /api/public/directory/claim-requests/verify` — confirm the claimant's email link and file the pending claim request (migration 358)
- `/initiate`, `/accept`, and `/claim-requests/verify` are rate-limited per IP via `checkDirectoryPresenceRateLimit`

## Seed Statuses

- `draft` — created but not published
- `published` — listing is_published = true
- `invited` — claim token minted
- `claimed` — owner has accepted the claim
- `suppressed` — operator has hidden the listing. Terminal: also detaches
  chain-group membership (`DirectoryChainService.removeMembers` — a
  suppressed seed is not a location; a group that shrinks under 2 members
  is dismissed). Enforced by both `resolveDuplicates` (inside the
  suppression tx) and `updateStatus('suppressed')`; member reads
  (`chainCandidatesForSeed`, `loadVolunteeredGroup`, `chainContextForSeed`,
  the inviteSeed volunteered check) exclude suppressed rows defensively.

## Provenance Field Keys

- `name`
- `address`
- `phone`
- `snap_ebt`
- `hours`
- `specialty_line`
- `description` — composed SEO description (SeedSeoComposer, spec §4.4.6)
- `keywords` — composed SEO keywords (SeedSeoComposer, spec §4.4.6)
- `same_as` — sameAs URLs from directory/social profiles + audit platforms
- `secondary_categories` — operator-managed only (Edit Fields after the category-identification audit); never auto-populated by the composer, campaign, or queue paths. Stored filings are claim-gated on every /directory and /place surface (`listing_origin IS DISTINCT FROM 'directory_seed'`), **except** the seed report's claimed full payload (`/report` + `access:'full'` preview + the PDF), which deliberately lists them as a `listing_preview.secondary_categories` claim teaser — computed live from the listing row alongside `claim_token`, gated on `next_actions.cta_eligible`; while unclaimed the shelf labels stay locked and only the count surfaces in the locked_sections 'category' blurb. The same live-attach convention carries `audit_highlights` (growth opportunities teaser + signal checklist from the priority BA audit via `SeedReportEvidenceService.getSeedAuditHighlights` — merchant-voiced audit fields only; outreach_problems/alignment_scoring/digital_opportunity_score stay operator-side). **The report read itself is claim-gated**: `/report` and `/report/pdf` answer `403 claim_required` while `directory_presence_seeds.claimed_at`/`status` is unset; `/report/preview` serves `access:'preview'` (name/locale + signal count + one unlocked opportunity + `locked_sections` manifest) vs `access:'full'` once claimed — claim state resolves live, never from the immutable DTO. **Promise→delivery contract**: whatever the locked teaser counts, the full report's listing must account for — `source_types` includes `role:'filing'` entries (directory_field_provenance grouped by source_name, `filed_fields` = the fields each source filed — "what it showed") so the badge/line listing reconciles with `sources_checked_count` (distinct observation sources + all provenance rows)
- `attributes` — sourced attribute chips (payments accepted, accessibility, ownership, service options)

A field must not render publicly without a provenance row with `show_on_public = true`. Hours are omitted unless sourced.

## Sourced Attributes Display

- Feature key: `directory_visibility_attributes` (migration 267) — mirrors the SNAP/EBT badge pattern
- `attributes_badge_enabled`: tier capability
- `attributes_visible`: tier capability AND merchant has not suppressed (`attributes_display !== false` in `tenant_directory_entry_settings`)
- Storage: `directory_listings_list.attributes` JSONB — array of `{ key, label, sourcePlatform, sourceUrl, asOf }`
- Each attribute carries its own evidence (source platform + URL + as_of date); never inferred from category labels
- SNAP/EBT stays in its dedicated `snap_ebt_*` columns (migration 207) — do NOT fold it into generic attributes
- Natural data source: gold-standard scan candidates' `platform_config.attributes` (Apple Maps card payment attributes, Google profile attributes, Yelp amenities)
- Renders as a chip row on the directory entry classic layout, next to category chips, gated by `attributesVisible`
- Attribute picker (migration 268): `directory_attribute_definitions` table — predefined, category-aware chips (grouped payments / accessibility / ownership / service_options / certifications / other; `applies_to_categories` NULL = universal, otherwise lowercase category names or `platform_categories` slugs). Served by `GET /api/admin/directory-presence/attribute-definitions?category=<name>`; the seed detail edit drawer renders them as toggle chips with per-attribute evidence fields plus a custom-attribute escape hatch (replaces the old raw-JSON textarea)

## Seed ↔ Campaign Link Roles

`directory_seed_campaign_links.link_role` is an **association signal** —
it records who produced the seed vs. who engages it. It is never an
audit filter.

- **`primary`** — the *producing* campaign (scan/intelligence campaign that
  discovered the prospect, or the campaign that birthed the seed via
  `createFromCampaign`). One per seed; association reads that want the
  owner/producer key on it (funnel cohorts, promote retire-and-replace,
  publish-time courtesy trigger).
- **`sibling`** — associated campaigns: the proving-ground umbrella, the
  promoted business campaign (`createCampaignFromQueue` heals the link at
  promote time via `ensureCampaignSeedLink`), and chain-built sibling
  campaigns (each owns its location's seed — `distinct_chain` prospect
  builds).
- **`recovery`** — recovery-pipeline associations.

**Campaign→seed reads must not filter `link_role='primary'`** — use
`DirectorySeedCampaignLinkService.resolveSeedIdForCampaign(campaignId)`
(primary-first, then sibling). The primary-only filter was the root of
"seed exists but the campaign shows Push draft seed / no cascade / no
verification back-fill". An existing link row must never be re-written
with a different role — `linkCampaign`'s upsert would demote 'primary'
to 'sibling'; check before inserting.

### Audit-priority policy (the two tiers)

Within a seed's link family, **audits are prioritized regardless of
link role**. `apps/api/src/lib/seed-audit-chain.ts` is the shared
resolver — `resolveSeedAuditChain(seedId, db)` returns
`linkedCampaignIds` / `priorityCampaignIds` / `fallbackCampaignIds` /
`campaignChainIds`; `pickPriorityAudit(audits, priorityCampaignIds)`
picks from a desc-ordered audit list.

- **Tier 1 — priority**: *business-scope* linked campaigns. They carry
  the operator-run `business_analysis` audits; the latest **real**
  (non-stub, via `isStubBusinessAnalysisAudit`) BA in this tier always
  wins — even over a newer audit in tier 2.
- **Tier 2 — fallback**: every other linked campaign + each linked
  campaign's `parent_campaign_id`. The producing scan lands here and is
  the **active fallback** while the relationship has no real audit; its
  `category_identification` and discovery audits still serve the
  narrative lanes.

**Write lane (copy ownership)** follows the same ranking —
`resharpenSeedsForCampaign` + `syncFulfillmentForCampaign` in
`DirectoryPresenceSeedService`: a business-scope campaign with a real
audit authors the seed's copy at ANY link role; while no tier-1
campaign exists, the producer keeps authoring (primary first, siblings
only when no primary owns the seed). A re-run scan can never clobber a
business audit's copy once one is linked.

Consumers on the policy: `MarketIntelService.resolveSeedAuditBySlug` /
`resolveCampaignChainIds`, `SeedReportEvidenceService.getSeedReportContext`
+ `resolveSeedAuditLane` (lane = any real BA anywhere in the family),
`seed-fidelity` canonical NAP + staleness, `CallScriptService` outreach
ammunition (§4b — business-scope links walked first). A first-link-only
read (`ORDER BY link_role ASC LIMIT 1`) was the root of "Market Intel
empty / free-report banner suppressed on promoted seeds"; a
primary-only read was the same class of bug in seed-fidelity.

## Manual Seed Creation (Load from Prospect)

The Create Seed form (`presence-seeds/new`) can prefill itself from an existing prospect instead of retyping — bridging audits → seeds without retyping NAP.

**Two load sources** (picker at the top of the form):

- **Prospect Queue** — auto-loads non-dismissed `mkt_prospect_queue` entries on mount (skips rows with `seed_id` already set); client-side filter by name/category/city. Prefills from the entry: `business_name` (falls back to `title`), NAP from `business_snapshot` with `verified_nap` taking precedence (mirrors the queue → campaign promotion path), full street addresses auto-split via `addressParser`, lat/lng, SNAP fields, sourced attributes from `business_snapshot.attributes` (normalized string-or-object entries), provenance rows from `discovery_provenance` (source `prospect_queue:<source_kind>`), identity confidence / category fit from the discovery columns, seed batch `from-queue-<entryId>`.
- **Campaign Prospect** — searches business-scope campaigns (`GET /api/admin/marketing-ops?scope=business&search=`). Prefills from the campaign record's NAP columns (`address_line1/2`, `address_city/state/zip`, `phone`, `website_url`, `category`), `same_as` provenance from `directory_profiles` + `social_profiles`, seed batch `from-campaign-<display_id>`.

**SEO Enrichment section** — when the loaded prospect has a source campaign (campaign path always; queue path via `source_campaign_id`), the form fetches `seo-preview` and prefills description / keywords / same-as (plus secondary categories if the form has none), and upserts the spec §4.4.6 provenance rows (`description`/`keywords` ← `seed_seo_composer`, `same_as` ← `business_analysis_audit`). This is the same `SeedSeoComposer` packet the automated `createFromCampaign` path writes — both paths produce identical enrichment. Tier A degradation (no audit) still prefills the template description; `seoEnrichment` is only sent when an audit exists.

**Post-create campaign link** — when the seed was loaded from a campaign, the form auto-links it (`POST .../campaign-links`, primary role) after creation so funnel analytics + the seed detail attribute-suggestion miner can find it. Link failures are logged, never blocking.

Nothing is saved on load — the operator reviews/edits every prefilled field and the seed is only created on submit. Queue entries are not mutated by loading; dismiss them separately after seeding.

## Claim Flow

1. Operator creates a seed (tenant + listing + provenance)
2. Operator publishes the seed (listing `is_published = true`)
3. Operator invites the owner (mints a claim token, shares `/directory/claim/:token`). `inviteSeed` binds the token to the seed's `owner_email`/`owner_phone` when present → `verification_required` (OTP); otherwise `operator_approval_required`.
4. Owner visits the claim page, sees the listing summary
5. Owner registers/logs in
6. Owner confirms categories + attributes (migration 274 consent gate) and initiates the claim
7. Verification tier depends on the token binding:
   - **Bound token** (owner contact captured on the seed): OTP emailed to the bound address; `accept` requires the 6-digit code. **Email is the only deliverable OTP channel** — SMS is manual by policy: a phone-only bound token (`bound_phone`, no `bound_email`) takes the operator-approval path below, and `findOrCreateClaimRequest` appends a "Bound phone: … verify by manual call/SMS; log the touch (channel 'call'/'sms')" note to the operator alert + Requests-Hub ticket. The manual send itself is logged via `POST /presence-seeds/:id/touches` (`channel: 'sms'`). At invite time `inviteSeed` backfills a missing `owner_phone` from the freshest linked `mkt_ground_truth_packets` row (`hydrateOwnerPhoneFromGroundTruth` — null-only, plus a `phone` provenance row `source_name: google_maps_ground_truth` carrying the Maps place link, and a `contact_status` upgrade).
   - **Unbound token**: operator approval required — and since migration 358, the claimant must first prove inbox access. If their email is not already verified (platform users and `email_verified=true` customers skip), `initiateClaim` emails a confirmation link (`directory_claim_request_verifications`, 24h expiry) and the pending `directory_claim_requests` row + CRM alert/ticket are only created when the link is clicked (`verifyClaimRequestEmail`). Verified claimants file the pending request immediately.

   **Approve gate (operator-grade evidence required).** `approveClaimRequest` refuses `verification_required` unless ≥1 leg holds: (a) an operator worksheet method in `OPERATOR_VERIFICATION_METHODS` (`phone|email|website|in_person|document|other` — includes operator-filed `in_person`/`phone`), (b) ≥1 proof attachment, or (c) claimant email == token `bound_email`. Claimant-attested stamps (`claimant_session`, `claimant_email` — written at filing by the 358 gate) deliberately do NOT satisfy leg 1 — every queued request already has one, so counting them would make the gate a no-op. Review surfaces: pending cards on the seeds page carry "Operator verified" (worksheet by a human — `verification_completed_by != 'system'`) vs "Self-verified" (claimant proof) badges; the worksheet modal shows bound contact, server-computed claimant↔listing match signals (`phoneMatch`/`addressMatch`/`emailDomainMatch`/`boundEmailMatch` — heuristics, null = can't compare), proof attachments, and the sufficiency rubric. `saveVerification` refuses on non-pending requests; `/claim/:token/proof` is rate-limited like the other claim endpoints.
8. Backend consumes the token (on `accept` for OTP tokens, or `approveClaimRequest` for operator-approved ones), flips `org_standing_mode` to `independent`, sets `subscription_status = 'active'` (free-forever gateway), sets seed status to `claimed`, and embeds the gateway upgrade preview in the accept response
9. Owner sees the claim success screen: free-state heading, three Entry Presence mode cards (live from the embedded options; static fallback with "from $X/mo" pricing), and a primary "Upgrade to Starter" CTA with session-aware hrefs (routes through `/auth/login?returnTo=` when no platform session exists — see `docs/LocalBiz/directory_presence_claim_handoff_spec.md`)

**Outreach links are always the tracked shorts.** Every merchant-facing message resolves links through `outreach-openers/outreach-link-vars.ts` (`buildOutreachLinkVars` / `resolveClaimUrlForSeed`): `claim_url` is the compact `/c/{shortCode}` (channel-neutral — the code→token map is permanent so it outlives the token), email bodies render `/qe/{code}` (email-surface scan), and report links are `/re/{code}` (email) / `/rp/{code}` (phone scripts) / `/r{t,s,}/{code}` per channel — long `/place/claim/{token}` and `/seed-report/{seedId}` forms are fallbacks for legacy tokens with no short code, never defaults. Invite/announce/announce-draft emails also carry a "free report" hint + `/re/` link when a published report exists (`getReportKitMeta`/`getLatestPublishedReport` guard — never promise a report that isn't there); the hint is the claim incentive since the full report read is claim-gated.

**Signup links carry tracking too.** `/j/{source}[/{campaign}]` (web route, no DB row — the slug IS the tracking param) 302s to `/auth/signup?ref={source}&utm_source={source}&utm_medium=short_link&utm_campaign={campaign}`; the wizard's UTM/`ref` capture lands it on `users.onboarding_data`. Report artifacts print it: the seed PDF prints `/j/seed-report/{seedId}`, the prospect PDF `/j/prospect-report/{business_prospect_id}`; the seed-report page's "sign up for your own free report" links carry the same attribution inline via `withUTM` (`utm_medium=report_page`, `utm_content` = `claimed_view|locked_preview`).

**Chain-aware announce drafts.** `SeedAnnounceService.getAnnounceEmailDraft` resolves the seed's `directory_chain_groups` membership and returns `chain {groupId, groupName, memberCount, sharedEmail, members[{seedId, businessName, city, state, status, claimed, isSubject, ownerEmail, placeUrl, claimUrl}]}` — sibling claim links are live tokens only (minting for siblings stays with the §7.2 grouped invite). `sharedEmail` = exactly one distinct member `owner_email` (relaxed `loadVolunteeredGroup` criterion — partial coverage resolves, two distinct addresses = ambiguous null); it slots into `to` between the snapshot and campaign fallbacks. The default body names sibling storefronts ("Your other X locations are listed separately — …") and the fragment rail adds `chain_locations` (all members + place URLs), per-sibling `chain_claim_*` (live tokens only, unclaimed only), and `chain_pitch` ("each location claims free and stays its own listing — claimed storefronts roll into one organization"). The modal overlays `draft.contacts.*` onto `resolveProspectChannels` output — the service's listing-first precedence beats a stale raw `business_snapshot` scrape (e.g. a `*.myshopify.com` crawl URL shadowing the curated listing website) — and shows a purple chain chip under the title.

**Suggestion reply (§7.4) — the seed-base response gesture.** `DirectorySuggestionService.respondToSuggestion(suggestionId, {seedId?, to?, subject?, body?, test?}, actorId)` (`POST /api/admin/directory-presence/suggestions/:id/respond`) answers a *consenting* submitter whose suggestion maps to an already-live seed: acknowledges the submission, shows the `/place/{slug}` listing, and delivers the `/qe/` claim + `/re/` report links in one send. Target resolves explicit seedId → `seed_id`/`link_to_seed_id` → exact name+city match (unclaimed + published/invited only). Pending suggestions get `link_to_seed_id` stamped + resolved `duplicate` in the same gesture; other still-pending suggestions from the same submitter are named in the email as "in review" — adjacent-location clusters reply per ready seed instead of bottling on the pending member. Bookkeeping mirrors invites: `invite_email_sent_at/_to` stamped (COALESCE — idempotent), an `email`/`connected` outreach touch with `trigger: 'suggestion_respond'` metadata (`edited`/`message_snapshot` when the operator rewrote the copy), and the intake ticket resolved via `updateStatus`. Guards: `no_consenting_email` (submitter_email + contact_consent required), `seed_claimed`, `seed_not_live`, `send_failed`. **The reply is a compose gesture, not a one-shot send** — `GET .../suggestions/:id/reply-draft?seedId=` (`getSuggestionReplyDraft`) runs the same `resolveSuggestionReplyTarget` + `composeSuggestionReplyCopy` and returns `{to, subject, body, claimUrl, reportUrl, listingUrl, pendingSiblings, fragments}` for `SuggestionReplyEmailModal` (live/test toggle, editable fields, collect-rail fragments — the announce-modal idiom); the operator's edited `to`/`subject`/`body` post back through `/respond` (custom body ships as paragraph HTML, not the template's button markup), and `test: true` sends a `[TEST]` copy with zero bookkeeping. Drafting mints/reuses the claim token like the announce draft — the reply IS the invite. The Owner Requests panel's "Public suggestions" strip carries the "Reply — send claim link" button.

**Audit lane + the full-audit hand-raise.** `SeedReportEvidenceService.resolveSeedAuditLane(seedId)` returns `'full'` ⇔ a non-stub `business_analysis` audit is reachable via the seed's campaign link family (`resolveSeedAuditChain`); `'partial'` = scan audits / cat-id only. The report builds from the substrate alone (lint is the only publish gate), but every merchant-facing section beyond identity is BA-fed — the business audit IS the only requirement for the robust report, and the loop is closed: `resharpenSeedsForCampaign` fires `refreshReport(seedId)` per sharpened seed (best-effort, idempotent via the §22.3 snapshot hash), so the report lands as soon as the audit does. Both `/report/preview` shapes carry `full_audit: {lane, requested_at}`; the operator seed detail (`GET /presence-seeds/:id`) exposes `auditLane` + `latestReport` + `fullAuditRequestedAt`. **The request flow**: the report page offers "Request the full audit" on the partial lane → `POST /api/public/marketing/seed/:seedId/report/request-full-audit` → `SeedReportEvidenceService.recordFullAuditRequest` appends `seed_report.full_audit_requested` to the seed's `claim_activity` ledger + raises a platform-scope `crm_alerts` row (`seed_report_full_audit_request`), idempotent inside `FULL_AUDIT_REQUEST_WINDOW_MS`. The hand-raise is claim-pitch ammunition everywhere: the announce draft inserts a "You asked for the full audit — claim your listing" line, `buildOutreachLinkVars` exposes `{{full_audit_request_line}}` + `full_audit_requested` merge vars, and the seed call script surfaces `callContext.full_audit_requested`.

**Visibility grade (gold-standard ladder).** `resolveVisibilityGrade` in `seed-report-public.ts` computes a merchant-facing grade live — never baked into the immutable DTO (same convention as `audit_lane`/`full_audit`) — from the same observable inputs the gold-standard benchmark measures: BA checklist coverage (`signal_checklist.met/total`, 0.5 weight when present), platform-observed ratio (0.3), `identity_confidence` (high/medium/low → 1/0.55/0.2 at 0.2), and evidence yield (`sources_with_evidence/sources_checked`, 0.2); weights renormalize over the parts present. Bands ≥0.75 `strong` → ≥0.5 `established` → ≥0.25 `emerging` → `hidden`. Both preview shapes carry `visibility_grade: {key,label,caption,provisional,improvement}` — `provisional` on the partial lane ("Early read — the full audit sharpens this", feeding the request-audit pitch) and `improvement` naming the public rung that lifts the grade: hidden→Get Nearby, emerging→Get Seen, established→Get Sales, strong→Get Scale. The page renders it as the four-step ink-ladder card in both views; `GRADE_STEPS` orders worst→best. **Capability-aware pitch**: `getSeedAuditHighlights` also returns `commerce {sells_online, sells_online_on}` — positive evidence only (website.has_online_store / has_pickup_ordering true, or a rendered channels_scanned entry pairing a fulfillment mode with online_payment/order-ahead/marketplace). When `sells_online`, `improvement.pitch` swaps to the `pitch_sells_online` variant — the rung stays grade-mapped but the pitch acknowledges the existing store instead of selling checkout. `website.has_online_store` (+ `_observed_on`) is the BA contract field added for this (marker `business-audit-default-2026-12-31-online-store`): "can customers complete a paid purchase online on any verified public surface" — own checkout, hosted store (Shopify/Square Online/...), order-ahead, marketplace.

**Profile-website invite angle.** `apps/api/src/services/directory/profileWebsitePitch.ts` detects a profile whose website field is missing, broken, or hijacked — the GBP Website button, the Facebook page website link, the Instagram bio link — and the invite copy pitches the seed's `/place/{slug}` URL as the paste target ("you don't need a whole website — your listing is already live") with claiming pitched as the way to keep control. Detection is best-effort evidence reads: BA audit `website.status` + `platforms.{google,facebook,instagram}` + `detected_signals` (WC_MISSING_WEBSITE / WC_BROKEN_WEBSITE / WC_DOMAIN_HIJACKED / WC_PARKED_DOMAIN / WC_UNFINISHED_SITE / WC_THIRD_PARTY_DOMAIN / WC_BUILDER_SUBDOMAIN / DS_BROKEN_PROFILE_LINK, object entries may bind `platforms[]`) + `gap_analysis` website gaps + `channels_scanned` website fields, cat-id `digital_footprint.platforms_found[].has_website`, freshest `mkt_ground_truth_packets` `packet.website` (row exists = GBP observed), and `{platform,url}` social profiles for FB/IG presence. `confidence: 'observed'` = field-level evidence; `'inferred'` = profile exists + business-level site condition (copy hedges those). `unable_to_verify` is inert; an explicit filled field suppresses inferred missing. Site-level hijacked/broken binds to `google` inferred even without a GBP read (dominant website-button surface). Surfaces: `getAnnounceEmailDraft` weaves the paragraph before the claim CTA + `profile_website_pitch` rail fragment + `profileWebsite` payload field; `approveAndInvite` inserts the paragraph; the seed call script appends `spokenPitch` to `claim_ask`; `buildOutreachLinkVars` exposes `{{place_url}}` + `{{profile_website_pitch}}` + `{{profile_website_pitch_spoken}}`. The pitch URL is the plain canonical `/place/{slug}` — never a tracked short (the merchant pastes it into a third-party profile field permanently).

## Post-Claim GBP Public Surfacing

After a seed is claimed and the owner connects + verifies their Google Business Profile, the directory and place pages can surface GBP content (reviews, posts, photos) if the tenant has the `gbp_management` capability:

- **Hard gate:** `gbp_directory_reviews` or `gbp_directory_content` feature key (from tier, BSaaS purchase, or grant)
- **Soft gate:** `tenant_gbp_options_settings.gbp_reviews_display` / `gbp_content_display` (merchant toggle, default true)

When both gates pass, the directory/place pages render `GbpReviewsSection`, `GbpPostsSection`, and `GbpPhotoGallerySection` components. When either gate fails, the components render nothing (self-gating).

Public GBP endpoints: `GET /api/public/directory/:slug/gbp-reviews`, `gbp-posts`, `gbp-photos` (see `apps/api/src/routes/directory-gbp-public.ts`).

See `docs/LocalBiz/GBP_USER_GUIDE_PHASE5.md` for the full operational guide.

## Operator Invite Copy

> You're already listed on the Indianapolis African grocery directory from public information (address, phone, and SNAP where reported). Claim the listing to fix hours or phone, add a photo, and pick your own web address — a suggested pattern or any name you type. Claiming also includes 5 free product slots — items you add go on the map where shoppers browse products, so customers can see what you carry before they visit.

## Non-Goals

- No catalog, cart, checkout, or EBT payment processing
- No contested identity seeding
- No invented hours, ratings, or EBT claims from category labels
- No `tenants.is_demo` for seeded prospects
- No direct `schema.prisma` edits (use `prisma db pull` after migrations)

## Verification

After applying migrations 206-209:

```bash
doppler run --config local -- pnpm prisma db pull
pnpm prisma generate
pnpm checkapi
pnpm checkweb
```

Verify:
- `directory_presence` exists in `subscription_tiers_list`
- 10 seeds in `directory_presence_seeds` with `seed_batch = 'indianapolis-african-grocery-2026'`
- Each listing has `listing_origin = 'directory_seed'` and `is_published = true`
- Each seed has provenance rows for `name` and `address` with `show_on_public = true`
- No SNAP/EBT values are set unless sourced (none in the initial batch)
- Higher tiers retain all existing capabilities
