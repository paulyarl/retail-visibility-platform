# Prospect Communications Hub — Consolidation + Message Composer — Spec

> Prospect communications are scattered across a dozen surfaces: three log forms writing to two ledgers, three independent send mechanisms, five worklists, and at least eight script/message frameworks that each produce copy the operator then hand-carries to whichever page happens to send or log it. This spec consolidates the surfaces onto the existing **Prospect Communications page** (`/settings/admin/marketing-ops/communications`) — the one prospect-scoped view that already spans seed → campaign → sibling → tenant — and adds a **Composer** that collects fragments from any framework (openers, follow-ups, pitch sections, call-script lines, manual plays, anchors, problem pairs, benefits, hooks, gallery/claim URLs) into a single composed message, then dispatches it on the correct ledger and channel.

**Status:** **Implemented — P1–P4 complete** 2026-12-17 (P1: migration 429, `ProspectComposeService`, timeline drafts/provenance, Composer drawer, Drafts strip, Related links, embedded Openers/Follow-ups, `?compose=1`; P2: shared `OutreachDispatchService` extracted from `sendPendingDelivery`, composed email dispatch with channel-resolved recipient, generalized `SeedAnnounceService.sendSeedEmail`, seed-only send-now; P3: shared `ProspectTouchLogModal` recon fields + `recon` on the log-touch route/`ProvingGroundCadenceService`, seed page inline form replaced, `SeedOutreachHistoryModal` removed + announce-queue deep-link, anchor contact folded into the shared modal via `anchorId` → `recordContactWithAnchor` (§5 row 9); P4: sibling-aware fragment filter + analyst-backed "Summarize issues" summary composer with dual execution; also lazy per-kind fragment loading and the §3.3 dedupe hint). Spec reviewed 2026-12-17 against the live codebase; corrections applied — see §9.1.
**Owner:** TBD
**Scope:** `apps/api` (`ProspectComposeService` new + `ProspectCommunicationService` timeline/summary changes + marketing-ops routes + shared dispatch extraction) + `apps/web` (communications page Composer panel, Drafts strip, fragment picker, embedded framework workspaces, surface de-dup edits) + **one migration** (`429_composition_refs.sql` — `composition_refs` on `mkt_outreach_log`). No new ledgers.
**Gap analysis:** performed 2026-12-17 against the live codebase (staging checkout); the inventory in §2 is the code-truth, not a doc summary.
**Related:** `marketing_ops_multi_archetype_campaign_sprint_plan.md` §7 (multi-archetype outreach message), `seed_outreach_courtesy_window_sprint_plan.md` (announce trigger), `FOUR_ACT_OUTREACH_CASCADE_SPEC.md` (cascade + announce queue), `OUTREACH_TOUCH_LADDER_SPEC.md` (recon fields, pain rationing), `GTM_PROSPECT_DASHBOARD_SPEC.md` (inbound touches), `TRIAGE_REPAIR_OUTREACH_PROBLEMS_SPEC.md` (problem→solution pair contract).

---

## 1. Overview

### 1.1 Request

1. **Consolidate** the prospect-communication surfaces — cascade, announce queue, log touch, log contact, email send — onto the communications page, which becomes the dashboard for all communication functions and frameworks.
2. **Compose** — a way to collect and combine various scripts and messages into a single composed message, targeted at email or any other communication channel.

### 1.2 Why the communications page is the hub (not a new surface)

The timeline is already the only surface that resolves a *prospect* across its whole lifecycle: `mkt_prospect_queue` is the anchor, the service folds in seed touches, every sibling campaign's outreach log, inbound touches, claim and analytics events (`ProspectCommunicationService`, `GET /prospects/:id/timeline`). Every other surface is anchored to one lifecycle stage — seed, campaign, queue row, or tenant. Consolidating onto a stage-scoped surface would leave the same gap; consolidating onto the prospect page removes it.

### 1.3 Design principles

- **Consolidate surfaces, not ledgers.** `directory_seed_outreach_touches`, `mkt_outreach_log`, `mkt_inbound_touches`, and `crm_activities` each carry lifecycle-specific columns (cadence metadata, call_details, follow-up state) and consumers (cadence engine, announce markers, recovery cascade, portal). The spec moves *writes and reads* to one page; it does not merge tables.
- **Compose → pending draft → dispatch** on the existing rail. `mkt_outreach_log.delivery_status='pending'` + `sendPendingDelivery` is already the draft-then-send mechanism for the recovery cascade. The composer produces the same row shape; nothing new learns to send. (The dispatch is extracted to a shared service — §4.3 — because `sendPendingDelivery` still carries recovery-only assumptions.)
- **Collect, never regenerate.** Fragments are references to existing artifacts (an opener row, a pitch's `assembled_text`, a problem pair's `regular` line). The composer copies text into an editable draft; it never re-runs a prompt, so a composed message can't silently drift from what the operator already approved.
- **Channel dispatch is operator-confirmed, not automated.** Email sends via `emailService`; every other channel resolves to its native affordance (tel:/sms:/wa.me links, website form copy, postcard payload, call script view) and flips to `sent` on operator confirmation — the same semantics `sendPendingDelivery` already uses for non-email rows. Automated/durable outbox stays out of scope (courtesy-window Phase 2); the recovery delivery-retry job stays recovery-scoped (see §4.3).
- **Log-what-happened ≠ compose-what-goes-out.** The log modals record past contacts (with channel-specific outcome vocabularies). The composer produces future contacts. Both live on the page; they are not merged.

---

## 2. Surface inventory & duplication map (code-truth, 2026-12-17)

### 2.1 Ledgers

| Ledger | Anchored to | Rows | Channel vocabulary |
|---|---|---|---|
| `directory_seed_outreach_touches` | `seed_id` | Pre-campaign touches; recon intel lives in `metadata.recon_*` (migration 348) | `call, email, sms, mail, form, referral, visit, messenger, whatsapp, social_dm, other` — DB CHECK last widened by migration 426 (chain: 259/262/273/353/422/426) |
| `mkt_outreach_log` | `campaign_id` (NOT NULL) | Campaign outreach; `delivery_status='pending'` = composed draft | `phone, email, website, social, social_dm, whatsapp, messenger, in_person, other` — **route-layer Zod enum** (`contactChannelEnum`, `routes/marketing-ops.ts:456`); no DB CHECK on `contact_channel`/`outcome`/`delivery_status` (migrations 138/153/190) |
| `mkt_inbound_touches` | `prospect_id` (queue row) | Manual inbound capture (migration 423, GTM spec) | `phone, email, sms, form, website, social, whatsapp, messenger, other` (DB CHECK) |
| `crm_activities` | `tenant_id` | Post-claim tenant comms | CRM vocab |

The timeline normalizes the two outbound vocabularies through `CHANNEL_ALIASES` — the *vocabularies themselves* stay dual, which is fine for display but means a composer must pick the right raw channel per target ledger (§4.4). Note the vocabularies are **not** symmetric: the campaign ledger has no `sms`, `mail`, `form`, `referral`, or `visit`; the seed ledger has no `phone`, `website`, `social`, or `in_person`.

### 2.2 Write paths (logging a contact that happened)

| Entry point | Route | Writes | Notes |
|---|---|---|---|
| `LogContactModal` (campaign page, comms page, Call Script tab) | `POST /:id/outreach` | `mkt_outreach_log` | Richest capture: per-channel result options → outcome auto-map, message snapshot/subject, call details, recording, follow-up date; **already carries the Touch Ladder recon block** (as `call_details.recon_*`, written back to the worksheet) + `verification_results` |
| `ProspectTouchLogModal` (queue, comms page, PG comms panel) | `POST /prospect-queue/:id/log-touch` | `directory_seed_outreach_touches` via `ProvingGroundCadenceService.logTouch` | **Canonical seed-touch path**: advances cadence ladder, stamps `next_touch_at`, enforces 3-touches/30d cap, writes through to `mkt_outreach_log` on graduation. Shows resolved channel targets. Already carries `verification_results` (C3/C4 pain/permission) but **not** the recon block; the log-touch route/schema accepts no `recon`. |
| **Seed page inline form** (`presence-seeds/[id]/page.tsx`) | `POST /presence-seeds/:id/touches` | `directory_seed_outreach_touches` **directly** | Duplicate of the shared modal — **bypasses cadence advancement** — and the only surface writing the *seed-ledger* recon fields (`recon` object → `metadata.recon_*`: `contact_reached_role`, `gatekeeper_name`, `owner_presence_timing`, `owner_contact_hint`, …) plus `verification_results` |
| GTM inbound log | `POST /prospects/:id/inbound-touches` | `mkt_inbound_touches` | MVP create-only; also launched per-row and in bulk from the GTM dashboard |
| GTM `BulkLogModal` | `POST /prospect-queue/:id/log-touch` × N | `directory_seed_outreach_touches` | Fourth log-surface variant — batch logging across selected queue rows; intentionally stays a GTM (worklist) feature, not a page feature |
| **Anchor "Record contact"** (seed page) | `POST /outreach-anchors/:anchorId/contact` | **Both** — `mkt_outreach_log` (campaign-scoped, `anchor_snapshot` embedded) **and** `directory_seed_outreach_touches` (seed mirror) | Fifth log variant — `ManualOutreachAnchorService.recordContactWithAnchor` already dual-writes with provenance; the anchor mechanism is worth keeping, the bespoke form is not |
| `SeedOutreachTriggerService` (system) | — (fires on seed create) | `mkt_outreach_log` (`outcome='seed_outreach_scheduled'`) + seed-touch marker, single tx | System writer — the courtesy-window scheduled contact; not operator UI |
| `MarketingAutoFollowUpScheduler` (system) | — (cron) | `mkt_outreach_log` (`outcome='auto_follow_up_scheduled'`) | System writer — auto-schedules follow-up dates; not message composition |
| `TenantCommsActions` | CRM routes | `crm_activities` | Post-claim free-form email + touch log |

### 2.3 Send paths (a message actually goes out)

| Mechanism | Scope | How |
|---|---|---|
| `SeedAnnounceService` announce email | Seed | `GET/:POST /presence-seeds/:id/announce-email[-draft]` — auto-mints claim token, template-bound draft, sends via `emailService`, stamps `announce_delivered` marker |
| `RecoveryResolutionService.sendPendingDelivery` | Campaign | `POST /:campaignId/outreach/:logId/send` — sends email rows via `emailService`, marks non-email as operator-confirmed sent, accepts `{to, subject, body}` overrides, records actuals. **Still recovery-shaped** (recipient chain, hardcoded outcome, notes rewrite, checklist bridge, deliverable gate) — see §4.3 for what the extraction must change. |
| `TenantCommsActions` free-form | Tenant | CRM email |

Three parallel mechanisms — and the middle one (the only generic send) is reachable **only** from the recovery detail page, which filters its list to recovery-prefixed notes, so pending drafts outside a recovery cascade have no dispatch surface at all.

### 2.4 Compose frameworks (surfaces that produce message copy)

| Framework | Produces | Stored |
|---|---|---|
| Opener workspace (`openers` tab) | `opener_text` | `mkt_outreach_openers_list` |
| Follow-ups workspace | doing/telling follow-up text | `mkt_outreach_openers_list` (`message_type`/`followup_number`) |
| Pitch construction (`pitch` tab) | header + opener + 3 preview slots + closer + contact → `assembled_text` | `mkt_outreach_pitches_list` |
| Call Script tab (campaign) | 5-stage spoken script (`GET /:campaignId/call-script` — Verify → Hook → Bridge → Ask → Close) | Generated on demand by `CallScriptService` (`assembleForCampaign`, `assembleReconForCampaign`) |
| **Verification Call Script** (seed page) | 7-stage anchor-driven script (`GET /presence-seeds/:id/call-script?anchorId=&kind=`, kinds `pitch`/`recon` — Verify → Report hook → Verification → Pain probe → Transition → Claim ask → Close) + `ammunition` (outreach_problems) + `benefits` + `callContext` (phone, report_url, claim_url, claim_short_url) | Generated on demand — `CallScriptService` (`assembleForSeed`, `assembleReconForSeed`); a second stage map over the same service |
| Manual plays (`manual` tab) | Template-driven script body | `mkt_campaign_manual_scripts` (+ `mkt_manual_play_templates` library) |
| Anchors | Operator thesis + verification/pain questions | `mkt_outreach_anchors` |
| `outreach_problems` / `benefits` / hooks | Spoken `regular`/`hook` lines, benefit one-liners, hook suggestions | `audit_data` / `repair_triage_briefing` / hook library |
| Recovery cascade (`RecoveryCascadeService`) | Step-composed pending drafts | `mkt_outreach_log` (`pending`) |
| Announce draft | Claim-invite email | composed on demand by `SeedAnnounceService` |
| Link artifacts | Gallery URL, multi-gallery URL, claim URL, place page URL | tokens |
| **Claim QR Kit** | Per-channel QR variants `mail` / `walkin` / `social` / `email` + PNG + styled postcard PDF | `ClaimInviteQrKitService` (`/qr-kit`, `/qr-kit/png?variant=`, `/qr-kit/postcard`) |
| **Report QR Kit** | Report-delivery QR, per-channel variants `in_person` / `phone` / `email` / `social` / `text` + "Refresh report" action | `SeedReportDeliveryService` (`/report-qr-kit*?channel=`) |
| Mailer (`MailerPanel`, campaign Outreach Kit tab, ai/import modes) | 4×6 postcard PDF + QR destination | `PostalMailerService` |

**The two QR kits do not share a variant set** (claim: `mail|walkin|social|email`; report: `in_person|phone|email|social|text`). The composer needs an explicit per-kit channel→variant map; "text channel → the `text` variant" only exists on the report kit.

**None of these can combine.** The pitch assembles a *fixed* structure; everything else emits its own artifact. The operator hand-combines today (copy/paste into an email client or the message snapshot field).

### 2.5 Worklist & position surfaces (prospects needing communication / where they stand)

Announce queue (`/presence-seeds/announce-queue`; `SeedOutreachHistoryModal` is removed in favor of the page deep-link — §5 row 2), seed "awaiting outreach" queue (courtesy window), **Cascade / VAST** (`SeedCascadeCard` on the seed page + `/presence-seeds/:id/cascade` page + cohort view — the Four-Act position readout that decides *which* act's message applies), **Outreach & Enrichment** (seed-page section — touch log + enrichment actions), **Outreach Anchors** (seed-page section — anchor CRUD/activate/retire + per-anchor "Record contact"), recovery detail pending drafts, follow-ups-due dashboard widget, GTM prospect dashboard presets (`needs_outreach`…), PG cockpit Communications tab (`ProspectCommsPanel`), the queue itself.

### 2.6 History surfaces

Communications page timeline (the canonical one — **already includes pending drafts** as events: `getTimeline` fetches `mkt_outreach_log` with no `delivery_status` filter (`ProspectCommunicationService.ts:497-503`), maps `delivery_status` on each event, and `ProspectTimelineEvents` renders `Delivery: pending`; the **summary** excludes only `delivery_status='pending'` at `:930`, so `failed`/`retrying` rows count as contacts today; `:374` is the `listProspects` rollup, not the timeline), `SeedOutreachHistoryModal` (announce queue — removed by this spec, §5 row 2), campaign outreach list ("Recent outreach"), seed-page touches list, `ProspectCommsPanel`.

### 2.7 The duplication table

| Duplication | Surfaces | Cost |
|---|---|---|
| Log-a-touch | `LogContactModal` vs `ProspectTouchLogModal` vs **seed-page inline form** vs anchor **Record contact** vs GTM **BulkLogModal** | 5 forms, 2 vocabularies; the inline form bypasses cadence and is the sole *seed-ledger* carrier of the recon block; anchor contact records anchor provenance the shared modal lacks |
| Send email | announce vs `sendPendingDelivery` vs tenant | Generic send reachable only inside recovery |
| **Call script** | `GET /:campaignId/call-script` (5-stage) vs `GET /presence-seeds/:id/call-script` (7-stage, anchor-driven) | Two stage maps over one service, same job — composer fragments must source from *both* (a seed-side prospect has no campaign script, a campaign prospect has no seed script) |
| **QR kits** | Claim QR Kit + Report QR Kit on the seed page, **different variant sets** | Channel-correct artifacts exist only on the seed page — a comms-page "send by text" can't reach the report kit's `text` variant (or the claim kit's `walkin`/`mail` variants) without these becoming fragments |
| History | timeline vs `SeedOutreachHistoryModal` (removed — §5 row 2) vs campaign list vs seed list vs PG panel | Operator reconstructs the conversation in their head |
| Drafts | created by recovery cascade, editable on recovery detail — **invisible everywhere else** | A draft on a non-recovery campaign is orphaned |
| Channel targets | `ProspectChannelTargets` + `resolveProspectChannels` already shared **on the web side only** (`apps/web/src/lib/prospect-channels.ts`) | The one good precedent — but the API needs a mirrored resolver for dispatch recipients (§4.3) |

---

## 3. The consolidated page

`ProspectCommunicationsClient` gains three regions; everything else stays.

```
┌ Prospect header + lifecycle actions (Verify / Log / Compose) — exists + Compose button
├ At-a-glance strip       — summary stats + channel chips + next follow-up   (exists)
│                           + GTM/cascade position context                   [extended]
├ Drafts strip            — pending/failed/retrying drafts across all siblings (§3.2) [NEW]
├ Timeline                — THE DEFAULT VIEW on prospect load; history is
│                           visible immediately, no interaction required;
│                           draft rows inline w/ Draft chip (§3.4)
├ Composer                — drawer/panel, CLOSED by default — opens on
│                           Compose click or ?compose=1 deep-link (§3.3)     [NEW]
└ Frameworks              — embedded Openers + Follow-ups workspaces (§3.5)  [NEW]
```

**Glanceability rule:** selecting a prospect loads the timeline + summary with **zero further interaction** — that is the page's primary job and the Composer must not displace it. The Composer is a right-side drawer (desktop) / bottom sheet (mobile) that overlays the timeline, closed unless invoked via the header Compose button, a draft's Edit action, or the `?compose=1` deep-link.

### 3.2 Drafts strip

The timeline payload gains a `drafts` array (no second fetch — the rows are already in the events): `delivery_status IN ('pending','failed','retrying')` rows from every linked campaign. This is the single drafts contract — no separate `GET /prospects/:id/messages` and no `include=drafts` toggle. Each card: subject/snippet, channel chip, source badge (`recovery_cascade` when the notes contain `RecoveryCascadeService.CASCADE_NOTE_PREFIX` = `'Recovery cascade'`, not `ReviewCascadeService`'s `'Review cascade —'`; otherwise `composed`), Edit → opens in Composer, Send → dispatch (§4.3). The timeline events already contain these rows; the strip is a filtered view of the same payload. The recovery detail page keeps its recovery-scoped list (its filter stays); the page no longer hides drafts.

### 3.3 Composer — Collect → Combine → Channel → Dispatch

A right-side drawer (or below-header panel) opened by **Compose message** on the prospect header.

**Collect.** `GET /prospects/:id/fragments` returns a typed inventory across the prospect's whole scope — primary campaign + siblings + seed:

```ts
type FragmentKind =
  | 'opener'            // mkt_outreach_openers_list (incl. follow-ups)
  | 'pitch'             // mkt_outreach_pitches_list.assembled_text (+ section refs)
  | 'pitch_part'        // header/closer/contact rows
  | 'call_script_stage' // BOTH script generators — campaign 5-stage + seed 7-stage lines
  | 'manual_script'     // mkt_campaign_manual_scripts.script_body
  | 'anchor'            // mkt_outreach_anchors (thesis + verification/pain questions)
  | 'problem_pair'      // outreach_problems[].{problem,regular,hook,solution}
  | 'benefit'           // benefits[]
  | 'hook'              // hook-library suggestions
  | 'announce_draft'    // SeedAnnounceService draft body (seed scope only)
  | 'cascade_step'      // pending recovery step bodies
  | 'link'              // gallery / multi-gallery / claim / place-page URLs
  | 'qr_artifact';      // Claim QR Kit + Report QR Kit — per-kit channel variants

interface CommsFragment {
  kind: FragmentKind;
  ref: string;           // table:rowId convention — "mkt_outreach_openers_list:abc123",
                         // "mkt_outreach_pitches_list:xyz#closer", "link:claim"
  campaign_id: string | null;   // which sibling produced it
  title: string;        // "Opener · A1 Review Response Gap · close=soft · Dec 12"
  text: string;         // the copyable content (primary option)
  options?: Array<{ label: string; text: string }>;  // problem_pair: regular | hook
  variants?: Array<{ channel: string; url?: string; download_url?: string }>;
                         // qr_artifact / link: per-channel variant URLs + artifact links
}
```

The picker groups fragments by kind with per-kind filters; a `problem_pair` offers its `regular` OR `hook` line as the insert text (operator picks — same rule as the owner-report annex: one spoken line per pair). The inventory is fetched lazily per kind (`GET /prospects/:id/fragments?kinds=opener,pitch,link`) because the call-script assemblers and audit-data reads are not free; the drawer requests the groups it renders.

**Links & QR are first-class rail items, not a fetch trip.** The composer keeps a visible "Links & QR" group listing every artifact the prospect's scope can offer — claim URL (+ short URL), place page, single-gallery and multi-gallery tokens, and each QR kit's channel variants — each with **click-to-insert at cursor** and a copy button. A link/QR never requires opening another surface. The per-kit channel→variant mapping lives in the service (claim: `mail|walkin|social|email`; report: `in_person|phone|email|social|text`); un-minted artifacts show a "mint on send" marker — the claim-token side effect stays deferred to dispatch (OQ2), so collecting is always side-effect-free but the operator sees *what will be inserted* before committing.

**Combine.** Selected fragments become an ordered, editable block list: reorder, drop, inline-edit each block, plus a free-text block. For `channel=email`, a **subject** field appears (defaults from the first opener/header fragment). Dedupe hint, not enforcement: when two selected fragments cite the same evidence (e.g. an opener and its source problem pair), the UI flags "same fact" — the operator decides.

**Multi-archetype summary.** A "Summarize issues" helper inserts the §7.1 summary — the earlier decision that a multi-issue message *summarizes the list* (vs. the in-person rule: hold pains in reserve). It is analyst-backed and merges the operator's current message copy with the prospect's analyst artifacts (engagement brief, `business_analysis` audit, fragments) into one prioritized, deduplicated summary block. Dual execution mirrors the briefing panels: **AI Run** (`POST /prospects/:id/issue-summary/run`, template `mpt-prospect-issue-summary-001`, schema `prospect_issue_summary`) or **External** (render prompt → run in an external LLM → import validated JSON via `/prospects/:id/issue-summary/render` + `/import`). The service falls back to a bundled prompt body when the template row is absent.

**Channel.** Resolved targets come from the same `resolveProspectChannels`/`ProspectChannelTargets` data every surface already shares (web lib; the API mirrors it for dispatch — §4.3): phone (call + sms links), email, WhatsApp (wa.me deep link with encoded body), website (form — copy body), social handles, mail (postcard payload → `PostalMailerService`), in-person (leave-behind text). Unreachable channels render disabled with the reason.

**Dispatch.** §4.3 — save-as-draft or send. For email, the footer mirrors the announce modal's **Live send / Test send** toggle: Test send takes an operator-entered test recipient, sends a `[TEST]` copy via `emailService`, and writes nothing (no draft, no touch, no rollups) — `POST /prospects/:id/messages/test-send`; the email channel stays selectable even when no email is on file so copy can be verified before a live send. Campaign-scoped prospects: **Save as draft** writes a `mkt_outreach_log` pending row **on the prospect's primary campaign** (OQ1 resolved — fragments from sibling campaigns are grouped in the picker, but the ledger target is always the primary campaign; `composition_refs` carries which sibling each fragment came from); **Send** dispatches (email via `emailService`; other channels record operator-confirmed sends). Seed-only prospects have **no pending ledger** (§4.3) — the Composer offers copy-only / send-now and hides Save as draft; in P1 the Composer is gated to prospects with a campaign until P2 lands the seed email send. Either way the sent row lands on the correct ledger with `message_snapshot` = the composed text and `composition_refs` = the fragment refs (campaign column; seed touches carry the same array in `metadata.composition_refs`) — **provenance survives send**, so the timeline can later show "this touch used Opener A1 + problem pair 2 + claim link".

### 3.4 Timeline additions

- Draft rows appear inline with a violet **Draft** chip + Edit/Send actions (excluded from `summary` contact counts — see §4.6).
- `composition_refs` renders as small "from: Opener · hook line · claim link" provenance under the message. Requires `composition_refs` on the API event + web mirror type, and `seedEvent` must surface `metadata.composition_refs` (it currently surfaces no metadata).

### 3.5 Frameworks on the page — embed the workspaces, don't re-render them

The page hosts the generation frameworks as embedded views rather than links, because both workspaces already accept preselect props — embedding is a mount, not a rebuild:

- **Openers workspace** — `OpenerWorkspaceClient` takes `initialCampaignId` + `initialTab`. The page mounts it with the resolved campaign (sibling picker when >1) and the prospect's own campaign selector *replaced* by the page's prospect context — a `hideCampaignPicker` prop (or a wrapper that strips the selector card) so the operator doesn't face two pickers on one screen.
- **Follow-ups workspace** — `FollowUpWorkspaceClient` takes `initialCampaignId`; same treatment.
- Both workspaces are campaign-scoped: for a seed-only prospect the Frameworks region renders an empty state ("No campaign yet — create a campaign to generate openers/follow-ups"), not a broken mount. With multiple siblings the region shows a campaign switch that re-fetches the workspace; mount lazily (`next/dynamic`) so the timeline stays the fast default view.
- The standalone routes (`/openers`, `/follow-ups`) remain for campaign-scoped deep work and existing deep links — the page is an *additional host*, not the only one.

GTM sits **upstream** of the page as the worklist, not inside it — its consolidation is directional linking, both ways:

- `GtmProspectsClient` already links each row to `communications?prospect=<id>`; add a row-level **Compose** affordance → `?prospect=<id>&compose=1`, which auto-opens the Composer drawer (new `compose` URL param on the page — the server `page.tsx` forwards `params.compose` alongside `params.prospect`).
- GTM's per-row Log touch / Log inbound modals and `BulkLogModal` stay — batch logging is worklist behavior, deliberately not moved.
- The page header can surface the prospect's GTM row state (`next_touch_at`, preset hits like `needs_outreach`) as context — cheap join, already loaded server-side for the GTM list.

### 3.6 Related surfaces — jump links

The page should never dead-end. A **Related** button row on the prospect header (rendered from what the prospect actually has — no seed, no seed links) covers every identified surface's *home*, so the hub genuinely routes instead of hoarding:

| Renders when | Buttons → destination |
|---|---|
| Always | GTM row (`/gtm` filtered to the prospect) · Queue entry |
| Has seed | Open seed page → Cascade card (`/presence-seeds/:id#cascade` or `/cascade`) · Claim QR Kit / Report QR Kit sections · Announce-queue row (when `announce_scheduled` and not yet delivered) |
| Has campaign(s) | Open campaign → (exists — per-sibling picker when >1) · Openers workspace (`/openers?campaign=&tab=`) · Follow-ups workspace · Recovery detail (when drafts exist whose notes carry `'Recovery cascade'` or `'Recovery resolution delivery'`) · Mailer / Outreach Kit tab |
| Claimed → tenant | Tenant comms / CRM |
| Worklist exits | Back to queue · Back to GTM dashboard · Back to PG cockpit Communications tab (when the prospect sits in a PG) |

Existing header links (`Open campaign →`, `Open seed →`) fold into this row; the pattern matches the page's own `?prospect=` deep-link contract — every button is a plain `Link`, no state carried. The page also accepts `?seed=<seedId>` / `?campaign=<campaignId>`, which resolve the queue-entry anchor through the filtered prospect list (`GET /prospects?seed_id=|campaign_id=`) — the seed header, cascade page and campaign header each link in with one click so the operator never has to remember the page and re-pick the prospect.

---

## 4. Backend design

### 4.1 `ProspectComposeService` (new, singleton extends `BaseService`)

`ProspectCommunicationService` stays a read-only aggregator for the composer's purposes (its stated contract; note it already owns the `logInboundTouch` write, so it is not literally write-free). The new write service owns:

- `listFragments(prospectId, kinds?, ctx)` — §3.3 inventory. Reads openers/pitches/manual scripts/anchors across `campaign_id + siblings`, `audit_data.outreach_problems`/`benefits` (via the same reads `DeliverableSourceService`/signal-evidence already use), **both call-script generators** (`CallScriptService.assembleForCampaign` / `assembleReconForCampaign` and `assembleForSeed` / `assembleReconForSeed` — resolve each stage's text server-side so `call_script_stage` fragments are real lines, not UI-computed), seed announce draft (delegates to `SeedAnnounceService.getAnnounceEmailDraft` with a `mint:false` option — **it must not mint a claim token during collect**; the draft builder currently calls `inviteSeed` internally when the seed is published/invited and has no claim URL), pending cascade steps, link artifacts, and **QR kit variants** (claim + report kits, each with its own variant set, so a "send by text" picks the report kit's `text` variant URL). Kinds are fetched on demand (`kinds` filter); the call-script groups are the expensive ones.
- `compose(prospectId, input, ctx)` — creates the pending draft row (campaign scope) or returns a non-persisted composed payload for seed-only (`mode: 'send_now'`).
- `sendDraft(draftId, overrides, ctx)` — dispatch (§4.3).
- `listDrafts(prospectId, ctx)` — internal helper folded into the timeline payload (`drafts` array, §3.2), not a separate route.

### 4.2 Routes (`/api/admin/marketing-ops`)

All routes on this router are already gated by `authenticateToken` + `requirePlatformAdmin` (`routes/marketing-ops.ts:244-245`) — register alongside the existing `/prospects/:id/timeline` block and do not add a different guard.

```
GET   /prospects/:id/fragments?kinds=…            → { fragments: CommsFragment[] }
POST  /prospects/:id/messages                     → campaign: { draft }         (mode='draft')
                                                     seed-only: { mode:'send_now', sent, touch_id } (P2; P1 → 409 no_campaign)
PATCH /prospects/:id/messages/:draftId            → { draft }                  (edit before send)
POST  /prospects/:id/messages/:draftId/send       → { success, channel, to?, attempts?, error? }
```

- `POST /prospects/:id/messages` body: `{ blocks: Array<{ kind, ref?, text }>, channel, subject?, mode: 'draft' | 'send_now', outcome? }`. For a campaign draft, `campaign_id` is always the prospect's **primary campaign** (OQ1 resolved) — no `campaign_id` in the body; sibling origin lives in `composition_refs`. In P1 the `send` route accepts only non-email channels (operator-confirmed mark-sent); the email branch is P2.
- `PATCH` / `send` must verify the draft's `campaign_id` is in the prospect's campaign set (the routes are prospect-scoped; don't allow cross-prospect draft IDs) and reject rows already `sent` (409 `already_sent`).
- `GET /prospects/:id/timeline` gains the `drafts` array (§3.2); no `include=drafts` toggle and no `GET /prospects/:id/messages`.

### 4.3 Ledger routing + dispatch

| Prospect state | Draft row | Send behavior |
|---|---|---|
| Has campaign(s) | `mkt_outreach_log` on the prospect's **primary campaign** (always — OQ1 resolved; sibling origins ride `composition_refs`) | Shared dispatch extracted from `sendPendingDelivery` (§ below) — email→`emailService`, non-email→operator-confirmed |
| Seed-only, no campaign | No draft ledger exists for seeds — `directory_seed_outreach_touches` has no pending concept | **Send-now-or-copy only.** Email goes through a generalized seed email send (extend `sendAnnounceEmail`'s transport with an `announce:false` variant that skips the marker and accepts arbitrary subject/body — verify marker rules); the sent row is the seed touch itself (`channel='email'`, `metadata.message_snapshot`, `metadata.composition_refs`). In P1: copy-only, no send |
| Claimed (tenant) | `crm_activities` draft | Hand to `TenantCommsActions` path — out of MVP, link instead |

The seed-scope caveat is a deliberate cut: inventing a pending-draft state on the touch ledger would fight the cadence engine's read of `next_touch_at`. Send-now keeps the courtesy-window semantics — an email *is* a touch.

**Shared dispatch extraction.** `sendPendingDelivery` is the right rail but still carries recovery-only behavior; the extraction must separate the generic path from the recovery path:

- **Signature:** `dispatchPendingDraft(logId, { to?, subject?, body?, outcome?, channel? }, ctx)` — returns `{ success, attempts, error?, to? }`; keeps `campaignId` ownership check and `already_sent`.
- **Recipient:** for composed drafts the recipient must come from the **resolved prospect channels** (API mirror of `resolveProspectChannels` — the web lib is not importable from the API), passed as `to` by the composer/send endpoint. The `mkt_dispute_intake.owner_email → snapshot.deliveryEmail → campaign.email` chain stays **only** for recovery rows (`notes` carries `Recovery resolution delivery`); a composed email must never fall back to the dispute-intake owner.
- **Outcome:** recovery rows keep `outcome: 'left_message'`. Composed rows use the operator-chosen `outcome` (defaulting to the channel's first contact-result outcome, same vocabulary as `LogContactModal`), never a hardcoded `left_message`.
- **Notes:** recovery rows keep the `— pending operator send` → `— sent by operator` rewrite; composed rows have no such suffix — don't depend on it.
- **Checklist bridge:** fires on real sends for both (they are real contacts); the recovery deliverable mark stays gated on `isResolutionDelivery`.
- **Rollups:** `mkt_campaigns_list.last_contacted_at` / `last_contact_channel` stamp on send, same as today.
- **Retry scope:** the failure path still sets `retry_after`, but `recovery-delivery-retry` only picks up notes containing `'Recovery resolution delivery'` or `'Recovery cascade'`. **Composed failures stay terminal** — they remain in the drafts strip for manual retry. Do not widen the retry filter (that would make composed sends automated, contradicting §1.3).
- **Composition refs:** untouched by dispatch; the snapshot rewrite preserves them.

### 4.4 Channel normalization

The composer takes a **canonical** channel (the timeline's normalized vocabulary) and maps to each ledger's raw vocabulary at write time — one mapping table owned by the service. `CHANNEL_ALIASES` is not injective and the two ledgers are not symmetric, so the reverse mapping must be an explicit table, not a literal inversion:

| Canonical | `mkt_outreach_log.contact_channel` | `directory_seed_outreach_touches.channel` |
|---|---|---|
| `phone` | `phone` | `call` |
| `email` | `email` | `email` |
| `sms` | `other` (no `sms` on campaign) | `sms` |
| `whatsapp` | `whatsapp` | `whatsapp` |
| `messenger` | `messenger` | `messenger` |
| `social` | `social` | `social_dm` |
| `in_person` | `in_person` | `visit` |
| `mail` | `other` (no `mail` on campaign) | `mail` |
| `form` / `website` | `website` | `form` |
| `referral` | `other` | `referral` |
| `other` | `other` | `other` |

`text` is not a vocabulary value anywhere — use `sms`. **Social is collapsed to one canonical value** (decision 2026-12-17): the composer picker offers only `social` (maps to campaign `social` / seed `social_dm`); the composer never writes `social_dm` on the campaign ledger. Legacy campaign rows stored as `social_dm` still display as `social` via `CHANNEL_ALIASES` — display unchanged. The campaign ledger is validated by the route-layer Zod enum (`contactChannelEnum`, `marketing-ops.ts:456`), **not** a DB CHECK; the seed ledger is validated by the DB CHECK (migration 426) and `logTouchSchema`. Verify against those, not a constraint diff on `mkt_outreach_log`. `mkt_inbound_touches` is untouched by the composer.

### 4.5 Schema — one migration (`429_composition_refs.sql`)

```sql
ALTER TABLE mkt_outreach_log ADD COLUMN IF NOT EXISTS composition_refs JSONB DEFAULT '[]';
-- [{ "kind": "opener", "ref": "mkt_outreach_openers_list:abc" }, …]
```

Latest applied migration is 428; the new one is 429. `message_snapshot` (existing) holds the composed body; `message_subject` (existing) holds the email subject. Seed touches carry the same refs in `metadata.composition_refs` — no column needed there.

**Compose insert shape (required NOT NULL columns on `mkt_outreach_log`):** `campaign_id` (the prospect's **primary campaign** — OQ1 resolved), `stage_at_time` (campaign's current stage, as `MarketingOutreachService.logContact` does), `contact_channel` (mapped raw value, §4.4), `contact_date` (DATE — pending rows sort at date granularity; that's existing behavior), `outcome` (operator-chosen or the channel default; recovery pending rows use `auto_follow_up_scheduled`), `delivery_status: 'pending'`. `preview_token` is set to the **first gallery/multi-gallery link fragment's token** when the composed message includes one (OQ5 resolved — analytics continuity); otherwise null. `MarketingOutreachService.logContact`'s input type gains `compositionRefs` and writes the column. `OUTCOME_LABELS` has no `draft` key — don't invent a new outcome for pending rows.

### 4.6 Draft visibility (timeline change)

`ProspectCommunicationService.getTimeline` **already includes** pending/failed/retrying campaign rows in `events` (no `delivery_status` filter on the query). The work is:

- add optional `draft: boolean` and `composition_refs` to `ProspectCommunicationEvent` (API) and the web mirror type in `MarketingOpsService.ts`; `draft` is true for `delivery_status IN ('pending','failed','retrying')`;
- add a top-level `drafts` array to `ProspectTimeline` (the same rows, already fetched — §3.2);
- extend the `buildSummary` contact filter from `delivery_status !== 'pending'` to `!['pending','failed','retrying'].includes(delivery_status)` so failed/retrying rows don't count as contacts either; `freshness`/`days_since_last_contact` follow the same gate;
- surface `metadata.composition_refs` in `seedEvent` for seed-touch provenance.

---

## 5. Surface de-dup (the consolidation the request names)

| # | Today | After |
|---|---|---|
| 1 | Seed page inline touch form — sole *seed-ledger* carrier of recon fields, bypasses cadence | Extend `ProspectTouchLogModal` with the recon field group (`contact_reached_role`, `gatekeeper_name`, `owner_presence_timing`, `owner_contact_hint`, … — it already carries `verification_results`), and extend `POST /prospect-queue/:id/log-touch` + `ProvingGroundCadenceService.logTouch` to accept `recon` → touch `metadata.recon_*` (the seed route already accepts `recon`). Seed page renders the shared modal. The cadence-aware write path needs the seed's queue row — verify every seed-touch entry point resolves `queue_entry_id`; where it can't (seed page is seed-anchored), route through `ProvingGroundCadenceService` by seed→queue lookup or keep the seed route but fold cadence advancement into it |
| 2 | `SeedOutreachHistoryModal` on the announce queue | Announce-queue row links `?prospect=` deep-link to this page (deep-link support already exists); **`SeedOutreachHistoryModal` is removed** (decision 2026-12-17 — no second history surface) |
| 3 | Recovery detail = sole draft dispatcher | Drafts strip (§3.2); recovery detail keeps its cascade-context view, dispatch API is shared |
| 4 | "Send email" only via seed announce | Composer's email channel covers seed (send-now) and campaign (draft→send); `SeedAnnounceEmailAction` stays as the *announce-template* convenience (it owns claim-token minting + marker semantics) |
| 5 | Header log entries (Log contact / Log touch / Send email — conditionally rendered: Log contact only with a campaign, Log touch only for seeds not dismissed/campaign_created, Send email for seeds) | Lifecycle-aware single cluster: **Compose** (primary), **Log contact|touch** (the right modal by stage — unchanged), Send email stays for announce convenience until Composer covers it |
| 6 | Openers / Follow-ups are standalone workspaces the operator navigates to, then re-picks the campaign | Embedded on the page with the campaign preselected (§3.5); standalone routes remain; seed-only prospects get an empty state |
| 7 | GTM rows link to the comms page read view; composition starts from scratch | GTM row Compose action deep-links `&compose=1`; the drawer opens with the prospect already resolved |
| 8 | Seed page comms sections — Verification Call Script, Outreach & Enrichment, Outreach Anchors (incl. per-anchor Record contact), Claim QR Kit, Report QR Kit, Cascade card | Every one of their *outputs* becomes a fragment (call-script stages, anchors, QR variants) or a page action (record-contact folds into the shared touch modal carrying `anchor_id` provenance; cascade position renders as header context next to the GTM state). The seed page keeps the admin/lifecycle sections — enrichment, QR *styling*, kit PNG/postcard downloads stay there; the composer consumes their artifacts |
| 9 | Anchor Record contact is a 5th write path | The shared touch modal gains an optional `anchorId` and delegates to `recordContactWithAnchor` — its existing dual-write (`mkt_outreach_log.anchor_snapshot` + seed-touch mirror) is the provenance mechanism; no new write path is invented |

The PG comms panel, queue modals, GTM per-row/bulk logging, and campaign outreach card are *not* removed — they keep working; the page is the canonical read+compose hub.

---

## 6. Phasing

| Phase | Delivers | Depends on |
|---|---|---|
| **P1 — Composer, copy-side** | `listFragments` (lazy per kind), `compose` → campaign pending draft, `drafts` on the timeline payload + Drafts strip, channel affordances (tel/sms/wa.me/copy), fragment picker + combine UI, provenance on timeline, embedded openers/follow-ups workspaces (`hideCampaignPicker` prop + empty state), `&compose=1` deep-link + GTM row action, **operator-confirmed send for non-email channels** (mark sent — so a draft isn't a dead-end; no email dispatch). Composer gated to prospects with a campaign | — |
| **P2 — Email dispatch + seed compose** | Extract `sendPendingDelivery` to shared dispatch (§4.3); `POST …/messages/:draftId/send` email branch; generalized seed email send; seed-only `send_now` compose | P1 |
| **P3 — Surface de-dup** | §5 rows 1–2 (shared modal + recon fields + log-touch recon input, announce-queue deep-link) | P1 (page is the target) |
| **P4 — Multi-archetype** | Sibling-aware fragment grouping + "Summarize issues" bullet composer (§7.1 template realization) | P1 |

Each phase is independently shippable; P1 alone removes the "hand-carry copy between pages" workflow.

---

## 7. Out of scope

- **Automated delivery / durable outbox / scheduled sends** — courtesy-window Phase 2 owns that; dispatch here is operator-triggered, and the recovery delivery-retry job stays recovery-scoped.
- **Merging ledgers or normalizing the dual channel vocabularies in storage** — display normalization exists; write-side mapping (§4.4) is the boundary.
- **Inbound composition** (reply threading) — inbound stays log-only (`mkt_inbound_touches` MVP).
- **Tenant comms consolidation** beyond the claimed-prospect handoff link (§4.3 row 3).
- **Editing the framework generators** — openers/follow-ups/pitch construction are sources, unchanged.

## 8. Decisions (resolved 2026-12-17 walkthrough)

All open questions are closed. Each decision is reflected in the section named.

| # | Question | Decision | Where |
|---|---|---|---|
| OQ1 | Sibling-target rule for the draft row | **Primary campaign always.** The composer groups fragments from all siblings, but `campaign_id` is always the prospect's primary campaign (no sibling picker for the ledger target); sibling origin lives in `composition_refs`. | §3.3, §4.2, §4.3, §4.5 |
| OQ2 | Seed-scope email before claim-token mint | **`mint:false` flag** on `SeedAnnounceService.getAnnounceEmailDraft` — collect never mints. Un-minted claim links show the "mint on send" marker; minting stays at dispatch/announce. | §3.3, §4.1 |
| OQ3 | `call_script_stage` persistence | **Resolved (code):** `CallScriptService` exposes `assembleForCampaign`, `assembleForSeed`, `assembleReconForCampaign`, `assembleReconForSeed`; fragments are computed at `listFragments` time against the persisted intel base — no extraction. | §2.4, §4.1 |
| OQ4 | `mkt_outreach_log.contact_channel` live CHECK | **Resolved (code):** no DB CHECK on `contact_channel`/`outcome`/`delivery_status`; the route-layer Zod enum (`contactChannelEnum`) is the constraint; seed path validated by migration 426 CHECK. | §2.1, §4.4 |
| OQ5 | `preview_token` carry-through | **Yes — first gallery/multi-gallery link fragment's token** is written to `mkt_outreach_log.preview_token` at compose; null otherwise. | §4.5 |
| — | Composed-failure retry scope | **Stay manual.** Composed drafts whose send fails remain terminal in the drafts strip for operator retry; the recovery-delivery-retry job stays scoped to recovery-prefixed notes. | §4.3 |
| — | Social channel canonicalization | **Collapse to `social`.** Picker offers only `social` (campaign→`social`, seed→`social_dm`); composer never writes `social_dm` on the campaign ledger. Legacy rows keep displaying as `social`. | §4.4 |
| — | Checklist bridge on composed sends | **Fire for all real sends** (composed sends are real contacts); the recovery deliverable mark stays recovery-gated. | §4.3 |
| — | P1 phasing | **P1 includes operator-confirmed send for non-email channels** (mark sent) so a pending draft is never a dead-end; P2 adds email dispatch, shared dispatch extraction, and seed send-now. | §4.2, §6 |
| — | `SeedOutreachHistoryModal` | **Remove** it; the announce queue deep-links `?prospect=` to the communications page. | §2.5, §2.6, §5 row 2 |

## 9. Gap-sweep register (verified 2026-12-17)

Every factual claim in §2–§4 was re-checked against the codebase. Results:

**Verified accurate:**
- Route paths: `GET /prospects/:id/timeline`, `POST /prospect-queue/:id/log-touch`, `POST /presence-seeds/:id/touches`, `POST /prospects/:id/inbound-touches`, `POST /:campaignId/outreach/:logId/send`, `GET|POST /presence-seeds/:id/announce-email[-draft]`, `GET /presence-seeds/:id/call-script?anchorId=&kind=`, `GET /:campaignId/call-script`, `POST /outreach-anchors/:anchorId/contact`, QR kit routes (`/qr-kit[/png|/postcard]`, `/report-qr-kit*`).
- Channel vocabularies: `contactChannelEnum` = 9 values incl. `social_dm`/`messenger` (routes/marketing-ops.ts:456); log-touch enum = 10 values; dual-vocabulary normalization claim stands.
- Pending-draft exclusion in `ProspectCommunicationService` (:374 list rollup, :930 summary); `delivery_status` semantics in `MarketingOutreachService` (:243).
- Columns: `mkt_outreach_log.{message_snapshot,message_subject,preview_token,anchor_snapshot}`, `directory_seed_outreach_touches.metadata` (migration 348 — announce payload/C3-C4 verification results; `metadata.composition_refs` is viable with no column change), `mkt_inbound_touches` (migration 423).
- `OpenerWorkspaceClient{initialCampaignId,initialTab}`, `FollowUpWorkspaceClient{initialCampaignId}`, `GtmProspectsClient` → `?prospect=` link + `BulkLogModal` + Log-inbound rows.
- `getAnnounceEmailDraft` auto-mints a claim token via `inviteSeed` when the seed is published/invited and has no active claim URL — OQ2 confirmed real.

**Corrected in the first sweep:**
1. `recordContactWithAnchor` (ManualOutreachAnchorService) **dual-writes** — `mkt_outreach_log` (with `anchor_snapshot`) + a seed-touch mirror — not seed-only as first drafted (§2.2, §5 row 9).
2. `CallScriptService` persists `mkt_outreach_intelligence` (unique per campaign) — call-script fragments can resolve against a stored intel base; open question 3 resolved.

**Added in the first sweep (missed surfaces):**
3. `SeedOutreachTriggerService` — courtesy-window system writer: `mkt_outreach_log` row (`seed_outreach_scheduled`) + seed-touch marker in one tx (§2.2).
4. `MarketingAutoFollowUpScheduler` — cron writer of `auto_follow_up_scheduled` log rows (§2.2).
5. `MailerPanel` location named (campaign Outreach Kit tab; §2.4).
6. `mkt_outreach_intelligence` / `OutreachIntelligenceTab` — adjacent contact-prep surface (owner name/email confidence, preferred channel, salutation). Not a message surface; **not consolidated**, but the composer's channel picker should prefer `preferred_contact_channel`/`recommended_salutation` when the campaign's intel row exists — added as a fragment-adjacent input.

### 9.1 Review pass corrections (2026-12-17, second read)

1. **Timeline already includes drafts** — `getTimeline` does not filter `delivery_status`; pending rows are already events and `ProspectTimelineEvents` renders `Delivery: pending`. §2.6/§4.6 rewritten; `:374` is the `listProspects` rollup, not the timeline.
2. **Summary excludes only `pending`** — `failed`/`retrying` count as contacts today; §4.6 now extends the filter to all three.
3. **`sendPendingDelivery` is recovery-shaped** — recipient chain, hardcoded `left_message`, notes rewrite, checklist bridge, deliverable gate, retry-job note filter. §4.3 now specifies the shared extraction and the composed-row behavior.
4. **P1 draft dead-end** — the recovery detail page filters to recovery-prefixed notes, so composed drafts never appear there; P1 now includes operator-confirmed send for non-email channels (and the Composer is gated to campaign-scoped prospects until P2).
5. **Middleware is `requirePlatformAdmin`** (`routes/marketing-ops.ts:244-245`), not `requirePlatformStaff`; §4.2 corrected.
6. **`resolveProspectChannels` is web-only** (`apps/web/src/lib/prospect-channels.ts`) — the API needs a mirror for dispatch recipients; noted in §2.7/§3.3/§4.3.
7. **QR kit variant sets differ** — Claim kit `mail|walkin|social|email` (`ClaimInviteQrKitService.ts:64`), Report kit `in_person|phone|email|social|text` (`directory-presence-admin.ts:3668-3670`); §2.4/§3.3 corrected.
8. **Recon-field scope** — `LogContactModal` already carries the recon block + `verification_results`; `ProspectTouchLogModal` already carries `verification_results`; the seed route already accepts `recon`; what's missing is the modal recon block and `recon` on the log-touch route/`ProvingGroundCadenceService.logTouch`; §2.2/§5 row 1 re-scoped.
9. **OQ3/OQ4 resolved** — `CallScriptService` already exposes the seed assemblers; `mkt_outreach_log` has no channel/outcome/delivery_status CHECK (route-layer Zod enum instead).
10. **Two `CASCADE_NOTE_PREFIX` constants** — `RecoveryCascadeService` = `'Recovery cascade'`, `ReviewCascadeService` = `'Review cascade —'`; §3.2/§3.6 name the recovery one.
11. **`CommsFragment` shape** — added `options` (problem_pair regular/hook) and `variants` (QR/link per-channel URLs); `ref` standardized to table:rowId.
12. **Channel mapping is an explicit table** (§4.4) — `CHANNEL_ALIASES` is not invertible and the ledgers are asymmetric (`text` removed in favor of `sms`).
13. **Migration numbered 429** (latest applied: 428); compose insert shape and `MarketingOutreachService.logContact` input change named (§4.5); API/web event type changes named (§4.6).
14. **Drafts contract de-duplicated** — timeline payload `drafts` array is the single contract; `include=drafts` / `GET …/messages` / separate `listDrafts` route dropped.
15. **Frameworks embed** — seed-only empty state, sibling switch, lazy mount; `&compose=1` server `page.tsx` forwards `params.compose`.

**Still open:** none — all open questions and recommendations resolved in the 2026-12-17 walkthrough (§8).

## 10. Verification plan

- **Typecheck:** `pnpm checkapi` and `pnpm checkweb` (new service, routes, timeline types, web mirror types).
- **API unit tests (vitest, `apps/api/src/services/__tests__/`):**
  - `ProspectComposeService.test.ts` — fragment inventory per kind (incl. both call-script generators, QR variant mapping), `compose` insert shape (required NOT NULL columns, mapped channel, `campaign_id` always primary, `preview_token` from first gallery link), `compose` seed-only `mode:'send_now'`, `PATCH`/`send` ownership rejection, channel normalization table (each canonical → campaign/seed raw value; `social` only), `mint:false` never calls `inviteSeed`.
  - `ProspectCommunicationService.test.ts` — timeline includes pending/failed/retrying events with `draft: true`; `drafts` array populated; summary excludes all three statuses; `seedEvent` surfaces `metadata.composition_refs`.
  - `dispatchPendingDraft` (extracted) tests — composed email recipient comes from the passed `to` (never the dispute-intake fallback), composed outcome honored, recovery rows unchanged, retry-job filter still excludes composed rows; checklist bridge fires on composed sends.
- **Web tests (`cd apps/web && npx vitest run`):** fragment picker options (problem_pair regular/hook), drafts strip badge (`Recovery cascade` vs composed), channel mapping display, announce queue deep-link (modal removed).
- **Migration:** apply `429_composition_refs.sql` locally; verify column default `'[]'` and existing rows unaffected.
- **Manual smoke (staging):** compose a campaign draft from fragments, confirm it lands on the primary campaign and appears in the timeline + drafts strip with provenance, mark sent on a non-email channel, and confirm summary counts/`last_contacted_at` behave as specified; confirm seed-only prospect shows copy-only compose (P1) and send-now (P2); confirm the announce queue deep-link opens the page and the old modal is gone.
