/**
 * Offer registry — evidence-gated offers in a foundation-first ladder.
 *
 *   Tier 1  Claim    Get Found (free)          — always the foundation
 *   Tier 2  Website  Get Established ($249 once) — website signals
 *   Tier 3  Pain     most painful confirmed gap  — Managed+ / Get Nearby / Launch Pack / Get Deposits / Get Sales
 *   Tier 4  Growth   Get Seen / Get Scale / Get Chain — after the foundation
 *
 * Eligibility is audit-confirmed (client-safe brief evidence, confidence gate,
 * no open verification gate). Prices come from shared/tier-contract.json
 * (packages) and bsaas_catalog (add-ons/services) — never literals.
 *
 * Operator preference (priority + excluded) lives on
 * mkt_campaigns_list.offer_ladder and is applied as effectivePriority: saved
 * order (filtered to currently eligible) + remaining eligible in default rank.
 */
import tierContract from '../../../../../shared/tier-contract.json';
import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { classifyDomain } from '../engagement-brief/brief-assembler';
import { applyArchetypeOverlay, loadBriefSpine } from '../engagement-brief/brief-spine';

export type OfferTier = 1 | 2 | 3 | 4;
export type OfferTerms = 'free' | 'one_time' | 'monthly' | 'scoped';
export type OfferTierStatus = 'satisfied' | 'eligible' | 'blocked' | 'not_evidenced';

export interface OfferEvidence {
  kind: 'pain' | 'fit' | 'campaign' | 'gate';
  ref: string | null;
  label: string;
}

export interface ResolvedOffer {
  id: string;
  tier: OfferTier;
  name: string;
  priceLabel: string;
  terms: OfferTerms;
  blurb: string;
  postcardLine: string;
  linkPath: string;
  siteCareLabel?: string | null;
  eligible: boolean;
  excluded: boolean;
  blockedReason: string | null;
  score: number;
  evidence: OfferEvidence[];
}

export interface OfferTierRow {
  tier: OfferTier;
  label: string;
  status: OfferTierStatus;
  offers: ResolvedOffer[];
}

export interface OfferLadder {
  tiers: OfferTierRow[];
  offers: ResolvedOffer[];
  recommendedOfferId: string | null;
  effectivePriority: string[];
  savedPriority: string[] | null;
  excluded: string[];
  generatedAt: string;
}

export interface PacketOffer {
  id: string;
  tier: OfferTier;
  name: string;
  priceLabel: string;
  terms: OfferTerms;
  blurb: string;
  postcardLine: string;
  linkPath: string;
  siteCareLabel?: string | null;
}

export interface OfferLadderPreference {
  priority?: string[];
  excluded?: string[];
  updated_by?: string | null;
  updated_at?: string;
}

const TIER_LABELS: Record<OfferTier, string> = {
  1: 'Claim',
  2: 'Website',
  3: 'Most painful evidence-backed',
  4: 'Growth',
};

const CAPABILITY_LABELS: Record<string, string> = {
  custom_domain: 'Your own domain',
  hosted_storefront: 'A real storefront page',
  product_catalog: 'Your products, browsable',
  deposit_and_full_payment: 'Deposits and online payments',
  bopis: 'Pickup at your counter',
  directory_listing: 'A listing in the directory',
  claim_service: 'Claim your listing',
  review_response: 'Reviews answered',
};

const ESTABLISHED_BLURB =
  'A designed website, set up once — your hours, photos, and story on one page. No catalog, no checkout, no subscription.';

interface CatalogRow {
  feature_key: string;
  price_cents: number;
  billing_cycle: string | null;
  is_active: boolean;
  is_private: boolean;
}

interface PriceInfo {
  cents: number;
  label: string;
}

const clientSafe = (row: { visibility?: string }) =>
  row?.visibility === 'client_safe' || row?.visibility === 'public_safe';

function dollars(cents: number): string {
  const value = cents / 100;
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

function catalogPrice(rows: CatalogRow[], key: string): PriceInfo | null {
  const r = rows.find((x) => x.feature_key === key && x.is_active && !x.is_private);
  if (!r || r.price_cents <= 0) return null;
  const d = dollars(r.price_cents);
  const label =
    r.billing_cycle === 'one_time'
      ? `${d} once`
      : r.billing_cycle === 'annual'
        ? `${d}/yr`
        : `${d}/mo`;
  return { cents: r.price_cents, label };
}

function tierMonthly(key: string): PriceInfo | null {
  const val = Number((tierContract as any)?.pricing?.[key]);
  if (!Number.isFinite(val) || val <= 0) return null;
  return { cents: Math.round(val * 100), label: `$${val}/mo` };
}

interface PainSignal {
  refId: string;
  domain: string;
  severity: 'high' | 'medium' | 'low';
  severityScore: number;
  confidence: string;
  confidenceScore: number;
  index: number;
  text: string;
  blocked: boolean;
  gateLabel: string | null;
}

interface FitSignal {
  capability: string;
  confidence: 'high' | 'medium';
  confidenceScore: number;
  addressesRef: string | null;
  blocked: boolean;
  gateLabel: string | null;
}

interface SignalSet {
  pains: PainSignal[];
  fits: FitSignal[];
  gates: any[];
}

function openGateFor(gates: any[], ref: string | null | undefined): any | null {
  if (!ref) return null;
  return (
    gates.find((g) => {
      if (!g || g.blocks !== ref) return false;
      return g.status !== 'answered' && g.status !== 'skipped';
    }) ?? null
  );
}

function extractSignals(spine: any): SignalSet {
  const gates: any[] = Array.isArray(spine?.verification_gates) ? spine.verification_gates : [];
  const severityScore = (s: any): { sev: 'high' | 'medium' | 'low'; score: number } => {
    if (s === 'high') return { sev: 'high', score: 3 };
    if (s === 'low') return { sev: 'low', score: 1 };
    return { sev: 'medium', score: 2 };
  };
  const pains: PainSignal[] = [];
  (Array.isArray(spine?.pains) ? spine.pains : []).forEach((p: any, index: number) => {
    if (!clientSafe(p)) return;
    const text = typeof p?.business_consequence === 'string' ? p.business_consequence.trim() : '';
    if (!text) return;
    const confidence = typeof p?.confidence === 'string' ? p.confidence : 'verified_on_surface';
    if (confidence === 'inferred' || confidence === 'verify_with_owner') return;
    const { sev, score } = severityScore(p?.severity);
    const gate = openGateFor(gates, p?.ref_id);
    pains.push({
      refId: typeof p?.ref_id === 'string' ? p.ref_id : `p${index + 1}`,
      domain: typeof p?.domain === 'string' && p.domain ? p.domain : classifyDomain(text),
      severity: sev,
      severityScore: score,
      confidence,
      confidenceScore: confidence === 'verified_on_surface' ? 3 : 2,
      index,
      text,
      blocked: !!gate,
      gateLabel: gate ? `Open verification gate: ${gate.gate ?? 'unconfirmed'}` : null,
    });
  });
  const fits: FitSignal[] = [];
  (Array.isArray(spine?.capability_fits) ? spine.capability_fits : []).forEach((f: any) => {
    if (!clientSafe(f)) return;
    const capability = typeof f?.capability === 'string' ? f.capability.trim().toLowerCase() : '';
    if (!capability) return;
    const confidence = f?.confidence === 'high' || f?.confidence === 'medium' ? f.confidence : null;
    if (!confidence) return;
    const gate = openGateFor(gates, f?.addresses_ref) ?? openGateFor(gates, f?.ref_id);
    // Gates block pain claims (facts), not capability fits (opinion of what
    // would help). A fit still carries the gate label as context for the
    // operator, but does not by itself block an offer.
    fits.push({
      capability,
      confidence,
      confidenceScore: confidence === 'high' ? 2 : 1,
      addressesRef: typeof f?.addresses_ref === 'string' ? f.addresses_ref : null,
      blocked: false,
      gateLabel: gate ? `Open verification gate: ${gate.gate ?? 'unconfirmed'}` : null,
    });
  });
  return { pains, fits, gates };
}

function painEvidence(p: PainSignal): OfferEvidence {
  return {
    kind: 'pain',
    ref: p.refId,
    label: `${p.domain} · ${p.severity} · ${p.confidence}`,
  };
}

function fitEvidence(f: FitSignal): OfferEvidence {
  return {
    kind: 'fit',
    ref: f.addressesRef,
    label: `Fit: ${CAPABILITY_LABELS[f.capability] ?? f.capability} (${f.confidence})`,
  };
}

function gateEvidence(label: string): OfferEvidence {
  return { kind: 'gate', ref: null, label };
}

function evidenceScore(pains: PainSignal[], fits: FitSignal[]): number {
  let best = 0;
  for (const p of pains) {
    if (p.blocked) continue;
    best = Math.max(best, p.severityScore * 100 + p.confidenceScore * 10 + (100 - p.index));
  }
  for (const f of fits) {
    if (f.blocked) continue;
    best = Math.max(best, 2 * 100 + f.confidenceScore * 10);
  }
  return best;
}

interface EvidenceBucket {
  pains: PainSignal[];
  fits: FitSignal[];
  blocked: boolean;
  blockedReason: string | null;
}

function buildBucket(pains: PainSignal[], fits: FitSignal[]): EvidenceBucket {
  const all = [...pains, ...fits];
  const unblocked = all.some((x) => !x.blocked);
  const blocked = all.length > 0 && !unblocked;
  return {
    pains,
    fits,
    blocked,
    blockedReason: blocked
      ? 'open_verification_gate'
      : all.length === 0
        ? 'no_verified_signal'
        : null,
  };
}

function bucketEvidence(bucket: EvidenceBucket): OfferEvidence[] {
  const out: OfferEvidence[] = [];
  const blockedGate = [...bucket.pains, ...bucket.fits].find((x) => x.blocked)?.gateLabel;
  if (blockedGate) out.push(gateEvidence(blockedGate));
  for (const p of bucket.pains.slice(0, 3)) out.push(painEvidence(p));
  for (const f of bucket.fits.slice(0, 3)) out.push(fitEvidence(f));
  return out;
}

function buildOffer(
  id: string,
  tier: OfferTier,
  def: {
    name: string;
    price: PriceInfo | null;
    terms: OfferTerms;
    blurb: string;
    postcardLine: (priceLabel: string) => string;
    linkPath: string;
    siteCareLabel?: string | null;
  },
  bucket: EvidenceBucket,
  scoreOverride?: number,
): ResolvedOffer {
  const price = def.price;
  const priceLabel = price?.label ?? 'Talk to us';
  const blockedReason = bucket.blocked
    ? bucket.blockedReason
    : !price
      ? 'pricing_unavailable'
      : bucket.blockedReason;
  const eligible = !bucket.blocked && !blockedReason && !!price;
  return {
    id,
    tier,
    name: def.name,
    priceLabel,
    terms: def.terms,
    blurb: def.blurb,
    postcardLine: def.postcardLine(priceLabel),
    linkPath: def.linkPath,
    siteCareLabel: def.siteCareLabel ?? null,
    eligible,
    excluded: false,
    blockedReason: eligible ? null : blockedReason,
    score: scoreOverride ?? evidenceScore(bucket.pains, bucket.fits),
    evidence: bucketEvidence(bucket),
  };
}

function tierStatus(tier: OfferTier, offers: ResolvedOffer[]): OfferTierStatus {
  if (tier === 1 && offers.some((o) => o.blockedReason === 'already_claimed')) return 'satisfied';
  if (offers.some((o) => o.eligible)) return 'eligible';
  if (
    offers.some(
      (o) => o.blockedReason === 'open_verification_gate' || o.blockedReason === 'pricing_unavailable',
    )
  ) {
    return 'blocked';
  }
  return 'not_evidenced';
}

function defaultOrder(offers: ResolvedOffer[]): ResolvedOffer[] {
  return [...offers].sort((a, b) => a.tier - b.tier || b.score - a.score || a.name.localeCompare(b.name));
}

export interface ResolveOfferContext {
  campaign?: {
    gbp_claimed?: boolean | null;
    customer_id?: string | null;
    offer_ladder?: any;
    /** Prospect's classified ownership (mkt_prospect_queue.business_snapshot)
     *  — 'franchise'/'national_franchise'/'national_chain'/'chain'/... — the
     *  multi-location signal for the org offers (spec §3b-G4). */
    ownership_type?: string | null;
  } | null;
  spine?: any | null;
  catalogRows?: CatalogRow[];
}

export function resolveOfferLadderFromContext(ctx: ResolveOfferContext): OfferLadder {
  const spine = ctx.spine ?? null;
  const signals = extractSignals(spine);
  const catalogRows = ctx.catalogRows ?? [];
  const campaign = ctx.campaign ?? null;

  // ── Tier 1: Claim (Get Found, free) ──────────────────────────────────
  const alreadyClaimed = campaign?.gbp_claimed === true || !!campaign?.customer_id;
  const claimOffer = buildOffer(
    'get_found_claim',
    1,
    {
      name: 'Get Found',
      price: { cents: 0, label: 'Free' },
      terms: 'free',
      blurb: 'Claim your free listing — 5 product slots on the map, your own web address, hours, and contact info. No card required.',
      postcardLine: () => 'Claim your free listing — no card required.',
      linkPath: '/directory',
    },
    {
      pains: [],
      fits: [],
      blocked: alreadyClaimed,
      blockedReason: alreadyClaimed ? 'already_claimed' : null,
    },
  );
  if (alreadyClaimed) {
    claimOffer.evidence = [{ kind: 'campaign', ref: 'gbp_claimed', label: 'Already claimed' }];
    claimOffer.blockedReason = 'already_claimed';
  } else {
    claimOffer.evidence = [
      { kind: 'campaign', ref: 'gbp_claimed', label: 'Claim not confirmed in the campaign record' },
    ];
  }

  // ── Tier 2: Website (Get Established) ────────────────────────────────
  const websitePains = signals.pains.filter((p) => p.domain === 'website');
  const websiteFits = signals.fits.filter(
    (f) => f.capability === 'hosted_storefront' || f.capability === 'custom_domain',
  );
  const websiteBucket = buildBucket(websitePains, websiteFits);
  const establishedBase = catalogPrice(catalogRows, 'established_storefront');
  const siteCare = catalogPrice(catalogRows, 'established_storefront_annual');
  const establishedOffer = buildOffer(
    'get_established',
    2,
    {
      name: 'Get Established',
      price: establishedBase,
      terms: 'one_time',
      blurb: ESTABLISHED_BLURB,
      postcardLine: (price) => `No website yet? Get Established — a designed website, ${price}, no subscription.`,
      linkPath: '/features/website',
      siteCareLabel: siteCare?.label ?? null,
    },
    websiteBucket,
  );

  // ── Tier 3: Most painful evidence-backed ─────────────────────────────
  const byDomain = (domains: string[]) => signals.pains.filter((p) => domains.includes(p.domain));
  const byCap = (caps: string[]) => signals.fits.filter((f) => caps.includes(f.capability));

  const managedPlusPrice = catalogPrice(catalogRows, 'managed_plus');
  const managedBucket = buildBucket(
    byDomain(['review', 'hours', 'nap', 'attributes']),
    byCap(['review_response']),
  );
  const managedPlusOffer = buildOffer(
    'managed_plus',
    3,
    {
      name: 'Managed+',
      price: managedPlusPrice,
      terms: 'monthly',
      blurb: 'We monitor your reviews, keep your hours current, and refresh your catalog — done for you.',
      postcardLine: (price) => `Reviews or hours out of date? Managed+ handles them — ${price}.`,
      linkPath: '/features/reputation',
    },
    managedBucket,
  );

  const nearbyPrice = tierMonthly('discovery');
  const nearbyBucket = buildBucket(byDomain(['catalog']), byCap(['product_catalog']));
  const nearbyOffer = buildOffer(
    'get_nearby',
    3,
    {
      name: 'Get Nearby',
      price: nearbyPrice,
      terms: 'monthly',
      blurb: 'Your products on Google Search, Shopping, and Maps — up to 75 product slots.',
      postcardLine: (price) => `Shoppers can't see what you carry? Get Nearby puts up to 75 products on Google — ${price}.`,
      linkPath: '/features/catalog',
    },
    nearbyBucket,
  );

  const launchPackPrice = catalogPrice(catalogRows, 'launch_pack');
  const launchBucket = buildBucket(
    byDomain(['directory']),
    byCap(['directory_listing', 'claim_service']),
  );
  const launchPackOffer = buildOffer(
    'launch_pack',
    3,
    {
      name: 'Launch Pack',
      price: launchPackPrice,
      terms: 'one_time',
      blurb: 'We claim your profiles, sync your catalog, and configure your storefront — you approve, we execute.',
      postcardLine: (price) => `Want it set up for you? Launch Pack does the claiming, syncing, and setup — ${price}.`,
      linkPath: '/features',
    },
    launchBucket,
  );

  const depositsPrice = tierMonthly('deposits');
  const depositsBucket = buildBucket([], byCap(['deposit_and_full_payment']));
  const depositsOffer = buildOffer(
    'get_deposits',
    3,
    {
      name: 'Get Deposits',
      price: depositsPrice,
      terms: 'monthly',
      blurb: 'Take deposits online — shoppers reserve now and pay the rest at pickup.',
      postcardLine: (price) => `Take deposits online — reserve now, pay at pickup. Get Deposits ${price}.`,
      linkPath: '/features/deposits',
    },
    depositsBucket,
  );

  const salesPrice = tierMonthly('omnichannel');
  const salesBucket = buildBucket([], byCap(['bopis']));
  const salesOffer = buildOffer(
    'get_sales',
    3,
    {
      name: 'Get Sales',
      price: salesPrice,
      terms: 'monthly',
      blurb: 'Deposits, full payments, QR ordering, and pickup at your counter.',
      postcardLine: (price) => `Sell online and at your counter — Get Sales ${price}.`,
      linkPath: '/features/commerce',
    },
    salesBucket,
  );

  // ── Tier 4: Growth ────────────────────────────────────────────────────
  const catalogBucket = buildBucket(byDomain(['catalog']), byCap(['product_catalog']));
  const seenBucket = buildBucket(
    [...websitePains, ...catalogBucket.pains],
    [...websiteFits, ...catalogBucket.fits],
  );
  const seenHasBoth = websiteBucket.pains.length + websiteBucket.fits.length > 0 &&
    catalogBucket.pains.length + catalogBucket.fits.length > 0;
  const seenOffer = buildOffer(
    'get_seen',
    4,
    {
      name: 'Get Seen',
      price: tierMonthly('storefront'),
      terms: 'monthly',
      blurb: 'A designed storefront with your products, gallery, hours, and your VisibleShelf address.',
      postcardLine: (price) => `Add a designed storefront — Get Seen ${price}.`,
      linkPath: '/features/storefront',
    },
    seenHasBoth
      ? seenBucket
      : { pains: seenBucket.pains, fits: seenBucket.fits, blocked: false, blockedReason: 'needs_website_and_catalog' },
  );
  if (!seenHasBoth) seenOffer.blockedReason = 'needs_website_and_catalog';

  const confirmedDomains = new Set(
    signals.pains.filter((p) => !p.blocked).map((p) => p.domain).filter((d) => d !== 'other'),
  );
  const scaleBucket = buildBucket(
    signals.pains.filter((p) => !p.blocked).slice(0, 4),
    [],
  );
  const scaleOffer = buildOffer(
    'get_scale',
    4,
    {
      name: 'Get Scale',
      price: tierMonthly('professional'),
      terms: 'monthly',
      blurb: 'Every tool, all included — your own domain, Google review management, social posting, and full design flexibility.',
      postcardLine: (price) => `Every tool, all included — Get Scale ${price}.`,
      linkPath: '/features',
    },
    confirmedDomains.size >= 2
      ? scaleBucket
      : { pains: scaleBucket.pains, fits: [], blocked: false, blockedReason: 'needs_multiple_confirmed_gaps' },
  );
  if (confirmedDomains.size < 2) scaleOffer.blockedReason = 'needs_multiple_confirmed_gaps';

  // ── Org offers (G4): the multi-location signal is the prospect's
  // classified ownership_type from the queue snapshot. 'franchise' /
  // 'national_franchise' → Get Franchised (licensing umbrella); 'chain' /
  // 'national_chain' → the Get Chain metals (family card — the rung is
  // picked by headcount in the conversation, not by evidence we don't have).
  const ownershipType = (campaign?.ownership_type ?? '').toLowerCase();
  const isFranchiseSignal = ownershipType === 'franchise' || ownershipType === 'national_franchise';
  const isChainSignal = ownershipType === 'chain' || ownershipType === 'national_chain' ||
    ownershipType === 'regional_chain' || ownershipType === 'multi_location';

  const chainOffer = buildOffer(
    'get_chain',
    4,
    {
      name: 'Get Chain',
      price: { cents: 0, label: 'Per-location pricing' },
      terms: 'scoped',
      blurb: 'Every location under one roof — one dashboard, one setup. Change once, every store inherits it. Three rungs: Bronze, Silver, Gold.',
      postcardLine: () => 'Multiple locations? Per-location pricing — talk to us.',
      linkPath: '/features/multi-location',
    },
    { pains: [], fits: [], blocked: !isChainSignal, blockedReason: isChainSignal ? null : 'no_multi_location_signal' },
  );
  if (isChainSignal) {
    chainOffer.evidence = [{ kind: 'campaign', ref: 'ownership_type', label: `Multi-location signal: ${ownershipType}` }];
    chainOffer.blockedReason = null;
  } else {
    chainOffer.blockedReason = 'no_multi_location_signal';
    chainOffer.eligible = false;
  }

  const franchisedOffer = buildOffer(
    'get_franchised',
    4,
    {
      name: 'Get Franchised',
      price: { cents: 0, label: 'Per-location pricing' },
      terms: 'scoped',
      blurb: 'Your brand, licensed locations — push your brand book to every operator, white-label the portal, co-market together. Scopes on the same Bronze/Silver/Gold levers as Get Chain.',
      postcardLine: () => 'Franchise operators? Per-location pricing — talk to us.',
      linkPath: '/features/multi-location',
    },
    { pains: [], fits: [], blocked: !isFranchiseSignal, blockedReason: isFranchiseSignal ? null : 'no_multi_location_signal' },
  );
  if (isFranchiseSignal) {
    franchisedOffer.evidence = [{ kind: 'campaign', ref: 'ownership_type', label: `Franchise signal: ${ownershipType}` }];
    franchisedOffer.blockedReason = null;
  } else {
    franchisedOffer.blockedReason = 'no_multi_location_signal';
    franchisedOffer.eligible = false;
  }

  const tierOffers: Record<OfferTier, ResolvedOffer[]> = {
    1: [claimOffer],
    2: [establishedOffer],
    3: [managedPlusOffer, nearbyOffer, launchPackOffer, depositsOffer, salesOffer],
    4: [seenOffer, scaleOffer, chainOffer, franchisedOffer],
  };
  // Within a tier: eligible first, highest score first, stable name order.
  for (const tier of [1, 2, 3, 4] as OfferTier[]) {
    tierOffers[tier].sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        b.score - a.score ||
        a.name.localeCompare(b.name),
    );
  }

  const allOffers = [...tierOffers[1], ...tierOffers[2], ...tierOffers[3], ...tierOffers[4]];
  const pref = (campaign?.offer_ladder ?? null) as OfferLadderPreference | null;
  const excludedIds = Array.isArray(pref?.excluded)
    ? pref!.excluded.filter((x): x is string => typeof x === 'string')
    : [];
  for (const o of allOffers) o.excluded = excludedIds.includes(o.id);
  const savedPriority =
    Array.isArray(pref?.priority) && pref!.priority.length > 0
      ? pref!.priority.filter((x): x is string => typeof x === 'string')
      : null;

  const eligible = allOffers.filter((o) => o.eligible && !o.excluded);
  const defaultRanked = defaultOrder(eligible);
  const effective: string[] = [];
  if (savedPriority) {
    for (const id of savedPriority) {
      if (effective.includes(id)) continue;
      if (defaultRanked.some((o) => o.id === id)) effective.push(id);
    }
  }
  for (const o of defaultRanked) {
    if (!effective.includes(o.id)) effective.push(o.id);
  }

  const tiers: OfferTierRow[] = ([1, 2, 3, 4] as OfferTier[]).map((tier) => ({
    tier,
    label: TIER_LABELS[tier],
    status: tierStatus(tier, tierOffers[tier]),
    offers: tierOffers[tier],
  }));

  return {
    tiers,
    offers: allOffers,
    recommendedOfferId: effective[0] ?? null,
    effectivePriority: effective,
    savedPriority,
    excluded: excludedIds,
    generatedAt: new Date().toISOString(),
  };
}

export async function loadCatalogRows(): Promise<CatalogRow[]> {
  try {
    const rows = await prisma.bsaas_catalog.findMany({
      where: {
        feature_key: {
          in: [
            'established_storefront',
            'established_storefront_annual',
            'managed_plus',
            'launch_pack',
          ],
        },
      },
      select: {
        feature_key: true,
        price_cents: true,
        billing_cycle: true,
        is_active: true,
        is_private: true,
      },
    });
    return (rows ?? []) as CatalogRow[];
  } catch (err) {
    logger.warn('Offer registry catalog read failed', undefined, {
      error: (err as Error).message,
    });
    return [];
  }
}

export async function loadOfferCampaign(campaignId: string): Promise<ResolveOfferContext['campaign']> {
  try {
    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { gbp_claimed: true, customer_id: true, offer_ladder: true },
    });
    if (!campaign) return null;

    // Multi-location signal (G4): the prospect's ownership classification,
    // carried in the queue row's business_snapshot. Its own fault boundary —
    // a failed signal read degrades to "no signal", it must not lose the
    // campaign's offer_ladder (exclusions live there).
    let ownershipType: string | null = null;
    try {
      const prospect = await prisma.mkt_prospect_queue.findFirst({
        where: { processed_campaign_id: campaignId },
        select: { business_snapshot: true },
      });
      ownershipType = (prospect?.business_snapshot as any)?.ownership_type ?? null;
    } catch (err) {
      logger.warn('Offer registry ownership signal read failed', undefined, {
        campaignId,
        error: (err as Error).message,
      });
    }

    return { ...campaign, ownership_type: ownershipType } as ResolveOfferContext['campaign'];
  } catch (err) {
    logger.warn('Offer registry campaign read failed', undefined, {
      campaignId,
      error: (err as Error).message,
    });
    return null;
  }
}

export async function resolveOfferLadder(
  campaignId: string,
  archetype?: string | null,
): Promise<OfferLadder> {
  const [pack, campaign, catalogRows] = await Promise.all([
    loadBriefSpine(prisma, campaignId).catch(() => null),
    loadOfferCampaign(campaignId),
    loadCatalogRows(),
  ]);
  const spine = pack?.spine ? applyArchetypeOverlay(pack.spine, archetype ?? null) : null;
  return resolveOfferLadderFromContext({ campaign, spine, catalogRows });
}

/** The offers the postcard/packet should carry, in effective priority order. */
export function effectiveOffers(ladder: OfferLadder): ResolvedOffer[] {
  const byId = new Map(ladder.offers.map((o) => [o.id, o]));
  return ladder.effectivePriority
    .map((id) => byId.get(id))
    .filter((o): o is ResolvedOffer => !!o);
}

export function toPacketOffer(o: ResolvedOffer): PacketOffer {
  return {
    id: o.id,
    tier: o.tier,
    name: o.name,
    priceLabel: o.priceLabel,
    terms: o.terms,
    blurb: o.blurb,
    postcardLine: o.postcardLine,
    linkPath: o.linkPath,
    siteCareLabel: o.siteCareLabel ?? null,
  };
}

/** Audit-confirmed website need (kept for callers/tests). */
export function needsWebsite(spine: any): boolean {
  if (!spine) return false;
  const signals = extractSignals(spine);
  return (
    signals.pains.some((p) => p.domain === 'website' && !p.blocked) ||
    signals.fits.some(
      (f) =>
        (f.capability === 'hosted_storefront' || f.capability === 'custom_domain') && !f.blocked,
    )
  );
}
