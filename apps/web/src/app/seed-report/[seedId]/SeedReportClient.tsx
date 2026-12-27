'use client';

/**
 * SeedReportClient — customer-facing report preview page (/seed-report/{seedId}).
 *
 * This is the page the report-delivery QR redirects to after tracking the
 * scan. It renders the "how we found you" narrative with the claim CTA.
 *
 * Flow:
 *   1. Fetch the latest published report via GET /api/public/marketing/seed/:seedId/report/preview
 *   2. Fetch the claim token for the CTA (via the existing claim-summary endpoint)
 *   3. Render the report sections: identity, sources, signals, claim CTA
 *   4. Handle "no published report" gracefully — show a fallback message
 *
 * The page is intentionally lightweight — it's the first impression a business
 * owner gets after scanning the QR or clicking the link. It should load fast,
 * read clearly on mobile, and lead directly into the claim action.
 */

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  IconShieldCheck,
  IconSearch,
  IconBuilding,
  IconAlertCircle,
  IconCheck,
  IconQrcode,
  IconWorld,
  IconTag,
  IconTrendingUp,
  IconClipboardCheck,
  IconX,
  IconMinus,
  IconLock,
  IconGauge,
} from '@tabler/icons-react';
import { Anchor, Badge, Button, Card, Group, Text, ThemeIcon, Alert, Loader, Center } from '@mantine/core';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import { PublicApiSingleton } from '@/providers/base/PublicApiSingleton';
import { AppContext, CacheIsolation } from '@/utils/contextCacheManager';
import { clientLogger } from '@/lib/client-logger';
import { generateQrDataUrl } from '@/lib/qr-engine';
import { useUTM } from '@/hooks/useUTM';
import { trackBehaviorClient } from '@/utils/behaviorTracking';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import prospectReportCustomerService, {
  ProspectReportOffer,
} from '@/services/ProspectReportCustomerService';
import { OwnerReportOfferCard } from '@/components/place/OwnerReportOfferCard';

// ─── Types ────────────────────────────────────────────────────────────────

/** Claimed — the complete section payload. `access` is absent on responses
 *  cached before the claim gate shipped; those are full-shape too. */
interface FullReportPreview {
  access?: 'full';
  report_id: string;
  seed_id: string;
  version: number;
  status: string;
  generated_at: string;
  claim_token: string | null;
  claim_short_code: string | null;
  business_identity: {
    business_name: { value: string; state: string };
    address: { value: string; state: string };
    phone: { value: string | null; state: string };
    city: { value: string; state: string };
    state: { value: string; state: string };
    website: { value: string | null; state: string };
  };
  narrative: {
    public_narrative: string | null;
    market_summary: string | null;
    metro_context?: string | null;
    notable_areas?: string[];
  } | null;
  source_summary: {
    sources_checked_count: number;
    sources_with_evidence_count: number;
    source_types: Array<{ source_type: string; source_name: string; label?: string; role: string; observation_count: number; filed_fields?: string[] }>;
    name_variants_count: number;
    address_variants_count: number;
    discovery_attribution?: Array<{ reason_key: string; basis: string | null; label?: string | null }>;
  };
  identity_reconciliation: {
    canonical_candidate: {
      business_name: string;
      address: string;
      city: string;
      state: string;
      phone: string | null;
      confidence: string;
    } | null;
    identity_confidence: string;
  };
  market_classification: {
    category: string | null;
    subcategory: string | null;
    category_fit: string;
    location_status: string;
    category_profile_context?: string | null;
    operational_signals?: string[];
    recommended_categories?: Array<{
      category: string;
      confidence: string;
      subcategory: string | null;
      basis: string | null;
    }>;
  };
  /** Stored secondary shelf filings — claim-gated on /directory while the
   *  seed is unclaimed; listed here as a preview of what claiming unlocks.
   *  Empty/absent when the report's CTA gate is closed. */
  listing_preview?: {
    secondary_categories: string[];
  };
  /** Merchant-facing audit highlights — live from the priority BA audit,
   *  not the immutable DTO. The first opportunities ship unlocked; the rest
   *  promise the full analysis on claim. Null/absent without a real audit
   *  or when the CTA gate is closed. */
  audit_highlights?: {
    growth_opportunities: {
      total: number;
      items: Array<{ title: string; description: string | null; impact: string | null }>;
      locked_count: number;
    };
    signal_checklist: {
      met: number;
      total: number;
      signals: Array<{ signal: string; met: boolean | null; evidence: string | null }>;
    } | null;
    /** Platform-capability pitches detected from the audit's own evidence —
     *  always unlocked, not counted in growth_opportunities total/locked. */
    capability_opportunities?: Array<{
      key: 'whatsapp_cta' | 'google_media';
      title: string;
      description: string;
    }>;
  } | null;
  platform_presence?: {
    platforms: Array<{
      platform: string;
      presence: string;
      claimed_status: string | null;
      source_url: string | null;
    }>;
  };
  intelligence_signals: {
    signals: Array<{ code: string; label: string; basis: string }>;
  };
  claim_summary: {
    claim_status: string;
    claim_benefits: string[];
  };
  next_actions: {
    primary_cta: string | null;
    cta_eligible: boolean;
    cta_disabled_reason: string | null;
  };
  /** Report lane — 'partial' means only the initial scan fed the report;
   *  the deeper business audit hasn't run. requested_at carries the
   *  prospect's "request the full audit" hand-raise. */
  full_audit?: {
    lane: 'full' | 'partial' | null;
    requested_at: string | null;
  } | null;
  /** Gold-standard-ladder visibility read, computed live. */
  visibility_grade?: {
    key: 'strong' | 'established' | 'emerging' | 'hidden';
    label: string;
    caption: string;
    provisional: boolean;
    /** The platform offering that lifts this grade. */
    improvement?: { offering: string; pitch: string } | null;
  } | null;
}

/** Unclaimed — the free teaser. The full report read is the claim
 *  incentive: enough to confirm the business is theirs (name + locale),
 *  the signal count, one unlocked opportunity, and locked_sections —
 *  the manifest of what claiming unlocks. */
interface LockedReportPreview {
  access: 'preview';
  report_id: string;
  seed_id: string;
  version: number;
  status: string;
  generated_at: string;
  claim_token: string | null;
  claim_short_code: string | null;
  business_identity: {
    business_name: { value: string };
    city: { value: string };
    state: { value: string };
  };
  teaser: {
    /** Public sources we checked + how many signals they yielded. */
    sources_checked: number;
    signal_count: number;
    /** One unlocked "what we noticed" signal — merchant-voiced. */
    signal: { label: string; basis: string } | null;
    /** Focus-area teasers — the report's chapters; the richest 1–2 each
     *  carry one unlocked signal (supersedes `signal` when present). */
    focus?: Array<{
      key: string;
      title: string;
      signal_count: number;
      signal: { label: string; basis: string } | null;
    }>;
    /** The shelf the listing is filed under + the staged extras by name
     *  (the claim preview; empty when the CTA gate is closed). */
    category: string | null;
    pending_shelves: string[];
    opportunity: { title: string; description: string | null; impact: string | null } | null;
  };
  locked_sections: Array<{ key: string; title: string; blurb: string }>;
  claim_summary: {
    claim_status: string;
    claim_benefits: string[];
  };
  next_actions: {
    primary_cta: string | null;
    cta_eligible: boolean;
    cta_disabled_reason: string | null;
  };
  /** Same lane/hand-raise payload as the full shape. */
  full_audit?: {
    lane: 'full' | 'partial' | null;
    requested_at: string | null;
  } | null;
  /** Same live visibility-grade read as the full shape. */
  visibility_grade?: {
    key: 'strong' | 'established' | 'emerging' | 'hidden';
    label: string;
    caption: string;
    provisional: boolean;
    /** Same grade→offering pointer as the full shape. */
    improvement?: { offering: string; pitch: string } | null;
  } | null;
}

type ReportPreviewData = FullReportPreview | LockedReportPreview;

/** The grade ladder, worst → best — the active step shows how far along
    the business's visibility sits on the gold-standard quality run. */
const GRADE_STEPS: Array<{ key: 'hidden' | 'emerging' | 'established' | 'strong'; label: string }> = [
  { key: 'hidden', label: 'Hidden' },
  { key: 'emerging', label: 'Emerging' },
  { key: 'established', label: 'Established' },
  { key: 'strong', label: 'Strong' },
];

/** Last-resort display for an internal snake_case key (e.g. a bronze
    reason_key with no catalog label and no basis). */
function humanizeKey(key: string): string {
  const h = key.replace(/[_-]+/g, ' ').trim();
  return h ? h.charAt(0).toUpperCase() + h.slice(1) : key;
}

// ─── Service ─────────────────────────────────────────────────────────────

class SeedReportPublicService extends PublicApiSingleton {
  protected defaultContext: AppContext = AppContext.SHOP;
  protected defaultIsolation: CacheIsolation = CacheIsolation.SHOP;

  private static instance: SeedReportPublicService;

  private constructor() {
    super('seed-report-public-service');
  }

  public static getInstance(): SeedReportPublicService {
    if (!SeedReportPublicService.instance) {
      SeedReportPublicService.instance = new SeedReportPublicService();
    }
    return SeedReportPublicService.instance;
  }

  async getReportPreview(seedId: string): Promise<ReportPreviewData | null> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/public/marketing/seed/${encodeURIComponent(seedId)}/report/preview`,
        {},
        `report-preview-${seedId}`,
        300_000,
        { context: AppContext.SHOP, isolation: CacheIsolation.SHOP },
      );
      if (!result.success) return null;
      return (result.data?.data ?? result.data) ?? null;
    } catch (error) {
      clientLogger.error('[SeedReportPublicService] Failed to load report:', { detail: error });
      return null;
    }
  }

  /** Prospect hand-raise — "request the full audit" on a partial-lane
   *  report. Idempotent server-side; resolves false on failure. */
  async requestFullAudit(seedId: string): Promise<boolean> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/public/marketing/seed/${encodeURIComponent(seedId)}/report/request-full-audit`,
        { method: 'POST' },
        `request-full-audit-${seedId}`,
        0,
        { context: AppContext.SHOP, isolation: CacheIsolation.SHOP },
      );
      return !!result.success;
    } catch (error) {
      clientLogger.error('[SeedReportPublicService] Full-audit request failed:', { detail: error });
      return false;
    }
  }

}

const reportService = SeedReportPublicService.getInstance();

// ─── Helpers ─────────────────────────────────────────────────────────────

// Terrazzo chips — semantic color only where the state is the
// information (success / attention / accent); everything else is a
// hairline chip in ink-2.
function confidenceBadge(confidence: string) {
  const map: Record<string, { cls: string; label: string }> = {
    high: { cls: 'vs-report-badge--success', label: 'High confidence' },
    medium: { cls: 'vs-report-badge--warn', label: 'Medium confidence' },
    low: { cls: 'vs-report-badge--warn', label: 'Low confidence' },
    unknown: { cls: '', label: 'Unknown' },
  };
  const m = map[confidence] ?? map.unknown;
  return <Badge variant="light" size="sm" className={m.cls || undefined}>{m.label}</Badge>;
}

function locationBadge(status: string) {
  const map: Record<string, { cls: string; label: string }> = {
    in_market: { cls: 'vs-report-badge--success', label: 'In market' },
    adjacent: { cls: 'vs-report-badge--warn', label: 'Adjacent' },
    outside_market: { cls: '', label: 'Outside market' },
    unresolved: { cls: 'vs-report-badge--warn', label: 'Unresolved' },
  };
  const m = map[status] ?? map.unresolved;
  return <Badge variant="light" size="sm" className={m.cls || undefined}>{m.label}</Badge>;
}

function claimStatusBadge(status: string) {
  const map: Record<string, { cls: string; label: string }> = {
    unclaimed: { cls: 'vs-report-badge--accent', label: 'Unclaimed' },
    claim_invited: { cls: 'vs-report-badge--accent', label: 'Claim invited' },
    claim_pending: { cls: 'vs-report-badge--warn', label: 'Claim pending' },
    claimed: { cls: 'vs-report-badge--success', label: 'Claimed' },
  };
  const m = map[status] ?? map.unclaimed;
  return <Badge variant="light" size="sm" className={m.cls}>{m.label}</Badge>;
}

// ─── Component ───────────────────────────────────────────────────────────

export default function SeedReportClient() {
  const params = useParams();
  const { withUTM } = useUTM();
  const { isAuthenticated } = useCustomerAuth();
  const seedId = (params?.seedId as string) || '';

  const [report, setReport] = useState<ReportPreviewData | null>(null);
  const [claimQrDataUrl, setClaimQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // Prospect hand-raise — "request the full audit" (partial lane only).
  const [auditRequestState, setAuditRequestState] = useState<'idle' | 'sending' | 'sent'>('idle');
  // §5.7 owner-report offer — the claimed view's paid-ladder banner.
  const [ownerReportOffer, setOwnerReportOffer] = useState<ProspectReportOffer | null>(null);

  useEffect(() => {
    if (!seedId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    reportService.getReportPreview(seedId).then(async (reportData) => {
      if (cancelled) return;
      if (!reportData) {
        setNotFound(true);
      } else {
        setReport(reportData);
        // Generate claim QR — encode the tracked short-code URL so scans
        // record as claim_invite in QR analytics.
        if (reportData.claim_short_code) {
          try {
            const claimQrUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/q/${reportData.claim_short_code}`;
            const dataUrl = await generateQrDataUrl({
              data: claimQrUrl,
              exportSize: 256,
              styled: true,
              template: 'default',
            });
            if (!cancelled) setClaimQrDataUrl(dataUrl);
          } catch {
            // QR generation is best-effort — the text CTA still works.
          }
        }
      }
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [seedId]);

  // §5.7 offer fetch — claimed view + authenticated claimed owner only;
  // the server gate (isSeedOwner) returns 403/null for everyone else and
  // the card simply never mounts.
  const isClaimedForOffer = report?.claim_summary.claim_status === 'claimed';
  useEffect(() => {
    if (!isAuthenticated || !isClaimedForOffer || !seedId || ownerReportOffer) return;
    let cancelled = false;
    prospectReportCustomerService.getSeedOffer(seedId).then((data) => {
      if (!cancelled && data?.available) setOwnerReportOffer(data);
    });
    return () => { cancelled = true; };
  }, [isAuthenticated, isClaimedForOffer, seedId, ownerReportOffer]);

  if (loading) {
    return (
      <Center mih="60vh">
        <Loader size="lg" />
      </Center>
    );
  }

  if (notFound || !report) {
    return (
      <div className="vs-seed-report flex items-center justify-center p-4">
        <Card withBorder radius="md" p="xl" className="max-w-md w-full text-center">
          <ThemeIcon color="gray" size="xl" variant="light" className="mx-auto mb-4">
            <IconSearch size={24} />
          </ThemeIcon>
          <Text fw={600} size="lg" mb="xs">Report not available</Text>
          <Text size="sm" c="dimmed">
            This report hasn't been published yet or the link is invalid.
          </Text>
        </Card>
      </div>
    );
  }

  const businessName = report.business_identity.business_name.value || 'This business';
  const claimHref = report.claim_token ? `/place/claim/${report.claim_token}` : '#claim-inquiry';
  const isClaimed = report.claim_summary.claim_status === 'claimed';

  // Partial lane — the report was built from the initial scan only; the
  // deeper business audit hasn't run. Offer the one-click request; it
  // lands on the operator's radar and becomes part of the claim pitch.
  const auditLane = report.full_audit?.lane ?? null;
  const auditRequested = auditRequestState === 'sent' || !!report.full_audit?.requested_at;
  const requestFullAudit = async () => {
    if (auditRequestState !== 'idle' || auditRequested) return;
    setAuditRequestState('sending');
    const ok = await reportService.requestFullAudit(seedId);
    setAuditRequestState(ok ? 'sent' : 'idle');
  };
  const fullAuditCard = auditLane === 'partial' ? (
    <Card withBorder radius="md" p="lg" className="vs-report-card--accent">
      <Group gap="sm" mb="md">
        <ThemeIcon color="indigo" size="lg" variant="light">
          <IconTrendingUp size={18} />
        </ThemeIcon>
        <Text fw={600} size="lg">Want the deeper audit?</Text>
      </Group>
      <Text size="sm" c="dimmed" mb="md">
        This report was built from our initial scan. A full business audit digs
        deeper — how you compare, where the gaps are, and what to do first.
      </Text>
      {auditRequested ? (
        <Alert color="green" icon={<IconCheck size={16} />}>
          Request received{isClaimed
            ? ' — our team will get the full audit moving and follow up.'
            : ' — claim your free listing and we\u2019ll get it moving.'}
        </Alert>
      ) : (
        <Button
          fullWidth
          size="md"
          className="vs-report-btn-outline"
          loading={auditRequestState === 'sending'}
          onClick={requestFullAudit}
        >
          Request the full audit — it&apos;s free
        </Button>
      )}
    </Card>
  ) : null;

  // Visibility grade — the gold-standard ladder read (hidden → strong),
  // shared between the locked teaser and the full report. The active
  // step shows where the business sits; the improvement block names the
  // platform offering that lifts the grade.
  const visibilityGrade = report.visibility_grade;
  const gradeCard = visibilityGrade ? (
    <Card withBorder radius="md" p="lg">
      <Group gap="sm" mb="md">
        <ThemeIcon color="gray" size="lg" variant="light">
          <IconGauge size={18} />
        </ThemeIcon>
        <Text fw={600} size="lg">Your visibility grade</Text>
        {visibilityGrade.provisional && (
          <Badge variant="light" size="sm" className="vs-report-badge--warn">
            early read
          </Badge>
        )}
      </Group>
      <div className="vs-report-grade">
        {GRADE_STEPS.map((step) => (
          <div
            key={step.key}
            className={`vs-report-grade-step${step.key === visibilityGrade.key ? ' is-active' : ''}`}
          >
            {step.label}
          </div>
        ))}
      </div>
      <Text size="sm" c="dimmed" mt="sm">
        {visibilityGrade.caption}
      </Text>
      {visibilityGrade.improvement && (
        <div className="vs-report-grade-up">
          <Text className="vs-report-kicker" mb={4}>What lifts your grade</Text>
          <Text size="sm" fw={600}>{visibilityGrade.improvement.offering}</Text>
          <Text size="sm" c="dimmed">{visibilityGrade.improvement.pitch}</Text>
        </div>
      )}
      <Text size="xs" c="dimmed" mt="md" fs="italic">
        VisibleShelf's own judgment — 'About this report' below explains what this read does and doesn't mean.
      </Text>
    </Card>
  ) : null;

  // Claim CTA + QR — shared between the locked teaser and the full report.
  const claimCtaCard = (
    <Card withBorder radius="md" p="lg" className="vs-report-card--ink">
      <Group gap="sm" mb="md">
        <ThemeIcon color={isClaimed ? 'green' : 'blue'} size="lg" variant="light">
          <IconShieldCheck size={18} />
        </ThemeIcon>
        <Text fw={600} size="lg">
          {isClaimed ? 'This business is claimed' : 'Claim this listing'}
        </Text>
      </Group>

      {isClaimed ? (
        <>
          <Text size="sm" c="dimmed">
            This business has been claimed by its owner. The information above reflects
            the verified listing.
          </Text>
          <Text size="xs" c="dimmed" mt="md" ta="center">
            Not your business?{' '}
            <Anchor
              component={Link}
              href={withUTM(`/auth/signup?ref=seed-report&utm_medium=report_page&utm_content=claimed_view&utm_campaign=${encodeURIComponent(seedId)}`)}
              onClick={() => trackBehaviorClient({ entityType: 'platform', entityId: 'claimed_view_signup', entityName: 'Sign up for your own free report (claimed report)', pageType: 'feature_page' })}
              size="xs"
            >
              Sign up for your own free report
            </Anchor>
          </Text>
        </>
      ) : (
        <>
          <Text size="sm" c="dimmed" mb="md">
            This listing is yours — claim it free. Fix what&apos;s wrong, add what&apos;s
            missing, pick your own web address, and put your top sellers on the
            map where nearby shoppers browse products.
          </Text>
          <ul className="mb-4 space-y-1">
            {report.claim_summary.claim_benefits.map((benefit, i) => (
              <li key={i} className="flex items-center gap-2 text-sm text-gray-700">
                <IconCheck size={14} className="text-green-600 flex-shrink-0" />
                {benefit}
              </li>
            ))}
          </ul>

          {/* Claim QR — scan to claim on another device */}
          {claimQrDataUrl && (
            <div className="vs-report-qr">
              <img
                src={claimQrDataUrl}
                alt="Claim QR code"
                className="w-40 h-40 rounded"
              />
              <Text size="xs" c="dimmed" className="flex items-center gap-1">
                <IconQrcode size={14} />
                Scan to claim on your phone
              </Text>
            </div>
          )}

          {report.next_actions.cta_eligible && report.next_actions.primary_cta ? (
            <Link href={claimHref}>
              <Button
                fullWidth
                size="lg"
                leftSection={<IconShieldCheck size={18} />}
                className="vs-report-btn-primary"
              >
                {report.next_actions.primary_cta}
              </Button>
            </Link>
          ) : (
            <Alert color="gray" title="Claim unavailable">
              {report.next_actions.cta_disabled_reason || 'This report is not yet ready for claiming.'}
            </Alert>
          )}

          {/* Direct path — this report circulates beyond the owner. Viewers
              who aren't this business (or who'd rather start fresh) enter via
              direct signup; the wizard's seed match reconverges a seeded
              business into the claim card either way. */}
          <Text size="xs" c="dimmed" mt="md" ta="center">
            Not your business — or prefer a fresh start?{' '}
            <Anchor
              component={Link}
              href={withUTM(`/auth/signup?ref=seed-report&utm_medium=report_page&utm_content=locked_preview&utm_campaign=${encodeURIComponent(seedId)}`)}
              onClick={() => trackBehaviorClient({ entityType: 'platform', entityId: 'locked_preview_signup', entityName: 'Sign up for your own free report (locked preview)', pageType: 'feature_page' })}
              size="xs"
            >
              Sign up for your own free report
            </Anchor>
          </Text>
        </>
      )}
    </Card>
  );

  // About this report — the authority disclaimer (mirrors PDF §15), rendered
  // at the end of both views: internal judgment, our-offerings bias, no
  // external authority.
  const aboutReportCard = (
    <Card withBorder radius="md" p="lg">
      <Text className="vs-report-kicker" mb={4}>About this report</Text>
      <Text size="xs" c="dimmed" mb={8}>
        This report was assembled by VisibleShelf from public sources checked on
        the generation date. Three honest things to know about it:
      </Text>
      <div className="space-y-1.5">
        {[
          "It is our judgment — the visibility grade, the signal reads, and the recommendations weigh evidence on our platform's terms. They reflect no external standard.",
          'It favors what we sell — the recommendations point at VisibleShelf offerings: our products, services, tiers, and capabilities. They are our pitch, not independent advice.',
          'It carries no external authority — nothing here is a rating, certification, accreditation, or endorsement by Google, any directory, or any other authority.',
        ].map((point) => (
          <Text key={point} size="xs" c="dimmed">
            • {point}
          </Text>
        ))}
      </div>
    </Card>
  );

  // Locked teaser — the full report read is the claim incentive. The
  // unclaimed view keeps the name/locale to confirm the business is
  // theirs, shows the signal count + one unlocked opportunity, and lists
  // the sections claiming unlocks.
  if (report.access === 'preview') {
    const opp = report.teaser.opportunity;
    return (
      <div className="vs-seed-report">
        {/* Header */}
        <div className="vs-report-header">
          <div className="vs-report-header-inner">
            <Text className="vs-report-kicker" mb="xs">Free Report Preview</Text>
            <Text className="vs-report-title">{businessName}</Text>
            <Text className="vs-report-meta">
              {[report.business_identity.city.value, report.business_identity.state.value]
                .filter(Boolean)
                .join(', ')}
              {' — '}Report v{report.version} — {new Date(report.generated_at).toLocaleDateString()}
            </Text>
          </div>
        </div>

        <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
          <Group gap="xs">
            {claimStatusBadge(report.claim_summary.claim_status)}
            <Badge color="gray" size="sm">Preview</Badge>
          </Group>

          {/* Framing */}
          <Card withBorder radius="md" p="lg">
            <Text size="sm" c="dimmed">
              We researched the public signals associated with your business and
              assembled a report. Here&apos;s a taste of what we found — claim your
              free listing to read the full report.
            </Text>
          </Card>

          {gradeCard}

          {/* Teaser — a real taste: sources checked, the shelves the
              listing is filed under, one unlocked signal + opportunity */}
          {(report.teaser.signal_count > 0 ||
            report.teaser.sources_checked > 0 ||
            report.teaser.category ||
            opp) && (
            <Card withBorder radius="md" p="lg">
              <Group gap="sm" mb="md">
                <ThemeIcon color="teal" size="lg" variant="light">
                  <IconTrendingUp size={18} />
                </ThemeIcon>
                <Text fw={600} size="lg">A taste of what we found</Text>
              </Group>

              {(report.teaser.sources_checked > 0 || report.teaser.signal_count > 0) && (
                <Text size="sm" c="dimmed" mb="md">
                  {report.teaser.sources_checked > 0 && (
                    <>
                      We checked {report.teaser.sources_checked} public{' '}
                      {report.teaser.sources_checked === 1 ? 'source' : 'sources'}
                    </>
                  )}
                  {/* Only claim a count when it's worth claiming — a lone
                      signal reads as thin next to the source count, so the
                      signal item below carries it instead. */}
                  {report.teaser.signal_count > 1 && (
                    <>
                      {report.teaser.sources_checked > 0 ? ' and found ' : 'We found '}
                      {report.teaser.signal_count} signals about how your market works
                    </>
                  )}
                  .
                </Text>
              )}

              {/* Filed under — real market filing, not a scraped
                  category tag: the shelves were chosen by the market
                  analysis, and the staged extras prove the architecture
                  behind the report. */}
              {(report.teaser.category || report.teaser.pending_shelves.length > 0) && (
                <div className="mb-4">
                  <Text size="xs" c="dimmed" mb={4}>
                    Our market analysis already filed your listing on these shelves —
                    not one category bucket:
                  </Text>
                  <div className="flex flex-wrap gap-1">
                    {report.teaser.category && (
                      <Badge variant="light" size="sm" className="vs-report-badge--shelf">
                        {report.teaser.category}
                      </Badge>
                    )}
                    {report.teaser.pending_shelves.map((shelf) => (
                      <Badge key={shelf} variant="light" size="sm" className="vs-report-badge--shelf-staged">
                        {shelf}
                      </Badge>
                    ))}
                  </div>
                  {report.teaser.pending_shelves.length > 0 && (
                    <Text size="xs" c="dimmed" mt={4}>
                      {report.teaser.pending_shelves.length === 1
                        ? 'That extra shelf goes'
                        : `Those ${report.teaser.pending_shelves.length} extra shelves go`}{' '}
                      live when you claim — filing picks which searches you appear in.
                    </Text>
                  )}
                </div>
              )}

              {/* Focus-area teasers — the report's own chapters; the
                  richest 1–2 domains each unlock one signal, the rest
                  stay behind the claim wall. Falls back to the flat
                  `signal` on payloads predating `focus`. */}
              {(report.teaser.focus?.length ?? 0) > 0 ? (
                report.teaser.focus!.map((f) =>
                  f.signal ? (
                    <div key={f.key} className="flex items-start gap-3 mb-4">
                      <ThemeIcon color="teal" size="sm" variant="light" mt={2}>
                        <IconSearch size={14} />
                      </ThemeIcon>
                      <div>
                        <Text size="xs" c="dimmed">{f.title}</Text>
                        <Text size="sm" fw={500}>{f.signal.label}</Text>
                        {f.signal.basis && (
                          <Text size="xs" c="dimmed">{f.signal.basis}</Text>
                        )}
                        {f.signal_count > 1 && (
                          <Text size="xs" c="dimmed" mt={2}>
                            +{f.signal_count - 1} more in the full report
                          </Text>
                        )}
                      </div>
                    </div>
                  ) : null,
                )
              ) : (
                report.teaser.signal && (
                  <div className="flex items-start gap-3 mb-4">
                    <ThemeIcon color="teal" size="sm" variant="light" mt={2}>
                      <IconSearch size={14} />
                    </ThemeIcon>
                    <div>
                      <Text size="sm" fw={500}>{report.teaser.signal.label}</Text>
                      {report.teaser.signal.basis && (
                        <Text size="xs" c="dimmed">{report.teaser.signal.basis}</Text>
                      )}
                    </div>
                  </div>
                )
              )}

              {opp && (
                <div className="flex items-start gap-3">
                  <ThemeIcon color="teal" size="sm" variant="light" mt={2}>
                    <IconTrendingUp size={14} />
                  </ThemeIcon>
                  <div>
                    <Group gap="xs">
                      <Text size="sm" fw={500}>{opp.title}</Text>
                      {opp.impact && (
                        <Badge
                          variant="light"
                          size="xs"
                          className={opp.impact === 'HIGH' ? 'vs-report-badge--warn' : undefined}
                        >
                          {opp.impact.toLowerCase()}
                        </Badge>
                      )}
                    </Group>
                    {opp.description && (
                      <Text size="xs" c="dimmed">{opp.description}</Text>
                    )}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Locked manifest — what claiming unlocks */}
          {report.locked_sections.length > 0 && (
            <Card withBorder radius="md" p="lg">
              <Group gap="sm" mb="md">
                <ThemeIcon color="violet" size="lg" variant="light">
                  <IconLock size={18} />
                </ThemeIcon>
                <Text fw={600} size="lg">In the full report</Text>
              </Group>
              <Text size="sm" c="dimmed" mb="md">
                Claim your free listing to unlock:
              </Text>
              <div className="space-y-3">
                {report.locked_sections.map((section) => (
                  <div key={section.key} className="flex items-start gap-3">
                    <ThemeIcon color="gray" size="sm" variant="light" mt={2}>
                      <IconLock size={13} />
                    </ThemeIcon>
                    <div>
                      <Text size="sm" fw={500}>{section.title}</Text>
                      <Text size="xs" c="dimmed">{section.blurb}</Text>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {fullAuditCard}

          {claimCtaCard}

          {aboutReportCard}
        </div>
      </div>
    );
  }

  return (
    <div className="vs-seed-report">
      {/* Header */}
      <div className="vs-report-header">
        <div className="vs-report-header-inner">
          <Text className="vs-report-kicker" mb="xs">Free Business Visibility Report</Text>
          <Text className="vs-report-title">{businessName}</Text>
          <Text className="vs-report-meta">
            Report v{report.version} — {new Date(report.generated_at).toLocaleDateString()}
          </Text>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {/* Status badges */}
        <Group gap="xs">
          {confidenceBadge(report.identity_reconciliation.identity_confidence)}
          {locationBadge(report.market_classification.location_status)}
          {claimStatusBadge(report.claim_summary.claim_status)}
        </Group>

        {gradeCard}

        {/* Introduction (spec §10.1) */}
        <Card withBorder radius="md" p="lg">
          <Text size="sm" c="dimmed">
            Visibility is part of how customers discover, evaluate, and choose a
            business. They may encounter you through search, maps, directories,
            social platforms, local sources, or category-specific marketplaces —
            and those sources may not all represent your business the same way.
          </Text>
          <Text size="sm" c="dimmed" mt="sm">
            We researched the public signals associated with your business and
            assembled them into a free business listing. This report shows what we
            found, where it came from, what appears consistent, and what still
            needs confirmation. The goal is to make the available intelligence
            visible, start a useful conversation, and give you the opportunity to
            verify and claim the record that represents your business.
          </Text>
        </Card>

        {/* About this business — Tier-C-safe audit narrative + market summary */}
        {(report.narrative?.public_narrative ||
          report.narrative?.market_summary ||
          report.narrative?.metro_context) && (
          <Card withBorder radius="md" p="lg">
            <Group gap="sm" mb="md">
              <ThemeIcon color="blue" size="lg" variant="light">
                <IconBuilding size={18} />
              </ThemeIcon>
              <Text fw={600} size="lg">About this business</Text>
            </Group>
            {report.narrative?.public_narrative && (
              <Text size="sm">{report.narrative.public_narrative}</Text>
            )}
            {report.narrative?.market_summary && (
              <Text size="sm" c="dimmed" mt={report.narrative?.public_narrative ? 'sm' : 0}>
                {report.narrative.market_summary}
              </Text>
            )}
            {report.narrative?.metro_context && (
              <Text size="sm" c="dimmed" mt="sm">
                {report.narrative.metro_context}
              </Text>
            )}
            {(report.narrative?.notable_areas ?? []).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {(report.narrative?.notable_areas ?? []).map((area, i) => (
                  <Badge key={i} variant="light" size="sm" color="gray">
                    {area}
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Business identity */}
        <Card withBorder radius="md" p="lg">
          <Group gap="sm" mb="md">
            <ThemeIcon color="blue" size="lg" variant="light">
              <IconBuilding size={18} />
            </ThemeIcon>
            <Text fw={600} size="lg">Business Identity</Text>
          </Group>
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <Text size="sm" fw={500} className="w-24">Name:</Text>
              <Text size="sm">{report.business_identity.business_name.value}</Text>
            </div>
            <div className="flex items-start gap-2">
              <Text size="sm" fw={500} className="w-24">Address:</Text>
              <Text size="sm">
                {[
                  report.business_identity.address.value,
                  report.business_identity.city.value,
                  report.business_identity.state.value,
                ].filter(Boolean).join(', ')}
              </Text>
            </div>
            {report.business_identity.phone.value && (
              <div className="flex items-start gap-2">
                <Text size="sm" fw={500} className="w-24">Phone:</Text>
                <Text size="sm">{report.business_identity.phone.value}</Text>
              </div>
            )}
            {report.business_identity.website.value && (
              <div className="flex items-start gap-2">
                <Text size="sm" fw={500} className="w-24">Website:</Text>
                <Text size="sm" className="text-blue-600">{report.business_identity.website.value}</Text>
              </div>
            )}
          </div>
        </Card>

        {/* How we found you */}
        <Card withBorder radius="md" p="lg">
          <Group gap="sm" mb="md">
            <ThemeIcon color="blue" size="lg" variant="light">
              <IconSearch size={18} />
            </ThemeIcon>
            <Text fw={600} size="lg">How we found this business</Text>
          </Group>
          <Text size="sm" c="dimmed" mb="md">
            We researched public sources to assemble this listing.
            {report.source_summary.sources_checked_count} source{report.source_summary.sources_checked_count !== 1 ? 's' : ''} checked,
            {' '}{report.source_summary.sources_with_evidence_count} with evidence.
          </Text>
          {report.source_summary.source_types.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                {report.source_summary.source_types
                  .filter((s) => s.role !== 'filing')
                  .map((s, i) => (
                    <Badge key={i} variant="light" size="sm" color="gray">
                      {s.label ?? s.source_name} ({s.observation_count})
                    </Badge>
                  ))}
              </div>
              {/* Field filings — the sources that filed listing fields
                  (what each one showed), part of the checked count */}
              {report.source_summary.source_types.some((s) => s.role === 'filing') && (
                <div className="mt-3 space-y-1">
                  {report.source_summary.source_types
                    .filter((s) => s.role === 'filing')
                    .map((s, i) => (
                      <Text key={i} size="xs" c="dimmed">
                        {s.label ?? s.source_name}
                        {(s.filed_fields?.length ?? 0) > 0 && (
                          <> — filed: {s.filed_fields!.join(', ')}</>
                        )}
                      </Text>
                    ))}
                </div>
              )}
            </>
          )}
          {(report.source_summary.name_variants_count > 1 || report.source_summary.address_variants_count > 1) && (
            <Text size="xs" c="dimmed" mt="sm">
              {report.source_summary.name_variants_count > 1 && `${report.source_summary.name_variants_count} name variants found`}
              {report.source_summary.name_variants_count > 1 && report.source_summary.address_variants_count > 1 && ' • '}
              {report.source_summary.address_variants_count > 1 && `${report.source_summary.address_variants_count} address variants found`}
            </Text>
          )}
          {/* Discovery attribution — why this business surfaced in our
              research (bronze-lane causal basis, §7.4) */}
          {(report.source_summary.discovery_attribution ?? []).length > 0 && (
            <div className="vs-report-inset mt-3">
              <Text size="xs" fw={600} className="vs-report-attr-title" mb={4}>
                Why this business appeared in our research
              </Text>
              {(report.source_summary.discovery_attribution ?? []).map((attr, i) => (
                <Text key={i} size="xs" className="vs-report-attr-line">
                  {attr.label ?? attr.basis ?? humanizeKey(attr.reason_key)}
                  {attr.label && attr.basis ? ` — ${attr.basis}` : ''}
                </Text>
              ))}
            </div>
          )}
          {/* Report limitation language (spec §15.3) */}
          <Text size="xs" c="dimmed" mt="md">
            This report reflects information available in the sources checked on
            the generation date. &quot;Not found during discovery&quot; means the
            information was not located in those sources — it does not mean the
            information does not exist.
          </Text>
        </Card>

        {/* Category + market context */}
        {report.market_classification.category && (
          <Card withBorder radius="md" p="lg">
            <Group gap="sm" mb="md">
              <ThemeIcon color="gray" size="lg" variant="light">
                <IconTag size={18} />
              </ThemeIcon>
              <Text fw={600} size="lg">Category & market</Text>
            </Group>
            <Text size="xs" fw={600} c="dimmed" mb={4}>
              Your listing is filed under
            </Text>
            <Text size="sm" fw={500}>
              {report.market_classification.category}
              {report.market_classification.subcategory && ` → ${report.market_classification.subcategory}`}
            </Text>
            {report.market_classification.category_profile_context && (
              <Text size="sm" c="dimmed" mt="sm">
                {report.market_classification.category_profile_context}
              </Text>
            )}
            {(report.market_classification.operational_signals ?? []).length > 0 && (
              <div className="mt-3">
                <Text size="xs" fw={600} c="dimmed" mb={4}>
                  What customers typically look for in this category
                </Text>
                <ul className="space-y-1">
                  {(report.market_classification.operational_signals ?? []).map((signal, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-gray-600">
                      <IconCheck size={12} className="text-gray-400 flex-shrink-0 mt-0.5" />
                      {signal}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(report.market_classification.recommended_categories ?? []).length > 0 && (
              <div className="mt-3">
                <Text size="xs" fw={600} c="dimmed" mb={4}>
                  Other shelves this business could appear on
                </Text>
                <div className="flex flex-wrap gap-2">
                  {(report.market_classification.recommended_categories ?? []).map((c, i) => (
                    <Badge key={i} variant="light" size="sm" className="vs-report-badge--shelf">
                      {c.category}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {/* Filed secondary shelves — claim-gated on the directory until
                the owner claims; shown here as a preview of what claiming
                unlocks */}
            {(report.listing_preview?.secondary_categories ?? []).length > 0 && (
              <div className="mt-3">
                <Text size="xs" fw={600} c="dimmed" mb={4}>
                  {isClaimed
                    ? 'This listing is also filed under'
                    : 'Your listing is also filed under these shelves — they go live on the directory when you claim'}
                </Text>
                <div className="flex flex-wrap gap-2">
                  {(report.listing_preview?.secondary_categories ?? []).map((c, i) => (
                    <Badge key={i} variant="light" size="sm" className="vs-report-badge--shelf-staged">
                      {c}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}

        {/* Platform presence — where customers may encounter the business */}
        {(report.platform_presence?.platforms ?? []).length > 0 && (
          <Card withBorder radius="md" p="lg">
            <Group gap="sm" mb="md">
              <ThemeIcon color="blue" size="lg" variant="light">
                <IconWorld size={18} />
              </ThemeIcon>
              <Text fw={600} size="lg">Where customers may find you</Text>
            </Group>
            <div className="space-y-2">
              {(report.platform_presence?.platforms ?? []).map((p, i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <Text size="sm" className="capitalize">{p.platform}</Text>
                  <Group gap="xs">
                    {p.claimed_status === 'claimed' && (
                      <Badge variant="light" size="xs" className="vs-report-badge--success">claimed</Badge>
                    )}
                    {p.claimed_status === 'unclaimed' && (
                      <Badge variant="light" size="xs" className="vs-report-badge--warn">unclaimed</Badge>
                    )}
                    <Text size="xs" c="dimmed">
                      {p.presence === 'observed'
                        ? 'Found'
                        : p.presence === 'not_found_during_discovery'
                          ? 'Not found during discovery'
                          : 'Not checked'}
                    </Text>
                  </Group>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Intelligence signals */}
        {report.intelligence_signals.signals.length > 0 && (
          <Card withBorder radius="md" p="lg">
            <Group gap="sm" mb="md">
              <ThemeIcon color="blue" size="lg" variant="light">
                <IconAlertCircle size={18} />
              </ThemeIcon>
              <Text fw={600} size="lg">What we noticed</Text>
            </Group>
            <div className="space-y-3">
              {report.intelligence_signals.signals.map((signal) => (
                <div key={signal.code} className="flex items-start gap-3">
                  <ThemeIcon color="blue" size="sm" variant="light" mt={2}>
                    <IconAlertCircle size={14} />
                  </ThemeIcon>
                  <div>
                    <Text size="sm" fw={500}>{signal.label}</Text>
                    <Text size="xs" c="dimmed">{signal.basis}</Text>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Growth opportunities — audit highlights teaser: the first items
            ship unlocked, the rest promise the full analysis on claim.
            Capability opportunities ride along — "you already do X" evidence
            → the platform feature that amplifies it */}
        {((report.audit_highlights?.growth_opportunities.items.length ?? 0) > 0 ||
          (report.audit_highlights?.capability_opportunities?.length ?? 0) > 0) && (
          <Card withBorder radius="md" p="lg">
            <Group gap="sm" mb="md">
              <ThemeIcon color="teal" size="lg" variant="light">
                <IconTrendingUp size={18} />
              </ThemeIcon>
              <Text fw={600} size="lg">Opportunities we spotted</Text>
            </Group>
            <div className="space-y-3">
              {report.audit_highlights!.growth_opportunities.items.map((opp, i) => (
                <div key={i} className="flex items-start gap-3">
                  <ThemeIcon color="teal" size="sm" variant="light" mt={2}>
                    <IconTrendingUp size={14} />
                  </ThemeIcon>
                  <div>
                    <Group gap="xs">
                      <Text size="sm" fw={500}>{opp.title}</Text>
                      {opp.impact && (
                        <Badge
                          variant="light"
                          size="xs"
                          className={opp.impact === 'HIGH' ? 'vs-report-badge--warn' : undefined}
                        >
                          {opp.impact.toLowerCase()}
                        </Badge>
                      )}
                    </Group>
                    {opp.description && (
                      <Text size="xs" c="dimmed">{opp.description}</Text>
                    )}
                  </div>
                </div>
              ))}
              {(report.audit_highlights?.capability_opportunities ?? []).map((opp) => (
                <div key={opp.key} className="flex items-start gap-3">
                  <ThemeIcon color="blue" size="sm" variant="light" mt={2}>
                    <IconTrendingUp size={14} />
                  </ThemeIcon>
                  <div>
                    <Text size="sm" fw={500}>{opp.title}</Text>
                    <Text size="xs" c="dimmed">{opp.description}</Text>
                  </div>
                </div>
              ))}
            </div>
            {report.audit_highlights!.growth_opportunities.locked_count > 0 && !isClaimed && (
              <Text size="xs" c="dimmed" mt="md" className="rounded-md bg-gray-50 border border-gray-100 p-2">
                {report.audit_highlights!.growth_opportunities.locked_count} more in the full
                analysis — unlocks when you claim your listing
              </Text>
            )}
          </Card>
        )}

        {/* How you stack up — the category signal checklist */}
        {(report.audit_highlights?.signal_checklist?.total ?? 0) > 0 && (
          <Card withBorder radius="md" p="lg">
            <Group gap="sm" mb="md">
              <ThemeIcon color="teal" size="lg" variant="light">
                <IconClipboardCheck size={18} />
              </ThemeIcon>
              <Text fw={600} size="lg">How you stack up</Text>
            </Group>
            <Text size="sm" c="dimmed" mb="md">
              Meets {report.audit_highlights!.signal_checklist!.met} of{' '}
              {report.audit_highlights!.signal_checklist!.total} signals we look for in this category.
            </Text>
            <div className="space-y-2">
              {report.audit_highlights!.signal_checklist!.signals.map((s, i) => (
                <div key={i} className="flex items-start gap-2">
                  {s.met === true ? (
                    <IconCheck size={14} className="text-green-600 flex-shrink-0 mt-0.5" />
                  ) : s.met === false ? (
                    <IconX size={14} className="text-orange-500 flex-shrink-0 mt-0.5" />
                  ) : (
                    <IconMinus size={14} className="text-gray-400 flex-shrink-0 mt-0.5" />
                  )}
                  <div>
                    <Text size="sm">{s.signal}</Text>
                    {s.evidence && (
                      <Text size="xs" c="dimmed">{s.evidence}</Text>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Full-audit request — partial lane only */}
        {fullAuditCard}

        {/* §5.7 owner-report banner — the paid fix diagnostic, distinct
            from this free claim report. Claimed owner only. */}
        {ownerReportOffer && <OwnerReportOfferCard offer={ownerReportOffer} seedId={seedId} />}

        {/* Claim CTA + QR */}
        {claimCtaCard}

        {aboutReportCard}
      </div>

      {/* Merchant proof — full-bleed band under the report column, right
          after the claim CTA; silent until published proof rows exist. */}
      <MerchantProofSection />
    </div>
  );
}
