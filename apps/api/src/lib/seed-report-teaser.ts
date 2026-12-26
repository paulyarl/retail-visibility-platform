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

  // Category checklist coverage — the gold-standard-shaped signal set
  // (BA-fed; absent on the partial lane).
  const checklist = auditHighlights?.signal_checklist;
  if (checklist?.total > 0) {
    parts.push([checklist.met / checklist.total, 0.5]);
  }

  // Platform coverage — where the business was observed vs checked.
  const platforms = report.platform_presence?.platforms ?? [];
  if (platforms.length > 0) {
    const observed = platforms.filter((p: any) => p.presence === 'observed').length;
    parts.push([observed / platforms.length, 0.3]);
  }

  // Identity confidence — how sure we are the footprint is theirs.
  const confidence = report.identity_reconciliation?.identity_confidence;
  parts.push([confidence === 'high' ? 1 : confidence === 'medium' ? 0.55 : 0.2, 0.2]);

  // Evidence yield — sources that actually showed something.
  const checked = report.source_summary?.sources_checked_count ?? 0;
  if (checked > 0) {
    parts.push([
      (report.source_summary.sources_with_evidence_count ?? 0) / checked,
      0.2,
    ]);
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
  };
}

export interface LockedSection {
  key: string;
  title: string;
  blurb: string;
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
  const platforms = report.platform_presence?.platforms?.length ?? 0;
  if (platforms > 0) {
    sections.push({
      key: 'platforms',
      title: 'Platform presence',
      blurb: `Where your business appears across ${platforms} platforms — and what's already claimed`,
    });
  }
  const signals = report.intelligence_signals?.signals?.length ?? 0;
  // The first signal ships unlocked in the teaser — the locked section
  // only exists when there are more behind it.
  if (signals > 1) {
    sections.push({
      key: 'signals',
      title: 'What else we noticed',
      blurb: `${signals - 1} more ${signals - 1 === 1 ? 'signal' : 'signals'} we found about how your market works`,
    });
  }
  const opps = auditHighlights?.growth_opportunities;
  // The first opportunity ships unlocked as the teaser — the rest are the
  // locked remainder of the full analysis.
  if (opps && opps.total > 1) {
    sections.push({
      key: 'opportunities',
      title: 'More opportunities',
      blurb: `${opps.total - 1} more growth ${opps.total - 1 === 1 ? 'opportunity' : 'opportunities'} from the full analysis`,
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
