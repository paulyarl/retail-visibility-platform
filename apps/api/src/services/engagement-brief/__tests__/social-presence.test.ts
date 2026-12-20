/**
 * Social presence — dominant social surface vs audit coverage.
 *
 * Pinned behavior:
 *   - dominant social = argmax over the canonical social keys, gated by
 *     MIN_DOMINANT_SOCIAL_WEIGHT (the τ_gap floor philosophy — a platform
 *     below the floor is not a signal surface for the category)
 *   - coverage states: verified (rendered:true) / attempted_unverifiable
 *     (entry exists, didn't render) / not_attempted (explicit skip or no
 *     entry) / no_dominant_social (no weight clears the floor)
 *   - uncaught dominant social → a verification_gate (operator for
 *     not_attempted, owner for login_wall, public_source otherwise) +
 *     a do_not_claim guardrail — never a pain: "not looked" must not read
 *     as "not there"
 *   - the assembler fold emits the same gate/guardrail deterministically;
 *     verified or unmeasured coverage emits nothing
 *   - the resolver is non-fatal: missing campaign/category → null
 */

import { describe, it, expect, vi } from 'vitest';
import {
  buildSocialPresenceGate,
  classifySocialPresence,
  MIN_DOMINANT_SOCIAL_WEIGHT,
  resolveSocialPresenceForCampaign,
  SOCIAL_PRESENCE_CLASSIFIER_VERSION,
  socialPresenceGuardrail,
} from '../social-presence';
import { assembleEngagementBrief } from '../brief-assembler';
import type { ResolvedSignalWeight } from '../../intelligence/IntelligenceProfileService';

// ─── Fixtures ───────────────────────────────────────────────────────────

const weight = (
  platform: string,
  w: number,
  extra: Partial<ResolvedSignalWeight> = {},
): ResolvedSignalWeight => ({
  platform,
  weight: w,
  basis: `${platform} prevalence x depth`,
  confidence: 0.9,
  observations: 40,
  scope: 'national',
  profileId: 'prof_1',
  profileVersion: 3,
  divergence: null,
  precedenceViaConfidence: false,
  ...extra,
});

const resolvedMap = (...weights: ResolvedSignalWeight[]) =>
  new Map(weights.map((w) => [w.platform, w]));

const auditWithChannels = (channels: any[]) => ({ channels_scanned: channels });

// ─── Classifier ─────────────────────────────────────────────────────────

describe('classifySocialPresence — dominant social pick', () => {
  it('names the argmax social platform when it clears the floor', () => {
    const sp = classifySocialPresence(
      auditWithChannels([]),
      resolvedMap(
        weight('google', 0.95), // not social — never the pick
        weight('instagram', 0.72),
        weight('facebook', 0.8),
        weight('yelp', 0.2),
      ),
    );
    expect(sp.dominant_social?.platform).toBe('facebook');
    expect(sp.dominant_social?.weight).toBe(0.8);
    expect(sp.dominant_social?.display).toBe('Facebook');
    expect(sp.classifier_version).toBe(SOCIAL_PRESENCE_CLASSIFIER_VERSION);
    expect(sp.coverage).toBe('not_attempted'); // no facebook channel entry
  });

  it('refuses to name a dominant social below the floor', () => {
    const sp = classifySocialPresence(
      auditWithChannels([]),
      resolvedMap(weight('instagram', MIN_DOMINANT_SOCIAL_WEIGHT - 0.01)),
    );
    expect(sp.dominant_social).toBeNull();
    expect(sp.coverage).toBe('no_dominant_social');
    expect(sp.social_weights).toHaveLength(1); // reported, just not dominant
  });

  it('no weights at all → no_dominant_social', () => {
    const sp = classifySocialPresence(auditWithChannels([]), undefined);
    expect(sp.dominant_social).toBeNull();
    expect(sp.coverage).toBe('no_dominant_social');
  });
});

describe('classifySocialPresence — coverage', () => {
  const weights = () => resolvedMap(weight('instagram', 0.7), weight('facebook', 0.6));

  it('verified when the dominant channel rendered', () => {
    const sp = classifySocialPresence(
      auditWithChannels([
        { channel: 'instagram', rendered: true, last_activity: '2026-12-10', notable_activity: ['9k followers'] },
      ]),
      weights(),
    );
    expect(sp.coverage).toBe('verified');
    expect(sp.channels[0].channel).toBe('instagram');
    expect(sp.channels[0].notable_activity).toEqual(['9k followers']);
    expect(sp.channels[0].source_fragment).toBe('channels_scanned[0]');
  });

  it('not_attempted for an explicit skip and for no entry at all', () => {
    const skipped = classifySocialPresence(
      auditWithChannels([{ channel: 'instagram', rendered: false, access_barrier: 'not_attempted' }]),
      weights(),
    );
    expect(skipped.coverage).toBe('not_attempted');

    const absent = classifySocialPresence(
      auditWithChannels([{ channel: 'google', rendered: true }]),
      weights(),
    );
    expect(absent.coverage).toBe('not_attempted');
  });

  it('attempted_unverifiable for a rendered:false entry with a barrier', () => {
    const sp = classifySocialPresence(
      auditWithChannels([{ channel: 'instagram', rendered: false, access_barrier: 'login_wall' }]),
      weights(),
    );
    expect(sp.coverage).toBe('attempted_unverifiable');
  });

  it('coverage reads the dominant surface only — a rendered facebook does not verify instagram', () => {
    const sp = classifySocialPresence(
      auditWithChannels([{ channel: 'facebook', rendered: true }]),
      weights(), // instagram dominant at 0.7
    );
    expect(sp.coverage).toBe('not_attempted');
    expect(sp.channels).toHaveLength(1);
  });

  it('ignores non-social channel entries', () => {
    const sp = classifySocialPresence(
      auditWithChannels([
        { channel: 'google', rendered: true },
        { channel: 'apple_maps', rendered: true },
        { channel: 'owned_site', rendered: true },
      ]),
      weights(),
    );
    expect(sp.channels).toEqual([]);
  });
});

// ─── Gate + guardrail ───────────────────────────────────────────────────

describe('buildSocialPresenceGate', () => {
  const weights = () => resolvedMap(weight('instagram', 0.7));

  it('null for verified and unmeasured coverage', () => {
    const verified = classifySocialPresence(
      auditWithChannels([{ channel: 'instagram', rendered: true }]),
      weights(),
    );
    expect(buildSocialPresenceGate(verified)).toBeNull();
    expect(socialPresenceGuardrail(verified)).toBeNull();

    const unmeasured = classifySocialPresence(auditWithChannels([]), undefined);
    expect(buildSocialPresenceGate(unmeasured)).toBeNull();
    expect(socialPresenceGuardrail(unmeasured)).toBeNull();

    expect(buildSocialPresenceGate(null as any)).toBeNull();
  });

  it('not_attempted → operator-clearable gate citing weight + scope', () => {
    const sp = classifySocialPresence(auditWithChannels([]), weights());
    const gate = buildSocialPresenceGate(sp)!;
    expect(gate.who_can_answer).toBe('operator');
    expect(gate.gate).toContain('Instagram');
    expect(gate.gate).toContain('0.70');
    expect(gate.gate).toContain('national');
    expect(gate.blocks).toBe('social_presence');
    expect(gate.kind).toBe('social_presence');
    expect(gate.source_fragment).toBe('channels_scanned');
    expect(gate.status).toBe('pending');
    expect(socialPresenceGuardrail(sp)).toContain('Instagram');
  });

  it('login_wall → owner; other barriers → public_source', () => {
    const walled = classifySocialPresence(
      auditWithChannels([{ channel: 'instagram', rendered: false, access_barrier: 'login_wall' }]),
      weights(),
    );
    expect(buildSocialPresenceGate(walled)!.who_can_answer).toBe('owner');
    expect(buildSocialPresenceGate(walled)!.source_fragment).toBe('channels_scanned[0]');

    const defended = classifySocialPresence(
      auditWithChannels([{ channel: 'instagram', rendered: false, access_barrier: 'bot_defense' }]),
      weights(),
    );
    expect(buildSocialPresenceGate(defended)!.who_can_answer).toBe('public_source');
  });
});

// ─── Assembler fold ─────────────────────────────────────────────────────

describe('assembleEngagementBrief — social fold', () => {
  it('uncaught dominant social → gate + do_not_claim, deterministic', () => {
    const sp = classifySocialPresence(
      auditWithChannels([]),
      resolvedMap(weight('instagram', 0.7)),
    );
    const brief = assembleEngagementBrief({ detected_signals: [] }, { socialPresence: sp });
    const gate = brief.verification_gates.find((g: any) => g.kind === 'social_presence');
    expect(gate).toBeDefined();
    expect(gate!.who_can_answer).toBe('operator');
    expect(brief.engagement_shape.do_not_claim.some((d) => d.includes('Instagram'))).toBe(true);
    // deterministic — same inputs, same spine
    expect(assembleEngagementBrief({ detected_signals: [] }, { socialPresence: sp })).toEqual(brief);
  });

  it('verified coverage → no gate, no guardrail', () => {
    const sp = classifySocialPresence(
      auditWithChannels([{ channel: 'instagram', rendered: true }]),
      resolvedMap(weight('instagram', 0.7)),
    );
    const brief = assembleEngagementBrief({ detected_signals: [] }, { socialPresence: sp });
    expect(brief.verification_gates.some((g: any) => g.kind === 'social_presence')).toBe(false);
    expect(brief.engagement_shape.do_not_claim.some((d) => d.includes('Instagram'))).toBe(false);
  });

  it('no socialPresence arg → identical legacy spine', () => {
    expect(assembleEngagementBrief({ detected_signals: [] })).toEqual(
      assembleEngagementBrief({ detected_signals: [] }, {}),
    );
  });
});

// ─── Resolver (thin DB wrapper, non-fatal) ──────────────────────────────

describe('resolveSocialPresenceForCampaign', () => {
  const prismaFor = (campaign: any, profiles: any[]) => ({
    mkt_campaigns_list: { findUnique: vi.fn().mockResolvedValue(campaign) },
    mkt_intelligence_profiles: { findMany: vi.fn().mockResolvedValue(profiles) },
  });

  const profile = (weights: any[], extra: any = {}) => ({
    id: 'prof_1',
    version: 2,
    reference_city: null,
    reference_state: null,
    reference_platform: null,
    status: 'active',
    configuration_json: { platform_signal_weights: weights },
    ...extra,
  });

  it('resolves the dominant social from profile weights + audit coverage', async () => {
    const prisma = prismaFor(
      { category: 'African Grocery Store', city: 'Indianapolis', state: 'IN' },
      [profile([
        { platform: 'instagram', weight: 0.8, basis: 'measured', confidence: 0.9, observations: 50 },
        { platform: 'google', weight: 0.95 },
      ])],
    );
    const sp = await resolveSocialPresenceForCampaign(
      prisma,
      'camp_1',
      auditWithChannels([{ channel: 'instagram', rendered: true }]),
    );
    expect(sp?.dominant_social?.platform).toBe('instagram');
    expect(sp?.coverage).toBe('verified');
  });

  it('null when the campaign has no category — and when prisma lacks the tables', async () => {
    expect(
      await resolveSocialPresenceForCampaign(
        prismaFor({ category: null }, []),
        'camp_1',
        {},
      ),
    ).toBeNull();
    // legacy mocks that never declared the profiles/campaigns tables
    expect(
      await resolveSocialPresenceForCampaign({ mkt_audits_list: {} }, 'camp_1', {}),
    ).toBeNull();
  });

  it('a local weight outranks national only through the confidence gate', async () => {
    const profiles = [
      profile(
        [{ platform: 'instagram', weight: 0.5, confidence: 0.9 }],
        { reference_city: null, reference_state: null },
      ),
      profile(
        [{ platform: 'instagram', weight: 0.85, confidence: 0.9 }],
        { reference_city: 'Indianapolis', reference_state: 'IN' },
      ),
    ];
    const prisma = prismaFor({ category: 'Grocery', city: 'Indianapolis', state: 'IN' }, profiles);
    const sp = await resolveSocialPresenceForCampaign(prisma, 'camp_1', auditWithChannels([]));
    expect(sp?.dominant_social?.weight).toBe(0.85);
    expect(sp?.dominant_social?.scope).toBe('local');
  });
});
