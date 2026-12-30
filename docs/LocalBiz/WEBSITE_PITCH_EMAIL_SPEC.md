# Website Pitch Email — PB-08 / A7

The simplified-pitch email for website-gap campaigns: prospects with **no
website**, a **social page standing in for a website**, a **hijacked domain**,
a **broken link**, a **parked page**, or a **free builder subdomain**.

The pitch: **the layouts are already built — all that's left is setup, and
all the owner has to do is say yes.** Fast setup, low cost. Get Seen. Get
Established. We'll take care of it.

Merchant voice: `docs/MERCHANT_VOICE_GUIDE.md` — plain words, second person,
concrete prices, no banned phrases (unlock / seamless / digital presence /
onboarding / tier / plan).

## Canonical copy (the deterministic floor)

Lives in `apps/api/src/services/WebsitePitchEmailService.ts`
(`WEBSITE_PITCH_SUBJECT`, `WEBSITE_PITCH_PREVIEW_TEXT`, `STATE_LINES`, body
assembly). Rendered per campaign by `buildDeterministicDraft`.

**Subject:** `your website's already built — just say the word`
**Preview text:** `No design phase, no weeks of waiting. Setup only.`

```
{salutation} Quick one about {business_name}'s website.

{website_state_line} Either way, people who'd have come in just move on to
the next result.

Here's the part most owners don't expect: there's nothing to design and
nothing to wait on — our storefront layouts are already built. All that's
left is setup: your name, your hours, your photos.

Two ways to go:

  - Get Seen — $49/mo. A designed storefront with your hours, gallery and
    products — your own web address. 14-day trial, no card.

  - Get Established — $249 once. A designed website, done. No subscription.

No designer, no weeks of back-and-forth. You say yes, we do the setup —
most shops are live within a couple of days.

And once it's live, we point the places you're already listed at it —
your Google profile, Facebook, Instagram, TikTok, X — everywhere people
find you, the new site becomes the link they land on.

Just reply "yes" and we'll take it from there.

-- The {platformName} Team
```

### Merge fields

| Field | Source |
|---|---|
| `{salutation}` | `mkt_outreach_intelligence.recommended_salutation`; fallback `Hi {business} team —` |
| `{business_name}` | `mkt_campaigns_list.business_name` |
| `{website_state_line}` | per-state line below |
| `{senderName}` | `The {platformName} Team` via `loadAnnounceBranding` |

### `{{website_state_line}}` — one line per state

Resolved by `classifyState` — business_analysis `website` block (the A7
selector's source) → website_positioning `presence_classification` →
campaign columns (`website_url`, `has_website`).

| State | Line |
|---|---|
| `no_website` | When someone looks up {business} online, they find your Google listing — but no website to land on. |
| `social_page` | The only online home for {business} right now is a {platform} page — nothing under your own name. (`{platform}` from `thirdPartyPlatformLabel`; "a social page" when unresolvable) |
| `hijacked` | The website link on your Google profile opens a page that isn't yours — it looks like the domain got taken over. |
| `broken` | The website link for {business} doesn't load — anyone clicking through from Google hits a dead page. |
| `parked` | The website link for {business} opens a parked or placeholder page — nothing customers can use. |
| `builder_subdomain` | The only web address {business} has right now is a free builder subdomain — nothing under your own name. |
| `no_audit` | Same as `no_website` (no evidence to distinguish). |

### Honesty guardrail

"our storefront layouts are already built" is the verifiably true claim —
the design sets/templates are pre-built and applied with fill-in semantics
("setup"). Do **not** claim the business's site is already finished or
personalized; it still needs their info.

## Analyst-touch lane (§5.4 pattern)

`mpt-seed-websitepitch-001` (seeded by
`seed-prospect-artifact-templates.ts`) → `output_schema.name =
website_pitch_draft` → artifact rows land in `mkt_audits_list` with
`platform='website_pitch_draft'`. Same `{subject, body, provenance_refs[]}`
shape as `announce_draft`; bronze-lane-only (F3) — `provenance_refs` is
enum-validated against the bronze catalog, and `prospect_origin` +
discovery-leads blocks render `lanes: 'bronze'` for this schema.

The draft read prefers the latest artifact row (`source: 'analyst'`) over
the deterministic floor (`source: 'deterministic'`).

## API

- `GET  /api/marketing-ops/:id/website-gap/pitch-email/draft` — resolved
  draft `{subject, previewText, body, state, stateLine, salutation,
  senderName, source, artifactAuditId?, suggestedTo}`.
- `POST /api/marketing-ops/:id/website-gap/pitch-email/send` — `{to,
  subject, body, test?}`. Test sends carry a `[TEST]` subject prefix and
  skip the ledger; live sends log a campaign outreach contact (channel
  `email`, outcome `reached`, `messageSnapshot` + `messageSubject`).

Both are gated server-side by the same rule as
`confirmWebsiteBuildScope` (`playbook_code === 'PB-08'` definitive,
accepted-triage archetype `A7` fallback — the server mirror of web
`repairCampaignGate.isWebsiteGapCampaign`).

Recipient resolution: `campaign.email` → worksheet `business_email`.

## Web surface

`WebsitePitchEmailPanel` on the campaign's **Outreach Prep** tab (gated on
`isWebsiteGapCampaign`) — state + source badges, full preview, copy,
refresh, and a send modal with Live/Test modes (mirrors
`SendAnnounceEmailModal`). The Outreach Artifacts panel carries the
`website_pitch_draft` lane (analyst run/import) on the same gate.
