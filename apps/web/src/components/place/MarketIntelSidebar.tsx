'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, ChevronDown, Check, X, Lock, Download } from 'lucide-react';
import marketIntelPublicService, { MarketIntelTeaserSummary } from '@/services/MarketIntelPublicService';
import seedReportPreviewService, { seedReportPromotable } from '@/services/SeedReportPreviewService';
import marketIntelCustomerService, {
  MarketIntelPartialContent,
  MarketIntelFullContent,
} from '@/services/MarketIntelCustomerService';
import prospectReportCustomerService, {
  ProspectReportOffer,
} from '@/services/ProspectReportCustomerService';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { MarketIntelCard } from './MarketIntelCard';
import { MarketIntelBanner, bannerReportTrackedPath } from './MarketIntelBanner';
import { OwnerReportOfferCard } from './OwnerReportOfferCard';
import type { PersistedQrStyle } from '@/lib/qr-engine';

interface MarketIntelSidebarProps {
  slug: string;
  /** Server-rendered teaser data (§11.5 — crawlable DOM content). */
  initialTeaser?: MarketIntelTeaserSummary | null;
  /** Active claim token for the Claim card CTA (§3.4). */
  activeClaimToken?: string | null;
  /** Seed id — target of the banner's tracked report QR/link. */
  seedId?: string | null;
  /** Active claim-token short code — the banner's tracked link uses the
   *  /rb/{code} short path when present (seed-id API fallback otherwise). */
  reportShortCode?: string | null;
  /** Operator-authored banner QR design (seed tenant's storefront_qr
   *  settings row). Null = default template. */
  qrStyle?: PersistedQrStyle | null;
  /** Business logo used when qrStyle.logo is set. */
  logoUrl?: string | null;
}

/**
 * MarketIntelSidebar — collapsible intelligence sidebar for seed pages.
 *
 * Phase 1: teaser cards + "Coming soon" CTAs.
 * Phase 2: logged-in free shoppers see partial content (top 2-3 items).
 * Phase 3: paid/owner see full content + download button.
 *
 * Card CTAs point at the artifacts that exist — the free seed report and
 * the Business Visibility Report offer — never the retired stub paywall.
 *
 * The teaser text is server-rendered via `initialTeaser` so crawlers see
 * it without JS; the client re-fetches only to refresh stale data (ttl: 0).
 *
 * Mounts only on directory seed pages (gated in PlacePageClient).
 *
 * Spec: §2.1 (surface model), §3 (cards), §4.2 (partial), §4.3 (full),
 *       §6.2 (paywall), §7.1 (component tree).
 */
export function MarketIntelSidebar({ slug, initialTeaser, activeClaimToken, seedId, reportShortCode, qrStyle, logoUrl }: MarketIntelSidebarProps) {
  const { isAuthenticated } = useCustomerAuth();
  const [teaser, setTeaser] = useState<MarketIntelTeaserSummary | null>(initialTeaser ?? null);
  const [partial, setPartial] = useState<MarketIntelPartialContent | null>(null);
  const [full, setFull] = useState<MarketIntelFullContent | null>(null);
  const [open, setOpen] = useState(false);
  const [reportPromotable, setReportPromotable] = useState(false);
  const [ownerReportOffer, setOwnerReportOffer] = useState<ProspectReportOffer | null>(null);

  // §5.7 owner-report offer — public: the free chapter and honest pain
  // summary pitch the report to every viewer (including the unclaimed
  // owner who hasn't met us yet). Purchase stays gated on verified
  // ownership server-side; `verifiedOwner` drives the card's CTA.
  useEffect(() => {
    if (!seedId || ownerReportOffer) return;
    let cancelled = false;
    prospectReportCustomerService.getSeedOffer(seedId).then((data) => {
      if (!cancelled && data?.available) setOwnerReportOffer(data);
    });
    return () => { cancelled = true; };
  }, [seedId, ownerReportOffer]);

  // Seed-report check on mount — the "How We Found" card sits outside the
  // collapsible as its always-visible teaser, so it can't wait for the
  // panel to open. The free-report promotion is reserved for the full
  // audit lane: a published report must exist AND the seed's campaign
  // chain must carry a real business_analysis audit (audit_lane='full') —
  // partial-lane seeds never display it.
  useEffect(() => {
    if (!seedId || reportPromotable) return;
    let cancelled = false;
    seedReportPreviewService.getReportPreview(seedId).then((data) => {
      if (!cancelled && seedReportPromotable(data)) setReportPromotable(true);
    });
    return () => { cancelled = true; };
  }, [seedId, reportPromotable]);

  // Refresh teaser client-side (ttl: 0 — no cache).
  useEffect(() => {
    let cancelled = false;
    marketIntelPublicService.getTeaserSummary(slug).then((fresh) => {
      if (!cancelled && fresh) setTeaser(fresh);
    });
    return () => { cancelled = true; };
  }, [slug]);

  // When the sidebar opens and the user is authenticated, try to fetch
  // full content first. If 402 (unlock_required), fall back to partial.
  useEffect(() => {
    if (!open || !isAuthenticated) return;
    let cancelled = false;

    (async () => {
      // Try full content first — paid/owner get it directly.
      const fullResult = await marketIntelCustomerService.getFullContent(slug);
      if (cancelled) return;

      if (fullResult.content) {
        setFull(fullResult.content);
        return;
      }

      // 402 or other error — try partial as fallback for free shoppers.
      const partialData = await marketIntelCustomerService.getPartialContent(slug);
      if (!cancelled && partialData) setPartial(partialData);
    })();

    return () => { cancelled = true; };
  }, [slug, open, isAuthenticated]);

  // Claim card CTA: prefer the /c/{code} short path (resolves to the live
  // token — survives reissue), then the raw token URL, then #claim-inquiry.
  const claimHref = reportShortCode
    ? `/c/${reportShortCode}`
    : activeClaimToken
      ? `/place/claim/${activeClaimToken}`
      : '#claim-inquiry';
  const claimCtaLabel = 'Claim this listing →';

  // Real report targets the card CTAs point at — every promise lands on an
  // artifact that exists. The free seed report carries the audit's public
  // "Opportunities we spotted" + "How you stack up" sections; the Business
  // Visibility Report is the diagnosis+fix artifact (free chapter → $29
  // owner diagnostic). Null when the surface doesn't exist — a card with
  // no target renders quiet rather than promising a dead end.
  const seedReportUrl =
    reportPromotable && seedId ? bannerReportTrackedPath(seedId, reportShortCode) : null;
  // `?seed=` disambiguates the code server-side — if the link row ever
  // binds a different chain location, the scan route reroutes to this
  // seed's own code rather than serving the wrong location's report.
  const withSeedHint = (url: string) =>
    seedId ? `${url}${url.includes('?') ? '&' : '?'}seed=${encodeURIComponent(seedId)}` : url;
  const visibilityReportUrl = ownerReportOffer?.fullUrl
    ? withSeedHint(ownerReportOffer.fullUrl)
    : ownerReportOffer?.url
      ? withSeedHint(ownerReportOffer.url)
      : null;
  const visibilityReportUnlocked = !!ownerReportOffer?.fullUrl;

  // Determine the content tier to render.
  // - full: paid/owner → full content + download button
  // - partial: free shopper → partial content
  // - teaser: anonymous → teaser + report CTAs
  const hasFull = !!full;
  const hasPartial = !hasFull && !!partial;

  return (
    <aside className="w-full">
      {/* How We Found This Business — the seed-report provenance card sits
          OUTSIDE the collapsible as the always-visible teaser for the intel
          below; the report page carries the claim CTA itself. Gated on the
          full audit lane — partial-lane seeds (no real business_analysis
          audit) don't promote the report. */}
      {reportPromotable && seedId && (
        <div className="mb-2">
          <MarketIntelCard
            icon="🔍"
            title="How We Found This Business"
            teaser="Where this listing came from — the sources checked, identity confidence, and signals behind it."
            available={true}
            ctaLabel="Read the free report →"
            ctaHref={bannerReportTrackedPath(seedId, reportShortCode)}
          />
        </div>
      )}

      {/* Business Visibility Report offer — the sibling-archetype fix
          diagnostic, distinct from the free-on-claim seed report. Free
          chapter as the credible preview, $29 full diagnostic behind it. */}
      {ownerReportOffer && (
        <div className="mb-2">
          <OwnerReportOfferCard offer={ownerReportOffer} seedId={seedId ?? undefined} verifyHref={claimHref} />
        </div>
      )}

      {/* Toggle tab — discoverable, not demanding (§1.3). */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="market-intel-panel"
        className="flex w-full items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-3 text-left shadow-sm hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
      >
        {open ? (
          <ChevronDown className="w-4 h-4 text-gray-500" />
        ) : (
          <ChevronRight className="w-4 h-4 text-gray-500" />
        )}
        <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">Market Intel</span>
        {teaser?.hasAudit && (
          <span className="ml-auto text-xs text-gray-400">
            {hasFull ? 'Unlocked' : 'Insights available'}
          </span>
        )}
      </button>

      {/* Collapsible panel. */}
      {open && (
        <div id="market-intel-panel" className="mt-2 space-y-3">
          {/* Tall banner slot (300x600) — reserved seed banner inventory at the
              top of the panel, filled with this seed's free-report offer + QR.
              seedReportReady carries the lane gate — the banner self-hides
              while the seed is on the partial lane. */}
          <div className="flex justify-center">
            <MarketIntelBanner
              variant="tall"
              surfaceType="seed"
              teaser={teaser}
              seedId={seedId}
              seedReportReady={reportPromotable}
              reportShortCode={reportShortCode}
              qrStyle={qrStyle}
              logoUrl={logoUrl}
            />
          </div>

          {!teaser || !teaser.hasAudit ? (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 text-sm text-gray-500 dark:text-gray-400">
              We haven't gathered intel on this business yet — check back soon.
            </div>
          ) : (
            <>
              {/* Growth Opportunities — the gaps the audit flagged are the
                  visibility report's free-chapter narrative (what each costs
                  + the fix); the seed report's "Opportunities we spotted"
                  is the fallback. Hidden when the audit flagged none — a
                  card that can't deliver its promise is clutter. */}
              {teaser.cards.growthOpportunities.available && (
              <MarketIntelCard
                icon="📈"
                title="Growth Opportunities"
                teaser={teaser.cards.growthOpportunities.teaser}
                available={teaser.cards.growthOpportunities.available}
                ctaLabel={
                  visibilityReportUrl
                    ? visibilityReportUnlocked
                      ? 'Read your full report →'
                      : 'See the gaps — free chapter →'
                    : seedReportUrl
                      ? 'See what we spotted — free report →'
                      : undefined
                }
                ctaHref={visibilityReportUrl ?? seedReportUrl ?? undefined}
              >
                {/* Full content (paid/owner) */}
                {hasFull && full!.growthOpportunities.available && (
                  <div className="mb-3 space-y-2">
                    {full!.growthOpportunities.items.map((item, i) => (
                      <div key={i} className="text-sm">
                        <div className="flex items-start gap-2">
                          <span className="font-medium text-gray-900 dark:text-gray-100">
                            {i + 1}. {item.title}
                          </span>
                          {item.impact && (
                            <span className="text-xs text-gray-400 mt-0.5">· {item.impact}</span>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-gray-600 dark:text-gray-400 ml-4">{item.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {/* Partial content (free shopper) */}
                {hasPartial && partial!.growthOpportunities.available && (
                  <div className="mb-3 space-y-1">
                    {partial!.growthOpportunities.items.map((item, i) => (
                      <div key={i} className="flex items-start gap-2 text-sm">
                        {item.locked ? (
                          <Lock className="w-3.5 h-3.5 mt-0.5 text-gray-400 flex-shrink-0" />
                        ) : (
                          <Check className="w-3.5 h-3.5 mt-0.5 text-green-500 flex-shrink-0" />
                        )}
                        <span className={item.locked ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'}>
                          {item.title}
                          {item.impact && (
                            <span className="ml-1 text-xs text-gray-400">· {item.impact}</span>
                          )}
                        </span>
                      </div>
                    ))}
                    {partial!.growthOpportunities.lockedCount > 0 && (
                      <p className="text-xs text-gray-400 pl-6">
                        {partial!.growthOpportunities.lockedCount} more opportunit{partial!.growthOpportunities.lockedCount !== 1 ? 'ies' : 'y'}
                      </p>
                    )}
                  </div>
                )}
              </MarketIntelCard>
              )}

              {/* How It Stacks Up — the signal checklist renders publicly in
                  the seed report's "How you stack up" section, so the card
                  deep-links there. Hidden when the audit emitted no
                  checklist (the "still in progress" teaser can't deliver). */}
              {teaser.cards.howItStacksUp.available && (
              <MarketIntelCard
                icon="⚖️"
                title="How It Stacks Up"
                teaser={teaser.cards.howItStacksUp.teaser}
                available={teaser.cards.howItStacksUp.available}
                ctaLabel={seedReportUrl ? 'See the signal check — free report →' : undefined}
                ctaHref={seedReportUrl ?? undefined}
              >
                {/* Full content (paid/owner) */}
                {hasFull && full!.howItStacksUp.available && (
                  <div className="mb-3 space-y-1">
                    {full!.howItStacksUp.signals.map((s, i) => (
                      <div key={i} className="flex items-start gap-2 text-sm">
                        {s.met === true ? (
                          <Check className="w-3.5 h-3.5 mt-0.5 text-green-500 flex-shrink-0" />
                        ) : s.met === false ? (
                          <X className="w-3.5 h-3.5 mt-0.5 text-red-400 flex-shrink-0" />
                        ) : (
                          <span className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-gray-400">·</span>
                        )}
                        <div>
                          <span className="text-gray-700 dark:text-gray-300">{s.signal}</span>
                          {s.evidence && (
                            <p className="text-xs text-gray-400 ml-0">{s.evidence}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {/* Partial content (free shopper) */}
                {hasPartial && partial!.howItStacksUp.available && (
                  <div className="mb-3 space-y-1">
                    {partial!.howItStacksUp.signals.map((s, i) => (
                      <div key={i} className="flex items-start gap-2 text-sm">
                        {s.met === true ? (
                          <Check className="w-3.5 h-3.5 mt-0.5 text-green-500 flex-shrink-0" />
                        ) : s.met === false ? (
                          <X className="w-3.5 h-3.5 mt-0.5 text-red-400 flex-shrink-0" />
                        ) : (
                          <span className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-gray-400">·</span>
                        )}
                        <span className="text-gray-700 dark:text-gray-300">{s.signal}</span>
                      </div>
                    ))}
                  </div>
                )}
              </MarketIntelCard>
              )}

              {/* Full Audit Report — "the complete analysis with
                  recommendations" is the visibility report (free chapter →
                  the full diagnostic); the free seed report is the fallback.
                  Paid/owner viewers still get the PDF download below.
                  Hidden when neither artifact exists. */}
              {(hasFull || visibilityReportUrl || seedReportUrl) && (
              <MarketIntelCard
                icon="📋"
                title="Full Audit Report"
                teaser={teaser.cards.fullReport.teaser}
                available={teaser.cards.fullReport.available}
                ctaLabel={
                  !hasFull
                    ? visibilityReportUrl
                      ? visibilityReportUnlocked
                        ? 'Read your full report →'
                        : 'Read the free chapter →'
                      : seedReportUrl
                        ? 'Read the free report →'
                        : undefined
                    : undefined
                }
                ctaHref={!hasFull ? visibilityReportUrl ?? seedReportUrl ?? undefined : undefined}
              >
                {hasFull && (
                  <button
                    className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    onClick={async () => {
                      // Fetch the PDF via the customer service (adds JWT headers),
                      // then trigger the browser download.
                      const res = await marketIntelCustomerService.downloadReportPdf(slug);
                      if (!res.blob) {
                        if (res.error === 'unauthorized') {
                          window.alert('Please sign in to download your report.');
                        } else if (res.error === 'unlock_required') {
                          window.alert(
                            "This account doesn't have access to the full report. If you claimed or purchased it, make sure you're signed in with the same email.",
                          );
                        } else {
                          window.alert('Failed to download report. Please try again.');
                        }
                        return;
                      }
                      const url = URL.createObjectURL(res.blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `market-intel-report-${slug}.pdf`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download className="w-4 h-4" /> Download PDF Report
                  </button>
                )}
              </MarketIntelCard>
              )}

              {/* Claim This Business */}
              <MarketIntelCard
                icon="🔑"
                title="Claim This Business"
                teaser={teaser.cards.claimBusiness.teaser}
                available={teaser.cards.claimBusiness.available}
                ctaLabel={claimCtaLabel}
                ctaHref={claimHref}
              />
            </>
          )}
        </div>
      )}
    </aside>
  );
}
