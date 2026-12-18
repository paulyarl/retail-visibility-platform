import { getCapabilityTypeForFeature, AllCapabilitiesState } from '@/services/CapabilityResolutionService';
import { FEATURE_DISPLAY_NAMES, TIER_FEATURES, getTierFeatures as getTierFeaturesRaw } from '@/lib/tiers/tier-features';

const EXTRA_FEATURES_BY_CAPABILITY: Record<string, string[]> = {
  commerce_types: ['commerce_full_payment', 'commerce_deposit_only'],
  featured_options: ['featured_store_selection', 'featured_new_arrival', 'featured_seasonal', 'featured_sale', 'featured_staff_pick', 'featured_clearance', 'featured_featured', 'featured_bestseller', 'featured_trending', 'featured_recommended', 'featured_random_featured', 'featured_expiry_monitor'],
  directory_promotion: ['directory_promotion_level_basic', 'directory_promotion_level_premium', 'directory_promotion_level_featured'],
};

// Public comparison columns are the published merchant ladder only.
// Demoted legacy tiers (presence/commitment/ecommerce) and unpublished org
// tiers (organization/enterprise) stay off the public matrix — tenant mode
// appends the tenant's own tier so a legacy subscriber still sees a column.
export const PUBLISHED_COMPARISON_TIERS = ['directory_presence', 'discovery', 'storefront', 'deposits', 'omnichannel', 'professional'];
export const COMPARISON_TIERS = [...PUBLISHED_COMPARISON_TIERS, 'presence', 'commitment', 'ecommerce', 'organization', 'enterprise'];

export const CAPABILITY_GROUPS = [
  'Clover & Inventory',
  'Google Visibility',
  'Platform Presence',
  'Commerce & Conversion',
  'Management & Growth',
] as const;

export type CapabilityGroup = typeof CAPABILITY_GROUPS[number];

export const CAPABILITY_META: Array<{ key: string; label: string; flexibleKeys: string[]; group: CapabilityGroup }> = [
  { key: 'commerce_types', label: 'Commerce', flexibleKeys: ['commerce_flexible'], group: 'Commerce & Conversion' },
  { key: 'payment_gateway_options', label: 'Payment Gateways', flexibleKeys: ['payment_gateway_flexible'], group: 'Commerce & Conversion' },
  { key: 'storefront_types', label: 'Storefront Types', flexibleKeys: ['storefront_flexible'], group: 'Platform Presence' },
  { key: 'storefront_options', label: 'Storefront Options', flexibleKeys: ['storefront_opt_flexible'], group: 'Platform Presence' },
  { key: 'storefront_domains', label: 'Storefront Domains', flexibleKeys: ['storefront_domains_flexible'], group: 'Platform Presence' },
  { key: 'storefront_qr', label: 'QR Codes', flexibleKeys: ['storefront_qr_flexible'], group: 'Platform Presence' },
  { key: 'storefront_gallery', label: 'Image Gallery', flexibleKeys: ['storefront_gallery_flexible'], group: 'Platform Presence' },
  { key: 'storefront_hours', label: 'Business Hours', flexibleKeys: ['storefront_hours_flexible'], group: 'Platform Presence' },
  { key: 'storefront_layouts', label: 'Storefront Layouts', flexibleKeys: ['storefront_layouts_flexible'], group: 'Platform Presence' },
  { key: 'storefront_maps', label: 'Storefront Maps', flexibleKeys: ['storefront_maps_flexible'], group: 'Platform Presence' },
  { key: 'fulfillment_options', label: 'Fulfillment', flexibleKeys: ['fulfillment_flexible'], group: 'Commerce & Conversion' },
  { key: 'barcode_scan_options', label: 'Barcode Scan', flexibleKeys: ['barcode_flexible'], group: 'Clover & Inventory' },
  { key: 'product_types', label: 'Product Types', flexibleKeys: ['product_types_flexible'], group: 'Clover & Inventory' },
  { key: 'product_options', label: 'Product Options', flexibleKeys: ['product_options_flexible', 'product_flexible'], group: 'Clover & Inventory' },
  { key: 'featured_options', label: 'Featured', flexibleKeys: ['featured_flexible'], group: 'Management & Growth' },
  { key: 'integration_options', label: 'Integrations', flexibleKeys: ['integration_flexible'], group: 'Management & Growth' },
  { key: 'quickstart_options', label: 'Quick Start', flexibleKeys: ['quickstart_flexible'], group: 'Management & Growth' },
  { key: 'chatbot_options', label: 'Chatbot', flexibleKeys: ['chatbot_flexible'], group: 'Management & Growth' },
  { key: 'crm_options', label: 'CRM', flexibleKeys: ['crm_flexible'], group: 'Management & Growth' },
  { key: 'faq_options', label: 'FAQ', flexibleKeys: ['faq_flexible'], group: 'Management & Growth' },
  { key: 'directory_entry_options', label: 'Directory Entry', flexibleKeys: ['directory_entry_flexible'], group: 'Google Visibility' },
  { key: 'social_commerce_options', label: 'Social Commerce', flexibleKeys: ['social_commerce_flexible'], group: 'Management & Growth' },
  { key: 'directory_promotion', label: 'Directory Promotion', flexibleKeys: ['directory_promotion_flexible'], group: 'Google Visibility' },
  { key: 'wholesale_matching', label: 'Wholesale Matching', flexibleKeys: ['wholesale_matching_flexible'], group: 'Commerce & Conversion' },
  { key: 'organization_options', label: 'Organization', flexibleKeys: ['org_flexible'], group: 'Management & Growth' },
  { key: 'platform_services', label: 'Platform Services', flexibleKeys: [], group: 'Management & Growth' },
  { key: 'funnel_options', label: 'Sales Funnels', flexibleKeys: ['funnel_options_flexible'], group: 'Commerce & Conversion' },
  { key: 'coupon_options', label: 'Coupons', flexibleKeys: ['coupon_flexible'], group: 'Commerce & Conversion' },
];

export interface ResolvedCapSummary {
  key: string;
  label: string;
  enabled: boolean;
  flexible: boolean;
  detail: string;
}

export function summarizeResolvedCapabilities(caps: AllCapabilitiesState): ResolvedCapSummary[] {
  const c = caps.commerce;
  const pg = caps.paymentGateway;
  const sf = caps.storefront;
  const so = caps.storefrontOptions;
  const sqr = caps.storefrontQr;
  const sg = caps.storefrontGallery;
  const sh = caps.storefrontHours;
  const sl = caps.storefrontLayouts;
  const sm = caps.storefrontMaps;
  const fl = caps.fulfillment;
  const bc = caps.barcodeScan;
  const pt = caps.productType;
  const po = caps.productOptions;
  const fo = caps.featuredOptions;
  const io = caps.integrationOptions;
  const qo = caps.quickstartOptions;
  const cb = caps.chatbotOptions;
  const crm = caps.crmOptions;
  const faq = caps.faqOptions;
  const de = caps.directoryEntryOptions;
  const scc = caps.socialCommerceOptions;
  const dp = caps.directoryPromotion;
  const wm = caps.wholesaleMatching;
  const org = caps.orgOptions;
  const ps = caps.platformServices;
  const fn = caps.funnel;
  const coupon = caps.couponOptions;

  return [
    { key: 'commerce_types', label: 'Commerce', enabled: c.enabled, flexible: c.isFlexible, detail: c.effectivePaymentType !== 'none' ? `Payments: ${c.effectivePaymentType}` : 'Disabled' },
    { key: 'payment_gateway_options', label: 'Payment Gateways', enabled: pg.enabled, flexible: pg.isFlexible, detail: (pg.effectiveGateways ?? []).length > 0 ? pg.effectiveGateways.join(', ') : 'None connected' },
    { key: 'storefront_types', label: 'Storefront Types', enabled: sf.type !== 'none' && (sf.allowedTypes ?? []).length > 0, flexible: sf.isFlexible, detail: sf.effectiveType !== 'none' ? `Type: ${sf.effectiveType}` : 'Not configured' },
    { key: 'storefront_options', label: 'Storefront Options', enabled: so.enabled, flexible: so.isFlexible, detail: so.enabled ? (so.isFlexible ? 'All options unlocked' : 'Customizable') : 'Default' },
    { key: 'storefront_qr', label: 'QR Codes', enabled: sqr.enabled, flexible: sqr.isFlexible, detail: sqr.enabled ? (sqr.qrStyledEnabled ? 'Styled QR enabled' : sqr.qrClassicEnabled ? 'Classic QR' : 'Available') : 'Not available' },
    { key: 'storefront_gallery', label: 'Image Gallery', enabled: sg.enabled, flexible: sg.isFlexible, detail: sg.enabled ? (sg.canUseMagazineGallery ? 'Magazine gallery' : sg.canUseGallery ? 'Image gallery' : 'Available') : 'Not available' },
    { key: 'storefront_hours', label: 'Business Hours', enabled: sh.enabled, flexible: sh.isFlexible, detail: sh.enabled ? (sh.canShowHoursDisplay ? 'Hours display' : 'Available') : 'Not available' },
    { key: 'storefront_layouts', label: 'Storefront Layouts', enabled: sl.enabled, flexible: sl.isFlexible, detail: sl.enabled ? (sl.effectiveLayout ? `Layout: ${sl.effectiveLayout}` : 'Available') : 'Not available' },
    { key: 'storefront_maps', label: 'Storefront Maps', enabled: sm.enabled, flexible: sm.isFlexible, detail: sm.enabled ? (sm.canUseInteractiveMaps ? 'Interactive maps' : sm.canShowMapDisplay ? 'Map display' : 'Available') : 'Not available' },
    { key: 'fulfillment_options', label: 'Fulfillment', enabled: fl.enabled, flexible: fl.isFlexible, detail: fl.effectiveShowsPickup || fl.effectiveShowsDelivery || fl.effectiveShowsShipping ? [fl.effectiveShowsPickup && 'Pickup', fl.effectiveShowsDelivery && 'Delivery', fl.effectiveShowsShipping && 'Shipping'].filter(Boolean).join(', ') : 'Not configured' },
    { key: 'barcode_scan_options', label: 'Barcode Scan', enabled: bc.enabled, flexible: bc.isFlexible, detail: (bc.effectiveModes ?? []).length > 0 ? `Modes: ${bc.effectiveModes.join(', ')}` : 'Not available' },
    { key: 'product_types', label: 'Product Types', enabled: pt.enabled, flexible: pt.isFlexible, detail: (pt.effectiveTypes ?? []).length > 0 ? pt.effectiveTypes.join(', ') : 'Standard' },
    { key: 'product_options', label: 'Product Options', enabled: po.enabled, flexible: po.isFlexible, detail: po.enabled ? [po.effectiveShowsVariants && 'Variants', po.effectiveShowsGallery && 'Gallery', po.effectiveShowsVideo && 'Video', po.effectiveShowsSupplierCatalog && 'Supplier Catalog'].filter(Boolean).join(', ') || 'Basic' : 'Not available' },
    { key: 'featured_options', label: 'Featured', enabled: fo.enabled, flexible: fo.isFlexible, detail: (fo.effectiveTypes ?? []).length > 0 ? fo.effectiveTypes.join(', ') : 'Not available' },
    { key: 'integration_options', label: 'Integrations', enabled: io.enabled, flexible: io.isFlexible, detail: (io.effectiveTypes ?? []).length > 0 ? io.effectiveTypes.join(', ') : (io.allowedTypes ?? []).length > 0 ? `${io.allowedTypes.join(', ')} (merchant off)` : 'Not configured' },
    { key: 'quickstart_options', label: 'Quick Start', enabled: qo.enabled, flexible: qo.isFlexible, detail: qo.enabled ? 'Active' : 'Not available' },
    { key: 'chatbot_options', label: 'Chatbot', enabled: cb.enabled, flexible: cb.isFlexible, detail: cb.enabled ? [cb.staticEnabled && 'Static', cb.dynamicEnabled && 'Dynamic', cb.skillsEnabled && 'Skills', cb.kbEnabled && 'KB', cb.widgetEnabled && 'Widget'].filter(Boolean).join(', ') || 'AI Assistant' : 'Not available' },
    { key: 'crm_options', label: 'CRM', enabled: crm.enabled, flexible: crm.isFlexible, detail: crm.enabled ? 'Support Hub' : 'Not available' },
    { key: 'faq_options', label: 'FAQ', enabled: faq.enabled, flexible: faq.isFlexible, detail: faq.enabled ? [faq.storefrontEnabled && 'Storefront', faq.productEnabled && 'Product', faq.templatesEnabled && 'Templates'].filter(Boolean).join(', ') || 'Basic' : 'Not available' },
    { key: 'directory_entry_options', label: 'Directory Entry', enabled: de.enabled, flexible: de.isFlexible, detail: de.enabled ? `${de.effectiveLayout ?? 'classic'} layout` : 'Not available' },
    { key: 'social_commerce_options', label: 'Social Commerce', enabled: scc.enabled, flexible: scc.isFlexible, detail: scc.enabled ? [scc.metaEnabled && 'Meta', scc.tiktokEnabled && 'TikTok', scc.canUseShareButtons && 'Share'].filter(Boolean).join(', ') || 'Available' : 'Not available' },
    { key: 'directory_promotion', label: 'Directory Promotion', enabled: dp.enabled, flexible: dp.isFlexible, detail: dp.enabled ? (dp.allowedTiers ?? []).join(', ') : 'Not available' },
    { key: 'wholesale_matching', label: 'Wholesale Matching', enabled: wm.enabled, flexible: wm.isFlexible, detail: wm.enabled ? `Tier: ${wm.tier}` : 'Not available' },
    { key: 'organization_options', label: 'Organization', enabled: org.enabled, flexible: org.isFlexible, detail: org.enabled ? (org.allowedTabs ?? []).join(', ') : 'Not available' },
    { key: 'platform_services', label: 'Platform Services', enabled: ps.enabled, flexible: ps.isFlexible, detail: ps.enabled ? ((ps.allowedServices ?? []).length > 0 ? ps.allowedServices.join(', ') : 'Available') : 'Not available' },
    { key: 'funnel_options', label: 'Sales Funnels', enabled: fn.enabled, flexible: fn.isFlexible, detail: fn.enabled ? (fn.allowedSteps ?? []).join(', ') : 'Not available' },
    { key: 'coupon_options', label: 'Coupons', enabled: coupon.enabled, flexible: coupon.isFlexible, detail: coupon.enabled ? (coupon.allowedDiscountTypes ?? []).join(', ') : 'Not available' },
  ];
}

export function isGateKey(featureKey: string): boolean {
  return featureKey.endsWith('_enabled') || featureKey.endsWith('_disabled');
}

const ALL_FLEXIBLE_KEYS = new Set<string>(
  CAPABILITY_META.flatMap(m => m.flexibleKeys)
);

export function isFlexibleKey(featureKey: string): boolean {
  return ALL_FLEXIBLE_KEYS.has(featureKey);
}

const ALL_FEATURES_BY_CAPABILITY: Record<string, string[]> = (() => {
  const map: Record<string, Set<string>> = {};
  Object.keys(TIER_FEATURES).forEach(tier => {
    getTierFeaturesRaw(tier).forEach(f => {
      if (isGateKey(f) || isFlexibleKey(f)) return;
      const capKey = getCapabilityTypeForFeature(f);
      if (!capKey) return;
      if (!map[capKey]) map[capKey] = new Set();
      map[capKey].add(f);
    });
  });
  // Merge in DB-driven capability features not present in static TIER_FEATURES
  Object.entries(EXTRA_FEATURES_BY_CAPABILITY).forEach(([capKey, features]) => {
    if (!map[capKey]) map[capKey] = new Set();
    features.forEach(f => {
      if (!isGateKey(f) && !isFlexibleKey(f)) map[capKey].add(f);
    });
  });
  const result: Record<string, string[]> = {};
  Object.entries(map).forEach(([k, v]) => { result[k] = Array.from(v).sort(); });
  return result;
})();

export function getAllFeaturesForCapability(capKey: string): string[] {
  return ALL_FEATURES_BY_CAPABILITY[capKey] || [];
}

export interface TierCapabilityInfo {
  enabled: boolean;
  flexible: boolean;
  features: string[];
}

export function getTierCapabilityInfo(tierFeatures: string[], capKey: string, flexibleKeys: string[]): TierCapabilityInfo {
  const allInCap = tierFeatures.filter(f => getCapabilityTypeForFeature(f) === capKey);
  const features = allInCap.filter(f => !isGateKey(f) && !isFlexibleKey(f));
  const flexible = flexibleKeys.some(fk => tierFeatures.includes(fk));
  const hasDisabledGate = allInCap.some(f => f.endsWith('_disabled'));
  const hasEnabledGate = allInCap.some(f => f.endsWith('_enabled'));
  if (hasDisabledGate && !hasEnabledGate) {
    return { enabled: false, flexible: false, features };
  }
  return { enabled: allInCap.length > 0, flexible, features };
}

export interface FeatureRow {
  feature: string;
  featureName: string;
  tiersWithFeature: number;
  available: boolean;
}

export function getCapabilityFeatureRows(
  tierInfos: Record<string, TierCapabilityInfo>,
  currentTierKey: string,
  currentTierCapStatus: Record<string, { enabled: boolean; flexible: boolean }> | null,
  capKey: string,
  tierKeys: readonly string[] = COMPARISON_TIERS,
): FeatureRow[] {
  const allFeaturesInCap = new Set<string>();
  Object.values(tierInfos).forEach(info => {
    info.features.forEach(f => allFeaturesInCap.add(f));
  });
  return Array.from(allFeaturesInCap).sort().map(feature => {
    const featureName = FEATURE_DISPLAY_NAMES[feature] || feature.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const tiersWithFeature = tierKeys.filter(t => {
      const info = tierInfos[t];
      if (!info) return false;
      const isCurrent = t === currentTierKey;
      const resolvedInfo = currentTierCapStatus?.[capKey];
      if (isCurrent && resolvedInfo) {
        return resolvedInfo.enabled && (resolvedInfo.flexible || info.features.includes(feature));
      }
      return info.enabled && (info.flexible || info.features.includes(feature));
    });
    return { feature, featureName, tiersWithFeature: tiersWithFeature.length, available: tiersWithFeature.length > 0 };
  });
}

export interface EffectiveFeatureRow {
  feature: string;
  featureName: string;
  capabilityKey: string;
  capabilityLabel: string;
  isPurchased: boolean;
  isFlexible: boolean;
}

export function buildEffectiveFeatures(
  tierFeatures: string[],
  purchasedFeatureKeys: string[],
  resolvedCaps: ResolvedCapSummary[] | null,
  allCaps?: AllCapabilitiesState | null,
): EffectiveFeatureRow[] {
  const purchasedSet = new Set(purchasedFeatureKeys);
  const tierSet = new Set(tierFeatures);
  const allFeatures = new Set<string>(
    [...tierFeatures, ...purchasedFeatureKeys].filter(f => !isGateKey(f) && !isFlexibleKey(f))
  );
  const capLabelMap = new Map<string, string>();
  const capFlexibleSet = new Set<string>();
  if (resolvedCaps) {
    resolvedCaps.forEach(rc => {
      capLabelMap.set(rc.key, rc.label);
      if (rc.flexible) capFlexibleSet.add(rc.key);
    });
  }
  // For flexible capabilities, expand using static feature registry first
  capFlexibleSet.forEach(capKey => {
    getAllFeaturesForCapability(capKey).forEach(f => allFeatures.add(f));
  });
  // Also expand using raw feature maps from resolved capabilities (DB-driven features)
  if (allCaps) {
    const rawFeatureMaps: Record<string, Record<string, boolean>> = {
      commerce_types: allCaps.commerce?.features || {},
      payment_gateway_options: allCaps.paymentGateway?.features || {},
      storefront_types: allCaps.storefront?.features || {},
      storefront_options: allCaps.storefrontOptions?.features || {},
      storefront_qr: allCaps.storefrontQr?.features || {},
      storefront_gallery: allCaps.storefrontGallery?.features || {},
      storefront_hours: allCaps.storefrontHours?.features || {},
      storefront_layouts: allCaps.storefrontLayouts?.features || {},
      storefront_maps: allCaps.storefrontMaps?.features || {},
      fulfillment_options: allCaps.fulfillment?.features || {},
      barcode_scan_options: allCaps.barcodeScan?.features || {},
      product_types: allCaps.productType?.features || {},
      product_options: allCaps.productOptions?.features || {},
      featured_options: allCaps.featuredOptions?.features || {},
      integration_options: allCaps.integrationOptions?.features || {},
      quickstart_options: allCaps.quickstartOptions?.features || {},
      chatbot_options: allCaps.chatbotOptions?.features || {},
      crm_options: allCaps.crmOptions?.features || {},
      faq_options: allCaps.faqOptions?.features || {},
      directory_entry_options: allCaps.directoryEntryOptions?.features || {},
      social_commerce_options: allCaps.socialCommerceOptions?.features || {},
      wholesale_matching: allCaps.wholesaleMatching?.features || {},
    };
    capFlexibleSet.forEach(capKey => {
      const rawMap = rawFeatureMaps[capKey];
      if (rawMap) {
        Object.keys(rawMap).forEach(f => {
          if (rawMap[f] && !isGateKey(f) && !isFlexibleKey(f)) {
            allFeatures.add(f);
          }
        });
      }
    });
  }
  return Array.from(allFeatures).sort().map(feature => {
    const capKey = getCapabilityTypeForFeature(feature);
    if (!capKey) return null;
    const capLabel = capLabelMap.get(capKey) || capKey.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    return {
      feature,
      featureName: FEATURE_DISPLAY_NAMES[feature] || feature.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      capabilityKey: capKey,
      capabilityLabel: capLabel,
      isPurchased: purchasedSet.has(feature) && !tierSet.has(feature),
      isFlexible: capFlexibleSet.has(capKey),
    };
  }).filter(Boolean) as EffectiveFeatureRow[];
}
