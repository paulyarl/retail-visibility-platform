'use client';

/**
 * Proving Ground cockpit (Migration 262, spec §4.10).
 *
 * The PG-01 checklist + the worklist surface the day-to-day; the cockpit is
 * the launch operator's system-state overview: G1–G4 gates, preflight
 * progress, due-today, mid-run gap log, tree children, and the dedup
 * resolution panel (preflight step 1 — duplicateSeedCount must reach 0).
 *
 * The operational surfaces live in three tabs (preflight + duplicate
 * resolution, promote to listings, discovery + attached campaigns) so each can
 * grow without lengthening the page. The overview cards above the strip stay
 * unconditional. Deep links from the checklist bridge select the owning tab
 * before scrolling — see HASH_TABS.
 */

import { useState, useEffect, useCallback, useMemo, useRef, Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Loader2, RefreshCw, X, ListChecks, GitBranch, AlertTriangle,
  ExternalLink, CheckCircle2, Circle, Link2, Unlink, Phone, Users, Search, MapPin,
  Eye, Save, RotateCcw, Trash2, Layers, Globe, ChevronDown,
} from 'lucide-react';
import marketingOpsService, {
  type Audit,
  type CampaignDetail,
  type CampaignLineageEntry,
  type ProspectDismissReason,
  type ProspectPriority,
  type ProspectQueueEntry,
  verificationClearsCampaign,
} from '@/services/MarketingOpsService';
import directoryPresenceAdminService, {
  type CohortFunnelResponse,
  type PotentialDuplicateSeed,
} from '@/services/DirectoryPresenceAdminService';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import CampaignChecklistTab from '@/app/(platform)/settings/admin/marketing-ops/campaigns/[id]/CampaignChecklistTab';
import IntelligenceDiscoveryAuditCard from '@/components/marketing-ops/IntelligenceDiscoveryAuditCard';
import ProspectArtifactChips from '@/components/marketing-ops/ProspectArtifactChips';
import { attachOptionLabel, campaignMatchesPgDomain } from '@/lib/pg-attach-filter';
import ProspectCommsPanel from '@/components/marketing-ops/ProspectCommsPanel';
import VastPanel from '@/components/marketing-ops/VastPanel';
import ResolveVerificationModal from '@/components/marketing-ops/ResolveVerificationModal';
import VerificationBadge from '@/components/marketing-ops/VerificationBadge';
import { STAGE_LABELS, STAGE_COLORS } from '@/components/marketing-ops/StageBadge';

interface Props {
  campaignId: string;
}

interface StageDistribution {
  totalInPipeline: number;
  byStage: Record<string, number>;
  stillInQueue: number;
  seededPreGraduation: number;
  dismissed: number;
}

// Canonical render order for the distribution chips — review pipeline,
// intake/close stages, recovery pipeline, then terminal stages. Stage keys
// outside this list (future stages) sort alphabetically at the end and
// still render via the StageBadge fallback label.
const STAGE_ORDER = [
  'seek', 'seed', 'preview_built', 'shown', 'paid', 'delivered',
  'retainer_pitched', 'retainer_won', 'tenant_onboarded', 'closed',
  'gbp_intake_submitted', 'review_setup_submitted',
  'audit_identified', 'framework_preview_generated', 'outreach_dispatched',
  'awaiting_owner_intake', 'intake_submitted', 'final_resolution_drafted',
  'owner_approved', 'resolved_and_closed', 'lost', 'dead',
];

const GATE_LABELS: Record<string, string> = {
  G1: 'Trust',
  G2: 'Contact',
  G3: 'Claim',
  G4: 'Convert',
};

function gateChip(pass: boolean | null): string {
  if (pass === true) return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (pass === false) return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300';
  return 'bg-gray-100 text-gray-500 dark:bg-neutral-700 dark:text-gray-500';
}

// Cockpit tab keys — the operational surfaces (preflight, promotion,
// communications, discovery) each own a panel so any of them can grow
// without lengthening the page.
type CockpitTab = 'preflight' | 'promote' | 'communications' | 'vast' | 'discovery';

// Deep-link fragments minted by OutreachChecklistBridgeService.resolveInternalLinkUrl
// resolve to the tab that owns the anchor. A panel is unmounted while its tab
// is inactive, so the tab must be selected before the browser can scroll to it.
const HASH_TABS: Record<string, CockpitTab> = {
  queue: 'promote',
  communications: 'communications',
  vast: 'vast',
  prospects: 'discovery',
  children: 'discovery',
};

// ─── PG domain model (Migration 283 — describe + auto-expand) ────────────
// A proving ground's constraint domain is two axes:
//   categories = category ∪ secondary_categories
//   geos       = {city,state} ∪ member_geos, or a single "unconstrained"
//                slot (city null) when the anchor city is blank.
// The ID card renders this domain; the profile strip enumerates one
// establishment slot per (category × geo × focus).
interface PgDomain {
  categories: string[];
  geos: Array<{ city: string | null; state: string | null }>;
}

interface PgProfileSlot {
  category: string;
  city: string | null;
  state: string | null;
  focus: 'emerging' | 'competitive';
  status: 'pending' | 'inflight' | 'draft' | 'active';
  profileId?: string;
  coveredByFallback: boolean;
}

function pgDomainOf(
  camp: {
    category?: string | null;
    city?: string | null;
    state?: string | null;
    secondary_categories?: string[] | null;
    member_geos?: unknown;
  } | null | undefined,
): PgDomain {
  const trim = (v?: string | null) => (v ?? '').trim();
  const categories = [camp?.category, ...(camp?.secondary_categories ?? [])]
    .map(trim)
    .filter(Boolean)
    .filter((v, i, a) => a.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i);
  const memberGeos = (
    (Array.isArray(camp?.member_geos) ? camp!.member_geos : []) as Array<{
      city?: string;
      state?: string | null;
    }>
  )
    .map((g) => ({ city: trim(g.city), state: trim(g.state) || null }))
    .filter((g) => g.city)
    .filter(
      (g, i, a) =>
        a.findIndex(
          (x) =>
            x.city.toLowerCase() === g.city.toLowerCase() &&
            (x.state ?? '').toLowerCase() === (g.state ?? '').toLowerCase(),
        ) === i,
    );
  const geos = trim(camp?.city)
    ? [{ city: trim(camp?.city), state: trim(camp?.state) || null }, ...memberGeos]
    : [{ city: null, state: null }];
  return { categories, geos };
}

// Priority ordering for the promote panel: the list reads top-to-bottom
// in work order — un-promoted high-priority rows first, everything else
// keeps the queue's order (stable sort). `priority` (high/normal) is the
// operator-set queue flag; distinct from discovery's business_seek_priority.
const promoteRank = (e: ProspectQueueEntry) =>
  !e.seed_id && e.priority === 'high' ? 0 : 1;

// Enrichment campaign lane menu — grouped by write target (location /
// category / national). Each item is one workspace the lane exposes: local
// market packets, the category-set sweep, or a national ('__all__') packet.
interface EnrichLaneItem {
  key: string;
  title: string;
  sub: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function EnrichLaneMenu({
  label,
  icon,
  open,
  onToggle,
  items,
}: {
  label: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  items: EnrichLaneItem[];
}) {
  return (
    <div className="relative">
      <button
        onClick={onToggle}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 disabled:opacity-50 dark:bg-violet-900/20 dark:text-violet-300 dark:border-violet-800"
      >
        {icon}
        {label}
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            className="fixed inset-0 z-10 cursor-default"
            onClick={onToggle}
          />
          <div className="absolute right-0 z-20 mt-1 w-80 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:bg-neutral-800 dark:border-neutral-700">
            {items.map((item) => (
              <button
                key={item.key}
                onClick={item.onClick}
                disabled={item.disabled || item.busy}
                className="w-full px-3 py-2 text-left hover:bg-violet-50 disabled:opacity-50 dark:hover:bg-violet-900/20"
              >
                <span className="flex items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-200">
                  {item.busy && <Loader2 className="w-3 h-3 animate-spin" />}
                  {item.title}
                </span>
                <span className="mt-0.5 block text-[10px] text-gray-500 dark:text-gray-400">{item.sub}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function ProvingGroundCockpitClient({ campaignId }: Props) {
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [children, setChildren] = useState<CampaignLineageEntry[]>([]);
  const [funnel, setFunnel] = useState<CohortFunnelResponse | null>(null);
  const [dueToday, setDueToday] = useState<ProspectQueueEntry[]>([]);
  const [attachable, setAttachable] = useState<CampaignLineageEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<CockpitTab>('preflight');
  // Anchor from a deep link that must be revealed (tab switch) before the
  // browser can scroll to it.
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  const [attachId, setAttachId] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [verdictBusy, setVerdictBusy] = useState<string | null>(null);
  const [gapFormOpen, setGapFormOpen] = useState(false);
  const [gapBusy, setGapBusy] = useState(false);
  const [gapForm, setGapForm] = useState<{ field: string; description: string; severity: 'critical' | 'important' | 'minor'; resolver: 'self' | 'staff' | 'developer' }>({
    field: '', description: '', severity: 'important', resolver: 'self',
  });

  // Category market enrichment status for this proving ground's (category, city, state)
  const [marketStatus, setMarketStatus] = useState<any | null>(null);
  // Deploy-sequence lane coverage — the remaining enrichment slots this PG
  // can deploy (local location + both national rows), shown as the ordered
  // checklist strip in the enrichment block.
  const [laneStatus, setLaneStatus] = useState<{
    localLocation: any | null;
    nationalCategory: any | null;
    nationalLocation: any | null;
  } | null>(null);
  const [enrichBusy, setEnrichBusy] = useState(false);
  const [enrichResult, setEnrichResult] = useState<string | null>(null);
  const [enrichError, setEnrichError] = useState<string | null>(null);

  // Directory enrichment lane — create a category/location enrichment
  // campaign prefilled with this proving ground's market and attach it as a
  // child (the attach guard accepts directory_enrichment children).
  const [enrichCampaignBusy, setEnrichCampaignBusy] = useState<'category' | 'location' | 'national' | 'national-location' | null>(null);
  const [enrichMenuOpen, setEnrichMenuOpen] = useState<'location' | 'category' | 'national' | null>(null);
  const [enrichCampaignError, setEnrichCampaignError] = useState<string | null>(null);
  const [enrichCampaignCreated, setEnrichCampaignCreated] = useState<{ id: string; title: string | null; existed?: boolean } | null>(null);
  // Shelf sweep — one-click coverage for the PG's full category × market
  // domain (declared ∪ per-prospect categories incl. secondaries).
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepResult, setSweepResult] = useState<{ summary: string; campaignId?: string; campaignCreated?: boolean } | null>(null);
  const [sweepError, setSweepError] = useState<string | null>(null);

  // Public copy — the market SEO the enrichment feeds the public category×city
  // surfaces (meta title / description / keywords). Viewer + operator override
  // with the same semantics as the category-enrichment markets page: blank
  // override keeps the composed copy, Reset clears an existing override.
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyEditing, setCopyEditing] = useState(false);
  const [copySaving, setCopySaving] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [ovMetaTitle, setOvMetaTitle] = useState('');
  const [ovDescription, setOvDescription] = useState('');
  const [ovKeywords, setOvKeywords] = useState('');
  const [resetMetaTitle, setResetMetaTitle] = useState(false);
  const [resetDescription, setResetDescription] = useState(false);
  const [resetKeywords, setResetKeywords] = useState(false);

  // Discovery prospects — loaded on demand from the attached intelligence
  // campaigns' intelligence_discovery audits.
  const [prospectsLoading, setProspectsLoading] = useState(false);
  const [prospectsLoaded, setProspectsLoaded] = useState(false);
  const [prospectsError, setProspectsError] = useState<string | null>(null);
  const [discoveryAudits, setDiscoveryAudits] = useState<Array<{ childId: string; childTitle: string; audit: Audit }>>([]);
  const gapLogRef = useRef<HTMLDivElement | null>(null);

  // Queue awareness — the PG's tree-scoped prospect queue, raw entries.
  // Drives the promote panel + worklist, and is handed to the discovery
  // prospects list so already-queued businesses render "In queue" instead
  // of Queue/Verify/Campaign.
  const [queueEntries, setQueueEntries] = useState<ProspectQueueEntry[]>([]);

  // Promote to listings (preflight step 2) — selective seeding of tree-scoped
  // queue entries via proving-ground-seed. Hold-priority prospects default to
  // unchecked so analysts' holds are not promoted by accident.
  const [promoteEntries, setPromoteEntries] = useState<ProspectQueueEntry[]>([]);
  const [promoteSelected, setPromoteSelected] = useState<Set<string>>(new Set());
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [promoteResult, setPromoteResult] = useState<string | null>(null);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [priorityBusy, setPriorityBusy] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState<string | null>(null);
  const [resolveEntry, setResolveEntry] = useState<ProspectQueueEntry | null>(null);

  // Profile readiness (coverage §state-model) — one establishment slot per
  // (domain category × domain geo × focus), sourced from the same coverage
  // endpoint as the /coverage page. A PG can exist with no active profile
  // (manual create, queue grouping, retired profile) — this strip makes
  // every gap in the declared domain visible before an operator hits the
  // establishment-before-discovery create guard.
  const [profileSlots, setProfileSlots] = useState<PgProfileSlot[] | null>(null);

  // Stage distribution (stage-culture fit §6.2) — authoritative counts from
  // the dedicated endpoint: includes dismissed rows, dedupes AC84 double
  // graduations, and counts business grandchildren the queue can't see.
  const [stageDist, setStageDist] = useState<StageDistribution | null>(null);
  // The queue payload is capped at 200 rows — the promote list can be
  // partial even though the endpoint's distribution counts are complete.
  const [queueTruncated, setQueueTruncated] = useState(false);

  // Per-row dismiss — removes a prospect from the promote list and the
  // worklist (status='dismissed'). Inline reason picker; rows already
  // promoted (seed_id set) are not dismissible here — the published listing
  // needs the directory panel, not a queue status flip.
  const [dismissId, setDismissId] = useState<string | null>(null);
  const [dismissReason, setDismissReason] = useState<ProspectDismissReason>('bad_fit');
  const [dismissBusy, setDismissBusy] = useState(false);

  // Seed delete (promoted rows) — permanent teardown of the minted seed
  // (listing + tenant + tokens + campaign links). The queue stamp is cleared
  // server-side, so the prospect returns to the promote list un-promoted.
  const [deleteSeedTarget, setDeleteSeedTarget] = useState<{ id: string; seedId: string; name: string } | null>(null);
  const [deleteSeedBusy, setDeleteSeedBusy] = useState(false);

  const treeIds = useMemo(
    () => [campaignId, ...children.map((c) => c.id)],
    [campaignId, children],
  );

  // The PG's declared constraint domain (anchor ∪ secondary_categories ∪
  // member_geos) — drives the ID card and the per-slot profile chips.
  const pgDomain = useMemo(() => pgDomainOf(campaign), [campaign]);

  // One card per attached campaign: only its latest discovery run renders.
  // Audits arrive newest-first per child, so the first entry per childId is
  // the latest run — older runs would re-list the same businesses.
  const latestDiscoveryRuns = useMemo(() => {
    const seen = new Set<string>();
    return discoveryAudits.filter((d) => {
      if (seen.has(d.childId)) return false;
      seen.add(d.childId);
      return true;
    });
  }, [discoveryAudits]);

  // Tree-scoped queue refresh — fetches the PG's prospect queue and derives
  // due-today, the promote panel, and the discovery-list queue awareness.
  // Called by load() and by the discovery-prospects reload so "Reload
  // prospects" re-renders already-queued businesses as "In queue".
  const refreshQueue = useCallback(async (ids: string[]) => {
    const queue = await marketingOpsService.listProspectQueue({
      source_campaign_ids: ids,
      // Migration 282 — entries grouped directly into this PG carry
      // proving_ground_id; the API ORs the two linkage columns.
      proving_ground_id: campaignId,
      // campaign_created included: a prospect that graduated to a campaign
      // is exactly the audit-first promotion candidate — it must stay on
      // the promote panel, not vanish from it.
      status: ['queued', 'in_thread', 'hold', 'verify_then_outreach', 'campaign_created'],
      includeCampaigns: true,
      // shelf_enriched flags power the promote panel's enriched badge —
      // selective sweeps can skip prospects whose markets are already covered.
      includeEnrichment: true,
      limit: 200,
    });
    setQueueEntries(queue.entries);
    setQueueTruncated(queue.entries.length >= 200);
    const sorted = queue.entries
      .filter((e) => e.seed_id && e.next_touch_at)
      .sort((a, b) => new Date(a.next_touch_at!).getTime() - new Date(b.next_touch_at!).getTime());
    setDueToday(sorted.slice(0, 10));

    // Promotion panel: every non-dismissed tree prospect — including
    // campaign_created rows, since graduation to campaign + audit is the
    // pre-condition for promotion, not an exit. Duplicate identities (same
    // business + city — legacy rows queued twice around a graduation) are
    // collapsed to the most-advanced row: seeded > campaign_created >
    // live-queue statuses, so the panel can never offer the same business
    // twice (promoting both would mint duplicate listings). Rows without a
    // business_name (category/city scope) are never collapsed.
    const identityRank = (e: ProspectQueueEntry) =>
      e.seed_id ? 3 : e.status === 'campaign_created' ? 2 : 1;
    const byIdentity = new Map<string, ProspectQueueEntry>();
    for (const e of queue.entries) {
      if (e.status === 'dismissed') continue;
      const key = e.business_name
        ? `${e.business_name.toLowerCase().trim()}|${(e.city ?? '').toLowerCase().trim()}`
        : `id:${e.id}`;
      const existing = byIdentity.get(key);
      if (!existing) {
        byIdentity.set(key, e);
      } else if (identityRank(e) > identityRank(existing)) {
        byIdentity.set(key, e);
      }
    }
    const promotable = [...byIdentity.values()];
    promotable.sort((a, b) => promoteRank(a) - promoteRank(b));
    setPromoteEntries(promotable);
    setPromoteSelected(
      new Set(
        promotable
          .filter((e) => !e.seed_id && e.business_seek_priority !== 'hold' && e.campaign_has_business_audit === true)
          .map((e) => e.id),
      ),
    );
  }, [campaignId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const camp = await marketingOpsService.getCampaign(campaignId);
      setCampaign(camp);

      // Load category market enrichment status when proving ground scope is (category, city, state)
      if (
        camp.campaign_category === 'proving_ground' &&
        camp.category &&
        camp.city &&
        camp.state
      ) {
        try {
          const market = await directoryPresenceAdminService.getMarket({
            category: camp.category,
            city: camp.city,
            state: camp.state,
          });
          setMarketStatus(market);
        } catch {
          // Non-blocking: enrichment status is optional observability.
          setMarketStatus(null);
        }

        // Deploy-sequence lanes — the local location row plus both national
        // ('__all__') slots. Same optional-observability posture as
        // marketStatus; each fetch fails soft so one miss can't blank the strip.
        const soft = <T,>(p: Promise<T>) => p.catch(() => null as T | null);
        Promise.all([
          soft(placesBrowsePublicService.getLocationEnrichment(camp.city, camp.state)),
          soft(directoryPresenceAdminService.getMarket({ category: camp.category, city: '__all__', state: '__all__' })),
          soft(placesBrowsePublicService.getLocationEnrichment('__all__', '__all__')),
        ]).then(([localLocation, nationalCategory, nationalLocation]) => {
          setLaneStatus({ localLocation, nationalCategory, nationalLocation });
        });
      }

      // Profile readiness — reuse the coverage endpoint (same data the
      // /coverage page renders) and enumerate one establishment slot per
      // (domain category × domain geo × focus). coveredByFallback mirrors
      // resolve()'s city-agnostic/cross-city fallback chain: a missing city
      // slot only blocks discovery when NO active profile exists for the
      // category.
      if (camp.campaign_category === 'proving_ground' && camp.category) {
        const domain = pgDomainOf(camp);
        marketingOpsService.getIntelligenceCoverage()
          .then((cov) => {
            const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();
            const next: PgProfileSlot[] = [];
            for (const catName of domain.categories) {
              const catRow = cov.categories.find(
                (c) => norm(c.category_name) === norm(catName) || norm(c.category_key) === norm(catName),
              );
              for (const geo of domain.geos) {
                for (const focus of ['emerging', 'competitive'] as const) {
                  const focusSlots = (catRow?.slots ?? []).filter((s) => s.focus === focus);
                  const exact = focusSlots.find((s) => norm(s.city) === norm(geo.city));
                  next.push({
                    category: catName,
                    city: geo.city,
                    state: geo.state,
                    focus,
                    status: exact?.status ?? 'pending',
                    profileId: exact?.profile_id || undefined,
                    coveredByFallback:
                      (!exact || exact.status !== 'active') &&
                      focusSlots.some((s) => s.status === 'active' && norm(s.city) !== norm(geo.city)),
                  });
                }
              }
            }
            setProfileSlots(next);
          })
          .catch(() => setProfileSlots(null));
      } else {
        setProfileSlots(null);
      }

      const childList = camp.children ?? [];
      setChildren(childList);
      const ids = [campaignId, ...childList.map((c) => c.id)];
      const [funnelReport, dist] = await Promise.all([
        directoryPresenceAdminService.getCohortFunnel({ campaignIds: ids }),
        // Read-only roll-up — non-blocking so the cockpit still renders if
        // the endpoint rejects (e.g. non-PG campaign during dev).
        marketingOpsService.getProvingGroundStageDistribution(campaignId).catch(() => null),
        refreshQueue(ids),
      ]);
      setFunnel(funnelReport);
      setStageDist(dist);

      // Attachable = unparented intelligence *discovery prospect* runs
      // (kind = discovery, focus = emerging | competitive) — the same gate
      // as the promote action. Establishment and gold-standards runs
      // produce profiles, not prospects, and are often state/nationwide
      // scoped, so they are excluded here too.
      //
      // Market-scoped: only runs that belong to THIS PG's domain
      // (category ∪ secondary_categories × anchor city ∪ member_geos) are
      // offered. Listing every unparented run let a Milwaukee scan be
      // attached to the Indianapolis PG (2026-10-28 batch-born gap), which
      // rendered another market's prospects in the Discovery panel.
      const intel = await marketingOpsService.listCampaigns({ scope: 'intelligence', limit: 100 });
      const domain = pgDomainOf(camp);
      const discoveryAttachable = intel.items
        .filter((c) =>
          !c.parent_campaign_id
          && !ids.includes(c.id)
          && (c.intelligence_campaign_kind ?? 'discovery') === 'discovery'
          && ['emerging', 'competitive'].includes(c.intelligence_focus ?? 'emerging')
          && campaignMatchesPgDomain(c, domain))
        .map((c) => ({
          id: c.id, title: c.title, business_name: c.business_name, scope: c.scope, stage: c.stage,
          category: c.category, city: c.city, state: c.state, intelligence_focus: c.intelligence_focus,
          created_at: c.created_at,
        }));

      // Mixed PGs (no fixed geography) also accept direct business children
      // (culture-fit §6.5 — the backend guard allows scope='business' only
      // when the PG has no city).
      let businessAttachable: typeof discoveryAttachable = [];
      if (!camp.city) {
        const biz = await marketingOpsService.listCampaigns({ scope: 'business', limit: 100 });
        businessAttachable = biz.items
          .filter((c) => !c.parent_campaign_id && !ids.includes(c.id))
          .map((c) => ({
            id: c.id, title: c.title, business_name: c.business_name, scope: c.scope, stage: c.stage,
            category: c.category, city: c.city, state: c.state, intelligence_focus: c.intelligence_focus,
            created_at: c.created_at,
          }));
      }
      setAttachable([...discoveryAttachable, ...businessAttachable]);
    } catch (err: any) {
      setError(err.message || 'Failed to load proving ground');
    } finally {
      setLoading(false);
    }
  }, [campaignId, refreshQueue]);

  useEffect(() => { load(); }, [load]);

  const handleAttach = async () => {
    if (!attachId) return;
    setAttaching(true);
    try {
      await marketingOpsService.attachProvingGroundChild(campaignId, attachId);
      setAttachId('');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to attach child');
    } finally {
      setAttaching(false);
    }
  };

  const handleDetach = async (childId: string) => {
    try {
      await marketingOpsService.detachProvingGroundChild(campaignId, childId);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to detach child');
    }
  };

  const handleEnrichMarket = async () => {
    if (!campaign || campaign.campaign_category !== 'proving_ground' || !campaign.category || !campaign.city || !campaign.state) {
      setEnrichError('Campaign is missing category/city/state for market enrichment');
      return;
    }
    setEnrichBusy(true);
    setEnrichError(null);
    setEnrichResult(null);
    try {
      const result = await directoryPresenceAdminService.enrichMarket({
        category: campaign.category,
        city: campaign.city,
        state: campaign.state,
      });
      setEnrichResult(
        `Market enriched: ${result.listingsEnriched} listing${result.listingsEnriched === 1 ? '' : 's'} enriched, ${result.listingsSkipped} skipped.`
      );
      await load();
    } catch (err: any) {
      setEnrichError(err.message || 'Failed to enrich market');
    } finally {
      setEnrichBusy(false);
    }
  };

  // Directory enrichment lane — spawn a category- or location-scope
  // enrichment campaign prefilled with this market and attach it as a child.
  // kind='national' is the category lane at the '__all__' sentinel — the
  // packet the bare /place/category/<slug> page reads; 'national-location'
  // is the location lane at '__all__' (the national coverage page). City
  // markets never fall back to these — each needs its own packet. National
  // kinds need no city/state; 'national' still needs the category.
  const handleCreateEnrichmentCampaign = async (kind: 'category' | 'location' | 'national' | 'national-location') => {
    if (!campaign || campaign.campaign_category !== 'proving_ground') {
      setEnrichCampaignError('Campaign is not a proving ground');
      return;
    }
    const isNationalKind = kind === 'national' || kind === 'national-location';
    if (!isNationalKind && (!campaign.city || !campaign.state)) {
      setEnrichCampaignError('Campaign is missing city/state for enrichment');
      return;
    }
    if (kind !== 'location' && kind !== 'national-location' && !campaign.category) {
      setEnrichCampaignError('Campaign is missing category for category enrichment');
      return;
    }
    setEnrichMenuOpen(null);
    setEnrichCampaignBusy(kind);
    setEnrichCampaignError(null);
    setEnrichCampaignCreated(null);
    try {
      const { campaign: created, created: wasCreated } = await marketingOpsService.createEnrichmentCampaign({
        kind: kind === 'national' ? 'category' : kind === 'national-location' ? 'location' : kind,
        category: kind === 'location' || kind === 'national-location' ? undefined : campaign.category ?? undefined,
        city: isNationalKind ? '__all__' : campaign.city!,
        state: isNationalKind ? '__all__' : (campaign.state ?? undefined),
        parentCampaignId: campaignId,
      });
      setEnrichCampaignCreated({ id: created.id, title: created.title, existed: !wasCreated });
      await load();
    } catch (err: any) {
      setEnrichCampaignError(err.message || 'Failed to create enrichment campaign');
    } finally {
      setEnrichCampaignBusy(null);
    }
  };

  // Shelf sweep — fills every uncovered (category × market) in the PG's
  // domain: declared categories × declared geos plus each queue prospect's
  // own categories (incl. secondaries) × its market. Deterministic enrich
  // runs where a profile exists; the residual goes into one spawned
  // directory_enrichment child carrying the market set.
  const handleShelfSweep = async (queueEntryIds?: string[]) => {
    if (!campaign || campaign.campaign_category !== 'proving_ground') return;
    setSweepBusy(true);
    setSweepError(null);
    setSweepResult(null);
    try {
      const report = await marketingOpsService.enrichShelfSweep(campaignId, { queueEntryIds });
      const count = (s: string) => report.categoryMarkets.filter((m) => m.status === s).length;
      const locEnriched = report.locationMarkets.filter((m) => m.status === 'enriched').length;
      const parts = [
        `${report.categoryMarkets.length} category markets`,
        `${count('covered')} already AI-enriched`,
        `${count('baseline')} baseline rows`,
        `${count('enriched')} enriched now`,
        `${count('campaign_exists')} already have a campaign`,
        `${report.needsAi.length} queued into set campaign`,
      ];
      if (locEnriched) parts.push(`${locEnriched} location${locEnriched === 1 ? '' : 's'} enriched`);
      if (count('error') || count('skipped')) parts.push(`${count('error') + count('skipped')} failed/skipped`);
      if (report.nationalLocation?.status === 'error') parts.push('national refresh failed');
      setSweepResult({
        summary: parts.join(' · '),
        campaignId: report.sweepCampaign?.id,
        campaignCreated: report.sweepCampaign?.created,
      });
      await load();
    } catch (err: any) {
      setSweepError(err.message || 'Shelf sweep failed');
    } finally {
      setSweepBusy(false);
    }
  };

  // ─── Public copy (market SEO) — view + operator override ────────────────

  const openCopyEditor = () => {
    if (!marketStatus) return;
    setOvMetaTitle(marketStatus.override?.metaTitle || '');
    setOvDescription(marketStatus.override?.description || '');
    setOvKeywords((marketStatus.override?.keywords || []).join(', '));
    setResetMetaTitle(false);
    setResetDescription(false);
    setResetKeywords(false);
    setCopyError(null);
    setCopyEditing(true);
  };

  const handleSaveCopy = async () => {
    if (!marketStatus) return;
    setCopySaving(true);
    setCopyError(null);
    try {
      const keywords = ovKeywords.split(',').map((k) => k.trim()).filter(Boolean);
      const updated = await directoryPresenceAdminService.overrideMarket(
        marketStatus.categoryKey,
        marketStatus.city,
        marketStatus.state,
        {
          operator_override_description: ovDescription.trim() || undefined,
          operator_override_meta_title: ovMetaTitle.trim() || undefined,
          operator_override_keywords: keywords.length > 0 ? keywords : undefined,
          reset_description: resetDescription,
          reset_meta_title: resetMetaTitle,
          reset_keywords: resetKeywords,
        },
      );
      setMarketStatus(updated);
      setCopyEditing(false);
    } catch (err: any) {
      setCopyError(err.message || 'Failed to save copy overrides');
    } finally {
      setCopySaving(false);
    }
  };

  const handleVerdict = async (group: PotentialDuplicateSeed, verdict: 'same_entity' | 'distinct') => {
    const key = group.seedIds.join(',');
    setVerdictBusy(key);
    setError(null);
    try {
      await directoryPresenceAdminService.recordDedupVerdict({
        seedIds: group.seedIds,
        matchKey: group.matchKey,
        verdict,
        mergeInto: verdict === 'same_entity' ? group.seedIds[0] : undefined,
      });
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to record verdict');
    } finally {
      setVerdictBusy(null);
    }
  };

  // ─── Selective promotion (preflight step 2) ─────────────────────────────

  const togglePromote = (id: string) => {
    setPromoteSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Select-all covers EVERY row in the panel, not just the unseeded ones.
  // Filtering to `!seed_id` made the control a no-op on a queue that was
  // already 87/90 draft-seeded, while the button still said "select all".
  const toggleAllPromote = () => {
    const selectable = promoteEntries.filter((e) => e.status !== 'dismissed');
    const allSelected = selectable.length > 0 && selectable.every((e) => promoteSelected.has(e.id));
    setPromoteSelected(allSelected ? new Set() : new Set(selectable.map((e) => e.id)));
  };

  // Two explicit actions instead of one status-aware button. "Select all"
  // covers the whole queue, and a single Promote that silently published the
  // 87 draft-seeded rows would be a live-listing landmine (2026-10-28).
  //   createDrafts  — unseeded rows only (preflight step 2, draft-first)
  //   publishDrafts — draft-seeded rows only (the separate full-push step)
  const handleCreateDrafts = async () => {
    const ids = [...promoteSelected];
    if (ids.length === 0) return;
    const unseeded = promoteEntries
      .filter((e) => ids.includes(e.id) && !e.seed_id)
      .map((e) => e.id);
    if (unseeded.length === 0) {
      setPromoteResult('Nothing to create — every selected prospect already has a seed.');
      return;
    }
    setPromoteBusy(true);
    setPromoteError(null);
    setPromoteResult(null);
    try {
      const seedBatch = `pg-${campaignId}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
      const result = await directoryPresenceAdminService.provingGroundSeed(unseeded, seedBatch);
      setPromoteResult(
        `Draft seeds: ${result.created.length} created, ${result.skipped.length} skipped, ${result.failed.length} failed.`,
      );
      await load();
    } catch (err: any) {
      setPromoteError(err.message || 'Failed to create draft seeds');
    } finally {
      setPromoteBusy(false);
    }
  };

  const handlePublishDrafts = async () => {
    const ids = [...promoteSelected];
    if (ids.length === 0) return;
    // Draft-only. Published/invited/claimed seeds are already live — including
    // them made "select all" read as 28 publishes when nothing was a draft.
    const seeded = [...new Set(
      promoteEntries
        .filter((e) => ids.includes(e.id) && e.seed_id && e.seed_status === 'draft')
        .map((e) => e.seed_id as string),
    )];
    if (seeded.length === 0) {
      setPromoteResult('Nothing to publish — no selected prospect has a draft seed (published/invited seeds are already live).');
      return;
    }
    // This button makes listings live. Confirm the blast radius explicitly —
    // "select all" on a draft-heavy queue is 87 publishes.
    if (typeof window !== 'undefined'
      && !window.confirm(`Publish ${seeded.length} listing${seeded.length === 1 ? '' : 's'} live? This makes them public immediately.`)) {
      return;
    }
    setPromoteBusy(true);
    setPromoteError(null);
    setPromoteResult(null);
    try {
      let published = 0;
      let publishFailed = 0;
      for (const seedId of seeded) {
        try {
          await directoryPresenceAdminService.publishSeed(seedId);
          published += 1;
        } catch {
          publishFailed += 1;
        }
      }
      setPromoteResult(
        `Published ${published} seed${published === 1 ? '' : 's'}` +
          (publishFailed ? `, ${publishFailed} failed` : '') + '.',
      );
      await load();
    } catch (err: any) {
      setPromoteError(err.message || 'Failed to publish draft seeds');
    } finally {
      setPromoteBusy(false);
    }
  };

  // Per-row priority toggle — the "prioritize" step's control. `priority`
  // (high/normal) is the queue's own flag; high rows float to the top of
  // this list and the queue page. Patchable on open statuses only
  // (queued / verify_then_outreach — the service 409s anything else).
  const handleTogglePriority = async (entry: ProspectQueueEntry) => {
    const next: ProspectPriority = entry.priority === 'high' ? 'normal' : 'high';
    setPriorityBusy(entry.id);
    setPromoteError(null);
    try {
      await marketingOpsService.updateProspectQueue(entry.id, { priority: next });
      const bump = (e: ProspectQueueEntry) => (e.id === entry.id ? { ...e, priority: next } : e);
      setQueueEntries((prev) => prev.map(bump));
      setPromoteEntries((prev) => {
        const list = prev.map(bump);
        list.sort((a, b) => promoteRank(a) - promoteRank(b));
        return list;
      });
    } catch (err: any) {
      setPromoteError(err.message || 'Failed to update priority');
    } finally {
      setPriorityBusy(null);
    }
  };

  // Graduate a prospect to a campaign — the same create the queue page
  // exposes (createCampaignFromQueue replays the discovery snapshot through
  // deriveBusinessCampaign, idempotent on repeat clicks). Once the row has
  // a campaign + business audit it becomes promotable. verify_then_outreach
  // rows are gated server-side (409) — verification must be resolved first,
  // so those rows link to the queue's verify tab instead of offering create.
  const handleCreateCampaign = async (entry: ProspectQueueEntry) => {
    setCreatingId(entry.id);
    setPromoteError(null);
    try {
      await marketingOpsService.createCampaignFromQueue(entry.id);
      await load();
    } catch (err: any) {
      setPromoteError(err.message || 'Failed to create campaign');
    } finally {
      setCreatingId(null);
    }
  };

  // Gate a queued prospect behind the verification call — mirrors the queue
  // page's Verify action (status → verify_then_outreach). The Resolve action
  // opens the shared modal so the captured NAP lands on the queue row and
  // follows the prospect into its campaign on promotion.
  const handleRequestVerification = async (id: string) => {
    setVerifyBusy(id);
    setPromoteError(null);
    try {
      await marketingOpsService.requestVerification(id);
      await load();
    } catch (err: any) {
      setPromoteError(err.message || 'Failed to request verification');
    } finally {
      setVerifyBusy(null);
    }
  };

  // Dismiss removes a prospect from the promote list and the worklist
  // (status='dismissed' — idempotent, row retained as history; viewable on
  // the queue page under the dismissed filter).
  const handleDismiss = async (id: string) => {
    setDismissBusy(true);
    setError(null);
    try {
      await marketingOpsService.dismissProspectQueue(id, dismissReason);
      setDismissId(null);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to dismiss prospect');
    } finally {
      setDismissBusy(false);
    }
  };

  // Delete a promoted seed — permanent teardown; the backend clears the
  // queue stamp so the prospect returns to the promote list un-promoted.
  const handleDeleteSeed = async () => {
    if (!deleteSeedTarget) return;
    setDeleteSeedBusy(true);
    setError(null);
    try {
      const result = await directoryPresenceAdminService.deleteSeed(deleteSeedTarget.seedId);
      if (result?.deleted === false) {
        setError(
          result.reason === 'seed_already_claimed'
            ? 'Seed already claimed by a customer — delete refused. Use suppress on the seed workspace instead.'
            : `Delete failed: ${result.reason ?? 'unknown reason'}`,
        );
      } else {
        setPromoteResult(`Seed deleted — ${deleteSeedTarget.name} returned to the promote list.`);
      }
      setDeleteSeedTarget(null);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to delete seed');
    } finally {
      setDeleteSeedBusy(false);
    }
  };

  const handleAppendGap = async () => {
    setGapBusy(true);
    setError(null);
    try {
      await marketingOpsService.appendGapLog(campaignId, gapForm);
      setGapForm({ field: '', description: '', severity: 'important', resolver: 'self' });
      setGapFormOpen(false);
      const camp = await marketingOpsService.getCampaign(campaignId);
      setCampaign(camp);
    } catch (err: any) {
      setError(err.message || 'Failed to log gap');
    } finally {
      setGapBusy(false);
    }
  };

  // Load the businesses the attached intelligence (discovery) campaigns found.
  // Discovery results live on the child campaign as intelligence_discovery
  // audits (audit_data.discovered_businesses) — fetch each child's detail and
  // collect those audits, newest first. Every run stays loaded (the card's
  // focus-parity siblingAudits lookup scans a campaign's prior runs for the
  // opposite-focus ledger), but the panel renders only the latest run per
  // campaign via latestDiscoveryRuns — re-runs supersede, not accumulate.
  const loadDiscoveryProspects = useCallback(async () => {
    if (children.length === 0) return;
    setProspectsLoading(true);
    setProspectsError(null);
    try {
      // Refresh queue awareness alongside the audit pull — prospects that
      // landed in the queue since the last load must render "In queue"
      // instead of the Queue/Verify/Campaign actions. Non-blocking: a queue
      // read failure keeps the last-known awareness rather than blocking
      // the discovery list.
      const [details] = await Promise.all([
        Promise.all(children.map((c) => marketingOpsService.getCampaign(c.id))),
        refreshQueue(treeIds).catch(() => {}),
      ]);
      const found: Array<{ childId: string; childTitle: string; audit: Audit }> = [];
      children.forEach((child, i) => {
        const detail = details[i];
        const audits = (detail?.audits ?? [])
          .filter((a) => a.platform === 'intelligence_discovery' && a.audit_data && typeof a.audit_data === 'object' && 'discovered_businesses' in a.audit_data)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        for (const audit of audits) {
          found.push({
            childId: child.id,
            childTitle: child.title || child.business_name || child.id,
            audit,
          });
        }
      });
      setDiscoveryAudits(found);
      setProspectsLoaded(true);
      if (found.length === 0) {
        setProspectsError('No discovery results on the attached intelligence campaign(s) — run the discovery prompt first, then reload.');
      }
    } catch (err: any) {
      setProspectsError(err.message || 'Failed to load discovery prospects');
    } finally {
      setProspectsLoading(false);
    }
  }, [children, refreshQueue, treeIds]);

  // Log a gap against a specific prospect: prefill the campaign gap form with
  // the prospect identity so the entry lands on the proving ground's
  // append-only gap log (spec §4.5) with full context.
  const handleProspectGap = useCallback((bizName: string, bizCity?: string, bizState?: string) => {
    const where = [bizCity, bizState].filter(Boolean).join(', ');
    setGapForm({
      field: `prospect.${bizName}`,
      description: where ? `${bizName} (${where}) — ` : `${bizName} — `,
      severity: 'important',
      resolver: 'self',
    });
    setGapFormOpen(true);
    setProspectsError(null);
    requestAnimationFrame(() => gapLogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, []);

  // Deep links (#queue / #prospects / #children) select the owning tab, then
  // scroll to the anchor. The campaign gate defers the first pass until the
  // panels exist; a ref keeps later reloads from re-snapping the operator's
  // chosen tab.
  const applyHash = useCallback(() => {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const target = HASH_TABS[hash];
    if (target) setTab(target);
    setPendingAnchor(hash);
  }, []);

  const hashAppliedRef = useRef(false);
  useEffect(() => {
    if (!campaign || hashAppliedRef.current) return;
    hashAppliedRef.current = true;
    applyHash();
  }, [campaign, applyHash]);

  useEffect(() => {
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [applyHash]);

  useEffect(() => {
    if (!pendingAnchor) return;
    const el = document.getElementById(pendingAnchor);
    if (el) {
      el.scrollIntoView({ block: 'start' });
      setPendingAnchor(null);
    } else if (!HASH_TABS[pendingAnchor]) {
      // Anchor lives outside the tabs and isn't rendered (e.g. #enrich on a
      // PG with no market) — drop it instead of retrying on every tab change.
      setPendingAnchor(null);
    }
  }, [pendingAnchor, tab]);

  if (loading && !campaign) {
    return (
      <div className="flex items-center justify-center py-16 text-gray-500 dark:text-gray-500">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading proving ground…
      </div>
    );
  }

  if (!campaign) {
    return <div className="text-sm text-red-600 dark:text-red-400 py-8">{error ?? 'Campaign not found'}</div>;
  }

  const combined = funnel?.combined;
  const gates = combined?.gates ?? [];
  const dupGroups = funnel?.potentialDuplicateSeeds ?? [];

  // Tab strip model. The counts are the "where is the work" signals:
  // unresolved duplicate groups block preflight step 1, the un-promoted
  // prospects are the promotion queue, and the attached campaigns feed the
  // discovery pull.
  const COCKPIT_TABS: Array<{ key: CockpitTab; label: string; count: number; warn?: boolean }> = [
    { key: 'preflight', label: 'Preflight checklist', count: dupGroups.length, warn: true },
    { key: 'promote', label: 'Promote to listings', count: promoteEntries.filter((e) => !e.seed_id).length },
    { key: 'communications', label: 'Communications', count: promoteEntries.length },
    { key: 'vast', label: 'VAST', count: promoteEntries.filter((e) => e.seed_id).length },
    { key: 'discovery', label: 'Discovery prospects', count: children.length },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900 dark:text-white">
                {campaign.title || `${campaign.category ?? 'Proving Ground'} · ${campaign.city ?? ''}`}
              </h1>
              <span className="rounded bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300 px-2 py-0.5 text-[10px] font-semibold uppercase">
                proving ground
              </span>
              <span className="rounded bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300 px-2 py-0.5 text-[10px] font-medium">
                {campaign.stage}
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
              {[campaign.category, campaign.city, campaign.state].filter(Boolean).join(' · ')}
              {' '}· {children.length} intelligence campaign{children.length !== 1 ? 's' : ''} attached
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/settings/admin/marketing-ops/queue"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-600 rounded-lg hover:bg-teal-700"
            >
              <Phone className="w-3.5 h-3.5" />
              Open Worklist
            </Link>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* ID card — the constraint attributes that drive every behavior on
            this page. The declared domain is two axes: categories (anchor ∪
            secondary_categories) × geos (anchor ∪ member_geos, or
            unconstrained when city is blank). Out-of-domain members widen
            the domain automatically (describe + auto-expand). */}
        <div className="mt-3 rounded-lg border border-gray-100 dark:border-neutral-700 bg-gray-50/60 dark:bg-neutral-900/40 px-3 py-2">
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-1.5">
            <div title="Which domain axis this PG proves on — city = one market, category = spans cities.">
              <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">Scope</dt>
              <dd className="text-xs font-medium text-gray-800 dark:text-gray-200">{campaign.scope ?? '—'}</dd>
            </div>
            <div
              title={`Market identity — required. Drives the profile chips below, market enrichment, and the duplicate-signature match. Domain: ${pgDomain.categories.join(', ')}`}
            >
              <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">
                {pgDomain.categories.length > 1 ? 'Categories' : 'Category'}
              </dt>
              <dd className="text-xs font-medium text-gray-800 dark:text-gray-200">
                {pgDomain.categories[0] ?? '—'}
                {pgDomain.categories.length > 1 && (
                  <span className="text-gray-500 dark:text-gray-500"> +{pgDomain.categories.length - 1}</span>
                )}
              </dd>
            </div>
            <div
              title={`Declared geo domain${pgDomain.geos[0]?.city ? ': ' + pgDomain.geos.map((g) => [g.city, g.state].filter(Boolean).join(', ')).join(' · ') : ' — unconstrained (nationwide)'}. Auto-expands when out-of-domain members are grouped in.`}
            >
              <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">
                {pgDomain.geos.length > 1 ? 'Cities' : 'City'}
              </dt>
              <dd className="text-xs font-medium text-gray-800 dark:text-gray-200">
                {pgDomain.geos[0]?.city ?? 'nationwide'}
                {pgDomain.geos.length > 1 && (
                  <span className="text-gray-500 dark:text-gray-500"> +{pgDomain.geos.length - 1}</span>
                )}
              </dd>
            </div>
            <div title="State qualifier for the anchor market and for profile slot matching.">
              <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">State</dt>
              <dd className="text-xs font-medium text-gray-800 dark:text-gray-200">{campaign.state ?? '—'}</dd>
            </div>
            <div title={campaign.city
              ? 'Fixed-geography PG — members join through the queue/graduation path; direct business attach is blocked.'
              : 'Mixed PG — no fixed geography; business campaigns may attach directly and queue rows join via proving_ground_id.'}>
              <dt className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">Mode</dt>
              <dd className={`text-xs font-medium ${campaign.city ? 'text-gray-800 dark:text-gray-200' : 'text-teal-700 dark:text-teal-300'}`}>
                {campaign.city ? 'fixed' : 'mixed'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Gate chips */}
        {gates.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-gray-100 dark:border-neutral-700">
            {gates.map((g) => (
              <span
                key={g.gate}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium ${gateChip(g.pass)}`}
                title={`${g.description} — value ${g.value ?? 'n/a'} vs threshold ${g.threshold}`}
              >
                {g.pass === true ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                {g.gate} {GATE_LABELS[g.gate] ? `· ${GATE_LABELS[g.gate]}` : ''}
              </span>
            ))}
            <span className="text-[10px] text-gray-500 ml-1">
              {combined?.grade === 'decision_grade' ? 'decision-grade' : 'directional'} grade
            </span>
          </div>
        )}

        {/* Profile readiness — the PG's one enforcement surface, enumerated
            across the declared domain: one slot per (category × geo × focus).
            Chips mirror the coverage page's 4-state establishment model:
            pending → create the establishment run, inflight → open it,
            draft → activate the profile, active → done. "fallback" means
            resolve() would still succeed via a city-agnostic/other-city
            profile — usable, but flagged for contamination risk. */}
        {profileSlots && profileSlots.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-gray-100 dark:border-neutral-700">
            <span className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">
              Profiles
            </span>
            {profileSlots.slice(0, 12).map((slot, i) => {
              const slotKey = `${slot.category}|${slot.city}|${slot.focus}|${i}`;
              const geoLabel = slot.city || 'nationwide';
              const createHref = (() => {
                const sp = new URLSearchParams();
                sp.set('scope', 'intelligence');
                sp.set('focus', slot.focus);
                sp.set('kind', 'establishment');
                if (slot.category) sp.set('category', slot.category);
                if (slot.city) sp.set('city', slot.city);
                if (slot.state) sp.set('state', slot.state);
                return `/settings/admin/marketing-ops/campaigns/new?${sp.toString()}`;
              })();
              // Prefix the slot identity only on the axes the domain is
              // multi-valued on — single-domain chips stay terse.
              const prefix = [
                pgDomain.categories.length > 1 ? slot.category : null,
                pgDomain.geos.length > 1 ? geoLabel : null,
              ].filter(Boolean).join(' · ');
              const label = (statusWord: string) =>
                `${prefix ? prefix + ' · ' : ''}${slot.focus} · ${statusWord}`;
              const chip = (href: string, className: string, text: string, title: string) => (
                <Link key={slotKey} href={href} title={title}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium ${className}`}>
                  {text}
                </Link>
              );
              if (slot.status === 'active') {
                return chip(
                  '/settings/admin/marketing-ops/intelligence-profiles',
                  'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
                  label('active'),
                  `Active ${slot.focus} profile covers ${slot.category} / ${geoLabel} — discovery runs can be created.`,
                );
              }
              if (slot.status === 'inflight') {
                return chip(
                  `/settings/admin/marketing-ops/campaigns/${slot.profileId}`,
                  'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
                  label('in flight'),
                  `An establishment campaign for ${slot.focus} / ${slot.category} / ${geoLabel} is underway but hasn't produced a profile yet — click to open it.`,
                );
              }
              if (slot.status === 'draft') {
                return chip(
                  '/settings/admin/marketing-ops/intelligence-profiles',
                  'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
                  label('draft'),
                  `A draft ${slot.focus} profile exists for ${slot.category} / ${geoLabel} — click to review & activate it.`,
                );
              }
              // pending
              return chip(
                slot.coveredByFallback
                  ? '/settings/admin/marketing-ops/coverage'
                  : createHref,
                slot.coveredByFallback
                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300'
                  : 'bg-red-50 text-red-700 border border-dashed border-red-300 dark:bg-red-900/20 dark:text-red-300 dark:border-red-800',
                label(slot.coveredByFallback ? 'fallback' : 'missing'),
                slot.coveredByFallback
                  ? `No ${slot.focus} profile scoped to ${slot.category} / ${geoLabel}, but an active one exists elsewhere — discovery resolves it via fallback (cross-market contamination risk). See Coverage.`
                  : `No active ${slot.focus} profile for ${slot.category} / ${geoLabel} — discovery runs can't be created until an establishment campaign produces one. Click to create it.`,
              );
            })}
            {profileSlots.length > 12 && (
              <Link
                href="/settings/admin/marketing-ops/coverage"
                className="text-[10px] font-medium text-gray-500 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-200"
                title="This PG's domain spans more profile slots than fit here — the coverage page shows them all."
              >
                +{profileSlots.length - 12} more → Coverage
              </Link>
            )}
          </div>
        )}

        {/* Market enrichment status line + public copy */}
        {campaign.campaign_category === 'proving_ground' && campaign.category && campaign.city && campaign.state && (
          <div id="enrich" className="mt-3 pt-3 border-t border-gray-100 dark:border-neutral-700 scroll-mt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-gray-500 dark:text-gray-500">
                {marketStatus ? (
                  <span>
                    Market enrichment:{' '}
                    <span className="font-medium text-gray-900 dark:text-white">
                      {marketStatus.triggerSource === 'profile_activated' ? 'auto-fired on profile activation' : marketStatus.triggerSource}
                    </span>{' '}
                    · {new Date(marketStatus.enrichedAt).toLocaleString()}
                    {marketStatus.intelligenceProfileId && (
                      <span className="ml-1">· profile {marketStatus.intelligenceProfileId}</span>
                    )}
                  </span>
                ) : (
                  <span>Market enrichment: not enriched yet</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {marketStatus && (
                  <button
                    onClick={() => { setCopyOpen((o) => !o); setCopyEditing(false); }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700"
                    title="Show the SEO copy this market feeds the public category pages"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Public copy
                  </button>
                )}
                <button
                  onClick={handleEnrichMarket}
                  disabled={enrichBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
                >
                  {enrichBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Enrich Market Listings
                </button>
                <EnrichLaneMenu
                  label="Location"
                  icon={<MapPin className="w-3.5 h-3.5" />}
                  open={enrichMenuOpen === 'location'}
                  onToggle={() => setEnrichMenuOpen(enrichMenuOpen === 'location' ? null : 'location')}
                  items={[
                    {
                      key: 'local',
                      title: `Local — ${campaign.city}, ${campaign.state}`,
                      sub: 'Location enrichment campaign for this market — writes the city location packet',
                      busy: enrichCampaignBusy === 'location',
                      onClick: () => handleCreateEnrichmentCampaign('location'),
                    },
                    {
                      key: 'national',
                      title: 'National — all markets',
                      sub: "National location campaign ('__all__') — writes the platform-wide coverage packet",
                      busy: enrichCampaignBusy === 'national-location',
                      onClick: () => handleCreateEnrichmentCampaign('national-location'),
                    },
                  ]}
                />
                <EnrichLaneMenu
                  label="Category"
                  icon={<GitBranch className="w-3.5 h-3.5" />}
                  open={enrichMenuOpen === 'category'}
                  onToggle={() => setEnrichMenuOpen(enrichMenuOpen === 'category' ? null : 'category')}
                  items={[
                    {
                      key: 'local',
                      title: `Local — ${campaign.city}, ${campaign.state}`,
                      sub: 'Category enrichment campaign for this category market — writes the city category packet',
                      busy: enrichCampaignBusy === 'category',
                      onClick: () => handleCreateEnrichmentCampaign('category'),
                    },
                    {
                      key: 'set',
                      title: 'Set — sweep uncovered markets',
                      sub: "Shelf sweep — one set campaign over every uncovered category × market in this PG's domain",
                      busy: sweepBusy,
                      onClick: () => { setEnrichMenuOpen(null); handleShelfSweep(); },
                    },
                  ]}
                />
                <EnrichLaneMenu
                  label="National"
                  icon={<Globe className="w-3.5 h-3.5" />}
                  open={enrichMenuOpen === 'national'}
                  onToggle={() => setEnrichMenuOpen(enrichMenuOpen === 'national' ? null : 'national')}
                  items={[
                    {
                      key: 'location',
                      title: 'Location — national coverage',
                      sub: "National location campaign ('__all__') — the platform-wide coverage narrative packet (run first — it grounds category packets)",
                      busy: enrichCampaignBusy === 'national-location',
                      onClick: () => handleCreateEnrichmentCampaign('national-location'),
                    },
                    {
                      key: 'category',
                      title: `Category — ${campaign.category}`,
                      sub: "National category campaign ('__all__') — the packet the bare /place/category/<slug> page reads",
                      busy: enrichCampaignBusy === 'national',
                      onClick: () => handleCreateEnrichmentCampaign('national'),
                    },
                  ]}
                />
              </div>
            </div>

            {/* Deploy sequence — ordered lane coverage for this PG.
                local before national, location before category; the shared
                national location row grounds every national category packet. */}
            {laneStatus && (() => {
              const setChild = children.find((c) => (c.title ?? '').includes('Set Enrichment'));
              const marketState = (m: any | null | undefined) =>
                !m
                  ? 'missing' as const
                  : (m.triggerSource === 'campaign_run' || (m.composerVersion ?? 1) >= 2)
                    ? 'done' as const
                    : 'baseline' as const;
              const dateOf = (m: any) => m?.enrichedAt ? new Date(m.enrichedAt).toLocaleDateString() : null;
              const lanes: { key: string; label: string; title?: string; state: 'done' | 'baseline' | 'partial' | 'missing'; detail: string }[] = [
                // Location lanes: the public endpoint doesn't expose
                // provenance — a row means live copy, shown as done.
                { key: 'loc-local', label: 'Local location', state: laneStatus.localLocation ? 'done' : 'missing', detail: dateOf(laneStatus.localLocation) ?? '—' },
                { key: 'cat-local', label: 'Local category', state: marketState(marketStatus), detail: dateOf(marketStatus) ?? '—' },
                {
                  key: 'set', label: 'Set sweep',
                  state: !setChild ? 'missing' : (setChild.audit_count ?? 0) > 0 ? 'done' : 'partial',
                  detail: !setChild ? '—' : (setChild.audit_count ?? 0) > 0 ? 'set ran' : 'set created',
                },
                { key: 'loc-nat', label: 'National location', title: 'Shared national row — re-running its campaign refreshes it for every market', state: laneStatus.nationalLocation ? 'done' : 'missing', detail: dateOf(laneStatus.nationalLocation) ?? '—' },
                { key: 'cat-nat', label: 'National category', state: marketState(laneStatus.nationalCategory), detail: dateOf(laneStatus.nationalCategory) ?? '—' },
              ];
              const nextIdx = lanes.findIndex((l) => l.state !== 'done');
              return (
                <div className="mt-2">
                  <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
                    {lanes.map((l, i) => {
                      const isNext = i === nextIdx;
                      const cls = l.state === 'done'
                        ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400'
                        : isNext
                          ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                          : 'border-gray-200 bg-gray-50 text-gray-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-500';
                      return (
                        <Fragment key={l.key}>
                          {i > 0 && <span className="text-gray-300 dark:text-gray-600 text-[10px]">→</span>}
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${cls}`}
                            title={l.title}
                          >
                            <span className="font-medium">{i + 1} {l.label}</span>
                            <span className="opacity-80">· {isNext ? `next — ${l.detail}` : l.detail}</span>
                          </span>
                        </Fragment>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-gray-400 dark:text-gray-500">
                    Deploy order — local before national, location before category (the shared national location row grounds national category packets).
                  </p>
                </div>
              );
            })()}
            {(enrichCampaignCreated || enrichCampaignError) && (
              <div className="mt-2">
                {enrichCampaignCreated && (
                  <p className="text-xs text-green-700 dark:text-green-400">
                    {enrichCampaignCreated.existed
                      ? 'A matching campaign already exists — re-run it to produce a versioned output: '
                      : 'Enrichment campaign created and attached — '}
                    <Link
                      href={`/settings/admin/marketing-ops/campaigns/${enrichCampaignCreated.id}`}
                      className="font-medium underline"
                    >
                      {enrichCampaignCreated.title || enrichCampaignCreated.id}
                    </Link>
                  </p>
                )}
                {enrichCampaignError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{enrichCampaignError}</p>
                )}
              </div>
            )}

            {/* Public copy panel — effective copy + operator override editor */}
            {copyOpen && marketStatus && (
              <div className="mt-3 rounded-lg border border-gray-200 dark:border-neutral-700 bg-gray-50/50 dark:bg-neutral-900/40 p-3 space-y-3">
                {!copyEditing ? (
                  <>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                        Live on public {marketStatus.categoryName || campaign.category} · {campaign.city} pages
                      </p>
                      <button
                        onClick={openCopyEditor}
                        className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                      >
                        tweak copy
                      </button>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-500 mb-0.5">
                        Meta title · {marketStatus.override?.metaTitle ? 'operator override' : 'composed'}
                      </p>
                      <p className="text-xs font-medium text-gray-800 dark:text-gray-200">{marketStatus.effective?.metaTitle}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-500 mb-0.5">
                        Description · {marketStatus.override?.description ? 'operator override' : 'composed'}
                      </p>
                      <p className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{marketStatus.effective?.description}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-500 mb-1">
                        Keywords · {marketStatus.override?.keywords ? 'operator override' : 'composed'}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {(marketStatus.effective?.keywords || []).map((k: string, i: number) => (
                          <span
                            key={i}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-neutral-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-neutral-700"
                          >
                            {k}
                          </span>
                        ))}
                      </div>
                    </div>
                    {marketStatus.overrideBy && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400">
                        Overridden by {marketStatus.overrideBy} · {marketStatus.overrideAt ? new Date(marketStatus.overrideAt).toLocaleString() : '—'}
                      </p>
                    )}
                    <Link
                      href="/settings/admin/directory/category-enrichment/markets"
                      className="inline-block text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Full market editor →
                    </Link>
                  </>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[10px] text-gray-500">
                      Blank field keeps the composed copy · tick Reset to clear an override and fall back to composed.
                    </p>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-0.5">Composed meta title</label>
                      <div className="p-2 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded text-xs font-mono text-gray-600 dark:text-gray-500">
                        {marketStatus.composed?.metaTitle}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        value={ovMetaTitle}
                        onChange={(e) => setOvMetaTitle(e.target.value)}
                        disabled={resetMetaTitle}
                        maxLength={70}
                        placeholder="Override meta title (≤ 70 chars)"
                        className="flex-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white disabled:bg-gray-100 dark:disabled:bg-neutral-800 disabled:text-gray-500"
                      />
                      <label className="inline-flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-500 whitespace-nowrap">
                        <input type="checkbox" checked={resetMetaTitle} onChange={(e) => setResetMetaTitle(e.target.checked)} />
                        <RotateCcw className="w-3 h-3" /> Reset
                      </label>
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-0.5">Composed description</label>
                      <div className="p-2 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded text-xs font-mono text-gray-600 dark:text-gray-500 whitespace-pre-wrap">
                        {marketStatus.composed?.description}
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <textarea
                        rows={3}
                        value={ovDescription}
                        onChange={(e) => setOvDescription(e.target.value)}
                        disabled={resetDescription}
                        maxLength={1000}
                        placeholder="Override description (≤ 1000 chars)"
                        className="flex-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white disabled:bg-gray-100 dark:disabled:bg-neutral-800 disabled:text-gray-500"
                      />
                      <label className="inline-flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-500 whitespace-nowrap mt-2">
                        <input type="checkbox" checked={resetDescription} onChange={(e) => setResetDescription(e.target.checked)} />
                        <RotateCcw className="w-3 h-3" /> Reset
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        value={ovKeywords}
                        onChange={(e) => setOvKeywords(e.target.value)}
                        disabled={resetKeywords}
                        placeholder="Override keywords (comma-separated, ≤ 15)"
                        className="flex-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white disabled:bg-gray-100 dark:disabled:bg-neutral-800 disabled:text-gray-500"
                      />
                      <label className="inline-flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-500 whitespace-nowrap">
                        <input type="checkbox" checked={resetKeywords} onChange={(e) => setResetKeywords(e.target.checked)} />
                        <RotateCcw className="w-3 h-3" /> Reset
                      </label>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setCopyEditing(false)}
                        className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSaveCopy}
                        disabled={copySaving}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
                      >
                        {copySaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        Save copy
                      </button>
                    </div>
                  </div>
                )}
                {copyError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{copyError}</p>
                )}
              </div>
            )}
          </div>
        )}
        {enrichResult && (
          <div className="mt-2 text-xs text-green-600 dark:text-green-400">{enrichResult}</div>
        )}
        {enrichError && (
          <div className="mt-2 text-xs text-red-600 dark:text-red-400">{enrichError}</div>
        )}

        {/* Shelf sweep — one click covers the PG's full category × market
            domain (declared + per-prospect categories incl. secondaries), not
            just the anchor market. Deterministic where a profile exists; the
            residual set spawns one directory_enrichment child campaign. */}
        {campaign.campaign_category === 'proving_ground' && (
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-neutral-700">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-gray-500 dark:text-gray-500">
                Shelf sweep: enrich every category × market this proving ground covers — including prospect secondary categories and member cities.
              </div>
              <div className="flex items-center gap-2">
                {promoteSelected.size > 0 && (
                  <button
                    onClick={() => handleShelfSweep([...promoteSelected])}
                    disabled={sweepBusy}
                    title="Sweep only the markets the selected prospects cover — their categories × their cities (declared PG markets still sweep too)"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-white dark:bg-neutral-800 border border-emerald-300 dark:border-emerald-700 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 disabled:opacity-50"
                  >
                    {sweepBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                    Sweep {promoteSelected.size} selected
                  </button>
                )}
                <button
                  onClick={() => handleShelfSweep()}
                  disabled={sweepBusy}
                  title="Enrich every uncovered market in this proving ground's domain (deterministic where possible; spawns one enrichment campaign for the rest)"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                >
                  {sweepBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                  Sweep shelf coverage
                </button>
              </div>
            </div>
            {sweepResult && (
              <p className="mt-2 text-xs text-green-700 dark:text-green-400">
                {sweepResult.summary}
                {sweepResult.campaignId && (
                  <>
                    {' — '}
                    <Link
                      href={`/settings/admin/marketing-ops/campaigns/${sweepResult.campaignId}`}
                      className="font-medium underline"
                    >
                      {sweepResult.campaignCreated ? 'set campaign created' : 'markets merged into existing set campaign'}
                    </Link>
                  </>
                )}
              </p>
            )}
            {sweepError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{sweepError}</p>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 px-4 py-2 text-sm text-red-800 dark:text-red-300 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Funnel metrics + due-today */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-3">
            <GitBranch className="w-4 h-4" /> Tree funnel (combined)
          </h2>
          {combined ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['Seeds', combined.metrics.seeds],
                ['NAP verified', combined.metrics.napVerified],
                ['Touches', combined.metrics.touches],
                ['Invites', combined.metrics.invited],
                ['Claimed', combined.metrics.claimed],
                ['CAC est.', combined.metrics.cacEstimate != null ? `$${combined.metrics.cacEstimate.toFixed(0)}` : '—'],
              ].map(([label, val]) => (
                <div key={label as string} className="rounded-lg bg-gray-50 dark:bg-neutral-700/30 px-2 py-2">
                  <div className="text-lg font-bold text-gray-900 dark:text-white">{val}</div>
                  <div className="text-[10px] text-gray-500 dark:text-gray-500">{label}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-500">No funnel data — link seeds via the preflight seeding step.</p>
          )}
          {funnel && (
            <p className="text-[10px] text-gray-500 mt-2">
              {funnel.duplicateSeedCount} unresolved duplicate group{funnel.duplicateSeedCount !== 1 ? 's' : ''}
              {combined?.medianDaysToClaim != null && ` · median ${combined.medianDaysToClaim}d to claim`}
            </p>
          )}
        </div>

        {/* Due today */}
        <div id="worklist" className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 scroll-mt-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-3">
            <ListChecks className="w-4 h-4" /> Due today
          </h2>
          {dueToday.length === 0 ? (
            <p className="text-xs text-gray-500">Nothing due — promote prospects to listings (preflight step 2) to populate the worklist.</p>
          ) : (
            <ul className="space-y-1.5">
              {dueToday.map((e) => {
                const due = e.next_touch_at ? new Date(e.next_touch_at).getTime() <= Date.now() : false;
                return (
                  <li key={e.id} className="flex items-center justify-between text-xs">
                    <Link href="/settings/admin/marketing-ops/queue" className="text-gray-800 dark:text-gray-200 hover:underline">
                      {e.title || e.business_name || 'prospect'}
                    </Link>
                    <span className={`text-[10px] ${due ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-gray-500'}`}>
                      {due ? '● due now' : e.status}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Prospect pipeline — read-only stage distribution across the PG
          tree's business campaigns (stage-culture fit §6.2/§6.4). Counts
          come from the dedicated endpoint, so dismissed rows, AC84
          duplicate graduations, and queue-invisible business grandchildren
          are already correct; each stage chip drills into the filtered
          campaign list. Navigation only — no stage transitions fire here. */}
      {stageDist && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <GitBranch className="w-4 h-4" /> Prospect pipeline
              <span className="text-[10px] font-normal text-gray-500">
                {stageDist.totalInPipeline} business campaign{stageDist.totalInPipeline !== 1 ? 's' : ''} in the tree
              </span>
            </h2>
            <Link
              href={`/settings/admin/marketing-ops/campaigns?proving_ground=${campaignId}`}
              className="text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              all campaigns →
            </Link>
          </div>
          {Object.keys(stageDist.byStage).length === 0 ? (
            <p className="text-xs text-gray-500">
              No graduated campaigns yet — promote prospects to the queue in the Promote to listings tab, then graduate
              them to business campaigns.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {[
                ...STAGE_ORDER.filter((s) => stageDist.byStage[s] != null),
                ...Object.keys(stageDist.byStage).filter((s) => !STAGE_ORDER.includes(s)).sort(),
              ].map((stage) => (
                <Link
                  key={stage}
                  href={`/settings/admin/marketing-ops/campaigns?proving_ground=${campaignId}&stage=${stage}`}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium hover:opacity-80 ${STAGE_COLORS[stage] ?? 'bg-gray-100 text-gray-800 dark:bg-neutral-700 dark:text-gray-300'}`}
                  title={`${STAGE_LABELS[stage] ?? stage} — open these campaigns in the filtered campaign list`}
                >
                  {STAGE_LABELS[stage] ?? stage}
                  <span className="font-bold">{stageDist.byStage[stage]}</span>
                </Link>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 pt-3 border-t border-gray-100 dark:border-neutral-700 text-[10px] text-gray-500 dark:text-gray-500">
            <span>{stageDist.stillInQueue} still in queue</span>
            <span title="Queue prospects with a minted directory seed (queue.seed_id) but no business campaign yet — pre-graduation seeding is distinct from the campaign 'seed' stage">
              · {stageDist.seededPreGraduation} seeded pre-graduation
            </span>
            <span>· {stageDist.dismissed} dismissed</span>
            {queueTruncated && (
              <span className="text-amber-600 dark:text-amber-400">
                · queue list capped at 200 rows — counts above are authoritative, the Promote to listings list may be
                partial
              </span>
            )}
          </div>
        </div>
      )}

      {/* Operational tabs — preflight, promotion, and discovery each own a
          panel so any of them can grow without lengthening the cockpit.
          Deep links (#queue / #prospects / #children) select the owning tab
          before the browser scrolls to the anchor. */}
      <div
        role="tablist"
        aria-label="Proving ground operations"
        className="flex items-center gap-1 overflow-x-auto border-b border-gray-200 dark:border-neutral-700"
      >
        {COCKPIT_TABS.map((t) => (
          <button
            key={t.key}
            id={`cockpit-tab-${t.key}`}
            role="tab"
            aria-selected={tab === t.key}
            aria-controls={`cockpit-panel-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.key
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-200'
            }`}
          >
            {t.label}
            {t.count > 0 && (
              <span className={`ml-1.5 text-xs ${t.warn ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500'}`}>({t.count})</span>
            )}
          </button>
        ))}
        {/* Post-promote handoff: the cockpit births seeds, then cleanup owns
            them — duplicates, thin-seed completeness, and batch recompose.
            Without this the operator has to know the URL. */}
        <Link
          href="/settings/admin/directory/presence-seeds/cleanup"
          title="Post-promote cleanup — duplicates, thin seeds, and batch recompose"
          className="ml-auto mr-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-gray-300"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Cleanup
        </Link>
      </div>

      {tab === 'preflight' && (
        <div role="tabpanel" id="cockpit-panel-preflight" aria-labelledby="cockpit-tab-preflight" className="space-y-6">
        {/* Preflight checklist — PG-01 attaches directly, no triage needed */}
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Preflight checklist (PG-01)</h2>
          <CampaignChecklistTab campaignId={campaignId} currentStage={campaign.stage} />
        </div>

        {/* Duplicate resolution — preflight step 1's data surface */}
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4" /> Duplicate seed groups
          </h2>
          {dupGroups.length === 0 ? (
            <p className="text-xs text-green-700 dark:text-green-400">
              No unresolved duplicate groups — the funnel identity gate is clean.
            </p>
          ) : (
            <ul className="space-y-2">
              {dupGroups.map((g) => (
                <li key={g.seedIds.join(',')} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-900/10 px-3 py-2">
                  <div className="text-xs text-gray-700 dark:text-gray-300">
                    <span className="font-mono text-[10px] uppercase text-gray-500 mr-2">{g.matchKey}</span>
                    {g.names.join('  ↔  ')}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleVerdict(g, 'same_entity')}
                      disabled={verdictBusy === g.seedIds.join(',')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50"
                      title="Same entity — merges identity into the first seed"
                    >
                      {verdictBusy === g.seedIds.join(',') ? <Loader2 className="w-3 h-3 animate-spin" /> : <Link2 className="w-3 h-3" />}
                      Same entity
                    </button>
                    <button
                      onClick={() => handleVerdict(g, 'distinct')}
                      disabled={verdictBusy === g.seedIds.join(',')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 disabled:opacity-50"
                    >
                      <Unlink className="w-3 h-3" />
                      Distinct
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        </div>
      )}

      {tab === 'promote' && (
        <div role="tabpanel" id="cockpit-panel-promote" aria-labelledby="cockpit-tab-promote" className="space-y-6">
        {/* Promote to listings — preflight step 2's data surface: selective
            seeding of tree prospects. Hold-priority rows default unchecked.
            id="queue" — this panel IS the PG's tree-filtered queue view;
            the seed_claim_kit deep-link target resolves here. */}
        <div id="queue" className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 scroll-mt-4">
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4" /> Promote to listings — partial (preflight step 2)
            </h2>
            <p className="text-[11px] text-gray-500 dark:text-gray-500 -mt-0.5 mb-1">
              Sequence: partial promote → draft seeds → QA + enrich (Enrich button / seed cleanup page) → full promote (publish) → live listing.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={toggleAllPromote}
                disabled={promoteBusy || promoteEntries.length === 0}
                className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50 disabled:no-underline"
              >
                {promoteEntries.some((e) => e.status !== 'dismissed')
                  && promoteEntries.filter((e) => e.status !== 'dismissed').every((e) => promoteSelected.has(e.id))
                  ? 'clear all'
                  : `select all (${promoteEntries.filter((e) => e.status !== 'dismissed').length})`}
              </button>
              {(() => {
                const selectedRows = promoteEntries.filter((e) => promoteSelected.has(e.id));
                const unseededCount = selectedRows.filter((e) => !e.seed_id).length;
                const draftSeedCount = selectedRows.filter(
                  (e) => e.seed_id && e.seed_status === 'draft',
                ).length;
                return (
                  <>
                    <button
                      onClick={handleCreateDrafts}
                      disabled={promoteBusy || unseededCount === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
                      title="Creates DRAFT seeds for the selected prospects that have none. Never publishes."
                    >
                      {promoteBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                      Create drafts ({unseededCount})
                    </button>
                    <button
                      onClick={handlePublishDrafts}
                      disabled={promoteBusy || draftSeedCount === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                      title="Publishes the DRAFT seeds of the selected prospects. Published/invited seeds are already live and are not counted."
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Publish drafts ({draftSeedCount})
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
          <p className="text-[10px] text-gray-500 mb-2">
            Creates + publishes a directory listing per selected prospect, links it to its discovery campaign, and mints a claim token.
            Audit-backed prospects are pre-checked — a business audit per prospect makes richer seed data. Hold-priority prospects stay
            unchecked until an analyst's hold is resolved; dismiss removes a prospect from the list entirely.
          </p>
          {promoteEntries.length === 0 ? (
            <p className="text-xs text-gray-500">
              No workable prospects yet — queue businesses from the Discovery prospects tab, then promote selectively
              here.
            </p>
          ) : (
            <>
              <p className="text-[10px] text-gray-500 dark:text-gray-500 mb-2">
                {promoteEntries.filter((e) => e.campaign_has_business_audit === true).length} of {promoteEntries.length} prospects have a
                business audit
                {promoteEntries.some((e) => !e.seed_id && e.campaign_has_business_audit !== true) && (
                  <span className="text-amber-600 dark:text-amber-400">
                    {' '}· {promoteEntries.filter((e) => !e.seed_id && e.campaign_has_business_audit !== true).length} awaiting campaign/audit
                  </span>
                )}
                {promoteEntries.filter((e) => promoteSelected.has(e.id) && !e.seed_id && e.campaign_has_business_audit !== true).length > 0 && (
                  <span className="text-amber-600 dark:text-amber-400">
                    {' '}· {promoteEntries.filter((e) => promoteSelected.has(e.id) && !e.seed_id && e.campaign_has_business_audit !== true).length} selected without audit (thinner seed data)
                  </span>
                )}
              </p>
              <ul className="space-y-1">
                {promoteEntries.map((e) => {
                  const isHold = e.business_seek_priority === 'hold';
                  // Draft-seeded rows must be selectable so "Publish drafts" has
                  // a real selection; live published/invited rows can still be
                  // selected for shelf sweep, but never count as publishable.
                  const promoted = !!e.seed_id;
                  // The green row + chip carry the seed lifecycle state.
                  const checked = promoteSelected.has(e.id);
                  return (
                    <li
                      key={e.id}
                      className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg px-2 py-1.5 text-xs ${
                        promoted
                          ? 'bg-green-50/60 dark:bg-green-900/10'
                          : isHold
                            ? 'bg-gray-50 dark:bg-neutral-700/20'
                            : 'hover:bg-gray-50 dark:hover:bg-neutral-700/30'
                      }`}
                    >
                      <label className="flex items-center gap-2 w-full min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={promoteBusy}
                          onChange={() => togglePromote(e.id)}
                          className="h-3.5 w-3.5 rounded border-gray-300 text-violet-600 focus:ring-violet-500 disabled:opacity-50"
                        />
                        <span className={`truncate font-medium ${promoted ? 'text-gray-500 line-through' : 'text-gray-800 dark:text-gray-200'}`}>
                          {e.business_name || e.title || e.id}
                        </span>
                        {e.verification && <VerificationBadge verification={e.verification} />}
                        {e.shelf_enriched === true && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex-shrink-0"
                            title="Every category × market for this prospect already carries campaign enrichment — a selective sweep can skip it"
                          >
                            enriched
                          </span>
                        )}
                        {e.shelf_enriched === false && (e.shelf_enriched_total ?? 0) > 0 && (e.shelf_enriched_covered ?? 0) > 0 && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 border border-teal-200 dark:border-teal-800 flex-shrink-0"
                            title={`${e.shelf_enriched_covered} of ${e.shelf_enriched_total} category markets already enriched — a sweep picks up the rest`}
                          >
                            {e.shelf_enriched_covered}/{e.shelf_enriched_total} enriched
                          </span>
                        )}
                        {isHold && !promoted && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-500 border border-gray-200 dark:border-gray-700 flex-shrink-0">
                            <AlertTriangle className="w-2.5 h-2.5" /> hold
                          </span>
                        )}
                        {promoted && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 border border-green-200 dark:border-green-800 flex-shrink-0">
                            {e.seed_status === 'draft' ? 'draft' : e.seed_status ? 'live' : 'promoted'}
                          </span>
                        )}
                      </label>
                      <span className="text-[10px] text-gray-500 flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:ml-auto">
                        {dismissId === e.id ? (
                          <>
                            <select
                              value={dismissReason}
                              onChange={(ev) => setDismissReason(ev.target.value as ProspectDismissReason)}
                              className="px-1 py-0.5 text-[10px] border border-gray-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                              title="Why is this prospect being dismissed?"
                            >
                              <option value="bad_fit">bad fit</option>
                              <option value="duplicate">duplicate</option>
                              <option value="already_customer">already customer</option>
                              <option value="unverified_closed">closed</option>
                              <option value="other">other</option>
                            </select>
                            <button
                              onClick={() => handleDismiss(e.id)}
                              disabled={dismissBusy}
                              className="text-[10px] font-medium text-red-600 dark:text-red-400 hover:underline disabled:opacity-50"
                            >
                              {dismissBusy ? '…' : 'confirm'}
                            </button>
                            <button
                              onClick={() => setDismissId(null)}
                              className="text-[10px] text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                            >
                              cancel
                            </button>
                          </>
                        ) : (
                          <>
                            {e.processed_campaign_id ? (
                              <>
                                <Link
                                  href={`/settings/admin/marketing-ops/campaigns/${e.processed_campaign_id}`}
                                  className="text-blue-600 dark:text-blue-400 hover:underline"
                                  title="Open the prospect's campaign"
                                >
                                  campaign{e.campaign_stage ? ` · ${STAGE_LABELS[e.campaign_stage] ?? e.campaign_stage}` : ''}
                                </Link>
                                <ProspectArtifactChips
                                  processedCampaignId={e.processed_campaign_id}
                                  hasBusinessAudit={e.campaign_has_business_audit}
                                  businessAuditAt={e.business_audit_at}
                                  checklistCompleted={e.checklist_completed}
                                />
                              </>
                            ) : (
                              <>
                                <span title="No campaign yet — seeding uses the discovery snapshot only">no campaign</span>
                                {e.status === 'verify_then_outreach' ? (
                                  <button
                                    onClick={() => setResolveEntry(e)}
                                    className="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                                    title="Resolve the verification call — capture the outcome + verified NAP; it flows into the campaign on promotion"
                                  >
                                    resolve →
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => handleCreateCampaign(e)}
                                      disabled={creatingId === e.id || promoteBusy || dismissBusy || !verificationClearsCampaign(e.verification?.outcome)}
                                      className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                                      title={!verificationClearsCampaign(e.verification?.outcome)
                                        ? 'Blocked — this prospect failed verification (closed/unreachable). Re-verify as operational first.'
                                        : 'Create a business-scope campaign from this prospect'}
                                    >
                                      {creatingId === e.id ? '…' : 'create →'}
                                    </button>
                                    {e.status === 'queued' && (
                                      <button
                                        onClick={() => handleRequestVerification(e.id)}
                                        disabled={verifyBusy === e.id || promoteBusy || dismissBusy}
                                        className="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline disabled:opacity-50"
                                        title="Gate outreach on a phone call — moves the prospect to Verify, then resolve with the verified NAP"
                                      >
                                        {verifyBusy === e.id ? '…' : 'verify →'}
                                      </button>
                                    )}
                                  </>
                                )}
                                <ProspectArtifactChips processedCampaignId={null} />
                              </>
                            )}
                            {promoted && e.seed_id && (
                              <>
                                <Link
                                  href={`/settings/admin/directory/presence-seeds/${e.seed_id}`}
                                  className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline"
                                  title="Open the seed workspace"
                                >
                                  <Eye className="w-3 h-3" />
                                  seed
                                </Link>
                                <button
                                  onClick={() => setDeleteSeedTarget({ id: e.id, seedId: e.seed_id!, name: e.business_name || e.title || e.id })}
                                  disabled={promoteBusy || dismissBusy || deleteSeedBusy}
                                  className="text-gray-500 hover:text-red-600 disabled:opacity-50"
                                  title="Delete this seed — permanently removes the listing and its tenant; the prospect returns to the promote list"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            {!promoted && (e.status === 'queued' || e.status === 'verify_then_outreach') && (
                              <button
                                onClick={() => handleTogglePriority(e)}
                                disabled={priorityBusy === e.id || promoteBusy || dismissBusy}
                                className={`text-[10px] px-1.5 py-0.5 rounded border disabled:opacity-50 ${
                                  e.priority === 'high'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800'
                                    : 'bg-gray-50 text-gray-500 border-gray-200 dark:bg-neutral-700/40 dark:text-gray-500 dark:border-neutral-600'
                                }`}
                                title={e.priority === 'high'
                                  ? 'High priority — works first, top of this list. Click to lower.'
                                  : 'Normal priority — click to raise (floats to the top of this list)'}
                              >
                                {priorityBusy === e.id ? '…' : (e.priority ?? 'normal')}
                              </button>
                            )}
                            <span>
                              {e.status}
                              {e.identity_confidence ? ` · conf: ${e.identity_confidence}` : ''}
                            </span>
                            {!promoted && (
                              <button
                                onClick={() => { setDismissId(e.id); setDismissReason('bad_fit'); }}
                                disabled={promoteBusy || dismissBusy}
                                className="text-[10px] text-gray-500 hover:text-red-600 disabled:opacity-50"
                                title="Dismiss this prospect — removes it from the promote list and the worklist (viewable under 'dismissed' on the queue page)"
                              >
                                dismiss
                              </button>
                            )}
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {promoteResult && (
            <div className="mt-2 text-xs text-green-600 dark:text-green-400">{promoteResult}</div>
          )}
          {promoteError && (
            <div className="mt-2 text-xs text-red-600 dark:text-red-400">{promoteError}</div>
          )}
        </div>

        </div>
      )}

      {tab === 'communications' && (
        <div role="tabpanel" id="cockpit-panel-communications" aria-labelledby="cockpit-tab-communications" className="space-y-6">
        {/* Prospect communications — the queue's contact worklist: one row
            per prospect with its resolved channels (campaign-verified once
            graduated, discovery snapshot before that) and the log action
            its lifecycle supports (campaign outreach log vs canonical seed
            touch). promoteEntries is already the identity-collapsed,
            non-dismissed prospect set. */}
        <ProspectCommsPanel
          entries={promoteEntries}
          onChanged={load}
          onResolve={(e) => setResolveEntry(e)}
        />

        </div>
      )}

      {tab === 'vast' && (
        <div role="tabpanel" id="cockpit-panel-vast" aria-labelledby="cockpit-tab-vast" className="space-y-6">
          {/* VAST — the PG-scope execution board: Verification → Awareness →
              Show → Tell. Campaign-backed prospects continue the same acts on
              the campaign detail Project Plan → Execution tab. */}
          <VastPanel entries={promoteEntries} onChanged={load} />
        </div>
      )}

      {tab === 'discovery' && (
        <div role="tabpanel" id="cockpit-panel-discovery" aria-labelledby="cockpit-tab-discovery" className="space-y-6">
        {/* Children */}
        <div id="children" className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 scroll-mt-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">
            Attached campaigns ({children.length})
          </h2>
          {children.length > 0 && (
            <ul className="space-y-1.5 mb-3">
              {children.map((c) => (
                <li key={c.id} className="flex items-center justify-between text-xs">
                  <Link
                    href={`/settings/admin/marketing-ops/campaigns/${c.id}`}
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                    {c.title || c.business_name || `${c.category ?? ''} · ${c.city ?? ''}`}
                  </Link>
                  <div className="flex items-center gap-2">
                    {/* Scope badge: intelligence discovery runs, directory
                        enrichment campaigns, and (geography-free PGs only)
                        directly-attached business campaigns. */}
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                      c.scope === 'intelligence'
                        ? 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300'
                        : c.scope === 'business'
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                    }`}>
                      {c.scope === 'intelligence' ? 'intelligence' : c.scope === 'business' ? 'business' : 'enrichment'}
                    </span>
                    <span className="text-[10px] text-gray-500">{c.stage}</span>
                    <button
                      onClick={() => handleDetach(c.id)}
                      className="text-[10px] text-gray-500 hover:text-red-600"
                      title="Detach from this proving ground (breadcrumbs only)"
                    >
                      detach
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2">
            <select
              value={attachId}
              onChange={(e) => setAttachId(e.target.value)}
              className="flex-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
            >
              <option value="">
                {campaign?.city ? 'Attach an unparented discovery campaign…' : 'Attach a discovery or business campaign…'}
              </option>
              {attachable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.scope === 'business' ? '[biz] ' : ''}{attachOptionLabel(c)}
                </option>
              ))}
            </select>
            <button
              onClick={handleAttach}
              disabled={!attachId || attaching}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
            >
              {attaching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              Attach
            </button>
          </div>
        </div>

        {/* Discovery prospects — loaded on demand from the attached intelligence campaigns */}
        <div id="prospects" className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 scroll-mt-4">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4" /> Discovery prospects
            </h2>
            <button
              onClick={loadDiscoveryProspects}
              disabled={prospectsLoading || children.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-cyan-600 rounded-lg hover:bg-cyan-700 disabled:opacity-50"
              title={children.length === 0 ? 'Attach an intelligence campaign first' : 'Load the businesses the attached discovery campaign(s) found'}
            >
              {prospectsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {prospectsLoaded ? 'Reload prospects' : 'Load prospects'}
            </button>
          </div>
          {children.length === 0 ? (
            <p className="text-xs text-gray-500">
              No intelligence campaigns attached — attach a discovery campaign above, then load its prospects here.
            </p>
          ) : prospectsLoading ? (
            <p className="text-xs text-gray-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading businesses from the attached discovery campaign{children.length !== 1 ? 's' : ''}…
            </p>
          ) : prospectsError ? (
            <p className="text-xs text-amber-600 dark:text-amber-400">{prospectsError}</p>
          ) : discoveryAudits.length === 0 ? (
            <p className="text-xs text-gray-500">
              Click "Load prospects" to pull the businesses the attached discovery campaign{children.length !== 1 ? 's' : ''} found into this panel.
            </p>
          ) : (
            <div className="space-y-4">
              {latestDiscoveryRuns.map(({ childId, childTitle, audit }) => (
                <div key={audit.id}>
                  {latestDiscoveryRuns.length > 1 && (
                    <p className="text-[10px] text-gray-500 mb-1">
                      from{' '}
                      <Link href={`/settings/admin/marketing-ops/campaigns/${childId}`} className="text-blue-600 dark:text-blue-400 hover:underline">
                        {childTitle}
                      </Link>
                    </p>
                  )}
                  <IntelligenceDiscoveryAuditCard
                    audit={audit}
                    campaignId={childId}
                    queueEntries={queueEntries}
                    onLogGap={(biz) => handleProspectGap(biz.business_name, biz.city, biz.state)}
                    onQueued={load}
                    siblingAudits={discoveryAudits.filter((d) => d.childId === childId).map((d) => d.audit)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        </div>
      )}

      {/* Seed delete confirmation — mirrors the presence-seeds page's modal */}
      {deleteSeedTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white dark:bg-neutral-800 p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Delete this seed?</h2>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
              This permanently deletes the seed, its directory listing, the seed
              tenant, and all related claim tokens, provenance, and campaign
              links. This cannot be undone.
            </p>
            <p className="mt-2 text-sm font-medium text-gray-900 dark:text-white">{deleteSeedTarget.name}</p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-500">
              The prospect returns to the promote list un-promoted.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteSeedTarget(null)}
                disabled={deleteSeedBusy}
                className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSeed}
                disabled={deleteSeedBusy}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {deleteSeedBusy ? 'Deleting…' : 'Delete seed'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Verify-then-outreach resolution modal (shared with the queue page) */}
      {resolveEntry && (
        <ResolveVerificationModal
          entry={resolveEntry}
          onClose={() => setResolveEntry(null)}
          onResolved={load}
        />
      )}

      {/* Sentiment flow — the 3-stage PG pipeline */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">
          Sentiment flow
        </h2>
        <p className="text-[10px] text-gray-500 dark:text-gray-500 mb-3">
          Establish location and category sentiments before auditing seeds. The business audit consumes both to gain market awareness.
        </p>
        <div className="flex items-stretch gap-2">
          {/* Stage 1: Location enrichment */}
          {(() => {
            const locCampaigns = children.filter((c) => c.scope === 'city');
            const loc = locCampaigns[0];
            // "Done" = an audit row exists. Enrichment campaigns stay at
            // stage='seek' permanently (stage is a setup parking spot for
            // non-business campaigns, not an execution signal), so
            // audit_count is the sole "executed" indicator.
            const locDone = loc && (loc.audit_count ?? 0) > 0;
            return (
              <div className={`flex-1 rounded-lg border p-3 ${
                locDone
                  ? 'border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-900/10'
              }`}>
                <div className="flex items-center gap-1.5 mb-1">
                  {locDone
                    ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                    : <Circle className="w-3.5 h-3.5 text-amber-500" />}
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-500">
                    1 · Location
                  </span>
                </div>
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200 mb-0.5">
                  Location enrichment
                </p>
                <p className="text-[10px] text-gray-500 dark:text-gray-500 mb-1">
                  Persists location sentiment (city context)
                </p>
                {loc ? (
                  <Link
                    href={`/settings/admin/marketing-ops/campaigns/${loc.id}`}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {loc.stage} →
                  </Link>
                ) : (
                  <button
                    onClick={() => handleCreateEnrichmentCampaign('location')}
                    disabled={enrichCampaignBusy !== null}
                    className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                  >
                    create →
                  </button>
                )}
              </div>
            );
          })()}

          {/* Arrow */}
          <div className="flex items-center text-gray-300 dark:text-gray-600">
            <GitBranch className="w-4 h-4 rotate-90" />
          </div>

          {/* Stage 2: Category enrichment */}
          {(() => {
            const catCampaigns = children.filter((c) => c.scope === 'category');
            const cat = catCampaigns[0];
            // Green = campaign attached AND executed (audit row exists).
            // Stage is not part of the equation — it's a setup parking spot
            // for non-business campaigns, not an execution signal.
            const catDone = cat && (cat.audit_count ?? 0) > 0;
            return (
              <div className={`flex-1 rounded-lg border p-3 ${
                catDone
                  ? 'border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-900/10'
              }`}>
                <div className="flex items-center gap-1.5 mb-1">
                  {catDone
                    ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                    : <Circle className="w-3.5 h-3.5 text-amber-500" />}
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-500">
                    2 · Category
                  </span>
                </div>
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200 mb-0.5">
                  Category enrichment
                </p>
                <p className="text-[10px] text-gray-500 dark:text-gray-500 mb-1">
                  Persists category sentiment (category context)
                </p>
                {cat ? (
                  <Link
                    href={`/settings/admin/marketing-ops/campaigns/${cat.id}`}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {cat.stage} →
                  </Link>
                ) : (
                  <button
                    onClick={() => handleCreateEnrichmentCampaign('category')}
                    disabled={enrichCampaignBusy !== null}
                    className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                  >
                    create →
                  </button>
                )}
              </div>
            );
          })()}

          {/* Arrow */}
          <div className="flex items-center text-gray-300 dark:text-gray-600">
            <GitBranch className="w-4 h-4 rotate-90" />
          </div>

          {/* Stage 3: Business audit (seed) */}
          {(() => {
            const bizCampaigns = children.filter((c) => c.scope === 'business');
            const biz = bizCampaigns[0];
            const locCampaigns = children.filter((c) => c.scope === 'city');
            const catCampaigns = children.filter((c) => c.scope === 'category');
            const locDone = locCampaigns.some((c) => (c.audit_count ?? 0) > 0);
            const catDone = catCampaigns.some((c) => (c.audit_count ?? 0) > 0);
            const hasContext = locDone && catDone;
            return (
              <div className={`flex-1 rounded-lg border p-3 ${
                biz
                  ? hasContext
                    ? 'border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10'
                    : 'border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-900/10'
                  : 'border-gray-200 dark:border-neutral-700 bg-gray-50/50 dark:bg-neutral-900/30'
              }`}>
                <div className="flex items-center gap-1.5 mb-1">
                  {biz
                    ? hasContext
                      ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                      : <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    : <Circle className="w-3.5 h-3.5 text-gray-300 dark:text-gray-600" />}
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-500">
                    3 · Seed audit
                  </span>
                </div>
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200 mb-0.5">
                  Business audit
                </p>
                <p className="text-[10px] text-gray-500 dark:text-gray-500 mb-1">
                  Consumes both sentiments {biz && !hasContext && <span className="text-amber-600 dark:text-amber-400">· context incomplete</span>}
                </p>
                {biz ? (
                  <Link
                    href={`/settings/admin/marketing-ops/campaigns/${biz.id}`}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {biz.stage} →
                  </Link>
                ) : (
                  <span className="text-[10px] text-gray-500">
                    {hasContext ? 'attach a business campaign' : 'awaiting stages 1-2'}
                  </span>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Gap log — append-only mid-run incident record (spec §4.5) */}
      <div ref={gapLogRef} className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Gap log</h2>
          <button
            onClick={() => setGapFormOpen((o) => !o)}
            className="text-[10px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
          >
            {gapFormOpen ? 'cancel' : '+ log gap'}
          </button>
        </div>
        {gapFormOpen && (
          <div className="mb-3 rounded-lg border border-gray-200 dark:border-neutral-700 p-3 space-y-2">
            <div className="flex gap-2">
              <input
                value={gapForm.field}
                onChange={(e) => setGapForm((f) => ({ ...f, field: e.target.value }))}
                placeholder="Field (e.g. contact.email)"
                className="w-40 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              />
              <select
                value={gapForm.severity}
                onChange={(e) => setGapForm((f) => ({ ...f, severity: e.target.value as any }))}
                className="px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              >
                <option value="critical">critical</option>
                <option value="important">important</option>
                <option value="minor">minor</option>
              </select>
              <select
                value={gapForm.resolver}
                onChange={(e) => setGapForm((f) => ({ ...f, resolver: e.target.value as any }))}
                className="px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              >
                <option value="self">self-fixable</option>
                <option value="staff">staff</option>
                <option value="developer">developer</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                value={gapForm.description}
                onChange={(e) => setGapForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="What's missing or broken — e.g. no verified email for any prospect"
                className="flex-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              />
              <button
                onClick={handleAppendGap}
                disabled={gapBusy || !gapForm.field.trim() || !gapForm.description.trim()}
                className="px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
              >
                {gapBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Append'}
              </button>
            </div>
            <p className="text-[10px] text-gray-500">Append-only — corrections are new entries, not edits.</p>
          </div>
        )}
        {(!campaign.gap_log || campaign.gap_log.length === 0) ? (
          <p className="text-xs text-gray-500">No gaps logged — unverifiable fields and missing data land here during the run.</p>
        ) : (
          <ul className="space-y-1.5">
            {[...campaign.gap_log].reverse().map((g, i) => (
              <li key={i} className="text-xs text-gray-600 dark:text-gray-300 flex items-start gap-2">
                <span className={`mt-0.5 inline-block w-1.5 h-1.5 rounded-full ${
                  g.severity === 'critical' ? 'bg-red-500' : g.severity === 'important' ? 'bg-amber-500' : 'bg-gray-400'
                }`} />
                <span>
                  <span className="text-gray-500">{new Date(g.timestamp).toLocaleDateString()}</span>
                  {' '}<span className="font-medium">[{g.field}]</span> {g.description}
                  <span className="text-gray-500"> — {g.resolver}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
