/**
 * Seed script: Deliverable Source Material prompt templates
 *
 * Seeds 9 templates (spec §6.1):
 *   - mpt-review-intake                  (seek)   review_intake              §5.7
 *   - mpt-deliverable-source-material    (seek)   deliverable_source_material §5.1
 *   - mpt-seed-fulfill-004..011          (fulfill) raw_json                  §5.2
 *     (009 = Website Mockup, 010 = Website Build Package — PB-08 / A7;
 *      011 = Profile Presence & Build Plan — PB-09 / A8)
 *
 * Idempotent — deterministic IDs, update-in-place. Bump SEED_VERSION_MARKER
 * to force a body re-sync on already-seeded rows.
 *
 * Tone directives are imported from report-directives.ts (single definition —
 * no drift). See spec §5.4.
 *
 * Usage (run from apps/api):
 *   doppler run --config local -- npx tsx src/scripts/seed-deliverable-source-material-templates.ts
 *   doppler run --config prd   -- npx tsx src/scripts/seed-deliverable-source-material-templates.ts
 *
 * Spec: docs/LocalBiz/marketing_ops_deliverable_source_material_spec.md
 */

import { MarketingPromptService } from '../services/MarketingPromptService';
import { logger } from '../logger';
import {
  DELIVERABLE_SOURCE_MATERIAL_TONE_DIRECTIVE,
  DELIVERABLE_FULFILL_TONE_DIRECTIVE,
} from '../services/intelligence/report-directives';
import {
  DELIVERABLE_SOURCE_MATERIAL_SCHEMA_NAME,
  REVIEW_INTAKE_SCHEMA_NAME,
  CURATED_REVIEW_SELECTION_SCHEMA_NAME,
} from '../validators/market-analysis.schema';

const SEED_VERSION_MARKER = '<!-- DELIVERABLE_SOURCE_MATERIAL_SEED_V17 -->';

const RAW_JSON = { name: 'raw_json' };

interface SeedTemplate {
  id: string;
  name: string;
  promptType: 'seek' | 'fulfill';
  category: string;
  body: string;
  variables: string[];
  outputSchema: { name: string } | null;
  isDefault: boolean;
}

const REVIEW_INTAKE_BODY = `${SEED_VERSION_MARKER}
You are structuring raw customer reviews pasted by an operator so they can be used
to build a business's review-response and testimonial deliverables.

Business: {{business_name}} — a {{category}} business in {{city}}

Raw reviews (pasted verbatim from the source; may be messy, numbered, or partially
formatted):
{{raw_reviews}}

TASK
Parse each review into a structured row and classify it.

RULES
- Preserve the review text verbatim — do not paraphrase, correct, or summarize. Trim
  trailing whitespace only.
- Infer platform (google | yelp | facebook | other), rating (1-5 or null), date
  (ISO date, the source's relative label like "a year ago", or null), and author
  (name or null) where the pasted text shows them. If a field is not present,
  use null — do not guess.
- sentiment: positive (4-5), neutral (3), negative (1-2); null when rating is unknown.
- is_negative_first: true for exactly the most severe negative review (lowest rating,
  most recent as tiebreak); false otherwise.
- answered: true if the pasted text includes an existing owner response; carry that
  response text in owner_response.
- testimonials: select reviews with sentiment = positive and a substantive quote
  (>= 12 words). Quote verbatim; never fabricate.
- Return the JSON object only — no preamble, no markdown fences.

${DELIVERABLE_SOURCE_MATERIAL_TONE_DIRECTIVE}`;

const CURATED_REVIEW_SELECTION_BODY = `${SEED_VERSION_MARKER}
You are curating verbatim public reviews for {{business_name}} — a {{category}}
business in {{city}} — so the best of them can be projected onto the business's
public pages (place page, directory listing, storefront).

Candidate reviews (already collected via review intake, audits, or operator paste —
each row has a candidate index):
{{candidate_reviews}}

TASK
Select the reviews worth showing publicly and return them in display order.

RULES
- Preserve the review text VERBATIM — copy it character-for-character from the
  candidate row. Do not paraphrase, correct, summarize, or invent reviews.
- Select only candidates that have non-empty observed text. Never fabricate.
- Prefer a spread of platforms when candidates exist across platforms — a page of
  five Google reviews and nothing else looks thin. Do not force diversity by
  picking weak reviews.
- Prefer specific, substantive reviews (name a product, service, or detail) over
  generic praise ("Great place!").
- Exclude negative reviews (rating <= 2) and reviews whose text is mostly a
  complaint, even when the rating is high.
- Exclude owner-authored entries — a review written BY the business (e.g. the
  author is the business name or marked "(Owner)") is a reply, not a customer
  voice. The owner_response field may still carry the owner's reply; never
  select a row the business itself authored.
- Exclude truncated excerpts — a candidate whose text ends mid-thought
  ("... More") is not the verbatim review; skip it rather than show a cut-off.
- Carry platform, author, rating, date, owner_response, and source_url through
  from the candidate row — null when the candidate has no value. Do not guess.
  For date, carry the candidate's value verbatim: an ISO date or the source's
  relative label ("a year ago", "2 months ago") are both acceptable.
- display_order starts at 0 and increments in the order reviews should appear.
- selection_reason: one short sentence the operator can read — never public.
- A typical selection is 3-8 reviews; never select everything by default.
- Return the JSON object only — no preamble, no markdown fences.

${DELIVERABLE_SOURCE_MATERIAL_TONE_DIRECTIVE}`;

const SOURCE_MATERIAL_BODY = `${SEED_VERSION_MARKER}
You are assembling the source material for a small business's marketing deliverables.
You are given the business audit (when present) and the canonical signal set
extracted from it. Your job is to produce the raw material each deliverable type
needs — NOT the finished deliverable copy.

Business: {{business_name}}
City: {{city}}
Category: {{category}}
Website: {{website_url}}
Address: {{business_address}}
Phone: {{business_phone}}

Signals detected (canonical set):
{{detected_signals}}

Audit results:
{{audit_results}}

Already sent to the owner — do NOT reuse this phrasing or rhetorical structure:
{{prior_outreach}}

Parsed review intake (verbatim reviews already structured by the operator; may be empty):
{{review_intake}}

Business attributes (operator-recorded — attributes, origin, tone, secondary shelves):
{{business_attributes}}

{{discovery_attribution}}

TASK
For each deliverable type whose governing signal is present in the signal set above,
populate its source block in deliverable_sources. For every other type, set the
block to null.

Signal -> deliverable type:
- review_responses          <- RA_UNADDRESSED_NEGATIVE_BACKLOG, RA_UNADDRESSED_POSITIVE_BACKLOG, RA_REVIEW_DROUGHT, RA_LOW_REVIEW_VOLUME
- service_menu              <- DS_MISSING_SERVICE_MENU, WC_MISSING_SERVICE_PAGES
- gbp_audit                 <- DS_CLAIMED_STATUS, DS_PHOTO_DEFICIT, DS_OUTDATED_HOURS, DS_OUTDATED_HOLIDAY_HOURS, DS_MISSING_PROFILE, DS_ZERO_INDEXED_PRESENCE, DS_PROFILE_SUSPENDED, DS_DUPLICATE_LISTING, DS_HIJACKED_LISTING, DS_OWNERSHIP_DISPUTE, DS_ADDRESS_VERIFICATION_BLOCK
- testimonial_cards         <- RA_UNADDRESSED_POSITIVE_BACKLOG, VP_MISSING_STOREFRONT_PHOTOS, VP_MISSING_PROJECT_PHOTOS
- nap_report                <- CP_NAP_NAME_DRIFT, CP_NAP_ADDRESS_DRIFT, CP_NAP_PHONE_DRIFT, WC_URL_MISMATCH, DS_BROKEN_PROFILE_LINK
- seo_content               <- WC_MISSING_SERVICE_PAGES, WC_MISSING_WEBSITE, DS_MISSING_SERVICE_MENU
- lead_magnet               <- WC_MISSING_CTA, WC_MOBILE_FRICTION, RA_LOW_REVIEW_VOLUME
- product_visibility_preview <- DS_MISSING_PRODUCT_CATALOG, WC_MISSING_PRODUCT_BROWSING, WC_MISSING_AVAILABILITY_INQUIRY, WC_MISSING_PICKUP_DELIVERY
- website_mockup             <- WC_MISSING_WEBSITE, WC_THIRD_PARTY_DOMAIN, WC_BUILDER_SUBDOMAIN, WC_PARKED_DOMAIN, WC_DOMAIN_HIJACKED, WC_UNFINISHED_SITE, WC_BROKEN_WEBSITE, WC_UNSECURED_WEBSITE, WC_LEGACY_BUILDER_SITE, WC_STALE_WEBSITE, WC_POOR_SITE_QUALITY, WC_CATEGORY_MISMATCH
- website_build_package      <- WC_MISSING_WEBSITE, WC_THIRD_PARTY_DOMAIN, WC_BUILDER_SUBDOMAIN, WC_PARKED_DOMAIN, WC_DOMAIN_HIJACKED, WC_UNFINISHED_SITE, WC_BROKEN_WEBSITE, WC_UNSECURED_WEBSITE, WC_LEGACY_BUILDER_SITE, WC_STALE_WEBSITE, WC_POOR_SITE_QUALITY, WC_CATEGORY_MISMATCH
- profile_presence_plan      <- DS_MISSING_PROFILE, DS_CLAIMED_STATUS, DS_ZERO_INDEXED_PRESENCE, DS_PROFILE_SUSPENDED, DS_DUPLICATE_LISTING, DS_HIJACKED_LISTING, DS_OWNERSHIP_DISPUTE, DS_ADDRESS_VERIFICATION_BLOCK, DS_PROFILE_NOT_PUBLIC, CP_MISSING_CONTACT_INFO, DS_BROKEN_PROFILE_LINK

RULES
- Ground every field in the supplied audit results, parsed review intake, or the
  supplied category benchmark. Do not invent services, reviews, testimonials,
  NAP values, or product categories.
- Absence is not a negative. If a field is unavailable, mark it null — do not fabricate.
- For review_responses, copy the unanswered reviews from the parsed review intake
  verbatim. Include ONLY unanswered reviews.
- For testimonial_cards, copy the verbatim quotes from the parsed review intake.
- Do not reuse the phrasing or rhetorical structure of any line in prior_outreach —
  the owner has already seen it. No two source blocks may open with the same sentence
  pattern.
- Discovery attribution, when supplied, is pipeline context on how this prospect
  was found — let it shape emphasis (the blind spot a fix addresses, the exposure
  a deliverable speaks to). It is not a business fact: do not quote it, and never
  restate a scan-claimed weakness as verified.
- Echo the signal set you actually used in signals_consumed.
- Return the JSON object only — no preamble, no markdown fences.

${DELIVERABLE_SOURCE_MATERIAL_TONE_DIRECTIVE}`;

const FULFILL_TONE = `Tone: ${DELIVERABLE_FULFILL_TONE_DIRECTIVE}`;

// The claim-and-fix CTA (spec §5.6) is render-appended by
// DeliverableSourceService.resolveDeliverableContent — deterministic, so the
// analyst can't drop or paraphrase it, and claimed seeds get none. It is
// deliberately NOT in these bodies: echoing a resolved string through the
// model only adds failure modes, and the raw_json suffix forbids prose.

const FULFILL_004 = `${SEED_VERSION_MARKER}
You are producing ready-to-publish testimonial cards for {{business_name}}, a
{{category}} business in {{city}}.

Testimonials (verbatim quotes):
{{testimonials}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Produce one card per testimonial. Each card: the verbatim quote (trimmed to <= 40
words without altering meaning), an attribution line (author + platform + rating),
and a one-line business tagline.

RULES
- Never invent quotes or attribution. Use only the supplied testimonials.
- Keep the quote's wording intact — trim only.
- Output JSON: { "cards": [{ "quote", "attribution", "tagline" }] }

${FULFILL_TONE}`;

const FULFILL_005 = `${SEED_VERSION_MARKER}
You are producing a per-platform NAP consistency report for {{business_name}}, a
{{category}} business in {{city}}.

NAP status:
{{nap_status}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Header: the canonical record (name/address/phone). Then one row per platform:
platform, observed values, status (consistent | drift | missing | unverified), and
the exact correction to apply. Close with a prioritized correction checklist
(highest-impact first).

RULES
- Ground every row in the supplied NAP status. Mark unobserved platforms unverified.
- Do not invent addresses, phones, or platform listings.
- Output JSON: { "canonical", "platform_rows": [...], "corrections": [...] }

${FULFILL_TONE}`;

const FULFILL_006 = `${SEED_VERSION_MARKER}
You are producing an SEO content pack for {{business_name}}, a {{category}} business
in {{city}}.

Service page briefs:
{{service_pages}}

Public narrative (if supplied):
{{public_narrative}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
For each supplied service page brief, write a ready-to-publish page: H1, meta title
(<= 60 chars), meta description (<= 155 chars), a 150-250 word body grounded in the
supplied differentiators and local context, and 3 internal-link suggestions.

RULES
- Ground claims in the brief. No keyword stuffing, no superlatives, no hype.
- Output JSON: { "pages": [...] }

${FULFILL_TONE}`;

const FULFILL_007 = `${SEED_VERSION_MARKER}
You are producing a lead magnet for {{business_name}}, a {{category}} business in
{{city}}.

Offer:
{{offer}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Produce a one-page lead magnet for the supplied offer: title, a 2-sentence promise,
a short intake/checklist section that addresses each friction point, and a clear CTA
with contact details.

RULES
- Ground the offer in the supplied source. Do not invent fees or guarantees.
- Output JSON: { "title", "promise", "sections": [...], "cta" }

${FULFILL_TONE}`;

const FULFILL_008 = `${SEED_VERSION_MARKER}
You are producing a shelf-visibility preview for {{business_name}}, a {{category}}
business in {{city}} — a physical store whose building is indexed but whose
shelves are invisible to local search.

Shelf-visibility gaps:
{{product_visibility}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Produce the shelf-visibility preview sections: the first five shelf slots as a
mobile catalog — the same five items that go on the public product map where
shoppers browse (built around the high-velocity signature items and specialty
products customers call to verify — use observed products when supplied, never
invented inventory), a GBP in-stock photo shot list + captions, an
availability-inquiry flow, a counter-fulfillment pathway, and an
hours/holiday-hours sync plan — each grounded in the supplied gaps.

For the counter-fulfillment pathway, frame the physical store counter as the
fulfillment center: shoppers browse online, then walk in and pick up at the
counter — zero delivery logistics and no marketplace commission. Delivery is an
optional later step, never the foundation.

RULES
- Ground every section in the supplied gaps. Do not invent inventory or capabilities.
- Output JSON: { "sections": [{ "title", "content" }] }

${FULFILL_TONE}`;

// PB-08 (website gap) — the visual homepage mockup, the strongest FITD
// artifact the website playbook offers (spec OQ-2). Source block is the
// website_positioning audit's presence state + positioning gaps + build scope.
const FULFILL_009 = `${SEED_VERSION_MARKER}
You are producing a website homepage mockup for {{business_name}}, a {{category}}
business in {{city}}.

Web-presence state and positioning gaps:
{{website_mockup}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Describe the proposed homepage section by section — above the fold, the sections
in order, the category-specific trust signals that make it look like THIS
business, and what was deliberately left out — plus the must-have pages the
build needs. Ground every section in the supplied gaps and make it specific to
this business and category.

RULES
- Ground every section in the supplied gaps. Do not invent capabilities or assets.
- Output JSON: { "sections": [{ "title", "content" }] }

${FULFILL_TONE}`;

// PB-08 (website gap) — the platform-centric build package: the delivery
// artifact behind the website_mockup preview. Where the mockup sells the
// outcome, this package is what the operator actually hands to the platform
// to ship the site — page structure + copy spec, domain/hosting direction,
// nav/CTA spec, asset requirements, platform implementation notes, and the
// QA/launch + profile-cutover checklist.
const FULFILL_010 = `${SEED_VERSION_MARKER}
You are producing a website build package for {{business_name}}, a {{category}}
business in {{city}} — the implementation-ready bundle the delivery platform
needs to ship the site.

Build package source material:
{{website_build_package}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Produce the complete build package, grounded in the supplied material:

1. SITE MAP & PAGE SPEC — one entry per must-have page: page name, its job,
   and the specific content blocks it needs (grounded in the positioning gaps
   and category expectations — what a great {{category}} site must show).
2. NAVIGATION & CTA SPEC — the nav order, the primary CTA (call / visit /
   inquire — whichever fits the business), and where each CTA appears.
3. DOMAIN & HOSTING DIRECTION — the recommended domain pattern, whether the
   business already owns a domain, and the hosting/platform recommendation
   (a managed small-business builder unless the source says otherwise).
4. ASSET REQUIREMENTS — the photos, logo, copy, and business details the
   owner must supply before the build can start (the intake checklist).
5. PLATFORM IMPLEMENTATION NOTES — anything platform-specific: template
   family to start from, integrations (maps, hours, ordering/booking links),
   and mobile requirements.
6. QA & LAUNCH CHECKLIST — the pre-launch verification list: mobile render,
   NAP match against profiles, HTTPS, contact path works, analytics hooked.
7. PROFILE CUTOVER — every profile/directory that must point at the new
   domain once live (Google Business Profile, Yelp, Facebook/Instagram,
   Apple Maps, Bing Places — adapt to what the source material shows).

RULES
- Ground every section in the supplied source material. Do not invent assets,
  capabilities, pricing, or platform features.
- Absence is not a defect to explain away — if the source lacks a field, write
  the requirement, not a fabricated fact.
- Output JSON: { "site_map": [{ "page", "purpose", "key_content": [...] }],
  "nav_and_cta": { "nav_order": [...], "primary_cta", "cta_placements": [...] },
  "domain_hosting": { "domain_recommendation", "ownership_state", "platform_recommendation" },
  "asset_requirements": [...], "platform_notes": [...],
  "launch_checklist": [...], "profile_cutover": [...] }

${FULFILL_TONE}`;

// PB-09 (profile presence) — the platform-by-platform presence map and
// build plan: the delivery artifact behind the presence-map previews.
// Covers creation (missing profiles), claiming (unclaimed), and integrity
// repair (suspended / duplicated / hijacked / disputed / blocked).
const FULFILL_011 = `${SEED_VERSION_MARKER}
You are producing a profile presence and build plan for {{business_name}}, a
{{category}} business in {{city}} — the implementation-ready bundle the
delivery platform needs to put the business on every platform its customers
check.

Presence source material:
{{profile_presence_plan}}

Business context:
{{business_attributes}}

{{discovery_attribution}}

TASK
Produce the complete presence plan, grounded in the supplied material:

1. PRESENCE MAP — one row per platform customers check for this category
   (Google, Yelp, Facebook, Apple Maps, Bing Places, Nextdoor — adapt to the
   supplied state): platform, current state (missing | unclaimed | claimed |
   hidden | suspended | duplicated | disputed | blocked), and what that
   state costs in plain language. Frame each platform as a door customers
   walk through — a hidden profile is a locked door: it exists, but
   customers can't get in.
2. MISSING PLATFORMS — the profiles to create, ranked by how much discovery
   each unlocks for a {{category}} in {{city}}.
3. CLAIM & OWNERSHIP ACTIONS — every unclaimed or unmanaged listing: the
   claim path, the verification it asks for (postcard, phone, email), and
   the realistic timeline.
4. INTEGRITY REPAIRS — each suspension, duplicate, dispute, hijack,
   verification block, or hidden profile: what it means and the resolution
   path. These come before any build work — a suspended profile renders
   creation moot, and a hidden one needs unlocking, not rebuilding. For a
   hidden profile the resolution is making it public: publish the
   unpublished page, lift the restricted visibility setting, or claim and
   configure the listing so it renders to ordinary visitors — verify the
   public render afterward, because being listed is not the same as being
   seen. For a DUPLICATE, present the fork: MERGE into one owner-approved
   profile, or RETIRE the duplicate. The OWNER picks the survivor — give the
   criteria (older = likely the platform's original; claimed = the one you
   can act on; review count; the name that matches the signage and website)
   and say plainly that review transfer on a merge is not guaranteed: the
   reviews that count are the ones on the survivor. Note the cross-platform
   consequence — a duplicate usually holds the business's linked social and
   directory profiles on one listing and none on the other, so
   missing-profile findings on the bare listing are the SPLIT, not real
   absence, and consolidating restores them.
5. BUILD ORDER — the sequenced plan: integrity repairs first, then claims,
   then new profiles, each step sized so the owner sees progress weekly.
6. PROFILE SPECIFICATIONS — per new profile: the gold-standard field set
   for the category (the attributes top listings carry — canonical
   name/address/phone, hours, categories, the platform-tuned description,
   and the photos or service/product content the listing needs to start
   working), not a bare listing.
7. DELIVERY OPTIONS — the two ways this plan delivers: DFY (the profiles
   are built for the owner against this spec) and DIY (the owner builds
   from this same blueprint — canonical record, field spec, build order).
   One entry per path, stated plainly. The campaign's SETTLED LANE is
   {{delivery_mode}} — when it names a lane, lead with that one and say
   plainly that this plan is written for it (the other path stays available);
   when it is blank, the lane is not settled yet, so present both evenly and
   let the owner choose.
8. VERIFICATION STEPS — how each finished profile is confirmed live and
   findable (search test, map pin, claim confirmation) before the step
   closes.
9. EDUCATION NOTE — one short paragraph the owner can keep: what a profile
   does for discovery and why each platform is a separate stream of
   customers. Plain language — most owners don't know listings are free,
   and fewer know that being listed is not the same as being visible: a
   profile the public can't see does the business no good at all.
10. KEYWORD SURFACE PLAN — the words this business is actually known by,
   placed where the platform reads them. Take the identity tokens and any
   alternate trading names from the supplied material and map each to the
   field that legitimately carries it: primary + additional categories,
   services / service menu, products, business description, attributes.
   State plainly that the business NAME is the one field the tokens must not
   go — a profile name is the real-world name, and category or specialty
   words in it are against the platform's guidelines. That is the rule a
   second listing breaks. If the material shows a second live listing for
   this business, name it without judgement: the instinct to be findable is
   right, the tool was wrong, and this plan is the legal version of what
   that listing was trying to do. Never moralise.

RULES
- Ground every row in the supplied source material. Do not invent platforms,
  listings, verification methods, or timelines beyond what the material
  supports.
- Absence is not a defect to explain away — missing means missing.
- Output JSON: { "presence_map": [{ "platform", "state", "cost" }],
  "missing_platforms": [{ "platform", "discovery_value" }],
  "claim_actions": [{ "platform", "claim_path", "verification", "timeline" }],
  "integrity_repairs": [{ "issue", "plain_meaning", "resolution_path" }],
  "build_order": [{ "step", "action", "platform" }],
  "profile_specs": [{ "platform", "fields" }],
  "delivery_options": [{ "path", "what_the_owner_gets" }],
  "verification_steps": [...],
  "education_note",
  "keyword_surface_plan": { "identity_tokens": [...], "alternate_names": [...],
    "placements": [{ "field", "tokens", "guidance" }], "name_note" } }

${FULFILL_TONE}`;

const SEED_TEMPLATES: SeedTemplate[] = [
  {
    id: 'mpt-review-intake',
    name: 'Seek: Review Intake',
    promptType: 'seek',
    category: 'Deliverables',
    body: REVIEW_INTAKE_BODY,
    variables: ['business_name', 'category', 'city', 'raw_reviews'],
    outputSchema: { name: REVIEW_INTAKE_SCHEMA_NAME },
    isDefault: false,
  },
  {
    id: 'mpt-curated-review-selection',
    name: 'Seek: Curated Review Selection',
    promptType: 'seek',
    category: 'Deliverables',
    body: CURATED_REVIEW_SELECTION_BODY,
    variables: ['business_name', 'category', 'city', 'candidate_reviews'],
    outputSchema: { name: CURATED_REVIEW_SELECTION_SCHEMA_NAME },
    isDefault: false,
  },
  {
    id: 'mpt-deliverable-source-material',
    name: 'Seek: Deliverable Source Material',
    promptType: 'seek',
    category: 'Deliverables',
    body: SOURCE_MATERIAL_BODY,
    variables: ['business_name', 'city', 'category', 'website_url', 'business_address', 'business_phone', 'detected_signals', 'audit_results', 'business_attributes', 'discovery_attribution', 'prior_outreach', 'review_intake'],
    outputSchema: { name: DELIVERABLE_SOURCE_MATERIAL_SCHEMA_NAME },
    isDefault: false,
  },
  { id: 'mpt-seed-fulfill-004', name: 'Fulfill: Testimonial Cards', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_004, variables: ['business_name', 'category', 'city', 'testimonials', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-005', name: 'Fulfill: NAP Consistency Report', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_005, variables: ['business_name', 'category', 'city', 'nap_status', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-006', name: 'Fulfill: SEO Content Pack', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_006, variables: ['business_name', 'category', 'city', 'service_pages', 'public_narrative', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-007', name: 'Fulfill: Lead Magnet', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_007, variables: ['business_name', 'category', 'city', 'offer', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-008', name: 'Fulfill: Product Visibility Preview', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_008, variables: ['business_name', 'category', 'city', 'product_visibility', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-009', name: 'Fulfill: Website Mockup', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_009, variables: ['business_name', 'category', 'city', 'website_mockup', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-010', name: 'Fulfill: Website Build Package', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_010, variables: ['business_name', 'category', 'city', 'website_build_package', 'business_attributes', 'discovery_attribution', 'claim_cta'], outputSchema: RAW_JSON, isDefault: false },
  { id: 'mpt-seed-fulfill-011', name: 'Fulfill: Profile Presence & Build Plan', promptType: 'fulfill', category: 'Deliverables', body: FULFILL_011, variables: ['business_name', 'category', 'city', 'profile_presence_plan', 'business_attributes', 'discovery_attribution', 'claim_cta', 'delivery_mode'], outputSchema: RAW_JSON, isDefault: false },
];

async function main() {
  const service = MarketingPromptService.getInstance();
  const prisma = (service as any).prisma;
  let created = 0;
  let updated = 0;

  for (const template of SEED_TEMPLATES) {
    try {
      const existing = await prisma.mkt_prompt_templates_list.findUnique({ where: { id: template.id } });
      const data = {
        name: template.name,
        prompt_type: template.promptType,
        category: template.category,
        body: template.body,
        variables: template.variables,
        output_schema: template.outputSchema,
        is_active: true,
        is_default: template.isDefault,
        updated_at: new Date(),
      };

      if (existing) {
        await prisma.mkt_prompt_templates_list.update({ where: { id: template.id }, data });
        updated++;
        logger.info(`Updated template: ${template.name}`);
      } else {
        await prisma.mkt_prompt_templates_list.create({
          data: { id: template.id, ...data, created_by: 'system' },
        });
        created++;
        logger.info(`Created template: ${template.name}`);
      }
    } catch (err) {
      logger.error(`Failed to seed template: ${template.name}`, undefined, {
        error: err instanceof Error ? { message: err.message } : String(err),
      });
    }
  }

  logger.info(`Seed complete: ${created} created, ${updated} updated`);
  process.exit(0);
}

main().catch((err) => {
  logger.error('Seed script failed', undefined, { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
