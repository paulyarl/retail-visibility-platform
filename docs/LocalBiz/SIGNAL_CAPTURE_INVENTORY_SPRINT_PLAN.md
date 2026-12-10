# Signal Capture Inventory — Sprint Plan

**Status:** Implemented (migrations 384–385, 2026-12-10) — see amendments below · **Owner:** Platform Eng · **Date:** 2026-12-10

> **Implementation amendments:**
> 1. **Operator workflow simplified per operator direction** — the `status` column is system-managed lifecycle only (`open`/`stale`); the manual `acknowledged/addressed/dismissed` machine was replaced by the acted-checkbox workflow: `acted_at`/`acted_by` + optional `action_category` (7-value taxonomy: `outreach_sent | pitch_material | fix_in_progress | fix_verified | monitoring | not_actionable | other`, filterable) + `action_note`. Unchecking clears the acted mark but preserves note/category history.
> 2. **Migration 385 added — `mkt_host_class_registry`**: the builder/social host sets are now operator-extensible without a deploy (constants ∪ DB cache, constants the floor). Origin case: `ueniweb.com` was missing entirely — the motivating audit's `WC_BUILDER_SUBDOMAIN` was model-emitted but never derivable until the host was registered. Registry UI is a collapsible panel on the inventory page.
> 3. **Prompt contract shipped in the canonical body** (`business-audit-default-body.md`, marker `business-audit-default-2026-12-10-signal-entry-contract-1`) — object-form entries are SHOULD, bare-string fallback explicitly permitted.
> 4. `INT_*` codes capture with the inventory (D8 resolved yes); triage's §S1 filter is unchanged.
**Companion docs:** `docs/LocalBiz/marketing_ops_playbook_catalog_triage_sprint_plan.md` (signal taxonomy + triage engine), `docs/LocalBiz/ENGAGEMENT_BRIEF_SPINE_SPRINT_PLAN.md` (post-import hook precedent)

---

## 1. Problem / Objective

Detected signals (e.g. `WC_BUILDER_SUBDOMAIN`) are computed today only as an ephemeral input to triage evaluation. They are persisted nowhere except as a flattened JSONB side effect on `mkt_campaign_triage_results.detected_signals` — one upserted row per campaign, written only when an operator manually runs `POST /:campaignId/triage/evaluate`, and overwritten on each re-evaluation. There is no history, no per-audit provenance, no cross-campaign inventory, and no operator workflow.

This sprint adds:

1. **Automatic signal capture at audit import time** — every imported audit that carries signal-bearing content writes to a running inventory.
2. **`mkt_signal_captures`** — a running-inventory table keyed per (campaign, signal) with first/last-seen timestamps, occurrence counts, evidence payloads, and operator workflow states.
3. **An upgraded `detected_signals` prompt contract** — entries carry a model-authored narrative, the **actual URL/subject that triggered the signal**, an evidence citation, and the remediation opportunity. Backward compatible with bare-string emission.
4. **An operator page** — filterable inventory with status actions (acknowledge / address / dismiss), narrative-first rendering.

The motivating example: a `profile_repair_audit` for His Grace African Grocery triggered `WC_BUILDER_SUBDOMAIN` (site on `his-grace-african-grocery-store.ueniweb.com`). The audit narrative, the triggering URL, and the remediation opportunity ("migrate to custom domain") all existed in the payload — and all of it was discarded because nothing captures signals at import.

---

## 2. Current State (What Already Exists)

### 2.1 Signal pipeline (Sprint 2A, complete)

- **Canonical taxonomy** — `apps/api/src/services/triage/signal-taxonomy.ts`: families RA/DS/WC/CP/VP/OX, TS validation union, runtime source of truth is the `mkt_signal_registry` DB table (admin-extensible without deploy; migration 308 wires `primary_playbook`/`secondary_playbook` so registered signals enter triage pre-wired).
- **`extractSignals()`** — `apps/api/src/services/triage/signal-extractor.ts`: pure function, no DB. Emits `SignalCode[]` from `business_analysis` audit_data + campaign columns. Precedence:
  1. `model_emitted` — `audit_data.detected_signals[]` present ⇒ authoritative, derived extraction does not run at all.
  2. `derived` — legacy audits without `detected_signals[]`: threshold/host-classification extraction from raw fields. `WC_BUILDER_SUBDOMAIN` fires here via `isBuilderSubdomainHost()` in `website-host-classification.ts`.
  3. `operator_input` — BBB codes, only from the triage pre-flight form. **Out of scope for capture** (never present at import time).
- Emission is **bare codes** — no evidence, no narrative, no subject URL.

### 2.2 Audit import paths

- `MarketingPromptService.importExternalResult` (`apps/api/src/services/MarketingPromptService.ts:694`) — validates against the template's `output_schema`, transactionally creates `mkt_prompt_executions_list` + `mkt_audits_list` rows. Already hosts schema-specific best-effort post-import hooks (discovery attribution propagation, `profile_repair_triage` briefing persistence, enrichment apply).
- `MarketingAuditService.createAudit` (`apps/api/src/services/MarketingAuditService.ts:49`) — the single write path for audit rows. Already runs two best-effort post-create hooks for narrative-bearing audits (`business_analysis` / `category_identification`, non-stub): seed resharpen (`DirectoryPresenceSeedService.resharpenSeedsForCampaign`) and engagement-brief spine refresh (`refreshBriefsAfterAuditImport`). **This is the insertion point for signal capture** — same posture: failure logs and never fails the import.

### 2.3 Prospect grouping

`mkt_campaigns_list.business_prospect_id` groups sibling campaigns (multi-archetype). `triage/controlling-audit.ts` resolves prospect → campaign ids (query override → group members → singleton fallback) — the same resolution shape the capture inventory uses for prospect-scoped rollups. Migration 333's `is_controlling` pin is the precedent for "which audit's breadth do we trust" — relevant to staleness semantics (§6).

### 2.4 Prompt contract

- `business-analysis.schema.ts:836` — `detected_signals: z.array(z.string()).optional()`.
- `seed-business-audit-v2-templates.ts` — template directives already govern when codes may be emitted (e.g. line 400: `WC_BROKEN_WEBSITE` only when the visitor path is verified inaccessible; INT_* admissibility rules).

### 2.5 Ground truth — the motivating audit (2026-12-10, His Grace African Grocery Store)

A real `business_analysis` import for this business **did emit `detected_signals`** — 17 bare-string codes spanning five families (`RA_LOW_REVIEW_VOLUME`, `RA_UNADDRESSED_NEGATIVE_BACKLOG`, `WC_BUILDER_SUBDOMAIN`, `CP_NAP_ADDRESS_DRIFT`, plus 10 `INT_*` intelligence codes). Three facts from that payload shape the design:

1. **The model-emitted lane already fires** — this audit captures cleanly even without derived extraction. But because entries are bare strings, everything lands as `context_quality: 'bare'` until the contract upgrade ships.
2. **A `signal_checklist` block already exists in the payload** — `[{signal, met, evidence}]` with a written evidence sentence per INT_* code (e.g. `INT_UNDEREXPOSED_CREDENTIAL` → "Delivery options and extensive African product lines are documented on site but absent from GBP attributes…"). The model is *already authoring per-signal evidence* — in a side-channel neither the extractor nor any consumer reads, and only for INT codes. This is a harvest source: the evidence collector reads it before falling back to raw field extraction. Note `met: false` entries (e.g. `INT_VERTICAL_SOURCE_DISCOVERY`) are correctly absent from `detected_signals` — the checklist is a superset inventory, only `met: true` entries are signal evidence.
3. **The payload is dense with joinable evidence** even for non-INT codes: `website.issues[]` (verbatim: "Hosted on a free UENI builder subdomain…"), `website.conversion_opportunities[]` ("Migrate to custom domain…"), `gap_analysis.gaps[].gap_description`, `market_opportunities[]`, `outreach_problems[].problem/hook/evidence`. The mechanical collector joins these by signal family — good context is achievable *before* any prompt directive change ships.

Two sharp edges visible in the real payload:

- **URL normalization:** the triggering URL is `https://his-grace-african-grocery-store.ueniweb.com/?utm_campaign=gmb` — tracking-param-laden. `subject_url` capture must strip tracking parameters (`utm_*`, `gclid`, `fbclid`) or every campaign-tagged variant becomes noise across re-audits. The normalized host+path is the inventory key material; the raw URL is preserved in evidence.
- **`detected_signals` includes positive-intelligence codes** (`INT_HIDDEN_TRUST`, `INT_ACTIVE_OPERATIONAL_EVIDENCE`) alongside gap codes. These are not problems to fix — but they ARE operator-actionable for outreach (an underexposed credential is a pitch ingredient). The inventory captures all emitted codes; the operator page distinguishes *gap* signals (fix me) from *asset* signals (use me) via the registry/family metadata. **Decision point D8.**

### 2.5 Admin UI surface

`apps/web/src/app/(platform)/settings/admin/marketing-ops/` hosts the operator pages (campaigns, playbooks, openers, queue, …). The inventory page lives here.

---

## 3. Gap Analysis

| Need | Reality | Implication |
|------|---------|-------------|
| Signals persisted at import | Only persisted by manual triage evaluate, overwritten per campaign | New table + capture hook |
| Per-signal narrative/context | `detected_signals` is `z.array(z.string())` — bare codes | Contract upgrade (union type, backward compatible) + prompt directive updates |
| The actual URL that triggered the signal | Nowhere — host classification is internal to the extractor and discarded | New `subject_url` / `subject` field in contract + mechanical collector fallback |
| Audits other than `business_analysis` carry signals (e.g. `profile_repair_audit`) | Extractor input shape is built around `business_analysis` audit_data; repair audits have no `detected_signals` array at all | Capture hook normalizes any audit payload carrying `website`/`platforms` blocks into extractor input; repair-audit template gains a `detected_signals` requirement |
| Cross-campaign / cross-prospect inventory | Does not exist | New API + operator page |
| Operator workflow on signals | Does not exist | Status columns + transitions endpoint |

---

## 4. Proposed Architecture

```
┌──────────────────────────────┐
│ Audit import                 │  importExternalResult / createAudit
│ (any signal-bearing schema)  │
└──────────────┬───────────────┘
               │ best-effort post-create hook
               ▼
┌──────────────────────────────┐
│ SignalCaptureService         │
│  1. normalize payload →      │
│     extractor input shape    │
│  2. extractSignals()         │  model-emitted ∪ derived-gap-fill (§5.2)
│  3. evidence collector       │  authored narrative first, mechanical fallback
│  4. upsert/diff inventory    │  insert new / touch recurring / mark stale
└──────────────┬───────────────┘
               ▼
┌──────────────────────────────┐
│ mkt_signal_captures          │  running inventory, one row per (campaign, signal)
└──────────────┬───────────────┘
               ▼
┌──────────────────────────────┐
│ Operator API + inventory page│  filter, group, action (ack/address/dismiss)
└──────────────────────────────┘
```

---

## 5. Design Details

### 5.1 `mkt_signal_captures` table (new migration, next number)

```sql
CREATE TABLE mkt_signal_captures (
  id                    VARCHAR(255) PRIMARY KEY,
  signal_code           VARCHAR(120) NOT NULL,
  campaign_id           VARCHAR(255) NOT NULL REFERENCES mkt_campaigns_list(id) ON DELETE CASCADE,
  audit_id              VARCHAR(255) REFERENCES mkt_audits_list(id),  -- first detecting audit
  business_prospect_id  VARCHAR(255),                                  -- denormalized from campaign, indexed
  source                VARCHAR(20)  NOT NULL,   -- 'model_emitted' | 'derived'
  subject_url           TEXT,                      -- the actual URL that triggered the signal (when applicable)
  evidence              JSONB,                     -- narrative / opportunity / mechanical detail, §5.3
  context_quality       VARCHAR(20)  NOT NULL DEFAULT 'bare',  -- 'authored' | 'mechanical' | 'bare'
  first_seen_at         TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  last_seen_at          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  last_audit_id         VARCHAR(255) REFERENCES mkt_audits_list(id),  -- most recent detecting audit
  audit_count           INTEGER NOT NULL DEFAULT 1,
  status                VARCHAR(20)  NOT NULL DEFAULT 'open',  -- 'open'|'acknowledged'|'addressed'|'dismissed'|'stale'
  status_note           TEXT,
  status_updated_at     TIMESTAMPTZ(6),
  status_updated_by     VARCHAR(255),
  created_at            TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT uq_signal_capture_campaign_code UNIQUE (campaign_id, signal_code)
);
CREATE INDEX idx_signal_captures_prospect ON mkt_signal_captures(business_prospect_id);
CREATE INDEX idx_signal_captures_code_status ON mkt_signal_captures(signal_code, status);
CREATE INDEX idx_signal_captures_status_seen ON mkt_signal_captures(status, last_seen_at);
```

**Running-inventory semantics** (not an event log):

- **New signal** on a campaign → insert; `first_seen_at = last_seen_at = now`, `audit_count = 1`.
- **Re-detected** by a later audit → update `last_seen_at`, `last_audit_id`, bump `audit_count`, refresh `evidence`/`subject_url`/`context_quality` (latest authored narrative wins — never downgrade `authored` → `mechanical` for the same signal). If the row was `stale`, it flips back to `open` — a regression the operator must see.
- **No longer detected** by a newer signal-bearing audit on the same campaign → `status = 'stale'` (never delete). Rows already in terminal operator states (`addressed`, `dismissed`) are not flipped to `stale` — the operator's disposition outranks re-detection absence; instead record `last_seen_at` untouched and let the absence speak through `stale`-equivalent filtering. **Decision point D3.**
- `subject_url` is captured whenever the signal is about a specific URL — host-classification signals (`WC_BUILDER_SUBDOMAIN`, `WC_THIRD_PARTY_DOMAIN`, `WC_BROKEN_WEBSITE`, `WC_URL_MISMATCH`, `WC_DOMAIN_HIJACKED`) always have one; profile signals may carry the platform profile URL when the audit provides it. Nullable because not all signals are URL-bound (`RA_REVIEW_DROUGHT`).

### 5.2 Capture semantics: union, not strict precedence

Triage precedence says: model-emitted present ⇒ derived never runs. That is correct for a *verdict* (the analyst's materiality judgment is authoritative — e.g. `nap_consistency.*_variations` inventories observed variants, not materiality claims). But capture is an *inventory*, and the blind spot is real: if the model emits 5 codes and misses a `WC_BUILDER_SUBDOMAIN` the host classifier would catch, strict precedence loses a capture the operator wants.

**Proposal:** capture = model-emitted **∪** derived-only-for-codes-not-emitted. Each row's `source` records which lane produced it (`model_emitted` vs `derived`); a code emitted by both lanes is `model_emitted`. Triage keeps strict precedence — this deviation is capture-only. **Decision point D1.**

### 5.3 Contract upgrade — `detected_signals` entries carry context

Schema (`business-analysis.schema.ts`):

```ts
const signalEntrySchema = z.object({
  code: z.string(),
  narrative: z.string().min(1),          // operator-facing, one sentence, grounded in this audit
  subject_url: z.string().nullable().optional(),  // the actual URL that triggered the signal
  evidence: z.string().nullable().optional(),     // citation into the payload, e.g. "website.issues[0]"
  opportunity: z.string().nullable().optional(),  // remediation angle when one exists
  platforms: z.array(z.string()).optional(),
});
detected_signals: z.array(z.union([z.string(), signalEntrySchema])).optional()
```

Bare strings remain valid — external agents and legacy prompts keep importing cleanly; they capture with `context_quality: 'bare'` + mechanical fallback evidence. Object entries capture with `context_quality: 'authored'`.

**Evidence JSONB shape on the capture row:**

```json
{
  "narrative": "…",              // authored, or null
  "opportunity": "…",            // authored, or null
  "evidence_citation": "…",      // authored pointer into payload
  "mechanical": {                // fallback collector — populated whenever extractable
    "website_url": "…",
    "host_class": "builder_subdomain",
    "issue_texts": ["…"],
    "platform_excerpt": {}
  },
  "context_quality": "authored | mechanical | bare"
}
```

**Mechanical evidence collector** — a new pure helper (`triage/signal-evidence.ts`). Harvest precedence per signal:

1. **Authored `detected_signals` object entry** (post-upgrade contract) — narrative/opportunity/evidence citation taken as-is.
2. **`signal_checklist` entry** (`met: true`, matching code) — the model-authored evidence sentence already present in current payloads; covers the INT_* family today with zero prompt changes.
3. **Raw field extraction** — re-walks the same audit fields the extractor reads, per signal family: WC_* → `website.url` (normalized), `website.status`, `website.issues[]`, `website.conversion_opportunities[]`, host classification; RA_* → review counts/dates, `unanswered_negative_review_examples[]`; CP_* → `nap_consistency` variants + `material_issues[]`; DS_* → the platform block excerpt; any family → joinable `gap_analysis.gaps[]` entries (matched by platform/field overlap) and `market_opportunities[]` titles. It never invents — it quotes. The narrative synthesis is the model's job; the collector is the safety net.

`subject_url` normalization: strip tracking parameters (`utm_*`, `gclid`, `fbclid`, `ref`) and trailing slashes before storage; the raw URL is preserved verbatim inside `evidence.mechanical`. Host-classification signals key off the normalized host+path — a `?utm_campaign=gmb` variant must not bifurcate the inventory across re-audits.

### 5.4 Prompt directive updates (`seed-business-audit-v2-templates.ts`)

Add to the business-analysis template (and the repair-audit template, which currently has no `detected_signals` requirement — **Decision point D4**):

> For every code you emit in `detected_signals`, emit an object: `code` (required), `narrative` (one operator-facing sentence grounded in THIS audit's findings — never generic), `subject_url` (the exact URL that triggered the signal, when the signal concerns a URL or profile), `evidence` (where in this payload the supporting observation lives), `opportunity` (the remediation angle, when one exists). Emit a bare string only when you genuinely cannot ground the code — an ungrounded signal is still more valuable than a missing one.

### 5.5 Capture hook — `SignalCaptureService.captureForAudit()`

In `MarketingAuditService.createAudit`, beside the resharpen/brief hooks, same best-effort posture (try/catch, `logger.warn` on failure, never fails the import):

1. Skip stub audits (`isStubBusinessAnalysisAudit` guard — same as existing hooks). Extend platform eligibility beyond `business_analysis`/`category_identification`: any audit whose payload normalizes into extractor input (carries `website` and/or `platforms` and/or `detected_signals`). **Decision point D2** — the alternative (explicit platform allowlist) is more conservative but misses repair audits, which is where the motivating example came from.
2. Load the campaign row; resolve `platformSignalWeights` via `IntelligenceProfileService.resolveSignalWeightMapForCampaign` (same as `DeliverableSourceService` and the triage-briefing import path).
3. `extractSignals({ campaign, auditData, platformSignalWeights })` — unioned per §5.2.
4. Evidence collection per §5.3 — authored entry lookup first, mechanical fallback always attempted.
5. Upsert/diff per §5.1 — insert new, touch recurring, mark disappeared signals stale. One transaction per campaign-import.
6. Denormalize `business_prospect_id` from the campaign row at write time (campaigns rarely change prospect membership; if they do, a repair script or lazy correction on next capture handles it — same posture as other denormalizations in the codebase).

Pure logic (extraction, evidence, diff computation) is unit-testable without DB; the upsert writes are a thin shell.

### 5.6 API

Under the existing `marketing-ops` router:

- `GET /marketing-ops/signal-captures` — filters: `signal_code`, `family` (derived from code prefix), `status`, `business_prospect_id`, `campaign_id`, `context_quality`, `since`/`until` on `last_seen_at`; joined campaign name/city/category + prospect grouping for display. Pagination consistent with existing operator list endpoints.
- `PATCH /marketing-ops/signal-captures/:id` — status transitions (`acknowledged` / `addressed` / `dismissed` / reopen to `open`) + `status_note`; stamps `status_updated_at`/`status_updated_by` from the request ctx.
- `GET /marketing-ops/prospects/:prospectId/signals` — prospect rollup across sibling campaigns (the multi-archetype grouping). Optional in v1 if the main list's prospect filter + grouping covers it. **Decision point D5.**

### 5.7 Operator page

`apps/web/src/app/(platform)/settings/admin/marketing-ops/signals/` — new admin page, following existing marketing-ops page conventions (client component, same filter-bar/table patterns as the playbooks/queue pages):

- **Default view:** `status = open`, grouped by signal family, sorted by `last_seen_at` desc.
- **Gap vs. asset lens:** gap families (RA/DS/WC/CP/VP/OX) render as problems-to-fix; `INT_*` intelligence codes render as assets-to-use (an underexposed credential or hidden trust signal is outreach ammunition, not a defect). A lens toggle or family-grouped sections; the distinction derives from the code prefix, no schema change needed.
- **Row:** signal label (via `signalLabel` — registry-backed, so admin-registered signals render), business name + city, campaign link, `subject_url` as a link when present, first/last seen timestamps, `audit_count`, `context_quality` badge, status actions.
- **Evidence expander:** narrative first (authored), mechanical detail below (the verbatim issue texts, the URL, host class) — the operator sees the story and the receipts.
- **Filters:** family/code multi-select, status, prospect, context quality, date range.
- **The operator win:** filter `WC_BUILDER_SUBDOMAIN` + `open` → instant call list for the custom-domain pitch, each row pre-loaded with the migration-opportunity narrative.

Follow `skill-saas-admin-dashboard` / `skill-frontend-ux-guardrails` conventions for the page build.

---

## 6. Staleness & audit breadth

A signal disappears either because the business fixed it **or** because a narrower audit didn't look. Migration 333's `is_controlling` pin exists for exactly this problem in the project-phase resolver. Capture adopts a lighter version:

- v1: `stale` is a low-confidence state, not a verdict — the UI labels it "not seen in latest audit" rather than "resolved." Only `addressed` (operator-set) means resolved.
- v2 (optional): only diff staleness when the incoming audit is the controlling audit for the prospect group, or when it is at least as broad (platform coverage) as the first-detecting audit. Deferred unless v1 proves noisy. **Decision point D6.**

---

## 7. Work Streams

### WS-1 — Migration + Prisma model (S)
- `mkt_signal_captures` per §5.1; apply to local + stg + prd per migration discipline; `pnpm prisma:generate`.
- No DB CHECK enum on `status`/`source`/`context_quality` — VARCHAR + app-level constants, matching codebase convention (AGENTS.md enum-sync discipline exists because CHECK enums are a drift hazard).

### WS-2 — Contract upgrade (S)
- `signalEntrySchema` union in `business-analysis.schema.ts`; verify downstream consumers of `detected_signals` tolerate object entries (extractor model-emitted lane must normalize both forms — currently reads strings).
- Prompt directive updates in `seed-business-audit-v2-templates.ts` (business-analysis; repair template per D4); reseed templates on stg.

### WS-3 — Capture service + hook (M)
- `triage/signal-evidence.ts` (pure collector) + `SignalCaptureService` (upsert/diff shell) + hook wiring in `MarketingAuditService.createAudit`.
- Union semantics per D1.
- Unit tests: fixture shaped like the His Grace audit (builder subdomain in `website.url`, no `detected_signals` array — the repair-audit shape) ⇒ `WC_BUILDER_SUBDOMAIN` row with `subject_url`, mechanical evidence, correct timestamps; re-import ⇒ touch not duplicate; narrower audit ⇒ stale flip; authored entry ⇒ `context_quality: 'authored'` and narrative stored.

### WS-4 — API (S)
- List + patch endpoints, validation schemas, ctx propagation per `backend-dev-guidelines` (BaseController/Zod/RequestCtx conventions).

### WS-5 — Operator page (M)
- Per §5.7; vitest coverage for filter/grouping logic.

### WS-6 — Backfill (S, optional)
- One-shot script replaying capture over existing non-stub audits (ordered by `created_at`) so the inventory isn't empty on day one. Egress-aware per AGENTS.md market-push budgeting — batch small, run on stg first. **Decision point D7.**

---

## 8. Decision Points

| # | Question | Proposal |
|---|----------|----------|
| D1 | Union vs strict precedence for capture | Union; triage unchanged (strict) |
| D2 | Platform eligibility: normalize-any-payload vs allowlist | Normalize-any-payload, guarded by stub check |
| D3 | Do terminal operator states (`addressed`/`dismissed`) flip to `stale` when absent? | No — operator disposition outranks absence |
| D4 | Add `detected_signals` requirement to repair-audit template? | Yes — the repair-audit output schema (a downstream artifact) emits no codes at all; the motivating business audit was a full `business_analysis` and did emit them, but repair-scope imports should carry their own signal emission so capture isn't dependent on a parent analysis existing |
| D8 | Inventory scope: include `INT_*` positive-intelligence codes? | Yes — capture everything emitted; the page distinguishes gap signals (fix me) from asset signals (use me in outreach). INT codes are display-only in triage per `seed-intelligence-discovery-signals.ts` but are first-class inventory members |
| D5 | Prospect rollup endpoint in v1? | Defer if list filtering covers it |
| D6 | Breadth-aware staleness (controlling-audit-informed)? | v2, only if v1 proves noisy |
| D7 | Backfill existing audits? | Yes, stg first, small batches |

---

## 9. Risks

1. **Model compliance with the object form.** Models will emit bare strings or thin narratives regardless of the directive. Mitigated by design: union schema never rejects the import; `context_quality` makes compliance measurable; the mechanical collector backfills. The directive's explicit fallback permission ("bare is better than missing") is deliberate — rejecting imports over narrative quality would lose signals.
2. **Duplicate capture across sibling campaigns.** Multi-archetype siblings re-audit the same business; the same signal lands once per campaign. Accepted: capture is per-campaign truthful; the UI groups by prospect. Write-time prospect dedupe was rejected as lossy (which sibling's audit is canonical is exactly the controlling-audit problem).
3. **Union semantics capture noise the analyst deliberately omitted.** A derived code the model consciously chose not to emit (immaterial drift) now appears in the inventory. Mitigation: `source = 'derived'` is visible/filterable; the operator can dismiss. The cost of a false positive in an inventory (a dismiss click) is far below the cost of a false negative (a missed pitch).
4. **Denormalized `business_prospect_id` drift** if campaigns are re-grouped. Low frequency; lazy correction on next capture.
5. **Import-time latency.** Extraction is pure/fast; weight resolution is one cached service call; writes are a handful of upserts per campaign. Negligible against the import transaction itself — but the hook must stay outside the import's critical transaction (best-effort, post-commit), matching the existing hooks.

---

## 10. Verification

- `pnpm checkapi` / `pnpm checkweb` clean.
- New vitest suites pass (`capture`, `signal-evidence`, contract schema).
- `cd apps/web && npx vitest run` for the page logic.
- End-to-end on stg: import the His Grace fixture (or a copy) ⇒ row present in inventory with `subject_url = his-grace-african-grocery-store.ueniweb.com`, mechanical evidence, `open`; operator page renders it; acknowledge transition persists; re-import touches; absent re-import goes stale.
