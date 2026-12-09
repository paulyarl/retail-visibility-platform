# Announce Queue — Operator-Triggered Email Modal Spec

**Status:** Active (v1)  
**Date:** 2026-12-08  
**Owners:** Product / Marketing Ops  
**Related Surfaces:**
- `apps/web/src/app/(platform)/settings/admin/directory/presence-seeds/announce-queue/page.tsx`
- `apps/web/src/app/(platform)/settings/admin/directory/presence-seeds/announce-queue/AnnounceQueueTable.tsx`
- `apps/web/src/components/marketing-ops/SendAnnounceEmailModal.tsx`
- `apps/web/src/components/marketing-ops/ProspectChannelTargets.tsx`
- `apps/api/src/services/SeedAnnounceService.ts`
- `apps/api/src/routes/directory-presence-admin.ts`

---

## 1. Problem

The Four-Act Announce Queue (`/settings/admin/directory/presence-seeds/announce-queue`) surfaces published/invited seeds awaiting announcement, but only provides two manual logging actions:
- `Log announce` (`ProspectTouchLogModal`)
- `Mark announced` (boolean/ledger marker only — does **not** dispatch an email)

Operators cannot trigger an actual announcement email from the queue, and several queued rows lack a resolved claim URL or rich contact channels (website, socials, secondary phones/emails) without navigating away.

---

## 2. Solution: Operator-Triggered `Send email` Modal

Add a **Send email** action to every row in `AnnounceQueueTable` that opens `SendAnnounceEmailModal`.

### Modal Behavior (Mirrors `ProspectTouchLogModal` / `LogContactModal`)
1. **Pulls full contact outreach channels on open:**
   - Queries `GET /api/admin/directory-presence/presence-seeds/:id/announce-email-draft`.
   - Backend resolves `directory_presence_seeds` + `directory_listings_list` + linked `mkt_prospect_queue` (`business_snapshot` / `verified_nap` / `discovery_evidence`) so the modal displays `ProspectChannelTargets` (phones with Call/Text links, email, website, socials).
2. **Resolves claim & listing links:**
   - Resolves `placeUrl` and `claimUrl` via `resolveClaimUrlForSeed(seedId)` (mints an active claim token if none exists and the seed is in `published`/`invited` status).
3. **Pre-fills editable email draft:**
   - **To:** `owner_email || listing_email || snapshot_email || ''` (editable by operator so they can type or paste an email if missing).
   - **Subject:** e.g. `Your [Business Name] listing is live on [Platform Name]`
   - **Body:** Editable plain-text announcement including the public listing link (`placeUrl`) and free claim link (`claimUrl`).
4. **Dispatches & records delivery atomically:**
   - Submitting calls `POST /api/admin/directory-presence/presence-seeds/:id/announce-email` with `{ to, subject, body }`.
   - Backend sends via `emailService.sendEmail(...)` using `unifiedConfig.emailReplyTo` and platform branding, then calls `SeedAnnounceService.markDelivered(seedId, { channel: 'email', notes: ... }, ctx)` so the seed exits the queue cleanly.

---

## 3. Guardrails

- **Operator-triggered only:** No automatic cold email blast on seed publish; an operator explicitly reviews the recipient, contact channels, and copy before clicking **Send**.
- **Idempotency:** If `announce_delivered` already exists, `markDelivered` remains idempotent; `sendAnnounceEmail` still guards against double-sends when `already_delivered` is detected unless explicitly confirmed (or returns `409 already_delivered`).
- **Channel parity:** Uses the shared `ProspectChannelTargets` component so phone/email/website/social links behave identically to `ProspectTouchLogModal` and `LogContactModal`.
