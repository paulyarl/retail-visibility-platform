/**
 * partner-vocabulary.ts — the Partner Voice Guide hard filter
 * (AGENCY_ENGAGEMENT_SPEC §AI "Vocabulary Lock" + quality gates).
 *
 * Post-generation check applied by PartnerAgentService before output is
 * queued for review or returned. Two classes:
 *  - AGENCY_BANNED_TERMS: platform-engineering vocabulary that must never
 *    reach partner-facing surfaces ("tenant", "provisioning", ...)
 *  - GENERIC_SAASS_TELLS: the §16.2 generic-SaaS adjectives (the same tells
 *    as apps/web/src/lib/copy/banned-phrases.ts — duplicated server-side
 *    because the web lib isn't importable from the API)
 */

export const AGENCY_BANNED_TERMS: readonly string[] = [
  'tenant',
  'tenants',
  'provisioning',
  'provision a',
  'empower',
  'empowered',
  'ecosystem',
  'unlock',
  'unlocks',
  'unlocked',
];

export const GENERIC_SAAS_TELLS: readonly string[] = [
  'seamless',
  'seamlessly',
  'leverage',
  'leveraged',
  'synergy',
  'robust',
  'cutting-edge',
  'state-of-the-art',
  'world-class',
  'best-in-class',
  'industry-leading',
  'next-level',
  'game-changer',
  'game-changing',
  'revolutionary',
  'supercharge',
  'supercharged',
];

const ALL = [...AGENCY_BANNED_TERMS, ...GENERIC_SAAS_TELLS];

/** Case-insensitive whole-word scan — returns the offending terms found. */
export function vocabularyViolations(text: string): string[] {
  const lower = text.toLowerCase();
  return ALL.filter((term) => {
    const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    return re.test(lower);
  });
}
