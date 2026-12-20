# Search Demand Ops — Signal Consumption Workflows (Spec)

**Status:** Draft (v1)
**Date:** 2026-12-20
**Owners:** Product / Marketing Ops / Directory Presence
**Related Specs & Code:**
- `apps/api/src/services/SeoDemandMatchService.ts` — classifier ("data-driven seeding, phase 2"): intent, route, match, category, market
- `apps/api/src/jobs/gsc-search-demand-ingest.ts` — daily GSC pull into `seo_gsc_*` + `seo_query_signals`
- `apps/api/src/routes/seo-demand-admin.ts` — `/summary` `/facets` `/signals` `/gaps` `/markets` `/signals/review` `/signals/queue` `/signals/reclassify` `/classify` `/ingest`
- `apps/web/src/app/(platform)/settings/admin/marketing-ops/search-demand/SearchDemandClient.tsx` — 3-tab operator surface (Signals / Category × market gaps / Markets)
- `apps/api/src/services/marketing/campaign-demand.ts` — per-campaign demand rollup (packet/postcard copy)
- `apps/api/src/services/outreach-openers/outreach-link-vars.ts` — canonical seed/claim/report link resolvers
- `docs/DIRECTORY_PRESENCE_SCALE_AND_CONVERGENCE_SPRINT_PLAN.md` — on-site `/place/search` demand log (a different, complementary lane — not this spec)

---

## 1. Objective

Phase 1 (daily GSC ingest) and phase 2 (route classification + admin triage surface) are live. This spec is **phase 3: the operator workflows that consume the signals** — turning classified demand into queued prospects, audits, campaigns, mailers, and seed batches with a measurable funnel per lane.

Today an operator can review signals one row at a time, queue a store name, or deep-link a category demand into the seek flow. What's missing is the *practice*: defined workflows per route, bulk ergonomics, bind-back actions (typo/name-variant learning), conversion paths (audit-first, gap-driven seeding), and lane-level funnel metrics. This spec defines those workflows and the builds each one needs.

**The signal is evidence, never the decision.** Every workflow keeps an operator confirmation step — nothing in this spec auto-seeds, auto-mails, or fabricates demand numbers.

---

## 2. Data notes (rules every workflow inherits)

- `seo_query_signals` carries `query_norm`, `sample_query`, impressions/clicks 7d/28d/90d, `position_28d`, `top_page`, plus classifier outputs: `intent`, `route`, `match_kind`, `match_id`, `match_name`, `match_confidence`, `seed_id`, `campaign_id`, `category`, `city`, `state`, `review_status`, `queued_prospect_id`.
- **Volumes are floors.** GSC drops anonymized queries (~half of clicks in the current window — 30 clicks per the GSC email vs ~16 in the table). All copy and reports must say "at least" — `campaign-demand.ts` already enforces this phrasing.
- `review_status` ∈ `open | confirmed | rejected | queued`. Confirmed/rejected/queued rows keep their match across `classifyQuerySignals` re-runs (only `open` rows re-classify). Rejection is permanent until reopened.
- Reclassification runs on ingest (daily) and via `POST /classify`; new entities (listings, campaigns, prospects, name_variants) only take effect on the *next* classification pass.

---

## 3. Route → disposition map

Every classified row lands in one lane. Each lane has a defined disposition — this table is the operator's cheat sheet and the funnel metrics' taxonomy.

| Route | Intent | Meaning | Disposition | Workflow |
|---|---|---|---|---|
| `pitch_now` | store | Campaign + audit exists — demand is pitch evidence | Cite in outreach (mailer/packet/openers already do) | W7 |
| `audit_triage` | store | Seeded or campaigned, **no audit yet** | Run audit → becomes `pitch_now` | W2 |
| `seed_signal` | store | Store-name demand, no match — unseeded business *or* typo/unmatched | Queue real names → prospect queue; reject fragments; bind typos to entities | W1 |
| `in_queue` | store | Already in `mkt_prospect_queue` | Awareness only — dedupe at queue time | — |
| `claimed_client` | store | Claimed listing | No outreach; proof-of-value pool | W7 |
| `seek_batch` | category_market | Category demand in a known market | Launch seek batch for category × market | W3 |
| `category` | category | Category demand, no market pin | Attach to nearest known market's batch or content backlog | W3 / W5 |
| `market` | market | Market-level demand | New-market evaluation | W4 |
| `b2b_signal` | supplier | Retailer sourcing demand (shelving, wholesale, distributors) | **Park — separate audience**; see W6 | W6 |
| `product_signal` | product | Product availability demand ("dried fish near me") | Content/category-page backlog | W5 |
| `chain_signal` | chain | Chain/chain-locator research | Low value — periodic reject sweep | W1 |
| `content_signal` | informational | Editorial demand ("list of…") | Content backlog | W5 |
| `noise_signal` | noise | Junk | Reject | W1 |
| `other` / null | — | Unclassifiable | Periodic sweep; reclassify on next pass | W1 |

---

## 4. Operator workflows

### W1 — Signal triage sweep (weekly, ~15 min)

**Goal:** keep the `open` queue honest — real names get queued, fragments get rejected, typos get bound.

1. Filter Signals tab to `seed_signal`, `chain_signal`, `noise_signal`, `other` sorted by impressions.
2. Real store names → **Queue** (existing `POST /signals/queue` — writes `mkt_prospect_queue` with a `search_demand` evidence blob: query, impressions, position, top_page).
3. Generic fragments ("featured stores", "store locators") → **Reject**.
4. Typo/diacritic/near-miss names ("sárraga international market", "enso market") → **Bind to entity** (new — see B2): pick the matching listing; the action writes the query string into the seed's `name_variants` so the next classification pass binds it as a store match.

**Builds needed:** B1 bulk review, B2 bind-to-entity.

### W2 — Audit-first conversion (continuous)

**Goal:** `audit_triage` rows already have a seed/campaign — one audit converts them to `pitch_now`, which unlocks the evidence-based outreach the packet/mailer consume.

1. Filter to `audit_triage`, sort by impressions desc.
2. For each row: **Run audit** (new one-click action → `business_analysis` audit on the campaign; existing capability).
3. On audit completion the row re-routes to `pitch_now` next classification pass.

**Builds needed:** B3 audit-launch action (+ optional batch mode for N highest-demand stores).

### W3 — Gap-driven seeding (biweekly)

**Goal:** category × market demand that outruns supply becomes a seek batch.

1. Gaps tab, `gapOnly=true` (existing filter: `published <= 2 AND gap_score > 0`), sorted by `gap_score`.
2. For each credible gap row → **Launch seek batch** for category × city/state. Today this is a deep link into the seek flow (`Start seek batch`/`Choose market` buttons on signal rows); the gaps table should expose the same action per row.
3. Post-seed, the gap row's `seeds`/`published` counts update and its `gap_score` drops — the tab becomes the scoreboard.

**Builds needed:** B4 gap-row seek launcher (link parity with the signals tab).

### W4 — Market evaluation (monthly)

**Goal:** decide whether market-level demand justifies entering a new geography.

1. Markets tab sorted by `opportunity_score`.
2. Known markets with high scores → seed backlog within market (W3 rows already cover category detail).
3. Unknown markets with repeated demand (e.g. Fort Wayne IN — halal + Ethiopian; Kansas City MO — African) → decision point: direct seed, or stand up an intelligence profile (`mkt_intelligence_profiles` `reference_city`) to learn the market first.

**Builds needed:** none — existing tools suffice; the spec is the runbook.

### W5 — Content lane (quarterly)

**Goal:** non-store demand informs public surface coverage.

- `category` rows without market pin → new `/place/category/*` or city-category pages where the directory lacks coverage (e.g., Caribbean — 0 listings platform-wide).
- `product_signal` → product-availability editorial.
- `content_signal` → FAQ/guide backlog.

**Builds needed:** none initially — read-only backlog on the existing tabs.

### W6 — B2B lane (decision, not yet a workflow)

Supplier/fixture/wholesale queries ("convenience store shelving near me" — 62 impressions at pos 6–8 combined) are **retailer** demand, not shopper demand — the wrong audience for the merchant pitch. Options: a supply-side directory lane, partner/affiliate treatment, or reject as off-topic. **Deferred decision** — see §8 M4.

### W7 — Proof-of-value loop (continuous)

`pitch_now` + `claimed_client` demand is already monetized: `campaign-demand.ts` rolls per-campaign demand into mailer/packet copy and `resolveOpener` injects it into all AI outreach prompts. Operator action: when a claimed client shows sustained demand, add it to the case-study / testimonial pool — no build, just a noted lane.

---

## 5. Proposed builds

| # | Build | Lane | Scope |
|---|---|---|---|
| B1 | **Bulk review** — multi-select on the Signals table; confirm / reject / queue in one action; `queued` rows collapse | W1 | Web + optional `POST /signals/review` batch form (loop is acceptable — 25 rows/page) |
| B2 | **Bind-to-entity** — "Bind" action on an unmatched `seed_signal` row: search listings → pick entity → append `sample_query` to the seed's `name_variants`; next classify pass re-matches it | W1 | New endpoint `POST /signals/bind { queryNorm, listingId }` + name-search picker |
| B3 | **Audit-launch** — "Run audit" on `audit_triage` rows (per-row + optional batch) | W2 | Web action → existing audit start path; batch loops the existing single-run endpoint |
| B4 | **Gap-row seek launcher** — same `Start seek batch` deep link on each gaps-tab row | W3 | Web only (reuse `seekHref`) |
| B5 | **Lane funnel strip** — per-route counts + conversion (signals → queued → campaigned → mailed) on the summary card row | all | `GET /summary` extension or derived from `/facets` |
| B6 | **B2B lane treatment** — deferred pending W6 decision | W6 | TBD |

---

## 6. Current evidence (prd snapshot, 2026-12-19 window)

Route totals (`seo_query_signals`, 28d):

| Route | Signals | Impressions | Clicks |
|---|---|---|---|
| pitch_now | 124 | 693 | 6 |
| category | 239 | 254 | 2 |
| seed_signal | 602 | 250 | 1 |
| chain_signal | 68 | 98 | 0 |
| audit_triage | 18 | 94 | 0 |
| other | 49 | 88 | 0 |
| b2b_signal | 39 | 87 | 0 |
| noise | 13 | 44 | 0 |
| product | 20 | 31 | 0 |
| in_queue | 36 | 31 | 0 |
| seek_batch | 17 | 21 | 0 |
| market | 7 | 13 | 0 |
| brand | 4 | 9 | 0 |
| claimed_client | 3 | 7 | 0 |
| content | 1 | 3 | 0 |

Category supply vs demand (listings vs 28d impressions):

| Category | Signals/imp | Seeded listings | Gap |
|---|---|---|---|
| Ethiopian Grocery | 43 / 81 | 2 | **largest** |
| Asian Grocery | 35 / 67 | 45 | covered; Burmese (~15 imp / 2) + Korean (~22 imp / 0) sub-lanes leak |
| Indian Grocery | 26 / 31 | 2 | high |
| Caribbean Grocery | 26 / 13 | **0** | zero supply |
| Halal Grocery | 20 / 14 | 8 | thin (+ Fort Wayne signal) |
| Middle Eastern | 14 / 7 | 1 | thin |

Named opportunities observed:
- `audit_triage`: Ethiopian Market LLC — 61 imp across 4 queries (pos 4–9); one audit → pitch_now.
- `seed_signal` real names: "ohlihe store 337 w 29th st indianapolis" (10 imp), "millennium african store" (5), "wesenyelesh international market" (5), "little myanmar asian grocery" (2, pos 11), "a hnem asian grocery" (pos 9).
- Typo binds: "sárraga international market" (Saraga is seeded, accent broke matching), "enso market" (pos 6 — probable Enson Mart).
- Markets beyond Indy: Fort Wayne IN (halal meat + halal grocery + Ethiopian), Kansas City MO (African), Overland Park KS (International).
- `b2b_signal`: "convenience store shelving near me" + "c store shelving near me" = 62 imp at pos 6–8; "midwest independent grocery distributor", "cho cho aung asian grocery & wholesale".

---

## 7. Non-goals

- No auto-seeding or auto-queueing — every store enters the queue through an operator click.
- No auto-send mail — the packet/mailer stays operator-triggered per campaign.
- No demand fabrication — "at least" phrasing everywhere; never project anonymized-query counts into the numbers.
- No changes to the classifier's matching rules in this spec (classifier tuning is its own change; `name_variants` binding is the sanctioned operator feedback channel).
- Not the on-site search-demand lane (`directory_search_demand_log`) — separate source, separate surface.

---

## 8. Milestones

| Milestone | Scope | Exit |
|---|---|---|
| M1 — Triage ergonomics | B1 bulk review + B2 bind-to-entity | The ~600-row `seed_signal` backlog is triageable in one session; typo binds re-classify to store matches |
| M2 — Demand → pipeline | B3 audit-launch + B4 gap launcher | `audit_triage` cleared; gap rows launch seek batches without leaving the tab |
| M3 — Expansion + content | W4 market decisions (Fort Wayne first), W5 backlog entries | Fort Wayne seeded or an intelligence profile stands; category gaps enter the seek pipeline |
| M4 — Measurement + B2B call | B5 funnel strip; W6 decision documented | Per-lane funnel visible; B2B lane go/no-go recorded |

## 9. Acceptance criteria

- **B1:** select-all + per-row checkboxes on Signals tab; confirm/reject/queue apply to the selection; `queued` items show the existing `Queued` chip link.
- **B2:** binding "sárraga international market" to Saraga's listing makes the next `POST /classify` pass emit `intent=store` with `match_kind=listing` on that row.
- **B3:** an `audit_triage` row offers "Run audit"; after the audit lands, the row's route flips to `pitch_now` on next classify.
- **B4:** every gaps row renders the seek-batch link with category+city prefilled (same `seekHref` the signals tab uses).
- **B5:** the summary row shows, per route, open/confirmed/rejected/queued counts — the W1 sweep's before/after is measurable.
- All endpoints `requirePlatformAdmin`; all actions re-check `review_status` server-side (no blind batch writes).
