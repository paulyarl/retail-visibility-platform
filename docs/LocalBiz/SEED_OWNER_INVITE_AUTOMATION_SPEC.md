# Seed Owner Invite Automation — Spec

## Problem statement

Mined seeds publish with rich evidence pages that customers consume immediately,
but owners are never proactively alerted. The invite machinery (`inviteSeed`,
claim tokens, QR kits, working email) is operator-initiated per seed — at
market-push scale, manual means never. The sequence is inverted: page live →
customers consume → owner finds out last, if ever.

The burden sits on the platform to close the gap. Two lanes exist:

1. **Email lane** — zero marginal cost, but requires a plausible owner email,
   which mined seeds usually lack at publish time.
2. **Hunting lane** — the operator researches contact info for high-value
   seeds. Once an email lands — operator-entered OR pipeline-discovered — the
   invite should fire automatically. Nobody should have to remember to send it.

## Design principles

- **Publish is not the trigger — email-evidence is.** An invite fired without
  an address is nothing; the automation keys off the *arrival* of a usable
  email on a published, unclaimed, uninvited seed, regardless of which lane
  wrote it (operator edit, enrichment hydration, ground-truth packet).
- **Reuse, don't rebuild.** `inviteSeed()` already mints tokens with
  short codes, email binding, verification requirements, status transitions,
  and audit events. The automation composes it — it does not reimplement it.
- **One-shot, not a drip.** A single notification per seed per email. No
  sequence without engagement evidence. The invite is a business notice, not
  a marketing campaign.
- **Idempotent under retries.** Trigger evaluation may run many times for the
  same seed (sweeps, edits, hydration passes); the email must fire exactly
  once per (seed, email) pair.

## State model

Seeds already carry the needed fields; the automation reads rather than adds:

```
directory_presence_seeds
  status            — draft | published | invited | claimed | ...
  owner_email       — nullable; written by operator edit or hydration
  owner_contact_consent — owner-submitted lane only (mined seeds: null)
  invited_at        — set when a published seed transitions to invited
```

New tracking — exactly one column or a side table row, whichever fits the
migration appetite:

```
directory_presence_seeds.invite_email_sent_at  timestamptz NULL
directory_presence_seeds.invite_email_sent_to  text NULL
```

The pair records the firing so evaluation is idempotent and the operator can
see what went out. A new email arriving later (old one bounced/wrong) can
re-fire because sent_to differs — deliberate, bounded by the one-shot rule
per email.

## The trigger — three firing points, one evaluator

A single evaluator function `maybeFireOwnerInvite(seedId, ctx)` — idempotent,
non-fatal everywhere — invoked from:

1. **Seed publish** (`publishSeed` completion) — covers seeds that already
   carry an email from enrichment at publish time.
2. **Owner-email write paths** — the admin seed-edit route when `ownerEmail`
   transitions null→value or changes value; the enrichment/ground-truth
   hydration paths that write `owner_email`.
3. **A batch sweep** (job registry, daily) — backstop for anything the inline
   triggers missed: published, unclaimed, no live token, email present,
   invite never sent to that email. Also the mechanism for rolling the
   feature out to the already-published population.

### Evaluator gate conditions (all must pass)

```
seed.status IN ('published', 'invited')   — never fire for drafts
seed.owner_email IS NOT NULL
seed NOT claimed                          — claimed seeds need nothing
no consumed claim token                   — owner already engaged
invite_email_sent_to IS DISTINCT FROM owner_email
```

If no live (unexpired, unconsumed) claim token exists, the evaluator calls
`inviteSeed()` first — the token it mints is the link in the email. If a live
token exists, reuse it (no reason to invalidate a QR kit already in the mail).

## The email

Friendly, helpful, invitational — the tone is "good news, work has already
been done for you," never "your data was scraped." Branded with the platform
identity so it reads as a legitimate service rather than cold spam.

### Assets — all already exist

- **Tracked short URL** — the claim token's `short_code` composes the
  `/qe/{shortCode}` link (the email-surface variant), so click-through is
  recorded before the merchant lands on the claim page. The CTA button and
  the plaintext fallback both use it.
- **QR code** — `ClaimInviteQrKitService` already generates high-resolution
  PNGs encoding the tracked redirect. The email embeds it as an inline image
  (CID attachment) or linked image with the PNG hosted/attached — owners
  reading on desktop can scan with their phone; owners on mobile use the
  button. Same tracked email surface, so scans and clicks stay separable in
  analytics.
- **Platform branding** — `loadPlatformBranding()` (the existing marketing
  email pattern) supplies `platformName`/`primaryColor`/logo; the shell
  follows the existing styled HTML email conventions.
- **Support URL + reply-to** — footer carries the platform support URL and
  `EMAIL_SUPPORT` as reply-to so a confused or curious owner has a human
  channel. Replies are engagement evidence worth reading.

### Content

Voice follows the platform's outreach hook conventions (the five-beat shape
from `outreach-openers/hook-library.ts`: diagnostic hook → reassurance →
upside → offer → soft CTA) — first-person, lowercase pattern-interrupt
subject, contractions, short paragraphs, no corporate scaffolding. This
email is a first-touch; it should read like a person wrote it, because the
house standard is that a person could have.

```
Subject: we did some homework on {{business_name}}

[platform logo header]

{{salutation}} — I'll keep this short.

We were mapping out {{category}} shops in {{city}} and {{business_name}}
kept coming up. So we pulled together what's publicly out there —
directories, registries, map platforms, review sites — and then we did
something a little unusual: we published it as a live listing. It's
already up, and customers searching the area can already find it.

Here's why that's mostly good news: a lot of what we found is genuinely
flattering. But it all came from third-party sources, so some of it is
probably wrong or out of date — old hours, a payment method you dropped,
things a customer might act on before ever meeting you.

You're the only one who can say what's actually right.

Claiming the page is free — and stays free — and takes a few minutes:

  • Correct what's wrong, confirm what's right
  • Add your own photos and store features — plus 5 free product
    slots for your top sellers
  • Post flyers and specials publicly; later you can connect your
    register (Clover, Square) so in-stock items show on Google Maps
  • See what customers see first when they find you

It goes from a page about you to a page that works for you.

[conditional, when staged secondary shelves exist]
Claiming also unlocks {N} additional category shelves we've already
staged — {shelves} — and the final list is yours to shape once you're
in. Shelf filing decides which searches you show up in.

[CTA button: Take a look at your listing]   →  /qe/{shortCode}

Or scan with your phone:
[QR code image — same tracked link]

Or paste this link: {short URL in plaintext}

Questions? Just reply — a real person reads these. You can also visit
{support_url}.

And if this isn't your business — no worries, and no follow-ups. This is
the only email we'll send.

-- {sender_first_name}, {platform_name}

[footer: platform name, support link, physical mailing identity]
```

Pattern-interrupt notes for implementation:

- The subject does the interrupt work — lowercase, possessive, mildly
  unexpected ("homework" is not a word marketing email uses). Alternates
  worth A/B consideration later: "your customers are already reading
  this" (urgency angle), "found some things about {{business_name}}"
  (curiosity angle). v1 ships one; the tracked links provide the
  engagement data to evaluate alternates.
- No evidence counts in v1 ("twelve sources deep" backfires when a seed
  carries three) — the honest-generic enumeration stands in. When the
  evidence-richness v2 lands, a per-seed source count merge variable
  makes the hook considerably stronger for rich seeds.
- The unusual-act confession ("then we did something a little unusual")
  is the disarm — it acknowledges the inversion before the reader can
  object to it, which is what keeps the message out of the spam
  folder of the reader's mind.

The closing one-shot line is load-bearing: it is the honest promise and the
implicit opt-out. `invite_email_sent_to` suppresses all future sends to that
address. The benefits list does the pitch work — correction control, the
evidence reveal, and the conversion hook — without ever mentioning pricing;
tier discovery happens on the claim page where the upgrade surface already
lives.

## The operator hunting surface

The seed cockpit already filters by live-token existence (`has_claim_token`
at line ~513-553 of DirectoryPresenceSeedService). The queue the operator
needs is a filter composition, not a new screen:

```
status = published
AND claimed_at IS NULL
AND no live claim token
AND owner_email IS NULL
```

…surfaced as a saved filter / cockpit tab: **"Needs contact hunting"**. The
operator researches the business (the seed page itself lists platforms with
profiles — often a Facebook page or website carries contact info), enters the
email in the existing seed editor, and the trigger fires on save. The
hunting loop is: filter → research → paste email → done. No send button to
remember.

## Contact enrichment alignment

The pipeline already hydrates contact facts post-publish
(`hydrateOwnerPhoneFromGroundTruth` writes phone from Maps ground-truth
packets; scan NAP blocks carry contact data confidence-gated). Wherever an
email is written with adequate confidence, the same write path should invoke
the evaluator — which is why the trigger lives at the *write* rather than in
each producer. One wiring point covers operator edits and every future
hydration lane.

Confidence gating matters: an email scraped from a wrong-business website is
a misdirected pitch. Emails below the enrichment confidence threshold should
write to a candidate field or carry low-confidence provenance and NOT fire —
the operator review is the gate for shaky evidence. (Exact threshold: follow
the existing NAP field_confidence conventions — high fires, medium queues for
review, low never writes.)

## What this deliberately does not do (v1)

- **No drip sequences.** One email per address. Follow-up nudges are a
  separate decision with real deliverability cost.
- **No postcard automation.** The postal lane stays operator-batch-driven —
  per-unit cost makes blind automation an economic decision. The hunting
  queue doubles as the postcard worklist: seeds that resist email discovery
  after the sweep are exactly the postcard candidates.
- **No evidence-richness pitch in the email.** "Twelve sources reported
  facts about your business" is compelling but requires per-seed evidence
  summarization in the email template. v2, once v1 conversion data exists.
- **No SMS.** Phone hydration exists but texting raises a separate consent
  bar. Out of scope entirely.

## Rollout

1. Migration: the two tracking columns.
2. Evaluator + `inviteSeed` composition + email template.
3. Wire the three firing points.
4. Cockpit filter composition.
5. Backfill sweep — the already-published population fires once (bounded;
   expect a modest wave — measure bounces/engagement before the next market
   push). Consider batching the backfill across days to protect sender
   reputation.

## Verification

- Unit: evaluator gate logic — each condition's blocking case, the
  idempotency pair, token reuse vs mint.
- Integration: operator edit writes email → invite email enqueued exactly
  once; second edit to same email → no re-fire; changed email → fires to new
  address.
- Manual: one staging seed through the full loop — publish, edit email,
  receive email, click tracked link, claim flow opens.
