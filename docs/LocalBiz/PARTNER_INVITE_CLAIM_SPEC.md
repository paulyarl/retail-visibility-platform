# Partner Invite & Claim Specification
## Pre-Built Shell → Email Invite → Claim at First Sign-In

**Status:** v0.1 — Draft for review
**Date:** 2026-12-14
**Owners:** Product / Partnerships / Platform
**Depends on:** AGENCY_ENGAGEMENT_SPEC §2.1a/§9.5.2, `PartnerProvisioningService` (`provisionShell`, `assignPartnerOwner`, `ownerPending`), `POST /api/admin/partner-program/partners`

---

## 1. The Gap This Closes

BD can provision a partner today (`POST /api/admin/partner-program/partners` → agency org + hero + `get_agency` portal surface, `ownerPending: true` in metadata) — but ownership only transfers to an **existing user** (`assign-owner` resolves by email). A recruited agency contact who has never signed up cannot be handed the shell.

This spec adds the missing direction of the §9.5.2 handshake: `agency_client_invitations` is *agency → merchant*; `partner_invitations` is *platform → agency*. The operator creates the shell and sends one link; the recipient claims the org at first sign-in and lands in their own partner portal — no ops follow-up, no "sign up first, then tell us."

## 2. Model

### 2.1 `partner_invitations` (new migration — next free number)

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | `pinv_<id>` — `id-generator` convention |
| `organization_id` | TEXT NOT NULL → `organizations_list(id)` | `ON DELETE CASCADE` — a deleted shell kills its invites |
| `email` | CITEXT/TEXT NOT NULL | invitee address; normalized lowercase |
| `token_hash` | TEXT NOT NULL UNIQUE | sha256 of the mailed token (mirrors `agency_client_invitations.token`) — raw token lives only in the email |
| `role` | TEXT NOT NULL DEFAULT 'owner' | reserved — only 'owner' is claimable in v1 |
| `status` | TEXT NOT NULL DEFAULT 'pending' | `pending` → `accepted` \| `expired` \| `revoked` |
| `invited_by` | TEXT NOT NULL | admin user id |
| `accepted_user_id` | TEXT | set on accept |
| `expires_at` | TIMESTAMPTZ NOT NULL | 14 days (mirrors §9.5.2) |
| `accepted_at` / `created_at` / `updated_at` | TIMESTAMPTZ | |

Indexes: `(email, status)` for the opportunistic claim at signup; `(organization_id, status)` for roster counts; `expires_at` partial on pending for the sweeper.

One pending invite per `(organization_id)` — enforced by partial unique index `WHERE status='pending'` (re-issue revokes the previous, never stacks).

### 2.2 Roster surfacing

`listPartners` rows gain `invite_pending` (`SELECT … FROM partner_invitations WHERE organization_id=o.id AND status='pending'`). The drawer Ownership row reads: *"Unassigned — invite sent to {email} (expires {date})"* when `owner_pending && invite_pending`.

## 3. Flows

### 3.1 Create-with-invite (primary)

`POST /api/admin/partner-program/partners { name, inviteEmail }` — exactly one of `ownerEmail` / `inviteEmail` may be sent:

1. `provisionShell(ownerUserId: null)` → org + hero + portal surface, `ownerPending: true`.
2. Insert `partner_invitations` row (raw token minted, sha256 stored).
3. `emailService` sends the invite — **partner register per the Voice Guide** (§5 public-partner register): subject *"You've been invited to run {Org} on VisibleShelf"*; body is plain promise-language: what the org is, that the roster/portal/billing already exist, one CTA → `/partner/invite/:token`. No internal vocabulary (`tenant`, `org_id`, `provision`).

The roster button/modal gains a third radio: **Assign existing user · Invite by email · Leave unassigned**.

### 3.2 Invite on an existing ownerless partner

`POST /api/admin/partner-program/orgs/:orgId/invitations { email }` — guards: org exists + `metadata.type` non-null + `ownerPending` (a partner with an owner can't be re-invited; use `assign-owner` for transfer). Re-sending to a new email revokes the prior pending row and mints a fresh token.

`GET /api/admin/partner-program/orgs/:orgId/invitations` — status list for the drawer (sent/accepted/expired history).

### 3.3 Claim — `/partner/invite/:token` (public page)

1. `GET /api/partner/invitations/:token` → `{ orgName, status, expiresAt, emailHint }` (email masked: `a***@agency.com`). Expired/revoked/accepted → friendly terminal state, no retry CTA on terminal statuses.
2. Recipient acts:
   - **Signed in as the invited email** → Accept.
   - **Signed out or different account** → sign-in/sign-up link carrying `?invite=<token>`; post-auth it returns to the claim page.
   - **Email-proof without an account (deferrable)** — the §9.5.2 OTP pattern (send OTP to invite email → accept binds the verified email to a freshly created account) is the fallback if we want zero-friction claim; v1 routes through normal signup since auth already verifies email.
3. `POST /api/partner/invitations/:token/accept` (authenticated): enforces `req.user.email === invite.email` (case-insensitive) → `assignPartnerOwner(orgId, userId, actorId=userId)` → `status='accepted'`, `accepted_user_id`, `accepted_at` → audit `partner.invitation.accepted` → response `{ organizationId, heroTenantId, redirectTo: '/partner/app' }`.

### 3.4 Opportunistic claim at signup

When any signup/onboarding completion writes `onboarding_completed: true`, sweep `partner_invitations WHERE email = user.email AND status = 'pending' AND expires_at > now()` → for each, `assignPartnerOwner` + mark accepted + audit (no page visit needed — the user who ignores the email and signs up anyway still lands on their org). One sweep, idempotent — `assignPartnerOwner` is re-runnable.

### 3.5 The already-partner collision

A user who **already owns an agency org** accepting an invite would own two. v1 rule: `accept` returns `409 already_partner` — *"Your account already runs {existingOrg}. Contact your partner manager to merge or transfer."* (Multi-agency ownership is a real future case but needs roster-switch UX first; blocking is honest.)

### 3.6 Lifecycle edges

| Case | Behavior |
|---|---|
| Token expiry | Sweeper marks `expired` (or lazy-marked on read — §9.5.2 uses lazy); roster invite badge clears |
| Shell deleted mid-invite | `ON DELETE CASCADE` removes the row; visiting the token → `gone` terminal state |
| Re-invite different email | Prior pending row → `revoked`, fresh token; audit records both |
| Owner assigned while invite pending | `assign-owner` also revokes pending rows for that org (ownership is singular) |

## 4. API Summary

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/admin/partner-program/partners` | admin | existing; adds `inviteEmail` (exclusive with `ownerEmail`) |
| POST | `/api/admin/partner-program/orgs/:orgId/invitations` | admin | create/re-issue invite on an ownerless partner |
| GET | `/api/admin/partner-program/orgs/:orgId/invitations` | admin | drawer invite history |
| DELETE | `/api/admin/partner-program/invitations/:id` | admin | revoke |
| GET | `/api/partner/invitations/:token` | public | masked claim summary |
| POST | `/api/partner/invitations/:token/accept` | authenticated | bind user → `assignPartnerOwner` |

## 5. Open Decisions

- **D1 — Account-proof strength.** v1 requires a signed-in session whose email matches the invite (signup verifies email → sufficient). The OTP-verify variant (§9.5.2's `intake_verification` fork) is the upgrade if BD needs invites to personal Gmail accounts the agency hasn't confirmed. *Default: session-match.*
- **D2 — Multiple org ownership.** v1 blocks (`already_partner`). Revisit when portal supports org switching.
- **D3 — Role vocabulary.** Only `'owner'` claimable in v1; staff-level partner seats (`ORG_ADMIN`/`ORG_MEMBER` invite roles) slot into the same table when the portal needs team seats.
- **D4 — Attribution.** Invite accept writes a `partner_referrals` row with `ref_code='invite:<id>'`? Recommended — keeps BD-sourced partners distinguishable from self-serve (`provisionedVia: 'admin_console'` already separates them; the referral row makes it queryable in analytics).

## 6. Rollout

1. Migration + `partner_invitations` model
2. `PartnerInviteService` (mint/send/accept/revoke/sweep) — mirrors `PartnerLinkService` shape
3. Admin routes + roster UI (invite radio, drawer invite history, `invite_pending` badge)
4. Public claim page `/partner/invite/[token]`
5. Onboarding sweep hook
6. Coverage: `partner-invite.test.ts` — mint/store, email-match guard, already_partner, expiry, re-issue revokes prior, cascade on org delete, opportunistic sweep
