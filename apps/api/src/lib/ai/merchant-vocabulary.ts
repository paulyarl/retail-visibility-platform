/**
 * merchant-vocabulary.ts — the Merchant Voice Guide hard filter for
 * AI-generated merchant-facing copy (MERCHANT_VOICE_GUIDE.md §4 + §11.5).
 *
 * Mirrors the web banned-phrase list (`apps/web/src/lib/copy/banned-phrases.ts`,
 * duplicated server-side because the web lib isn't importable from the API)
 * and adds the merchant-vocabulary words that collide with code identifiers on
 * the web side but are safe to reject in generated copy.
 */

export const MERCHANT_BANNED_PHRASES: readonly string[] = [
  // §16.2 generic-SaaS tells
  'seamless',
  'seamlessly',
  'leverage',
  'leveraged',
  'leveraging',
  'synergy',
  'robust',
  'powerful',
  'comprehensive',
  'elevate',
  'elevated',
  'empower',
  'empowered',
  'empowering',
  'supercharge',
  'supercharged',
  'cutting-edge',
  'state-of-the-art',
  'world-class',
  'best-in-class',
  'industry-leading',
  'next-level',
  'game-changer',
  'game-changing',
  'revolutionary',
  'revolutionize',
  'revolutionized',
  'unlock',
  'unlocks',
  'unlocked',
  'unlocking',
  'next-generation',
  'next-gen',
  'ecosystem',
  'headless',
  'composable',
  'api-first',
  'provisioning',
  'onboarding',
  'digital presence',
  'online visibility',
  'excited to announce',
  // Merchant vocabulary rules (§4) — safe to reject in generated copy
  'tier',
  'tiers',
  'rung',
  'rungs',
  'ladder',
  'tenant',
  'tenants',
  'instance',
  'solution',
  'solutions',
  'platform',
  'platforms',
  'omnichannel',
  'pos',
  'gbp',
  'business profile',
  'visibility gap',
];

const PATTERN = new RegExp(
  `\\b(${MERCHANT_BANNED_PHRASES.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[-\\s]?')).join('|')})\\b`,
  'i',
);

const ALL_PATTERNS = MERCHANT_BANNED_PHRASES.map(
  (p) =>
    new RegExp(
      `\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[-\\s]?')}\\b`,
      'i',
    ),
);

/** Returns the banned terms found in `text` (empty array = compliant). */
export function merchantVoiceViolations(text: string): string[] {
  return MERCHANT_BANNED_PHRASES.filter((_, i) => ALL_PATTERNS[i].test(text));
}

export function hasMerchantVoiceViolation(text: string): boolean {
  return PATTERN.test(text);
}

/**
 * Conservative render-time cleanup for legacy engagement-brief lines that
 * were generated before the brief prompt carried merchant-voice rules. New
 * briefs should already be clean — this only stops stored operator-voice
 * jargon from printing verbatim in a mailed packet.
 */
const CLEANUP_RULES: Array<[RegExp, string]> = [
  [/\bactivates the domain the GBP already links to\b/gi, 'gives the domain your Google listing already links to a real page'],
  [/\bcategory-driven home the GBP lacks\b/gi, 'category on Google that your Google listing lacks'],
  [/\bthe one owned destination customers have\b/gi, 'the only page you control'],
  [/\bhas no HTTPS and returns no content\b/gi, "doesn't load"],
  [/\breturns no content\b/gi, "doesn't load"],
  [/\bserves no content\b/gi, "doesn't load"],
  [/\bacross a (\d+)-review base\b/gi, 'across $1 reviews'],
  [/\breview base\b/gi, 'reviews'],
  [/\bresponse operations\b/gi, 'review replies'],
  [/\bdeliverable\b/gi, 'next step'],
  [/\bobserved on the profile\b/gi, 'on your Google listing'],
  [/\bGoogle profile\b/gi, 'Google listing'],
  [/\bon the profile\b/gi, 'on your Google listing'],
  [/\bthe profile\b/gi, 'your Google listing'],
  [/\bClaim status is unverified\b/g, "We couldn't confirm who manages the listing"],
  [/\bbrowsable surface\b/gi, 'online listing'],
  [/\bnarrative home\b/gi, 'place to tell that story'],
  [/\battributes\b/gi, 'details'],
  [/\bseeded directory listing\b/gi, 'free directory listing'],
  [/\bcategory-driven home\b/gi, 'category on Google'],
  [/\bowned destination\b/gi, 'page you control'],
  [/\bGBP\b/g, 'Google listing'],
  [/\bHTTPS\b/g, 'a working website'],
];

export function merchantVoiceCleanup(text: string): string {
  let out = text;
  for (const [pattern, replacement] of CLEANUP_RULES) out = out.replace(pattern, replacement);
  return out;
}
