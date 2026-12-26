/**
 * MarketIntelAccessService — access control + unlock records for the
 * Market Intel sidebar (spec §8.2).
 *
 * Responsibilities:
 * - `getAccessTier(customerId, surfaceType, surfaceKey)` — returns tier
 *   (0 anonymous / 1 free / 2 paid / 3 owner). Tier 3 only on `place`.
 * - `canAccessFull(customerId, surfaceType, surfaceKey)` — boolean.
 * - `recordUnlock(tenantId, customerId, surfaceType, surfaceKey,
 *    unlockType, paymentIntentId?)` — UPSERT on the unique key
 *    (re-purchase / re-claim updates rather than 23505).
 * - `isOwner(customerId, businessSlug)` — `place` only. Resolves
 *   slug → seed's tenant_id → user_tenants(OWNER) → customer.linked_user_id.
 *   NOTE: `CustomerAuthService.resolveOwnedTenantId()` returns the FIRST
 *   owned tenant only — this is a tenant-scoped variant keyed on the
 *   seed's tenant_id so multi-claim owners don't get false negatives.
 * - `resolveTenantForPurchase(customerId)` — returns the customer's
 *   tenant (via linked_user_id → user_tenants) or null; null → paywall
 *   step 1 (tenant registration).
 */
import { BaseService } from './BaseService';
import { logger } from '../logger';

export type SurfaceType = 'place' | 'category' | 'city' | 'prospect_report';
export type UnlockType = 'single_report' | 'subscription' | 'owner_claim';

/** Access tiers per spec §6.1. */
export const enum AccessTier {
  Anonymous = 0,
  Free = 1,
  Paid = 2,
  Owner = 3,
}

class MarketIntelAccessService extends BaseService {
  private static instance: MarketIntelAccessService;

  private constructor() {
    super();
  }

  public static getInstance(): MarketIntelAccessService {
    if (!MarketIntelAccessService.instance) {
      MarketIntelAccessService.instance = new MarketIntelAccessService();
    }
    return MarketIntelAccessService.instance;
  }

  /**
   * Resolve the access tier for a customer on a surface.
   *
   * Tier 3 (owner) only applies on `place` surfaces — category/city
   * surfaces have no owner claim path.
   *
   * PLATFORM_ADMIN bypass: if the customer's linked user has role
   * PLATFORM_ADMIN, they get Owner-tier access on any surface so they
   * can test the full flow without purchasing.
   */
  async getAccessTier(
    customerId: string | null,
    surfaceType: SurfaceType,
    surfaceKey: string,
  ): Promise<AccessTier> {
    // Tier 0 — anonymous.
    if (!customerId) return AccessTier.Anonymous;

    // PLATFORM_ADMIN bypass — admin can test the full flow on any surface.
    const isPlatformAdmin = await this.isPlatformAdmin(customerId);
    if (isPlatformAdmin) return AccessTier.Owner;

    // Tier 3 — owner (place only).
    if (surfaceType === 'place') {
      const owner = await this.isOwner(customerId, surfaceKey);
      if (owner) return AccessTier.Owner;
    }

    // Tier 2 — paid unlock.
    const tenantId = await this.resolveTenantForPurchase(customerId);
    if (tenantId) {
      const paid = await this.hasUnlock(tenantId, surfaceType, surfaceKey);
      if (paid) return AccessTier.Paid;
    }

    // Tier 1 — logged-in free shopper.
    return AccessTier.Free;
  }

  /** Boolean convenience wrapper. */
  async canAccessFull(
    customerId: string | null,
    surfaceType: SurfaceType,
    surfaceKey: string,
  ): Promise<boolean> {
    const tier = await this.getAccessTier(customerId, surfaceType, surfaceKey);
    return tier === AccessTier.Paid || tier === AccessTier.Owner;
  }

  /**
   * Check whether a tenant has an active unlock for the surface.
   * `single_report` and `owner_claim` are permanent (no expires_at);
   * `subscription` honors expires_at when present.
   */
  async hasUnlock(
    tenantId: string,
    surfaceType: SurfaceType,
    surfaceKey: string,
  ): Promise<boolean> {
    try {
      const rows = await this.prisma.market_intel_unlocks.findMany({
        where: { tenant_id: tenantId, surface_type: surfaceType, surface_key: surfaceKey },
        select: { unlock_type: true, expires_at: true },
      });
      const now = new Date();
      return rows.some((r) => !r.expires_at || r.expires_at > now);
    } catch (error) {
      logger.error('[MarketIntelAccessService.hasUnlock] Error', undefined, {
        error: (error as Error).message,
      });
      return false;
    }
  }

  /**
   * Record an unlock. UPSERTs on (tenant_id, surface_type, surface_key,
   * unlock_type) — a second purchase or re-claim updates unlocked_at /
   * payment_intent_id rather than violating the unique constraint.
   */
  async recordUnlock(params: {
    tenantId: string;
    customerId: string;
    surfaceType: SurfaceType;
    surfaceKey: string;
    unlockType: UnlockType;
    paymentIntentId?: string | null;
  }): Promise<void> {
    const { tenantId, customerId, surfaceType, surfaceKey, unlockType, paymentIntentId } = params;
    try {
      await this.prisma.market_intel_unlocks.upsert({
        where: {
          tenant_id_surface_type_surface_key_unlock_type: {
            tenant_id: tenantId,
            surface_type: surfaceType,
            surface_key: surfaceKey,
            unlock_type: unlockType,
          },
        },
        update: {
          customer_id: customerId,
          payment_intent_id: paymentIntentId ?? null,
          unlocked_at: new Date(),
          updated_at: new Date(),
        },
        create: {
          tenant_id: tenantId,
          customer_id: customerId,
          surface_type: surfaceType,
          surface_key: surfaceKey,
          unlock_type: unlockType,
          payment_intent_id: paymentIntentId ?? null,
        },
      });
    } catch (error) {
      logger.error('[MarketIntelAccessService.recordUnlock] Error', undefined, {
        error: (error as Error).message,
        tenantId,
        surfaceType,
        surfaceKey,
      });
      throw error;
    }
  }

  /**
   * Resolve whether the customer owns the seed for a `place` surface.
   *
   * Chain: slug → directory_listings_list → directory_presence_seeds
   * → tenant_id → user_tenants(role='OWNER') → customers.linked_user_id.
   *
   * This is a tenant-scoped variant of
   * `CustomerAuthService.resolveOwnedTenantId()` — that method returns
   * the FIRST owned tenant only, which gives false negatives for
   * multi-claim owners. Here we resolve the seed's tenant_id first and
   * check that specific tenant for an OWNER row linked to the customer.
   */
  async isOwner(customerId: string, businessSlug: string): Promise<boolean> {
    try {
      // slug → listing → seed.tenant_id
      const listing = await this.prisma.directory_listings_list.findFirst({
        where: { slug: businessSlug },
        select: { id: true },
      });
      if (!listing) return false;

      const seed = await this.prisma.directory_presence_seeds.findUnique({
        where: { listing_id: listing.id },
        select: { tenant_id: true },
      });
      if (!seed) return false;

      // customer.linked_user_id → user_tenants(OWNER) for that tenant.
      const customer = await this.prisma.customers.findUnique({
        where: { id: customerId },
        select: { linked_user_id: true },
      });
      if (!customer?.linked_user_id) return false;

      const ownerRow = await this.prisma.user_tenants.findFirst({
        where: {
          user_id: customer.linked_user_id,
          tenant_id: seed.tenant_id,
          role: 'OWNER',
        },
        select: { id: true },
      });
      return !!ownerRow;
    } catch (error) {
      logger.error('[MarketIntelAccessService.isOwner] Error', undefined, {
        error: (error as Error).message,
        customerId,
        businessSlug,
      });
      return false;
    }
  }

  /**
   * Resolve whether the customer owns a specific seed by id — the
   * seed-keyed variant of `isOwner` used by the owner-report offer gate
   * (spec §5.7: claimed-owner-only). An unclaimed seed has no claimed
   * tenant row the customer can own, so it can never pass.
   */
  async isSeedOwner(customerId: string, seedId: string): Promise<boolean> {
    try {
      const seed = await this.prisma.directory_presence_seeds.findUnique({
        where: { id: seedId },
        select: { tenant_id: true },
      });
      if (!seed?.tenant_id) return false;

      const customer = await this.prisma.customers.findUnique({
        where: { id: customerId },
        select: { linked_user_id: true },
      });
      if (!customer?.linked_user_id) return false;

      const ownerRow = await this.prisma.user_tenants.findFirst({
        where: {
          user_id: customer.linked_user_id,
          tenant_id: seed.tenant_id,
          role: 'OWNER',
        },
        select: { id: true },
      });
      return !!ownerRow;
    } catch (error) {
      logger.error('[MarketIntelAccessService.isSeedOwner] Error', undefined, {
        error: (error as Error).message,
        customerId,
        seedId,
      });
      return false;
    }
  }

  /**
   * Resolve whether the customer owns the claimed tenant of ANY seed
   * linked into the prospect's campaign family — the `prospect_report`
   * surface's owner check. Mirrors `isOwner`'s chain but walks
   * prospect → campaigns → seed links → claimed seed tenant →
   * user_tenants(OWNER) → customer.linked_user_id. `prospectId` may be a
   * bare campaign id (singleton prospect group, G-6).
   */
  async isProspectReportOwner(customerId: string, prospectId: string): Promise<boolean> {
    try {
      const rows = await this.prisma.$queryRaw<{ hit: number }[]>`
        SELECT 1 AS hit
        FROM customers cu
        JOIN user_tenants ut
          ON ut.user_id = cu.linked_user_id AND ut.role = 'OWNER'
        JOIN directory_presence_seeds dps
          ON dps.tenant_id = ut.tenant_id
        JOIN directory_seed_campaign_links dscl
          ON dscl.seed_id = dps.id
        JOIN mkt_campaigns_list mc
          ON mc.id = dscl.campaign_id
        WHERE cu.id = ${customerId}
          AND (mc.business_prospect_id = ${prospectId} OR mc.id = ${prospectId})
        LIMIT 1
      `;
      return (rows?.length ?? 0) > 0;
    } catch (error) {
      logger.error('[MarketIntelAccessService.isProspectReportOwner] Error', undefined, {
        error: (error as Error).message,
        customerId,
        prospectId,
      });
      return false;
    }
  }

  /**
   * Resolve the claimed tenant behind a prospect's campaign family — the
   * claimed seed's `tenant_id` plus its OWNER-linked customer id, when one
   * exists. Purchases and operator grants for `prospect_report` write the
   * unlock under this tenant (not the customer's first-owned tenant) so
   * grant and purchase land on the same key space.
   */
  async resolveProspectClaimedTenant(
    prospectId: string,
  ): Promise<{ tenantId: string; customerId: string | null } | null> {
    try {
      const rows = await this.prisma.$queryRaw<
        { tenant_id: string; customer_id: string | null }[]
      >`
        SELECT dps.tenant_id, cu.id AS customer_id
        FROM directory_presence_seeds dps
        JOIN directory_seed_campaign_links dscl
          ON dscl.seed_id = dps.id
        JOIN mkt_campaigns_list mc
          ON mc.id = dscl.campaign_id
        LEFT JOIN user_tenants ut
          ON ut.tenant_id = dps.tenant_id AND ut.role = 'OWNER'
        LEFT JOIN customers cu
          ON cu.linked_user_id = ut.user_id
        WHERE dps.tenant_id IS NOT NULL
          AND (mc.business_prospect_id = ${prospectId} OR mc.id = ${prospectId})
        ORDER BY dscl.link_role ASC, dscl.created_at ASC
        LIMIT 1
      `;
      const row = rows?.[0];
      if (!row?.tenant_id) return null;
      return { tenantId: row.tenant_id, customerId: row.customer_id ?? null };
    } catch (error) {
      logger.error('[MarketIntelAccessService.resolveProspectClaimedTenant] Error', undefined, {
        error: (error as Error).message,
        prospectId,
      });
      return null;
    }
  }

  /**
   * Resolve the admin-selected "seller of record" tenant for platform
   * report purchases (platform_settings_list.report_seller_tenant_id,
   * migration 437). That tenant's orders/payments/fulfillment/inventory
   * settings carry the purchase flow. Returns null when unset, the
   * column is absent pre-migration, or the configured tenant no longer
   * exists — callers fall back to the business/buyer tenant.
   */
  async resolveReportSellerTenant(): Promise<string | null> {
    try {
      const rows = await this.prisma.$queryRaw<{ tenant_id: string | null }[]>`
        SELECT report_seller_tenant_id AS tenant_id
        FROM platform_settings_list
        WHERE id = 1
      `;
      const tenantId = rows?.[0]?.tenant_id;
      if (!tenantId) return null;
      const tenant = await this.prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { id: true },
      });
      return tenant?.id ?? null;
    } catch (error) {
      logger.error('[MarketIntelAccessService.resolveReportSellerTenant] Error', undefined, {
        error: (error as Error).message,
      });
      return null;
    }
  }

  /**
   * Resolve the tenant the customer can purchase under (via
   * linked_user_id → user_tenants). Returns the FIRST owned tenant, or
   * null if the customer doesn't own a tenant yet (paywall step 1:
   * tenant registration).
   */
  async resolveTenantForPurchase(customerId: string): Promise<string | null> {
    try {
      const customer = await this.prisma.customers.findUnique({
        where: { id: customerId },
        select: { linked_user_id: true },
      });
      if (!customer?.linked_user_id) return null;

      const ownerRow = await this.prisma.user_tenants.findFirst({
        where: {
          user_id: customer.linked_user_id,
          role: 'OWNER',
        },
        select: { tenant_id: true },
        orderBy: { created_at: 'asc' },
      });
      return ownerRow?.tenant_id ?? null;
    } catch (error) {
      logger.error('[MarketIntelAccessService.resolveTenantForPurchase] Error', undefined, {
        error: (error as Error).message,
        customerId,
      });
      return null;
    }
  }

  /**
   * Check whether the customer's linked user is a PLATFORM_ADMIN.
   * Used to grant admin full access for testing the flow without
   * purchasing.
   */
  async isPlatformAdmin(customerId: string): Promise<boolean> {
    try {
      const customer = await this.prisma.customers.findUnique({
        where: { id: customerId },
        select: { linked_user_id: true },
      });
      if (!customer?.linked_user_id) return false;

      const user = await this.prisma.users.findUnique({
        where: { id: customer.linked_user_id },
        select: { role: true },
      });
      return user?.role === 'PLATFORM_ADMIN';
    } catch (error) {
      logger.error('[MarketIntelAccessService.isPlatformAdmin] Error', undefined, {
        error: (error as Error).message,
        customerId,
      });
      return false;
    }
  }
}

const marketIntelAccessService = MarketIntelAccessService.getInstance();
export default marketIntelAccessService;
export { MarketIntelAccessService };
