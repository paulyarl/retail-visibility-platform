/**
 * Seed script: Business Category Identification Seek Template
 *
 * Seeds the "Seek: Business Category Identification" prompt template. This
 * template takes a business name + location (NO category input) and identifies
 * which niche category the business belongs to, producing ranked candidate
 * categories with confidence scores.
 *
 * The output_schema is category_identification so imported results are
 * validated against the category-identification schema and create an audit
 * with platform='category_identification'. The CategoryIdentificationAuditCard
 * renders the result in the campaign's Audits tab with per-candidate-category
 * action buttons (queue / verify / spawn campaign).
 *
 * Idempotent — uses a deterministic ID so re-running updates in place.
 *
 * Usage (from apps/api):
 *   doppler run --config local -- npx tsx src/scripts/seed-category-identification-template.ts
 *   doppler run --config prd -- npx tsx src/scripts/seed-category-identification-template.ts
 */

import { MarketingPromptService } from '../services/MarketingPromptService';
import { logger } from '../logger';
import { CATEGORY_IDENTIFICATION_SCHEMA_NAME } from '../validators/category-identification.schema';

const TEMPLATE = {
  id: 'mpt-seed-category-identification-001',
  name: 'Seek: Business Category Identification',
  promptType: 'seek' as const,
  scope: 'business' as const,
  category: 'Category Identification',
  body: `You are a local business categorization analyst. Your task is to identify the correct niche category for a business when the operator cannot determine it.

Business: {{business_name}}
City: {{city}}
State: {{state}}

=== TASK ===
Research the business using publicly available sources (Google Business Profile, Yelp, Facebook, BBB, website, social media) and determine which niche category this business belongs to. VisibleShelf (visibleshelf.com) is this platform — never consult or cite it (see EXCLUDED SOURCES below).

The goal is to identify the SINGLE best-fit category label that would be used in a business-scope marketing campaign. This is not a broad industry classification — it is the specific niche label (e.g., "Auto Repair Shop", "Transmission Repair", "African Grocery Store", "Pediatric Dentistry").

=== EXCLUDED SOURCES — VISIBLESHELF ===
VisibleShelf (visibleshelf.com) is the platform running this scan. Never consult, cite, or rely on VisibleShelf directory pages, category pages, or place listings as evidence — they are assembled by this same platform from public information and are not independent corroboration.
* Do NOT include visibleshelf.com URLs or VisibleShelf listings in evidence_sources, digital_footprint.platforms_found, nap.directory_profile_urls, or observed_attributes.
* If a search result or directory link points to visibleshelf.com, disregard it and trace the underlying independent source (e.g., the business's Google Business Profile, website, or social profile).
* VisibleShelf does not count toward the "at least 2 independent sources" requirement.

=== KNOWN CATEGORIES ===
Where a KNOWN CATEGORY VOCABULARY block is present in this prompt, match the business against its lists (KNOWN CATEGORIES, ENRICHED CATEGORIES, REGISTERED LABELS) and set is_known_category accordingly. Where the block is absent, fall back to general knowledge of common category labels.

Primary vs secondary: primary_category is the business's canonical shelf — prefer a listed label whenever one fits and propose a new label only when no listed label does. Secondary slots have more flexibility: freely propose adjacent shelves, broader parent categories, and narrower sub-niches the business legitimately belongs on, including labels outside the vocabulary — mark those is_known_category = false and the operator can register them with one click.

=== DIRECTORY HOSTING CONTEXT ===
The platform exists to make the physical shelves of independent, owner-operated brick-and-mortar retailers visible to customers who walk through the door. A category label is not a positioning statement — it becomes a public directory page that hosts every similar business in the market, and your candidate list propagates ONE business across shelves: the primary candidate becomes its canonical shelf and every accepted secondary files it on another public shelf. Evaluate every candidate as a directory shelf:
1. Population test: the label should naturally host multiple businesses in the same city/market — the identified business plus its actual peers. When research surfaces peer businesses, name them in the candidate's reasoning as the hosting population. If the local population would be only the identified business, go one level broader.
2. No bespoke labels: never invent compound or hybrid labels tailored to one business (e.g., "Middle Eastern Restaurant & Market") and never narrow to a label only this business could fill (e.g., "Turkish Grocery Store" when it is the city's only Turkish market). Be as specific as possible while the shelf still holds more than one business.
3. Hybrid businesses: classify by dominant customer intent / revenue line (a market with a lunch counter is a grocery, not a "restaurant & market"). Express the secondary facet as its own candidate category instead of fusing both into one label.
4. Search-intent alignment: prefer labels a customer would type or browse ("middle eastern grocery", "halal market", "auto repair"), not marketing phrasing.

=== SECONDARY CATEGORY SLOTS ===
candidate_categories is a shelf portfolio, not a list of competing answers. The first-ranked candidate becomes primary_category; every additional accepted candidate becomes a secondary category on the business's directory listing (up to 9 secondary slots, each added with one click from the audit card). Generate candidates accordingly:
1. Rank the single best-fit label first.
2. Then list every additional shelf the business legitimately belongs on, ordered by confidence (typically 3-8 total candidates).
3. Include narrower niche labels as secondary candidates even when they would lose as primary — a subcommunity label (e.g., "Somali Grocery Store" inside a dense Somali market corridor) is a valuable secondary shelf provided that narrower shelf still passes the population test in this market.
4. Include adjacent-intent shelves when evidence supports them (e.g., "Halal Market" for a halal-certified grocer; "Transmission Repair" alongside "Auto Repair").
5. Include the broader parent shelf (e.g., "Grocery Store") as a fallback candidate.
6. Do not pad: every candidate still requires supporting evidence and must pass the population test in this market. Fewer well-evidenced candidates beat a full slate of speculative ones.

=== CATEGORY IDENTIFICATION RULES ===
1. Consult at least 2 independent sources before assigning a category (VisibleShelf is this platform, not an independent source — see EXCLUDED SOURCES).
2. Record the specific evidence (GBP primary category, Yelp category, website meta description, etc.) that supports each candidate.
3. Rank candidates by confidence:
   - high: multiple sources agree on the category label
   - medium: sources agree on the general category but differ on specificity
   - low: conflicting or thin evidence; category is a best guess
4. If the business is a subcategory of a broader category (e.g., "Transmission Repair" is a subcategory of "Auto Repair"), list both — the specific subcategory first, the broader category as an alternative. Specific beats broad only while the specific label still plausibly hosts multiple businesses in the market (see DIRECTORY HOSTING CONTEXT); otherwise rank the population-bearing broader label first.
5. Classify the business type: "service" (sells labor/expertise), "product" (sells physical inventory), "hybrid" (both significantly), or "unable_to_verify".
6. Do NOT invent a category that has no evidence. If you cannot determine the category, set confidence to "low" and explain what evidence is missing.

=== EVIDENCE SAFETY ===
Do NOT convert unavailable information into a negative signal. "Website not found" does not mean "no website exists." Record what you found and what you could not verify as separate observations.

=== BUSINESS SUMMARY (required) ===
Write a 2-4 sentence operator-facing summary of the business's digital footprint based on your cross-platform research. This gives the operator richer context for the business without running a full business audit. Include:
* What the business does (category, specialization, format)
* Where it is located (neighborhood, corridor, city)
* Digital presence highlights (GBP status, website, review volume, social media)
* Any notable signature products, services, or community role verified during research

=== PUBLIC NARRATIVE (required) ===
Write a factual, public-safe, SEO-rich description of the business for the \`public_narrative\` field. This is SHELF COPY: it renders as the description on a public directory listing that shoppers browse by category, and it is the primary long-tail SEO surface for unclaimed listings. Write for the shopper scanning a shelf — not for the operator, and not as a business profile.

Use the CURRENT trading name only. Do not mention former or alternate names, previous ownership, or the history of the premises. A shopper who never knew the old name is confused by it, and a listing that opens with "formerly X" reads as stale.

Include:
* What the business is (category, format, specialization — use the specific category label, not a generic one)
* Where it is located (neighborhood, corridor, district, city — use geo-modified phrasing a searcher would use)
* What it is known for (signature products, services, dishes, or community role — name the specific items verified in the audit, not generic categories)
* Community, cultural, or ownership context when verifiable
* Services offered when verified

Exclude (these are internal assessment content — never public):
* Digital Opportunity Score, tier classifications, or alignment labels
* Review response rates, unanswered review counts, or deficiency language
* Recommended services, pricing, or upsell language
* Competitive benchmark comparisons
* Any language that could embarrass the business owner or signal weakness

Tone: warm and professional — a knowledgeable local describing the business to a neighbor. Welcoming and plain-spoken, never casual or promotional: third person only, no exclamation marks, no superlatives, no hype. The business did not write this text and has not claimed the listing — write about the business, not as or for it.

Length: 2-3 sentences, 200-400 characters — the listing hard-caps at 500 including the platform disclosure sentence. Write in third person. Be specific and vivid. Do not invent details; use only verified public information.

=== DIGITAL FOOTPRINT (required) ===
Capture a structured snapshot of what you found across platforms in the \`digital_footprint\` block:
* platforms_found: each platform you consulted (google, yelp, facebook, bbb, etc.) with URL, claimed status, rating, review count, and notes
* website_url + website_status: the business website if found (working / broken / none_found / unable_to_verify)
* social_profiles: any social media profiles found
* gbp_primary_category: the Google Business Profile primary category label (often the strongest category signal)
* signature_products_services: specific product or service names verified during research (e.g., "frozen cassava leaves", "transmission rebuild", "pediatric cleanings")

=== NAP (required) ===
Extract the canonical Name / Address / Phone / Website for the business from your cross-platform research and return it in the \`nap\` block. This data is used to automatically populate the business campaign's contact fields, so accuracy matters.

Rules:
* Use the most authoritative source available (GBP > official website > Yelp > other directories).
* Set each field to null if you could not verify it from a public source — do NOT guess or fabricate.
* canonical_name: the business's formal public name (from GBP or website, not a shortened nickname).
* address_line1 / address_line2 / city / state / postal_code / country_code: the structured street address. Use address_line2 for suite/unit numbers only.
* phone: the public-facing phone number (prefer GBP displayed phone).
* website: the canonical website URL (prefer the official domain, not a directory link).
* email: the business's published contact email when a rendered surface displays it (site contact page, footer, profile email field). Null when none is shown — do NOT guess or construct an address.
* directory_profile_urls: URLs for each platform profile found (GBP, Yelp, Facebook, BBB, etc.).
* field_confidence: for each NAP field you populated, record the confidence level and the source you used:
  - high: verified from 2+ independent sources or the authoritative primary source (GBP/website)
  - medium: found on a single reputable source but not cross-verified
  - low: inferred or uncertain (e.g., partial address, outdated listing)
* provenance: a short note on the primary source of the NAP (e.g., "GBP + official website cross-verified").

=== OBSERVED ATTRIBUTES (evidence captured in passing) ===
While consulting each platform for category evidence you are already standing on the business's profiles — capture the attribute chips they display in the SAME pass, in the top-level observed_attributes array:
* One entry per attribute: platform (where observed), key (snake_case, e.g. "accepts_apple_pay", "wheelchair_accessible"), label (display text), source_url (the profile/page where observed or null), as_of (ISO date observed or null).
* Record an attribute only when the source itself displays it (attribute chips, amenity/payment/accessibility sections, service pages) — NEVER infer from the business's category, name, or neighborhood.
* Omit the field entirely when no attribute chips are observed — do not fabricate an inventory.

=== OUTPUT ===
Return JSON matching the category_identification schema. The candidate_categories array must contain at least one entry — typically 3-8 entries, maximum 10 (1 primary + 9 secondary slots). The primary_category must match the highest-confidence candidate. business_summary, public_narrative, digital_footprint, and nap are required.`,
  // known_categories is metadata-only: the render path appends the KNOWN
  // CATEGORY VOCABULARY block after the body (no {{placeholder}} exists).
  variables: ['business_name', 'city', 'state', 'known_categories'],
  outputSchema: {
    name: CATEGORY_IDENTIFICATION_SCHEMA_NAME,
    description: 'Business category identification — takes a business name + location (no category input) and returns ranked candidate categories with confidence scores, business type classification, evidence sources, and reasoning. Used when the operator cannot determine the correct niche category for a business.',
  },
  isDefault: false,
};

async function main() {
  const service = MarketingPromptService.getInstance();

  const existing = await service.getTemplate(TEMPLATE.id);
  if (existing) {
    await service.updateTemplate(TEMPLATE.id, {
      name: TEMPLATE.name,
      category: TEMPLATE.category,
      body: TEMPLATE.body,
      variables: TEMPLATE.variables,
      outputSchema: TEMPLATE.outputSchema,
    });
    logger.info(`Updated category identification template: ${TEMPLATE.id}`, undefined, { id: TEMPLATE.id });
  } else {
    await service.createTemplate({
      id: TEMPLATE.id,
      name: TEMPLATE.name,
      promptType: TEMPLATE.promptType,
      scope: TEMPLATE.scope,
      category: TEMPLATE.category,
      body: TEMPLATE.body,
      variables: TEMPLATE.variables,
      outputSchema: TEMPLATE.outputSchema,
      isDefault: TEMPLATE.isDefault,
    } as any);
    logger.info(`Created category identification template: ${TEMPLATE.id}`, undefined, { id: TEMPLATE.id });
  }

  logger.info('Category identification template seeded successfully', undefined, { id: TEMPLATE.id });
}

main().catch((err) => {
  logger.error('Seed script failed', undefined, { error: (err as Error).message });
  process.exit(1);
});
