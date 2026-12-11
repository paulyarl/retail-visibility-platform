/**
 * §16.2 banned phrases — generic-SaaS vocabulary forbidden in merchant-facing
 * marketing copy (merchant-communication pivot, D7 hybrid copy governance).
 *
 * The rule: copy sells the merchant's own evidence ("your counter", "the
 * products on your shelves"), not platform adjectives. These words are the
 * tells of copy written about the product instead of for the merchant.
 *
 * Enforced by `banned-phrases.test.ts` over the marketing-surface scope.
 * Copy tooling and Phase-2 components may import BANNED_PHRASES for
 * authoring-time checks.
 */

export const BANNED_PHRASES: readonly string[] = [
  'seamless',
  'seamlessly',
  'leverage',
  'leveraged',
  'leveraging',
  'synergy',
  'robust',
  'empower',
  'empowered',
  'empowering',
  'supercharge',
  'supercharged',
  'cutting-edge',
  'state-of-the-art',
  'world-class',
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
];

/** Word-boundary, case-insensitive matcher over BANNED_PHRASES. */
export const BANNED_PHRASE_PATTERN: RegExp = new RegExp(
  `\\b(${BANNED_PHRASES.map((p) => p.replace(/-/g, '[-\\s]?')).join('|')})\\b`,
  'i',
);
