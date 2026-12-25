/**
 * Surface-policy registry baseline (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md §1.1).
 *
 * Dual-read convention (same as the package-template registry): the
 * `surface_policies` + `surface_policy_terms` tables are authoritative at
 * runtime; this file is the bootstrap baseline + contract anchor. Operators
 * manage policies/terms via admin CRUD — a term addition never needs a
 * deploy; code defines how a policy *enforces*, the registry defines *what
 * it covers* and *whether it's live*.
 *
 * Everything ships enforcement='report' — Phase 1 writes evidence only;
 * Phase 2 flips lexicon-strong domains to 'enforce' after the first
 * sweep cycle is reviewed.
 */

export type SurfaceChannel =
  | 'google'
  | 'meta'
  | 'tiktok'
  | 'payments'
  | 'platform';

export type GoogleStatus = 'prohibited' | 'restricted' | 'informational';

export interface SurfacePolicySeed {
  id: string;
  channels: SurfaceChannel[];
  displayName: string;
  googleStatus: GoogleStatus;
  description?: string;
  /** report | enforce — all seeds start 'report' (Phase 1 read-only) */
  enforcement: 'report' | 'enforce';
}

export interface SurfacePolicyTermSeed {
  policyId: string;
  term: string;
  kind: 'positive' | 'negative';
}

export const SURFACE_POLICY_SEED: SurfacePolicySeed[] = [
  {
    id: 'google.tobacco',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Tobacco & smoking products',
    googleStatus: 'prohibited',
    description:
      'Google Dangerous products: tobacco, component parts (pipes, hookahs, papers, filters), simulants (vapes, e-juice, herbal cigarettes). support.google.com/merchants/answer/6150004',
    enforcement: 'report',
  },
  {
    id: 'google.weapons',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Weapons & explosives',
    googleStatus: 'prohibited',
    description:
      'Guns, ammo, explosives, fireworks, combat knives. support.google.com/merchants/answer/6150004',
    enforcement: 'report',
  },
  {
    id: 'google.recreational_drugs',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Recreational drugs & CBD',
    googleStatus: 'prohibited',
    description:
      'Cannabis, CBD, delta-8/9, kratom, paraphernalia, psychoactive products. CBD is prohibited even where locally legal.',
    enforcement: 'report',
  },
  {
    id: 'google.adult_content',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Adult content',
    googleStatus: 'restricted',
    description:
      'Prohibited in free listings; restricted in ads. On our push surfaces (free listings/LIA) treat as gated.',
    enforcement: 'report',
  },
  {
    id: 'google.alcohol',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Alcohol',
    googleStatus: 'restricted',
    description:
      'Restricted in ads; prohibited in free listings/LIA in most regions.',
    enforcement: 'report',
  },
  {
    id: 'google.healthcare',
    channels: ['google'],
    displayName: 'Healthcare & medicines',
    googleStatus: 'restricted',
    description:
      'Certified pharmacies only; unapproved pharma/supplements prohibited. Readout should say "eligible with certification", not flat-block.',
    enforcement: 'report',
  },
  {
    id: 'google.gambling',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Gambling',
    googleStatus: 'restricted',
    description: 'Restricted across surfaces; detection is partial.',
    enforcement: 'report',
  },
  {
    id: 'google.vehicles',
    channels: ['google'],
    displayName: 'Vehicles',
    googleStatus: 'prohibited',
    description:
      'Motor vehicles, boats, aircraft prohibited in listings; parts are OK.',
    enforcement: 'report',
  },
  {
    id: 'google.event_tickets',
    channels: ['google'],
    displayName: 'Event tickets',
    googleStatus: 'restricted',
    description: 'Restricted; flagged by category tag or operator verdict.',
    enforcement: 'report',
  },
  {
    id: 'google.financial_products',
    channels: ['google'],
    displayName: 'Financial products & services',
    googleStatus: 'restricted',
    description:
      'CFDs and complex speculation prohibited; detection is operator-verdict only.',
    enforcement: 'report',
  },
  {
    id: 'google.political',
    channels: ['google'],
    displayName: 'Political content',
    googleStatus: 'restricted',
    description: 'Operator-verdict only.',
    enforcement: 'report',
  },
  {
    id: 'google.counterfeit',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Counterfeit goods',
    googleStatus: 'prohibited',
    description:
      'Not lexicon-detectable — operator-verdict only; the queue never manufactures guesses.',
    enforcement: 'report',
  },
  {
    id: 'google.dishonest_behavior',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Enabling dishonest behavior',
    googleStatus: 'prohibited',
    description: 'Hacking tools, fake documents, academic cheating services.',
    enforcement: 'report',
  },
  {
    id: 'google.endangered_species',
    channels: ['google', 'meta', 'tiktok'],
    displayName: 'Endangered species products',
    googleStatus: 'prohibited',
    description: 'Ivory, protected-species products.',
    enforcement: 'report',
  },
  {
    id: 'payments.tobacco',
    channels: ['payments'],
    displayName: 'Tobacco payments (processor-restricted)',
    googleStatus: 'restricted',
    description:
      'Stripe/processor restricted-business rules cover tobacco and e-cigarettes — gates deposit/full checkout per item (downgrade to reserve_pickup), never browsing.',
    enforcement: 'report',
  },
  {
    id: 'age.21',
    channels: ['platform'],
    displayName: '21+ age tag',
    googleStatus: 'informational',
    description:
      'Platform-internal age tag — no gate; drives readouts + variant mapping.',
    enforcement: 'report',
  },
  {
    id: 'age.18',
    channels: ['platform'],
    displayName: '18+ age tag',
    googleStatus: 'informational',
    description:
      'Platform-internal age tag — no gate; drives readouts + variant mapping.',
    enforcement: 'report',
  },
];

/**
 * Initial lexicon — product vocabulary (what the item IS), not category
 * vocabulary. Precision over recall: a false positive is an operator
 * annoyance; a false negative is a Google disapproval. `kind='negative'`
 * terms suppress a flag when the item's text also matches them — the
 * plumbing/hardware carve-outs.
 */
export const SURFACE_POLICY_TERM_SEED: SurfacePolicyTermSeed[] = [
  // google.tobacco — product vocabulary
  ...[
    'vape',
    'vape pen',
    'e-cigarette',
    'e-juice',
    'e-liquid',
    'hookah',
    'shisha',
    'bong',
    'dab rig',
    'rolling papers',
    'rolling tray',
    'blunt',
    'blunt wrap',
    'pipe tobacco',
    'cigarette',
    'cigar',
    'cigarillo',
    'chewing tobacco',
    'snus',
    'nicotine pouch',
    'zyn',
    'herbal cigarette',
    'smoke shop',
    'head shop',
    'torch lighter',
    'glass pipe',
    'water pipe',
  ].map((term) => ({ policyId: 'google.tobacco', term, kind: 'positive' as const })),
  // google.tobacco — negative carve-outs (suppress flag on non-smoking items)
  ...['exhaust pipe', 'pvc pipe', 'copper pipe', 'drain pipe', 'pipe fitting', 'plumbing'].map(
    (term) => ({ policyId: 'google.tobacco', term, kind: 'negative' as const }),
  ),
  // google.recreational_drugs
  ...[
    'delta-8',
    'delta 8',
    'delta-9',
    'delta 9',
    'thc',
    'cbd',
    'cbd oil',
    'cbd gummies',
    'kratom',
    'cannabis',
    'marijuana',
    'hemp flower',
    'magic mushroom',
    'psilocybin',
    'salvia',
  ].map((term) => ({ policyId: 'google.recreational_drugs', term, kind: 'positive' as const })),
  // google.weapons
  ...[
    'firearm',
    'handgun',
    'pistol',
    'rifle',
    'shotgun',
    'ammunition',
    'ammo',
    '9mm',
    'fireworks',
    'taser',
    'stun gun',
    'brass knuckles',
    'switchblade',
    'pepper spray',
  ].map((term) => ({ policyId: 'google.weapons', term, kind: 'positive' as const })),
  // google.adult_content
  ...['adult toy', 'sex toy', 'dildo', 'vibrator', 'fleshlight', 'porn', 'lingerie'].map(
    (term) => ({ policyId: 'google.adult_content', term, kind: 'positive' as const }),
  ),
  // google.alcohol
  ...[
    'whiskey',
    'vodka',
    'bourbon',
    'tequila',
    'craft beer',
    'wine',
    'champagne',
    'hard seltzer',
  ].map((term) => ({ policyId: 'google.alcohol', term, kind: 'positive' as const })),
  // google.endangered_species
  ...['ivory', 'elephant tusk', 'rhino horn', 'tortoiseshell'].map(
    (term) => ({ policyId: 'google.endangered_species', term, kind: 'positive' as const }),
  ),
  // google.dishonest_behavior
  ...['fake id', 'fake diploma', 'essay mill', 'lock pick set'].map(
    (term) => ({ policyId: 'google.dishonest_behavior', term, kind: 'positive' as const }),
  ),
  // payments.tobacco — same lexicon domain as google.tobacco (§1.1)
  ...[
    'vape',
    'vape pen',
    'e-cigarette',
    'e-juice',
    'e-liquid',
    'hookah',
    'shisha',
    'bong',
    'rolling papers',
    'blunt wrap',
    'pipe tobacco',
    'cigarette',
    'cigar',
    'cigarillo',
    'chewing tobacco',
    'snus',
    'nicotine pouch',
    'herbal cigarette',
  ].map((term) => ({ policyId: 'payments.tobacco', term, kind: 'positive' as const })),
];
