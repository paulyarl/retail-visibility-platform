/**
 * Search demand classification (data-driven seeding, phase 2).
 *
 * Classifies every open seo_query_signals row into an intent (brand / store /
 * category / market), matches it to an existing listing, seed, campaign or
 * prospect, and assigns the route an operator acts on:
 *
 *   pitch_now       store has a campaign with an audit → evidence for the pain pitch
 *   audit_triage    store is seeded (or has a campaign) but no audit yet
 *   seed_signal     store-name demand with no seed → click to queue (search_batch)
 *   in_queue        store already sits in mkt_prospect_queue
 *   claimed_client  claimed listing → proof of value, no outreach
 *   seek_batch      category demand in a market → proposed seek batch
 *   category / market / brand / other
 *
 * Rows an operator has confirmed, rejected or queued keep their match.
 */
import { getDirectPool } from '../utils/db-pool';
import { logger } from '../logger';

const BRAND_RE = /\b(visible\s*shelf|visishelf|invisibleseller)\b/;

// Words that describe a kind of store rather than a specific business.
const GENERIC = new Set([
  'the', 'and', 'of', 'a', 'an', 'in', 'at', 'on', 'for', 'to', 'near', 'me', 'my', 'nearby', 'best', 'open', 'now',
  'llc', 'inc', 'co', 'corp', 'company', 'ltd',
  'store', 'stores', 'market', 'markets', 'grocery', 'groceries', 'grocer', 'mart', 'shop', 'shops', 'food', 'foods',
  'supermarket', 'mall', 'general', 'local', 'business', 'businesses', 'restaurant', 'restaurants', 'takeout', 'deli',
  'grocers', 'marketplace', 'feed', 'supply', 'import', 'imports', 'convenience', 'shopping', 'center', 'toko', 'aswaq', 'superette',
  'butcher', 'meat', 'meats', 'halal', 'international', 'african', 'ethiopian', 'ethio', 'eritrean', 'habesha', 'somali',
  'asian', 'caribbean', 'jamaican', 'indian', 'pakistani', 'middle', 'eastern', 'mediterranean', 'arab', 'latin',
  'mexican', 'hispanic', 'world', 'ethnic', 'goods', 'products', 'items', 'hours', 'address', 'phone',
]);

// Ordered most-specific first; first hit wins.
const CATEGORY_RULES: Array<{ re: RegExp; category: string }> = [
  { re: /\bhalal\s+(meat|butcher)/, category: 'Halal Meat Market' },
  { re: /\b(halal|muslim|islamic)\b/, category: 'Halal Grocery Store' },
  { re: /\b(ethiopian|ethiopia|ethio|eritrean|habesha)\b/, category: 'Ethiopian Grocery Store' },
  { re: /\b(caribbean|west\s+indian|west\s+indies|jamaican|haitian|trinidad)/, category: 'Caribbean Grocery Store' },
  { re: /\bblack[-\s]?owned\b/, category: 'Black Owned Grocery Store' },
  { re: /\b(african|somali|nigerian|ghanaian|kenyan|congolese|sudanese|south\s+african)\b/, category: 'African Grocery Store' },
  { re: /\b(south\s+asian|indian|pakistani|desi|bangladeshi|nepali|sri\s+lankan|srilankan|kirana|indo\s+pak)\b/, category: 'Indian Grocery Store' },
  { re: /\b(middle eastern|arab|arabi|arabic|arabischer|mediterranean|persian|turkish|lebanese|iraqi|moroccan|yemeni|palestinian|iranian|afghan)\b/, category: 'Middle Eastern Grocery Store' },
  { re: /\b(asian|chinese|korean|vietnamese|filipino|thai|japanese|hmong|oriental|burma|burmese|myanmar)\b/, category: 'Asian Grocery Store' },
  { re: /\b(mexican)\b/, category: 'Mexican Grocery Store' },
  { re: /\b(latin|latina|hispanic|hispana|tienda|supermercado|brazilian)\b/, category: 'Hispanic Grocery Store' },
  { re: /\b(polish|russian|ukrainian|eastern\s+european|sklep)\b/, category: 'Eastern European Grocery Store' },
  { re: /\b(german|dutch|european|lebensmittel|lebensmittelgeschäft|lebensmittelgeschaft|sklepy|spożywcze|spozywcze)\b/, category: 'European Grocery Store' },
  { re: /\b(amish|mennonite|salvage|country\s+store|general\s+store|mercantile|specialty)\b/, category: 'Specialty Food Store' },
  { re: /\b(international|world|ethnic|global|foreign)\s+(food|foods|grocery|groceries|market|store|stores)\b/, category: 'International Grocery Store' },
  { re: /\b(grocery|groceries|supermarket)\b/, category: 'Grocery Store' },
];

const SUPPLIER_RE = /retailsupply|\b(wholesale|distributors?|suppliers?|cash\s*(?:&|and)\s*carry|brands?\s+to\s+carry|retailers?\s+carry|independent\s+(?:grocery|food)\s+retailers?|grocery\s+supplier|supply\s+warehouse|store\s+supply|retail\s*supply|find\s+retailers?|authorized\s+retailers?|unfi|awg|affiliated\s+foods)\b/;
// Shelving/fixtures are retailer sourcing demand, not consumer product
// availability. Keep them out of the carried-product vocabulary lane.
const RETAIL_EQUIPMENT_RE = /\b(shelving|store\s+fixtures?|display\s+racks?|gondola\s+shelving)\b/;
const PRODUCT_RE = /\b(where\s+to\s+buy|in\s+stores?|product\s+locator|cheese|jerky|pickles?|dried\s+(?:fish|seafood)|soursop|stonewall\s+kitchen|ice\s+cream|biscuits?|coffee|tea|soup|seeds?\s+location|essential\s+everyday|taharka|huel)\b/;
const CHAIN_RE = /\b(misfits?\s+market|whole\s+foods|earth\s+fare|iceland|swiss\s+colony|grocery\s+outlet|bi[-\s]?lo|no\s+frills|rural\s+king|flash\s?foods?|imperfect\s+foods|bulk\s+nation|h\s+mart)\b/;
const LOCATION_RESEARCH_RE = /\b(locations?|store\s+locator|what\s+states\s+have)\b/;
const INFORMATIONAL_RE = /\b(list\s+of|stores\s+like|usually\s+discover|how\s+do|what\s+specialty)\b/;
const NOISE_RE = /paw\s*world|firefly\s*store\s*solutions|shelfzone|shelvspace|vistify|4imprint|retail\s+visibility|store\s+visibility|local\s+store\s+pages|directory\s+store|mystore411|viewarea|\b(petco|petsmart|pet\s+store|veterinary|veterinarian)\b/;
const LEGAL_SUFFIX_RE = /\b(llc|inc|corp|corporation|ltd|co)\b/;

const CATEGORY_TERMS = new Set([
  'african', 'ethiopian', 'ethiopia', 'ethio', 'eritrean', 'habesha', 'somali', 'nigerian', 'ghanaian', 'kenyan', 'congolese', 'sudanese',
  'caribbean', 'west', 'indian', 'indies', 'jamaican', 'haitian', 'trinidad', 'black', 'owned',
  'south', 'asian', 'pakistani', 'desi', 'bangladeshi', 'nepali', 'sri', 'lankan', 'srilankan', 'kirana', 'indo', 'pak',
  'middle', 'eastern', 'arab', 'arabi', 'arabic', 'arabischer', 'mediterranean', 'persian', 'turkish', 'lebanese', 'iraqi', 'moroccan', 'yemeni', 'palestinian', 'iranian', 'afghan',
  'chinese', 'korean', 'vietnamese', 'filipino', 'thai', 'japanese', 'hmong', 'oriental', 'burma', 'burmese', 'myanmar',
  'latin', 'latina', 'hispanic', 'hispana', 'mexican', 'tienda', 'supermercado', 'brazilian',
  'polish', 'sklepy', 'spożywcze', 'spozywcze', 'german', 'dutch', 'russian', 'ukrainian', 'european', 'lebensmittel', 'lebensmittelgeschaft', 'sklep',
  'halal', 'muslim', 'islamic', 'international', 'world', 'ethnic', 'global', 'foreign', 'amish', 'mennonite', 'salvage',
  'usa', 'us', 'america', 'united', 'states', 'north', 'east', 'specialty', 'sweet', 'sweets', 'convenience',
]);

const QUERY_MODIFIER_TERMS = new Set(['near', 'me', 'my', 'nearby', 'best', 'open', 'now']);

const STORE_TYPE_TERMS = new Set([
  'store', 'stores', 'market', 'markets', 'grocery', 'groceries', 'grocer', 'mart', 'shop', 'shops',
  'food', 'foods', 'supermarket', 'mall', 'general', 'business', 'businesses', 'restaurant', 'restaurants',
  'takeout', 'deli', 'butcher', 'meat', 'meats', 'tienda', 'supermercado', 'mercantile', 'bazaar',
  'grocers', 'marketplace', 'feed', 'supply', 'import', 'imports', 'convenience', 'shopping', 'center', 'toko', 'aswaq', 'superette',
]);

interface StoreEntity {
  kind: 'listing' | 'campaign' | 'prospect';
  id: string;
  name: string;
  slug: string | null;
  city: string | null;
  state: string | null;
  category: string | null;
  seedId: string | null;
  seedStatus: string | null;
  claimed: boolean;
  campaignId: string | null;
  hasAudit: boolean;
  tokens: string[];
}

interface Market { city: string; state: string; re: RegExp; slug: string; weight: number }

interface SignalRow { query_norm: string; top_page: string | null }

export interface Classification {
  query_norm: string;
  intent: string;
  route: string | null;
  match_kind: string | null;
  match_id: string | null;
  match_name: string | null;
  match_confidence: number | null;
  seed_id: string | null;
  campaign_id: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
}

export function tokenize(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

const distinctive = (tokens: string[]) => tokens.filter((t) => !GENERIC.has(t));

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pageSlug(page: string | null, prefix: RegExp): string | null {
  if (!page) return null;
  try {
    const m = new URL(page).pathname.match(prefix);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

export async function loadEntities(): Promise<{ stores: StoreEntity[]; markets: Market[] }> {
  const pool = getDirectPool();
  const [listings, campaigns, prospects, profileMarkets, geographyGrids] = await Promise.all([
    pool.query(
      `SELECT l.id, l.business_name AS name, l.slug, l.city, l.state, l.primary_category AS category,
              l.listing_origin, s.id AS seed_id, s.status AS seed_status, s.claimed_at, s.name_variants,
              lk.campaign_id,
              EXISTS (SELECT 1 FROM mkt_audits_list a WHERE a.campaign_id = lk.campaign_id) AS has_audit
       FROM directory_listings_list l
       LEFT JOIN LATERAL (
         SELECT * FROM directory_presence_seeds s WHERE s.listing_id = l.id
         ORDER BY (s.status = 'suppressed'), s.updated_at DESC LIMIT 1
       ) s ON true
       LEFT JOIN LATERAL (
         SELECT campaign_id FROM directory_seed_campaign_links k WHERE k.seed_id = s.id
         ORDER BY k.updated_at DESC LIMIT 1
       ) lk ON true`,
    ),
    pool.query(
      `SELECT c.id, coalesce(c.business_name, c.title) AS name, c.city, c.state, c.category,
              EXISTS (SELECT 1 FROM mkt_audits_list a WHERE a.campaign_id = c.id) AS has_audit
       FROM mkt_campaigns_list c
       WHERE coalesce(c.business_name, c.title) IS NOT NULL
         AND c.stage NOT IN ('dead', 'lost', 'closed', 'resolved_and_closed')
         AND NOT EXISTS (SELECT 1 FROM directory_seed_campaign_links k WHERE k.campaign_id = c.id)`,
    ),
    pool.query(
      `SELECT id, business_name AS name, city, state, category, seed_id, processed_campaign_id
       FROM mkt_prospect_queue
       WHERE business_name IS NOT NULL AND coalesce(status, '') <> 'dismissed'`,
    ),
    pool.query(
      `SELECT DISTINCT reference_city AS city, reference_state AS state
       FROM mkt_intelligence_profiles
       WHERE reference_city IS NOT NULL AND btrim(reference_city) <> ''
         AND reference_state IS NOT NULL AND btrim(reference_state) <> ''`,
    ),
    pool.query(
      `SELECT DISTINCT city, state
       FROM mkt_geography_grids
       WHERE city IS NOT NULL AND btrim(city) <> ''
         AND state IS NOT NULL AND btrim(state) <> ''`,
    ),
  ]);

  const stores: StoreEntity[] = [];
  for (const r of listings.rows) {
    const variants: string[] = Array.isArray(r.name_variants) ? r.name_variants.filter((v: unknown) => typeof v === 'string') : [];
    for (const name of [r.name, ...variants]) {
      if (!name) continue;
      stores.push({
        kind: 'listing', id: r.id, name: r.name, slug: r.slug, city: r.city, state: r.state, category: r.category,
        seedId: r.seed_id, seedStatus: r.seed_status, claimed: r.listing_origin === 'claimed' || !!r.claimed_at,
        campaignId: r.campaign_id, hasAudit: !!r.has_audit, tokens: tokenize(name),
      });
    }
  }
  for (const r of campaigns.rows) {
    stores.push({
      kind: 'campaign', id: r.id, name: r.name, slug: null, city: r.city, state: r.state, category: r.category,
      seedId: null, seedStatus: null, claimed: false, campaignId: r.id, hasAudit: !!r.has_audit, tokens: tokenize(r.name),
    });
  }
  for (const r of prospects.rows) {
    stores.push({
      kind: 'prospect', id: r.id, name: r.name, slug: null, city: r.city, state: r.state, category: r.category,
      seedId: r.seed_id, seedStatus: null, claimed: false, campaignId: r.processed_campaign_id, hasAudit: false, tokens: tokenize(r.name),
    });
  }

  const marketCounts = new Map<string, { city: string; state: string; weight: number }>();
  const addMarket = (city: string | null | undefined, state: string | null | undefined, weight: number) => {
    if (!city || !state) return;
    const key = `${city.toLowerCase()}|${state.toUpperCase()}`;
    const m = marketCounts.get(key) || { city, state: state.toUpperCase(), weight: 0 };
    m.weight += weight;
    marketCounts.set(key, m);
  };
  for (const s of stores) {
    addMarket(s.city, s.state, s.kind === 'listing' ? 3 : s.kind === 'campaign' ? 2 : 1);
  }
  for (const r of profileMarkets.rows) {
    addMarket(r.city, r.state, 1);
  }
  for (const r of geographyGrids.rows) {
    addMarket(r.city, r.state, 2);
  }
  const markets: Market[] = Array.from(marketCounts.values())
    .filter((m) => m.city.length > 2)
    .map((m) => ({
      ...m,
      slug: slugify(`${m.city}-${m.state}`),
      re: new RegExp(`\\b${escapeRe(m.city.toLowerCase())}\\b`),
    }))
    // Longest names first so "kansas city" wins over a shorter overlapping city.
    .sort((a, b) => b.city.length - a.city.length || b.weight - a.weight);

  return { stores, markets };
}

function matchMarket(query: string, topPage: string | null, markets: Market[]): Market | null {
  const hits = markets.filter((m) => m.re.test(query));
  if (hits.length) {
    const stateHit = hits.find((m) => new RegExp(`\\b${m.state.toLowerCase()}\\b`).test(query));
    return stateHit || hits[0];
  }
  const citySlug = pageSlug(topPage, /^\/place\/city\/([^/?#]+)/);
  return citySlug ? markets.find((m) => m.slug === citySlug) || null : null;
}

function scoreStore(qTokens: string[], qDistinct: string[], topSlug: string | null, s: StoreEntity): number {
  const qCoreCompact = qTokens.filter((t) => !QUERY_MODIFIER_TERMS.has(t)).join('');
  const nameCompact = s.tokens.filter((t) => !QUERY_MODIFIER_TERMS.has(t)).join('');
  const topSlugMatches = !!(topSlug && s.slug && topSlug === s.slug);
  const queryIsPureCategoryLanguage = qDistinct.every((t) => CATEGORY_TERMS.has(t));
  const hasLegalToken = qTokens.some((t) => ['llc', 'inc', 'corp', 'corporation', 'ltd', 'co'].includes(t));
  if (qCoreCompact && qCoreCompact === nameCompact) {
    if (topSlugMatches || hasLegalToken || !queryIsPureCategoryLanguage) return 1;
    return 0.55;
  }
  const legalTokens = new Set(['llc', 'inc', 'corp', 'corporation', 'ltd', 'co']);
  const nameWithoutLegalCompact = s.tokens.filter((t) => !QUERY_MODIFIER_TERMS.has(t) && !legalTokens.has(t)).join('');
  if (topSlugMatches && qCoreCompact && qCoreCompact === nameWithoutLegalCompact) return 1;

  const nameDistinct = distinctive(s.tokens);
  const nameDistinctCompact = nameDistinct.join('');
  if (
    nameDistinctCompact && qDistinct.length && qDistinct.join('') === nameDistinctCompact
    && !queryIsPureCategoryLanguage
  ) {
    return topSlugMatches ? 1 : 0.9;
  }

  if (!nameDistinct.length || !qDistinct.length) return 0;
  if (queryIsPureCategoryLanguage && !hasLegalToken) return 0;
  const qSet = new Set(qTokens);
  const nameHits = nameDistinct.filter((t) => qSet.has(t)).length;
  if (!nameHits) return 0;
  const nameSet = new Set(nameDistinct);
  const nameCoverage = nameHits / nameDistinct.length;
  const queryCoverage = qDistinct.filter((t) => nameSet.has(t)).length / qDistinct.length;
  const genericOverlap = s.tokens.some((t) => GENERIC.has(t) && qSet.has(t)) ? 1 : 0;
  let score = 0.55 * nameCoverage + 0.3 * queryCoverage + 0.15 * genericOverlap;
  // A single distinctive word ("royal") is weaker evidence than a full name.
  if (nameDistinct.length === 1 && !genericOverlap) score *= 0.8;
  if (topSlugMatches) score = Math.min(1, score + 0.25);
  return score;
}

const STORE_MATCH_MIN = 0.6;

function routeForStore(s: StoreEntity): string {
  if (s.claimed) return 'claimed_client';
  if (s.kind === 'listing' && s.seedStatus === 'suppressed') return 'resurface_seed';
  if (s.kind === 'prospect') return s.campaignId ? 'audit_triage' : 'in_queue';
  if (s.campaignId && s.hasAudit) return 'pitch_now';
  if (s.seedId || s.campaignId) return 'audit_triage';
  return 'seed_signal';
}

const KIND_RANK: Record<StoreEntity['kind'], number> = { listing: 0, campaign: 1, prospect: 2 };

function demandTypeOverride(q: string): { intent: string; route: string } | null {
  if (NOISE_RE.test(q)) return { intent: 'noise', route: 'noise_signal' };
  if (SUPPLIER_RE.test(q) || RETAIL_EQUIPMENT_RE.test(q)) return { intent: 'supplier', route: 'b2b_signal' };
  if (PRODUCT_RE.test(q)) return { intent: 'product', route: 'product_signal' };
  if (CHAIN_RE.test(q) || LOCATION_RESEARCH_RE.test(q)) return { intent: 'chain', route: 'chain_signal' };
  if (INFORMATIONAL_RE.test(q)) return { intent: 'informational', route: 'content_signal' };
  return null;
}

const titleCaseWords = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function businessNameFromQuery(sampleQuery: string, city?: string | null, state?: string | null): string {
  let q = sampleQuery.toLowerCase().replace(/[?.!,]+/g, ' ').replace(/\s+/g, ' ').trim();
  q = q.replace(/(?:\s+(?:near me|nearby|open now))+$/i, '').trim();
  if (city) {
    const cityRe = escapeRe(city.toLowerCase());
    const stateRe = state ? `(?:\\s+${escapeRe(state.toLowerCase())})?` : '';
    q = q.replace(new RegExp(`\\s+${cityRe}${stateRe}$`, 'i'), '').trim();
  }
  return titleCaseWords(q || sampleQuery.trim());
}

export function classifyQuery(
  row: SignalRow,
  stores: StoreEntity[],
  markets: Market[],
): Classification {
  const q = row.query_norm;
  const base: Classification = {
    query_norm: q, intent: 'other', route: null, match_kind: null, match_id: null, match_name: null,
    match_confidence: null, seed_id: null, campaign_id: null, category: null, city: null, state: null,
  };

  if (BRAND_RE.test(q) || q === 'visibleshelf') {
    return { ...base, intent: 'brand', route: 'brand', match_kind: 'brand', match_name: 'VisibleShelf', match_confidence: 1 };
  }

  const market = matchMarket(q, row.top_page, markets);
  const category = CATEGORY_RULES.find((r) => r.re.test(q))?.category ?? null;
  const qTokens = tokenize(q);
  const marketTokens = new Set(market ? tokenize(`${market.city} ${market.state}`) : []);
  const qDistinct = distinctive(qTokens).filter((t) => !marketTokens.has(t));
  const topSlug = pageSlug(row.top_page, /^\/place\/(?!city\/|category\/|search|about|claim)([^/?#]+)/);
  const demandOverride = demandTypeOverride(q);

  let best: { s: StoreEntity; score: number } | null = null;
  for (const s of stores) {
    let score = scoreStore(qTokens, qDistinct, topSlug, s);
    if (!score) continue;
    if (market && s.city && s.city.toLowerCase() !== market.city.toLowerCase()) score *= 0.85;
    if (
      !best || score > best.score + 1e-6
      || (Math.abs(score - best.score) <= 1e-6 && KIND_RANK[s.kind] < KIND_RANK[best.s.kind])
    ) {
      best = { s, score };
    }
  }

  const matched = best && best.score >= STORE_MATCH_MIN ? best : null;
  // The query's market (if detected) outranks the matched store's city — demand
  // is local even when the best name match is an out-of-market entity.
  const demandCity = market?.city ?? null;
  const demandState = market?.state ?? null;
  const isCrossMarket = (s: StoreEntity) =>
    !!(demandCity && s.city && s.city.toLowerCase() !== demandCity.toLowerCase());
  const withStoreMatch = (classification: Classification): Classification => {
    if (!matched) return classification;
    const s = matched.s;
    return {
      ...classification,
      match_kind: s.kind,
      match_id: s.id,
      match_name: s.name,
      match_confidence: Math.round(matched.score * 1000) / 1000,
      seed_id: s.seedId,
      campaign_id: s.campaignId,
      category: s.category || classification.category,
      city: demandCity || s.city || classification.city,
      state: demandState || s.state || classification.state,
    };
  };

  if (demandOverride) {
    return withStoreMatch({
      ...base,
      intent: demandOverride.intent,
      route: demandOverride.route,
      category,
      city: market?.city ?? null,
      state: market?.state ?? null,
    });
  }

  if (matched) {
    const s = matched.s;
    // A name match in a different market does not cover local demand — route it
    // as an unseeded store in the query's market (no seed/campaign link: the
    // matched entity is evidence, not coverage).
    const crossMarket = isCrossMarket(s);
    return {
      ...base,
      intent: 'store',
      route: crossMarket ? 'seed_signal' : routeForStore(s),
      match_kind: s.kind,
      match_id: s.id,
      match_name: s.name,
      match_confidence: Math.round(matched.score * 1000) / 1000,
      seed_id: crossMarket ? null : s.seedId,
      campaign_id: crossMarket ? null : s.campaignId,
      category: s.category || category,
      city: crossMarket ? demandCity : (s.city || demandCity || null),
      state: crossMarket ? demandState : (s.state || demandState || null),
    };
  }

  const pureCategoryQuery = !!category && qDistinct.every((t) => CATEGORY_TERMS.has(t));
  if (pureCategoryQuery) {
    return {
      ...base,
      intent: market ? 'category_market' : 'category',
      route: market ? 'seek_batch' : 'category',
      category,
      city: market?.city ?? null,
      state: market?.state ?? null,
    };
  }

  // Distinctive words plus a store-type word ("gomez african grocery",
  // "arsema store") read as a specific business we have not seeded.
  const hasStoreWord = qTokens.some((t) => STORE_TYPE_TERMS.has(t));
  const hasNearMeModifier = qTokens.includes('near') && qTokens.includes('me');
  const hasPossessive = /['’]s\b/.test(q);
  const categoryPlaceQuery = ['grocery', 'groceries', 'supermarket'].includes(qTokens[0])
    && qTokens.length <= 4
    && !LEGAL_SUFFIX_RE.test(q);
  if (qDistinct.length && (hasStoreWord || hasNearMeModifier || hasPossessive) && !categoryPlaceQuery) {
    return {
      ...base,
      intent: 'store',
      route: 'seed_signal',
      match_kind: 'unmatched',
      match_name: row.query_norm,
      match_confidence: best ? Math.round(best.score * 1000) / 1000 : null,
      category,
      city: market?.city ?? null,
      state: market?.state ?? null,
    };
  }

  if (category) {
    return {
      ...base,
      intent: market ? 'category_market' : 'category',
      route: market ? 'seek_batch' : 'category',
      category,
      city: market?.city ?? null,
      state: market?.state ?? null,
    };
  }
  if (market) {
    return { ...base, intent: 'market', route: 'market', city: market.city, state: market.state };
  }
  return base;
}

/** Re-classifies every open seo_query_signals row. Returns the number updated. */
export async function classifyQuerySignals(): Promise<number> {
  const pool = getDirectPool();
  const [{ stores, markets }, signals] = await Promise.all([
    loadEntities(),
    pool.query<SignalRow>(`SELECT query_norm, top_page FROM seo_query_signals WHERE review_status = 'open'`),
  ]);
  const results = signals.rows.map((r) => classifyQuery(r, stores, markets));
  const CHUNK = 1000;
  for (let i = 0; i < results.length; i += CHUNK) {
    const c = results.slice(i, i + CHUNK);
    await pool.query(
      `UPDATE seo_query_signals s SET
         intent = u.intent, route = u.route, match_kind = u.match_kind, match_id = u.match_id,
         match_name = u.match_name, match_confidence = u.match_confidence, seed_id = u.seed_id,
         campaign_id = u.campaign_id, category = u.category, city = u.city, state = u.state, updated_at = now()
       FROM unnest($1::text[], $2::varchar[], $3::varchar[], $4::varchar[], $5::varchar[], $6::text[],
                   $7::numeric[], $8::varchar[], $9::varchar[], $10::varchar[], $11::varchar[], $12::varchar[])
         AS u(query_norm, intent, route, match_kind, match_id, match_name, match_confidence, seed_id,
              campaign_id, category, city, state)
       WHERE s.query_norm = u.query_norm AND s.review_status = 'open'`,
      [
        c.map((r) => r.query_norm), c.map((r) => r.intent), c.map((r) => r.route), c.map((r) => r.match_kind),
        c.map((r) => r.match_id), c.map((r) => r.match_name), c.map((r) => r.match_confidence),
        c.map((r) => r.seed_id), c.map((r) => r.campaign_id), c.map((r) => r.category),
        c.map((r) => r.city), c.map((r) => r.state),
      ],
    );
  }
  logger.info('[SeoDemandMatch] Classified query signals', undefined, { count: results.length });
  return results.length;
}

export default { classifyQuerySignals, classifyQuery };
