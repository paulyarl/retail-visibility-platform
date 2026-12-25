# Sprint — Holiday Hours + Org Package Realignment

**Status: complete (2026-12-25).** All phases landed; migrations 442/443/444 applied to local, stg, and prd; witness re-dumped from prd + fixture modules re-synced. Typechecks green (`checkapi`, `checkweb`); all sprint-touched suites green (contract 97, smoke+guards+witness+matrix+tips+postal 314, web suite clean). ~30 pre-existing env/mock-drift failures remain in the api suite (verified identical on HEAD — e.g. `DirectoryPresenceSeedService.businessHours`, `TenantService.trial` — mocks missing `$queryRaw`).

Verify notes found during E: `loadOfferCampaign`'s prospect-signal read got its own fault boundary (a failed `mkt_prospect_queue` read was masking `offer_ladder` exclusions — caught by PostalPacketService tests); S9 smoke now parses `PACKAGE_EXPECTED_TIER` so org-scope packages resolve their bound tier instead of the `directory_presence` fallback; migration 443 made re-runnable (drop-then-add constraint — stg already had it applied).

Follow-ups landed 2026-12-25 (post-sprint): dormant chain copy realigned to the metals — `chain-tiers.ts` shows Get Chain Bronze/Silver/Gold with witness prices ($499/$599.99/$999.99 org-flat) + 444 caps (5/10/25); `chain-pricing.ts`/`ChainPricingSection` collapsed from the fabricated 5-rung per-location ladder to the 3 metal rungs with Talk-to-us CTAs and a rung-by-location-count recommender; the `multi_location` add-on card is now owner-gated (`useAuth` → tenants[].role==='OWNER') and links to `/contact?topic=sales` as the upgrade path. Franchise-patterns-on-metals: `get_franchised` copy + `franchisedOffer` blurb note franchise systems scope on the same Bronze/Silver/Gold levers (data-wise already true — `organizations_list.subscription_tier` accepts any `tier_type='organization'` key and `chain_*` tiers carry `franchise_management`).

Open follow-ups: `?package=` wire vocab keeps `franchised`/`chain_*` keys.

Two specs, one sprint. Ordering principle: correctness fixes first (live bugs, no feature surface), then holiday's merchant-visible value, then the org restructure which consumes the holiday data model.

Specs: `docs/HOLIDAY_SPECIAL_HOURS_SPEC.md` (H) · `docs/ORG_PACKAGE_REALIGNMENT_SPEC.md` (O) · gap-sweep findings: H§8 / O§3b.

## Phase A — Correctness (live bugs, both specs)

| # | Work | Spec ref |
|---|---|---|
| A1 | Migration 443: `period_index`/`holiday_key`/`occasion_label`/`recurs_annually` columns + rekey `@@unique([tenant_id,date,period_index])` (verify live constraint name first); transactional PUT; add new fields to both GET routes + `buildCombinedHoursObject` merge | H-M1, H§8-G1/G6 |
| A2 | GBP tz bug: `syncSpecialHours` reads `s.date` server-local → wrong day on non-UTC servers. Tenant-tz date parts. | H§8-G5 |
| A3 | Propagation gate hot-patch: `validTiers` sort_order comparison — today only `chain_starter` orgs pass (`chain_professional`/`enterprise`/`organization` all 403). Minimal fix in `organizations.ts:1067-1089` (active + carries `propagation` feature, not sort-rank). | O§3b-G2 |

## Phase B — Holiday visible value

| # | Work | Spec ref |
|---|---|---|
| B1 | Storefront LocalBusiness JSON-LD — **new emission** (storefront currently emits none; `generateLocalBusinessSchema` is dead code — revive w/ fixes or wire `LocalBusinessStructuredData`), regular + `specialOpeningHoursSpecification` (closed dates omitted). 45-day window + all grouped occasions; `getUpcomingOccasions`; occasion-grouped block in `BusinessHoursCollapsible`. | H-M2, H§8-G3 |
| B2 | `GET /api/tenant/:id/holiday-presets?pack&year` (server-side resolver — web can't import `shared/`); `shared/holiday-presets.json` catalog; occasion-grouped `SpecialHoursCalendar`; preset picker; 45-day awareness banner; past-date pruning. | H-M3, H§8-G7 |

## Phase C — Org foundation

| # | Work | Spec ref |
|---|---|---|
| C1 | S1 amendment (org-scope `expected_tier_key` asserts org tier, not `tier.tier_key`); migration 442 rewrite (bind `get_franchised`→`organization`, insert 3 chain catalog rows); `PUBLIC_TO_TEMPLATE`/`PACKAGE_EXPECTED_TIER`/`suggestedPackage`/`dryRunBlocker` maps. | O-M1, O§3b-G1 |
| C2 | Channel envelopes on `tier_features` (gate vocabulary — already graded in DB; **recommend re-describing Bronze's existing envelope, not narrowing**); replace `getMinimumTierForFeature('propagation')` gate with per-channel resolution; **build the hours channel** — propagate `occasion_label`-grouped special-hours rows (needs A1 columns — the two specs join here); `propagation_policy` modes in `organizations_list.metadata` for Franchised; flip `chain_enterprise` `is_active`; fill tier `max_locations` (5/10/25) + seed org row from tier at create. | O-M2, O§3b-G5/G6/G7/G8 |
| C3 | `organization` tier: add `franchise_management` to feature list (fixture-first + witness). | O§3b-G3 |

## Phase D — Org surfaces

| # | Work | Spec ref |
|---|---|---|
| D1 | `get_chain_*` v1 artifacts + `get_franchised` v2 (white label/co-marketing — verify no `_disabled` veto under `organization`) → promote pipeline. | O-M3 |
| D2 | Public copy: `public-pricing.ts` (revert franchised name, 3 metal cards — no numbers in copy, cap renders from tier `max_locations`), FeaturesShowcase, ServiceLayerStrip, matrix columns, voice guide. | O-M4 |
| D3 | Internal surfaces: `orgTipEngine`/`tipEngine`/`GrowthTipService` metal names; `franchisedOffer` unlock (`organization_id != null` → sibling count picks metal); `chainOffer` entry; DecisionMatrixService. | O-M5, O§3b-G4 |

## Phase E — Tail

| # | Work |
|---|---|
| E1 | Holiday M4: regenerate-next-year recurrence UX |
| E2 | Apply migrations 442/443 under doppler per env; `pnpm checkapi` + `checkweb` + `pnpm test` green; verify scripts |

## Cross-spec dependencies (why this order)

1. **A1 before C2** — the hours channel propagates `occasion_label`-grouped rows; the columns must exist first.
2. **C1's S1 amendment before any catalog binding** — without it every org package fails validation.
3. **A3 is standalone** — lands the live-bug fix immediately regardless of M2 timing.
4. **B1 before D2** — storefront schema + special-hours display is the demoable artifact for the chain pitch ("one click → every store's holiday hours on-page + in-schema").

## Decisions recorded (change if disagreed)

- Bronze envelope: **re-describe, don't narrow** (existing chain tiers keep categories/products).
- Gate vocabulary: **`tier_features` `propagation_*`** (already graded; no new capability keys) — `org_propagation_*` picks remain grant/display metadata.
- Policy storage: `organizations_list.metadata.propagation_policy` — no new column.
- Metal caps: numbers live only in `subscription_tiers_list.max_locations` (+ org override); copy stays number-free.
