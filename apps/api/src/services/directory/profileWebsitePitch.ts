/**
 * Profile-website pitch — the "use your free listing as your profile
 * website" invite angle.
 *
 * When the seed's evidence shows a profile whose website field is missing,
 * broken, or hijacked — the Website button on the Google Business Profile,
 * the website field on the Facebook page, the link in the Instagram bio —
 * the invite copy pitches the seed listing URL as the paste target (it's
 * already live, no build required), with claiming pitched as the way to
 * keep control of it.
 *
 * Surfaces: the announce-draft paragraph + compose-rail fragment
 * (SeedAnnounceService), the bound invite email (approveAndInvite), the
 * seed call script's claim_ask (CallScriptService), and the
 * {{profile_website_pitch}} / {{profile_website_pitch_spoken}} /
 * {{place_url}} merge vars (outreach-link-vars).
 *
 * Detection doctrine matches the report surfaces: 'unable_to_verify' is
 * inert — a profile we could not render produces no finding, and an
 * explicit filled website field suppresses an inferred 'missing'. Field-
 * level evidence produces `observed` findings; profile-exists + business-
 * level site condition produces `inferred` ones (the copy hedges those).
 *
 * Pure functions take their inputs; `resolveProfileWebsitePitch` is the
 * DB-backed convenience resolver for a seed.
 */

import { prisma } from '../../prisma';
import { unifiedConfig } from '../../config/unifiedConfig';
import { resolveScopedSeedAuditChain, pickPriorityAudit } from '../../lib/seed-audit-chain';
import { isStubBusinessAnalysisAudit } from '../../lib/marketing-audits';
import { logger } from '../../logger';

// ─── Types ──────────────────────────────────────────────────────────────

export type ProfileWebsitePlatform = 'google' | 'facebook' | 'instagram';
export type ProfileWebsiteCondition = 'missing' | 'broken' | 'hijacked';
/**
 * `observed` — field-level evidence (a rendered profile whose website
 * field was read empty/bad, a platform-bound signal, a gap-analysis entry,
 * an explicit has_website:false read).
 * `inferred` — the profile was observed and the business-level site
 * condition implies the field is empty or points at a bad target. The
 * copy hedges these ("if the field is empty, same fix").
 */
export type ProfileWebsiteConfidence = 'observed' | 'inferred';

export interface ProfileWebsiteFinding {
  platform: ProfileWebsitePlatform;
  condition: ProfileWebsiteCondition;
  confidence: ProfileWebsiteConfidence;
  /** Short evidence note for operator surfaces (never merchant copy). */
  basis: string | null;
}

export interface ProfileWebsitePitchInput {
  /** Latest real business_analysis audit_data (priority-picked), or null. */
  baAuditData?: unknown;
  /** Latest category_identification audit_data (digital_footprint), or null. */
  catAuditData?: unknown;
  /** Freshest Google Maps ground-truth packet read — `observed` means a
   *  packet row exists (the GBP resolved); `website` is its website field
   *  (null = the button is empty). */
  gbpGroundTruth?: { observed: boolean; website: string | null } | null;
  /** Social profiles on file ({platform, url} entries — campaign and/or
   *  prospect-queue snapshot). Presence evidence only. */
  socialProfiles?: Array<{ platform?: unknown; url?: unknown }> | null;
}

export interface ProfileWebsitePitch {
  findings: ProfileWebsiteFinding[];
  /** Resolved /place/{slug} URL — the paste target the copy hands over. */
  placeUrl: string | null;
  /** Email paragraph — names the observed profile fields, hands the
   *  listing URL as the paste target, and tees up the claim ask. Null
   *  when no findings. */
  pitch: string | null;
  /** Spoken variant for the call script — no URL spelled out (the link
   *  is "the text/email I'm sending"). Null when no findings. */
  spokenPitch: string | null;
}

// ─── Signal vocabulary ──────────────────────────────────────────────────
//
// detected_signals codes (SIGNAL_CAPTURE_INVENTORY) — entries may be bare
// strings or {code, platforms[]} objects; unbound codes describe the
// business's website generally and bind to every platform reading.

const HIJACKED_SIGNALS = ['WC_DOMAIN_HIJACKED'];
const BROKEN_SIGNALS = [
  'WC_BROKEN_WEBSITE',
  'DS_BROKEN_PROFILE_LINK',
  'WC_PARKED_DOMAIN',
  'WC_UNFINISHED_SITE',
];
const MISSING_SITE_SIGNALS = [
  'WC_MISSING_WEBSITE',
  'WC_THIRD_PARTY_DOMAIN',
  'WC_BUILDER_SUBDOMAIN',
];

const CONDITION_ORDER: Record<ProfileWebsiteCondition, number> = {
  hijacked: 0,
  broken: 1,
  missing: 2,
};

// ─── Small readers ──────────────────────────────────────────────────────

function readTrimmedString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizePlatformKey(value: unknown): string | null {
  const v = readTrimmedString(value)?.toLowerCase() ?? null;
  if (!v) return null;
  if (v === 'facebook' || v === 'fb') return 'facebook';
  if (v === 'instagram' || v === 'ig') return 'instagram';
  if (v === 'google' || v === 'google_maps' || v === 'google_business' || v === 'gbp') return 'google';
  return v;
}

interface NormalizedSignal {
  code: string;
  platforms: string[];
}

function normalizeSignals(raw: unknown): NormalizedSignal[] {
  if (!Array.isArray(raw)) return [];
  const out: NormalizedSignal[] = [];
  for (const s of raw) {
    if (typeof s === 'string') {
      if (s.trim()) out.push({ code: s.trim(), platforms: [] });
      continue;
    }
    const rec = asRecord(s);
    const code = readTrimmedString(rec?.code);
    if (!code) continue;
    const platforms = Array.isArray(rec?.platforms)
      ? (rec!.platforms as unknown[]).map(normalizePlatformKey).filter((p): p is string => !!p)
      : [];
    out.push({ code, platforms });
  }
  return out;
}

function hasSignal(signals: NormalizedSignal[], codes: string[], platform?: string): boolean {
  return signals.some(
    (s) =>
      codes.includes(s.code) &&
      (!platform || s.platforms.length === 0 || s.platforms.includes(platform)),
  );
}

/** Explicitly platform-bound signal — `platforms: []` (unbound, business-
 *  wide) does NOT count: an unbound website-signal already feeds the
 *  site-level condition and earns only inferred confidence per platform. */
function signalBoundTo(signals: NormalizedSignal[], codes: string[], platform: string): boolean {
  return signals.some((s) => codes.includes(s.code) && s.platforms.includes(platform));
}

/** Read a `platforms.{key}` audit entry; 'unable_to_verify'/restricted
 *  reads are inert — the profile's fields couldn't be rendered. */
function platformEntry(ba: Record<string, unknown> | null, key: string): Record<string, unknown> | null {
  const platforms = asRecord(ba?.platforms);
  const p = asRecord(platforms?.[key]);
  if (!p) return null;
  const status = readTrimmedString(p.profile_status);
  if (!status || status === 'unable_to_verify') return null;
  return p;
}

/** platform exists = a non-unable_to_verify profile_status was emitted. */
function platformObserved(ba: Record<string, unknown> | null, key: string): boolean {
  return platformEntry(ba, key) !== null;
}

/** Explicit "field was read empty" vs "never checked" — a declared
 *  website-ish key carrying '' counts as observed-empty; null/absent is
 *  unknown (agents emit null for "didn't check"). */
function explicitEmptyField(rec: Record<string, unknown> | null, keys: string[]): boolean {
  if (!rec) return false;
  return keys.some((k) => rec[k] === '');
}
function explicitFilledField(rec: Record<string, unknown> | null, keys: string[]): boolean {
  if (!rec) return false;
  return keys.some((k) => typeof rec[k] === 'string' && rec[k] !== '');
}

const CHANNEL_WEBSITE_KEYS = ['website', 'website_url', 'link_in_bio', 'bio_link', 'website_link'];

interface ChannelScanRead {
  observed: boolean;
  websiteFieldEmpty: boolean;
  websiteFieldFilled: boolean;
}

function channelScanRead(ba: Record<string, unknown> | null, platform: ProfileWebsitePlatform): ChannelScanRead {
  const out: ChannelScanRead = { observed: false, websiteFieldEmpty: false, websiteFieldFilled: false };
  if (!Array.isArray(ba?.channels_scanned)) return out;
  for (const entry of ba.channels_scanned) {
    const rec = asRecord(entry);
    if (!rec) continue;
    if (normalizePlatformKey(rec.channel) !== platform) continue;
    if (rec.rendered === true) out.observed = true;
    if (explicitEmptyField(rec, CHANNEL_WEBSITE_KEYS)) out.websiteFieldEmpty = true;
    if (explicitFilledField(rec, CHANNEL_WEBSITE_KEYS)) out.websiteFieldFilled = true;
  }
  return out;
}

interface FootprintRead {
  observed: boolean;
  hasWebsite: boolean | null;
}

/** category_identification digital_footprint.platforms_found — `found`
 *  entries are observed platforms by definition; `has_website` is the
 *  explicit website-field read. */
function footprintRead(cat: Record<string, unknown> | null, platform: ProfileWebsitePlatform): FootprintRead {
  const out: FootprintRead = { observed: false, hasWebsite: null };
  const footprint = asRecord(cat?.digital_footprint);
  const found = Array.isArray(footprint?.platforms_found) ? (footprint!.platforms_found as unknown[]) : [];
  for (const f of found) {
    const rec = asRecord(f);
    if (!rec) continue;
    if (normalizePlatformKey(rec.platform) !== platform) continue;
    out.observed = true;
    if (typeof rec.has_website === 'boolean') out.hasWebsite = rec.has_website;
  }
  return out;
}

/** gap_analysis.gaps[] — a per-platform website-field gap (expected
 *  present, actual absent) is observed-level evidence. */
function gapFlagsMissing(ba: Record<string, unknown> | null, platform: ProfileWebsitePlatform): boolean {
  const gaps = asRecord(ba?.gap_analysis);
  if (!Array.isArray(gaps?.gaps)) return false;
  return (gaps!.gaps as unknown[]).some((g) => {
    const rec = asRecord(g);
    if (!rec) return false;
    if (normalizePlatformKey(rec.platform) !== platform) return false;
    const field = readTrimmedString(rec.field)?.toLowerCase() ?? '';
    if (!/website/.test(field)) return false;
    // Presence fields emit boolean actuals. null/undefined means "not
    // verifiable" per the contract — inert, never a finding.
    if (rec.actual === false || rec.actual === '') return true;
    const actual = readTrimmedString(rec.actual)?.toLowerCase();
    return actual === 'missing' || actual === 'absent' || actual === 'none' || actual === 'no';
  });
}

// ─── Extraction ─────────────────────────────────────────────────────────

/**
 * Pure detection — read the audit/packet/social inputs and return one
 * finding per platform with a profile-website gap. Worst condition wins
 * per platform (hijacked > broken > missing); observed beats inferred on
 * a tie of the same platform+condition.
 */
export function extractProfileWebsiteFindings(input: ProfileWebsitePitchInput): ProfileWebsiteFinding[] {
  const ba = asRecord(input.baAuditData);
  const cat = asRecord(input.catAuditData);
  const signals = normalizeSignals(ba?.detected_signals);
  const gbp = input.gbpGroundTruth ?? null;

  // Business-level site condition — the audit's own website assessment.
  const websiteStatus = readTrimmedString(asRecord(ba?.website)?.status);
  const siteCondition: ProfileWebsiteCondition | null =
    websiteStatus === 'hijacked' || hasSignal(signals, HIJACKED_SIGNALS)
      ? 'hijacked'
      : websiteStatus === 'broken' || hasSignal(signals, BROKEN_SIGNALS)
        ? 'broken'
        : websiteStatus === 'none_found' ||
            websiteStatus === 'social_media_only' ||
            hasSignal(signals, MISSING_SITE_SIGNALS)
          ? 'missing'
          : null;

  const findings: ProfileWebsiteFinding[] = [];
  const upsert = (f: ProfileWebsiteFinding) => {
    const existing = findings.find((x) => x.platform === f.platform);
    if (!existing) {
      findings.push(f);
      return;
    }
    const better =
      CONDITION_ORDER[f.condition] < CONDITION_ORDER[existing.condition] ||
      (f.condition === existing.condition && f.confidence === 'observed' && existing.confidence === 'inferred');
    if (better) Object.assign(existing, f);
  };

  // ── Google (the GBP Website button) ──────────────────────────────────
  {
    const g = platformEntry(ba, 'google');
    const gbpObserved = !!g || !!gbp?.observed;
    const displayed = readTrimmedString(g?.displayed_website);
    const fieldWebsite = displayed ?? readTrimmedString(gbp?.website);
    const boundHijacked = signalBoundTo(signals, HIJACKED_SIGNALS, 'google');
    const boundBroken = signalBoundTo(signals, BROKEN_SIGNALS, 'google');
    const fieldEmptyObserved =
      (g && !displayed) ||
      (!!gbp?.observed && !gbp.website) ||
      footprintRead(cat, 'google').hasWebsite === false ||
      gapFlagsMissing(ba, 'google');
    const fieldFilled = !!fieldWebsite || footprintRead(cat, 'google').hasWebsite === true;

    // A site-level hijack/broken binds to Google even without a GBP read —
    // the profile's Website button is the canonical surface where that URL
    // shows (the domain_hijacked hook makes the same assumption); the
    // finding stays inferred rather than observed. 'missing' never
    // defaults this way — an empty field needs a rendered profile.
    if (boundHijacked || siteCondition === 'hijacked') {
      upsert({
        platform: 'google',
        condition: 'hijacked',
        confidence: boundHijacked || !!displayed ? 'observed' : 'inferred',
        basis: boundHijacked
          ? 'detected signal binds the hijack to the Google profile'
          : displayed
            ? `Google profile website button points at ${displayed} — the audited site resolves to foreign content`
            : 'audited website resolves to foreign content; Google profile is the dominant website-button surface',
      });
    } else if (boundBroken || siteCondition === 'broken') {
      upsert({
        platform: 'google',
        condition: 'broken',
        confidence: boundBroken || !!displayed ? 'observed' : 'inferred',
        basis: boundBroken
          ? 'detected signal binds the broken link to the Google profile'
          : displayed
            ? `Google profile website button points at ${displayed} — the audited site does not load`
            : 'audited website does not load; Google profile is the dominant website-button surface',
      });
    } else if (gbpObserved && fieldEmptyObserved && !fieldFilled) {
      upsert({
        platform: 'google',
        condition: 'missing',
        confidence: 'observed',
        basis: 'no website field set on the Google Business Profile',
      });
    } else if (gbpObserved && !fieldFilled && siteCondition === 'missing') {
      upsert({
        platform: 'google',
        condition: 'missing',
        confidence: 'inferred',
        basis: 'Google profile observed; no working website for the field to point at',
      });
    }
  }

  // ── Facebook / Instagram (page website field / bio link) ─────────────
  const socialHas = (platform: ProfileWebsitePlatform) =>
    (input.socialProfiles ?? []).some((p) => {
      const key = normalizePlatformKey(p?.platform);
      const url = readTrimmedString(p?.url);
      return key === platform && !!url;
    });

  for (const platform of ['facebook', 'instagram'] as const) {
    const p = platformEntry(ba, platform);
    const scan = channelScanRead(ba, platform);
    const footprint = footprintRead(cat, platform);
    const observed = !!p || scan.observed || footprint.observed || socialHas(platform);
    if (!observed) continue;

    const boundHijacked = signalBoundTo(signals, HIJACKED_SIGNALS, platform);
    const boundBroken = signalBoundTo(signals, BROKEN_SIGNALS, platform);
    const fieldEmptyObserved =
      scan.websiteFieldEmpty || footprint.hasWebsite === false || gapFlagsMissing(ba, platform);
    const fieldFilled = scan.websiteFieldFilled || footprint.hasWebsite === true;

    const label = platform === 'facebook' ? 'Facebook page' : 'Instagram bio';

    if (boundHijacked) {
      upsert({
        platform,
        condition: 'hijacked',
        confidence: 'observed',
        basis: `detected signal binds the hijack to the ${label}`,
      });
    } else if (boundBroken) {
      upsert({
        platform,
        condition: 'broken',
        confidence: 'observed',
        basis: `detected signal binds the broken link to the ${label}`,
      });
    } else if (fieldEmptyObserved) {
      upsert({
        platform,
        condition: 'missing',
        confidence: 'observed',
        basis: `no website link observed on the ${label}`,
      });
    } else if (siteCondition === 'hijacked' || siteCondition === 'broken') {
      // The profile exists and the business's site is bad — if the field
      // is filled it points at the bad target; if empty, same fix either
      // way. Suppressed when an explicit filled read contradicts.
      if (!fieldFilled) {
        upsert({
          platform,
          condition: siteCondition,
          confidence: 'inferred',
          basis: `${label} observed; audited website ${siteCondition === 'hijacked' ? 'resolves to foreign content' : 'does not load'}`,
        });
      }
    } else if (siteCondition === 'missing' && !fieldFilled) {
      upsert({
        platform,
        condition: 'missing',
        confidence: 'inferred',
        basis: `${label} observed; no working website for the field to point at`,
      });
    }
  }

  return findings.sort(
    (a, b) =>
      CONDITION_ORDER[a.condition] - CONDITION_ORDER[b.condition] ||
      (a.confidence === b.confidence ? 0 : a.confidence === 'observed' ? -1 : 1),
  );
}

// ─── Copy ───────────────────────────────────────────────────────────────

const CONDITION_PHRASE: Record<ProfileWebsitePlatform, Record<ProfileWebsiteCondition, string>> = {
  google: {
    missing: 'the Website field on your Google Business Profile is empty',
    broken: "the Website button on your Google Business Profile points to a page that doesn't load",
    hijacked: "the Website button on your Google Business Profile opens a page that isn't yours",
  },
  facebook: {
    missing: 'your Facebook page has no website link',
    broken: "the website link on your Facebook page doesn't load",
    hijacked: "the website link on your Facebook page opens a page that isn't yours",
  },
  instagram: {
    missing: 'your Instagram bio has no website link',
    broken: "the link in your Instagram bio doesn't load",
    hijacked: "the link in your Instagram bio opens a page that isn't yours",
  },
};

/** The field the merchant pastes the listing URL into, per platform. */
const FIELD_NOUN: Record<ProfileWebsitePlatform, string> = {
  google: 'your Google profile',
  facebook: 'your Facebook page',
  instagram: 'your Instagram bio',
};

function joinEnglish(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Compose the merchant-facing pitch from findings.
 * `pitch` is the email paragraph (URL inline); `spokenPitch` is the
 * call-script line (no URL — the link arrives by text/email).
 */
export function buildProfileWebsitePitch(
  findings: ProfileWebsiteFinding[],
  placeUrl: string | null,
): { pitch: string | null; spokenPitch: string | null } {
  if (!findings.length) return { pitch: null, spokenPitch: null };

  const observed = findings.filter((f) => f.confidence === 'observed');
  const inferred = findings.filter((f) => f.confidence === 'inferred');

  // Observed findings get the exact field-state phrasing; inferred-only
  // sets hedge to "we couldn't find a working website link" — the profile
  // exists and no working site does, but the field itself wasn't read.
  const obsText = observed.length
    ? joinEnglish(observed.map((f) => CONDITION_PHRASE[f.platform][f.condition]))
    : `we couldn't find a working website link on ${joinEnglish(
        Array.from(new Set(inferred.map((f) => FIELD_NOUN[f.platform]))),
      )}`;
  const fieldNames = joinEnglish(
    Array.from(new Set(findings.map((f) => FIELD_NOUN[f.platform]))),
  );

  // Inferred platforms alongside observed ones get a hedged add-on rather
  // than a claim we couldn't verify.
  const inferredClause =
    observed.length && inferred.length
      ? ` If the website field on ${joinEnglish(
          Array.from(new Set(inferred.map((f) => FIELD_NOUN[f.platform]))),
        )} is empty too, the same fix covers it.`
      : '';

  const pitch =
    `While putting your listing together we noticed ${obsText}. ` +
    `You don't need a whole website to fix that today — your free listing is already live and shows your real hours, phone, and directions:` +
    (placeUrl ? `\n  ${placeUrl}\n` : ' ') +
    `Paste ${placeUrl ? 'that address' : 'its link'} in as the website on ${fieldNames} — every "Website" tap then lands on your real info.` +
    inferredClause +
    ` Then claim the listing (it's free) to keep the details accurate and pick the web address shoppers see.`;

  const spokenPitch =
    `One thing worth fixing while we're at it — ${obsText}. ` +
    `Your free listing is already live, so you can point that website field at it today — I'll send you the link, and claiming it keeps you in control of what it says.` +
    (inferredClause ? ' Same fix works for your other profiles if their website fields are empty.' : '');

  return { pitch, spokenPitch };
}

// ─── Seed resolver ──────────────────────────────────────────────────────

function webBase(): string {
  return (unifiedConfig.frontendUrl || unifiedConfig.webUrl || '').replace(/\/+$/, '');
}

/**
 * Resolve the pitch for a seed: scoped audit chain → priority
 * business_analysis + latest category_identification → freshest
 * ground-truth packet → campaign/queue social profiles. Null when no
 * profile-website gap is on evidence.
 */
export async function resolveProfileWebsitePitch(
  seedId: string,
  opts: { placeUrl?: string | null; db?: any } = {},
): Promise<ProfileWebsitePitch | null> {
  const db = opts.db ?? prisma;
  try {
    const chain = await resolveScopedSeedAuditChain(seedId, db);
    if (!chain.campaignChainIds.length) return null;

    const auditRows = (await db.$queryRaw`
      SELECT campaign_id, platform, audit_data
      FROM mkt_audits_list
      WHERE campaign_id = ANY(${chain.campaignChainIds}::text[])
        AND platform IN ('business_analysis', 'category_identification')
      ORDER BY created_at DESC
    `) as Array<{ campaign_id: string; platform: string; audit_data: any }>;

    const baRow = pickPriorityAudit(
      auditRows.filter(
        (r) => r.platform === 'business_analysis' && !isStubBusinessAnalysisAudit(r),
      ),
      chain.priorityCampaignIds,
    );
    const catRow = auditRows.find((r) => r.platform === 'category_identification') ?? null;

    const packetRows = (await db.$queryRaw`
      SELECT p.packet->>'website' AS website
      FROM mkt_ground_truth_packets p
      JOIN directory_seed_campaign_links l ON l.campaign_id = p.campaign_id
      WHERE l.seed_id = ${seedId}
      ORDER BY p.fetched_at DESC
      LIMIT 1
    `) as Array<{ website: string | null }>;

    const socialRows = (await db.$queryRaw`
      SELECT c.social_profiles
      FROM mkt_campaigns_list c
      WHERE c.id = ANY(${chain.campaignChainIds}::text[])
        AND c.social_profiles IS NOT NULL
    `) as Array<{ social_profiles: unknown }>;
    const queueRows = (await db.$queryRaw`
      SELECT COALESCE(
               business_snapshot->'social_profiles',
               business_snapshot->'verified_social_profiles'
             ) AS social_profiles
      FROM mkt_prospect_queue
      WHERE seed_id = ${seedId} AND business_snapshot IS NOT NULL
      ORDER BY updated_at DESC
      LIMIT 1
    `) as Array<{ social_profiles: unknown }>;

    const socialProfiles = [...socialRows, ...queueRows].flatMap((r) =>
      Array.isArray(r.social_profiles) ? (r.social_profiles as any[]) : [],
    );

    const findings = extractProfileWebsiteFindings({
      baAuditData: baRow?.audit_data ?? null,
      catAuditData: catRow?.audit_data ?? null,
      gbpGroundTruth: packetRows[0]
        ? { observed: true, website: readTrimmedString(packetRows[0].website) }
        : null,
      socialProfiles,
    });
    if (!findings.length) return null;

    let placeUrl = opts.placeUrl ?? null;
    if (!placeUrl) {
      const slugRows = (await db.$queryRaw`
        SELECT dl.slug
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id = ${seedId}
        LIMIT 1
      `) as Array<{ slug: string | null }>;
      const base = webBase();
      placeUrl = slugRows[0]?.slug && base ? `${base}/place/${slugRows[0].slug}` : null;
    }

    const { pitch, spokenPitch } = buildProfileWebsitePitch(findings, placeUrl);
    return { findings, placeUrl, pitch, spokenPitch };
  } catch (err) {
    logger.warn('resolveProfileWebsitePitch failed (non-fatal)', undefined, {
      seedId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
