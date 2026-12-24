# Prospect Origin Attribution — Artifact Surface Alignment

**Document Version:** 0.1
**Date:** 2026-12-24
**Status:** Draft for review
**Companion docs:** `COMPETITIVE_WEAKNESS_ATTRIBUTION_SPEC.md` (the lane
vocab + carry machinery), `BRONZE_STANDARD_SPEC.md` (§7.4 — emerging-lane
attribution), `marketing_ops_discovery_leads_handoff_spec.md` (§6, §8.4–8.5 —
handoff + render), `AUDIT_CHANNEL_SCAN_AND_OPPORTUNITY_COLLECTION_SPEC.md`
(two-pass audit architecture the engagement brief ride)

---

## 1. Problem

Scan attribution reaches analysts through exactly two **designed** surfaces:

| Surface | Block | Frame |
|---|---|---|
| `category_audit` prompt path (business audit, cat-id, **and every seek template that resolves this role**) | `=== DISCOVERY LEADS (VERIFY — NOT FINDINGS) ===` | F1 — verify-me hypotheses |
| `signal_triage` (profile-repair briefing) | `=== PROSPECT ORIGIN ===` (bronze / weaknesses / combined) | F2 — pitch framing |
| Deliverable source-material + fulfill prompts | `{{discovery_attribution}}` → same PROSPECT ORIGIN render | F2 — pitch framing |
| Public seed report (page + PDF) | `source_summary.discovery_attribution` | F3 — owner-safe provenance, **bronze only**, label-first |

Everything downstream inherits **transitively or not at all**:

- Fragments that read analyst artifacts (`opener` from `ai_briefing`,
  `anchor` from `repair_triage_briefing`, `problem_pair`/`benefit`/`brief_pain`
  from audit data) carry whatever the analyst confirmed — awareness exists
  but is uncontrolled.
- Three outreach artifacts are **deterministic compute-on-read** with no
  analyst touch at all: hook suggestions (`HookSuggestionService`), call
  scripts (`CallScriptService`), announce drafts (`SeedAnnounceService`).
- The engagement brief — a Pass-2 *analyst* artifact — inherits the
  Discovery Leads block only as a **role side-effect**: its template is
  `prompt_type:'seek'` + category `Engagement Brief`, so `resolvePrompt`
  classifies it `category_audit` and appends leads unconditionally. The
  attribution arrives with F1 *verify-me* framing in a pass whose contract
  is F2 *judgment/pitch* — right data, wrong frame, and entirely
  undocumented.

This spec aligns every artifact surface on an explicit frame and adds a
single analyst touch to the three deterministic artifacts, reusing the
existing render→execute/import lane (`mpt-seed-*` template →
`output_schema` → `OUTPUT_SCHEMA_REGISTRY` → audit row).

## 2. Propagation map (current state)

`bronze_attribution[{reason_key, basis}]` (emerging — the blind spot that
surfaced the business) and `competitive_weaknesses[{weakness_key, basis}]`
(competitive — the incumbent's named exposure) ride
`business_snapshot` → `discovery_context` → `mkt_discovery_attributions`
(migration 317 canonical store; `ProspectAttributionService.resolveForCampaign`
merges own + sibling + child rows — the read every surface below should use).

| Consumer | Mechanism | Lanes | Frame |
|---|---|---|---|
| Business audit prompt | `renderDiscoveryLeadsBlock` | both | F1 |
| Signal-triage briefing prompt | `renderProspectOriginBlock` | both (+combined) | F2 |
| Engagement brief prompt | inherited via `category_audit` role | both | F1 (accidental) |
| Deliverable prompts | `{{discovery_attribution}}` | both | F2 |
| Stub audit (`source='discovery_scan'`) | `deriveDiscoverySignals` code map | both → RA/DS/WC/CP/VP | deterministic |
| Identity packet / seed gate | `discoveryDoubtMarkers` | doubt keys only | deterministic |
| Seed report (public page + PDF) | `discovery_attribution` in DTO | **bronze only** | F3 |
| Bronze profile slots | `recordBronzeDiscoveryFills` / `recordBronzeAuditFill` | bronze | write-back |
| Prospect composer | `listFragments` — none | none | blind aggregator |
| Hook suggestions / call scripts / announce drafts | deterministic services | none | — |

## 3. Epistemic frames — the alignment contract

Three frames, fixed rules, every surface picks exactly one:

- **F1 — verify-me.** Attribution renders as scan-time hypotheses the
  analyst must independently confirm or refute. Evidence surfaces only:
  business audit, cat-id. (Existing: Discovery Leads block.)
- **F2 — pitch framing.** Attribution renders as outreach wedge material —
  "the blind spot that surfaced this prospect" and "the scan's claimed
  exposures — confirm before pitching." Operator-facing analyst artifacts:
  triage briefing, deliverables, **and the three new artifact prompts**.
  Never presented to the owner as a verdict. (Existing: PROSPECT ORIGIN
  block — reuse `renderProspectOriginBlock`, don't fork the copy.)
- **F3 — owner-safe provenance.** Bronze only, rendered label-first from
  `mkt_bronze_reason_catalog` — "why this business appeared in our
  research." Business-facing surfaces: seed report (page + PDF),
  **announce draft**. Weaknesses never reach F3.

The block renderers already encode these rules; new surfaces inherit the
epistemics by reusing them rather than writing new attribution prose.

## 4. Engagement brief — frame alignment (light)

The brief keeps its `category_audit` role (leads block stays — superset
context the Pass-2 analyst may legitimately weigh). Add the F2 variable so
the pitch wedge is explicit rather than implied:

1. `buildEngagementBriefVariablesAsync` (engagement-brief-stamp.ts) gains a
   `prospect_origin` key → `MarketingExecutionService.getInstance().renderProspectOriginBlock(campaign)`
   (resolve through `campaignWithResolvedAttribution`-equivalent —
   `ProspectAttributionService.resolveForCampaign` — so late attribution
   counts).
2. `engagement-brief-default-body.md` — `{{prospect_origin}}` after
   `{{source_audit}}`, with one directive line: framing, not evidence —
   pains still cite `evidence_index` refs into the source audit only.
3. `BRIEF_VARIABLES` + `DEFAULT_BRIEF_MARKER` bump; re-seed.

## 5. Three new analyst artifacts

Each converts a compute-on-read service into the standard single-touch
lane: seeded template → `resolvePrompt` → execute (AI or external
render→import) → validated import → persisted row → compose fragment
prefers it. The deterministic service **remains the floor** — a campaign
with no analyst artifact renders exactly what it does today (same contract
as stub-audit → real-audit supersession).

### 5.1 Common lane

- **Template:** `mpt-seed-*` row, `prompt_type:'seek'`, business-scope.
  Role resolves `category_audit` → the F1 leads block appends free; the
  prompt also injects `{{prospect_origin}}` (F2) via a per-schema
  auto-source block in `resolvePrompt`, mirroring the
  `ENGAGEMENT_BRIEF_SCHEMA_NAME` hook at ~line 1048. **Dual-frame is the
  deliberate choice** — F1 names what to verify, F2 names how to pitch it;
  identical treatment to §4 is the "alignment" in this spec's title.
- **Schema:** new `*.schema.ts` in `apps/api/src/validators`, registered in
  `OUTPUT_SCHEMA_REGISTRY` (market-analysis.schema.ts) with `promptSuffix`.
- **Storage:** `auditPlatform` set → import lands as an `mkt_audits_list`
  row (platform = new value — `outreach_hooks`, `call_script`,
  `announce_draft`; column is `VARCHAR(50)`, **no CHECK constraint, no
  migration**). Audits-tab visibility for free; `audit_data` carries the
  full payload; scalar columns at defaults (the `intelligence_discovery`
  precedent).
- **Variables:** each schema gets a `resolvePrompt` auto-source hook
  filling its evidence inputs + `prospect_origin`, following the
  engagement-brief pattern (fill-only-when-empty so operator overrides win).
- **Compose:** `listFragments` prefers the latest non-superseded artifact
  row for its kind, falls back to the deterministic service. `ref` points
  at `audit_data:<auditId>#...` — block shape unchanged.

### 5.2 Call script — `mkt-seed-callscript-001`

- **Lanes: both (F2).** Highest-value touch — `pain_probe`/`hook` stages
  are exactly where the weakness wedge and the bronze "how we found you"
  line belong.
- **Schema:** mirror `CallScriptService` stage shapes —
  `{verify, hook, bridge, ask, close}` for campaign scripts;
  `{verify, report_hook, verification, pain_probe, transition, claim_ask, close}`
  for seed scripts; each stage `{line, basis?}`. Plus
  `stage_sources[]` citing audit signal / attribution keys used (provenance
  for QC).
- **Inputs auto-sourced:** latest `business_analysis` audit + identity
  packet + `prospect_origin` — the same reads `assembleForCampaign`/
  `assembleForSeed` already make.
- **Read:** `call_script_stage` fragment prefers `platform='call_script'`
  audit row; fallback = deterministic assembly.

### 5.3 Hook suggestions — `mkt-seed-hooks-001`

- **Lanes: both (F2).**
- **Schema:** `{suggestions: [{angle, label, body, subject?, signal_refs[]}]}` —
  `angle` constrained to the `hook-library` vocabulary **or** `custom`;
  `signal_refs` cite audit signals + attribution keys the hook leans on.
- **Inputs auto-sourced:** audit + triggered signals + platform weights +
  `emerging_archetype` (the existing rank-boost input) + `prospect_origin`.
- **Read:** `hook` fragment prefers `platform='outreach_hooks'` audit row;
  fallback = `HookSuggestionService.suggestForCampaign`.

### 5.4 Announce draft — `mkt-seed-announce-001`

- **Lanes: bronze only (F3).** Business-facing — same rule as the seed
  report. Weakness keys must not appear.
- **Render:** `renderProspectOriginBlock` gains a lane filter —
  `(campaign, { lanes: 'both' | 'bronze' | 'weakness' })`, default `'both'`
  (backwards-compatible). The bronze path already exists as
  `renderBronzeAttributionBlock`; the filter just exposes it.
- **Schema:** `{subject, body, provenance_refs[]}` — refs are catalog
  `reason_key`s the copy leaned on (QC can diff claimed vs. used).
- **Read:** `announce_draft` fragment prefers `platform='announce_draft'`
  audit row; fallback = `SeedAnnounceService.getAnnounceEmailDraft`
  (mint:false). Minting stays in SeedAnnounceService — the analyst writes
  copy, not tokens.

## 6. Fragment awareness matrix (target state)

| Fragment | Source | Analyst touch | Lanes |
|---|---|---|---|
| `opener` | briefing `opener_hook` / AI / external | briefing (F2) | both |
| `pitch`, `pitch_part` | opener + header/closer LLM | audit→F1, gen→F2 | both (transitive) |
| `anchor` | operator + `triage_briefing` variants | briefing (F2) | both |
| `problem_pair`, `benefit` | `business_analysis` audit | audit (F1) | confirmed-only |
| `brief_pain` | `engagement_brief` audit row | brief (F1+F2 per §4) | both |
| `hook` | `outreach_hooks` audit → fallback lib | new (F2) | both |
| `call_script_stage` | `call_script` audit → fallback svc | new (F2) | both |
| `announce_draft` | `announce_draft` audit → fallback svc | new (F3) | **bronze** |
| `manual_script` | operator | none | — |
| `link`, `demand_fact`, `qr_artifact` | data artifacts | none | — (report dest is F3) |
| `cascade_step` | pre-composed drafts | inherits generator | — |

## 7. What stays deterministic

Stub audit (`deriveDiscoverySignals`), identity packet doubt markers,
seed report (already F3 bronze), brief spine stamping, links/demand/QR,
manual plays. The composer stays a blind aggregator — awareness lives in
the artifacts, not the assembler.

## 8. Design decisions

- **Per-artifact templates, not one combined pass.** Different stores
  (three platform values), different regeneration cadences (announce on
  token mint; hooks/scripts on audit refresh), different lane rules (§5.4).
  A combined pass would force the strictest frame on everything.
- **`auditPlatform` over dedicated tables.** `mkt_audits_list` is already
  the analyst-artifact store (engagement_brief, intelligence_discovery);
  platform VARCHAR(50) needs no migration; Audits-tab + latest-audit
  resolvers come free. Revisit only if artifact lifetimes diverge from
  audit semantics.
- **Deterministic service remains the floor.** No empty states; analyst
  artifact supersedes on presence only (no "stale" concept in v1 — the
  operator re-runs when the audit refreshes).
- **Reuse `renderProspectOriginBlock`, never fork it.** One renderer =
  one epistemic contract; the §5.4 lane param is the only extension.

## 9. Verification

- `resolvePrompt` renders `{{prospect_origin}}` populated for each new
  schema + the engagement brief (attributed and unattributed campaigns —
  `''` collapses cleanly).
- Announce prompt + output contain **no** weakness keys (assert absent in
  test + schema-level: `provenance_refs` enum-validated against
  reason keys only).
- Import round-trips each schema; audit row lands with correct platform;
  compose fragment prefers it over the deterministic fallback.
- Engagement brief body re-seed: marker bump applies, `{{prospect_origin}}`
  fills, `evidence_index` contract unchanged.
- `renderProspectOriginBlock` lane filter: `'bronze'` output byte-identical
  to the bronze-only block; `'both'` unchanged for existing callers.

## 10. Non-goals

- A `discovery_origin` composer fragment kind (blocks stay `{kind, ref,
  text}` — attribution arrives inside artifact text, not as a block).
- Weakness rendering on any business-facing surface.
- Retroactive re-generation of existing hooks/scripts/drafts — artifacts
  appear on next run.
- Changes to `mkt_discovery_attributions` merge semantics, the audit
  leads block, or the triage prospect-origin block — this spec consumes
  them as-is.
