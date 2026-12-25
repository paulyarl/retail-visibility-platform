/**
 * DirectoryPresenceUpgradeService — tier upgrade flow for claimed
 * directory_presence tenants.
 *
 * Wraps:
 *   GET  /api/tenant/:tenantId/upgrade/options
 *   POST /api/tenant/:tenantId/upgrade
 */
import { AuthenticatedApiSingleton } from '../providers/base/AuthenticatedApiSingleton';

export interface UpgradeTierOption {
  tierKey: string;
  name: string;
  displayName: string;
  description: string | null;
  priceMonthly: number;
  priceAnnual: number;
  sortOrder: number;
  billingType?: string;
  // Surface metadata (present for gateway upgrades only) — renamed from
  // `mode` in the pivot alignment (mode = how you pay; surface = what you want)
  surfaceKey?: string;
  surface?: string;
  tagline?: string;
  isPrimary?: boolean;
  newFeatures: { featureKey: string; featureName: string }[];
}

export interface UpgradeSolution {
  key: string;
  label: string;
  tagline: string;
}

/** Get Established — the one-time BSaaS design set (D5). Gateway payload
 *  only; null once purchased or when the catalog row is inactive. */
export interface EstablishedOffer {
  featureKey: string;
  name: string;
  priceCents: number;
  billingCycle: string;
}

export interface UpgradeOptions {
  currentTier: {
    tierKey: string;
    name: string;
    displayName: string;
    description: string | null;
    priceMonthly: number;
  } | null;
  // When true, frontend renders a package-rung picker instead of a ladder
  isGatewayUpgrade?: boolean;
  upgradeOptions: UpgradeTierOption[];
  // Merchant-readable solutions available on every option as add-ons
  // (POS sync etc.) — populated on gateway upgrades.
  solutions?: UpgradeSolution[];
  // Get Established — one-time design set available on the free baseline.
  establishedOffer?: EstablishedOffer | null;
  // §3.1/§3.2 — surface-policy readout; Google-flavored upsell copy is
  // suppressed or annotated for regulated tenants.
  surfacePolicy?: import('../lib/policy-copy').SurfacePolicyReadout | null;
}

export interface UpgradeResult {
  success: boolean;
  tier?: string;
  status?: string;
  activatedAt?: string;
  stripeSubscriptionId?: string;
  requiresAction?: boolean;
  clientSecret?: string;
  error?: string;
  message?: string;
}

export class DirectoryPresenceUpgradeService extends AuthenticatedApiSingleton {
  private static instance: DirectoryPresenceUpgradeService;

  private constructor() {
    super('directory-presence-upgrade');
  }

  public static getInstance(): DirectoryPresenceUpgradeService {
    if (!DirectoryPresenceUpgradeService.instance) {
      DirectoryPresenceUpgradeService.instance = new DirectoryPresenceUpgradeService();
    }
    return DirectoryPresenceUpgradeService.instance;
  }

  /** GET /api/tenant/:tenantId/upgrade/options */
  async getUpgradeOptions(tenantId: string): Promise<UpgradeOptions | null> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/tenant/${encodeURIComponent(tenantId)}/upgrade/options`,
        { method: 'GET' },
        undefined,
        0,
      );
      if (!result.success) return null;
      const data = result.data?.data ?? result.data;
      return data as UpgradeOptions;
    } catch {
      return null;
    }
  }

  /** POST /api/tenant/:tenantId/upgrade — `src` is optional upgrade-page
   *  attribution (claim handoff spec: claim_success, claim_welcome_email). */
  async upgrade(
    tenantId: string,
    targetTier: string,
    billingCycle: 'monthly' | 'annual' = 'monthly',
    paymentMethodId?: string,
    src?: string,
  ): Promise<UpgradeResult> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/tenant/${encodeURIComponent(tenantId)}/upgrade`,
        {
          method: 'POST',
          body: JSON.stringify({ targetTier, billingCycle, paymentMethodId, ...(src ? { src } : {}) }),
        },
        undefined,
        0,
      );
      if (!result.success) {
        const error = typeof result.error === 'string' ? result.error : 'unknown';
        return { success: false, error };
      }
      const data = result.data?.data ?? result.data;
      return (data as any) ?? { success: false, error: 'unknown' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'unknown' };
    }
  }
}

const directoryPresenceUpgradeService = DirectoryPresenceUpgradeService.getInstance();
export default directoryPresenceUpgradeService;
