/**
 * Trial Tier Transparency Utility
 * 
 * Makes trial tiers transparent to frontend by presenting them as their base tiers.
 * This ensures consistent UI/UX behavior regardless of trial status.
 * 
 * Frontend should always see the "effective" tier, not the trial wrapper.
 */

import { DEFAULT_TIER } from './tier-defaults';

/**
 * Map trial tiers to their base tiers **for frontend presentation**.
 *
 * Renamed from `getBaseTierForTrial` (2026-10-16): `tier-limits.ts` has a
 * same-named private function with a DIFFERENT map, and the two answer
 * different questions —
 *
 *   - here:  how should this trial tier PRESENT to the frontend?
 *   - there: what SKU/location LIMIT does it proxy to?
 *
 * `expired_trial` is deliberately ABSENT here (returns null → `getEffectiveTier`
 * returns it unmapped). An expired trial is an expired STATE, not a free tier —
 * presenting it as `presence` would make it look claimable. It proxies to
 * `presence` in `tier-limits` for limits only. Neither is stale; treating
 * either as a copy of the other would "fix" a deliberate design. See
 * `TIER_CAPABILITY_CONTRACT_SPRINT_PLAN.md` H2.
 *
 * Exported for the Phase 1.6 contract test: asserted against
 * `shared/tier-contract.json` → `trial_map`.
 */
export const PRESENTATION_TRIAL_BASE_TIERS: Record<string, string> = {
  'trial_google_only': 'google_only',
  'trial_directory_presence': 'directory_presence',
  'trial_presence': 'presence',
  'trial_discovery': 'discovery',
  'trial_starter': 'starter',
  'trial_storefront': 'storefront',
  'trial_commitment': 'commitment',
  'trial_professional': 'professional',
  'trial_ecommerce': 'ecommerce',
  'trial_deposits': 'deposits',
  'trial_omnichannel': 'omnichannel',
  'trial_enterprise': 'enterprise',
  'trial_organization': 'organization',
  'trial_chain_starter': 'chain_starter',
  'trial_chain_professional': 'chain_professional',
  'trial_chain_enterprise': 'chain_enterprise',
  'trial_chain_directory_presence': 'chain_directory_presence',
  // expired_trial is deprecated — new downgrades go to 'presence' (free baseline).
  // Kept for backward compatibility with existing expired_trial tenants.
};

function resolvePresentationBaseTier(tierKey: string): string | null {
  return PRESENTATION_TRIAL_BASE_TIERS[tierKey] || null;
}

/**
 * Check if a tier is a trial tier
 */
export function isTrialTier(tierKey: string): boolean {
  return tierKey.startsWith('trial_') || tierKey === 'expired_trial';
}

/**
 * Get the effective tier for frontend presentation
 * Trial tiers are transparent and show as their base tiers
 */
export function getEffectiveTier(tierKey: string | null | undefined): string {
  if (!tierKey) return DEFAULT_TIER; // was 'discovery' — shared default, sprint plan 1.7
  
  // If it's a trial tier, return the base tier for frontend
  const baseTier = resolvePresentationBaseTier(tierKey);
  return baseTier || tierKey;
}

/**
 * Get the effective tier with trial status metadata
 * Returns the base tier for UI but includes trial information for status display
 */
export function getEffectiveTierWithTrialInfo(tierKey: string | null | undefined, subscriptionStatus?: string | null, trialEndsAt?: Date | null): {
  effectiveTier: string;
  isTrial: boolean;
  trialStatus?: string;
  trialEndsAt?: Date | null;
} {
  if (!tierKey) {
    return { effectiveTier: DEFAULT_TIER, isTrial: false };
  }
  
  const isTrial = isTrialTier(tierKey);
  const effectiveTier = getEffectiveTier(tierKey);
  
  return {
    effectiveTier,
    isTrial,
    trialStatus: isTrial ? subscriptionStatus || undefined : undefined,
    trialEndsAt: isTrial ? trialEndsAt : undefined,
  };
}

/**
 * Transform tenant data for frontend consumption
 * Makes trial tiers transparent while preserving trial metadata
 */
export function transformTenantForFrontend(tenant: any): any {
  const { effectiveTier, isTrial, trialStatus, trialEndsAt } = getEffectiveTierWithTrialInfo(
    tenant.subscription_tier,
    tenant.subscription_status,
    tenant.trial_ends_at
  );
  
  return {
    ...tenant,
    // Use effective tier for all frontend logic
    subscription_tier: effectiveTier,
    // Preserve trial information for status display
    is_trial: isTrial,
    trial_status: trialStatus,
    trial_ends_at: trialEndsAt,
    // Keep original tier for admin reference
    original_subscription_tier: tenant.subscription_tier,
  };
}

/**
 * Transform an array of tenants for frontend consumption
 */
export function transformTenantsForFrontend(tenants: any[]): any[] {
  return tenants.map(transformTenantForFrontend);
}

/**
 * Get tier display name that shows trial status appropriately
 */
export function getTierDisplayName(tierKey: string, subscriptionStatus?: string | null): string {
  const isTrial = isTrialTier(tierKey);
  const effectiveTier = getEffectiveTier(tierKey);
  
  // For trial tiers, show the base tier name
  // Trial status is handled separately in the UI
  return effectiveTier;
}
