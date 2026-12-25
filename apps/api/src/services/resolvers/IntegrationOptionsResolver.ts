/**
 * Integration Options Resolver
 *
 * Resolves effective integration options state from tier features + merchant preferences.
 */

import type {
  EffectiveIntegrations,
  IntegrationOptionsMerchantSettings,
} from './types';

export type IntegrationType =
  | 'clover' | 'square' | 'gbp'
  | 'google_shopping' | 'google_merchant_center' | 'gmc_sync'
  | 'propagation_gbp';

export type IntegrationGroup = 'pos' | 'google';

export function resolveIntegrationOptions(
  features: Record<string, boolean>,
  merchantPrefs: IntegrationOptionsMerchantSettings | null,
  capabilityEnabled?: boolean
): EffectiveIntegrations {
  const disabled = !!features.integration_disabled;
  const enabled = !disabled && (capabilityEnabled ?? !!features.integration_enabled);
  const flexible = !!features.integration_flexible;

  // §2.4 surface-policy vetoes (REGULATED_SURFACE_POLICY_GATING_SPEC):
  // prefix-shaped to spare GBP — `integration_google_disabled` gates the
  // google group switch plus every non-GBP google type (shopping, merchant
  // center, gmc_sync); `integration_gmc_disabled` gates gmc_sync alone.
  // GBP profiles stay live — regulated retailers are allowed on GBP.
  const googlePolicyVeto = !!features.integration_google_disabled;
  const gmcPolicyVeto = googlePolicyVeto || !!features.integration_gmc_disabled;

  const posTypes: IntegrationType[] = ['clover', 'square'];
  const googleTypes: IntegrationType[] = ['gbp', 'google_shopping', 'google_merchant_center', 'gmc_sync'];

  const allowedPosTypes: IntegrationType[] = [];
  const allowedGoogleTypes: IntegrationType[] = [];

  const posGroupOn = !!features.integration_pos_on || !!features.integration_pos_enabled;
  const googleGroupOn = !googlePolicyVeto && (!!features.integration_google_on || !!features.integration_google_enabled);

  if (flexible || enabled) {
    for (const t of posTypes) {
      if (flexible || posGroupOn || features[`integration_${t}`]) allowedPosTypes.push(t);
    }
    for (const t of googleTypes) {
      const vetoed = t === 'gbp' ? false : t === 'gmc_sync' ? gmcPolicyVeto : googlePolicyVeto;
      if (!vetoed && (flexible || googleGroupOn || features[`integration_${t}`])) allowedGoogleTypes.push(t);
    }
  }

  const prefs = {
    integration_enabled: merchantPrefs?.integration_enabled !== false,
    integration_clover: merchantPrefs?.integration_clover !== false,
    integration_square: merchantPrefs?.integration_square !== false,
    integration_gbp: merchantPrefs?.integration_gbp !== false,
    integration_google_shopping: merchantPrefs?.integration_google_shopping !== false,
    integration_google_merchant_center: merchantPrefs?.integration_google_merchant_center !== false,
    integration_gmc_sync: merchantPrefs?.integration_gmc_sync !== false,
  };

  const effectivePosTypes = allowedPosTypes.filter((t) => prefs[`integration_${t}` as keyof typeof prefs] !== false);
  const effectiveGoogleTypes = allowedGoogleTypes.filter((t) => prefs[`integration_${t}` as keyof typeof prefs] !== false);

  return {
    enabled,
    pos_enabled: enabled && allowedPosTypes.length > 0,
    google_enabled: enabled && allowedGoogleTypes.length > 0,
    allowed_pos_types: allowedPosTypes,
    allowed_google_types: allowedGoogleTypes,
    allowed_types: [...allowedPosTypes, ...allowedGoogleTypes],
    effective_pos_types: effectivePosTypes,
    effective_google_types: effectiveGoogleTypes,
    effective_types: [...effectivePosTypes, ...effectiveGoogleTypes],
    integrations_available: enabled && (allowedPosTypes.length + allowedGoogleTypes.length) > 0,
    effective_integrations_available: enabled && (effectivePosTypes.length + effectiveGoogleTypes.length) > 0,
    merchant_preferences: prefs,
    is_flexible: flexible,
    policy_vetoed_google: googlePolicyVeto,
    policy_vetoed_gmc: gmcPolicyVeto,
    regulated_catalog: googlePolicyVeto || gmcPolicyVeto,
  };
}
