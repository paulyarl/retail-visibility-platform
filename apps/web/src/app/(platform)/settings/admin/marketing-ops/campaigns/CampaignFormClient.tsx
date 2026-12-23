'use client';

import { useState, useEffect, useCallback } from 'react';
import { Save } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import marketingOpsService, { Campaign, CampaignStage, CampaignScope, CampaignCategory, RepairTrack, RetainerStatus, CampaignCreateInput, CampaignUpdateInput, ServiceCategory, DirectoryProfileEntry } from '@/services/MarketingOpsService';
import { STAGE_LABELS } from '@/components/marketing-ops/StageBadge';
import SuggestiveSelect, { distinctValues } from '@/components/marketing-ops/SuggestiveSelect';
import PlatformUserSelect from '@/components/marketing-ops/PlatformUserSelect';
import { addressParser } from '@/lib/address-parser';
import DirectoryCategorySelectorAdapter from '@/components/directory/DirectoryCategorySelectorAdapter';
import BusinessHoursEditor from '@/components/business-hours/BusinessHoursEditor';
import { inferTimezoneFromState, parseHours } from '@/lib/business-hours';

const SCOPES: CampaignScope[] = ['business', 'category', 'city', 'intelligence'];
const CATEGORIES: CampaignCategory[] = ['review_management', 'recovery_management', 'profile_repair', 'triage_management'];

const REPAIR_ISSUE_TYPES_STANDARD = ['nap_drift', 'unclaimed_profile', 'missing_category', 'missing_hours', 'platform_gap'];
const REPAIR_ISSUE_TYPES_ESCALATED = ['suspension', 'duplicate_listing', 'hijacked_listing', 'ownership_dispute', 'address_verification_block'];
const ALL_REPAIR_ISSUE_TYPES = [...REPAIR_ISSUE_TYPES_STANDARD, ...REPAIR_ISSUE_TYPES_ESCALATED];
const RETAINER_STATUSES: RetainerStatus[] = ['not_pitched', 'pitched', 'won', 'declined'];
const RETAINER_OPTIONS: Array<'Fast' | 'Medium' | 'Slow' | ''> = ['Fast', 'Medium', 'Slow'];
const CAMPAIGN_ATTRIBUTE_OPTIONS = ['High Ticket', 'Upscale', 'Friendly', 'Professional', 'Fast Retainers'];

const DIRECTORY_PLATFORMS: Array<{ value: string; label: string }> = [
  { value: 'google', label: 'Google' },
  { value: 'yelp', label: 'Yelp' },
  { value: 'yellow_pages', label: 'Yellow Pages' },
  { value: 'apple_maps', label: 'Apple Maps' },
  { value: 'bbb', label: 'BBB' },
  { value: 'mapquest', label: 'MapQuest' },
  { value: 'yahoo_local', label: 'Yahoo Local' },
  { value: 'other', label: 'Other' },
];
const CLAIM_STATUSES: Array<'claimed' | 'unclaimed' | 'unknown'> = ['claimed', 'unclaimed', 'unknown'];

interface FormState {
  campaign_category: CampaignCategory;
  repair_issue_type: string;
  scope: CampaignScope;
  title: string;
  business_name: string;
  category: string;
  // Migration 271 — secondary categories (operator-managed; populated by the
  // category-identification act flow when the campaign already exists).
  secondary_categories: string[];
  city: string;
  state: string;
  neighborhood: string;
  contact_method: string;
  contact_info: string;
  phone: string;
  whatsapp_number: string;
  email: string;
  website_url: string;
  social_profiles: { platform: string; url: string }[];
  owner_names: string[];
  phones: { label: string; number: string }[];
  address_line1: string;
  address_line2: string;
  address_city: string;
  address_state: string;
  address_zip: string;
  address_country: string;
  directory_profiles: DirectoryProfileEntry[];
  // Migration 296 — opening hours (day-map + timezone), editable on the
  // campaign leg of the queue → campaign → seed journey. null = none sourced.
  business_hours: Record<string, any> | null;
  display_id: string;
  gbp_claimed: boolean | '';
  unaddressed_reviews: number | '';
  last_review_date: string;
  has_website: string;
  nap_consistent: boolean | '';
  estimated_tier: string;
  estimated_fee_cents: number | '';
  pain_score: number | '';
  tone: string;
  retainer: 'Fast' | 'Medium' | 'Slow' | '';
  attributes: string[];
  assigned_to: string;
  notes: string;
  stage: CampaignStage;
  retainer_status: RetainerStatus | '';
  retainer_amount_cents: number | '';
  retainer_start_date: string;
  amount_paid_cents: number | '';
  package_delivered: string;
  package_price_cents: number | '';
  subscription_tier_id: string;
  coupon_code: string;
  service_category: string;
  service_category_label: string;
  // Intelligence scope fields (Sprint 3)
  intelligence_focus: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | '';
  intelligence_zip_codes: string;
  intelligence_search_radius_miles: number | '';
  // Migration 201 — discriminator for intelligence-scope campaigns
  intelligence_campaign_kind: 'discovery' | 'establishment' | '';
  // Migration 234 — platform focus for gold-standard campaigns
  intelligence_platform: string;
  // Migration 204 — diaspora / heritage-origin categorization
  business_origin_country: string;
  business_origin_region: string;
}

const EMPTY_FORM: FormState = {
  campaign_category: 'review_management',
  repair_issue_type: '',
  scope: 'business',
  title: '',
  business_name: '',
  category: '',
  secondary_categories: [],
  city: '',
  state: '',
  neighborhood: '',
  contact_method: '',
  contact_info: '',
  phone: '',
  whatsapp_number: '',
  email: '',
  website_url: '',
  social_profiles: [],
  owner_names: [],
  phones: [],
  address_line1: '',
  address_line2: '',
  address_city: '',
  address_state: '',
  address_zip: '',
  address_country: 'US',
  directory_profiles: [],
  business_hours: null,
  display_id: '',
  gbp_claimed: '',
  unaddressed_reviews: '',
  last_review_date: '',
  has_website: '',
  nap_consistent: '',
  estimated_tier: '',
  estimated_fee_cents: '',
  pain_score: '',
  tone: '',
  retainer: '',
  attributes: [],
  assigned_to: '',
  notes: '',
  stage: 'seek',
  retainer_status: '',
  retainer_amount_cents: '',
  retainer_start_date: '',
  amount_paid_cents: '',
  package_delivered: '',
  package_price_cents: '',
  subscription_tier_id: '',
  coupon_code: '',
  service_category: '',
  service_category_label: '',
  intelligence_focus: 'emerging',
  intelligence_zip_codes: '',
  intelligence_search_radius_miles: '',
  intelligence_campaign_kind: 'discovery',
  intelligence_platform: '',
  business_origin_country: '',
  business_origin_region: '',
};

export default function CampaignFormClient({ mode, campaignId }: { mode: 'create' | 'edit'; campaignId?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ─── Deep-link pre-fill from search params ────────────────────────────
  // The Coverage page links here with ?scope=intelligence&focus=emerging&
  // kind=establishment&category=...&city=...&platform=... to pre-fill the
  // form for a specific gap; the Proving Grounds and Recovery pages link
  // with ?scope=<scope>&campaignCategory=<category> for a pre-categorized
  // campaign. Only applies in create mode. Runs once on mount.
  useEffect(() => {
    if (mode !== 'create') return;
    const scopeParam = searchParams.get('scope') as CampaignScope | null;
    if (!scopeParam || !SCOPES.includes(scopeParam)) return;
    const focus = searchParams.get('focus') as FormState['intelligence_focus'] | null;
    const kind = searchParams.get('kind') as FormState['intelligence_campaign_kind'] | null;
    const category = searchParams.get('category');
    const city = searchParams.get('city');
    const state = searchParams.get('state');
    const platform = searchParams.get('platform');
    const campaignCategoryParam = searchParams.get('campaignCategory') as CampaignCategory | null;
    // The category dropdown renders CATEGORIES plus the two scope-bound
    // categories — an unrecognized param would submit an invalid value.
    const campaignCategory =
      campaignCategoryParam && [...CATEGORIES, 'proving_ground', 'directory_enrichment'].includes(campaignCategoryParam)
        ? campaignCategoryParam
        : null;
    setForm((prev) => ({
      ...prev,
      scope: scopeParam,
      campaign_category: campaignCategory ?? prev.campaign_category,
      intelligence_focus: focus ?? prev.intelligence_focus,
      intelligence_campaign_kind: kind ?? prev.intelligence_campaign_kind,
      category: category ?? prev.category,
      city: city ?? prev.city,
      state: state ?? prev.state,
      intelligence_platform: platform ?? prev.intelligence_platform,
    }));
  }, [mode, searchParams]);
  const [vocab, setVocab] = useState({
    categories: [] as string[],
    cities: [] as string[],
    states: [] as string[],
    neighborhoods: [] as string[],
    contactMethods: [] as string[],
    estimatedTiers: [] as string[],
    tones: [] as string[],
    originCountries: [] as string[],
    originRegions: [] as string[],
    // City↔state pairing map observed across existing campaigns — used to
    // cross-narrow the City/State SuggestiveSelects and warn on pairs that
    // have never been seen together (e.g. "Madison" + "IN"). Novel pairs
    // stay allowed: expanding into a new market is a legitimate action.
    cityStates: {} as Record<string, string[]>,
    stateCities: {} as Record<string, string[]>,
  });
  const [serviceCategories, setServiceCategories] = useState<ServiceCategory[]>([]);
  // Profile-existence check for discovery prerequisite gating. When the
  // operator selects scope=intelligence + focus + category (+ city for
  // emerging/competitive, + platform for gold_standards), we resolve the
  // active profile. If null, the "Discovery" radio is disabled with a
  // message — the backend hard-blocks discovery creation without an
  // active profile, so this prevents the operator from filling the form
  // only to hit a validation error on submit.
  const [activeProfileExists, setActiveProfileExists] = useState<boolean | null>(null);
  const [profileCheckLoading, setProfileCheckLoading] = useState(false);
  // Tracks whether the operator has manually typed in the Title field. While
  // false, intelligence-scope campaigns auto-derive the title from Category,
  // Kind, Focus, City, State (see deriveIntelligenceTitle effect below). The
  // first keystroke in the Title field flips this to true and stops auto-fill.
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  // Explicit un-check of the National box on geo-optional focuses (gold /
  // bronze establishment) — without it a blank city would re-infer checked
  // and the box could never be unchecked. Resets when the lane changes.
  const [nationalDeclined, setNationalDeclined] = useState(false);
  // Directory-enrichment-only: optional freeform tail appended to the
  // auto-generated title ("Enrichment - Indianapolis - IN" + suffix "test"
  // → "Enrichment - Indianapolis - IN - test"). Not persisted separately —
  // it is baked into the campaign title at autofill time.
  const [enrichmentTitleSuffix, setEnrichmentTitleSuffix] = useState('');

  useEffect(() => {
    Promise.all([
      marketingOpsService.listCampaigns({ limit: 1000 }).catch(() => ({ items: [] as any[] })),
      marketingOpsService.listTonePresets().catch(() => [] as string[]),
    ])
      .then(([{ items }, presetTones]) => {
        const recordTones = distinctValues(items, (c) => c.tone);
        const mergedTones = [...new Set([...presetTones, ...recordTones])].sort((a, b) => a.localeCompare(b));
        // '__all__' is the national sentinel, not a market — keep it out of
        // the observed city/state vocabulary and pairing maps so it never
        // surfaces as a suggested city on scopes where national is invalid.
        // (The National checkbox writes it directly; SuggestiveSelect still
        // renders it when it IS the current value.)
        const isNational = (v?: string | null) => v?.trim().toLowerCase() === '__all__';
        const marketValues = (pick: (c: any) => string | null | undefined) =>
          distinctValues(items, pick).filter((v) => !isNational(v));
        // Observed city↔state pairings (case-insensitive keys, trimmed) so
        // the two dropdowns can narrow each other and flag unseen pairs.
        const cityStates: Record<string, Set<string>> = {};
        const stateCities: Record<string, Set<string>> = {};
        for (const c of items) {
          const city = c.city?.trim();
          const state = c.state?.trim();
          if (!city || !state) continue;
          if (isNational(city) || isNational(state)) continue;
          const ck = city.toLowerCase();
          const sk = state.toLowerCase();
          (cityStates[ck] ??= new Set()).add(state);
          (stateCities[sk] ??= new Set()).add(city);
        }
        setVocab({
          categories: distinctValues(items, (c) => c.category),
          cities: marketValues((c) => c.city),
          states: marketValues((c) => c.state),
          neighborhoods: distinctValues(items, (c) => c.neighborhood),
          contactMethods: distinctValues(items, (c) => c.contact_method),
          estimatedTiers: distinctValues(items, (c) => c.estimated_tier),
          tones: mergedTones,
          originCountries: distinctValues(items, (c) => (c as any).business_origin_country),
          originRegions: distinctValues(items, (c) => (c as any).business_origin_region),
          cityStates: Object.fromEntries(Object.entries(cityStates).map(([k, v]) => [k, [...v].sort()])),
          stateCities: Object.fromEntries(Object.entries(stateCities).map(([k, v]) => [k, [...v].sort()])),
        });
      })
      .catch(() => {});
    marketingOpsService.getServiceCategories()
      .then(setServiceCategories)
      .catch(() => {});
  }, []);

  // ─── Gold-standards geo scoping ────────────────────────────────────────
  // Gold-standard campaigns accept an OPTIONAL market: blank city/state
  // produces the nationwide bar (the default), a filled city+state produces
  // a market-scoped gold profile (the import seam stamps reference_city/
  // reference_state — resolveGoldStandard cascades city → state →
  // nationwide). No forced clearing — the operator chooses the tier.

  // ─── Discovery prerequisite check ─────────────────────────────────────
  // When the operator has selected scope=intelligence + focus + category
  // (and city for emerging/competitive, or platform for gold_standards),
  // resolve the active profile. The result gates the "Discovery" radio:
  // if no active profile exists, discovery is disabled with a message
  // pointing to establishment. This mirrors the backend hard block in
  // MarketingCampaignService.createCampaign — the operator sees the
  // constraint before filling the rest of the form, not on submit.
  useEffect(() => {
    if (mode !== 'create') return;
    if (form.scope !== 'intelligence') { setActiveProfileExists(null); return; }
    if (!form.intelligence_focus) { setActiveProfileExists(null); return; }
    if (!form.category) { setActiveProfileExists(null); return; }
    // emerging/competitive need city to resolve meaningfully; gold_standards needs platform
    if ((form.intelligence_focus === 'emerging' || form.intelligence_focus === 'competitive') && !form.city) {
      setActiveProfileExists(null); return;
    }
    if (form.intelligence_focus === 'gold_standards' && !form.intelligence_platform) {
      setActiveProfileExists(null); return;
    }
    let cancelled = false;
    setProfileCheckLoading(true);
    marketingOpsService.resolveIntelligenceProfile(
      form.category,
      form.intelligence_focus as any,
      form.city || undefined,
      form.intelligence_platform || undefined,
      form.state || undefined,
    )
      .then((profile) => { if (!cancelled) setActiveProfileExists(!!profile); })
      .catch(() => { if (!cancelled) setActiveProfileExists(null); })
      .finally(() => { if (!cancelled) setProfileCheckLoading(false); });
    return () => { cancelled = true; };
  }, [mode, form.scope, form.intelligence_focus, form.category, form.city, form.state, form.intelligence_platform]);

  // If discovery was selected but the profile check comes back false
  // (no active profile), auto-switch to establishment so the form never
  // sits in a state where the selected radio is disabled.
  useEffect(() => {
    if (activeProfileExists === false && form.intelligence_campaign_kind === 'discovery') {
      handleChange('intelligence_campaign_kind', 'establishment');
    }
  }, [activeProfileExists, form.intelligence_campaign_kind]);

  const fetchCampaign = useCallback(async () => {
    if (mode !== 'edit' || !campaignId) return;
    setLoading(true);
    try {
      const c = await marketingOpsService.getCampaign(campaignId);
      setForm({
        campaign_category: (c.campaign_category as CampaignCategory) ?? 'review_management',
        repair_issue_type: (c as any).repair_issue_type ?? '',
        scope: (c.scope as CampaignScope) ?? 'business',
        title: c.title ?? '',
        business_name: c.business_name ?? '',
        category: c.category ?? '',
        secondary_categories: (c as any).secondary_categories ?? [],
        city: c.city ?? '',
        state: c.state ?? '',
        neighborhood: c.neighborhood ?? '',
        contact_method: c.contact_method ?? '',
        contact_info: c.contact_info ?? '',
        phone: c.phone ?? '',
        whatsapp_number: c.whatsapp_number ?? '',
        email: c.email ?? '',
        website_url: c.website_url ?? '',
        social_profiles: c.social_profiles ?? [],
        owner_names: c.owner_names ?? [],
        phones: c.phones ?? [],
        address_line1: c.address_line1 ?? '',
        address_line2: c.address_line2 ?? '',
        address_city: c.address_city ?? '',
        address_state: c.address_state ?? '',
        address_zip: c.address_zip ?? '',
        address_country: c.address_country ?? 'US',
        directory_profiles: c.directory_profiles ?? [],
        business_hours: c.business_hours ?? null,
        display_id: c.display_id ?? '',
        gbp_claimed: c.gbp_claimed ?? '',
        unaddressed_reviews: c.unaddressed_reviews ?? '',
        last_review_date: c.last_review_date ? c.last_review_date.split('T')[0] : '',
        has_website: c.has_website ?? '',
        nap_consistent: c.nap_consistent ?? '',
        estimated_tier: c.estimated_tier ?? '',
        estimated_fee_cents: c.estimated_fee_cents ?? '',
        pain_score: c.pain_score ?? '',
        tone: c.tone ?? '',
        retainer: c.retainer ?? '',
        attributes: c.attributes ?? [],
        assigned_to: c.assigned_to ?? '',
        notes: c.notes ?? '',
        stage: c.stage,
        retainer_status: c.retainer_status ?? '',
        retainer_amount_cents: c.retainer_amount_cents ?? '',
        retainer_start_date: c.retainer_start_date ? c.retainer_start_date.split('T')[0] : '',
        amount_paid_cents: c.amount_paid_cents ?? '',
        package_delivered: c.package_delivered ?? '',
        package_price_cents: c.package_price_cents ?? '',
        subscription_tier_id: c.subscription_tier_id ?? '',
        coupon_code: c.coupon_code ?? '',
        service_category: c.service_category ?? '',
        service_category_label: c.service_category_label ?? '',
        intelligence_focus: ((c as any).intelligence_focus ?? 'emerging') as 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | '',
        intelligence_zip_codes: (c as any).intelligence_zip_codes ?? '',
        intelligence_search_radius_miles: (c as any).intelligence_search_radius_miles ?? '',
        intelligence_campaign_kind: ((c as any).intelligence_campaign_kind ?? 'discovery') as 'discovery' | 'establishment' | '',
        intelligence_platform: (c as any).intelligence_platform ?? '',
        business_origin_country: (c as any).business_origin_country ?? '',
        business_origin_region: (c as any).business_origin_region ?? '',
      });
      // Preserve an existing campaign's title — don't auto-overwrite it on
      // edit. Only auto-derive when the operator starts from a blank title.
      setTitleManuallyEdited(Boolean(c.title && c.title.trim()));
    } catch (err: any) {
      setError(err.message || 'Failed to load campaign');
    } finally {
      setLoading(false);
    }
  }, [mode, campaignId]);

  useEffect(() => {
    fetchCampaign();
  }, [fetchCampaign]);

  // Live auto-fill for intelligence-scope campaign titles. A single category
  // can have up to four intelligence campaigns (Establish Emerging, Establish
  // Competitive, Discovery Emerging, Discovery Competitive), so deriving the
  // title from Category + Kind + Focus + City + State removes repetitive
  // typing. Format: "African Grocery Store - Discovery - Emerging - Indianapolis, IN".
  // Gold-standard campaigns are nationwide-only — the platform replaces
  // city/state as the focus dimension:
  // "African Grocery Store - Establishment - Gold Standards - Google".
  // Stops auto-filling once the operator manually edits the Title field.
  // Lane changes re-infer the National checkbox — a declined national on one
  // focus shouldn't suppress the blank-geo inference on another.
  useEffect(() => {
    setNationalDeclined(false);
  }, [form.intelligence_focus, form.intelligence_campaign_kind, form.scope, form.campaign_category]);

  useEffect(() => {
    if (form.scope !== 'intelligence') return;
    if (titleManuallyEdited) return;
    const cap = (v: string) => v ? v.charAt(0).toUpperCase() + v.slice(1) : '';
    const kindLabel = cap(form.intelligence_campaign_kind);
    const focusLabel = cap(form.intelligence_focus);
    const headParts = [form.category, kindLabel, focusLabel].map((s) => (s ?? '').trim()).filter(Boolean);
    // A specific platform earns a title segment so the operator can
    // distinguish a platform-targeted scan from a broad one. 'all' is the
    // implicit default — it adds no information, so it's hidden from the
    // title. (Legacy edit-mode campaigns that already have city/state will
    // still include them via the locParts block below.)
    if (form.intelligence_platform && form.intelligence_platform.toLowerCase() !== 'all') {
      headParts.push(cap(form.intelligence_platform));
    }
    // '__all__' is the national scope marker — never title text; render a
    // readable scope label instead of the sentinel.
    const cityIsNational = (form.city ?? '').trim().toLowerCase() === '__all__';
    const locParts = [form.city, form.state]
      .map((s) => (s ?? '').trim())
      .filter((s) => s && s.toLowerCase() !== '__all__');
    const parts = [...headParts];
    if (cityIsNational) parts.push('National');
    else if (locParts.length > 0) parts.push(locParts.join(', '));
    const derived = parts.join(' - ');
    setForm((prev) => (prev.title === derived ? prev : { ...prev, title: derived }));
  }, [form.scope, form.category, form.intelligence_campaign_kind, form.intelligence_focus, form.intelligence_platform, form.city, form.state, titleManuallyEdited]);

  // Directory enrichment lane — sentinel + title management.
  // - scope=city (location enrichment): the required `category` column is
  //   stamped '__location__' and locked (the Categories selector is hidden).
  // - scope=category: the '__location__' sentinel is cleared so a real
  //   category is picked; city may be '__all__' for the national packet.
  useEffect(() => {
    if (form.campaign_category !== 'directory_enrichment') return;
    if (form.scope === 'city' && form.category !== '__location__') {
      setForm((prev) => ({ ...prev, category: '__location__' }));
    } else if (form.scope === 'category' && form.category === '__location__') {
      setForm((prev) => ({ ...prev, category: '' }));
    }
  }, [form.campaign_category, form.scope, form.category]);

  // Title autofill for directory_enrichment campaigns — same dropdown-driven
  // pattern as the establishment/discovery derivation above: the selected
  // Category/City/State options fill the title, no typing needed. Format:
  // "Enrichment - [Category] - [City] - [State] - [suffix]". The '__all__'
  // national sentinel is omitted from the location part; the optional
  // freeform suffix appends verbatim ("Enrichment - Indianapolis - IN - test").
  useEffect(() => {
    if (form.campaign_category !== 'directory_enrichment') return;
    if (titleManuallyEdited) return;
    const parts = ['Enrichment'];
    if (form.scope === 'category' && form.category.trim() && form.category !== '__location__') {
      parts.push(form.category.trim());
    }
    const city = form.city.trim();
    const state = form.state.trim();
    if (city.toLowerCase() === '__all__') parts.push('National');
    else if (city) parts.push(city);
    if (state && state.toLowerCase() !== '__all__') parts.push(state);
    if (enrichmentTitleSuffix.trim()) parts.push(enrichmentTitleSuffix.trim());
    const derived = parts.join(' - ');
    setForm((prev) => (prev.title === derived ? prev : { ...prev, title: derived }));
  }, [form.campaign_category, form.scope, form.category, form.city, form.state, enrichmentTitleSuffix, titleManuallyEdited]);

  // Title autofill for proving_ground campaigns — same dropdown-driven
  // pattern. Format extends the backend PG naming in promoteToProvingGround /
  // groupQueueEntriesIntoProvingGround with the state ("[City], [ST]
  // [Category] Proving Ground" — space-joined, no dash separators):
  // "Indianapolis, IN Hispanic Grocery Store Proving Ground". The state
  // disambiguates cities that exist in multiple states (Columbia, Springfield).
  // The '__all__' national sentinel never becomes title text.
  useEffect(() => {
    if (form.campaign_category !== 'proving_ground') return;
    if (titleManuallyEdited) return;
    const clean = (s: string) => (s ?? '').trim();
    const marketable = (s: string) => s && s.toLowerCase() !== '__all__';
    const city = clean(form.city);
    const state = clean(form.state);
    const loc = marketable(city)
      ? marketable(state) ? `${city}, ${state}` : city
      : '';
    const parts = [loc, clean(form.category)].filter(Boolean);
    const derived = [...parts, 'Proving Ground'].join(' ');
    setForm((prev) => (prev.title === derived ? prev : { ...prev, title: derived }));
  }, [form.campaign_category, form.city, form.state, form.category, titleManuallyEdited]);

  const handleChange = (field: keyof FormState, value: string | number | boolean | '' | string[] | { platform: string; url: string }[] | { label: string; number: string }[] | DirectoryProfileEntry[] | Record<string, any> | null) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // ─── City↔State family awareness ──────────────────────────────────────
  // The two SuggestiveSelects are backed by vocab observed across existing
  // campaigns. When one sibling is set, the other's options narrow to pairs
  // seen together; picking a city observed in exactly one state auto-fills
  // state. A both-set pair never seen together surfaces a soft warning —
  // not a block, since expanding into a new market is legitimate.
  const cityKey = form.city.trim().toLowerCase();
  const stateKey = form.state.trim().toLowerCase();
  const statesSeenWithCity = cityKey ? vocab.cityStates[cityKey] : undefined;
  const citiesSeenInState = stateKey ? vocab.stateCities[stateKey] : undefined;
  const cityOptions = citiesSeenInState?.length ? citiesSeenInState : vocab.cities;
  const stateOptions = statesSeenWithCity?.length ? statesSeenWithCity : vocab.states;
  const cityStateMismatch = !!(
    form.city && form.state &&
    statesSeenWithCity &&
    !statesSeenWithCity.some((s) => s.toLowerCase() === stateKey)
  );

  const handleCityChange = (v: string) => {
    setForm((prev) => {
      const observed = vocab.cityStates[v.trim().toLowerCase()];
      const autoState =
        !prev.state.trim() && observed?.length === 1 ? observed[0] : prev.state;
      // Business scope: the market city/state ARE the business's physical
      // NAP city/state — mirror them onto the address columns so they can
      // never drift apart.
      const napMirror =
        prev.scope === 'business'
          ? {
              address_city: v,
              ...(autoState !== prev.state ? { address_state: autoState } : {}),
            }
          : {};
      return { ...prev, city: v, state: autoState, ...napMirror };
    });
  };

  // Smart-paste handler for Address Line 1: a pasted full address
  // (e.g. "123 Main St, Suite 200, Austin, TX 78701") splits into all
  // address components at once — same behavior as the seed edit page.
  // The market City/State dropdowns double as the NAP city/state for
  // business-scope campaigns, so the paste fills them too (the physical
  // address_* columns mirror alongside).
  // The parser exists to split a PASTED full address into the fields —
  // running it on every keystroke mangles partial input (a comma typed
  // mid-edit, e.g. "711 E Thompson Rd," before ", Suite B", parses wrong
  // and scatters the pieces). Paste-only split keeps typing plain.
  const handleAddressLine1Paste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!pasted || !addressParser.canParse(pasted)) return;
    e.preventDefault();
    const parsed = addressParser.parse(pasted);
    setForm((prev) => ({
      ...prev,
      address_line1: parsed.address_line1 ?? pasted,
      address_line2: parsed.address_line2 ?? prev.address_line2,
      city: parsed.city ?? prev.city,
      state: parsed.state ?? prev.state,
      address_city: parsed.city ?? prev.address_city,
      address_state: parsed.state ?? prev.address_state,
      address_zip: parsed.postal_code ?? prev.address_zip,
      address_country: parsed.country_code ?? prev.address_country,
    }));
  };

  const handleCreateServiceCategory = async (value: string, label: string) => {
    try {
      const cat = await marketingOpsService.createServiceCategory(value, label);
      setServiceCategories((prev) => [...prev, cat]);
      setForm((prev) => ({ ...prev, service_category: cat.value, service_category_label: cat.label }));
    } catch (err: any) {
      setError(err.message || 'Failed to save service category');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const numOrUndef = (v: number | '') => v === '' ? undefined : v;
      const boolOrUndef = (v: boolean | '') => v === '' ? undefined : v;
      const strOrUndef = (v: string) => v === '' ? undefined : v;

      // Filter out empty entries from structured arrays so partial rows
      // (e.g. a social profile with only a platform label and no URL) don't
      // get persisted or trip backend validation. Also auto-swap when the
      // operator pasted a URL into the platform field and left url empty.
      const cleanSocial = form.social_profiles
        .map((sp) => {
          let platform = sp.platform.trim();
          let url = sp.url.trim();
          // Auto-swap: operator pasted URL into the platform field
          if (!url && /^https?:\/\//i.test(platform)) {
            url = platform;
            platform = '';
          }
          // Derive a label from the URL hostname when platform is blank
          if (!platform && url) {
            try {
              const host = new URL(url).hostname.replace(/^www\./, '');
              const known = ['facebook.com', 'instagram.com', 'linkedin.com', 'twitter.com', 'x.com', 'youtube.com', 'yelp.com', 'tiktok.com', 'pinterest.com', 'bbb.org'];
              const match = known.find((k) => host.includes(k));
              platform = match
                ? match.split('.')[0].replace(/^\w/, (c) => c.toUpperCase())
                : host.split('.')[0].replace(/^\w/, (c) => c.toUpperCase());
            } catch { /* leave blank */ }
          }
          return { platform, url };
        })
        .filter((sp) => sp.platform || sp.url);
      const cleanOwnerNames = form.owner_names.map((n) => n.trim()).filter(Boolean);
      const cleanPhones = form.phones.filter((p) => p.label.trim() || p.number.trim());
      const cleanDirectoryProfiles = form.directory_profiles
        .map((dp) => ({
          platform: dp.platform.trim(),
          url: dp.url.trim(),
          claim_status: dp.claim_status || 'unknown' as const,
          star_rating: dp.star_rating ?? null,
          review_count: dp.review_count ?? null,
          category: dp.category?.trim() || undefined,
        }))
        .filter((dp) => dp.platform || dp.url);

      if (mode === 'create') {
        // Backfill legacy contact_method/contact_info from the first non-empty
        // new channel if the operator left the legacy pair blank (preserves
        // existing filters/reports that key off the legacy pair).
        const legacyContactMethod = strOrUndef(form.contact_method);
        const legacyContactInfo = strOrUndef(form.contact_info);
        const backfillMethod = !legacyContactMethod && (form.phone || form.email || form.website_url);
        const backfilledMethod = backfillMethod
          ? (form.phone ? 'phone' : form.email ? 'email' : 'website')
          : legacyContactMethod;
        const backfilledInfo = backfillMethod
          ? (form.phone || form.email || form.website_url || undefined)
          : legacyContactInfo;

        const input: CampaignCreateInput = {
          campaign_category: form.campaign_category,
          repair_issue_type: form.campaign_category === 'profile_repair' ? strOrUndef(form.repair_issue_type) : undefined,
          scope: form.scope,
          title: strOrUndef(form.title),
          business_name: form.scope === 'business' ? strOrUndef(form.business_name) : undefined,
          category: form.category,
          secondary_categories: form.secondary_categories.length > 0 ? form.secondary_categories : undefined,
          city: form.city,
          state: strOrUndef(form.state),
          neighborhood: strOrUndef(form.neighborhood),
          contact_method: backfilledMethod,
          contact_info: backfilledInfo,
          phone: strOrUndef(form.phone),
          whatsapp_number: strOrUndef(form.whatsapp_number),
          email: strOrUndef(form.email),
          website_url: strOrUndef(form.website_url),
          social_profiles: cleanSocial.length > 0 ? cleanSocial : undefined,
          owner_names: cleanOwnerNames.length > 0 ? cleanOwnerNames : undefined,
          phones: cleanPhones.length > 0 ? cleanPhones : undefined,
          address_line1: strOrUndef(form.address_line1),
          address_line2: strOrUndef(form.address_line2),
          address_city: strOrUndef(form.address_city),
          address_state: strOrUndef(form.address_state),
          address_zip: strOrUndef(form.address_zip),
          address_country: strOrUndef(form.address_country),
          business_hours: form.business_hours ?? undefined,
          directory_profiles: cleanDirectoryProfiles.length > 0 ? cleanDirectoryProfiles : undefined,
          display_id: strOrUndef(form.display_id),
          gbp_claimed: boolOrUndef(form.gbp_claimed),
          unaddressed_reviews: numOrUndef(form.unaddressed_reviews),
          last_review_date: form.last_review_date ? new Date(form.last_review_date).toISOString() : undefined,
          has_website: strOrUndef(form.has_website),
          nap_consistent: boolOrUndef(form.nap_consistent),
          estimated_tier: strOrUndef(form.estimated_tier),
          estimated_fee_cents: numOrUndef(form.estimated_fee_cents),
          pain_score: numOrUndef(form.pain_score),
          tone: strOrUndef(form.tone),
          retainer: form.retainer || undefined,
          attributes: form.attributes,
          assigned_to: strOrUndef(form.assigned_to),
          notes: strOrUndef(form.notes),
          service_category: strOrUndef(form.service_category),
          intelligence_focus: form.scope === 'intelligence' ? (form.intelligence_focus || 'emerging') as 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' : undefined,
          intelligence_zip_codes: form.scope === 'intelligence' ? strOrUndef(form.intelligence_zip_codes) : undefined,
          intelligence_search_radius_miles: form.scope === 'intelligence' ? numOrUndef(form.intelligence_search_radius_miles) : undefined,
          intelligence_campaign_kind: form.scope === 'intelligence' ? (form.intelligence_campaign_kind || 'discovery') as 'discovery' | 'establishment' : undefined,
          intelligence_platform: form.scope === 'intelligence' ? (form.intelligence_platform || null) : undefined,
          business_origin_country: strOrUndef(form.business_origin_country),
          business_origin_region: strOrUndef(form.business_origin_region),
        };
        const created = await marketingOpsService.createCampaign(input);
        router.push(form.campaign_category === 'proving_ground'
          ? `/settings/admin/marketing-ops/proving-grounds/${created.id}`
          : `/settings/admin/marketing-ops/campaigns/${created.id}`);
      } else if (mode === 'edit' && campaignId) {
        // Edit-mode helpers: send real values (empty string / 0 / false / null
        // / []) instead of undefined so the backend's `if (input.X !== undefined)`
        // guards always enter and persist the cleared state. Using undefined
        // would drop the key from the JSON payload and the backend would skip
        // the update, silently retaining the old value (the website_url bug).
        const numOrZero = (v: number | '') => v === '' ? 0 : v;
        const boolOrFalse = (v: boolean | '') => v === '' ? false : v;
        const dateOrNull = (v: string) => v ? new Date(v).toISOString() : null as any;
        const enumOrNull = (v: string) => (v || null) as any;

        // Same legacy backfill as create, but using raw (non-undefined) values.
        const legacyContactMethod = form.contact_method;
        const legacyContactInfo = form.contact_info;
        const backfillMethod = !legacyContactMethod && (form.phone || form.email || form.website_url);
        const backfilledMethod = backfillMethod
          ? (form.phone ? 'phone' : form.email ? 'email' : 'website')
          : legacyContactMethod;
        const backfilledInfo = backfillMethod
          ? (form.phone || form.email || form.website_url || '')
          : legacyContactInfo;

        const input: CampaignUpdateInput = {
          campaign_category: form.campaign_category,
          scope: form.scope,
          title: form.title,
          business_name: form.business_name,
          category: form.category,
          secondary_categories: form.secondary_categories,
          city: form.city,
          state: form.state,
          neighborhood: form.neighborhood,
          contact_method: backfilledMethod,
          contact_info: backfilledInfo,
          phone: form.phone,
          whatsapp_number: form.whatsapp_number,
          email: form.email,
          website_url: form.website_url,
          social_profiles: cleanSocial,
          owner_names: cleanOwnerNames,
          phones: cleanPhones,
          address_line1: form.address_line1,
          address_line2: form.address_line2,
          address_city: form.address_city,
          address_state: form.address_state,
          address_zip: form.address_zip,
          address_country: form.address_country,
          // null clears the column (Prisma DbNull server-side).
          business_hours: form.business_hours,
          directory_profiles: cleanDirectoryProfiles,
          gbp_claimed: boolOrFalse(form.gbp_claimed),
          unaddressed_reviews: numOrZero(form.unaddressed_reviews),
          last_review_date: dateOrNull(form.last_review_date),
          has_website: form.has_website,
          nap_consistent: boolOrFalse(form.nap_consistent),
          estimated_tier: form.estimated_tier,
          estimated_fee_cents: numOrZero(form.estimated_fee_cents),
          pain_score: numOrZero(form.pain_score),
          tone: form.tone,
          retainer: enumOrNull(form.retainer),
          attributes: form.attributes,
          assigned_to: form.assigned_to,
          notes: form.notes,
          retainer_status: enumOrNull(form.retainer_status),
          retainer_amount_cents: numOrZero(form.retainer_amount_cents),
          retainer_start_date: dateOrNull(form.retainer_start_date),
          amount_paid_cents: numOrZero(form.amount_paid_cents),
          package_delivered: form.package_delivered,
          package_price_cents: numOrZero(form.package_price_cents),
          subscription_tier_id: form.subscription_tier_id,
          coupon_code: form.coupon_code,
          service_category: form.service_category,
          intelligence_focus: form.scope === 'intelligence' ? (form.intelligence_focus || 'emerging') as 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' : undefined,
          intelligence_zip_codes: form.scope === 'intelligence' ? form.intelligence_zip_codes : undefined,
          intelligence_search_radius_miles: form.scope === 'intelligence' ? (form.intelligence_search_radius_miles === '' ? undefined : Number(form.intelligence_search_radius_miles)) : undefined,
          intelligence_campaign_kind: form.scope === 'intelligence' ? (form.intelligence_campaign_kind || 'discovery') as 'discovery' | 'establishment' : undefined,
          intelligence_platform: form.scope === 'intelligence' ? (form.intelligence_platform || null) : undefined,
          business_origin_country: form.business_origin_country,
          business_origin_region: form.business_origin_region,
        };
        await marketingOpsService.updateCampaign(campaignId, input);
        router.push(`/settings/admin/marketing-ops/campaigns/${campaignId}`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to save campaign');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  // City/State required for intelligence campaigns — EXCEPT gold_standards
  // (nationwide-only) and bronze_standards establishment (the stage-1
  // national scan is geo-free; the stage-2 city scan requires a market).
  const geoRequired = (form.scope === 'intelligence' && (
    form.intelligence_focus === 'emerging'
    || form.intelligence_focus === 'competitive'
    || (form.intelligence_focus === 'bronze_standards' && form.intelligence_campaign_kind === 'discovery')
  )) || form.campaign_category === 'proving_ground';

  // Unified national-scope control — one checkbox across every intelligence
  // focus/kind EXCEPT bronze discovery (the stage-2 scan is city-mandatory
  // by design — its national counterpart is bronze establishment). Checked
  // writes the '__all__' sentinel uniformly; the API maps it to the national
  // null-slot. For geo-optional focuses (gold, bronze establishment) a blank
  // city IS national, so the box also renders checked while geo is empty —
  // national is a declared intent on every focus, not an implicit default.
  const isEnrichment = form.campaign_category === 'directory_enrichment';
  const showNationalScope = (form.scope === 'intelligence'
    && !(form.intelligence_focus === 'bronze_standards' && form.intelligence_campaign_kind === 'discovery'))
    || isEnrichment;
  const nationalScopeChecked = showNationalScope && !nationalDeclined && (
    form.city.trim().toLowerCase() === '__all__'
    // Blank-city national inference is intelligence-only — for enrichment a
    // blank city is just an unfilled field, never an implicit national.
    || (form.scope === 'intelligence' && form.intelligence_focus !== '' && !geoRequired && !form.city.trim())
  );
  const standardsFocus = form.intelligence_focus === 'gold_standards' || form.intelligence_focus === 'bronze_standards';
  const nationalScopeLabel = isEnrichment
    ? form.scope === 'category'
      ? 'National (all markets) — enrich the national category page'
      : 'National (all markets) — the national location narrative (platform-wide coverage packet)'
    : standardsFocus
      ? 'National (all markets) — the standards default; uncheck to pin a market'
      : form.intelligence_campaign_kind === 'establishment'
        ? 'National (all markets) — establish the city-agnostic vocabulary floor'
        : 'National (all markets) — sweep all US markets against the national profile';

  // City | State — family pair, rendered twice-positioned by scope: inside
  // the business NAP cluster (after the street lines — the pair IS the
  // business's physical city/state there), or mid-section as the market
  // selector on aggregate lanes. Picking a state on business scope mirrors
  // it onto address_state (same pairing as handleCityChange/paste).
  const geoCityStateFields = (
    <>
      <FormField label="City" required={geoRequired}>
        <SuggestiveSelect required={geoRequired} value={form.city} onChange={handleCityChange}
          options={cityOptions} emptyLabel="-- Select city --" newLabel="+ New city..."
          newInputPlaceholder="Enter new city" className={inputClass} />
        {citiesSeenInState && (
          <p className="text-xs text-gray-500 mt-1">Showing cities observed in {form.state} — use <span className="font-medium">+ New city</span> for a new market.</p>
        )}
        {form.campaign_category === 'directory_enrichment' && form.scope === 'category' && (
          <p className="text-xs text-gray-500 mt-1">Check <strong>Market Scope → National</strong> above for the national category page (writes the <span className="font-mono">__all__</span> market sentinel).</p>
        )}
        {form.campaign_category === 'directory_enrichment' && form.scope === 'city' && (
          <p className="text-xs text-gray-500 mt-1">Check <strong>Market Scope → National</strong> above for the national location narrative — composes the platform-wide coverage packet (writes <span className="font-mono">__all__</span> for city + state).</p>
        )}
        {form.scope === 'intelligence' && form.intelligence_focus === 'gold_standards' && (
          <p className="text-xs text-gray-500 mt-1">Leave blank for the nationwide bar; fill city + state for a market-scoped gold standard.</p>
        )}
      </FormField>
      <FormField label="State" required={geoRequired}>
        <SuggestiveSelect required={geoRequired} value={form.state}
          onChange={(v) =>
            setForm((prev) => ({
              ...prev,
              state: v,
              ...(prev.scope === 'business' ? { address_state: v } : {}),
            }))
          }
          options={stateOptions} emptyLabel="-- Select state --" newLabel="+ New state..."
          newInputPlaceholder="Enter new state (e.g. IN, Indiana)" className={inputClass} />
        {cityStateMismatch ? (
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
            &ldquo;{form.city}&rdquo; has only been used with {statesSeenWithCity!.join(', ')} — double-check the city/state pairing.
          </p>
        ) : statesSeenWithCity ? (
          <p className="text-xs text-gray-500 mt-1">Showing states observed with {form.city}.</p>
        ) : (
          <p className="text-xs text-gray-500 mt-1">State or region for the campaign market. Required for intelligence-scope campaigns (used by discovery prompts). Optional for gold-standard and other scopes.</p>
        )}
      </FormField>
    </>
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
          {mode === 'create' ? 'New Campaign' : 'Edit Campaign'}
        </h1>

        {error && (
          <div className="mb-6 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Core Fields */}
          <FormSection title="Business Information">
            {/* Title — first, consistent placement across all scopes */}
            <FormField label="Title" className="sm:col-span-2">
              <input type="text" value={form.title} onChange={(e) => { setTitleManuallyEdited(true); handleChange('title', e.target.value); }}
                placeholder="Optional descriptive title (e.g. &quot;Q3 Austin restaurant review-gap test&quot;)"
                className={inputClass} />
              {form.campaign_category === 'directory_enrichment' ? (
                <p className="text-xs text-gray-500 mt-1">Auto-generated from the Scope, Category, City, and State selections — e.g. &quot;Enrichment - African Grocery Store - Indianapolis - IN&quot;. Use the suffix field below for a freeform tail; editing the title directly stops the auto-fill.</p>
              ) : form.campaign_category === 'proving_ground' ? (
                <p className="text-xs text-gray-500 mt-1">Auto-generated from City, State, and Category — e.g. &quot;Indianapolis, IN Hispanic Grocery Store Proving Ground&quot;. Edit to customize — once you type, the auto-fill stops.</p>
              ) : form.scope === 'intelligence' ? (
                <p className="text-xs text-gray-500 mt-1">Auto-generated from Category, Kind, Focus, City, and State (e.g. &quot;African Grocery Store - Discovery - Emerging - Indianapolis, IN&quot;). Edit to customize — once you type, the auto-fill stops.</p>
              ) : (
                <p className="text-xs text-gray-500 mt-1">Scope-neutral label for the campaign objective. When set, it appears as the primary heading in lists and detail pages; the business name / category / city remain as the secondary line.</p>
              )}
            </FormField>
            {form.campaign_category === 'directory_enrichment' && (
              <FormField label="Title Suffix" className="sm:col-span-2">
                <input type="text" value={enrichmentTitleSuffix} onChange={(e) => setEnrichmentTitleSuffix(e.target.value)}
                  placeholder="Optional freeform tail — e.g. test"
                  className={inputClass} />
                <p className="text-xs text-gray-500 mt-1">Appended to the auto-generated title — e.g. suffix &quot;test&quot; produces &quot;Enrichment - Indianapolis - IN - test&quot;.</p>
              </FormField>
            )}
            {form.scope !== 'intelligence' && (
            <>
            <FormField label="Campaign Category" required>
              <select value={form.campaign_category} onChange={(e) => {
                const next = e.target.value as CampaignCategory;
                if (next === form.campaign_category) return;
                // Switching campaign category starts the title on a blank
                // slate — the prior category's derived (or manually typed)
                // title never carries over. Re-enabling autofill lets the
                // new category's own derivation take over from the selected
                // fields.
                setTitleManuallyEdited(false);
                setEnrichmentTitleSuffix('');
                // Campaign Category is the primary selector — it renders
                // first, so its choice drives scope, not the other way.
                // Proving Ground is a city/category-scope workspace: selecting
                // it from a business/intelligence scope coerces scope to city.
                if (next === 'proving_ground' && (form.scope === 'business' || form.scope === 'intelligence')) {
                  setForm((prev) => ({ ...prev, campaign_category: next, scope: 'city', title: '' }));
                } else if (next === 'directory_enrichment' && (form.scope === 'business' || form.scope === 'intelligence')) {
                  // Directory enrichment lives at category scope (category
                  // enrichment) or city scope (location enrichment) — coerce
                  // to category scope as the default lane.
                  setForm((prev) => ({ ...prev, campaign_category: next, scope: 'category', title: '' }));
                } else {
                  setForm((prev) => ({ ...prev, campaign_category: next, title: '' }));
                }
              }}
                className={inputClass}>
                {[...CATEGORIES, 'proving_ground' as CampaignCategory, 'directory_enrichment' as CampaignCategory].map((cat) => <option key={cat} value={cat}>{cat === 'review_management' ? 'Review Management' : cat === 'recovery_management' ? 'Recovery Management' : cat === 'profile_repair' ? 'Profile Repair' : cat === 'proving_ground' ? 'Proving Ground' : cat === 'directory_enrichment' ? 'Directory Enrichment' : 'Triage Management'}</option>)}
              </select>
              <div className="mt-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3 text-xs text-blue-700 dark:text-blue-400">
                {form.campaign_category === 'review_management' ? (
                  <>
                    <p className="font-medium">Review Management</p>
                    <p className="mt-1"><strong>Stages:</strong> Seek → Preview Built → Shown → Paid → Delivered → Retainer Pitched → Retainer Won → Tenant Onboarded</p>
                    <p className="mt-1"><strong>Prompts:</strong> Seek, Fulfill, Filter, Retainer (Prompt Library)</p>
                    <p className="mt-1"><strong>AI workflows:</strong> Openers workspace (A1-A4 archetype + close variant) → Follow-Ups workspace (doing/telling branch) → optional Cascade (email → SMS → DM)</p>
                    <p className="mt-1"><strong>Deliverables:</strong> Review responses, service menu, GBP audit, testimonial cards, NAP report, SEO content, lead magnet</p>
                  </>
                ) : form.campaign_category === 'recovery_management' ? (
                  <>
                    <p className="font-medium">Recovery Management</p>
                    <p className="mt-1"><strong>Stages:</strong> Audit Identified → Framework Preview → Outreach Dispatched → Awaiting Owner Intake → Intake Submitted → Final Resolution Drafted → Owner Approved → Resolved & Closed</p>
                    <p className="mt-1"><strong>Prompts:</strong> Recovery Resolution (drafted response + submission guide)</p>
                    <p className="mt-1"><strong>AI workflows:</strong> Recovery detail → AI Workspace (Copy-Paste Bridge + Direct API). Outreach is the Day 1/2/4 cascade (email → SMS → DM), auto-fired by the scheduler.</p>
                    <p className="mt-1"><strong>Deliverables:</strong> Recovery resolution (response draft + submission guide, emailed to owner on approval)</p>
                  </>
                ) : form.campaign_category === 'profile_repair' ? (
                  <>
                    <p className="font-medium">Profile Repair</p>
                    <p className="mt-1"><strong>Triage-first:</strong> Campaigns start in triage (no track). The triage prompt analyzes audit signals and recommends a track — the operator confirms or overrides.</p>
                    <p className="mt-1"><strong>Standard track:</strong> Uses the review pipeline (Seek → Preview → Shown → Paid → Delivered). For NAP drift, unclaimed profiles, missing categories. Pitched as a package.</p>
                    <p className="mt-1"><strong>Escalated track:</strong> Uses the recovery pipeline (Audit Identified → … → Resolved & Closed). For suspensions, hijacked/duplicate listings, ownership disputes. Evidence intake + appeal letter.</p>
                    <p className="mt-1"><strong>Switchable:</strong> Track can be switched mid-flight with guardrails (escalate freely before payment; de-escalate only before intake submission).</p>
                  </>
                ) : form.campaign_category === 'proving_ground' ? (
                  <>
                    <p className="font-medium">Proving Ground</p>
                    <p className="mt-1"><strong>Workspace:</strong> City/category-scope operator surface for a market launch — aggregates the intelligence discovery campaigns that feed it. One active proving ground per city + category. Selecting this sets Scope to <span className="font-mono">city</span> automatically.</p>
                    <p className="mt-1"><strong>Category:</strong> Use an umbrella value (e.g. <span className="font-mono">Grocery</span>) — the guardrail keys on city + category, and per-ethnic-category workspaces fragment the funnel.</p>
                    <p className="mt-1"><strong>Checklist:</strong> PG-01 preflight attaches automatically — no triage step. Manage it from the cockpit at Marketing Ops → Proving Grounds.</p>
                    <p className="mt-1"><strong>Stages:</strong> Created at seek and never transitions — funnel gates (G1–G4) are read off linked seed cohorts, not the campaign stage.</p>
                  </>
                ) : form.campaign_category === 'directory_enrichment' ? (
                  <>
                    <p className="font-medium">Directory Enrichment</p>
                    <p className="mt-1"><strong>Purpose:</strong> Produce SEO + content for public directory pages. <strong>Scope=category</strong> enriches a category market (category + city + state; set city to <span className="font-mono">__all__</span> for the national page). <strong>Scope=city</strong> enriches the location page (city + state).</p>
                    <p className="mt-1"><strong>Execution:</strong> Run the enrichment prompt internally (Prompts tab → Run) or paste an external AI's JSON output via Import — validated output auto-applies to the directory enrichment row and lands on the Audits tab.</p>
                    <p className="mt-1"><strong>Proving ground:</strong> Can be attached as a child of a proving-ground campaign from its cockpit.</p>
                  </>
                ) : (
                  <>
                    <p className="font-medium">Triage Management</p>
                    <p className="mt-1"><strong>Intelligent triage:</strong> Campaigns start in 'seek'. The Triage Engine evaluates audit signals (NAP, website, reviews, BBB) and recommends one of five standard playbooks (PB-01..PB-05).</p>
                    <p className="mt-1"><strong>Operator gate:</strong> The operator accepts or overrides the recommendation on the campaign detail page. Accepting re-categorizes the campaign to the playbook's category (review/recovery/triage) and applies the FITD fee + archetype.</p>
                    <p className="mt-1"><strong>Pipeline:</strong> Uses the review machine until a triage decision is accepted. BBB recovery (PB-04) requires manual BBB input — no automated BBB source yet.</p>
                  </>
                )}
              </div>
            </FormField>
            {form.campaign_category === 'profile_repair' && (
              <FormField label="Initial Issue Type (diagnosis, revisable)">
                <select
                  value={form.repair_issue_type}
                  onChange={(e) => handleChange('repair_issue_type', e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Select issue type —</option>
                  <optgroup label="Standard">
                    {REPAIR_ISSUE_TYPES_STANDARD.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                  </optgroup>
                  <optgroup label="Escalated">
                    {REPAIR_ISSUE_TYPES_ESCALATED.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                  </optgroup>
                </select>
                <p className="text-xs text-gray-500 mt-1">Initial diagnosis from audit signals. The track is confirmed later on the campaign detail page after triage analysis.</p>
              </FormField>
            )}
            </>
            )}
            <FormField label="Scope" required>
              <select value={form.scope} onChange={(e) => {
                const next = e.target.value as CampaignScope;
                // proving_ground and directory_enrichment are only valid for
                // city/category scope — reset if the operator switches away
                // after selecting one of them.
                if (next !== 'city' && next !== 'category' && (form.campaign_category === 'proving_ground' || form.campaign_category === 'directory_enrichment')) {
                  setForm((prev) => ({ ...prev, scope: next, campaign_category: 'review_management' }));
                } else {
                  handleChange('scope', next);
                }
              }}
                className={inputClass}>
                {(form.campaign_category === 'directory_enrichment'
                  ? SCOPES.filter((s) => s === 'city' || s === 'category')
                  : SCOPES
                ).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </FormField>
            {form.scope === 'intelligence' && (
              <>
                {/* Campaign Kind — before Focus per operator arrangement */}
                <FormField label="Campaign Kind" required className="sm:col-span-2">
                  <div className="flex gap-4">
                    <label className={`flex items-center gap-2 ${activeProfileExists === false ? 'opacity-50' : ''}`}>
                      <input type="radio" name="intelligence_campaign_kind" value="discovery"
                        checked={form.intelligence_campaign_kind === 'discovery'}
                        onChange={(e) => handleChange('intelligence_campaign_kind', e.target.value)}
                        disabled={activeProfileExists === false} />
                      <span className="text-sm">Discovery — market scanning to find prospects</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="intelligence_campaign_kind" value="establishment"
                        checked={form.intelligence_campaign_kind === 'establishment'}
                        onChange={(e) => handleChange('intelligence_campaign_kind', e.target.value)} />
                      <span className="text-sm">Establishment — bootstrap a category intelligence profile</span>
                    </label>
                  </div>
                  {profileCheckLoading && (
                    <p className="text-xs text-gray-500 mt-1">Checking for active profile…</p>
                  )}
                  {!profileCheckLoading && activeProfileExists === false && (
                    <div className="mt-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-700 dark:text-amber-400">
                      <p className="font-medium">No active profile found — discovery is blocked.</p>
                      <p className="mt-1">
                        An establishment campaign must be run and its profile activated before discovery can find businesses.
                        {' '}
                        <button type="button" className="underline font-medium"
                          onClick={() => handleChange('intelligence_campaign_kind', 'establishment')}>
                          Switch to Establishment →
                        </button>
                      </p>
                    </div>
                  )}
                  {!profileCheckLoading && activeProfileExists === true && form.intelligence_campaign_kind === 'discovery' && (
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1">✓ Active profile found — discovery is ready.</p>
                  )}
                  <p className="text-xs text-gray-500 mt-1">Establishment campaigns appear in the Profile Establishment prompt workspace; discovery campaigns appear in the Emerging/Competitive discovery workspaces.</p>
                </FormField>
                <FormField label="Focus" required className="sm:col-span-2">
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2">
                      <input type="radio" name="intelligence_focus" value="emerging"
                        checked={form.intelligence_focus === 'emerging'}
                        onChange={(e) => handleChange('intelligence_focus', e.target.value)} />
                      <span className="text-sm">Emerging — discover low-visibility, hard-to-find businesses</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="intelligence_focus" value="competitive"
                        checked={form.intelligence_focus === 'competitive'}
                        onChange={(e) => handleChange('intelligence_focus', e.target.value)} />
                      <span className="text-sm">Competitive — analyze established competitors</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="intelligence_focus" value="gold_standards"
                        checked={form.intelligence_focus === 'gold_standards'}
                        onChange={(e) => handleChange('intelligence_focus', e.target.value)} />
                      <span className="text-sm">Gold Standards — establish/discover category-platform benchmark profiles</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="intelligence_focus" value="bronze_standards"
                        checked={form.intelligence_focus === 'bronze_standards'}
                        onChange={(e) => handleChange('intelligence_focus', e.target.value)} />
                      <span className="text-sm">Bronze Standards — map discovery blind spots (reason-catalog scans)</span>
                    </label>
                  </div>
                </FormField>
              </>
            )}
            {/* Business Name — full width, own row. Only business-scope
                campaigns target a specific business; hidden for
                category/city/intelligence/enrichment scopes. */}
            {form.scope === 'business' && (
            <FormField label="Business Name" required className="sm:col-span-2">
              <input type="text" required value={form.business_name} onChange={(e) => handleChange('business_name', e.target.value)}
                className={inputClass} />
            </FormField>
            )}
            {/* NAP — the business's canonical Name/Address/Phone, grouped so
                it reads as one unit. Address Line 1 is the smart-paste
                target; City/State reuse the market dropdowns (the business's
                location IS the campaign market) and mirror onto
                address_city/address_state — see handleAddressLine1Paste /
                handleCityChange / the state onChange in geoCityStateFields. */}
            {form.scope === 'business' && (
            <>
            <FormField label="Address Line 1" className="sm:col-span-2">
              <input type="text" value={form.address_line1}
                onChange={(e) => handleChange('address_line1', e.target.value)}
                onPaste={handleAddressLine1Paste}
                placeholder="123 Main St  —  paste a full address to auto-split into city/state/zip"
                className={inputClass} />
            </FormField>
            <FormField label="Address Line 2" className="sm:col-span-2">
              <input type="text" value={form.address_line2} onChange={(e) => handleChange('address_line2', e.target.value)}
                placeholder="Suite 200 (optional)"
                className={inputClass} />
            </FormField>
            {!nationalScopeChecked && geoCityStateFields}
            <FormField label="ZIP / Postal Code">
              <input type="text" value={form.address_zip} onChange={(e) => handleChange('address_zip', e.target.value)}
                placeholder="78701"
                className={inputClass} />
            </FormField>
            <FormField label="Country">
              <input type="text" value={form.address_country} onChange={(e) => handleChange('address_country', e.target.value)}
                placeholder="US"
                maxLength={2}
                className={inputClass} />
            </FormField>
            <FormField label="Primary Phone">
              <input type="tel" value={form.phone} onChange={(e) => handleChange('phone', e.target.value)}
                placeholder="+1 555-0100"
                className={inputClass} />
            </FormField>
            <FormField label="WhatsApp">
              <input type="tel" value={form.whatsapp_number} onChange={(e) => handleChange('whatsapp_number', e.target.value)}
                placeholder="+1 555-0100"
                className={inputClass} />
            </FormField>
            </>
            )}
            {/* Platform (intelligence) — half width, pairs with Category below */}
            {form.scope === 'intelligence' && form.intelligence_focus === 'gold_standards' && (
              <FormField label="Platform" required>
                <select value={form.intelligence_platform}
                  onChange={(e) => handleChange('intelligence_platform', e.target.value)}
                  className={inputClass}>
                  <option value="">— Select Platform —</option>
                  <option value="all">All Platforms</option>
                  <option value="google">Google</option>
                  <option value="yelp">Yelp</option>
                  <option value="facebook">Facebook</option>
                  <option value="bbb">BBB</option>
                  <option value="apple_maps">Apple Maps</option>
                  <option value="bing">Bing</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  The platform this gold-standard scan focuses on. &quot;All Platforms&quot; evaluates candidates across every major platform.
                  Leave City + State blank for the <strong>nationwide</strong> bar (the default), or set them for a
                  <strong> market-scoped</strong> gold standard — the profile resolves city → state → nationwide.
                </p>
              </FormField>
            )}
            {form.scope === 'intelligence' && (form.intelligence_focus === 'emerging' || form.intelligence_focus === 'competitive' || form.intelligence_focus === 'bronze_standards') && (
              <FormField label="Platform (optional)">
                <select value={form.intelligence_platform}
                  onChange={(e) => handleChange('intelligence_platform', e.target.value)}
                  className={inputClass}>
                  <option value="">All Platforms (default)</option>
                  <option value="google">Google</option>
                  <option value="yelp">Yelp</option>
                  <option value="facebook">Facebook</option>
                  <option value="bbb">BBB</option>
                  <option value="apple_maps">Apple Maps</option>
                  <option value="bing">Bing</option>
                </select>
                {form.intelligence_focus === 'bronze_standards' ? (
                  <p className="text-xs text-gray-500 mt-1">
                    Anchor platform-bound reasons to a specific platform (absent-from-X, unclaimed-profile).
                    &quot;All Platforms&quot; (default) qualifies platform-anchored reasons across every major platform.
                    Bronze establishment defaults to nationwide (blank City + State); set them for a market-scoped bronze profile. Bronze discovery scans a specific market — set City + State below.
                  </p>
                ) : (
                  <p className="text-xs text-gray-500 mt-1">
                    Point the discovery scan at a specific platform to rate candidates against that platform&apos;s gold standard.
                    &quot;All Platforms&quot; (default) runs a broad cross-platform scan — efficient for general discovery.
                    Selecting a specific platform narrows the gold-standard benchmark to that platform, which can uncover
                    platform-specific gaps and opportunities a broad scan would miss.
                  </p>
                )}
              </FormField>
            )}
            {/* Primary + Secondary Categories (Migration 271) — uses the same
                DirectoryCategorySelectorAdapter as the seed create/edit and
                directory options pages: dropdown + search for the primary,
                chip-based add/remove for secondary (max 9). The adapter's
                onPrimaryChange returns the category name string; the campaign
                form stores it directly in form.category. */}
            <FormField label="Categories" className="sm:col-span-2">
              {form.campaign_category === 'directory_enrichment' && form.scope === 'city' ? (
                // Location enrichment campaigns target a city, not a category —
                // the required `category` column carries the '__location__'
                // sentinel and is not operator-editable.
                <div className="px-3 py-2 rounded-lg bg-gray-50 dark:bg-neutral-800/50 border border-dashed border-gray-200 dark:border-neutral-700 text-xs text-gray-500 dark:text-gray-500">
                  Location enrichment targets <span className="font-mono">__location__</span> (city + state only) — no category needed.
                </div>
              ) : (
                <DirectoryCategorySelectorAdapter
                  primary={form.category}
                  secondary={form.secondary_categories}
                  onPrimaryChange={(v) => handleChange('category', v)}
                  onSecondaryChange={(v) => handleChange('secondary_categories', v)}
                />
              )}
              {form.scope === 'business' && !form.category && (
                <p className="text-xs text-gray-500 mt-1">Optional for business-scope campaigns. Leave blank if the category is unknown — run the &ldquo;Business Category Identification&rdquo; seek prompt to identify it.</p>
              )}
            </FormField>
            {/* Market Scope — national lane (emerging/competitive, both kinds).
                Checking this writes the '__all__' sentinel into city + state.
                Establishment: the import seam maps it to the national profile
                slot (reference_city NULL) and the prompt renders the national
                establishment template. Discovery: the campaign sweeps all US
                markets against the national profile — no ZIP/radius scoping,
                each candidate carries its own market. Unchecking restores
                city/state entry. */}
            {/* Market Scope — one National checkbox across all intelligence
                focuses (bronze discovery excluded: stage-2 is city-mandatory).
                For gold/bronze establishment the box renders checked while geo
                is blank — blank already means national there, so the checkbox
                is a declaration, not a different state. */}
            {showNationalScope && (
              <FormField label="Market Scope" className="sm:col-span-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={nationalScopeChecked}
                    onChange={(e) => {
                      setNationalDeclined(!e.target.checked);
                      setForm((prev) => e.target.checked
                        ? { ...prev, city: '__all__', state: '__all__' }
                        : { ...prev, city: '', state: '' });
                    }}
                  />
                  <span className="text-sm">
                    {nationalScopeLabel}
                  </span>
                </label>
                <p className="text-xs text-gray-500 mt-1">
                  {isEnrichment
                    ? (form.scope === 'category'
                      ? <>Checked writes the <span className="font-mono">__all__</span> market sentinel — the run
                        produces the national category packet (<span className="font-mono">__all__</span>/
                        <span className="font-mono">__all__</span>), the page every market page falls back to.
                        Uncheck and pick a city + state for a market-scoped category enrichment instead.</>
                      : <>Checked writes <span className="font-mono">__all__</span> for city + state — the run
                        produces the national location narrative composing platform-wide coverage.</>)
                    : standardsFocus
                    ? <>Standards profiles are nationwide by default — one profile resolves as the fallback for
                      every market. Uncheck and fill City + State to produce a market-scoped profile instead
                      (it resolves first for that market; nationwide remains the fallback).</>
                    : form.intelligence_campaign_kind === 'establishment'
                      ? <>A national establishment produces the city-agnostic profile every market falls back to when no
                        local establishment exists (synonyms, subcategories, taxonomy, evidence rules, national signal
                        weights). Run a city establishment per market for the local delta — corridors, ZIP catchments,
                        supplier lists, local signal weights.</>
                      : <>A national discovery sweeps all US markets using the national profile — each candidate is
                        classified by its own city + state. Run a market-scoped discovery when you want to concentrate
                        on a single city.</>}
                </p>
              </FormField>
            )}
            {/* City | State — family pair, the market selector on aggregate
                lanes. Hidden while the National scope checkbox is checked
                (national means no market — showing it would surface the raw
                '__all__' sentinel as a field value). Business scope renders
                the same pair inside the NAP cluster by Business Name. */}
            {form.scope !== 'business' && !nationalScopeChecked && geoCityStateFields}
            {/* ZIP Codes | Search Radius — intelligence emerging/competitive.
                Hidden for national ('__all__') campaigns — a nationwide sweep
                has no ZIP or radius constraint. */}
            {form.scope === 'intelligence' && (form.intelligence_focus === 'emerging' || form.intelligence_focus === 'competitive') && form.city.trim().toLowerCase() !== '__all__' && (
              <FormField label="ZIP Codes (optional)">
                <input type="text" value={form.intelligence_zip_codes}
                  onChange={(e) => handleChange('intelligence_zip_codes', e.target.value)}
                  placeholder="e.g. 46268, 46214 (comma-separated)"
                  className={inputClass} />
                <p className="text-xs text-gray-500 mt-1">Restrict discovery to specific ZIP codes. Leave empty to use city-wide search.</p>
              </FormField>
            )}
            {form.scope === 'intelligence' && (form.intelligence_focus === 'emerging' || form.intelligence_focus === 'competitive') && form.city.trim().toLowerCase() !== '__all__' && (
              <FormField label="Search Radius (miles, optional)">
                <input type="number" min="0" step="1" value={form.intelligence_search_radius_miles}
                  onChange={(e) => handleChange('intelligence_search_radius_miles', e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="e.g. 15"
                  className={inputClass} />
                <p className="text-xs text-gray-500 mt-1">Radius around the city center for discovery. Leave empty for city-wide.</p>
              </FormField>
            )}
            {/* Origin Country | Origin Region */}
            <FormField label="Origin Country">
              <SuggestiveSelect value={form.business_origin_country} onChange={(v) => handleChange('business_origin_country', v)}
                options={vocab.originCountries} emptyLabel="-- None --" newLabel="+ New country..."
                newInputPlaceholder="e.g. Gambia, Nigeria, India" className={inputClass} />
              <p className="text-xs text-gray-500 mt-1">Heritage country of origin for diaspora niches (e.g. African Grocery Store). Feeds deliverable prompts + niche overrides. Leave blank for non-diaspora categories.</p>
            </FormField>
            <FormField label="Origin Region">
              <SuggestiveSelect value={form.business_origin_region} onChange={(v) => handleChange('business_origin_region', v)}
                options={vocab.originRegions} emptyLabel="-- None --" newLabel="+ New region..."
                newInputPlaceholder="e.g. West Africa, South Asia" className={inputClass} />
              <p className="text-xs text-gray-500 mt-1">Broader region when a single country is too narrow (e.g. West Africa spans Gambia, Senegal, Nigeria).</p>
            </FormField>
            <FormField label="Tone">
              <SuggestiveSelect value={form.tone} onChange={(v) => handleChange('tone', v)}
                options={vocab.tones} emptyLabel="-- Select tone --" newLabel="+ New tone..."
                newInputPlaceholder="Enter new tone" className={inputClass} />
            </FormField>
            <FormField label="Neighborhood">
              <SuggestiveSelect value={form.neighborhood} onChange={(v) => handleChange('neighborhood', v)}
                options={vocab.neighborhoods} emptyLabel="-- Select neighborhood --" newLabel="+ New neighborhood..."
                newInputPlaceholder="Enter new neighborhood" className={inputClass} />
            </FormField>
            <FormField label="Display ID">
              <input type="text" value={form.display_id} onChange={(e) => handleChange('display_id', e.target.value)}
                className={inputClass} />
            </FormField>
            <FormField label="Assigned To">
              <PlatformUserSelect value={form.assigned_to} onChange={(v) => handleChange('assigned_to', v)}
                emptyLabel="-- Unassigned --" className={inputClass} />
            </FormField>
          </FormSection>

          {/* Classification / Contact & GBP Audit / Pricing & Stage are
              business-engagement fields — retainer, contact channels, GBP
              audit, pricing, stage. Meaningless on aggregate lanes
              (category/city/intelligence/PG), so they only render for
              business-scope campaigns. */}
          {form.scope === 'business' && (
          <>
          <FormSection title="Classification">
            <FormField label="Retainer">
              <select value={form.retainer} onChange={(e) => handleChange('retainer', e.target.value as 'Fast' | 'Medium' | 'Slow' | '')}
                className={inputClass}>
                <option value="">—</option>
                {RETAINER_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </FormField>
            <FormField label="Attributes" className="sm:col-span-2">
              <div className="grid grid-cols-2 gap-2">
                {CAMPAIGN_ATTRIBUTE_OPTIONS.map((attr) => (
                  <label key={attr} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.attributes.includes(attr)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...form.attributes, attr]
                          : form.attributes.filter((a) => a !== attr);
                        handleChange('attributes', next);
                      }}
                    />
                    <span className="text-sm text-gray-700 dark:text-gray-300">{attr}</span>
                  </label>
                ))}
              </div>
            </FormField>
          </FormSection>

          {/* Contact & Audit Info */}
          <FormSection title="Contact & GBP Audit">
            <FormField label="Email">
              <input type="email" value={form.email} onChange={(e) => handleChange('email', e.target.value)}
                placeholder="owner@business.com"
                className={inputClass} />
            </FormField>
            <FormField label="Website URL">
              <input type="url" value={form.website_url} onChange={(e) => handleChange('website_url', e.target.value)}
                placeholder="https://business.com"
                className={inputClass} />
            </FormField>
            <FormField label="Has Website">
              <select value={form.has_website} onChange={(e) => handleChange('has_website', e.target.value)}
                className={inputClass}>
                <option value="">Unknown</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
                <option value="none">None</option>
                <option value="wix">Wix</option>
                <option value="squarespace">Squarespace</option>
                <option value="wordpress">WordPress</option>
                <option value="shopify">Shopify</option>
                <option value="godaddy">GoDaddy</option>
                <option value="custom">Custom / Self-hosted</option>
                <option value="other">Other</option>
              </select>
            </FormField>
            <FormField label="Additional Phones" className="sm:col-span-2">
              <div className="space-y-2">
                {form.phones.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_2fr_auto] gap-2 items-center">
                    <input type="text" value={p.label} placeholder="Label (e.g. Mobile, Landline)"
                      onChange={(e) => {
                        const next = [...form.phones];
                        next[idx] = { ...p, label: e.target.value };
                        handleChange('phones', next);
                      }}
                      className={inputClass} />
                    <input type="tel" value={p.number} placeholder="+1 555-0100"
                      onChange={(e) => {
                        const next = [...form.phones];
                        next[idx] = { ...p, number: e.target.value };
                        handleChange('phones', next);
                      }}
                      className={inputClass} />
                    <button type="button" onClick={() => handleChange('phones', form.phones.filter((_, i) => i !== idx))}
                      className="px-2 text-sm text-red-600 hover:text-red-700 dark:text-red-400">Remove</button>
                  </div>
                ))}
                <button type="button"
                  onClick={() => handleChange('phones', [...form.phones, { label: '', number: '' }])}
                  className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">+ Add phone number</button>
              </div>
            </FormField>
            <FormField label="Social Profiles" className="sm:col-span-2">
              <div className="space-y-2">
                {form.social_profiles.map((sp, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_2fr_auto] gap-2 items-center">
                    <input type="text" value={sp.platform} placeholder="Platform (e.g. Instagram)"
                      onChange={(e) => {
                        const next = [...form.social_profiles];
                        next[idx] = { ...sp, platform: e.target.value };
                        handleChange('social_profiles', next);
                      }}
                      className={inputClass} />
                    <input type="url" value={sp.url} placeholder="Full profile URL (e.g. https://instagram.com/business)"
                      onChange={(e) => {
                        const next = [...form.social_profiles];
                        next[idx] = { ...sp, url: e.target.value };
                        handleChange('social_profiles', next);
                      }}
                      className={inputClass} />
                    <button type="button" onClick={() => handleChange('social_profiles', form.social_profiles.filter((_, i) => i !== idx))}
                      className="px-2 text-sm text-red-600 hover:text-red-700 dark:text-red-400">Remove</button>
                  </div>
                ))}
                <button type="button"
                  onClick={() => handleChange('social_profiles', [...form.social_profiles, { platform: '', url: '' }])}
                  className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">+ Add social profile</button>
              </div>
            </FormField>
            <FormField label="Business Owner Names" className="sm:col-span-2">
              <div className="space-y-2">
                <p className="text-xs text-gray-500 dark:text-gray-500">Owners discovered during manual profile audit verification (one per row).</p>
                {form.owner_names.map((name, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input type="text" value={name} placeholder="Owner full name (e.g. Jane Smith)"
                      onChange={(e) => {
                        const next = [...form.owner_names];
                        next[idx] = e.target.value;
                        handleChange('owner_names', next);
                      }}
                      className={`${inputClass} flex-1`} />
                    <button type="button" onClick={() => handleChange('owner_names', form.owner_names.filter((_, i) => i !== idx))}
                      className="px-2 text-red-600 hover:text-red-700 dark:text-red-400">Remove</button>
                  </div>
                ))}
                <button type="button"
                  onClick={() => handleChange('owner_names', [...form.owner_names, ''])}
                  className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">+ Add owner name</button>
              </div>
            </FormField>
            <FormField label="Business Hours" className="sm:col-span-2">
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                <p className="text-xs text-gray-500 dark:text-gray-500 mb-3">
                  Verified on the call or pasted from Google. Carries onto the seed listing
                  when you add this business to the directory.
                </p>
                <BusinessHoursEditor
                  compact
                  hours={parseHours(form.business_hours)}
                  timezone={
                    form.business_hours?.timezone ||
                    inferTimezoneFromState(form.address_state) ||
                    'America/New_York'
                  }
                  onHoursChange={(hours) =>
                    handleChange('business_hours', {
                      ...hours,
                      timezone:
                        form.business_hours?.timezone ||
                        inferTimezoneFromState(form.address_state) ||
                        'America/New_York',
                    })
                  }
                  onTimezoneChange={(tz) =>
                    handleChange('business_hours', { ...parseHours(form.business_hours), timezone: tz })
                  }
                />
              </div>
            </FormField>
            <FormField label="Directory Profiles" className="sm:col-span-2">
              <div className="space-y-3">
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Per-platform business directory profile status discovered during citation audits.
                  The Google row auto-syncs GBP Claimed and Unaddressed Reviews above.
                </p>
                {form.directory_profiles.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-gray-500 dark:text-gray-500">
                          <th className="pb-1 pr-2 font-medium">Platform</th>
                          <th className="pb-1 pr-2 font-medium">Profile URL</th>
                          <th className="pb-1 pr-2 font-medium">Claimed</th>
                          <th className="pb-1 pr-2 font-medium">Stars</th>
                          <th className="pb-1 pr-2 font-medium">Reviews</th>
                          <th className="pb-1 pr-2 font-medium">Category</th>
                          <th className="pb-1"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {form.directory_profiles.map((dp, idx) => (
                          <tr key={idx} className="border-b border-gray-100 dark:border-gray-800">
                            <td className="py-1 pr-2">
                              <select value={dp.platform}
                                onChange={(e) => {
                                  const next = [...form.directory_profiles];
                                  next[idx] = { ...dp, platform: e.target.value };
                                  handleChange('directory_profiles', next);
                                }}
                                className={inputClass}>
                                <option value="">—</option>
                                {DIRECTORY_PLATFORMS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                              </select>
                            </td>
                            <td className="py-1 pr-2">
                              <input type="url" value={dp.url} placeholder="https://..."
                                onChange={(e) => {
                                  const next = [...form.directory_profiles];
                                  next[idx] = { ...dp, url: e.target.value };
                                  handleChange('directory_profiles', next);
                                }}
                                className={inputClass} />
                            </td>
                            <td className="py-1 pr-2">
                              <select value={dp.claim_status}
                                onChange={(e) => {
                                  const next = [...form.directory_profiles];
                                  next[idx] = { ...dp, claim_status: e.target.value as 'claimed' | 'unclaimed' | 'unknown' };
                                  handleChange('directory_profiles', next);
                                }}
                                className={inputClass}>
                                {CLAIM_STATUSES.map((s) => <option key={s} value={s}>{s === 'claimed' ? 'Claimed' : s === 'unclaimed' ? 'Unclaimed' : 'Unknown'}</option>)}
                              </select>
                            </td>
                            <td className="py-1 pr-2">
                              <input type="number" min={0} max={5} step={0.1} value={dp.star_rating ?? ''}
                                onChange={(e) => {
                                  const next = [...form.directory_profiles];
                                  next[idx] = { ...dp, star_rating: e.target.value === '' ? null : parseFloat(e.target.value) };
                                  handleChange('directory_profiles', next);
                                }}
                                placeholder="—"
                              //  className={`${inputClass} w-30`}
                                 />
                            </td>
                            <td className="py-1 pr-2">
                              <input type="number" min={0} value={dp.review_count ?? ''}
                                onChange={(e) => {
                                  const next = [...form.directory_profiles];
                                  next[idx] = { ...dp, review_count: e.target.value === '' ? null : parseInt(e.target.value) };
                                  handleChange('directory_profiles', next);
                                }}
                                placeholder="—"
                                className={`${inputClass} w-20`} 
                                />
                            </td>
                            <td className="py-1 pr-2">
                              <input type="text" value={dp.category ?? ''} placeholder="Platform category"
                                onChange={(e) => {
                                  const next = [...form.directory_profiles];
                                  next[idx] = { ...dp, category: e.target.value };
                                  handleChange('directory_profiles', next);
                                }}
                                className={inputClass} />
                            </td>
                            <td className="py-1">
                              <button type="button"
                                onClick={() => handleChange('directory_profiles', form.directory_profiles.filter((_, i) => i !== idx))}
                                className="text-red-600 hover:text-red-700 dark:text-red-400">Remove</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button"
                    onClick={() => handleChange('directory_profiles', [...form.directory_profiles, { platform: 'google', url: '', claim_status: 'unknown', star_rating: null, review_count: null, category: '' }])}
                    className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">+ Add Google profile</button>
                  <span className="text-gray-300 dark:text-gray-600">|</span>
                  <button type="button"
                    onClick={() => handleChange('directory_profiles', [...form.directory_profiles, { platform: 'yelp', url: '', claim_status: 'unknown', star_rating: null, review_count: null, category: '' }])}
                    className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">+ Add Yelp</button>
                  <span className="text-gray-300 dark:text-gray-600">|</span>
                  <button type="button"
                    onClick={() => handleChange('directory_profiles', [...form.directory_profiles, { platform: '', url: '', claim_status: 'unknown', star_rating: null, review_count: null, category: '' }])}
                    className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">+ Add other platform</button>
                </div>
              </div>
            </FormField>
            <FormField label="Legacy contact method (optional)" className="sm:col-span-2">
              <div className="rounded border border-gray-200 bg-gray-50 p-2 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500">
                Retained for backwards compatibility with existing filters/reports. Auto-filled from the new channels above when left blank.
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <ContactMethodChecklist value={form.contact_method} options={vocab.contactMethods}
                  onChange={(v) => handleChange('contact_method', v)} className={inputClass} />
                <input type="text" value={form.contact_info} onChange={(e) => handleChange('contact_info', e.target.value)}
                  placeholder="Legacy contact info"
                  className={inputClass} />
              </div>
            </FormField>
            <FormField label="GBP Claimed">
              <select value={form.gbp_claimed === true ? 'true' : form.gbp_claimed === false ? 'false' : ''} onChange={(e) => handleChange('gbp_claimed', e.target.value === '' ? '' : e.target.value === 'true')}
                className={inputClass}>
                <option value="">Unknown</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </FormField>
            <FormField label="Unaddressed Reviews">
              <input type="number" value={form.unaddressed_reviews} onChange={(e) => handleChange('unaddressed_reviews', e.target.value === '' ? '' : parseInt(e.target.value))}
                className={inputClass} />
            </FormField>
            <FormField label="Last Review Date">
              <input type="date" value={form.last_review_date} onChange={(e) => handleChange('last_review_date', e.target.value)}
                className={inputClass} />
            </FormField>
            <FormField label="NAP Consistent">
              <select value={form.nap_consistent === true ? 'true' : form.nap_consistent === false ? 'false' : ''} onChange={(e) => handleChange('nap_consistent', e.target.value === '' ? '' : e.target.value === 'true')}
                className={inputClass}>
                <option value="">Unknown</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </FormField>
            <FormField label="Pain Score (1-10)">
              <input type="number" min={0} max={10} value={form.pain_score} onChange={(e) => handleChange('pain_score', e.target.value === '' ? '' : parseInt(e.target.value))}
                className={inputClass} />
            </FormField>
          </FormSection>

          {/* Pricing & Stage */}
          <FormSection title="Pricing & Stage">
            <FormField label="Estimated Tier">
              <SuggestiveSelect value={form.estimated_tier} onChange={(v) => handleChange('estimated_tier', v)}
                options={vocab.estimatedTiers} emptyLabel="-- Select tier --" newLabel="+ New tier..."
                newInputPlaceholder="Enter new tier" className={inputClass} />
            </FormField>
            <FormField label="Estimated Fee (cents)">
              <input type="number" value={form.estimated_fee_cents} onChange={(e) => handleChange('estimated_fee_cents', e.target.value === '' ? '' : parseInt(e.target.value))}
                className={inputClass} />
            </FormField>
            <FormField label="Package Price (cents)">
              <input type="number" value={form.package_price_cents} onChange={(e) => handleChange('package_price_cents', e.target.value === '' ? '' : parseInt(e.target.value))}
                className={inputClass} placeholder="e.g. 49900 for $499" />
            </FormField>
            <FormField label="Service Category">
              <ServiceCategorySelect
                value={form.service_category}
                label={form.service_category_label}
                options={serviceCategories}
                onChange={(v) => handleChange('service_category', v)}
                onCreate={handleCreateServiceCategory}
                className={inputClass}
              />
            </FormField>
            <FormField label="Coupon Code">
              <input type="text" value={form.coupon_code} onChange={(e) => handleChange('coupon_code', e.target.value)}
                className={inputClass} placeholder="Optional coupon code" />
            </FormField>
            <FormField label="Subscription Tier ID">
              <input type="text" value={form.subscription_tier_id} onChange={(e) => handleChange('subscription_tier_id', e.target.value)}
                className={inputClass} placeholder="Optional tier ID for recurring billing" />
            </FormField>
            {mode === 'edit' && (
              <>
                <FormField label="Stage">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-gray-100 dark:bg-neutral-700 px-2 py-1 text-sm text-gray-700 dark:text-gray-200">
                      {STAGE_LABELS[form.stage]}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-500">
                      Read-only — change it on the campaign page's stage pipeline.
                    </span>
                  </div>
                </FormField>
                <FormField label="Amount Paid (cents)">
                  <input type="number" value={form.amount_paid_cents} onChange={(e) => handleChange('amount_paid_cents', e.target.value === '' ? '' : parseInt(e.target.value))}
                    className={inputClass} />
                </FormField>
                <FormField label="Package Delivered">
                  <input type="text" value={form.package_delivered} onChange={(e) => handleChange('package_delivered', e.target.value)}
                    className={inputClass} />
                </FormField>
                <FormField label="Retainer Status">
                  <select value={form.retainer_status} onChange={(e) => handleChange('retainer_status', e.target.value as RetainerStatus | '')}
                    className={inputClass}>
                    <option value="">—</option>
                    {RETAINER_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                  </select>
                </FormField>
                <FormField label="Retainer Amount (cents)">
                  <input type="number" value={form.retainer_amount_cents} onChange={(e) => handleChange('retainer_amount_cents', e.target.value === '' ? '' : parseInt(e.target.value))}
                    className={inputClass} />
                </FormField>
                <FormField label="Retainer Start Date">
                  <input type="date" value={form.retainer_start_date} onChange={(e) => handleChange('retainer_start_date', e.target.value)}
                    className={inputClass} />
                </FormField>
              </>
            )}
          </FormSection>
          </>
          )}

          {/* Notes */}
          <FormSection title="Notes">
            <textarea
              value={form.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              rows={4}
              className={inputClass}
              placeholder="Internal notes about this prospect..."
            />
          </FormSection>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <Link
              href="/settings/admin/marketing-ops/campaigns"
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : mode === 'create' ? 'Create Campaign' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const inputClass = 'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">{title}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
    </div>
  );
}

function FormField({ label, required, className, children }: { label: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label className="block text-xs font-medium text-gray-500 dark:text-gray-500 mb-1">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

function ServiceCategorySelect({ value, label, options, onChange, onCreate, className }: {
  value: string;
  label?: string;
  options: ServiceCategory[];
  onChange: (value: string) => void;
  onCreate: (value: string, label: string) => void;
  className?: string;
}) {
  const [isNew, setIsNew] = useState(false);
  const [newValue, setNewValue] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const NEW_ITEM = '__new__';
  const matched = options.find((o) => o.value === value);
  const allOptions = value && !isNew && !matched
    ? [...options, { value, label: label || value }]
    : options;

  const handleAdd = () => {
    const v = newValue.trim();
    const l = newLabel.trim();
    if (v && l && onCreate) {
      onCreate(v, l);
      setNewValue('');
      setNewLabel('');
      setIsNew(false);
    }
  };

  return (
    <>
      <select
        value={isNew ? NEW_ITEM : value}
        onChange={(e) => {
          const v = e.target.value;
          if (v === NEW_ITEM) {
            setIsNew(true);
            setNewValue('');
            setNewLabel('');
            onChange('');
          } else {
            setIsNew(false);
            onChange(v);
          }
        }}
        className={className}
      >
        <option value="">-- Select category --</option>
        {allOptions.map((sc) => (
          <option key={sc.value} value={sc.value}>{sc.label}</option>
        ))}
        <option value={NEW_ITEM}>+ New service category...</option>
      </select>
      {isNew && (
        <div className="mt-2 space-y-2">
          <input
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder="Category code (e.g. local_seo)"
            className={className}
            autoFocus
          />
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Display label (e.g. Local SEO Package)"
            className={className}
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={!newValue.trim() || !newLabel.trim()}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            Add service category
          </button>
        </div>
      )}
    </>
  );
}

function ContactMethodChecklist({ value, options, onChange, className }: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  className?: string;
}) {
  const [adding, setAdding] = useState(false);
  const [newMethod, setNewMethod] = useState('');

  const selected = value ? value.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const allOptions = [...new Set([...options, ...selected])].sort((a, b) => a.localeCompare(b));

  const toggle = (method: string, checked: boolean) => {
    const next = checked ? [...selected, method] : selected.filter((m) => m !== method);
    onChange([...new Set(next)].join(', '));
  };

  const addNew = () => {
    const m = newMethod.trim();
    if (m && !selected.includes(m)) {
      onChange([...selected, m].join(', '));
    }
    setNewMethod('');
    setAdding(false);
  };

  return (
    <div className="space-y-2">
      {allOptions.length === 0 && !adding && (
        <p className="text-xs text-gray-500 dark:text-gray-500">No contact methods yet. Add one below.</p>
      )}
      {allOptions.map((m) => (
        <label key={m} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={selected.includes(m)}
            onChange={(e) => toggle(m, e.target.checked)}
          />
          <span className="text-sm text-gray-700 dark:text-gray-300">{m}</span>
        </label>
      ))}
      {adding ? (
        <div className="flex items-center gap-2">
          <input
            type="text"
            autoFocus
            value={newMethod}
            onChange={(e) => setNewMethod(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNew(); } }}
            placeholder="Enter new method"
            className={className}
          />
          <button type="button" onClick={addNew}
            className="px-3 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
            Add
          </button>
          <button type="button" onClick={() => { setAdding(false); setNewMethod(''); }}
            className="px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700">
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)}
          className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline">
          + Add new method...
        </button>
      )}
    </div>
  );
}
