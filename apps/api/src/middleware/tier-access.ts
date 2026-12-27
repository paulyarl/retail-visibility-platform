import { Request, Response, NextFunction } from 'express';
import { prisma } from '../prisma';
import TierService from '../services/TierService';
import { getMaintenanceState } from '../utils/subscription-status';
import { DEFAULT_TIER } from '../utils/tier-defaults';
import { logger } from '../logger';

/**
 * Tier-Based Feature Access Control
 * 
 * This middleware enforces feature access based on subscription tiers.
 * Now uses database-driven tier system via TierService.
 * 
 * CRITICAL: This protects revenue by ensuring customers must upgrade
 * to access premium features like Quick Start, Scanning, and GBP Integration.
 * 
 * MIGRATION NOTE: This middleware now uses TierService for database-driven tiers.
 * Hardcoded TIER_FEATURES below are kept for backward compatibility and fallback.
 */

// LEGACY: Define features available at each tier (cumulative)
// NOTE: These are now loaded from database via TierService, but kept as fallback
// NOTE: 'trial' is not a tier - it's a time-limited status that can apply to any tier
// NOTE: ALL FEATURES ARE COMMENTED OUT - they will be loaded from database via TierService
export const TIER_FEATURES = {
  google_only: [
    // 'manual_barcode',
    // 'google_shopping',
    // 'bulk_import',
    // 'categories',
    // 'google_merchant_center',
    // 'basic_product_pages',
    // 'qr_codes_512',
    // 'performance_analytics',
    // 'quick_start_wizard',
    // 'square_sync',
    // 'clover_sync',
    // 'category_quick_start',      // Generate starter categories (Starter+)
  ],
  starter: [
    // 'manual_barcode',
    // 'barcode_scan',
    // 'storefront',
    // 'product_search',
    // 'mobile_responsive',
    // 'enhanced_seo',
    // 'basic_categories',
    // 'category_quick_start',      // Generate starter categories (Starter+)
  ],
  professional: [
    // ⚠️ CRITICAL REVENUE-PROTECTING FEATURES
    // 'category_quick_start',      // Generate starter categories (Starter+)
    // 'quick_start_wizard',       // Saves 400+ hours, worth $10K+
    // 'quick_start_wizard_full',  // Full quick start access
    // 'barcode_scan',          // Worth $375/mo in labor
    // 'gbp_integration',           // Worth $200-300/mo
    // 'custom_branding',
    // 'business_logo',
    // 'qr_codes_1024',
    // 'image_gallery_5',
    // 'interactive_maps',
    // 'privacy_mode',
    // 'custom_marketing_copy',
    // 'priority_support',
  ],
  enterprise: [
    'unlimited_skus',
    'white_label',
    'custom_domain',
    'qr_codes_2048',
    'image_gallery_10',
    'api_access',
    'advanced_analytics',
    'dedicated_account_manager',
    'sla_guarantee',
    'custom_integrations',
    'category_quick_start',      // Generate starter categories (Starter+)
  ],
  organization: [
    // Organization-specific features (chain model)
    'propagation_products',
    'propagation_categories',
    'integration_propagation_gbp',
    'propagation_hours',
    'propagation_profile',
    'propagation_flags',
    'propagation_roles',
    'propagation_brand',
    'franchise_management',
    'organization_dashboard',
    'hero_location',
    'strategic_testing',
    'unlimited_locations',
    'shared_sku_pool',
    'centralized_control',
    'api_access',
    'category_quick_start',      // Generate starter categories (Starter+)
  ],
  // Chain tiers (similar to individual but multi-location)
  // Free org rung for claimed directory chains — pure mirror of
  // directory_presence via TIER_HIERARCHY; org feature keys are the paid
  // Get Chain (Bronze/Silver/Gold) differentiator.
  chain_directory_presence: [],
  chain_starter: [
    'storefront',
    'product_search',
    'mobile_responsive',
    'enhanced_seo',
    'multi_location_5',
    'category_quick_start',      // Generate starter categories (Starter+)
  ],
  chain_professional: [
    'quick_start_wizard',
    'barcode_scan',
    'gbp_integration',
    'custom_branding',
    'qr_codes_1024',
    'image_gallery_5',
    'multi_location_25',
    'basic_propagation',
    'category_quick_start',      // Generate starter categories (Starter+)
  ],
  chain_enterprise: [
    'unlimited_skus',
    'white_label',
    'custom_domain',
    'qr_codes_2048',
    'image_gallery_10',
    'api_access',
    'unlimited_locations',
    'advanced_propagation',
    'dedicated_account_manager',
    'category_quick_start',      // Generate starter categories (Starter+)
  ],
} as const;

// Tier hierarchy for inheritance (lower tiers inherit from higher)
// NOTE: 'trial' is not a tier - it's a subscription status that can apply to any tier
// NOTE: entries are the TRANSITIVE CLOSURE — checkTierAccess resolves exactly
// one hop, so a refactor to direct-parents-only silently strips inherited
// features. Pinned by shared/tier-contract.json → inheritance (Phase 2).
// Was badly diverged from the web copy: discovery lost google_only,
// professional/enterprise/organization lost the whole commerce chain,
// ecommerce/omnichannel had no edges, chain_* wrongly carried commitment.
// Aligned 2026-10-16 and exported for the contract test (P1).
export const TIER_HIERARCHY: Record<string, string[]> = {
  directory_presence: [],
  google_only: ['directory_presence'],
  // V3.1: presence inherits directory_presence ONLY (no google_only)
  presence: ['directory_presence'],
  starter: ['google_only', 'directory_presence'],
  discovery: ['google_only', 'directory_presence'],
  storefront: ['discovery', 'google_only', 'directory_presence'],
  commitment: ['storefront', 'discovery', 'google_only', 'directory_presence'],
  ecommerce: ['storefront', 'discovery', 'google_only', 'directory_presence'],
  deposits: ['commitment', 'storefront', 'discovery', 'google_only', 'directory_presence'],
  omnichannel: ['deposits', 'commitment', 'ecommerce', 'storefront', 'discovery', 'google_only', 'directory_presence'],
  professional: ['omnichannel', 'deposits', 'commitment', 'ecommerce', 'storefront', 'discovery', 'google_only', 'directory_presence'],
  enterprise: ['professional', 'omnichannel', 'deposits', 'commitment', 'ecommerce', 'storefront', 'discovery', 'google_only', 'directory_presence'],
  organization: ['professional', 'omnichannel', 'deposits', 'commitment', 'ecommerce', 'storefront', 'discovery', 'google_only', 'directory_presence'],
  chain_directory_presence: ['directory_presence'],
  chain_starter: ['starter', 'google_only', 'directory_presence'],
  chain_professional: ['professional', 'omnichannel', 'deposits', 'commitment', 'ecommerce', 'storefront', 'discovery', 'google_only', 'directory_presence'],
  chain_enterprise: ['enterprise', 'professional', 'omnichannel', 'deposits', 'commitment', 'ecommerce', 'storefront', 'discovery', 'google_only', 'directory_presence'],
};

// Feature to minimum required tier mapping
const FEATURE_TIER_MAP: Record<string, string> = {
  // Starter tier features
  category_quick_start: 'starter',
  category_quick_start_professional: 'professional',
  
  // Professional tier features (CRITICAL)
  quick_start_wizard: 'professional',
  quick_start_wizard_full: 'professional', // Database uses this key
  barcode_scan: 'professional',
  gbp_integration: 'professional',
  custom_branding: 'professional',
  qr_codes_1024: 'professional',
  image_gallery_5: 'professional',
  
  // Enterprise tier features
  white_label: 'enterprise',
  custom_domain: 'enterprise',
  qr_codes_2048: 'enterprise',
  image_gallery_10: 'enterprise',
  api_access: 'enterprise',
  
  // Organization tier features
  propagation_products: 'organization',
  propagation_categories: 'organization',
  propagation_gbp_sync: 'organization',
  organization_dashboard: 'organization',
  hero_location: 'organization',
  strategic_testing: 'organization',

  // Integration options (canonical keys)
  integration_enabled: 'discovery',
  integration_google_enabled: 'discovery',
  integration_google_shopping: 'discovery',
  integration_google_merchant_center: 'discovery',
  integration_clover: 'discovery',
  integration_gmc_sync: 'commitment',
  integration_square: 'ecommerce',
  integration_gbp: 'ecommerce',
  integration_pos_enabled: 'ecommerce',
  integration_flexible: 'enterprise',
  integration_propagation_gbp: 'organization',
};

// Order used by the FEATURE_TIER_MAP fallback compare below. Was a private
// 11-key array missing `omnichannel` (and chain_* / custom) with `ecommerce`
// after `professional` — indexOf(-1) meant an omnichannel tenant silently
// failed any ecommerce+ gated check on this path. Aligned to
// shared/tier-contract.json and exported for the contract test (D1).
export const FALLBACK_TIER_ORDER: string[] = [
  'directory_presence', 'google_only', 'presence', 'starter', 'discovery', 'storefront',
  'commitment', 'ecommerce', 'deposits', 'omnichannel', 'professional', 'organization', 'enterprise',
  'chain_directory_presence', 'chain_starter', 'chain_professional', 'chain_enterprise', 'custom',
];

// Legacy feature key aliases → canonical integration_* keys
const INTEGRATION_LEGACY_ALIASES: Record<string, string> = {
  clover_sync: 'integration_clover',
  clover_pos: 'integration_clover',
  square_sync: 'integration_square',
  square_pos: 'integration_square',
  gbp_integration: 'integration_gbp',
  google_sync: 'integration_gbp',
  google_shopping: 'integration_google_shopping',
  google_merchant_center: 'integration_google_merchant_center',
  gmc_sync: 'integration_gmc_sync',
  propagation_gbp_sync: 'integration_propagation_gbp',
};

/**
 * Check if a tier has access to a feature
 * Now uses database-driven tiers with fallback to hardcoded values
 */
export async function checkTierAccess(tier: string, feature: string): Promise<boolean> {
  // Resolve legacy aliases to canonical integration_* keys
  const canonicalFeature = INTEGRATION_LEGACY_ALIASES[feature] || feature;

  try {
    // Try database first
    const hasAccess = await TierService.checkTierFeatureAccess(tier, canonicalFeature);
    return hasAccess;
  } catch (error) {
    console.warn('[checkTierAccess] Database lookup failed, using fallback:', error);
    
    // Fallback to hardcoded values
    const resolvedFeature = INTEGRATION_LEGACY_ALIASES[canonicalFeature] || canonicalFeature;
    const tierFeatures = TIER_FEATURES[tier as keyof typeof TIER_FEATURES] || [];
    
    if ((tierFeatures as readonly string[]).includes(resolvedFeature) || (tierFeatures as readonly string[]).includes(feature)) {
      return true;
    }
    
    const inheritedTiers = TIER_HIERARCHY[tier] || [];
    for (const inheritedTier of inheritedTiers) {
      const inheritedFeatures = TIER_FEATURES[inheritedTier as keyof typeof TIER_FEATURES] || [];
      if ((inheritedFeatures as readonly string[]).includes(resolvedFeature) || (inheritedFeatures as readonly string[]).includes(feature)) {
        return true;
      }
    }
    
    // Check FEATURE_TIER_MAP as last fallback
    const requiredTier = FEATURE_TIER_MAP[resolvedFeature] || FEATURE_TIER_MAP[feature];
    if (requiredTier) {
      const tierIndex = FALLBACK_TIER_ORDER.indexOf(tier);
      const requiredIndex = FALLBACK_TIER_ORDER.indexOf(requiredTier);
      return tierIndex >= requiredIndex;
    }
    
    return false;
  }
}

/**
 * Get the minimum required tier for a feature
 */
export function getRequiredTier(feature: string): string {
  const canonical = INTEGRATION_LEGACY_ALIASES[feature] || feature;
  return FEATURE_TIER_MAP[canonical] || FEATURE_TIER_MAP[feature] || DEFAULT_TIER;
}

/**
 * Get tier display name
 */
export function getTierDisplayName(tier: string): string {
  const displayNames: Record<string, string> = {
    trial: 'Trial',
    google_only: 'Google-Only',
    directory_presence: 'Get Found',
    presence: 'Storefront',
    discovery: 'Get Nearby',
    starter: 'Starter',
    storefront: 'Get Seen',
    commitment: 'Commitment',
    ecommerce: 'E-commerce',
    omnichannel: 'Get Sales',
    professional: 'Get Scale',
    enterprise: 'Enterprise',
    organization: 'Organization',
    chain_directory_presence: 'Get Found Chain',
    chain_starter: 'Chain Starter',
    chain_professional: 'Chain Professional',
    chain_enterprise: 'Chain Enterprise',
  };
  return displayNames[tier] || tier;
}

/**
 * Get tier pricing
 */
export function getTierPricing(tier: string): number {
  const pricing: Record<string, number> = {
    trial: 0,
    google_only: 29,
    directory_presence: 0,
    presence: 29,
    discovery: 29,
    starter: 49,
    storefront: 49,
    commitment: 79,  // V2 pricing
    ecommerce: 99,   // V2 new tier
    omnichannel: 149, // V2 new tier
    professional: 199,
    enterprise: 499,  // V2 pricing
    organization: 499, // was 399 — stale price, contradicted tier-features.ts / subscription_tiers_list / tier-contract.json
    chain_directory_presence: 0,
    chain_starter: 199,
    chain_professional: 1999,
    chain_enterprise: 4999,
  };
  return pricing[tier] || 0;
}

/**
 * Check if a tenant has access to a feature (including overrides)
 * Returns the access status and source (tier, override, or none)
 * Now uses TierService for database-driven tier lookups
 */
export async function checkTierAccessWithOverrides(
  tenant_id: string,
  feature: string
): Promise<{ hasAccess: boolean; source: 'tier' | 'override' | 'none'; override?: any }> {
  // Use TierService which already handles overrides
  return await TierService.checkTenantFeatureAccess(tenant_id, feature);
}

/**
 * Middleware to require a specific feature based on tier (with override support)
 * 
 * Usage:
 * router.post('/quick-start', requireTierFeature('quick_start_wizard'), handler);
 */
export function requireTierFeature(feature: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      console.log(`[requireTierFeature] Checking feature: ${feature}`);
      console.log(`[requireTierFeature] User:`, req.user);
      
      // Platform admins and support bypass all tier restrictions
      const { canPerformSupportActions } = await import('../utils/platform-admin');
      if (canPerformSupportActions(req.user)) {
        console.log(`[requireTierFeature] Platform admin/support bypass granted`);
        return next();
      }
      
      // Get tenant ID from params, body, query, or header
      const tenantId = req.params.tenantId || req.body.tenantId || req.query.tenantId || (req.headers['x-tenant-id'] as string);
      
      if (!tenantId) {
        return res.status(400).json({
          error: 'tenantId_required',
          message: 'Tenant ID is required for feature access check',
        });
      }
      
      // Get tenant's subscription tier and status
      const tenant = await prisma.tenants.findUnique({
        where: { id: String(tenantId || '') },
        select: { 
          id: true,
          subscription_tier: true,
          subscription_status: true,
        },
      });
      
      if (!tenant) {
        return res.status(404).json({
          error: 'tenant_not_found',
          message: 'Tenant not found',
        });
      }
      
      // Check subscription status
      if (tenant.subscription_status === 'canceled' || tenant.subscription_status === 'expired') {
        return res.status(403).json({
          error: 'subscription_inactive',
          message: 'Your subscription is inactive. Please renew to access features.',
          subscription_status: tenant.subscription_status,
        });
      }
      
      // Check access (including overrides)
      const access = await checkTierAccessWithOverrides(String(tenantId), feature);
      
      if (!access.hasAccess) {
        console.log('[TIER_CHECK: tier-access.ts : ',access);
        const tierString = tenant.subscription_tier || 'trial';
        const requiredTier = getRequiredTier(feature);
        const requiredTierDisplay = getTierDisplayName(requiredTier);
        const currentTierDisplay = getTierDisplayName(tierString);
        const requiredTierPrice = getTierPricing(requiredTier);
        const currentTierPrice = getTierPricing(tierString);
        console.log('[TIER_CHECK: tier-access.ts :tierString ',tierString);
        
        return res.status(403).json({
          error: 'feature_not_available',
          message: `This feature requires ${requiredTierDisplay} tier or higher`,
          feature,
          currentTier: tenant.subscription_tier,
          currentTierDisplay,
          currentTierPrice,
          requiredTier,
          requiredTierDisplay,
          requiredTierPrice,
          upgradeCost: requiredTierPrice - currentTierPrice,
          upgradeUrl: '/settings/subscription',
        });
      }
      
      // Add access info to request for logging
      (req as any).featureAccess = {
        feature,
        source: access.source,
        override: access.override,
      };
      
      // Log override usage
      if (access.source === 'override') {
        console.log(`[Feature Access] Override used: ${feature} for tenant ${tenantId} (reason: ${access.override?.reason || 'none'})`);
      }
      
      // Access granted
      next();
    } catch (error) {
      logger.error('[requireTierFeature] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return res.status(500).json({
        error: 'feature_check_failed',
        message: 'Failed to check feature access',
      });
    }
  };
}

/**
 * Middleware to check if tenant has any of the specified features
 * 
 * Usage:
 * router.post('/advanced', requireAnyTierFeature(['api_access', 'custom_domain']), handler);
 */
export function requireAnyTierFeature(features: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Platform admins and support bypass all tier restrictions
      const { canPerformSupportActions } = await import('../utils/platform-admin');
      if (canPerformSupportActions(req.user)) {
        return next();
      }
      
      const tenantId = req.params.tenantId || req.body.tenantId || req.query.tenantId || (req.headers['x-tenant-id'] as string);
      
      if (!tenantId) {
        return res.status(400).json({
          error: 'tenantId_required',
          message: 'Tenant ID is required for feature access check',
        });
      }
      
      const tenant = await prisma.tenants.findUnique({
        where: { id: String(tenantId || '') },
        select: { subscription_tier: true, subscription_status: true },
      });
      
      if (!tenant) {
        console.log(`${req.method} ${req.path} - route: requireAnyTierFeature`);
        return res.status(404).json({ error: 'tenant_not_found' });
      }
      
      if (tenant.subscription_status === 'canceled' || tenant.subscription_status === 'expired') {
        return res.status(403).json({
          error: 'subscription_inactive',
          message: 'Your subscription is inactive',
        });
      }
      
      // Check if tenant has any of the features
      const tierString = tenant.subscription_tier || 'trial';
        console.log('[TIER_CHECK: tier-access.ts :tierString ',tierString);
      const hasAnyAccess = features.some(feature => 
        checkTierAccess(tierString, feature)
      );
      
      if (!hasAnyAccess) {
        return res.status(403).json({
          error: 'feature_not_available',
          message: 'This feature requires a higher tier',
          currentTier: tenant.subscription_tier,
        });
      }
      
      next();
    } catch (error) {
      logger.error('[requireAnyTierFeature] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return res.status(500).json({ error: 'feature_check_failed' });
    }
  };
}

export async function requireWritableSubscription(req: Request, res: Response, next: NextFunction) {
  try {
    const tenantId = (req.params.tenantId || req.params.id || req.body.tenantId || req.query.tenantId || req.headers['x-tenant-id']) as string | undefined;

    if (!tenantId) {
      return res.status(400).json({
        error: 'tenantId_required',
        message: 'Tenant ID is required for write operations',
      });
    }

    const tenant = await prisma.tenants.findUnique({
      where: { id: String(tenantId) },
      select: {
        subscription_tier: true,
        subscription_status: true,
        trial_ends_at: true,
      },
    });

    if (!tenant) {
      console.log(`${req.method} ${req.path} - route: requireWritableSubscription`);
      return res.status(404).json({
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    const tier = tenant.subscription_tier || DEFAULT_TIER;
    const status = tenant.subscription_status || 'active';
    const maintenanceState = getMaintenanceState({
      tier,
      status,
      trialEndsAt: tenant.trial_ends_at ?? undefined,
    });

    // Freeze: read-only visibility mode (canceled/expired or google_only outside maintenance window)
    if (maintenanceState === 'freeze') {
      return res.status(403).json({
        error: 'subscription_read_only',
        message: 'Your account is in read-only visibility mode. Upgrade to add or update products or sync new changes.',
        subscription_tier: tier,
        subscription_status: status,
        maintenanceState,
        upgradeUrl: '/settings/subscription',
      });
    }

    return next();
  } catch (error) {
    logger.error('[requireWritableSubscription] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({
      error: 'subscription_check_failed',
      message: 'Failed to check subscription status',
    });
  }
}

/**
 * Get all available features for a tier
 */
export function getTierFeatures(tier: string): string[] {
  const features = new Set<string>();
  
  // Add tier's own features
  const tierFeatures = TIER_FEATURES[tier as keyof typeof TIER_FEATURES] || [];
  (tierFeatures as readonly string[]).forEach(f => features.add(f));
  
  // Add inherited features
  const inheritedTiers = TIER_HIERARCHY[tier] || [];
  for (const inheritedTier of inheritedTiers) {
    const inheritedFeatures = TIER_FEATURES[inheritedTier as keyof typeof TIER_FEATURES] || [];
    (inheritedFeatures as readonly string[]).forEach(f => features.add(f));
  }
  
  return Array.from(features);
}
