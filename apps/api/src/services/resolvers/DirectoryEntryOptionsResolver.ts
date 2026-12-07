/**
 * Directory Entry Options Resolver
 *
 * Resolves effective directory entry layout state from tier features + merchant preferences.
 * Decoupled from storefront options — directory entry has its own capability flags.
 */

import type {
  EffectiveDirectoryEntryOptions,
  DirectoryEntryMerchantSettings,
} from './types';

export type DirectoryEntryLayoutType = 'classic' | 'editorial' | 'immersive' | 'premium';

export function resolveDirectoryEntryOptions(
  features: Record<string, boolean>,
  merchantPrefs: DirectoryEntryMerchantSettings | null
): EffectiveDirectoryEntryOptions {
  // Single-key pattern: present + true = enabled; missing/false = disabled
  const disabled = !!features.directory_entry_disabled;
  const flexible = !!features.directory_entry_flexible;

  // Check if any individual directory_entry feature is enabled (implicit enable).
  // *_disabled keys are vetoes, not grants — they must not implicit-enable.
  const hasAnyDirectoryEntryFeature = Object.keys(features).some(
    k => k.startsWith('directory_entry_') &&
    k !== 'directory_entry_enabled' &&
    k !== 'directory_entry_flexible' &&
    !k.endsWith('_disabled') &&
    features[k]
  );
  const enabled = !disabled && (!!features.directory_entry_enabled || hasAnyDirectoryEntryFeature);
  const mainOn = enabled;

  // Layout gates
  const layoutGroupOn = !!features.directory_entry_layout_on || !!features.directory_entry_layout_enabled;
  const allowedLayouts: DirectoryEntryLayoutType[] = [];
  if (flexible || layoutGroupOn) {
    allowedLayouts.push('classic', 'editorial', 'immersive', 'premium');
  } else {
    if (features.directory_entry_layout_classic) allowedLayouts.push('classic');
    if (features.directory_entry_layout_editorial) allowedLayouts.push('editorial');
    if (features.directory_entry_layout_immersive) allowedLayouts.push('immersive');
    if (features.directory_entry_layout_premium) allowedLayouts.push('premium');
  }

  const externalLinkTierAllowed = mainOn && (flexible || !!features.directory_entry_external_link);

  // SNAP/EBT visibility badge — tier-gated by directory_visibility_snap_ebt feature.
  // This is a VISIBILITY BADGE only, not a payment capability.
  // snap_ebt_badge_enabled = tier allows the badge to show at all.
  // snap_ebt_visible = tier allows AND merchant has not suppressed (snap_ebt_display !== false).
  const snapEbtBadgeEnabled = mainOn && (!!features.directory_visibility_snap_ebt || flexible);
  const snapEbtVisible = snapEbtBadgeEnabled && (merchantPrefs?.snap_ebt_display !== false);

  // Sourced attributes display — tier-gated by directory_visibility_attributes feature.
  // Each attribute carries its own evidence (source platform + URL + as_of date);
  // the resolver only gates WHETHER attributes may display — evidence lives in
  // directory_field_provenance / listing.attributes. Never inferred from category labels.
  const attributesBadgeEnabled = mainOn && (!!features.directory_visibility_attributes || flexible);
  const attributesVisible = attributesBadgeEnabled && (merchantPrefs?.attributes_display !== false);

  // WhatsApp CTA — CONSENT-GATED (spec §15 / decision D5, revised 2026-12-08):
  // allowed wherever the entry is on; the real gate is the owner's opted-in
  // whatsapp_number (resolveWhatsAppCtaNumber returns null without one).
  // directory_entry_whatsapp_disabled remains the tier veto lever if a tier
  // family must be excluded — granted via tier_features_list like any
  // {key}_disabled veto, dormant until assigned.
  const whatsappTierAllowed = mainOn && !features.directory_entry_whatsapp_disabled;
  const whatsappVisible = whatsappTierAllowed && (merchantPrefs?.whatsapp_display !== false);

  const prefs = {
    directory_entry_opt_enabled: merchantPrefs?.directory_entry_opt_enabled !== false,
    directory_entry_layout: merchantPrefs?.directory_entry_layout || 'classic',
    external_link_enabled: merchantPrefs?.external_link_enabled === true,
  };

  // Effective layout = tier allowed AND merchant choice
  const effectiveLayouts = mainOn ? allowedLayouts : [];
  const merchantLayoutChoice = merchantPrefs?.directory_entry_layout || 'classic';
  const effectiveLayout: DirectoryEntryLayoutType = effectiveLayouts.includes(merchantLayoutChoice as DirectoryEntryLayoutType)
    ? (merchantLayoutChoice as DirectoryEntryLayoutType)
    : (effectiveLayouts[0] || 'classic');

  return {
    enabled: mainOn,
    is_flexible: flexible,
    layout_enabled: mainOn && (layoutGroupOn || allowedLayouts.length > 0),
    allowed_layouts: allowedLayouts,
    effective_layout: effectiveLayout,
    can_use_layout_classic: mainOn && allowedLayouts.includes('classic'),
    can_use_layout_editorial: mainOn && allowedLayouts.includes('editorial'),
    can_use_layout_immersive: mainOn && allowedLayouts.includes('immersive'),
    can_use_layout_premium: mainOn && allowedLayouts.includes('premium'),
    // Section effective flags — tier feature OR flexible grants availability; merchant prefs gate display
    hours_enabled: mainOn && (flexible || !!features.directory_entry_hours_on || !!features.directory_entry_hours_enabled) && (merchantPrefs?.hours_display !== false),
    map_enabled: mainOn && (flexible || !!features.directory_entry_map_on || !!features.directory_entry_map_enabled) && (merchantPrefs?.map_display !== false),
    contact_enabled: mainOn && (flexible || !!features.directory_entry_contact_on || !!features.directory_entry_contact_enabled) && (merchantPrefs?.storefront_contact !== false),
    gallery_enabled: mainOn && (flexible || !!features.directory_entry_gallery_on || !!features.directory_entry_gallery_enabled),
    qr_enabled: mainOn && (flexible || !!features.directory_entry_qr_on || !!features.directory_entry_qr_enabled),
    social_enabled: mainOn && (flexible || !!features.directory_entry_social_on || !!features.directory_entry_social_enabled) && (merchantPrefs?.storefront_social_media !== false),
    seo_enabled: mainOn && (flexible || !!features.directory_entry_seo_on || !!features.directory_entry_seo_enabled) && (merchantPrefs?.enhanced_seo !== false),
    logo_enabled: mainOn && (flexible || !!features.directory_entry_logo_on || !!features.directory_entry_logo_enabled),
    about_enabled: mainOn && (flexible || !!features.directory_entry_about_on || !!features.directory_entry_about_enabled),
    // Tier-gated availability flags (for UI disable states)
    can_show_hours: mainOn && (flexible || !!features.directory_entry_hours_on || !!features.directory_entry_hours_enabled),
    can_show_map: mainOn && (flexible || !!features.directory_entry_map_on || !!features.directory_entry_map_enabled),
    can_show_contact: mainOn && (flexible || !!features.directory_entry_contact_on || !!features.directory_entry_contact_enabled),
    can_show_gallery: mainOn && (flexible || !!features.directory_entry_gallery_on || !!features.directory_entry_gallery_enabled),
    can_show_qr: mainOn && (flexible || !!features.directory_entry_qr_on || !!features.directory_entry_qr_enabled),
    can_show_social: mainOn && (flexible || !!features.directory_entry_social_on || !!features.directory_entry_social_enabled),
    can_show_seo: mainOn && (flexible || !!features.directory_entry_seo_on || !!features.directory_entry_seo_enabled),
    can_show_logo: mainOn && (flexible || !!features.directory_entry_logo_on || !!features.directory_entry_logo_enabled),
    can_show_about: mainOn && (flexible || !!features.directory_entry_about_on || !!features.directory_entry_about_enabled),
    // External link — tier feature OR flexible grants availability; merchant pref gates effective state
    can_show_external_link: externalLinkTierAllowed,
    external_link_enabled: externalLinkTierAllowed && (merchantPrefs?.external_link_enabled === true),
    // SNAP/EBT visibility badge — tier-gated availability + merchant-gated effective state
    snap_ebt_badge_enabled: snapEbtBadgeEnabled,
    snap_ebt_visible: snapEbtVisible,
    // Sourced attributes display — tier-gated availability + merchant-gated effective state
    attributes_badge_enabled: attributesBadgeEnabled,
    attributes_visible: attributesVisible,
    // WhatsApp CTA — explicit key only; flexible does not grant (D5)
    can_show_whatsapp: whatsappTierAllowed,
    whatsapp_enabled: whatsappVisible,
    merchant_preferences: prefs,
  };
}
