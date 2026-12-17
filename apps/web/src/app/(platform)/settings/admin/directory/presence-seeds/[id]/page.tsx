'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import { MarketingOpsNavShell } from '@/components/marketing-ops/MarketingOpsPageShell';
import directoryPresenceAdminService, {
  AnchorVerificationResult,
  AnchorVerificationResultType,
  AssembledSeedCallScript,
  BannerQrStyleUpdate,
  ClaimInviteQrKitMeta,
  DirectoryAttributeDefinition,
  DirectoryAttributeRecommendation,
  DirectoryAttributeSuggestion,
  DirectoryListingAttribute,
  DirectoryPresenceSeedDetail,
  ManualAnchorType,
  ManualOutreachAnchor,
  OutreachTouch,
  ReEngagementSuggestion,
  ReportDeliveryQrKitMeta,
  SeedPreviewStatus,
} from '@/services/DirectoryPresenceAdminService';
import OutreachProblemsSection from '@/components/marketing-ops/OutreachProblemsSection';
import type { AssembledReconScript } from '@/services/MarketingOpsService';
import { clientLogger } from '@/lib/client-logger';
import { generateQrDataUrl, type PersistedQrStyle, type QrEngineOptions, type QrTemplateName } from '@/lib/qr-engine';
import { bannerQrOptions } from '@/components/place/MarketIntelBanner';
import { platformSettingsService } from '@/services/PlatformSettingsSingletonService';
import { geocodeAddress } from '@/lib/validation/businessProfile';
import {
  DAYS,
  type DayHours,
  EMPTY_HOURS,
  inferTimezoneFromState,
  parseHours,
  formatHoursForDisplay,
} from '@/lib/business-hours';
import BusinessHoursEditor from '@/components/business-hours/BusinessHoursEditor';
import { addressParser } from '@/lib/address-parser';
import {
  ArrowLeft,
  Send,
  CheckCircle,
  ExternalLink,
  Clock,
  Tag,
  MapPin,
  Phone,
  MessageCircle,
  Globe,
  ShieldCheck,
  FileText,
  Pencil,
  Save,
  X,
  Plus,
  Trash2,
  Sparkles,
  Ban,
  QrCode,
  Download,
  Palette,
} from 'lucide-react';
import DirectoryCategorySelectorAdapter from '@/components/directory/DirectoryCategorySelectorAdapter';
import SlugPatternSelector from '@/components/tenants/SlugPatternSelector';
import { Modal } from '@/components/ui/Modal';
import LinkedCampaignsPanel from './LinkedCampaignsPanel';
import CuratedSeedReviewsPanel from './CuratedSeedReviewsPanel';
import ClaimQrDesignerModal from './ClaimQrDesignerModal';
import ReportQrDesignerModal from './ReportQrDesignerModal';
import TrafficEngagementPanel from './TrafficEngagementPanel';
import SeedPhotoCapturePanel from './SeedPhotoCapturePanel';
import SeedLogoUploadPanel from './SeedLogoUploadPanel';
import DemoWindowPanel from './DemoWindowPanel';
import SeedCascadeCard from '@/components/marketing-ops/SeedCascadeCard';
import ResolveVerificationModal from '@/components/marketing-ops/ResolveVerificationModal';
import OwnerRequestsPanel from './OwnerRequestsPanel';
import { slugify, getPlaceCityShelfUrl } from '@/utils/slug';
import { whatsappHref } from '@/lib/whatsapp';
import { useDirectoryCategories } from '@/hooks/directory/useDirectoryCategories';

const PROVENANCE_FIELD_KEYS = [
  'name',
  'address',
  'city',
  'state',
  'zip_code',
  'phone',
  'whatsapp',
  'email',
  'snap_ebt',
  'hours',
  'specialty_line',
  'description',
  'keywords',
  'same_as',
  'primary_category',
  'secondary_categories',
  'attributes',
] as const;

const DISCLOSURE_SENTENCE =
  ' Listed on VisibleShelf from public information (address, phone). Claim this listing to verify and update details.';

/**
 * Infer a platform label from a same_as URL for the Verify record modal's
 * social-profile rows (facebook.com → 'facebook', maps.google.com → 'google').
 * The seed doesn't carry platform metadata — the label is a prefill the
 * operator can correct.
 */
function platformFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.');
    return parts.length > 1 ? parts[parts.length - 2] : host;
  } catch {
    return '';
  }
}

// Display order for attribute picker groups (migration 268). Definitions with
// a group_key outside this list fall into 'other'.
const ATTRIBUTE_GROUPS: Array<{ key: string; label: string }> = [
  { key: 'product_lines', label: 'Products & staples' },
  { key: 'payments', label: 'Payments accepted' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'ownership', label: 'Ownership' },
  { key: 'service_options', label: 'Service options' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'other', label: 'Other' },
];

// Origin labels for scan/audit-sourced attribute suggestions.
const SUGGESTION_ORIGIN_LABELS: Record<string, string> = {
  gold_standard_scan: 'Gold standard scan',
  business_analysis: 'Business audit',
  intelligence_discovery: 'Discovery scan',
};

const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

interface EditProvenanceRow {
  fieldKey: string;
  value: string;
  sourceName: string;
  sourceUrl: string;
  confidence: 'high' | 'medium' | 'low';
  showOnPublic: boolean;
}

export const dynamic = 'force-dynamic';

const STATUS_COLORS: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-700',
  published: 'bg-blue-100 text-blue-700',
  invited: 'bg-amber-100 text-amber-700',
  claimed: 'bg-green-100 text-green-700',
  suppressed: 'bg-red-100 text-red-700',
};

/** Per-surface QR template subsets for the seed designers (the coupon
 *  dialog's COUPON_TEMPLATES pattern) — claim surfaces get the invite-flavored
 *  set, report surfaces the report-flavored set. */
const CLAIM_QR_TEMPLATES: QrTemplateName[] = ['claim-invite', 'default', 'promo', 'private-grant'];
const REPORT_QR_TEMPLATES: QrTemplateName[] = ['report-audit', 'default', 'promo', 'private-grant'];

function stripDisclosure(text: string | null | undefined): string {
  if (!text) return '';
  return text.endsWith(DISCLOSURE_SENTENCE) ? text.slice(0, -DISCLOSURE_SENTENCE.length) : text;
}

function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
}

/** Save a data URL as a file (the client-rendered styled QR PNG path). */
function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/** Save a fetched Blob as a file (the classic / styled-postcard download paths). */
function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

/**
 * Project the on-page banner design (a snake_case tenant_storefront_qr_settings
 * row) onto the camelCase PersistedQrStyle the qr-engine consumes. Mirrors the
 * server-side projection the public /place page uses (directory-consolidated.ts)
 * so the banner card preview matches what the public listing actually renders.
 */
function bannerStyleToPersisted(style: BannerQrStyleUpdate | null): PersistedQrStyle | null {
  if (!style) return null;
  return {
    dotType: style.qr_dot_type,
    cornerType: style.qr_corner_type,
    cornerDotType: style.qr_corner_dot_type,
    dotColor: style.qr_dot_color,
    cornerColor: style.qr_corner_color,
    cornerDotColor: style.qr_corner_dot_color,
    bgColor: style.qr_bg_color,
    customColorsEnabled: !!style.qr_custom_colors_enabled,
    gradientEnabled: !!style.qr_gradient_enabled,
    gradientStart: style.qr_gradient_start,
    gradientEnd: style.qr_gradient_end,
    gradientOnDots: style.qr_gradient_on_dots !== false,
    gradientOnCorners: style.qr_gradient_on_corners !== false,
    gradientOnCornerDots: style.qr_gradient_on_corner_dots !== false,
    logo: !!style.qr_logo,
    logoShape: style.qr_logo_shape || 'square',
  };
}

/**
 * Live preview of the exact URL the downloaded PNG/postcard encodes —
 * rendered via the shared qr-engine (classic B/W path, same `qrcode` lib and
 * error-correction level as ClaimInviteQrKitService) so what the operator
 * sees is what scans off the printed card.
 *
 * When `qrStyle` is set (the seed's saved report QR design) the preview renders
 * the styled design instead, matching the card's QR PNG / Postcard PDF
 * downloads and the Design modal — so the design and the page stay connected.
 */
function ClaimQrPreview({
  url,
  qrStyle = null,
  logoUrl = null,
  styledFallback = false,
}: {
  url: string;
  qrStyle?: PersistedQrStyle | null;
  logoUrl?: string | null;
  /** Render a styled QR even with no saved design (the default template) — used
   *  by the on-page banner card, whose public render always styles the code. */
  styledFallback?: boolean;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const styledOpts = qrStyle
      ? { ...bannerQrOptions(url, qrStyle, logoUrl), exportSize: 512 }
      : styledFallback
        ? { ...bannerQrOptions(url, null, logoUrl), exportSize: 512 }
        : null;
    const classicOpts: QrEngineOptions = {
      data: url,
      exportSize: 512,
      styled: false,
      errorCorrection: 'H',
      // Carry the resolved logo into the fallback — a styled attempt that
      // loses the race (e.g. a slow logo fetch) still yields a logo'd QR.
      logoUrl: styledOpts?.logoUrl ?? null,
      logoShape: styledOpts?.logoShape,
    };
    // qr-code-styling rasterizes its svg through an internal Image with only an
    // onload wired — a suppressed data-URI load never settles the promise, so
    // bound the styled attempt and degrade to the classic QR instead of
    // stranding the card on the empty placeholder. The bound sits above the
    // engine's own 6s styled cap so a legitimate slow render isn't discarded.
    const attempt = styledOpts
      ? Promise.race<string>([
          generateQrDataUrl(styledOpts),
          new Promise<string>((_, reject) =>
            setTimeout(() => reject(new Error('styled_qr_timeout')), 8000),
          ),
        ]).catch((err) => {
          clientLogger.error('[ClaimQrPreview] styled QR generation failed — falling back to classic:', { detail: err });
          return generateQrDataUrl(classicOpts);
        })
      : generateQrDataUrl(classicOpts);
    attempt
      .then((d) => {
        if (!cancelled) setDataUrl(d);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [url, qrStyle, logoUrl, styledFallback]);
  if (!dataUrl) {
    return (
      <div className="w-28 h-28 rounded border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center">
        <QrCode className="w-6 h-6 text-gray-300" />
      </div>
    );
  }
  return (
    <img
      src={dataUrl}
      alt="Claim QR preview"
      className="w-28 h-28 rounded border border-gray-200"
    />
  );
}

export default function PresenceSeedDetailPage() {
  return (
    <MarketingOpsNavShell>
      <PresenceSeedDetailClient />
    </MarketingOpsNavShell>
  );
}

function PresenceSeedDetailClient() {
  const params = useParams();
  const searchParams = useSearchParams();
  const seedId = decodeURIComponent(String(params?.id ?? ''));
  const syncCampaignId = searchParams.get('sync') || undefined;
  const [detail, setDetail] = useState<DirectoryPresenceSeedDetail | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteShortCode, setInviteShortCode] = useState<string | null>(null);
  const [qrKit, setQrKit] = useState<ClaimInviteQrKitMeta | null>(null);
  const [qrDownloading, setQrDownloading] = useState<string | null>(null);
  const [copiedQrLink, setCopiedQrLink] = useState<string | null>(null);
  const [qrDesignerVariant, setQrDesignerVariant] = useState<
    'mail' | 'walkin' | 'social' | 'email' | null
  >(null);
  // The seed's shared claim-invite QR design — one design for all claim variant
  // cards (preview + QR PNG + Postcard PDF). Null = none saved (classic B/W).
  const [claimQrStyle, setClaimQrStyle] = useState<PersistedQrStyle | null>(null);
  // The on-page banner's persisted design (tenant_storefront_qr_settings) — the
  // banner card preview renders it so it matches the public listing's render.
  const [bannerQrStyle, setBannerQrStyle] = useState<PersistedQrStyle | null>(null);
  const [reportQrKit, setReportQrKit] = useState<ReportDeliveryQrKitMeta | null>(null);
  // The seed's shared report-delivery QR design — one design for all delivery
  // cards (preview + QR PNG + Postcard PDF). Null = none saved (classic B/W).
  const [reportQrStyle, setReportQrStyle] = useState<PersistedQrStyle | null>(null);
  // Platform logo — the design's center logo (the modal's default for delivery).
  const [qrPlatformLogoUrl, setQrPlatformLogoUrl] = useState<string | null>(null);
  const [reportVersions, setReportVersions] = useState<Array<{
    version: number;
    status: string;
    generated_at: string | null;
    published_at: string | null;
    evidence_count: number;
  }>>([]);
  const [refreshingReport, setRefreshingReport] = useState(false);
  const [reengagement, setReengagement] = useState<ReEngagementSuggestion | null>(null);
  const [previewStatus, setPreviewStatus] = useState<SeedPreviewStatus | null>(null);
  const [previewBusy, setPreviewBusy] = useState<string | null>(null);
  const [previewCopied, setPreviewCopied] = useState(false);
  const [anchors, setAnchors] = useState<ManualOutreachAnchor[]>([]);
  const [showAnchorForm, setShowAnchorForm] = useState(false);
  const [suggestingAnchors, setSuggestingAnchors] = useState(false);
  const [anchorForm, setAnchorForm] = useState<{
    anchorType: ManualAnchorType;
    title: string;
    operatorThesis: string;
    verificationQuestion: string;
    painQuestion: string;
    recommendedTransition: string;
  }>({
    anchorType: 'seed_claim_invitation',
    title: '',
    operatorThesis: '',
    verificationQuestion: '',
    painQuestion: '',
    recommendedTransition: '',
  });
  const [contactAnchorId, setContactAnchorId] = useState<string | null>(null);
  const [contactForm, setContactForm] = useState<{
    callResult: string;
    channel: 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'visit' | 'social_dm' | 'other';
    resultType: '' | AnchorVerificationResultType;
    field: string;
    newValue: string;
    ownerResponse: string;
    notes: string;
  }>({
    callResult: 'connected',
    channel: 'call',
    resultType: '',
    field: '',
    newValue: '',
    ownerResponse: '',
    notes: '',
  });
  const [recordingContact, setRecordingContact] = useState(false);
  const [scriptAnchorId, setScriptAnchorId] = useState<string>('');
  const [seedScript, setSeedScript] = useState<AssembledSeedCallScript | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);
  // TOUCH LADDER §3/§7.5 — Pitch|Recon switcher for the script card.
  // Recon is the pre-pitch authority-mapping call; intel is carried on
  // touch metadata.recon_* (no campaign worksheet exists yet).
  const [scriptKind, setScriptKind] = useState<'pitch' | 'recon'>('pitch');
  const [seedReconScript, setSeedReconScript] = useState<AssembledReconScript | null>(null);
  const [reportQrDownloading, setReportQrDownloading] = useState<string | null>(null);
  const [reportQrDesignerChannel, setReportQrDesignerChannel] = useState<
    'in_person' | 'text' | 'email' | 'social' | 'phone' | 'banner' | null
  >(null);
  const [touches, setTouches] = useState<OutreachTouch[]>([]);
  const [touchChannel, setTouchChannel] = useState<
    'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'visit' | 'social_dm' | 'other'
  >('call');
  const [touchOutcome, setTouchOutcome] = useState('');
  const [touchNotes, setTouchNotes] = useState('');
  const [loggingTouch, setLoggingTouch] = useState(false);
  // TOUCH LADDER §7.5 — recon intel captured on call/visit touches; rides
  // metadata.recon_* (no campaign worksheet exists for seeds).
  const [touchReconRole, setTouchReconRole] = useState('');
  const [touchReconGk, setTouchReconGk] = useState('');
  const [touchReconTiming, setTouchReconTiming] = useState('');
  const [touchReconHint, setTouchReconHint] = useState('');
  const [decidingProposal, setDecidingProposal] = useState<string | null>(null);

  // Edit mode state
  const [editing, setEditing] = useState(false);
  const [savingFields, setSavingFields] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editSnapReported, setEditSnapReported] = useState(false);
  const [editSnapAsOf, setEditSnapAsOf] = useState('');
  const [editSnapSource, setEditSnapSource] = useState('');
  const [editSnapSourceName, setEditSnapSourceName] = useState('');
  // OQ1 fulfillment — tri-state select values: '' = unobserved (NULL),
  // 'true' = observed, 'false' = explicit negative (migration 337).
  const [editDelivery, setEditDelivery] = useState<'' | 'true' | 'false'>('');
  const [editPickup, setEditPickup] = useState<'' | 'true' | 'false'>('');
  const [editFulfillmentAsOf, setEditFulfillmentAsOf] = useState('');
  const [editFulfillmentSourceName, setEditFulfillmentSourceName] = useState('');
  const [editAttributes, setEditAttributes] = useState<DirectoryListingAttribute[]>([]);
  const [attributeDefs, setAttributeDefs] = useState<DirectoryAttributeDefinition[]>([]);
  const [attributeDefsLoading, setAttributeDefsLoading] = useState(false);
  const [attributeSuggestions, setAttributeSuggestions] = useState<DirectoryAttributeSuggestion[]>([]);
  const [attributeRecommendations, setAttributeRecommendations] = useState<DirectoryAttributeRecommendation[]>([]);
  const [attributeSuggestionsLoading, setAttributeSuggestionsLoading] = useState(false);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<string>>(new Set());
  const [editProvenance, setEditProvenance] = useState<EditProvenanceRow[]>([]);
  const [editAddress, setEditAddress] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editZipCode, setEditZipCode] = useState('');
  const [editLatitude, setEditLatitude] = useState('');
  const [editLongitude, setEditLongitude] = useState('');
  const [editHours, setEditHours] = useState<Record<string, DayHours>>({
    ...EMPTY_HOURS,
  });
  const [editTimezone, setEditTimezone] = useState('America/New_York');
  const [editHoursSource, setEditHoursSource] = useState('');
  const [editHoursSourceUrl, setEditHoursSourceUrl] = useState('');
  const [editPrimaryCategory, setEditPrimaryCategory] = useState('');
  const [editSecondaryCategories, setEditSecondaryCategories] = useState<string[]>([]);
  const [editSlug, setEditSlug] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [composedEnrichment, setComposedEnrichment] = useState<any | null>(null);
  const [composedLoading, setComposedLoading] = useState(false);
  const [resettingEnrichment, setResettingEnrichment] = useState(false);

  // Owner contact — the claim-channel surface. owner_name/email/phone feed
  // inviteSeed's bound OTP; not publicly rendered, so no provenance rows.
  const [editingOwner, setEditingOwner] = useState(false);
  const [savingOwner, setSavingOwner] = useState(false);
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editOwnerEmail, setEditOwnerEmail] = useState('');
  const [editOwnerPhone, setEditOwnerPhone] = useState('');

  // Producing queue entry pending verification — shared resolve modal.
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  // Seed-scoped record verification — the same modal in mode 'seed'.
  const [showSeedVerifyModal, setShowSeedVerifyModal] = useState(false);

  // Platform category vocabulary — resolves canonical shelf slugs for the
  // public category-page links rendered in the Listing summary.
  const { categories: directoryCategories } = useDirectoryCategories();

  const fetchDetail = useCallback(async () => {
    try {
      setLoading(true);
      const data = await directoryPresenceAdminService.getSeed(seedId);
      setDetail(data);
      if (!data) setError('Seed not found.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load seed detail',
      );
    } finally {
      setLoading(false);
    }
  }, [seedId]);

  const loadQrKit = useCallback(async () => {
    try {
      const kit = await directoryPresenceAdminService.getClaimInviteQrKit(seedId);
      setQrKit(kit);
    } catch (err) {
      clientLogger.error('Failed to load claim QR kit:', { detail: err });
    }
  }, [seedId]);

  const loadReportQrKit = useCallback(async () => {
    try {
      const kit = await directoryPresenceAdminService.getReportQrKit(seedId);
      setReportQrKit(kit);
    } catch (err) {
      clientLogger.error('Failed to load report QR kit:', { detail: err });
    }
  }, [seedId]);

  const loadReportQrStyle = useCallback(async () => {
    try {
      const style = await directoryPresenceAdminService.getReportQrStyle(seedId);
      setReportQrStyle(style);
    } catch (err) {
      clientLogger.error('Failed to load report QR style:', { detail: err });
    }
  }, [seedId]);

  const loadClaimQrStyle = useCallback(async () => {
    try {
      const style = await directoryPresenceAdminService.getClaimQrStyle(seedId);
      setClaimQrStyle(style);
    } catch (err) {
      clientLogger.error('Failed to load claim QR style:', { detail: err });
    }
  }, [seedId]);

  const loadBannerQrStyle = useCallback(async () => {
    try {
      const style = await directoryPresenceAdminService.getBannerQrStyle(seedId);
      setBannerQrStyle(bannerStyleToPersisted(style));
    } catch (err) {
      clientLogger.error('Failed to load banner QR style:', { detail: err });
    }
  }, [seedId]);

  // The design's center logo resolves like the designer modal's default — the
  // platform logo (neither kit uses a per-seed business logo for these cards).
  useEffect(() => {
    let cancelled = false;
    platformSettingsService
      .getPlatformSettings()
      .then((s) => {
        if (!cancelled) setQrPlatformLogoUrl(s?.logoUrl ?? null);
      })
      .catch(() => {
        if (!cancelled) setQrPlatformLogoUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadAnchors = useCallback(async () => {
    try {
      const list = await directoryPresenceAdminService.listOutreachAnchors(seedId);
      setAnchors(list);
    } catch (err) {
      clientLogger.error('Failed to load outreach anchors:', { detail: err });
    }
  }, [seedId]);

  const loadTouches = useCallback(async () => {
    try {
      const list = await directoryPresenceAdminService.listOutreachTouches(seedId);
      setTouches(list);
    } catch (err) {
      clientLogger.error('Failed to load outreach touches:', { detail: err });
    }
  }, [seedId]);

  const loadReportVersions = useCallback(async () => {
    try {
      const list = await directoryPresenceAdminService.listReportVersions(seedId);
      setReportVersions(list);
    } catch (err) {
      clientLogger.error('Failed to load report versions:', { detail: err });
    }
  }, [seedId]);

  const loadReengagement = useCallback(async () => {
    try {
      const suggestion = await directoryPresenceAdminService.getReEngagementSuggestion(seedId);
      setReengagement(suggestion);
    } catch (err) {
      clientLogger.error('Failed to load re-engagement suggestion:', { detail: err });
    }
  }, [seedId]);

  const loadPreviewStatus = useCallback(async () => {
    try {
      const status = await directoryPresenceAdminService.getSeedPreviewStatus(seedId);
      setPreviewStatus(status);
    } catch (err) {
      clientLogger.error('Failed to load seed preview status:', { detail: err });
    }
  }, [seedId]);

  const handleGeneratePreview = async () => {
    setActionError(null);
    setPreviewBusy('generate');
    try {
      const result = await directoryPresenceAdminService.generateSeedPreview(seedId);
      if (!result.ok) {
        setActionError(result.error === 'not_pb08_eligible'
          ? 'This seed is not eligible — it needs a linked campaign with a confirmed PB-08 website-build decision.'
          : `Failed to generate preview: ${result.error}`);
        return;
      }
      setActionSuccess(result.existing
        ? 'Preview already exists — showing the live URL.'
        : 'Preview storefront generated. Sample catalog — not the business\'s real inventory.');
      await loadPreviewStatus();
    } catch {
      setActionError('Failed to generate preview storefront.');
    } finally {
      setPreviewBusy(null);
    }
  };

  const handleExtendPreview = async () => {
    setActionError(null);
    setPreviewBusy('extend');
    try {
      const result = await directoryPresenceAdminService.extendSeedPreview(seedId);
      if (!result.ok) {
        setActionError(result.error === 'extension_cap_reached' || result.error === 'hard_cap_reached'
          ? 'Extension cap reached (28-day maximum).'
          : `Failed to extend preview: ${result.error}`);
        return;
      }
      setActionSuccess(`Preview extended (${result.extensionsUsed}/2 extensions used).`);
      await loadPreviewStatus();
    } catch {
      setActionError('Failed to extend preview.');
    } finally {
      setPreviewBusy(null);
    }
  };

  const handleExpirePreview = async () => {
    setActionError(null);
    setPreviewBusy('expire');
    try {
      const ok = await directoryPresenceAdminService.expireSeedPreview(seedId);
      if (!ok) {
        setActionError('Failed to retire preview.');
        return;
      }
      setActionSuccess('Preview retired.');
      await loadPreviewStatus();
    } catch {
      setActionError('Failed to retire preview.');
    } finally {
      setPreviewBusy(null);
    }
  };

  const handleCopyPreviewUrl = () => {
    const url = previewStatus?.preview?.storefrontUrl;
    if (!url || typeof window === 'undefined') return;
    navigator.clipboard?.writeText(`${window.location.origin}${url}`).then(() => {
      setPreviewCopied(true);
      setTimeout(() => setPreviewCopied(false), 2000);
    });
  };

  const handleRecordContact = async (anchorId: string) => {
    setActionError(null);
    setRecordingContact(true);
    try {
      const verificationResults: AnchorVerificationResult[] = [];
      if (contactForm.resultType) {
        verificationResults.push({
          type: contactForm.resultType,
          field: contactForm.field || undefined,
          new_value:
            contactForm.resultType === 'fact_corrected'
              ? contactForm.newValue || undefined
              : undefined,
          owner_response: contactForm.ownerResponse || undefined,
        });
      }
      const res = await directoryPresenceAdminService.recordAnchorContact(anchorId, {
        seedId,
        callResult: contactForm.callResult,
        channel: contactForm.channel,
        verificationResults,
        notes: contactForm.notes || undefined,
      });
      if (!res) {
        setActionError('Failed to record contact.');
        return;
      }
      setContactAnchorId(null);
      setContactForm({
        callResult: 'connected',
        channel: 'call',
        resultType: '',
        field: '',
        newValue: '',
        ownerResponse: '',
        notes: '',
      });
      setActionSuccess('Contact recorded.');
      loadAnchors();
      loadTouches();
    } catch {
      setActionError('Failed to record contact.');
    } finally {
      setRecordingContact(false);
    }
  };

  const loadComposed = useCallback(async () => {
    try {
      setComposedLoading(true);
      const result = await directoryPresenceAdminService.getSeedComposed(seedId);
      setComposedEnrichment(result);
    } catch (err) {
      clientLogger.error('Failed to load composed enrichment:', { detail: err });
    } finally {
      setComposedLoading(false);
    }
  }, [seedId]);

  useEffect(() => {
    fetchDetail();
    loadQrKit();
    loadClaimQrStyle();
    loadReportQrKit();
    loadReportQrStyle();
    loadBannerQrStyle();
    loadAnchors();
    loadTouches();
    loadReportVersions();
    loadReengagement();
    loadPreviewStatus();
  }, [fetchDetail, loadQrKit, loadClaimQrStyle, loadReportQrKit, loadReportQrStyle, loadBannerQrStyle, loadAnchors, loadTouches, loadReportVersions, loadReengagement, loadPreviewStatus]);

  // Load the verification call script — refetches when the anchor selection
  // changes so the script reflects the anchor's questions + transition.
  useEffect(() => {
    let cancelled = false;
    setScriptLoading(true);
    directoryPresenceAdminService
      .getSeedCallScript(seedId, scriptAnchorId || undefined)
      .then((script) => {
        if (!cancelled) setSeedScript(script);
      })
      .catch((err) => {
        if (!cancelled) clientLogger.error('Failed to load seed call script:', { detail: err });
      })
      .finally(() => {
        if (!cancelled) setScriptLoading(false);
      });
    return () => { cancelled = true; };
  }, [seedId, scriptAnchorId]);

  // Load the recon variant when the switcher flips (§13.1 — recon is the
  // natural seed-side call: authority mapping before any reveal).
  useEffect(() => {
    if (scriptKind !== 'recon' || seedReconScript) return;
    let cancelled = false;
    setScriptLoading(true);
    directoryPresenceAdminService
      .getSeedReconScript(seedId)
      .then((script) => {
        if (!cancelled) setSeedReconScript(script);
      })
      .catch((err) => {
        if (!cancelled) clientLogger.error('Failed to load seed recon script:', { detail: err });
      })
      .finally(() => {
        if (!cancelled) setScriptLoading(false);
      });
    return () => { cancelled = true; };
  }, [seedId, scriptKind, seedReconScript]);

  useEffect(() => {
    if (seedId) loadComposed();
  }, [seedId, loadComposed]);

  const handlePublish = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await directoryPresenceAdminService.publishSeed(seedId);
      setActionSuccess('Listing published.');
      fetchDetail();
      // Publish fires the courtesy-outreach trigger, which mints the claim
      // token server-side — refetch the kit so the Claim QR Kit previews
      // appear without a manual reload.
      loadQrKit();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to publish listing',
      );
    }
  };

  const handleInvite = async () => {
    setActionError(null);
    setActionSuccess(null);
    setInviteToken(null);
    setInviteShortCode(null);
    try {
      const result = await directoryPresenceAdminService.inviteSeed(seedId);
      setInviteToken(result.token);
      setInviteShortCode(result.shortCode);
      setActionSuccess(
        'Claim token generated. Share the link below with the business owner.',
      );
      fetchDetail();
      loadQrKit();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to generate invite',
      );
    }
  };

  const handleReportQrDownload = async (
    channel: 'in_person' | 'text' | 'email' | 'social' | 'phone',
    kind: 'png' | 'postcard',
    url: string,
  ) => {
    const key = `report-${channel}-${kind}`;
    setActionError(null);
    try {
      setReportQrDownloading(key);
      if (reportQrStyle) {
        // A design is saved — render it client-side so the download matches the
        // card preview and the Design modal (the classic server render can't).
        const dataUrl = await generateQrDataUrl({
          ...bannerQrOptions(url, reportQrStyle, qrPlatformLogoUrl),
          exportSize: kind === 'png' ? 512 : 1024,
        });
        if (kind === 'png') {
          triggerDataUrlDownload(dataUrl, `report-qr-${channel}-512px.png`);
        } else {
          const blob = await directoryPresenceAdminService.downloadReportPostcardStyled(
            seedId,
            channel,
            dataUrl,
          );
          if (!blob) throw new Error('Download failed');
          triggerBlobDownload(blob, `report-postcard-${channel}.pdf`);
        }
        return;
      }
      // No saved design — the classic B/W server render.
      const blob = kind === 'png'
        ? await directoryPresenceAdminService.downloadReportPng(seedId, channel)
        : await directoryPresenceAdminService.downloadReportPostcard(seedId, channel);
      if (!blob) throw new Error('Download failed');
      triggerBlobDownload(
        blob,
        kind === 'png' ? `report-qr-${channel}.png` : `report-postcard-${channel}.pdf`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to download QR artifact',
      );
    } finally {
      setReportQrDownloading(null);
    }
  };

  const handleQrDownload = async (
    variant: 'mail' | 'walkin' | 'social' | 'email',
    kind: 'png' | 'postcard',
    url: string,
  ) => {
    const key = `${variant}-${kind}`;
    setActionError(null);
    try {
      setQrDownloading(key);
      if (claimQrStyle) {
        // A design is saved — render it client-side so the download matches the
        // card preview and the Design modal (the classic server render can't).
        const dataUrl = await generateQrDataUrl({
          ...bannerQrOptions(url, claimQrStyle, qrPlatformLogoUrl),
          exportSize: kind === 'png' ? 512 : 1024,
        });
        if (kind === 'png') {
          triggerDataUrlDownload(dataUrl, `claim-qr-${variant}-512px.png`);
        } else {
          const blob = await directoryPresenceAdminService.downloadClaimInvitePostcardStyled(
            seedId,
            variant,
            dataUrl,
          );
          if (!blob) throw new Error('Download failed');
          triggerBlobDownload(blob, `claim-postcard-${variant}.pdf`);
        }
        return;
      }
      const blob =
        kind === 'png'
          ? await directoryPresenceAdminService.downloadClaimInvitePng(seedId, variant)
          : await directoryPresenceAdminService.downloadClaimInvitePostcard(seedId, variant);
      if (!blob) throw new Error('Download failed');
      triggerBlobDownload(
        blob,
        kind === 'png' ? `claim-qr-${variant}.png` : `claim-postcard-${variant}.pdf`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to download QR artifact',
      );
    } finally {
      setQrDownloading(null);
    }
  };

  const [statusDraft, setStatusDraft] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [revokingTokenId, setRevokingTokenId] = useState<string | null>(null);
  const [generatingEnrichmentToken, setGeneratingEnrichmentToken] = useState(false);
  const [enrichmentTokenLink, setEnrichmentTokenLink] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const handleStatusChange = async () => {
    if (!statusDraft || statusDraft === status) return;
    setActionError(null);
    setActionSuccess(null);
    // 'published' is not a plain status write: publishing flips the listing
    // row public and stamps published_at. Setting the status field alone left
    // seeds reading "published" with is_published=false and a dead View button
    // (2026-10-28). Route it through the publish action instead.
    if (statusDraft === 'published') {
      setStatusDraft('');
      await handlePublish();
      return;
    }
    try {
      setSavingStatus(true);
      await directoryPresenceAdminService.updateStatus(seedId, statusDraft);
      setActionSuccess(`Status changed to "${statusDraft}".`);
      setStatusDraft('');
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to change status',
      );
    } finally {
      setSavingStatus(false);
    }
  };

  const handleRevokeToken = async (tokenId: string) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setRevokingTokenId(tokenId);
      await directoryPresenceAdminService.revokeToken(seedId, tokenId);
      setActionSuccess('Claim token revoked.');
      fetchDetail();
      loadQrKit();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to revoke token',
      );
    } finally {
      setRevokingTokenId(null);
    }
  };

  const handleOutreachStatusChange = async (newStatus: string) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await directoryPresenceAdminService.updateOutreach(seedId, { status: newStatus });
      setActionSuccess(`Outreach status changed to "${newStatus}".`);
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update outreach status',
      );
    }
  };

  const handleSaveOwnerContact = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setSavingOwner(true);
      // status is required by PATCH /outreach — resend the current value so
      // saving contact fields doesn't clobber the lifecycle state.
      await directoryPresenceAdminService.updateOutreach(seedId, {
        status: seed?.outreachStatus || 'unverified',
        ownerName: editOwnerName.trim() || null,
        ownerEmail: editOwnerEmail.trim() || null,
        ownerPhone: editOwnerPhone.trim() || null,
      });
      setActionSuccess('Owner contact updated.');
      setEditingOwner(false);
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update owner contact',
      );
    } finally {
      setSavingOwner(false);
    }
  };

  const handleLogTouch = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setLoggingTouch(true);
      const recon =
        touchReconRole || touchReconGk || touchReconTiming || touchReconHint
          ? {
              contact_reached_role: (touchReconRole || null) as any,
              gatekeeper_name: touchReconGk || null,
              owner_presence_timing: touchReconTiming || null,
              owner_contact_hint: touchReconHint || null,
            }
          : undefined;
      const result = await directoryPresenceAdminService.addOutreachTouch(seedId, {
        channel: touchChannel,
        outcome: (touchOutcome || undefined) as any,
        notes: touchNotes.trim() || undefined,
        recon,
      });
      if (!result) throw new Error('Failed to log touch');
      setActionSuccess(`Touch logged (${touchChannel.replace(/_/g, ' ')}).`);
      setTouchNotes('');
      setTouchOutcome('');
      setTouchReconRole('');
      setTouchReconGk('');
      setTouchReconTiming('');
      setTouchReconHint('');
      loadTouches();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to log touch',
      );
    } finally {
      setLoggingTouch(false);
    }
  };

  const handleProposalDecision = async (
    label: string,
    decision: 'accepted' | 'rejected',
  ) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setDecidingProposal(`${label}:${decision}`);
      await directoryPresenceAdminService.decideProposedCategory(seedId, label, decision);
      setActionSuccess(
        decision === 'accepted'
          ? `"${label}" accepted — registered in the category vocab and added to the listing.`
          : `"${label}" rejected.`,
      );
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to decide proposed category',
      );
    } finally {
      setDecidingProposal(null);
    }
  };

  const handleGenerateEnrichmentToken = async () => {
    setActionError(null);
    setActionSuccess(null);
    setEnrichmentTokenLink(null);
    try {
      setGeneratingEnrichmentToken(true);
      const result = await directoryPresenceAdminService.generateEnrichmentToken(seedId);
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const link = `${origin}/directory/enrich/${result.token}`;
      setEnrichmentTokenLink(link);
      setActionSuccess('Enrichment token generated. Copy the link and send it to the owner.');
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to generate enrichment token',
      );
    } finally {
      setGeneratingEnrichmentToken(false);
    }
  };

  const handleDeleteSeed = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setDeleting(true);
      await directoryPresenceAdminService.deleteSeed(seedId);
      setActionSuccess('Seed deleted. Redirecting to seed list…');
      // Redirect to the seed list after a short delay so the success message is visible.
      setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.location.href = '/settings/admin/directory/presence-seeds';
        }
      }, 800);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete seed',
      );
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  const handleResetEnrichment = async () => {
    if (!confirm('Reset description and keywords to the composed enrichment?')) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setResettingEnrichment(true);
      const result = await directoryPresenceAdminService.resetSeedOverride(seedId);
      setComposedEnrichment(result);
      setActionSuccess('Enrichment reset to composed values.');
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to reset enrichment',
      );
    } finally {
      setResettingEnrichment(false);
    }
  };

  const seed = detail?.seed as any;
  const listing = detail?.listing as any;

  // The shared Verify record modal prefills from a queue-style
  // business_snapshot — a seed has none, so the current listing + owner
  // fields are shaped into the verified_nap / social_profiles / hours keys
  // the modal reads. same_as URLs prefill the social-profile rows with an
  // inferred platform label.
  const seedVerifyEntry = {
    id: seedId,
    business_name: listing?.business_name ?? '',
    category: seed?.category ?? listing?.primary_category ?? null,
    city: listing?.city ?? seed?.city ?? null,
    state: listing?.state ?? seed?.state ?? null,
    business_snapshot: {
      verified_nap: {
        name: listing?.business_name ?? '',
        phone: listing?.phone ?? '',
        whatsapp: listing?.whatsapp_number ?? '',
        address: listing?.address ?? '',
        city: listing?.city ?? '',
        state: listing?.state ?? '',
        zip: listing?.zip_code ?? '',
        website: listing?.website ?? '',
        email: listing?.email ?? '',
        owner_name: seed?.owner_name ?? '',
        owner_phone: seed?.owner_phone ?? '',
        owner_email: seed?.owner_email ?? '',
      },
      hours: listing?.business_hours ?? null,
      social_profiles: (Array.isArray(listing?.same_as) ? listing.same_as : []).map(
        (url: string) => ({ platform: platformFromUrl(url), url }),
      ),
    },
  };
  const provenance = detail?.provenance ?? [];
  const claimTokens = detail?.claimTokens ?? [];
  const status = seed?.status ?? '—';
  // Publish is a first-class action, not a dropdown option: a draft seed is
  // the normal promote state, and an 'invited' seed that was never published
  // is the 2026-10-28 defect (promote minted a claim token, which flipped the
  // status to invited while published_at stayed null — the page then showed no
  // public affordance at all). Keyed on the listing's live flag, not the
  // published_at stamp — the stamp is history, and a seed moved back to draft
  // must offer Publish again (status writes now unpublish the listing too, but
  // rows flipped before the coupling can still carry draft + is_published).
  const canPublish =
    status !== 'claimed' && status !== 'suppressed' &&
    (status === 'draft' || listing?.is_published !== true);
  const canInvite =
    (status === 'published' || status === 'invited') &&
    !claimTokens.some(
      (t) => !t.consumedAt && (!t.expiresAt || new Date(t.expiresAt).getTime() > Date.now()),
    );
  const canEdit = status !== 'claimed';
  // Claimed seeds have been promoted to a real customer relationship — refuse
  // to delete them from the UI to prevent destroying customer data.
  const canDelete = status !== 'claimed';
  // The claim-link banner mirrors the live token, not just a session-fresh
  // mint — publish auto-mints for the courtesy outreach, so the banner stays
  // up even after the "Generate Claim Invite" button retires itself.
  const activeClaimToken =
    claimTokens.find(
      (t) => !t.consumedAt && (!t.expiresAt || new Date(t.expiresAt).getTime() > Date.now()),
    ) ?? null;
  const bannerToken = inviteToken ?? activeClaimToken?.token ?? null;
  const bannerShortCode = inviteToken ? inviteShortCode : (activeClaimToken?.shortCode ?? null);

  // Claim QR kit variants — one tracked redirect URL per delivery channel.
  // Shared by the artifact cards and the QR designer modal.
  const qrVariants = qrKit
    ? [
        {
          variant: 'mail' as const,
          title: 'Mail postcard',
          desc: 'Mailed 4×6 invite — scans record as claim_invite.',
          url: qrKit.qrUrl,
          postcard: true,
          defaultTemplate: 'claim-invite' as QrTemplateName,
        },
        {
          variant: 'walkin' as const,
          title: 'Walk-in leave-behind',
          desc: 'Hand-delivered card — scans record as claim_invite_walkin.',
          url: qrKit.qrUrlWalkin,
          postcard: true,
          defaultTemplate: 'claim-invite' as QrTemplateName,
        },
        {
          variant: 'social' as const,
          title: 'Social / DM link',
          desc: 'Send the tracked link in a DM or post — taps record as claim_invite_social.',
          url: qrKit.qrUrlSocial,
          postcard: false,
          defaultTemplate: 'claim-invite' as QrTemplateName,
        },
        {
          variant: 'email' as const,
          title: 'Email link',
          desc: 'Embed the tracked link in an outreach email — taps record as claim_invite_email.',
          url: qrKit.qrUrlEmail,
          postcard: false,
          defaultTemplate: 'claim-invite' as QrTemplateName,
        },
      ]
    : [];
  const qrDesignerConfig = qrDesignerVariant
    ? qrVariants.find((v) => v.variant === qrDesignerVariant) ?? null
    : null;

  // Report QR kit channels — one tracked redirect URL per delivery channel.
  // Mirrors the claim QR kit but for report delivery (spec §13.6).
  // Each surface carries a template subset + default (the coupon dialog's
  // COUPON_TEMPLATES pattern — per-surface clickable templates).
  const reportQrChannels = reportQrKit
    ? [
        {
          channel: 'in_person' as const,
          title: 'In-person leave-behind',
          desc: 'Printed card QR handed to the owner — scans record as report_delivery_in_person.',
          url: reportQrKit.qrUrlInPerson,
          postcard: true,
          defaultTemplate: 'private-grant' as QrTemplateName,
        },
        {
          channel: 'text' as const,
          title: 'Text message',
          desc: 'Text the tracked link — taps record as report_delivery_text.',
          url: reportQrKit.qrUrlText,
          postcard: false,
          defaultTemplate: 'report-audit' as QrTemplateName,
        },
        {
          channel: 'email' as const,
          title: 'Email link',
          desc: 'Embed the tracked link in an outreach email — taps record as report_delivery_email.',
          url: reportQrKit.qrUrlEmail,
          postcard: false,
          defaultTemplate: 'report-audit' as QrTemplateName,
        },
        {
          channel: 'social' as const,
          title: 'Social / DM link',
          desc: 'Send the tracked link in a DM or post — taps record as report_delivery_social.',
          url: reportQrKit.qrUrlSocial,
          postcard: false,
          defaultTemplate: 'promo' as QrTemplateName,
        },
        {
          channel: 'phone' as const,
          title: 'Phone follow-up',
          desc: 'Send the tracked link after a call — taps record as report_delivery_phone.',
          url: reportQrKit.qrUrlPhone,
          postcard: false,
          defaultTemplate: 'report-audit' as QrTemplateName,
        },
        {
          channel: 'banner' as const,
          title: 'On-page banner',
          desc: 'The tracked link the public listing\'s report banner encodes — "Apply to on-page banner" persists the design to the listing. Scans record as report_banner, outside the delivery funnel.',
          url: typeof window !== 'undefined'
            ? (bannerShortCode
                ? `${window.location.origin}/rb/${bannerShortCode}`
                : `${window.location.origin}/r/seed/${seedId}/banner`)
            : (bannerShortCode ? `/rb/${bannerShortCode}` : ''),
          postcard: false,
          defaultTemplate: 'report-audit' as QrTemplateName,
        },
      ]
    : [];
  const reportQrDesignerConfig = reportQrDesignerChannel
    ? reportQrChannels.find((c) => c.channel === reportQrDesignerChannel) ?? null
    : null;

  // Whether the public /seed-report page will actually render for this seed.
  // Mirrors the public route's rule: latest version with published_at set
  // (listReportVersions returns version DESC) whose status is publicly
  // eligible. The script footer's "Report link" is gated on this so it never
  // presents a dead link before the report passes lint and publishes.
  const latestPublishedVersion = reportVersions.find((v) => v.published_at);
  const reportPubliclyAvailable =
    !!latestPublishedVersion &&
    (latestPublishedVersion.status === 'provisional' ||
      latestPublishedVersion.status === 'complete' ||
      latestPublishedVersion.status === 'claimed');

  // Public shelf page for a category name. Unclaimed seeds render on
  // /place/category shelves (primary + secondaries); claiming flips
  // listing_origin to 'claimed' and moves the listing onto
  // /directory/categories shelves. Canonical platform_categories slugs are
  // required by the /directory surface; the /place endpoint also resolves
  // name-derived slugs, so slugify() is a safe fallback for unregistered
  // labels.
  const categoryShelfHref = (categoryName: string): string => {
    if (!categoryName) return '#';
    const canonical = directoryCategories.find(
      (c) => c.name.trim().toLowerCase() === categoryName.trim().toLowerCase(),
    )?.slug;
    const slug = canonical || slugify(categoryName);
    if (status === 'claimed') {
      return `/directory/categories/${slug}`;
    }
    const cityQs = listing?.city
      ? `?city=${encodeURIComponent(listing.city)}${
          listing.state ? `&state=${encodeURIComponent(listing.state)}` : ''
        }`
      : '';
    return `/place/category/${slug}${cityQs}`;
  };

  // City shelf page — /place/city/{city}-{state} for unclaimed seeds,
  // /directory/location/{city}-{state} once claimed (that surface needs a
  // state segment to parse, so no link without one).
  const cityShelf =
    status === 'claimed'
      ? listing?.city && listing?.state
        ? `/directory/location/${slugify(listing.city)}-${slugify(listing.state)}`
        : null
      : listing?.city
        ? getPlaceCityShelfUrl(listing.city, listing.state)
        : null;

  // Smart-paste: a full pasted address ("123 Main St, Kansas City, MO
  // 64124") splits into its fields — same behavior as the Create Seed
  // form + Verify record modal. Suite/unit stays on the street line;
  // parsed components fill their fields when present.
  // The parser exists to split a PASTED full address into the fields —
  // running it on every keystroke mangles partial input (a comma typed
  // mid-edit, e.g. "711 E Thompson Rd," before ", Suite B", parses wrong
  // and scatters the pieces). Paste-only split keeps typing plain.
  const handleEditAddressPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!pasted || !addressParser.canParse(pasted)) return;
    e.preventDefault();
    const parsed = addressParser.parse(pasted);
    setEditAddress(
      [parsed.address_line1, parsed.address_line2].filter(Boolean).join(', ') ||
        pasted,
    );
    setEditCity((prev) => parsed.city ?? prev);
    setEditState((prev) =>
      parsed.state && US_STATES.includes(parsed.state) ? parsed.state : prev,
    );
    setEditZipCode((prev) => parsed.postal_code ?? prev);
  };

  const handleGetCoordinates = async () => {
    if (!editAddress.trim() || !editCity.trim() || !editZipCode.trim()) {
      setActionError('Please fill in address, city, and ZIP code before geocoding.');
      return;
    }

    setGeocoding(true);
    setActionError(null);

    try {
      const coordinates = await geocodeAddress({
        address_line1: editAddress,
        city: editCity,
        state: editState,
        postal_code: editZipCode,
        country_code: 'US',
      });

      if (coordinates) {
        setEditLatitude(String(coordinates.latitude));
        setEditLongitude(String(coordinates.longitude));
      } else {
        setActionError('Could not find coordinates for this address. Please check the address and try again.');
      }
    } catch (err) {
      clientLogger.error('Failed to geocode seed address:', { detail: err });
      setActionError(err instanceof Error ? err.message : 'Failed to geocode address.');
    } finally {
      setGeocoding(false);
    }
  };

  const startEditing = () => {
    setEditPhone(listing?.phone ?? '');
    setEditWhatsapp(listing?.whatsapp_number ?? '');
    setEditWebsite(listing?.website ?? '');
    setEditDescription(stripDisclosure(listing?.description));
    setEditPrimaryCategory(seed?.category ?? listing?.primary_category ?? '');
    setEditSecondaryCategories(
      Array.isArray(listing?.secondary_categories) ? listing.secondary_categories : [],
    );
    setEditSlug(listing?.slug ?? '');
    // Snapshot-born seeds carry the whole formatted address in `address`
    // with city/state/zip left empty — split it on open so the fields are
    // populated (the geocoder needs ZIP) and the next save stores
    // street-only + components. Guard: a bare "street, Suite X" value has
    // no postal code and no real city+state, so it is left untouched.
    const rawAddress = listing?.address ?? '';
    let street = rawAddress;
    let city = listing?.city ?? '';
    let state = listing?.state ?? '';
    let zip = listing?.zip_code ?? '';
    if (rawAddress && addressParser.canParse(rawAddress)) {
      const parsed = addressParser.parse(rawAddress);
      // postal_code alone isn't proof — the parser emits "711" as a zip for
      // "711 E Thompson Rd, Suite B". Require a real 5-digit ZIP or a
      // city+state pair, else it's street+secondary and must not split.
      const looksLikeFullAddress =
        (!!parsed.postal_code && /^\d{5}(-\d{4})?$/.test(parsed.postal_code)) ||
        !!(parsed.city && parsed.state && US_STATES.includes(parsed.state));
      if (looksLikeFullAddress) {
        street =
          [parsed.address_line1, parsed.address_line2].filter(Boolean).join(', ') ||
          rawAddress;
        city = parsed.city ?? city;
        state = parsed.state && US_STATES.includes(parsed.state) ? parsed.state : state;
        zip = parsed.postal_code ?? zip;
      }
    }
    setEditAddress(street);
    setEditCity(city);
    setEditState(state);
    setEditZipCode(zip);
    setEditLatitude(listing?.latitude != null ? String(listing.latitude) : '');
    setEditLongitude(listing?.longitude != null ? String(listing.longitude) : '');
    setEditSnapReported(!!listing?.snap_ebt_reported);
    const asOf = listing?.snap_ebt_as_of
      ? new Date(listing.snap_ebt_as_of).toISOString().slice(0, 10)
      : '';
    setEditSnapAsOf(asOf);
    setEditSnapSource(listing?.snap_ebt_source ?? '');
    setEditSnapSourceName(listing?.snap_ebt_source_name ?? '');
    const triState = (v: any): '' | 'true' | 'false' =>
      v === true ? 'true' : v === false ? 'false' : '';
    setEditDelivery(triState(listing?.delivery_offered));
    setEditPickup(triState(listing?.pickup_offered));
    setEditFulfillmentAsOf(
      listing?.fulfillment_as_of
        ? new Date(listing.fulfillment_as_of).toISOString().slice(0, 10)
        : '',
    );
    setEditFulfillmentSourceName(listing?.fulfillment_source_name ?? '');
    setEditAttributes(
      Array.isArray(listing?.attributes) ? listing.attributes.map((a: any) => ({ ...a })) : [],
    );
    // Category-aware attribute presets — universal definitions always return;
    // category-specific ones match the seed's primary category (name or slug).
    setAttributeDefsLoading(true);
    directoryPresenceAdminService
      .listAttributeDefinitions(seed?.category ?? listing?.primary_category ?? '')
      .then((defs) => setAttributeDefs(defs))
      .catch(() => setAttributeDefs([]))
      .finally(() => setAttributeDefsLoading(false));
    // Scan/audit-sourced suggestions — gold-standard scans, business audits,
    // and discovery scans linked to this seed or sharing its category.
    setAttributeSuggestionsLoading(true);
    setDismissedSuggestions(new Set());
    directoryPresenceAdminService
      .listAttributeSuggestions(seedId)
      .then((r) => {
        setAttributeSuggestions(r.suggestions);
        setAttributeRecommendations(r.recommendations);
      })
      .catch(() => {
        setAttributeSuggestions([]);
        setAttributeRecommendations([]);
      })
      .finally(() => setAttributeSuggestionsLoading(false));
    setEditProvenance(
      provenance.map((p) => ({
        fieldKey: p.fieldKey,
        value: p.value ?? '',
        sourceName: p.sourceName ?? '',
        sourceUrl: p.sourceUrl ?? '',
        confidence: (p.confidence ?? 'medium') as 'high' | 'medium' | 'low',
        showOnPublic: !!p.showOnPublic,
      })),
    );
    setEditHours(parseHours(listing?.business_hours));
    setEditTimezone(
      listing?.business_hours?.timezone ||
        inferTimezoneFromState(listing?.state) ||
        'America/New_York',
    );
    const hoursProv = provenance.find((p) => p.fieldKey === 'hours');
    setEditHoursSource(hoursProv?.sourceName ?? '');
    setEditHoursSourceUrl(hoursProv?.sourceUrl ?? '');
    setActionError(null);
    setActionSuccess(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setActionError(null);
  };

  const addEditProvenanceRow = () =>
    setEditProvenance((rows) => [
      ...rows,
      {
        fieldKey: 'hours',
        value: '',
        sourceName: '',
        sourceUrl: '',
        confidence: 'medium',
        showOnPublic: true,
      },
    ]);
  const removeEditProvenanceRow = (idx: number) =>
    setEditProvenance((rows) => rows.filter((_, i) => i !== idx));
  const updateEditProvenanceRow = (
    idx: number,
    patch: Partial<EditProvenanceRow>,
  ) =>
    setEditProvenance((rows) =>
      rows.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    );

  const updateAttribute = (idx: number, patch: Partial<DirectoryListingAttribute>) =>
    setEditAttributes((attrs) => attrs.map((a, i) => (i === idx ? { ...a, ...patch } : a)));

  const removeAttribute = (idx: number) =>
    setEditAttributes((attrs) => attrs.filter((_, i) => i !== idx));

  const toggleAttribute = (def: DirectoryAttributeDefinition) =>
    setEditAttributes((attrs) =>
      attrs.some((a) => a.key === def.attributeKey)
        ? attrs.filter((a) => a.key !== def.attributeKey)
        : [...attrs, { key: def.attributeKey, label: def.label }],
    );

  const addCustomAttribute = () =>
    setEditAttributes((attrs) => [...attrs, { key: '', label: '' }]);

  // Accept a scan/audit-sourced suggestion — carries the analyst-recorded
  // evidence (source platform + URL + as_of) onto the attribute entry.
  const acceptSuggestion = (s: DirectoryAttributeSuggestion) =>
    setEditAttributes((attrs) =>
      attrs.some((a) => a.key === s.key)
        ? attrs
        : [
            ...attrs,
            {
              key: s.matchedDefinitionKey || s.key,
              label: s.label,
              sourcePlatform: s.sourcePlatform || undefined,
              sourceUrl: s.sourceUrl || undefined,
              asOf: s.asOf || undefined,
            },
          ],
    );

  const dismissSuggestion = (key: string) =>
    setDismissedSuggestions((prev) => new Set(dismissedSuggestions).add(key));

  // Accept an advisory audit recommendation — no observed evidence exists,
  // so the chip is stamped as an audit recommendation (not a sourced
  // observation) unless the operator overrides the source fields below.
  const acceptRecommendation = (r: DirectoryAttributeRecommendation) =>
    setEditAttributes((attrs) =>
      attrs.some((a) => a.key === (r.matchedDefinitionKey || r.key))
        ? attrs
        : [
            ...attrs,
            {
              key: r.matchedDefinitionKey || r.key,
              label: r.label,
              sourcePlatform: 'audit_recommendation',
            },
          ],
    );

  const handleSaveFields = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setSavingFields(true);
      const fields: any = {
        phone: editPhone.trim() || undefined,
        whatsapp: editWhatsapp.trim() || undefined,
        website: editWebsite.trim() || undefined,
        description: editDescription.trim() || null,
        primaryCategory: editPrimaryCategory.trim() || null,
        secondaryCategories: editSecondaryCategories,
        address: editAddress.trim() || undefined,
        city: editCity.trim() || undefined,
        state: editState.trim() || undefined,
        zipCode: editZipCode.trim() || null,
        latitude: editLatitude.trim() && !Number.isNaN(Number(editLatitude)) ? Number(editLatitude) : null,
        longitude: editLongitude.trim() && !Number.isNaN(Number(editLongitude)) ? Number(editLongitude) : null,
        slug: editSlug.trim() || null,
      };

      // Business hours — only include if any day is not closed
      const hasHours = DAYS.some((day) => !editHours[day].closed);
      if (hasHours) {
        const hoursObj: Record<string, DayHours> = {};
        for (const day of DAYS) {
          hoursObj[day] = editHours[day];
        }
        fields.businessHours = { ...hoursObj, timezone: editTimezone };
      } else {
        fields.businessHours = null;
      }
      if (editSnapReported !== !!listing?.snap_ebt_reported) {
        fields.snapEbtReported = editSnapReported;
      }
      if (editSnapReported) {
        if (editSnapAsOf) {
          const d = new Date(`${editSnapAsOf}T00:00:00.000Z`);
          fields.snapEbtAsOf = Number.isNaN(d.getTime()) ? null : d;
        } else {
          fields.snapEbtAsOf = null;
        }
        fields.snapEbtSource = editSnapSource.trim() || null;
        fields.snapEbtSourceName = editSnapSourceName.trim() || null;
      } else {
        fields.snapEbtAsOf = null;
        fields.snapEbtSource = null;
        fields.snapEbtSourceName = null;
      }

      // OQ1 fulfillment — tri-state; a change to either determination also
      // restamps the shared provenance columns as ops_review.
      const toTri = (v: '' | 'true' | 'false') =>
        v === 'true' ? true : v === 'false' ? false : null;
      const newDelivery = toTri(editDelivery);
      const newPickup = toTri(editPickup);
      if (newDelivery !== (listing?.delivery_offered ?? null)) {
        fields.deliveryOffered = newDelivery;
      }
      if (newPickup !== (listing?.pickup_offered ?? null)) {
        fields.pickupOffered = newPickup;
      }
      if (fields.deliveryOffered !== undefined || fields.pickupOffered !== undefined) {
        if (editFulfillmentAsOf) {
          const d = new Date(`${editFulfillmentAsOf}T00:00:00.000Z`);
          fields.fulfillmentAsOf = Number.isNaN(d.getTime()) ? null : d.toISOString();
        } else {
          fields.fulfillmentAsOf = null;
        }
        fields.fulfillmentSource = 'ops_review';
        fields.fulfillmentSourceName = editFulfillmentSourceName.trim() || null;
      }

      // Sourced attributes — serialize the structured picker state. Each
      // attribute carries its own evidence; never inferred from category labels.
      let attributesSource: { sourceName?: string; sourceUrl?: string } | null = null;
      const cleanedAttributes = editAttributes
        .map((a) => ({
          key: (a.key || '').trim(),
          label: (a.label || '').trim(),
          sourcePlatform: (a.sourcePlatform || '').trim() || undefined,
          sourceUrl: (a.sourceUrl || '').trim() || undefined,
          asOf: (a.asOf || '').trim() || undefined,
          ownerConfirmed: a.ownerConfirmed === true ? true : undefined,
        }))
        .filter((a) => a.key || a.label);
      for (const a of cleanedAttributes) {
        if (!a.key || !a.label) {
          throw new Error('Each attribute requires a key and a label.');
        }
        if (a.sourceUrl && !/^https?:\/\//i.test(a.sourceUrl)) {
          throw new Error(`Attribute "${a.label}" has an invalid source URL (must start with http:// or https://).`);
        }
      }
      if (new Set(cleanedAttributes.map((a) => a.key)).size !== cleanedAttributes.length) {
        throw new Error('Attribute keys must be unique.');
      }
      fields.attributes = cleanedAttributes.length > 0 ? cleanedAttributes : null;
      const firstSource = cleanedAttributes.find((a) => a.sourcePlatform || a.sourceUrl);
      if (firstSource) {
        attributesSource = {
          sourceName: firstSource.sourcePlatform || undefined,
          sourceUrl: firstSource.sourceUrl || undefined,
        };
      }

      const provenanceUpdates = editProvenance
        .filter((row) => row.fieldKey && (row.value || row.sourceName))
        .map((row) => ({
          fieldKey: row.fieldKey,
          value: row.value.trim() || undefined,
          sourceName: row.sourceName.trim() || undefined,
          sourceUrl: row.sourceUrl.trim() || undefined,
          confidence: row.confidence,
          showOnPublic: row.showOnPublic,
        }));

      // Add/replace hours provenance if hours are set and a source is provided
      if (hasHours && (editHoursSource.trim() || editHoursSourceUrl.trim())) {
        // Remove any existing hours row from the list (we replace it)
        const filtered = provenanceUpdates.filter(
          (p) => p.fieldKey !== 'hours',
        );
        filtered.push({
          fieldKey: 'hours',
          value: undefined,
          sourceName: editHoursSource.trim() || undefined,
          sourceUrl: editHoursSourceUrl.trim() || undefined,
          confidence: 'high',
          showOnPublic: true,
        });
        provenanceUpdates.length = 0;
        provenanceUpdates.push(...filtered);
      }

      // Add/replace description provenance when the operator overrides description
      if (editDescription.trim()) {
        const filtered = provenanceUpdates.filter(
          (p) => p.fieldKey !== 'description',
        );
        filtered.push({
          fieldKey: 'description',
          value: editDescription.trim(),
          sourceName: 'operator_override',
          sourceUrl: undefined,
          confidence: 'high',
          showOnPublic: true,
        });
        provenanceUpdates.length = 0;
        provenanceUpdates.push(...filtered);
      }

      // Add/replace attributes provenance when sourced attributes are set
      if (fields.attributes !== undefined && fields.attributes !== null) {
        const filtered = provenanceUpdates.filter(
          (p) => p.fieldKey !== 'attributes',
        );
        filtered.push({
          fieldKey: 'attributes',
          value: undefined,
          sourceName: attributesSource?.sourceName || 'operator_override',
          sourceUrl: attributesSource?.sourceUrl || undefined,
          confidence: 'high',
          showOnPublic: true,
        });
        provenanceUpdates.length = 0;
        provenanceUpdates.push(...filtered);
      }

      await directoryPresenceAdminService.updateFields(
        seedId,
        fields,
        provenanceUpdates,
      );
      setActionSuccess('Fields updated.');
      setEditing(false);
      fetchDetail();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update fields',
      );
    } finally {
      setSavingFields(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Presence Seed"
          backLink={{
            href: '/settings/admin/directory/presence-seeds',
            label: 'Back to seeds',
          }}
        />
        <div className="text-center py-12 text-gray-500">Loading seed...</div>
      </div>
    );
  }

  if (error || !detail || !seed) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Presence Seed"
          backLink={{
            href: '/settings/admin/directory/presence-seeds',
            label: 'Back to seeds',
          }}
        />
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error || 'Seed not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={listing?.business_name ?? seed.id}
        description={`Seed ${seed.id} · Tenant ${seed.tenant_id}`}
        backLink={{
          href: '/settings/admin/directory/presence-seeds',
          label: 'Back to seeds',
        }}
        badge={
          <span
            className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${
              STATUS_COLORS[status] || 'bg-gray-100 text-gray-700'
            }`}
          >
            {status}
          </span>
        }
        actions={
          <Link
            href={`/settings/admin/directory/presence-seeds/${seed.id}/cascade`}
            className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
          >
            <Clock className="w-4 h-4" />
            Cascade
          </Link>
        }
      />

      {actionError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">
          {actionSuccess}
        </div>
      )}
      {bannerToken && listing?.slug && (
        <div className="bg-blue-50 border border-blue-200 px-4 py-3 rounded-lg space-y-3">
          <div>
            <p className="text-sm font-medium text-blue-900 mb-1">Claim Link</p>
            {bannerShortCode && (
              <div className="mb-2">
                <p className="text-xs text-blue-600 mb-0.5">Short link (preferred for SMS / DM)</p>
                <p className="text-sm text-blue-700 break-all font-mono">
                  {typeof window !== 'undefined'
                    ? `${window.location.origin}/c/${bannerShortCode}`
                    : `/c/${bannerShortCode}`}
                </p>
                <button
                  className="mt-1 text-xs text-blue-600 underline"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      const link = `${window.location.origin}/c/${bannerShortCode}`;
                      navigator.clipboard.writeText(link);
                    }
                  }}
                >
                  Copy short link
                </button>
              </div>
            )}
            <p className="text-xs text-blue-600 mb-0.5">Full link</p>
            <p className="text-sm text-blue-700 break-all font-mono">
              {typeof window !== 'undefined'
                ? `${window.location.origin}/place/claim/${bannerToken}`
                : `/place/claim/${bannerToken}`}
            </p>
            <button
              className="mt-2 text-xs text-blue-600 underline"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  const link = `${window.location.origin}/place/claim/${bannerToken}`;
                  navigator.clipboard.writeText(link);
                }
              }}
            >
              Copy claim link
            </button>
          </div>
          <div className="border-t border-blue-200 pt-3">
            <p className="text-sm font-medium text-blue-900 mb-1">Retail Preview Link</p>
            <p className="text-xs text-blue-600 mb-1">
              Private preview of the business profile for the owner. Token-gated, not indexed.
            </p>
            <p className="text-sm text-blue-700 break-all font-mono">
              {typeof window !== 'undefined'
                ? `${window.location.origin}/retail/${listing.slug}?preview=${bannerToken}`
                : `/retail/${listing.slug}?preview=${bannerToken}`}
            </p>
            <button
              className="mt-2 text-xs text-blue-600 underline"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  const link = `${window.location.origin}/retail/${listing.slug}?preview=${bannerToken}`;
                  navigator.clipboard.writeText(link);
                }
              }}
            >
              Copy preview link
            </button>
          </div>
        </div>
      )}

      {/* Actions — wrap on small screens; controls go full-width on phones
          (this cockpit runs the walk-in workflow) and labels never wrap inside
          a button. */}
      <div className="flex flex-wrap gap-2 sm:gap-3">
        {canPublish && (
          <button
            onClick={handlePublish}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
          >
            <CheckCircle className="w-4 h-4" /> Publish Listing
          </button>
        )}
        {canInvite && (
          <button
            onClick={handleInvite}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700"
          >
            <Send className="w-4 h-4" /> Generate Claim Invite
          </button>
        )}
        {listing?.slug && listing.is_published ? (
          <Link
            href={status === 'claimed' ? `/directory/${listing.slug}` : `/place/${listing.slug}`}
            target="_blank"
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
          >
            <ExternalLink className="w-4 h-4" /> View Public Listing
          </Link>
        ) : listing?.slug ? (
          <span
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 border border-gray-200 text-gray-400 rounded-lg text-sm font-medium cursor-not-allowed"
            title="Publish the listing before viewing the public page"
          >
            <ExternalLink className="w-4 h-4" /> View Public Listing
          </span>
        ) : null}
        {listing?.slug && (
          <Link
            href={`/settings/admin/directory/presence-seeds/${seedId}/retail-preview`}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
          >
            <Sparkles className="w-4 h-4" /> Customize Retail Preview
          </Link>
        )}
        {/* Status changer — select + button travel as one pair */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusDraft || status}
            onChange={(e) => setStatusDraft(e.target.value)}
            disabled={savingStatus}
            className="flex-1 sm:flex-none min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-700 disabled:opacity-50"
            title="Change seed status"
          >
            <option value="draft">draft</option>
            <option value="published">published</option>
            <option value="invited">invited</option>
            <option value="claimed">claimed</option>
            <option value="suppressed">suppressed</option>
          </select>
          <button
            onClick={handleStatusChange}
            disabled={savingStatus || !statusDraft || statusDraft === status}
            className="inline-flex items-center gap-1 whitespace-nowrap px-3 py-2 bg-gray-700 text-white rounded-lg text-sm font-medium hover:bg-gray-800 disabled:opacity-50"
            title="Apply status change"
          >
            {savingStatus ? 'Saving...' : 'Set Status'}
          </button>
        </div>
        {canEdit && !editing && (
          <button
            onClick={startEditing}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
          >
            <Pencil className="w-4 h-4" /> Edit Fields
          </button>
        )}
        {canEdit && !editing && (
          <button
            onClick={() => setShowSeedVerifyModal(true)}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 border border-amber-300 text-amber-700 rounded-lg text-sm font-medium hover:bg-amber-50"
            title="Verify this record on a call or visit — writes provenance, socials, hours, and owner contact to the seed"
          >
            <Phone className="w-4 h-4" /> Verify record
          </button>
        )}
        {canDelete && !editing && (
          <button
            onClick={() => setConfirmingDelete(true)}
            disabled={deleting}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto whitespace-nowrap px-4 py-2 border border-red-300 text-red-700 rounded-lg text-sm font-medium hover:bg-red-50 disabled:opacity-50"
            title="Permanently delete this seed and its tenant"
          >
            <Trash2 className="w-4 h-4" /> Delete Seed
          </button>
        )}
      </div>

      {/* Delete confirmation modal */}
      {confirmingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-gray-900">Delete this seed?</h2>
            <p className="mt-2 text-sm text-gray-600">
              This permanently deletes the seed, its directory listing, the seed
              tenant, and all related claim tokens, provenance, and campaign
              links. This cannot be undone.
            </p>
            <p className="mt-2 text-sm text-gray-900 font-medium">
              {listing?.business_name ?? seed.id}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                disabled={deleting}
                className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteSeed}
                disabled={deleting}
                className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {deleting ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Listing summary */}
        <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">Listing</h2>
          <dl className="text-sm space-y-2">
            <div className="flex gap-2">
              <Tag className="w-4 h-4 text-gray-400 mt-0.5" />
              <div>
                <dt className="text-gray-500">Primary category</dt>
                <dd className="text-gray-900">
                  <Link
                    href={categoryShelfHref(seed.category)}
                    target="_blank"
                    title="Open the public category shelf page"
                    className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                  >
                    {seed.category}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </dd>
              </div>
            </div>
            <div className="flex gap-2">
              <MapPin className="w-4 h-4 text-gray-400 mt-0.5" />
              <div>
                <dt className="text-gray-500">Location</dt>
                <dd className="text-gray-900">
                  {listing?.address}, {listing?.city}, {listing?.state}{' '}
                  {listing?.zip_code}
                </dd>
              </div>
            </div>
            {cityShelf && (
              <div className="flex gap-2">
                <MapPin className="w-4 h-4 text-gray-400 mt-0.5" />
                <div>
                  <dt className="text-gray-500">City shelf</dt>
                  <dd className="text-gray-900">
                    <Link
                      href={cityShelf}
                      target="_blank"
                      title="Open the public city shelf page"
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                    >
                      {listing.city}
                      {listing.state ? `, ${listing.state}` : ''}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </dd>
                </div>
              </div>
            )}
            {listing?.phone && (
              <div className="flex gap-2">
                <Phone className="w-4 h-4 text-gray-400 mt-0.5" />
                <div>
                  <dt className="text-gray-500">Phone</dt>
                  <dd className="text-gray-900">{listing.phone}</dd>
                </div>
              </div>
            )}
            {listing?.whatsapp_number && (
              <div className="flex gap-2">
                <MessageCircle className="w-4 h-4 text-gray-400 mt-0.5" />
                <div>
                  <dt className="text-gray-500">WhatsApp</dt>
                  <dd className="text-gray-900">
                    {listing.whatsapp_number}
                    {whatsappHref(listing.whatsapp_number) && (
                      <a
                        href={whatsappHref(listing.whatsapp_number)!}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 text-xs text-blue-600 hover:underline"
                      >
                        Chat
                      </a>
                    )}
                  </dd>
                </div>
              </div>
            )}
            {listing?.website && (
              <div className="flex gap-2">
                <Globe className="w-4 h-4 text-gray-400 mt-0.5" />
                <div>
                  <dt className="text-gray-500">Website</dt>
                  <dd>
                    <a
                      href={listing.website}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline break-all"
                    >
                      {listing.website}
                    </a>
                  </dd>
                </div>
              </div>
            )}
            {listing?.secondary_categories?.length > 0 && (
              <div>
                <dt className="text-gray-500">Secondary categories</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {listing.secondary_categories.map((cat: string) => (
                    <Link
                      key={cat}
                      href={categoryShelfHref(cat)}
                      target="_blank"
                      title={`Open the public "${cat}" shelf page`}
                      className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {cat}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  ))}
                  {(status === 'draft' || status === 'suppressed') && (
                    <span className="text-xs text-gray-400 self-center">
                      Listing appears on these shelves once published.
                    </span>
                  )}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-gray-500">Hours</dt>
              <dd className="text-gray-900 text-xs">
                {listing?.business_hours ? (
                  <span>{formatHoursForDisplay(listing.business_hours)}</span>
                ) : (
                  <span className="text-gray-400">
                    Not sourced — omitted from public listing
                  </span>
                )}
              </dd>
            </div>
            <div className="flex gap-2">
              <ShieldCheck className="w-4 h-4 text-gray-400 mt-0.5" />
              <div>
                <dt className="text-gray-500">Identity confidence</dt>
                <dd className="text-gray-900">{seed.identity_confidence}</dd>
              </div>
            </div>
            <div>
              <dt className="text-gray-500">Category fit</dt>
              <dd className="text-gray-900">{seed.category_fit}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Seed batch</dt>
              <dd className="text-gray-900">{seed.seed_batch}</dd>
            </div>
            {seed.notes && (
              <div>
                <dt className="text-gray-500">Notes</dt>
                <dd className="text-gray-900 whitespace-pre-wrap">
                  {seed.notes}
                </dd>
              </div>
            )}
          </dl>
        </section>

        {/* SNAP / EBT + Lifecycle */}
        <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">
            SNAP / EBT &amp; Lifecycle
          </h2>
          <dl className="text-sm space-y-2">
            <div>
              <dt className="text-gray-500">SNAP/EBT reported</dt>
              <dd className="text-gray-900">
                {listing?.snap_ebt_reported ? 'Yes' : 'No'}
              </dd>
            </div>
            {listing?.snap_ebt_reported && (
              <>
                <div>
                  <dt className="text-gray-500">As of</dt>
                  <dd className="text-gray-900">
                    {formatDate(listing.snap_ebt_as_of)}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Source</dt>
                  <dd className="text-gray-900">
                    {listing.snap_ebt_source || '—'}
                    {listing.snap_ebt_source_name
                      ? ` (${listing.snap_ebt_source_name})`
                      : ''}
                  </dd>
                </div>
              </>
            )}
            <div className="pt-2 border-t border-gray-100">
              <dt className="text-gray-500">Delivery offered</dt>
              <dd className="text-gray-900">
                {listing?.delivery_offered === true
                  ? 'Yes'
                  : listing?.delivery_offered === false
                    ? 'No (explicit negative)'
                    : '— unobserved'}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Pickup ordering</dt>
              <dd className="text-gray-900">
                {listing?.pickup_offered === true
                  ? 'Yes'
                  : listing?.pickup_offered === false
                    ? 'No (explicit negative)'
                    : '— unobserved'}
              </dd>
            </div>
            {(listing?.delivery_offered != null || listing?.pickup_offered != null) && (
              <div>
                <dt className="text-gray-500">Fulfillment provenance</dt>
                <dd className="text-gray-900">
                  {formatDate(listing.fulfillment_as_of)}
                  {' · '}
                  {listing.fulfillment_source || '—'}
                  {listing.fulfillment_source_name
                    ? ` (${listing.fulfillment_source_name})`
                    : ''}
                </dd>
              </div>
            )}
            <div className="pt-2 border-t border-gray-100">
              <dt className="text-gray-500">Created</dt>
              <dd className="text-gray-900">{formatDate(seed.created_at)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Published</dt>
              <dd className="text-gray-900">{formatDate(seed.published_at)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Invited</dt>
              <dd className="text-gray-900">{formatDate(seed.invited_at)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Claimed</dt>
              <dd className="text-gray-900">{formatDate(seed.claimed_at)}</dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Provenance */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Field Provenance</h2>
        {provenance.length === 0 ? (
          <p className="text-sm text-gray-500">No provenance rows recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-gray-600">
                  <th className="py-2 px-3 font-medium">Field</th>
                  <th className="py-2 px-3 font-medium">Value</th>
                  <th className="py-2 px-3 font-medium">Source</th>
                  <th className="py-2 px-3 font-medium">Confidence</th>
                  <th className="py-2 px-3 font-medium">Public</th>
                  <th className="py-2 px-3 font-medium">Accessed</th>
                </tr>
              </thead>
              <tbody>
                {provenance.map((p) => (
                  <tr key={p.id} className="border-b border-gray-100">
                    <td className="py-2 px-3 font-medium text-gray-900">
                      {p.fieldKey}
                    </td>
                    <td className="py-2 px-3 text-gray-700">
                      {p.value || '—'}
                    </td>
                    <td className="py-2 px-3 text-gray-700">
                      {p.sourceName || '—'}
                      {p.sourceUrl && (
                        <>
                          {' '}
                          ·{' '}
                          <a
                            href={p.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 hover:underline break-all"
                          >
                            link
                          </a>
                        </>
                      )}
                    </td>
                    <td className="py-2 px-3 text-gray-700">
                      {p.confidence}
                    </td>
                    <td className="py-2 px-3">
                      {p.showOnPublic ? (
                        <span className="text-green-600">Yes</span>
                      ) : (
                        <span className="text-gray-400">No</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-gray-700">
                      {formatDate(p.accessedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* OQ5 — observed_assets (migration 337): verified_on_surface audit
          assets stored as internal seed metadata. Underexposed entries are
          the pitch-worthy ones — none of this renders publicly. */}
      {Array.isArray(seed.observed_assets) && seed.observed_assets.length > 0 && (
        <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">Observed Assets</h2>
          <ul className="space-y-3">
            {seed.observed_assets.map((a: any, i: number) => (
              <li key={i} className="border-b border-gray-100 pb-3 last:border-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-900">{a.asset || '—'}</span>
                  {a.underexposed === true && (
                    <span className="text-xs bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">
                      underexposed
                    </span>
                  )}
                  {a.observed_on && (
                    <span className="text-xs text-gray-500">· {a.observed_on}</span>
                  )}
                </div>
                {a.evidence && (
                  <p className="text-sm text-gray-600 mt-1">{a.evidence}</p>
                )}
                {a.underexposure_note && (
                  <p className="text-xs text-amber-700 mt-1">{a.underexposure_note}</p>
                )}
                {a.source_url && (
                  <a
                    href={a.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-blue-600 hover:underline break-all"
                  >
                    {a.source_url}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Owner verification (migration 274) — the consent-of-record plus
          owner-proposed categories awaiting operator acceptance */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Owner Verification</h2>
        {seed.owner_verified_at ? (
          <p className="text-sm text-gray-700">
            Owner confirmed their categories and attributes at claim submit on{' '}
            {formatDate(seed.owner_verified_at)}
            {seed.owner_verification?.confirmedBy
              ? ` (claimant ${seed.owner_verification.confirmedBy})`
              : ''}
            . Confirmed fields carry provenance{' '}
            <code className="text-xs bg-gray-100 px-1 rounded">owner_claim</code>{' '}
            and the category fit is marked verified.
          </p>
        ) : (
          <p className="text-sm text-gray-500">
            Not yet verified — the owner is asked to confirm categories and
            attributes on the claim page before the claim can be submitted.
          </p>
        )}

        {seed.owner_verification?.legalAcceptance && (
          <p className="text-xs text-gray-500">
            Legal acceptance: Terms {seed.owner_verification.legalAcceptance.termsVersion || 'unknown'} ·{' '}
            Privacy {seed.owner_verification.legalAcceptance.privacyVersion || 'unknown'}
            {seed.owner_verification.legalAcceptance.acceptedAt
              ? ` · ${formatDate(seed.owner_verification.legalAcceptance.acceptedAt)}`
              : ''}
          </p>
        )}

        {Array.isArray(seed.owner_proposed_categories) &&
          seed.owner_proposed_categories.length > 0 && (
            <div className="pt-2 space-y-2">
              <h3 className="text-sm font-semibold text-gray-900">
                Owner-proposed categories
              </h3>
              <p className="text-xs text-gray-500">
                Labels the owner typed that aren&apos;t in the category vocab.
                Nothing is published until accepted — accept registers the
                label in the vocab and adds it to the listing.
              </p>
              <ul className="divide-y divide-gray-100">
                {seed.owner_proposed_categories.map((p: any) => (
                  <li
                    key={p.label}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-sm font-medium text-gray-900">
                        {p.label}
                      </span>
                      <span className="ml-2 text-xs text-gray-500">
                        {p.role === 'primary' ? 'primary' : 'secondary'} ·{' '}
                        proposed {formatDate(p.proposed_at)}
                      </span>
                    </div>
                    {p.status === 'pending' ? (
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleProposalDecision(p.label, 'accepted')}
                          disabled={decidingProposal !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 disabled:opacity-50"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          {decidingProposal === `${p.label}:accepted`
                            ? 'Accepting…'
                            : 'Accept'}
                        </button>
                        <button
                          onClick={() => handleProposalDecision(p.label, 'rejected')}
                          disabled={decidingProposal !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          {decidingProposal === `${p.label}:rejected`
                            ? 'Rejecting…'
                            : 'Reject'}
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`text-xs font-medium ${
                          p.status === 'accepted'
                            ? 'text-green-600'
                            : 'text-red-500'
                        }`}
                      >
                        {p.status}
                        {p.decided_at ? ` · ${formatDate(p.decided_at)}` : ''}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
      </section>

      {/* Claim tokens */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Claim Tokens</h2>
        {claimTokens.length === 0 ? (
          <p className="text-sm text-gray-500">
            {status === 'draft' || status === 'suppressed'
              ? 'No claim tokens minted. Publish the listing first, then use “Generate Claim Invite” to mint one.'
              : 'No claim tokens minted. Use “Generate Claim Invite” to mint one.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-gray-600">
                  <th className="py-2 px-3 font-medium">Token ID</th>
                  <th className="py-2 px-3 font-medium">Claim Link</th>
                  <th className="py-2 px-3 font-medium">Expires</th>
                  <th className="py-2 px-3 font-medium">Consumed</th>
                  <th className="py-2 px-3 font-medium">Consumed by</th>
                  <th className="py-2 px-3 font-medium">Created</th>
                  <th className="py-2 px-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {claimTokens.map((t) => {
                  const isActive = !t.consumedAt;
                  const claimUrl =
                    typeof window !== 'undefined' && t.token
                      ? `${window.location.origin}/place/claim/${t.token}`
                      : t.token
                        ? `/place/claim/${t.token}`
                        : '';
                  const shortUrl =
                    t.shortCode && typeof window !== 'undefined'
                      ? `${window.location.origin}/c/${t.shortCode}`
                      : t.shortCode
                        ? `/c/${t.shortCode}`
                        : null;
                  return (
                    <tr key={t.id} className="border-b border-gray-100">
                      <td className="py-2 px-3 font-mono text-xs text-gray-700">
                        {t.id}
                      </td>
                      <td className="py-2 px-3 text-gray-700">
                        {isActive && t.token ? (
                          <div className="space-y-1">
                            {shortUrl && (
                              <div>
                                <p className="text-xs text-blue-700 break-all font-mono">
                                  {shortUrl}
                                </p>
                                <button
                                  className="text-xs text-blue-600 underline"
                                  onClick={() => {
                                    if (
                                      typeof navigator !== 'undefined' &&
                                      navigator.clipboard &&
                                      typeof window !== 'undefined'
                                    ) {
                                      navigator.clipboard.writeText(
                                        `${window.location.origin}/c/${t.shortCode}`,
                                      );
                                    }
                                  }}
                                >
                                  Copy short link
                                </button>
                              </div>
                            )}
                            <p className="text-xs text-gray-400 break-all font-mono">
                              {claimUrl}
                            </p>
                            <button
                              className="text-xs text-blue-600 underline"
                              onClick={() => {
                                if (
                                  typeof navigator !== 'undefined' &&
                                  navigator.clipboard &&
                                  typeof window !== 'undefined'
                                ) {
                                  navigator.clipboard.writeText(
                                    `${window.location.origin}/place/claim/${t.token}`,
                                  );
                                }
                              }}
                            >
                              Copy full link
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-gray-700">
                        <Clock className="inline w-3 h-3 mr-1 text-gray-400" />
                        {formatDate(t.expiresAt)}
                      </td>
                      <td className="py-2 px-3 text-gray-700">
                        {t.consumedAt ? (
                          formatDate(t.consumedAt)
                        ) : (
                          <span className="text-amber-600">Active</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-gray-700">
                        {t.consumedBy || '—'}
                      </td>
                      <td className="py-2 px-3 text-gray-700">
                        {formatDate(t.createdAt)}
                      </td>
                      <td className="py-2 px-3">
                        {isActive && (
                          <button
                            onClick={() => handleRevokeToken(t.id)}
                            disabled={revokingTokenId === t.id}
                            className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-800 font-medium disabled:opacity-50"
                            title="Revoke this claim token"
                          >
                            <Ban className="w-4 h-4" />
                            {revokingTokenId === t.id ? 'Revoking...' : 'Revoke'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Store photos — walk-in capture, published to the seed live. Operator-
          authored, so exempt from the tier gate that would otherwise hide the
          gallery on this listing (see lib/place-photo-gallery.ts). */}
      <SeedPhotoCapturePanel seedId={seedId} listing={listing} canEdit={canEdit} />

      {/* Store logo — the same tenant-logo write the banner QR designer uses,
          so it is the prospect's official logo on every surface. */}
      <SeedLogoUploadPanel seedId={seedId} listing={listing} canEdit={canEdit} />

      {/* In-store demo window — logs the walk-in demo as a visit touch */}
      <DemoWindowPanel seedId={seedId} canEdit={canEdit} />

      {/* Traffic & Engagement — Layer 3 events on the public listing */}
      <TrafficEngagementPanel seedId={seedId} />

      {/* Owner requests — anonymous claim/takedown inbox with SLA + triage
          verdicts (migration 322) */}
      <OwnerRequestsPanel seedId={seedId} />

      {/* Claim QR Kit — tracked-scan artifacts, one variant per delivery channel */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Claim QR Kit</h2>
            <p className="text-xs text-gray-500 mt-1">
              Each artifact encodes a tracked redirect, so scans are recorded
              before the owner lands on the claim page. Print the mail variant
              on postcards, the walk-in variant on leave-behind cards, and send
              the social variant as a DM/share link — all three stay separate
              in QR analytics.
            </p>
          </div>
          <QrCode className="w-5 h-5 text-gray-400 shrink-0" />
        </div>

        {!qrKit ? (
          <p className="text-sm text-gray-500">
            {status === 'draft' || status === 'suppressed'
              ? 'No active claim token — publish the listing first, then use “Generate Claim Invite” to mint one.'
              : 'No active claim token — use “Generate Claim Invite” above to mint one.'}{' '}
            QR artifacts are available once a token exists.
          </p>
        ) : (
          <div className="grid md:grid-cols-3 gap-4">
            {qrVariants.map((v) => (
              <div
                key={v.variant}
                className="border border-gray-200 rounded-lg p-4 space-y-3"
              >
                <div>
                  <p className="text-sm font-medium text-gray-900">{v.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{v.desc}</p>
                </div>
                <div className="flex justify-center">
                  <ClaimQrPreview
                    url={v.url}
                    qrStyle={claimQrStyle}
                    logoUrl={qrPlatformLogoUrl}
                  />
                </div>
                <p className="text-xs font-mono text-gray-600 break-all bg-gray-50 rounded px-2 py-1.5">
                  {v.url}
                </p>
                <div className="flex flex-wrap gap-2">
                  {v.variant === 'social' && (
                    <button
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText(v.url);
                          setCopiedQrLink(v.variant);
                          setTimeout(() => setCopiedQrLink(null), 2000);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
                    >
                      {copiedQrLink === v.variant ? 'Copied' : 'Copy link'}
                    </button>
                  )}
                  <button
                    onClick={() => setQrDesignerVariant(v.variant)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
                    title="Open the styled QR designer — templates, colors, platform logo"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    Design
                  </button>
                  <button
                    onClick={() => handleQrDownload(v.variant, 'png', v.url)}
                    disabled={qrDownloading !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {qrDownloading === `${v.variant}-png` ? 'Downloading…' : 'QR PNG'}
                  </button>
                  {v.postcard && (
                    <button
                      onClick={() => handleQrDownload(v.variant, 'postcard', v.url)}
                      disabled={qrDownloading !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {qrDownloading === `${v.variant}-postcard`
                        ? 'Downloading…'
                        : 'Postcard PDF'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {qrDesignerConfig && (
        <ClaimQrDesignerModal
          open
          onClose={() => setQrDesignerVariant(null)}
          seedId={seedId}
          variant={qrDesignerConfig.variant}
          title={qrDesignerConfig.title}
          url={qrDesignerConfig.url}
          allowPostcard={qrDesignerConfig.postcard}
          templates={CLAIM_QR_TEMPLATES}
          defaultTemplate={qrDesignerConfig.defaultTemplate}
          initialStyle={claimQrStyle}
          onSaved={setClaimQrStyle}
        />
      )}

      {/* Report QR Kit — delivery channels for the seed intelligence report */}
      <section className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Report QR Kit</h2>
            <p className="text-xs text-gray-500 mt-1">
              Each artifact encodes a tracked redirect for the seed intelligence
              report, so scans are recorded before the owner lands on the report
              preview. Print the in-person variant on leave-behind cards, text the
              tracked link directly, and use email/social/phone variants for
              remote outreach — all five stay separate in QR analytics. The
              sixth card is the on-page banner link the public listing renders
              itself (report_banner surface — tracked, not a delivery touch).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                setActionError(null);
                setRefreshingReport(true);
                try {
                  const res = await directoryPresenceAdminService.refreshReport(seedId);
                  if (!res) {
                    setActionError('Report refresh failed.');
                  } else {
                    setActionSuccess(
                      res.reused
                        ? `Report unchanged — still version ${res.version}.`
                        : res.lint_passed
                          ? `Report version ${res.version} published.`
                          : `Report version ${res.version} created but not published (lint findings).`,
                    );
                    if (!res.lint_passed && res.lint_findings.length > 0) {
                      setActionError(`Lint: ${res.lint_findings[0].message}`);
                    }
                    loadReportQrKit();
                    loadReportVersions();
                  }
                } catch {
                  setActionError('Report refresh failed.');
                } finally {
                  setRefreshingReport(false);
                }
              }}
              disabled={refreshingReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {refreshingReport ? 'Refreshing…' : 'Refresh report'}
            </button>
            {reportQrKit && (
              <>
                <a
                  href={`/seed-report/${seedId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  View Report
                </a>
                <button
                  onClick={async () => {
                    setActionError(null);
                    try {
                      const blob = await directoryPresenceAdminService.downloadReportPdf(seedId);
                      if (blob) {
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `seed-report-${seedId}.pdf`;
                        a.click();
                        URL.revokeObjectURL(url);
                      } else {
                        setActionError('No published report available for PDF generation.');
                      }
                    } catch {
                      setActionError('Failed to download report PDF.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Report PDF
                </button>
              </>
            )}
            <QrCode className="w-5 h-5 text-gray-400 shrink-0" />
          </div>
        </div>

        {status === 'claimed' ? (
          <p className="text-sm text-gray-500">
            This seed has been claimed — report delivery QR artifacts are no longer needed.
          </p>
        ) : !reportQrKit ? (
          <p className="text-sm text-gray-500">
            {status === 'draft' || status === 'suppressed'
              ? 'No published report — build the intelligence report first, then a claim token will be issued for delivery.'
              : 'No published report — the report must pass lint before QR artifacts are available.'}
          </p>
        ) : (
          <div className="grid md:grid-cols-3 gap-4">
            {reportQrChannels.map((c) => (
              <div
                key={c.channel}
                className="border border-gray-200 rounded-lg p-4 space-y-3"
              >
                <div>
                  <p className="text-sm font-medium text-gray-900">{c.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{c.desc}</p>
                </div>
                <div className="flex justify-center">
                  {/* The shared report design drives the delivery cards; the
                      on-page banner renders its own persisted design (and the
                      default template when none is saved) — matching the public
                      listing's banner render. */}
                  <ClaimQrPreview
                    url={c.url}
                    qrStyle={c.channel === 'banner' ? bannerQrStyle : reportQrStyle}
                    logoUrl={c.channel === 'banner'
                      ? (listing?.logo_url ?? qrPlatformLogoUrl)
                      : qrPlatformLogoUrl}
                    styledFallback={c.channel === 'banner'}
                  />
                </div>
                <p className="text-xs font-mono text-gray-600 break-all bg-gray-50 rounded px-2 py-1.5">
                  {c.url}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(c.channel === 'text' || c.channel === 'social' || c.channel === 'email' || c.channel === 'banner') && (
                    <button
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText(c.url);
                          setCopiedQrLink(`report-${c.channel}`);
                          setTimeout(() => setCopiedQrLink(null), 2000);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
                    >
                      {copiedQrLink === `report-${c.channel}` ? 'Copied' : 'Copy link'}
                    </button>
                  )}
                  <button
                    onClick={() => setReportQrDesignerChannel(c.channel)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
                    title={c.channel === 'banner'
                      ? 'Design the on-page banner QR — the saved style is persisted and rendered on the public listing'
                      : 'Open the styled QR designer — templates, colors, platform logo'}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    Design
                  </button>
                  {c.channel !== 'banner' && (
                    <>
                      <button
                        onClick={() => handleReportQrDownload(c.channel, 'png', c.url)}
                        disabled={reportQrDownloading !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {reportQrDownloading === `report-${c.channel}-png` ? 'Downloading…' : 'QR PNG'}
                      </button>
                      {c.postcard && (
                        <button
                          onClick={() => handleReportQrDownload(c.channel, 'postcard', c.url)}
                          disabled={reportQrDownloading !== null}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {reportQrDownloading === `report-${c.channel}-postcard`
                            ? 'Downloading…'
                            : 'Postcard PDF'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Report version history — immutable versions (spec §5.3) */}
        {reportVersions.length > 0 && (
          <div className="border-t border-gray-100 pt-3">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
              Report versions
            </p>
            <div className="space-y-1">
              {reportVersions.map((v) => (
                <div key={v.version} className="flex items-center gap-3 text-xs">
                  <span className="font-mono text-gray-900">v{v.version}</span>
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                      v.status === 'complete' || v.status === 'claimed'
                        ? 'bg-green-100 text-green-700'
                        : v.status === 'provisional'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {v.status}
                  </span>
                  <span className="text-gray-500">
                    {v.generated_at ? formatDate(v.generated_at) : '—'}
                  </span>
                  <span className="text-gray-400">{v.evidence_count} obs</span>
                  {!v.published_at && (
                    <span className="text-amber-600">unpublished</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Re-engagement suggestion (spec §5.4) — shown when a new version
            has a meaningful delta and the courtesy window allows contact. */}
        {reengagement && reengagement.suggested && (
          <div className="border-t border-gray-100 pt-3">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-800">
                Re-engagement suggested — v{reengagement.currentVersion} has a meaningful delta
              </p>
              {reengagement.delta?.changes && reengagement.delta.changes.length > 0 && (
                <ul className="text-xs text-emerald-700 list-disc pl-4 space-y-0.5">
                  {reengagement.delta.changes.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-emerald-600">
                Lead with the delta — e.g. "We refreshed the business record we
                prepared for you and found {reengagement.delta?.changes?.[0]?.toLowerCase() ?? 'new information'}.
                The updated report is ready if you would like to review and claim it."
              </p>
            </div>
          </div>
        )}
      </section>

      {reportQrDesignerConfig && reportQrDesignerChannel && (
        <ReportQrDesignerModal
          open
          onClose={() => setReportQrDesignerChannel(null)}
          seedId={seedId}
          channel={reportQrDesignerChannel}
          title={reportQrDesignerConfig.title}
          url={reportQrDesignerConfig.url}
          allowPostcard={reportQrDesignerConfig.postcard}
          businessLogoUrl={listing?.logo_url ?? null}
          templates={REPORT_QR_TEMPLATES}
          defaultTemplate={reportQrDesignerConfig.defaultTemplate}
          initialStyle={reportQrStyle}
          onSaved={setReportQrStyle}
          onBannerSaved={(style) => setBannerQrStyle(bannerStyleToPersisted(style))}
        />
      )}

      {/* Outreach Anchors — manual outreach thesis layer (spec §11) */}
      <section className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Outreach Anchors</h2>
            <p className="text-xs text-gray-500 mt-1">
              Operator-selected outreach theses — focused questions to verify
              during contact. Anchors affect outreach copy only; they do not
              change the detected archetype.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                setActionError(null);
                setSuggestingAnchors(true);
                try {
                  const res = await directoryPresenceAdminService.suggestOutreachAnchors(seedId);
                  if (!res) {
                    setActionError('Failed to suggest variant anchors.');
                    return;
                  }
                  setActionSuccess(
                    res.created.length > 0
                      ? `${res.created.length} variant anchor${res.created.length === 1 ? '' : 's'} drafted from linked campaigns${res.skipped > 0 ? ` · ${res.skipped} already covered` : ''}.`
                      : res.skipped > 0
                        ? 'All linked-campaign findings already have anchors.'
                        : 'No linked campaign briefings with outreach problems found.',
                  );
                  loadAnchors();
                } catch {
                  setActionError('Failed to suggest variant anchors.');
                } finally {
                  setSuggestingAnchors(false);
                }
              }}
              disabled={suggestingAnchors}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
              title="Draft anchors from every linked campaign's briefing + audit outreach problems"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {suggestingAnchors ? 'Suggesting…' : 'Suggest variants'}
            </button>
            <button
              onClick={() => setShowAnchorForm(!showAnchorForm)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
            >
              <Plus className="w-3.5 h-3.5" />
              New Anchor
            </button>
          </div>
        </div>

        {/* Create anchor form */}
        {showAnchorForm && (
          <div className="border border-blue-200 bg-blue-50 rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-700 mb-1 block">Anchor Type</label>
                <select
                  value={anchorForm.anchorType}
                  onChange={(e) => setAnchorForm({ ...anchorForm, anchorType: e.target.value as ManualAnchorType })}
                  className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                >
                  <option value="seed_claim_invitation">Seed claim invitation</option>
                  <option value="identity_verification">Identity verification</option>
                  <option value="address_verification">Address verification</option>
                  <option value="hours_verification">Hours verification</option>
                  <option value="operating_status_verification">Operating status</option>
                  <option value="website_or_profile_claim">Website/profile claim</option>
                  <option value="category_verification">Category verification</option>
                  <option value="service_verification">Service verification</option>
                  <option value="customer_discovery_problem">Customer discovery problem</option>
                  <option value="listing_accuracy">Listing accuracy</option>
                  <option value="owner_reported_pain">Owner reported pain</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-700 mb-1 block">Title</label>
                <input
                  type="text"
                  value={anchorForm.title}
                  onChange={(e) => setAnchorForm({ ...anchorForm, title: e.target.value })}
                  placeholder="e.g., Verify business address"
                  className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-700 mb-1 block">Operator Thesis</label>
              <textarea
                value={anchorForm.operatorThesis}
                onChange={(e) => setAnchorForm({ ...anchorForm, operatorThesis: e.target.value })}
                placeholder="What do you want to verify or accomplish during contact?"
                rows={2}
                className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-700 mb-1 block">Verification Question</label>
              <input
                type="text"
                value={anchorForm.verificationQuestion}
                onChange={(e) => setAnchorForm({ ...anchorForm, verificationQuestion: e.target.value })}
                placeholder="e.g., Is this still the correct business information?"
                className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  setActionError(null);
                  if (!anchorForm.title || !anchorForm.operatorThesis || !anchorForm.verificationQuestion) {
                    setActionError('Title, operator thesis, and verification question are required.');
                    return;
                  }
                  try {
                    await directoryPresenceAdminService.createOutreachAnchor(seedId, {
                      anchorType: anchorForm.anchorType,
                      title: anchorForm.title,
                      operatorThesis: anchorForm.operatorThesis,
                      verificationQuestion: anchorForm.verificationQuestion,
                      painQuestion: anchorForm.painQuestion || undefined,
                      recommendedTransition: anchorForm.recommendedTransition || undefined,
                    });
                    setActionSuccess('Anchor created.');
                    setShowAnchorForm(false);
                    setAnchorForm({
                      anchorType: 'seed_claim_invitation',
                      title: '',
                      operatorThesis: '',
                      verificationQuestion: '',
                      painQuestion: '',
                      recommendedTransition: '',
                    });
                    loadAnchors();
                  } catch {
                    setActionError('Failed to create anchor.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700"
              >
                Create Anchor
              </button>
              <button
                onClick={() => setShowAnchorForm(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {anchors.length === 0 ? (
          <p className="text-sm text-gray-500">No outreach anchors yet.</p>
        ) : (
          <div className="space-y-3">
            {anchors.map((a) => (
              <div
                key={a.id}
                className={`border rounded-lg p-4 space-y-2 ${
                  a.status === 'retired' ? 'border-gray-100 bg-gray-50 opacity-60' : 'border-gray-200'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{a.title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {a.anchor_type.replace(/_/g, ' ')}
                      {a.seed_id !== seedId && (
                        <span
                          className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
                          title="Scoped to a campaign linked to this seed — shared via sibling awareness"
                        >
                          via linked campaign
                        </span>
                      )}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${
                      a.status === 'active'
                        ? 'bg-green-100 text-green-700'
                        : a.status === 'used'
                          ? 'bg-blue-100 text-blue-700'
                          : a.status === 'retired'
                            ? 'bg-gray-100 text-gray-500'
                            : 'bg-yellow-100 text-yellow-700'
                    }`}
                  >
                    {a.status}
                  </span>
                </div>
                <dl className="space-y-1">
                  {a.observed_issue && !a.title.includes(a.observed_issue) && (
                    <div className="flex gap-2 text-xs">
                      <dt className="w-14 shrink-0 font-medium text-gray-400">Issue</dt>
                      <dd className="text-gray-600">{a.observed_issue}</dd>
                    </div>
                  )}
                  <div className="flex gap-2 text-xs">
                    <dt className="w-14 shrink-0 font-medium text-gray-400">Thesis</dt>
                    <dd className="text-gray-600">{a.operator_thesis}</dd>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <dt className="w-14 shrink-0 font-medium text-gray-400">Ask</dt>
                    <dd className="text-gray-600">{a.verification_question}</dd>
                  </div>
                  {a.pain_question && (
                    <div className="flex gap-2 text-xs">
                      <dt className="w-14 shrink-0 font-medium text-gray-400">Probe</dt>
                      <dd className="text-gray-600">{a.pain_question}</dd>
                    </div>
                  )}
                  {a.recommended_transition && (
                    <div className="flex gap-2 text-xs">
                      <dt className="w-14 shrink-0 font-medium text-gray-400">Then</dt>
                      <dd className="text-gray-600">{a.recommended_transition}</dd>
                    </div>
                  )}
                  {a.evidence_summary && (
                    <div className="flex gap-2 text-xs">
                      <dt className="w-14 shrink-0 font-medium text-gray-400">Evidence</dt>
                      <dd className="text-gray-600">{a.evidence_summary}</dd>
                    </div>
                  )}
                </dl>
                <div className="flex flex-wrap gap-2">
                  {a.status === 'draft' && (
                    <button
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await directoryPresenceAdminService.activateOutreachAnchor(a.id);
                          loadAnchors();
                          setActionSuccess('Anchor activated.');
                        } catch {
                          setActionError('Failed to activate anchor.');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-gray-300 text-gray-700 rounded text-xs font-medium hover:bg-gray-50"
                    >
                      <CheckCircle className="w-3 h-3" />
                      Activate
                    </button>
                  )}
                  {(a.status === 'draft' || a.status === 'active') && (
                    <button
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await directoryPresenceAdminService.retireOutreachAnchor(a.id);
                          loadAnchors();
                          setActionSuccess('Anchor retired.');
                        } catch {
                          setActionError('Failed to retire anchor.');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-gray-300 text-gray-500 rounded text-xs font-medium hover:bg-gray-50"
                    >
                      <Ban className="w-3 h-3" />
                      Retire
                    </button>
                  )}
                  {a.status === 'active' && (
                    <button
                      onClick={() =>
                        setContactAnchorId(contactAnchorId === a.id ? null : a.id)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-blue-300 text-blue-700 rounded text-xs font-medium hover:bg-blue-50"
                    >
                      <Phone className="w-3 h-3" />
                      Record contact
                    </button>
                  )}
                </div>
                {contactAnchorId === a.id && (
                  <div className="border-t border-gray-100 pt-3 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Call result</label>
                        <select
                          value={contactForm.callResult}
                          onChange={(e) => setContactForm({ ...contactForm, callResult: e.target.value })}
                          className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                        >
                          <option value="connected">connected</option>
                          <option value="no_answer">no_answer</option>
                          <option value="voicemail">voicemail</option>
                          <option value="refused">refused</option>
                          <option value="wrong_number">wrong_number</option>
                          <option value="follow_up">follow_up</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Channel</label>
                        <select
                          value={contactForm.channel}
                          onChange={(e) => setContactForm({ ...contactForm, channel: e.target.value as typeof contactForm.channel })}
                          className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                        >
                          <option value="call">call</option>
                          <option value="email">email</option>
                          <option value="sms">sms</option>
                          <option value="whatsapp">whatsapp</option>
              <option value="messenger">messenger</option>
                          <option value="mail">mail</option>
                          <option value="form">form</option>
                          <option value="referral">referral</option>
                          <option value="visit">visit</option>
              <option value="social_dm">social media DM</option>
                          <option value="other">other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Verification result</label>
                        <select
                          value={contactForm.resultType}
                          onChange={(e) => setContactForm({ ...contactForm, resultType: e.target.value as typeof contactForm.resultType })}
                          className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                        >
                          <option value="">(none)</option>
                          <option value="identity_confirmed">identity_confirmed</option>
                          <option value="identity_not_confirmed">identity_not_confirmed</option>
                          <option value="fact_confirmed">fact_confirmed</option>
                          <option value="fact_corrected">fact_corrected</option>
                          <option value="fact_disputed">fact_disputed</option>
                          <option value="pain_confirmed">pain_confirmed</option>
                          <option value="pain_not_present">pain_not_present</option>
                          <option value="pain_discovered">pain_discovered</option>
                          <option value="claim_accepted">claim_accepted</option>
                          <option value="claim_declined">claim_declined</option>
                          <option value="unreachable">unreachable</option>
                          <option value="not_attempted">not_attempted</option>
                          <option value="follow_up_requested">follow_up_requested</option>
                          <option value="other">other</option>
                        </select>
                      </div>
                    </div>
                    {contactForm.resultType && contactForm.resultType.startsWith('fact_') && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Field</label>
                          <input
                            type="text"
                            value={contactForm.field}
                            onChange={(e) => setContactForm({ ...contactForm, field: e.target.value })}
                            placeholder="e.g. phone, address, hours"
                            className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                          />
                        </div>
                        {contactForm.resultType === 'fact_corrected' && (
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Corrected value (owner-reported)</label>
                            <input
                              type="text"
                              value={contactForm.newValue}
                              onChange={(e) => setContactForm({ ...contactForm, newValue: e.target.value })}
                              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {contactForm.resultType && (
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Owner response</label>
                        <input
                          type="text"
                          value={contactForm.ownerResponse}
                          onChange={(e) => setContactForm({ ...contactForm, ownerResponse: e.target.value })}
                          placeholder="What the owner said"
                          className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
                      <input
                        type="text"
                        value={contactForm.notes}
                        onChange={(e) => setContactForm({ ...contactForm, notes: e.target.value })}
                        className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleRecordContact(a.id)}
                        disabled={recordingContact}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
                      >
                        <CheckCircle className="w-3 h-3" />
                        {recordingContact ? 'Recording…' : 'Save contact'}
                      </button>
                      <button
                        onClick={() => setContactAnchorId(null)}
                        className="px-3 py-1.5 border border-gray-300 text-gray-600 rounded text-xs font-medium hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verification Call Script — seed-side script driven by the selected anchor (spec §13.3) */}
      <section className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Verification Call Script</h2>
            <p className="text-xs text-gray-500 mt-1">
              Verification-call script for this seed. Selecting an anchor drives the
              verification question, pain probe, and transition stages.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {/* TOUCH LADDER §13.1 — Pitch | Recon */}
            <div className="inline-flex rounded-lg border border-gray-200 p-0.5">
              {(['pitch', 'recon'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setScriptKind(k)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    scriptKind === k ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {k === 'pitch' ? 'Verification' : 'Recon'}
                </button>
              ))}
            </div>
            {(scriptKind === 'pitch' ? seedScript : seedReconScript)?.callContext.phone && (
              <a
                href={`tel:${(scriptKind === 'pitch' ? seedScript : seedReconScript)!.callContext.phone!}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-700"
              >
                <Phone className="w-3.5 h-3.5" />
                {(scriptKind === 'pitch' ? seedScript : seedReconScript)!.callContext.phone}
              </a>
            )}
          </div>
        </div>

        {/* Recon script — four-stage authority-mapping call (§3). */}
        {scriptKind === 'recon' && (
          <div className="space-y-3">
            {scriptLoading && <span className="text-xs text-gray-400">Loading…</span>}
            {seedReconScript && (
              <>
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                  <span>Owner on file: <span className="font-medium text-gray-800">{seedReconScript.callContext.owner_name ?? 'Unknown'}</span></span>
                  {seedReconScript.callContext.authority_reached ? (
                    <span className="rounded bg-green-100 px-1.5 py-0.5 font-medium text-green-700">Owner reached</span>
                  ) : (
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 font-medium text-gray-500">Owner unreachable</span>
                  )}
                  {seedReconScript.callContext.recon_completed_at && (
                    <span>Last recon {new Date(seedReconScript.callContext.recon_completed_at).toLocaleDateString()}</span>
                  )}
                </div>
                {(
                  [
                    ['1. Open (verification cover)', seedReconScript.stages.open],
                    ['2. Authority probe', seedReconScript.stages.authority_probe],
                  ] as Array<[string, string | null]>
                ).map(([label, text]) =>
                  text ? (
                    <div key={label} className="border border-gray-100 rounded-lg p-3">
                      <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
                      <p className="text-sm text-gray-800 mt-1 whitespace-pre-wrap">{text}</p>
                      {label.startsWith('2.') && (
                        <div className="mt-2 space-y-1 border-t border-gray-100 pt-2">
                          {seedReconScript.stages.authority_branches.map((b, i) => (
                            <div key={i} className="flex items-start gap-2 text-xs">
                              <span className="shrink-0 font-medium text-gray-700">{b.answer}</span>
                              <span className="text-gray-400">→</span>
                              <span className="text-gray-500">{b.path}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null,
                )}
                <div className="border border-gray-100 rounded-lg p-3">
                  <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                    3. Intel asks (pick at most 3 — unknown fields first)
                  </p>
                  <div className="mt-2 space-y-2">
                    {seedReconScript.stages.intel_asks.map((a, i) => (
                      <div key={i} className={a.known ? 'opacity-50' : ''}>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-medium uppercase ${a.known ? 'text-gray-400' : 'text-blue-600'}`}>
                            {a.known ? 'obtained — skip' : 'unknown — ask this'}
                          </span>
                          <span className="text-[10px] text-gray-400">{a.note}</span>
                        </div>
                        <p className="text-sm text-gray-800 mt-0.5">{a.ask}</p>
                        {a.known && a.current_value && (
                          <p className="text-xs text-gray-500">On file: {a.current_value}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border border-gray-100 rounded-lg p-3">
                  <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">4. Close</p>
                  <p className="text-sm text-gray-800 mt-1 whitespace-pre-wrap">{seedReconScript.stages.close}</p>
                </div>
                <div className="border border-amber-200 bg-amber-50 rounded-lg p-3">
                  <p className="text-[10px] font-semibold text-amber-800 uppercase tracking-wide">
                    If they say &quot;I&apos;m the owner&quot; — escalation bridge (§3.3)
                  </p>
                  <p className="text-sm text-gray-800 mt-1 whitespace-pre-wrap">{seedReconScript.stages.owner_bridge}</p>
                </div>
                {seedReconScript.objections?.length > 0 && (
                  <div className="border border-gray-200 rounded-lg p-3">
                    <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-2">Objection responses</p>
                    <div className="space-y-2">
                      {seedReconScript.objections.map((o, i) => (
                        <div key={i} className="text-xs">
                          <p className="font-medium text-gray-800">{o.objection}</p>
                          <p className="text-gray-500 mt-0.5">{o.response}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-xs text-gray-400">
                  Log the call under Outreach touches — recon_* intel rides the touch metadata.
                </p>
              </>
            )}
          </div>
        )}

        {/* Anchor picker — pitch script only */}
        {scriptKind === 'pitch' && (
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-gray-700 whitespace-nowrap">Outreach anchor</label>
          <select
            value={scriptAnchorId}
            onChange={(e) => setScriptAnchorId(e.target.value)}
            className="max-w-md truncate rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          >
            <option value="">(none — generic verification)</option>
            {anchors
              .filter((a) => a.status === 'active' || a.status === 'draft')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title.length > 80 ? `${a.title.slice(0, 80)}…` : a.title} ({a.status})
                </option>
              ))}
          </select>
          {scriptLoading && <span className="text-xs text-gray-400">Loading…</span>}
        </div>
        )}

        {scriptKind === 'pitch' && seedScript && (
          <div className="space-y-3">
            {seedScript.anchor && (
              <div className="border border-blue-200 bg-blue-50 rounded-lg p-3">
                <p className="text-xs font-semibold text-blue-900">Anchor: {seedScript.anchor.title}</p>
                <p className="text-xs text-blue-700 mt-0.5">{seedScript.anchor.operator_thesis}</p>
              </div>
            )}

            {(
              [
                ['1. Verify', seedScript.stages.verify],
                ['2. Report hook', seedScript.stages.report_hook],
                ['3. Verification', seedScript.stages.verification],
                ['4. Pain probe', seedScript.stages.pain_probe],
                ['5. Transition', seedScript.stages.transition],
                ['6. Claim ask', seedScript.stages.claim_ask],
                ['7. Close', seedScript.stages.close],
              ] as Array<[string, string | null]>
            ).map(([label, text]) =>
              text ? (
                <div key={label} className="border border-gray-100 rounded-lg p-3">
                  <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
                  <p className="text-sm text-gray-800 mt-1 whitespace-pre-wrap">{text}</p>
                </div>
              ) : null,
            )}

            {/* Guardrails — the linked campaign brief's do_not_claim
                prohibitions. The claim-motion copy below must not
                contradict them (2.1a). */}
            {((seedScript as any).guardrails?.length ?? 0) > 0 && (
              <div className="border border-red-200 bg-red-50/60 rounded-lg p-3">
                <p className="text-[10px] font-semibold text-red-700 uppercase tracking-wide">
                  Guardrails — never claim
                </p>
                <ul className="mt-1.5 space-y-1">
                  {((seedScript as any).guardrails as string[]).map((g, i) => (
                    <li key={i} className="text-xs text-red-700">· {g}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Ammunition — spine-ranked problem → hook → fix copy from the
                linked campaign's engagement brief (audit fallback). Operator
                reference only; the stage text above stays generic/anchor-driven. */}
            {(seedScript.ammunition?.length ?? 0) > 0 && (
              <div className="border border-gray-200 rounded-lg p-3">
                <OutreachProblemsSection
                  problems={seedScript.ammunition!}
                  title="Ammunition — linked campaign brief"
                />
              </div>
            )}

            {/* Audit benefits — the upside counterpart to the ammunition:
                what the owner gets back from the recommended work. */}
            {(seedScript.benefits?.length ?? 0) > 0 && (
              <div className="border border-gray-200 rounded-lg p-3">
                <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                  Benefits — linked campaign audit
                </p>
                <ul className="mt-2 space-y-1.5">
                  {seedScript.benefits!.map((b, i) => (
                    <li key={i} className="text-sm text-gray-800 flex gap-1.5">
                      <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Seed-preview storefront — only on PB-08-eligible seeds (spec §4).
                The generated /tenant/[slug] page is a sample catalog proof-of-work
                for the audit's website-gap fix. */}
            {previewStatus?.eligible && (
              <div className="border border-indigo-200 bg-indigo-50/40 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-indigo-600" />
                    Preview storefront
                  </h3>
                  <span className="text-[10px] uppercase tracking-wide text-amber-700 bg-amber-100 rounded px-1.5 py-0.5 font-medium">
                    Sample catalog — not real inventory
                  </span>
                </div>

                {previewStatus.preview ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <a
                        href={previewStatus.preview.storefrontUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline font-mono"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {previewStatus.preview.storefrontUrl}
                      </a>
                      <button
                        onClick={handleCopyPreviewUrl}
                        className="px-2 py-0.5 border border-gray-300 rounded text-gray-700 hover:bg-white"
                      >
                        {previewCopied ? 'Copied!' : 'Copy link'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                      {previewStatus.preview.expiresAt && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          expires {new Date(previewStatus.preview.expiresAt).toLocaleDateString()}
                          {' '}({Math.max(0, Math.ceil((new Date(previewStatus.preview.expiresAt).getTime() - Date.now()) / 86400000))}d left)
                        </span>
                      )}
                      <span>extensions used: {previewStatus.preview.extensionsUsed}/2</span>
                      <span title="Page views on the preview storefront">
                        {previewStatus.preview.pageViews} view{previewStatus.preview.pageViews === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={handleExtendPreview}
                        disabled={previewBusy !== null || previewStatus.preview.extensionsUsed >= 2}
                        className="px-3 py-1.5 border border-indigo-300 text-indigo-700 rounded text-xs font-medium hover:bg-indigo-50 disabled:opacity-50"
                      >
                        {previewBusy === 'extend' ? 'Extending…' : 'Extend +7d'}
                      </button>
                      <button
                        onClick={handleExpirePreview}
                        disabled={previewBusy !== null}
                        className="px-3 py-1.5 border border-red-300 text-red-700 rounded text-xs font-medium hover:bg-red-50 disabled:opacity-50"
                      >
                        {previewBusy === 'expire' ? 'Retiring…' : 'Expire now'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-gray-600">
                      Build a live sample storefront from this seed's listing as
                      proof-of-work for the audit's website-gap fix. The page is
                      labeled as a sample, excluded from search and the
                      directory, takes no real payments, and expires in 14 days
                      (extendable to 28).
                    </p>
                    <button
                      onClick={handleGeneratePreview}
                      disabled={previewBusy !== null}
                      className="px-3 py-1.5 bg-indigo-600 text-white rounded text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {previewBusy === 'generate' ? 'Generating…' : 'Generate preview storefront'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Claimed — live owner surfaces. The claim keeps the seed's own
                tenant (tenants.slug stays null, but the universal identifier
                resolves the listing slug to the tenant storefront). */}
            {status === 'claimed' && (
              <div className="border border-green-200 bg-green-50/40 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-green-600" />
                    Live surfaces
                  </h3>
                  <span className="text-[10px] uppercase tracking-wide text-green-700 bg-green-100 rounded px-1.5 py-0.5 font-medium">
                    Claimed
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  {listing?.slug && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      <span className="text-gray-500 w-24 shrink-0">Directory</span>
                      <a
                        href={`/directory/${listing.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline font-mono"
                      >
                        <ExternalLink className="w-3 h-3" />
                        /directory/{listing.slug}
                      </a>
                    </div>
                  )}
                  {listing?.slug && (
                    <div className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      <span className="text-gray-500 w-24 shrink-0">Storefront</span>
                      <a
                        href={`/tenant/${listing.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline font-mono"
                      >
                        <ExternalLink className="w-3 h-3" />
                        /tenant/{listing.slug}
                      </a>
                    </div>
                  )}
                  {seed?.tenant_id && (
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      <span className="text-gray-500 w-24 shrink-0">Dashboard</span>
                      <span className="font-mono text-gray-700">/t/{seed.tenant_id}/dashboard</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {reportPubliclyAvailable ? (
                <a
                  href={seedScript.callContext.report_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  Report link
                </a>
              ) : (
                <span
                  className="inline-flex items-center gap-1 text-gray-400"
                  title={`${seedScript.callContext.report_url} — no published report yet. Use Refresh report in the Report QR Kit section.`}
                >
                  <ExternalLink className="w-3 h-3" />
                  Report link (not published yet)
                </span>
              )}
              {seedScript.callContext.claim_url && (
                <a
                  href={seedScript.callContext.claim_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  Claim link
                </a>
              )}
              {seedScript.callContext.claim_short_url && (
                <span className="text-gray-400">
                  short: {seedScript.callContext.claim_short_url}
                </span>
              )}
            </div>

            {seedScript.anchor && (
              <button
                onClick={() => {
                  setContactAnchorId(seedScript.anchor!.id);
                  setScriptAnchorId(seedScript.anchor!.id);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-blue-300 text-blue-700 rounded text-xs font-medium hover:bg-blue-50"
              >
                <Phone className="w-3 h-3" />
                Record contact for this anchor
              </button>
            )}
          </div>
        )}
      </section>

      {/* Cascade (VAST) — the seed's own act position, not a navigation hop. */}
      <SeedCascadeCard
        seedId={seedId}
        businessName={listing?.business_name}
        onChanged={async () => {
          await fetchDetail();
          await loadTouches();
        }}
      />

      {/* Outreach & Enrichment */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Outreach & Enrichment</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
              Outreach Status
            </label>
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
              seed?.outreachStatus === 'enriched' ? 'bg-green-50 text-green-700 border border-green-200' :
              seed?.outreachStatus === 'enrichment_sent' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
              seed?.outreachStatus === 'verified_by_call' || seed?.outreachStatus === 'verified_by_email' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
              seed?.outreachStatus === 'outreach_attempted' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
              'bg-gray-50 text-gray-700 border border-gray-200'
            }`}>
              {seed?.outreachStatus || 'unverified'}
            </span>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
              Outreach State (Courtesy Window)
            </label>
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
              seed?.outreach_state === 'outreach_scheduled' ? 'bg-cyan-50 text-cyan-700 border border-cyan-200' :
              seed?.outreach_state === 'owner_contacted' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
              seed?.outreach_state === 'freshness_verified' ? 'bg-teal-50 text-teal-700 border border-teal-200' :
              seed?.outreach_state === 'freshness_failed' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
              seed?.outreach_state === 'no_response' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
              seed?.outreach_state === 'claimed' ? 'bg-green-50 text-green-700 border border-green-200' :
              seed?.outreach_state === 'suppressed' ? 'bg-red-50 text-red-700 border border-red-200' :
              'bg-gray-50 text-gray-700 border border-gray-200'
            }`}>
              {(seed?.outreach_state || 'not_started').replace(/_/g, ' ')}
            </span>
            {seed?.outreach_scheduled_at && (
              <p className="text-xs text-gray-500 mt-1">
                Scheduled: {formatDate(seed.outreach_scheduled_at)}
              </p>
            )}
            {seed?.outreach_state_entered_at && (
              <p className="text-xs text-gray-500">
                Entered: {formatDate(seed.outreach_state_entered_at)}
              </p>
            )}
          </div>
          {seed?.owner_name && (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                Owner Name
              </label>
              <p className="text-sm text-gray-900">{seed.owner_name}</p>
            </div>
          )}
          {seed?.owner_email && (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                Owner Email
              </label>
              <p className="text-sm text-gray-900">{seed.owner_email}</p>
            </div>
          )}
          {seed?.owner_phone && (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                Owner Phone
              </label>
              <p className="text-sm text-gray-900">{seed.owner_phone}</p>
            </div>
          )}
          {(seed?.owner_name || seed?.owner_email || seed?.owner_phone) && (
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                Contact Consent
              </label>
              <p className={`text-sm ${seed.owner_contact_consent ? 'text-green-700 font-medium' : 'text-gray-500'}`}>
                {seed.owner_contact_consent ? 'Yes — owner-initiated opt-in on record' : 'No owner-initiated opt-in (cold-contact basis is governed separately)'}
              </p>
            </div>
          )}

          {canEdit && (
            <div className="md:col-span-2">
              {editingOwner ? (
                <div className="border border-gray-200 rounded-lg p-3 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Owner Name
                      </label>
                      <input
                        type="text"
                        value={editOwnerName}
                        onChange={(e) => setEditOwnerName(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                        placeholder="Owner name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Owner Email
                      </label>
                      <input
                        type="email"
                        value={editOwnerEmail}
                        onChange={(e) => setEditOwnerEmail(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                        placeholder="owner@example.com"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Owner Phone
                      </label>
                      <input
                        type="tel"
                        value={editOwnerPhone}
                        onChange={(e) => setEditOwnerPhone(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                        placeholder="(317) 555-0100"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-400">
                    Binds the claim-token OTP channel at invite — never rendered publicly, so no
                    provenance row. Note the source (e.g. business website contact page) in
                    outreach notes or the touch log.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={handleSaveOwnerContact}
                      disabled={savingOwner}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {savingOwner ? 'Saving...' : 'Save owner contact'}
                    </button>
                    <button
                      onClick={() => setEditingOwner(false)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setEditOwnerName(seed?.owner_name ?? '');
                    setEditOwnerEmail(seed?.owner_email ?? '');
                    setEditOwnerPhone(seed?.owner_phone ?? '');
                    setEditingOwner(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800"
                >
                  <Pencil className="w-3 h-3" />
                  {seed?.owner_name || seed?.owner_email || seed?.owner_phone
                    ? 'Edit owner contact'
                    : 'Add owner contact'}
                </button>
              )}
            </div>
          )}
        </div>

        {seed?.outreachNotes && (
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
              Outreach Notes
            </label>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{seed.outreachNotes}</p>
          </div>
        )}

        {/* Producing queue entry pending verification — resolve it here via
            the shared modal instead of leaving for the queue board. */}
        {detail?.producingQueueEntry?.status === 'verify_then_outreach' && (
          <div className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <p className="text-xs text-amber-800">
              Producing queue entry{' '}
              <code className="text-amber-900">{detail.producingQueueEntry.id}</code>{' '}
              is pending verification (verify_then_outreach).
            </p>
            <button
              onClick={() => setShowVerifyModal(true)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 shrink-0"
            >
              Resolve verification
            </button>
          </div>
        )}
        {detail?.producingQueueEntry?.status !== 'verify_then_outreach' &&
          (detail?.producingQueueEntry?.verification as any)?.outcome && (
          <p className="text-xs text-gray-500">
            Queue verification resolved:{' '}
            <span className="font-medium text-gray-700">
              {String((detail!.producingQueueEntry!.verification as any).outcome).replace(/_/g, ' ')}
            </span>
          </p>
        )}

        {/* Quick status actions */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
          <button
            onClick={() => handleOutreachStatusChange('outreach_attempted')}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
          >
            Log Outreach Attempt
          </button>
          <button
            onClick={() => handleOutreachStatusChange('verified_by_call')}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100"
          >
            Mark Verified (Call)
          </button>
          <button
            onClick={handleGenerateEnrichmentToken}
            disabled={generatingEnrichmentToken}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-50"
          >
            {generatingEnrichmentToken ? 'Generating...' : 'Send Enrichment Link'}
          </button>
        </div>

        {enrichmentTokenLink && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p className="text-xs font-medium text-blue-900 mb-1">Enrichment Link (copy and send to owner):</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs text-blue-700 bg-white px-2 py-1 rounded border border-blue-200 break-all">
                {enrichmentTokenLink}
              </code>
              <button
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    navigator.clipboard.writeText(enrichmentTokenLink);
                  }
                }}
                className="px-2 py-1 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700"
              >
                Copy
              </button>
            </div>
          </div>
        )}

        {/* Per-touch log — feeds the funnel CAC numerator. 'visit' covers
            same-town walk-ins (leave-behind QR cards). */}
        <div className="pt-3 border-t border-gray-100 space-y-3">
          <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
            Log a touch
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={touchChannel}
              onChange={(e) => setTouchChannel(e.target.value as typeof touchChannel)}
              className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs text-gray-700"
              title="Touch channel"
            >
              <option value="call">call</option>
              <option value="email">email</option>
              <option value="sms">sms</option>
              <option value="whatsapp">whatsapp</option>
              <option value="mail">mail</option>
              <option value="form">form</option>
              <option value="referral">referral</option>
              <option value="visit">visit</option>
              <option value="other">other</option>
            </select>
            <select
              value={touchOutcome}
              onChange={(e) => setTouchOutcome(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs text-gray-700"
              title="Outcome (optional)"
            >
              <option value="">outcome…</option>
              {[
                'connected', 'no_response', 'no_answer', 'no_reply', 'voicemail',
                'bad_number', 'bounce', 'unread', 'read_no_reply', 'form_submitted',
                'referral_asked', 'claimed', 'not_interested',
              ].map((o) => (
                <option key={o} value={o}>{o.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <input
              type="text"
              value={touchNotes}
              onChange={(e) => setTouchNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="flex-1 min-w-[160px] border border-gray-300 rounded-lg px-2 py-1.5 text-xs text-gray-700"
            />
            <button
              onClick={handleLogTouch}
              disabled={loggingTouch}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-700 text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {loggingTouch ? 'Logging…' : 'Log touch'}
            </button>
          </div>
          {/* Recon intel (§7.5/§13.2) — shown for call/visit touches. Rides
              touch metadata.recon_* so the recon script's gap labels and the
              pre-campaign authority map fill before any worksheet exists. */}
          {(touchChannel === 'call' || touchChannel === 'visit') && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-100 bg-gray-50 p-2">
              <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Recon intel</span>
              <select
                value={touchReconRole}
                onChange={(e) => setTouchReconRole(e.target.value)}
                className="border border-gray-300 rounded-lg px-2 py-1 text-xs text-gray-700"
                title="Who answered"
              >
                <option value="">who answered…</option>
                <option value="owner">owner</option>
                <option value="manager">manager</option>
                <option value="staffer">staffer</option>
                <option value="answering_service">answering svc</option>
                <option value="none">no one</option>
              </select>
              <input
                type="text"
                value={touchReconGk}
                onChange={(e) => setTouchReconGk(e.target.value)}
                placeholder="Gatekeeper name"
                className="w-28 border border-gray-300 rounded-lg px-2 py-1 text-xs text-gray-700"
              />
              <input
                type="text"
                value={touchReconTiming}
                onChange={(e) => setTouchReconTiming(e.target.value)}
                placeholder="Owner usually in"
                className="w-32 border border-gray-300 rounded-lg px-2 py-1 text-xs text-gray-700"
              />
              <input
                type="text"
                value={touchReconHint}
                onChange={(e) => setTouchReconHint(e.target.value)}
                placeholder="Owner contact hint"
                className="w-36 border border-gray-300 rounded-lg px-2 py-1 text-xs text-gray-700"
              />
            </div>
          )}
          {touches.length > 0 && (
            <div className="space-y-1">
              {touches.slice(0, 5).map((t) => (
                <div key={t.id} className="flex items-center gap-3 text-xs text-gray-600">
                  <span className="font-medium text-gray-800 w-16">{t.channel}</span>
                  <span className="w-24">{t.outcome?.replace(/_/g, ' ') || '—'}</span>
                  <span className="text-gray-400">{formatDate(t.occurredAt)}</span>
                  {t.notes && <span className="truncate text-gray-500">{t.notes}</span>}
                </div>
              ))}
              {touches.length > 5 && (
                <p className="text-xs text-gray-400">+{touches.length - 5} more</p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Composed Enrichment (Phase 4) */}
      <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Composed enrichment</h2>
          <button
            onClick={handleResetEnrichment}
            disabled={resettingEnrichment || composedLoading}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {resettingEnrichment ? 'Resetting…' : 'Reset to composed'}
          </button>
        </div>
        {composedLoading ? (
          <p className="text-sm text-gray-500">Loading composed enrichment…</p>
        ) : composedEnrichment ? (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                Composed description (read-only)
              </label>
              <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-700 font-mono whitespace-pre-wrap">
                {composedEnrichment.packet?.description || '—'}
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-gray-500">
              <span>
                Source: <span className="font-medium text-gray-700">{composedEnrichment.sourceName || 'none'}</span>
              </span>
              <span>
                Last composed: {formatDate(composedEnrichment.composedAt)}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500">No composed enrichment available.</p>
        )}
      </section>

      {/* Linked Campaigns (Migration 230) */}
      <LinkedCampaignsPanel
        seedId={seedId}
        canEdit={canEdit}
        seedCategory={seed?.category}
        seedBusinessName={listing?.business_name}
        autoSyncCampaignId={syncCampaignId}
      />

      {/* Curated Public Reviews — projected verbatim reviews from linked
          campaigns (CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC §8). */}
      <CuratedSeedReviewsPanel seedId={seedId} />

      {/* Edit panel — a modal: the full form is too tall to render inline
          below the page's sections. */}
      <Modal
        isOpen={editing}
        onClose={cancelEditing}
        title="Edit Sourced Fields"
        description="Updates write to the listing and upsert provenance rows. Once a seed is claimed, the owner manages these fields."
        size="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <SlugPatternSelector
                businessName={listing?.business_name ?? ''}
                location={{
                  city: editCity || listing?.city || undefined,
                  state: editState || listing?.state || undefined,
                }}
                tenantId={seed?.tenant_id}
                namespace="place"
                selectedSlug={editSlug}
                onSlugSelect={setEditSlug}
                label="Public Slug"
                urlLabel="Public URL:"
                urlTemplate={(slug) => `/place/${slug}`}
              />
              <p className="text-xs text-gray-500 mt-1">
                The /place/&#123;slug&#125; entry URL. Availability is checked against live
                listings and reserved /place routes; on save the value is normalized
                and de-duped if the candidate was claimed in the meantime.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">WhatsApp</label>
              <input
                type="tel"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                value={editWhatsapp}
                onChange={(e) => setEditWhatsapp(e.target.value)}
                placeholder="+1 555-0100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Website</label>
              <input
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                value={editWebsite}
                onChange={(e) => setEditWebsite(e.target.value)}
                placeholder="https://"
              />
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Description (overrides composed enrichment)
              </label>
              <textarea
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                rows={4}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                maxLength={500}
                placeholder="Operator-written description. The disclosure sentence is appended on save."
              />
              <p className="text-xs text-gray-500 mt-1">
                {editDescription.length}/500 characters. The disclosure sentence is appended when saved.
              </p>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Location</h3>
            <p className="text-xs text-gray-500 mb-3">
              Street address, city, state, and ZIP are used for the public listing and map.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Street address</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  onPaste={handleEditAddressPaste}
                  placeholder="123 Main St — paste a full address to split city/state/ZIP"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">State</label>
                <select
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editState}
                  onChange={(e) => setEditState(e.target.value)}
                >
                  <option value="">Select state</option>
                  {US_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">ZIP</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editZipCode}
                  onChange={(e) => setEditZipCode(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Latitude</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editLatitude}
                  onChange={(e) => setEditLatitude(e.target.value)}
                  placeholder="39.7684"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Longitude</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editLongitude}
                  onChange={(e) => setEditLongitude(e.target.value)}
                  placeholder="-86.1581"
                />
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="button"
                  onClick={handleGetCoordinates}
                  disabled={geocoding}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60"
                >
                  {geocoding ? 'Geocoding…' : 'Get Coordinates'}
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Categories</h3>
            <p className="text-xs text-gray-500 mb-3">
              Select from the platform category list (same categories used by the
              tenant directory and GBP settings). The primary category drives the
              /place browse page grouping.
            </p>
            <DirectoryCategorySelectorAdapter
              primary={editPrimaryCategory}
              secondary={editSecondaryCategories}
              onPrimaryChange={setEditPrimaryCategory}
              onSecondaryChange={setEditSecondaryCategories}
            />
          </div>

          <div className="border-t border-gray-100 pt-4">
            <div className="flex items-center gap-2 mb-3">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={editSnapReported}
                  onChange={(e) => setEditSnapReported(e.target.checked)}
                />
                SNAP/EBT reported
              </label>
            </div>
            {editSnapReported && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">As of</label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={editSnapAsOf}
                    onChange={(e) => setEditSnapAsOf(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
                  <input
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={editSnapSource}
                    onChange={(e) => setEditSnapSource(e.target.value)}
                    placeholder="snap_retailer_list"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Source name</label>
                  <input
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={editSnapSourceName}
                    onChange={(e) => setEditSnapSourceName(e.target.value)}
                  />
                </div>
              </div>
            )}
            <p className="text-xs text-gray-500 mt-2">
              Never infer SNAP/EBT from category labels. Only mark reported when
              sourced from the SNAP retailer list, owner confirmation, or an
              in-store photo reviewed by ops.
            </p>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Fulfillment (OQ1)</h3>
            <p className="text-xs text-gray-500 mb-3">
              Delivery/pickup observed on a verified public surface — tri-state:
              &quot;Unobserved&quot; means no rendered surface addressed it, &quot;No&quot;
              means an explicit rendered negative. Owner-confirmed values
              (source = owner_confirmed) outrank audit writes.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Delivery offered</label>
                <select
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editDelivery}
                  onChange={(e) => setEditDelivery(e.target.value as '' | 'true' | 'false')}
                >
                  <option value="">Unobserved</option>
                  <option value="true">Yes — observed/confirmed</option>
                  <option value="false">No — explicit negative</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Pickup ordering</label>
                <select
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editPickup}
                  onChange={(e) => setEditPickup(e.target.value as '' | 'true' | 'false')}
                >
                  <option value="">Unobserved</option>
                  <option value="true">Yes — observed/confirmed</option>
                  <option value="false">No — explicit negative</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">As of</label>
                <input
                  type="date"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editFulfillmentAsOf}
                  onChange={(e) => setEditFulfillmentAsOf(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Observed on / source name</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={editFulfillmentSourceName}
                  onChange={(e) => setEditFulfillmentSourceName(e.target.value)}
                  placeholder="owned_site, instagram, ..."
                />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Sourced attributes</h3>
            <p className="text-xs text-gray-500 mb-3">
              Toggle the attribute chips that apply — the preset list is filtered to the
              seed&apos;s primary category. Each attribute carries its own evidence
              (source platform, URL, as-of date); never inferred from category labels.
              SNAP/EBT stays in its dedicated fields above.
            </p>

            {attributeDefsLoading ? (
              <p className="text-xs text-gray-400 italic">Loading attribute presets…</p>
            ) : (
              <div className="space-y-3">
                {/* Scan/audit-sourced suggestions — one-click accept with evidence */}
                {attributeSuggestionsLoading ? (
                  <p className="text-xs text-gray-400 italic">Loading suggestions from scans & audits…</p>
                ) : (() => {
                  const visible = attributeSuggestions.filter(
                    (s) =>
                      !dismissedSuggestions.has(s.key) &&
                      !editAttributes.some((a) => a.key === (s.matchedDefinitionKey || s.key)),
                  );
                  if (visible.length === 0) return null;
                  return (
                    <div className="border border-blue-200 bg-blue-50/60 rounded-lg p-3">
                      <p className="text-xs font-medium text-blue-900 mb-2">
                        From scans &amp; audits — click Add to assign with its recorded evidence
                      </p>
                      <div className="space-y-1.5">
                        {visible.map((s) => (
                          <div key={s.key} className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-gray-900">{s.label}</span>
                              <span className="text-xs text-gray-500 ml-2">
                                {SUGGESTION_ORIGIN_LABELS[s.origin] ?? s.origin}
                                {s.sourcePlatform ? ` · ${s.sourcePlatform}` : ''}
                                {s.asOf ? ` · ${s.asOf}` : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => acceptSuggestion(s)}
                                className="text-xs px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => dismissSuggestion(s.key)}
                                className="text-gray-400 hover:text-gray-600 p-1"
                                title="Dismiss"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Advisory audit recommendations — no evidence; accepting
                    stamps the chip as an audit recommendation, not a
                    sourced observation. Owner verification is the intended
                    promotion path (attribute_verification intake). */}
                {attributeRecommendations.length > 0 && (() => {
                  const visible = attributeRecommendations.filter(
                    (r) =>
                      !dismissedSuggestions.has(r.key) &&
                      !editAttributes.some((a) => a.key === (r.matchedDefinitionKey || r.key)),
                  );
                  if (visible.length === 0) return null;
                  return (
                    <div className="border border-purple-200 bg-purple-50/60 rounded-lg p-3">
                      <p className="text-xs font-medium text-purple-900 mb-2">
                        Recommended by audit — advisory, not evidence the chip is enabled
                      </p>
                      <div className="space-y-1.5">
                        {visible.map((r) => (
                          <div key={r.key} className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-gray-900">{r.label}</span>
                              <span className="text-xs text-gray-500 ml-2">
                                Audit recommendation
                                {r.platform ? ` · ${r.platform}` : ''}
                                {r.currentState ? ` · ${r.currentState.replace(/_/g, ' ')}` : ''}
                              </span>
                              {r.rationale && (
                                <p className="text-[11px] text-gray-500 truncate" title={r.rationale}>{r.rationale}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => acceptRecommendation(r)}
                                className="text-xs px-2 py-0.5 rounded bg-purple-600 text-white hover:bg-purple-700"
                                title="Add to listing — stamped as audit recommendation, not observed evidence"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => dismissSuggestion(r.key)}
                                className="text-gray-400 hover:text-gray-600 p-1"
                                title="Dismiss"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {ATTRIBUTE_GROUPS.map((group) => {
                const defs = attributeDefs.filter((d) => (d.groupKey || 'other') === group.key);
                if (defs.length === 0) return null;
                return (
                  <div key={group.key} className="mb-3">
                    <label className="block text-xs font-medium text-gray-600 mb-1.5">{group.label}</label>
                    <div className="flex flex-wrap gap-1.5">
                      {defs.map((def) => {
                        const active = editAttributes.some((a) => a.key === def.attributeKey);
                        return (
                          <button
                            key={def.attributeKey}
                            type="button"
                            onClick={() => toggleAttribute(def)}
                            className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                              active
                                ? 'bg-blue-50 border-blue-400 text-blue-700'
                                : 'bg-white border-gray-300 text-gray-600 hover:border-gray-400'
                            }`}
                          >
                            {def.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              </div>
            )}

            {editAttributes.length > 0 && (
              <div className="space-y-2 mt-3">
                {editAttributes.map((attr, idx) => {
                  const predefinedDef = attributeDefs.find((d) => d.attributeKey === attr.key);
                  return (
                    <div key={`${attr.key || 'custom'}-${idx}`} className="border border-gray-200 rounded-lg p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <input
                          className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                          value={attr.label}
                          onChange={(e) => updateAttribute(idx, { label: e.target.value })}
                          placeholder="Attribute label"
                        />
                        {predefinedDef ? (
                          <code className="text-xs text-gray-400 shrink-0">{attr.key}</code>
                        ) : (
                          <input
                            className="w-44 border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-mono"
                            value={attr.key}
                            onChange={(e) => updateAttribute(idx, { key: e.target.value })}
                            placeholder="attribute_key"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => removeAttribute(idx)}
                          className="text-gray-400 hover:text-red-600 p-1"
                          title="Remove attribute"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Source platform</label>
                          <input
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                            value={attr.sourcePlatform ?? ''}
                            onChange={(e) => updateAttribute(idx, { sourcePlatform: e.target.value })}
                            placeholder={predefinedDef?.defaultSourcePlatform || 'apple_maps / google / yelp'}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Source URL</label>
                          <input
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                            value={attr.sourceUrl ?? ''}
                            onChange={(e) => updateAttribute(idx, { sourceUrl: e.target.value })}
                            placeholder="https://…"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">As of</label>
                          <input
                            className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                            value={attr.asOf ?? ''}
                            onChange={(e) => updateAttribute(idx, { asOf: e.target.value })}
                            placeholder="2026-09-08"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={addCustomAttribute}
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-800 mt-2"
            >
              <Plus size={14} /> Add custom attribute
            </button>
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Business hours</h3>
            <p className="text-xs text-gray-500 mb-3">
              Only set hours when sourced. Unsourced hours are omitted from the
              public listing per the directory presence contract.
            </p>
            <BusinessHoursEditor
              hours={editHours}
              timezone={editTimezone}
              onHoursChange={setEditHours}
              onTimezoneChange={setEditTimezone}
              sourceName={editHoursSource}
              sourceUrl={editHoursSourceUrl}
              onSourceNameChange={setEditHoursSource}
              onSourceUrlChange={setEditHoursSourceUrl}
            />
          </div>

          <div className="border-t border-gray-100 pt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900">Provenance rows</h3>
              <button
                type="button"
                onClick={addEditProvenanceRow}
                className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 font-medium"
              >
                <Plus className="w-4 h-4" /> Add row
              </button>
            </div>
            <div className="space-y-3">
              {editProvenance.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end border border-gray-100 rounded-lg p-3"
                >
                  <div className="md:col-span-3">
                    <label className="block text-xs text-gray-500 mb-1">Field</label>
                    <select
                      className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                      value={row.fieldKey}
                      onChange={(e) =>
                        updateEditProvenanceRow(idx, { fieldKey: e.target.value })
                      }
                    >
                      {row.fieldKey &&
                        !(PROVENANCE_FIELD_KEYS as readonly string[]).includes(row.fieldKey) && (
                          <option value={row.fieldKey}>{row.fieldKey}</option>
                        )}
                      {PROVENANCE_FIELD_KEYS.map((k) => (
                        <option key={k} value={k}>{k}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs text-gray-500 mb-1">Value</label>
                    <input
                      className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                      value={row.value}
                      onChange={(e) =>
                        updateEditProvenanceRow(idx, { value: e.target.value })
                      }
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs text-gray-500 mb-1">Source name</label>
                    <input
                      className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                      value={row.sourceName}
                      onChange={(e) =>
                        updateEditProvenanceRow(idx, { sourceName: e.target.value })
                      }
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs text-gray-500 mb-1">Source URL</label>
                    <input
                      className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                      value={row.sourceUrl}
                      onChange={(e) =>
                        updateEditProvenanceRow(idx, { sourceUrl: e.target.value })
                      }
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-xs text-gray-500 mb-1">Confidence</label>
                    <select
                      className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                      value={row.confidence}
                      onChange={(e) =>
                        updateEditProvenanceRow(idx, {
                          confidence: e.target.value as 'high' | 'medium' | 'low',
                        })
                      }
                    >
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                  <div className="md:col-span-1 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1 text-xs text-gray-700">
                      <input
                        type="checkbox"
                        checked={row.showOnPublic}
                        onChange={(e) =>
                          updateEditProvenanceRow(idx, {
                            showOnPublic: e.target.checked,
                          })
                        }
                      />
                      Public
                    </label>
                    <button
                      type="button"
                      onClick={() => removeEditProvenanceRow(idx)}
                      className="text-red-500 hover:text-red-700"
                      title="Remove row"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {editProvenance.length === 0 && (
                <p className="text-sm text-gray-500">No provenance rows.</p>
              )}
            </div>
          </div>

          {/* Sticky save bar — pinned to the modal scrollport's bottom edge so
              the action stays reachable anywhere in the tall form. */}
          <div className="sticky bottom-0 -mx-6 -mb-6 mt-6 flex items-center justify-end gap-3 border-t border-neutral-200 bg-white px-6 py-4">
            <button
              onClick={cancelEditing}
              className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
            <button
              onClick={handleSaveFields}
              disabled={savingFields}
              className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> {savingFields ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </Modal>

      {!editing && (
        <div className="text-sm text-gray-500">
          <FileText className="inline w-4 h-4 mr-1" />
          Use “Edit Fields” above to update phone, website, SNAP/EBT, and
          provenance. Once claimed, the owner manages these fields.
        </div>
      )}

      {/* Queue-mode resolve — same modal the queue board / PG cockpit use;
          verifiedEmail etc. land on the queue entry's snapshot and follow the
          prospect into its campaign on promotion. */}
      {showVerifyModal && detail?.producingQueueEntry && (
        <ResolveVerificationModal
          entry={detail.producingQueueEntry}
          onClose={() => setShowVerifyModal(false)}
          onResolved={async () => {
            setShowVerifyModal(false);
            await fetchDetail();
          }}
        />
      )}

      {/* Seed-mode Verify record — the same shared modal, resolved against
          the seed itself: verified NAP + socials + hours write the seed's
          provenance ledger and listing, owner contact feeds the claim-invite
          binding, and the call logs an outreach touch. */}
      {showSeedVerifyModal && (
        <ResolveVerificationModal
          entry={seedVerifyEntry}
          mode="seed"
          onClose={() => setShowSeedVerifyModal(false)}
          onResolved={async () => {
            setShowSeedVerifyModal(false);
            await fetchDetail();
          }}
        />
      )}
    </div>
  );
}
