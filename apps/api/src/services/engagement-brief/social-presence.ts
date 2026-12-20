/**
 * Social presence — the category's dominant social surface vs what the
 * audit actually caught.
 *
 * The category's `platform_signal_weights` (gold-standard national +
 * confidence-gated local establishments) name WHERE the category's
 * customers concentrate; `channels_scanned` records whether the Pass-1
 * audit observed the business there. When the dominant social surface
 * carries real weight but the audit never caught it, the brief notes that
 * as a verification_gate — "a fact it needs but does not have becomes a
 * verification_gate, not an assumption" (audit-channel-scan spec).
 *
 * Read doctrine (signal-weight spec §2): the weight is *reported* here —
 * it grounds "this category's customers are on <platform>", it never
 * feeds back into scoring.
 *
 * Two layers, same shape as footprint-side.ts:
 *   - `classifySocialPresence` — pure: audit data + resolved weights →
 *     the `social_presence` block.
 *   - `resolveSocialPresenceForCampaign` — thin DB wrapper: campaign geo
 *     + active profiles → resolveSignalWeightsFromProfiles → classifier.
 *     Non-fatal: returns null on any failure (the block is absent, never
 *     fabricated).
 */

import {
  normalizeCategoryKey,
  normalizeSignalPlatformKey,
  resolveSignalWeightsFromProfiles,
  signalPlatformDisplayName,
} from '../intelligence/IntelligenceProfileService';
import type {
  IntelligenceProfile,
  ResolvedSignalWeight,
} from '../intelligence/IntelligenceProfileService';
import { logger } from '../../logger';
import type { RequestCtx } from '../../context';

// ─── Vocabulary + thresholds ────────────────────────────────────────────

/**
 * Canonical social keys — intersected with the profile's
 * platform_signal_weights to name the dominant social surface, and
 * matched against channels_scanned channel values for coverage. The four
 * channels_scanned social channels + nextdoor (already in the signal
 * vocabulary — real local-business signal).
 */
export const SOCIAL_SIGNAL_PLATFORMS = [
  'instagram',
  'facebook',
  'tiktok',
  'whatsapp',
  'nextdoor',
] as const;

/** Bump when the classification rules change — persisted on every block. */
export const SOCIAL_PRESENCE_CLASSIFIER_VERSION = 2;

/**
 * Minimum weight before a platform may be named the category's dominant
 * social surface — same floor philosophy as MIN_SIGNAL_WEIGHT_FOR_GAP
 * (τ_gap): below it the platform is not a signal surface for this
 * category. PROVISIONAL — calibrate against real profiles (weight spec
 * §10).
 */
export const MIN_DOMINANT_SOCIAL_WEIGHT = 0.3;

// ─── Types ──────────────────────────────────────────────────────────────

export type SocialPresenceCoverage =
  /** Dominant social resolved AND its channels_scanned entry rendered. */
  | 'verified'
  /** render_controls established business_specific_failure — the profile
   *  is verified absent, not merely unrendered. This is the engagement
   *  signal: invisible on the category's dominant social surface → pain,
   *  not a gate. */
  | 'verified_absent'
  /** An entry exists but did not render (barrier, or unrendered). */
  | 'attempted_unverifiable'
  /** Explicit not_attempted entry OR no channels_scanned entry at all. */
  | 'not_attempted'
  /** No social platform cleared the dominance floor (or none resolved). */
  | 'no_dominant_social';

export interface SocialPresenceChannelEvidence {
  channel: string;
  rendered: boolean | null;
  access_barrier: string | null;
  last_activity: string | null;
  notable_activity: string[];
  /** Audit field path — the assembler/stamp join record. */
  source_fragment: string;
}

export interface SocialPresence {
  /** The category's dominant social surface, or null when no social
   *  platform clears the floor. `display` is the human name. */
  dominant_social: {
    platform: string;
    display: string;
    weight: number;
    scope: string | null;
    basis: string | null;
    confidence: number | null;
  } | null;
  /** Every resolved social weight, ranked — the card's landscape row. */
  social_weights: Array<{
    platform: string;
    display: string | null;
    weight: number;
    scope: string | null;
    basis: string | null;
  }>;
  /** channels_scanned evidence for each social channel the audit saw. */
  channels: SocialPresenceChannelEvidence[];
  /** Social platforms whose render_controls entry reached
   *  business_specific_failure — verified absence (the render control
   *  rendered, the business profile did not). The dominant's entry — if
   *  any — becomes the social pain's evidence path. */
  absent_platforms: Array<{
    platform: string;
    display: string | null;
    source_fragment: string;
  }>;
  coverage: SocialPresenceCoverage;
  classifier_version: number;
}

// ─── Classifier (pure) ──────────────────────────────────────────────────

const SOCIAL_SET = new Set<string>(SOCIAL_SIGNAL_PLATFORMS);

/**
 * Fold the resolved weights + the audit's channel evidence into the
 * social_presence block. Pure — same inputs, same block.
 *
 * Coverage semantics vs channels_scanned: `rendered: true` is the only
 * verified-presence state; the ledger cannot express "checked, nothing
 * exists" — absence is inferred from no-entry / not_attempted / a
 * barrier, which is why unverified coverage becomes a gate, not a pain.
 */
export function classifySocialPresence(
  auditData: any,
  resolved: Map<string, ResolvedSignalWeight> | undefined,
): SocialPresence {
  const socialWeights = [...(resolved?.values() ?? [])]
    .filter((w) => SOCIAL_SET.has(w.platform))
    .sort((a, b) => b.weight - a.weight)
    .map((w) => ({
      platform: w.platform,
      display: signalPlatformDisplayName(w.platform),
      weight: w.weight,
      scope: w.scope ?? null,
      basis: w.basis ?? null,
    }));

  const top = socialWeights.find((w) => w.weight >= MIN_DOMINANT_SOCIAL_WEIGHT) ?? null;
  const dominant = top
    ? {
        platform: top.platform,
        display: top.display ?? top.platform,
        weight: top.weight,
        scope: top.scope,
        basis: top.basis,
        confidence:
          resolved?.get(top.platform)?.confidence ?? null,
      }
    : null;

  const channels: SocialPresenceChannelEvidence[] = [];
  const scanned: any[] = Array.isArray(auditData?.channels_scanned)
    ? auditData.channels_scanned
    : [];
  scanned.forEach((entry, i) => {
    const key = normalizeSignalPlatformKey(entry?.channel);
    if (!key || !SOCIAL_SET.has(key)) return;
    channels.push({
      channel: key,
      rendered: typeof entry?.rendered === 'boolean' ? entry.rendered : null,
      access_barrier: typeof entry?.access_barrier === 'string' ? entry.access_barrier : null,
      last_activity: typeof entry?.last_activity === 'string' ? entry.last_activity : null,
      notable_activity: Array.isArray(entry?.notable_activity)
        ? entry.notable_activity.filter((a: any): a is string => typeof a === 'string')
        : [],
      source_fragment: `channels_scanned[${i}]`,
    });
  });

  // render_controls is the audit's verified-absence contract: a control
  // that rendered while the business profile did not records
  // business_specific_failure — "verified absent, not merely unrendered"
  // (Platform Availability Verification directive). Non-primary platforms
  // (instagram/tiktok/…) carry it too — the DS_MISSING_PROFILE restriction
  // to the four primary platforms is about the signal code, not the
  // determination.
  const renderControls: any[] = Array.isArray(auditData?.render_controls)
    ? auditData.render_controls
    : [];
  const absentPlatforms: SocialPresence['absent_platforms'] = [];
  renderControls.forEach((rc, i) => {
    const key = normalizeSignalPlatformKey(rc?.platform);
    if (!key || !SOCIAL_SET.has(key)) return;
    if (rc?.determination === 'business_specific_failure') {
      absentPlatforms.push({
        platform: key,
        display: signalPlatformDisplayName(key),
        source_fragment: `render_controls[${i}]`,
      });
    }
  });
  const dominantRcRendered = dominant
    ? renderControls.some(
        (rc) =>
          normalizeSignalPlatformKey(rc?.platform) === dominant.platform &&
          rc?.business_rendered === true,
      )
    : false;

  let coverage: SocialPresenceCoverage;
  if (!dominant) {
    coverage = 'no_dominant_social';
  } else {
    const entry = channels.find((c) => c.channel === dominant.platform);
    const absent = absentPlatforms.find((a) => a.platform === dominant.platform);
    if (entry?.rendered === true || dominantRcRendered) {
      coverage = 'verified';
    } else if (absent) {
      coverage = 'verified_absent';
    } else if (!entry || entry.access_barrier === 'not_attempted') {
      coverage = 'not_attempted';
    } else {
      coverage = 'attempted_unverifiable';
    }
  }

  return {
    dominant_social: dominant,
    social_weights: socialWeights,
    channels,
    absent_platforms: absentPlatforms,
    coverage,
    classifier_version: SOCIAL_PRESENCE_CLASSIFIER_VERSION,
  };
}

// ─── Gate row (shared by assembler fold + stamp injection) ──────────────

/**
 * The verification_gate row emitted when the dominant social surface was
 * not caught by the audit. `kind: 'social_presence'` is the dedupe +
 * carry-over marker — the schema is passthrough, and the marker keeps
 * stamp-time injection idempotent against a model that emitted its own
 * social gate.
 *
 * `blocks: 'social_presence'` is a stable sentinel (same posture as the
 * 'engagement_shape' fallback) — it must not be a pains[] ref_id, because
 * pain ref_ids churn across reassemblies and would defeat gate
 * carry-over-by-identity.
 */
export function buildSocialPresenceGate(sp: SocialPresence | null | undefined): {
  gate: string;
  blocks: string;
  who_can_answer: 'owner' | 'operator' | 'public_source';
  visibility: 'internal';
  source_fragment: string;
  status: 'pending';
  kind: 'social_presence';
} | null {
  const dominant = sp?.dominant_social;
  if (!dominant || sp.coverage === 'verified' || sp.coverage === 'verified_absent' || sp.coverage === 'no_dominant_social') {
    return null;
  }
  const entry = sp.channels.find((c) => c.channel === dominant.platform);
  const who =
    sp.coverage === 'not_attempted'
      ? 'operator' // the sweep skipped it — an audit re-run answers it
      : entry?.access_barrier === 'login_wall'
        ? 'owner' // login-walled — only the owner can show it
        : 'public_source';
  const basis = [dominant.weight.toFixed(2), dominant.scope]
    .filter(Boolean)
    .join(', ');
  return {
    gate: `Confirm ${dominant.display} presence — the category's dominant social surface (signal weight ${basis}) was not caught by the audit`,
    blocks: 'social_presence',
    who_can_answer: who,
    visibility: 'internal',
    source_fragment: entry?.source_fragment ?? 'channels_scanned',
    status: 'pending',
    kind: 'social_presence',
  };
}

/**
 * The do_not_claim line paired with an unresolved dominant social.
 * Unverified coverage forbids both claims ("not looked" ≠ "not there");
 * verified absence forbids only the presence claim — the absence itself
 * is the finding the pain row asserts.
 */
export function socialPresenceGuardrail(sp: SocialPresence | null | undefined): string | null {
  const dominant = sp?.dominant_social;
  if (!dominant || sp.coverage === 'verified' || sp.coverage === 'no_dominant_social') {
    return null;
  }
  if (sp.coverage === 'verified_absent') {
    return `Do not claim ${dominant.display} presence — verified absent from the audit.`;
  }
  return `Do not claim ${dominant.display} presence or absence — the category's dominant social surface was not verified by the audit.`;
}

/**
 * The spine pain row for a verified-absent dominant social: "the weight
 * is at the top for the market and the prospect lacks presence there" —
 * invisible where the category's customers concentrate. Code-authored —
 * no say-lines (regular/hook stay model/audit territory); the fix is the
 * deterministic next step. Returns null unless coverage verified_absent.
 */
export function buildSocialAbsencePain(sp: SocialPresence | null | undefined): {
  consequence: string;
  fix: string;
  source_fragment: string;
} | null {
  const dominant = sp?.dominant_social;
  if (!dominant || sp?.coverage !== 'verified_absent') return null;
  const basis = [dominant.weight.toFixed(2), dominant.scope].filter(Boolean).join(', ');
  return {
    consequence:
      `No ${dominant.display} presence — the category's dominant social surface ` +
      `(signal weight ${basis}); invisible where this market's customers concentrate`,
    fix: `Establish a public ${dominant.display} presence — VisibleShelf listing links it where the category's customers already look`,
    source_fragment:
      sp.absent_platforms.find((a) => a.platform === dominant.platform)?.source_fragment
      ?? 'render_controls',
  };
}

// ─── Resolver (thin DB wrapper) ─────────────────────────────────────────

/**
 * Resolve the campaign's social_presence block: campaign geo → active
 * category profiles → resolveSignalWeightsFromProfiles (the same
 * confidence-gated local-over-national precedence every consumer reads)
 * → classifySocialPresence.
 *
 * Non-fatal by contract — any failure returns null so the brief simply
 * carries no block. Weights resolve over the canonical social vocabulary
 * only; a profile that never measured social platforms yields
 * coverage 'no_dominant_social'.
 */
export async function resolveSocialPresenceForCampaign(
  prisma: any,
  campaignId: string,
  auditData: any,
  ctx?: RequestCtx,
): Promise<SocialPresence | null> {
  try {
    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { category: true, city: true, state: true },
    });
    const category = normalizeCategoryKey(campaign?.category ?? '');
    if (!category) return null;
    const profiles = await prisma.mkt_intelligence_profiles.findMany({
      where: { category_key: category, status: 'active' },
      orderBy: { version: 'desc' },
    });
    const resolved = resolveSignalWeightsFromProfiles(
      (profiles ?? []) as IntelligenceProfile[],
      { platforms: [...SOCIAL_SIGNAL_PLATFORMS], city: campaign.city, state: campaign.state },
    );
    return classifySocialPresence(auditData, resolved);
  } catch (err) {
    logger.warn('resolveSocialPresenceForCampaign failed — no social_presence block', ctx, {
      campaignId,
      error: (err as Error).message,
    });
    return null;
  }
}
