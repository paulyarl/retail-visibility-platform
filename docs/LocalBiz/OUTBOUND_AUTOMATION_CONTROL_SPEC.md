# Outbound Automation Control Plane (migration 448)

Operator governance over automated outgoing messages — no email fires from a
platform automation that ops hasn't inventoried, inspected, and left enabled.

## Pieces

- **Registry** — `OutboundAutomationService` (apps/api) holds the sender
  inventory: key, label, category (`automated` | `transactional` | `operator`),
  the human-readable trigger points, whether the sender is `gated`, and its
  draft/test capability flags.
- **Controls table** — `outbound_automation_controls`: `enabled` is the
  operative gate; `approved_at`/`approved_by`/`review_note` is the review
  stamp; `suppressed_count`/`last_suppressed_at` is the trail a dark sender
  leaves. Rows are lazily created at the registry's `defaultEnabled` on first
  sight; the migration seeds the three live seed-family senders `enabled=true`
  with `approved_at NULL` (grandfathered but flagged unreviewed).
- **Gate** — `isEnabled(key)` consults the row; send paths short-circuit via
  `recordSuppressed(key, meta)` (counter bump + `outbound_automation.send_suppressed`
  audit) instead of emitting. Ungated/unknown keys always pass; a controls-
  read failure fails open so schema lag can't silently mute live senders.
- **Inspection** — the announce-email convention per sender: `draft` returns
  the composed subject/html/text for a concrete seed; `testSend` emits the
  real email to an operator address with a `[TEST]` subject prefix and **no
  state stamps** (no `invite_email_sent_*` writes, no markers).

## Gated senders today

| Key | Send path | Gate behaviour when disabled |
|---|---|---|
| `seed_owner_invite` | `SeedOwnerInviteService.maybeFireOwnerInvite` — publish hook, `PATCH /outreach` owner-email write, sweep, manual send | Evaluator returns `fired:false / disabled_by_operator`; no send, no stamps |
| `seed_group_invite` | `DirectoryPresenceSeedService.inviteSeedGroupAware` — evaluator route, `approveAndInvite`, suggestion approve-as-chain, `/invite` mint gesture | Tokens still mint (claim links work); email withheld; no member stamps; returns `sendSuppressed:true` |
| `seed_claim_invite` | `approveAndInvite` per-seed "ready to claim" email | Token minted, claimUrl returns; email withheld |

Remaining registry entries (`seed_announce_email`, `seed_custom_email`,
`suggestion_reply`, `claim_verification`, `abandoned_cart`,
`billing_notification`, `transactional_commerce`, `intake_notifications`) are
inventory-only — `gated:false`, toggle no-ops until a gate is wired. The
dashboard shows them as "gate not wired".

## API

Mounted at `/api/admin/outbound-automation` (routeRegistry, admin auth):

- `GET /senders` — inventory + control state (staff)
- `POST /senders/:key/enabled` `{enabled}` — flip the gate (admin)
- `POST /senders/:key/review` `{note?}` — stamp `approved_at/by` (admin)
- `GET /senders/:key/preview?seedId=` — composed draft (staff)
- `POST /senders/:key/test` `{to, seedId}` — `[TEST]` send (admin)
- `GET /seed-candidates?q=` — seed picker for the modals (staff)

## Dashboard

`/settings/admin/outbound-automation` → `OutboundAutomationPanel` — per-sender
card with category chip, gated switch, review stamp, suppression counter,
trigger list, and Preview/Test modals (seed picker + iframe srcDoc render).
An amber banner counts enabled-but-unreviewed gated senders.

## Adding a sender

1. Register it in `REGISTRY` — `defaultEnabled:false` unless it is already
   live in prod (new automation ships dark until reviewed).
2. If gated: call `outboundAutomationService.isEnabled(key)` in the send path
   and route the false branch through `recordSuppressed`.
3. For draft/test support expose a compose function that skips state stamps —
   follow `SeedOwnerInviteService.previewForSeed`/`sendTestInvite`.
