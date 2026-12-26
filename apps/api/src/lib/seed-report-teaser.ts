/**
 * Seed report teaser helpers — the merchant-voiced "what they see before
 * claiming" logic shared by the public preview route and the PDF renderer.
 *
 *   - merchantSignalDisplay — translates analyst-grade signal copy on
 *     immutable published DTOs into merchant voice
 *   - resolveVisibilityGrade — the gold-standard quality ladder read
 *     (hidden → emerging → established → strong), computed live so the
 *     locked teaser and the full report never disagree
 *   - buildLockedSections — the "what claiming unlocks" manifest, built
 *     from actual data presence so nothing empty is ever promised
 */

/**
 * Merchant voice for generated signal copy on the public surfaces.
 *
 * Reports published before the divergence signal was merchant-voiced carry
 * the analyst-grade basis ("yelp: local signal weight 0.18 diverges from
 * the national estimate (Δ -0.02)") in their immutable DTO — translate it
 * here so every published report reads cleanly without regeneration. New
 * reports emit the merchant basis at build time and pass through
 * untouched. Shared by the public route and SeedReportPdfService.
 */
const LEGACY_DIVERGENCE_BASIS =
  /^\s*([a-z_ ]+?)\s*:\s*\w+ signal weight [\d.]+ diverges from the national estimate \(Δ\s*([+-]?[\d.]+)\)/i;

const SIGNAL_PLATFORM_LABELS: Record<string, string> = {
  google: 'Google',
  yelp: 'Yelp',
  facebook: 'Facebook',
  instagram: 'Instagram',
  apple: 'Apple Maps',
  apple_maps: 'Apple Maps',
  bbb: 'BBB',
  bing: 'Bing',
  nextdoor: 'Nextdoor',
  tripadvisor: 'Tripadvisor',
  tiktok: 'TikTok',
  foursquare: 'Foursquare',
};

/** Registry labels that are analyst vocabulary — renamed for the merchant. */
const MERCHANT_SIGNAL_LABELS: Record<string, string> = {
  INT_PLATFORM_SIGNAL_DIVERGENCE: 'How this market differs',
};

export function merchantSignalDisplay(
  code: string,
  label: string,
  basis: string,
): { label: string; basis: string } {
  const merchantLabel = MERCHANT_SIGNAL_LABELS[code] ?? label;
  if (code !== 'INT_PLATFORM_SIGNAL_DIVERGENCE') {
    return { label: merchantLabel, basis };
  }
  const m = LEGACY_DIVERGENCE_BASIS.exec(basis ?? '');
  if (!m) return { label: merchantLabel, basis }; // already merchant-voiced
  const key = m[1].trim().toLowerCase();
  const platform =
    SIGNAL_PLATFORM_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
  const delta = Number(m[2]);
  return {
    label: merchantLabel,
    basis:
      delta < 0
        ? `${platform} carries less weight for businesses in this market than it does nationally — shoppers here lean more on other sources`
        : `${platform} carries more weight for businesses in this market than it does nationally — it reaches further here than usual`,
  };
}

/**
 * Visibility grade — a merchant-facing quality read computed live from
 * what the report already carries, on the gold-standard quality ladder
 * (strong → established → emerging → hidden). The inputs are the same
 * observable fields the gold-standard benchmark measures: checklist
 * coverage (BA-fed, when present), platform coverage, identity
 * confidence, and evidence yield.
 *
 * Computed live, never baked into the DTO — same convention as
 * audit_lane/full_audit, so report regeneration isn't required and the
 * grade tracks the latest evidence. On the 'partial' audit lane the
 * read is provisional — no category checklist exists yet — and the
 * preview says so (it feeds the request-full-audit pitch).
 */
export interface VisibilityGrade {
  key: 'strong' | 'established' | 'emerging' | 'hidden';
  label: string;
  caption: string;
  /** Partial-lane read — no business_audit checklist yet. */
  provisional: boolean;
  /** The platform offering that lifts this grade — the grade doubles as
   *  the signal for which rung of the public package ladder applies. */
  improvement: {
    offering: string;
    pitch: string;
  };
  /** 0..1 blended read before banding. */
  score: number;
  /** The weighted inputs the blend used — the grade's justification.
   *  Merchant-voiced; rendered by the full report's "How Your Grade Was
   *  Scored" section. */
  components: VisibilityGradeComponent[];
}

export interface VisibilityGradeComponent {
  key: 'checklist' | 'platforms' | 'identity' | 'evidence';
  /** Merchant-voiced input name. */
  label: string;
  /** The measured read behind this input. */
  detail: string;
  /** 0..1 — how this input scored. */
  ratio: number;
  /** The weight this input carried in the blend (0..1). */
  weight: number;
}

const VISIBILITY_GRADES: Record<
  VisibilityGrade['key'],
  {
    label: string;
    caption: string;
    offering: string;
    pitch: string;
    /** Pitch variant when the audit verified the business already sells
     *  online — transaction tools are covered, so the pitch lands on
     *  what the rung still adds (surfaces, the shelf, the tools). */
    pitch_sells_online: string;
  }
> = {
  strong: {
    label: 'Strong',
    caption: 'Your online presence is close to the gold standard for your category.',
    offering: 'Get Scale',
    pitch: 'Hold the standard while you grow — every tool, all included.',
    pitch_sells_online:
      'Your store already sells online — Get Scale adds the surfaces and market tools around it.',
  },
  established: {
    label: 'Established',
    caption: 'You show up reliably — a few gaps worth closing.',
    offering: 'Get Sales',
    pitch: 'Turn reliable visibility into orders — checkout, deposits, and pickup.',
    pitch_sells_online:
      'Your checkout is covered — the storefront half isn’t: put your catalog on a designed local shelf.',
  },
  emerging: {
    label: 'Emerging',
    caption: 'Customers can find you, but key signals are thin or missing.',
    offering: 'Get Seen',
    pitch: 'A designed storefront shows your work and thickens the signals customers check.',
    pitch_sells_online:
      'Your online store exists — a designed local shelf makes it findable by shoppers nearby.',
  },
  hidden: {
    label: 'Hidden',
    caption: 'Customers looking for a business like yours mostly can’t find you online.',
    offering: 'Get Nearby',
    pitch: 'The way out of hidden — get your products on Google Search, Shopping, and Maps.',
    pitch_sells_online:
      'You already sell online — the gap is being found. Get your products on Google Search, Shopping, and Maps.',
  },
};

export function resolveVisibilityGrade(
  report: any,
  auditHighlights: any,
  auditLane: 'full' | 'partial',
): VisibilityGrade {
  const parts: Array<[number, number]> = []; // [ratio, weight]
  const components: VisibilityGradeComponent[] = [];

  // Category checklist coverage — the gold-standard-shaped signal set
  // (BA-fed; absent on the partial lane).
  const checklist = auditHighlights?.signal_checklist;
  if (checklist?.total > 0) {
    const ratio = checklist.met / checklist.total;
    parts.push([ratio, 0.5]);
    components.push({
      key: 'checklist',
      label: 'Category signals',
      detail: `${checklist.met} of ${checklist.total} gold-standard checks confirmed`,
      ratio,
      weight: 0.5,
    });
  }

  // Platform coverage — where the business was observed vs checked.
  const platforms = report.platform_presence?.platforms ?? [];
  if (platforms.length > 0) {
    const observed = platforms.filter((p: any) => p.presence === 'observed').length;
    const ratio = observed / platforms.length;
    parts.push([ratio, 0.3]);
    components.push({
      key: 'platforms',
      label: 'Platform footprint',
      detail: `${observed} of ${platforms.length} platforms showed your business`,
      ratio,
      weight: 0.3,
    });
  }

  // Identity confidence — how sure we are the footprint is theirs.
  const confidence = report.identity_reconciliation?.identity_confidence;
  const confRatio = confidence === 'high' ? 1 : confidence === 'medium' ? 0.55 : 0.2;
  parts.push([confRatio, 0.2]);
  components.push({
    key: 'identity',
    label: 'Identity confidence',
    detail: `${confidence ?? 'unknown'} — how sure we are this footprint is yours`,
    ratio: confRatio,
    weight: 0.2,
  });

  // Evidence yield — sources that actually showed something.
  const checked = report.source_summary?.sources_checked_count ?? 0;
  if (checked > 0) {
    const withEvidence = report.source_summary.sources_with_evidence_count ?? 0;
    const ratio = withEvidence / checked;
    parts.push([ratio, 0.2]);
    components.push({
      key: 'evidence',
      label: 'Evidence yield',
      detail: `${withEvidence} of ${checked} sources showed something`,
      ratio,
      weight: 0.2,
    });
  }

  const weight = parts.reduce((s, p) => s + p[1], 0);
  const score = parts.reduce((s, p) => s + p[0] * p[1], 0) / (weight || 1);

  const key: VisibilityGrade['key'] =
    score >= 0.75 ? 'strong' : score >= 0.5 ? 'established' : score >= 0.25 ? 'emerging' : 'hidden';
  const g = VISIBILITY_GRADES[key];
  const provisional = auditLane === 'partial';
  const sellsOnline = auditHighlights?.commerce?.sells_online === true;
  return {
    key,
    label: g.label,
    caption: provisional
      ? `${g.caption} Early read — the full audit sharpens this.`
      : g.caption,
    provisional,
    improvement: {
      offering: g.offering,
      pitch: sellsOnline ? g.pitch_sells_online : g.pitch,
    },
    score,
    components,
  };
}

export interface LockedSection {
  key: string;
  title: string;
  blurb: string;
}

// ── Focus areas ────────────────────────────────────────────────────────────
// The platform's own chapters — shared by the report PDF, the preview
// route and the teaser manifest so every surface groups signals the same
// way. OX_* outreach-machinery signals are operator state, never
// merchant-facing, and are dropped everywhere by `signalDomain`.

export type FocusDomainKey = 'visibility' | 'website' | 'reputation' | 'showcase' | 'market';

export const FOCUS_DOMAINS: ReadonlyArray<{ key: FocusDomainKey; title: string }> = [
  { key: 'visibility', title: 'Where you show up' },
  { key: 'website', title: 'Your website' },
  { key: 'reputation', title: 'Your reputation' },
  { key: 'showcase', title: 'Your showcase' },
  { key: 'market', title: 'What else we noticed' },
];

export function signalDomain(code: string): FocusDomainKey | 'internal' {
  const fam = (code ?? '').split('_')[0];
  if (fam === 'DS' || fam === 'CP') return 'visibility';
  if (fam === 'WC') return 'website';
  if (fam === 'RA') return 'reputation';
  if (fam === 'VP') return 'showcase';
  if (fam === 'OX') return 'internal';
  return 'market';
}

export interface SignalLike {
  code: string;
  label: string;
  basis: string;
}

export function bucketSignalsByDomain<T extends SignalLike>(
  signals: T[],
): Record<FocusDomainKey, T[]> {
  const out: Record<FocusDomainKey, T[]> = {
    visibility: [],
    website: [],
    reputation: [],
    showcase: [],
    market: [],
  };
  for (const s of signals ?? []) {
    const d = signalDomain(s.code);
    if (d !== 'internal') out[d].push(s);
  }
  return out;
}

export interface FocusTeaserEntry {
  key: FocusDomainKey;
  title: string;
  /** Total content in this domain — the unlocked item plus what's locked.
   *  For 'visibility' this counts platform rows as well as DS/CP signals. */
  signal_count: number;
  /** What the unlocked item is — a registry signal or a platform finding. */
  via: 'signal' | 'platform';
  /** The one unlocked item for this domain — merchant-voiced. */
  signal: { label: string; basis: string } | null;
}

export interface FocusTeaserResult {
  /** The richest 1–2 populated domains, each with one unlocked signal. */
  entries: FocusTeaserEntry[];
  /** Domains the teaser unlocked. */
  teased: FocusDomainKey[];
  /** Signals still locked per domain (total minus the unlocked one). */
  remainder: Record<FocusDomainKey, number>;
}

/**
 * Pick the 1–2 focus areas with the most content and unlock one item in
 * each — a real taste shaped like the full report's chapters. 'Where you
 * show up' counts platform_presence rows as well as DS/CP signals (a seed
 * found on two platforms has a populated visibility chapter even with no
 * directory signals). The rest of each domain stays behind the claim wall.
 *
 * `unlockable` gates which signals may be the unlocked item — public
 * preview surfaces pass the claim-status exclusion (lib/claim-status-filter)
 * so an unclaimed-profile finding never leads the taste. A domain whose
 * every signal fails the gate falls back to its platform row (visibility)
 * or unlocks nothing — it stays populated for ranking, but no item is
 * revealed and the remainder keeps the true locked count.
 */
export function buildFocusTeasers(
  signals: SignalLike[],
  platforms?: Array<{ platform: string; presence?: string; source_url?: string | null; business_name?: string | null }>,
  maxEntries = 2,
  unlockable: (signal: SignalLike) => boolean = () => true,
): FocusTeaserResult {
  const buckets = bucketSignalsByDomain(signals);
  const platformCount = platforms?.length ?? 0;
  const domainCount = (key: FocusDomainKey) =>
    buckets[key].length + (key === 'visibility' ? platformCount : 0);
  const populated = FOCUS_DOMAINS.filter((d) => domainCount(d.key) > 0);
  const ranked = [...populated].sort((a, b) => domainCount(b.key) - domainCount(a.key));
  const teased = ranked.slice(0, Math.max(1, maxEntries)).map((d) => d.key);
  const entries = populated
    .filter((d) => teased.includes(d.key))
    .map((d) => {
      const first = buckets[d.key].find(unlockable);
      if (first) {
        return {
          key: d.key,
          title: d.title,
          signal_count: domainCount(d.key),
          via: 'signal' as const,
          signal: merchantSignalDisplay(first.code, first.label, first.basis),
        };
      }
      // Visibility domain populated by platform rows, not signals — the
      // unlocked item is the first observed platform.
      const platform = platforms?.find((p) => p.presence === 'observed') ?? platforms?.[0];
      return {
        key: d.key,
        title: d.title,
        signal_count: domainCount(d.key),
        via: 'platform' as const,
        signal: platform
          ? {
              label: `${platform.platform}: Found`,
              basis: platform.business_name
                ? `Listed as ${platform.business_name}`
                : (platform.source_url ?? ''),
            }
          : null,
      };
    });
  const remainder: Record<FocusDomainKey, number> = {
    visibility: 0,
    website: 0,
    reputation: 0,
    showcase: 0,
    market: 0,
  };
  for (const d of FOCUS_DOMAINS) {
    const unlocked = entries.find((e) => e.key === d.key)?.signal ? 1 : 0;
    remainder[d.key] = domainCount(d.key) - unlocked;
  }
  return { entries, teased, remainder };
}

/**
 * The "what claiming unlocks" manifest for the locked preview — one entry
 * per section the full report carries, built from actual data presence so
 * the list is honest (a section with no content is never promised).
 */
export function buildLockedSections(
  report: any,
  pendingCategories: string[],
  auditHighlights: any,
  focus?: FocusTeaserResult,
  /** The one opportunity actually revealed by the teaser — when the
   *  public gate filters them all out, every opportunity stays locked. */
  unlockedOpportunity?: unknown,
): LockedSection[] {
  const sections: LockedSection[] = [];
  const narrative = report.narrative;
  if (narrative?.public_narrative || narrative?.market_summary || narrative?.metro_context) {
    sections.push({
      key: 'about',
      title: 'About this business',
      blurb: 'A written summary of your business and the market around it',
    });
  }
  sections.push({
    key: 'identity',
    title: 'Your details on file',
    blurb: "The address, phone and website we found — check they're right",
  });
  const checked = report.source_summary?.sources_checked_count ?? 0;
  if (checked > 0) {
    sections.push({
      key: 'sources',
      title: 'How we found this business',
      blurb: `The ${checked} public sources we checked and what each one showed`,
    });
  }
  const shelves = pendingCategories.length;
  sections.push({
    key: 'category',
    title: 'Category & market',
    // The staged shelves are named in the unlocked teaser — the locked
    // section promises the classification detail, not the shelf labels.
    blurb:
      shelves > 0
        ? `The market detail behind the ${shelves + 1} shelves your listing is filed under`
        : 'Your market classification and where your listing is filed',
  });
  // Focus areas — the full report's own chapters. A domain the teaser
  // unlocked still earns a locked entry for the signals behind it; an
  // untouched domain promises the whole area. Platform presence folds
  // into 'Where you show up' (same as the full report's section 3).
  const platforms = report.platform_presence?.platforms?.length ?? 0;
  const buckets = bucketSignalsByDomain(report.intelligence_signals?.signals ?? []);
  const domainBlurb = (d: FocusDomainKey, signalCount: number, platformCount: number): string => {
    const noun = `${signalCount} ${signalCount === 1 ? 'signal' : 'signals'}`;
    switch (d) {
      case 'visibility':
        return platformCount > 0
          ? `Your footprint across ${platformCount} ${platformCount === 1 ? 'platform' : 'platforms'}${signalCount > 0 ? `, plus ${noun} on listings and contact consistency` : ''}`
          : `${noun} about where customers find you`;
      case 'website':
        return `${noun} about your website`;
      case 'reputation':
        return `${noun} about reviews, ratings and trust marks`;
      case 'showcase':
        return `${noun} about photos and social freshness`;
      case 'market':
        return `${noun} about how your market works`;
    }
  };
  for (const d of FOCUS_DOMAINS) {
    const total =
      buckets[d.key].length + (d.key === 'visibility' ? platforms : 0);
    const teasedEntry = focus?.entries.find((e) => e.key === d.key);
    // A domain whose only signals failed the unlock gate (e.g. claim-
    // status findings on a public surface) reveals nothing — it keeps its
    // full locked count and never earns the "more inside" suffix.
    const unlocked = teasedEntry?.signal != null;
    // The unlocked item might be a platform row — decrement the right side.
    const signalsLocked =
      buckets[d.key].length - (unlocked && teasedEntry!.via === 'signal' ? 1 : 0);
    const platformsLocked =
      d.key === 'visibility' ? platforms - (unlocked && teasedEntry!.via === 'platform' ? 1 : 0) : 0;
    const lockedCount = total - (unlocked ? 1 : 0);
    if (lockedCount <= 0) continue;
    sections.push({
      key: `focus_${d.key}`,
      title: unlocked ? `${d.title} — more inside` : d.title,
      blurb: domainBlurb(d.key, signalsLocked, platformsLocked),
    });
  }
  const opps = auditHighlights?.growth_opportunities;
  // The first revealable opportunity ships unlocked as the teaser — the
  // rest are the locked remainder of the full analysis. A filtered-out
  // teaser (no revealable item) means all of them stay behind the wall.
  const oppsLocked = (opps?.total ?? 0) - (unlockedOpportunity ? 1 : 0);
  if (opps && oppsLocked > 0) {
    sections.push({
      key: 'opportunities',
      title: 'More opportunities',
      blurb: `${oppsLocked} more growth ${oppsLocked === 1 ? 'opportunity' : 'opportunities'} from the full analysis`,
    });
  }
  const checklist = auditHighlights?.signal_checklist;
  if (checklist?.total) {
    sections.push({
      key: 'checklist',
      title: 'How you stack up',
      blurb: `How you measure against the ${checklist.total} signals we look for in this category`,
    });
  }
  return sections;
}
