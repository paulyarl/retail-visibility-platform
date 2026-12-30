/**
 * Directory Publication Service
 *
 * Controlling service for a tenant's directory publication state. Owns the
 * exact publish/unpublish semantics used by the tenant-facing directory
 * routes so that orchestrating services (e.g. PresenceToggleService) can
 * drive the same legs without duplicating SQL.
 */

import { prisma } from '../prisma';
import { getDirectPool } from '../utils/db-pool';

export interface PublicationResult {
  success: boolean;
  error?: string;
  missingFields?: string[];
}

export class DirectoryPublicationService {
  /**
   * Current publication state from the settings row (false when absent).
   */
  static async isPublished(tenantId: string): Promise<boolean> {
    const settings = await prisma.directory_settings_list.findUnique({
      where: { tenant_id: tenantId },
      select: { is_published: true },
    });
    return settings?.is_published === true;
  }

  /**
   * Publish the tenant's directory listing. Validates business profile
   * completeness first — missing required fields abort with
   * `incomplete_profile` semantics and nothing is written.
   */
  static async publish(tenantId: string): Promise<PublicationResult> {
    const tenant = await prisma.tenants.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      return { success: false, error: 'tenant_not_found' };
    }

    const profile = await prisma.tenant_business_profiles_list.findUnique({ where: { tenant_id: tenantId } });

    const missingFields: string[] = [];
    if (!profile?.business_name) missingFields.push('business name');
    if (!profile?.city) missingFields.push('city');
    if (!profile?.state) missingFields.push('state');

    if (missingFields.length > 0) {
      return { success: false, error: 'incomplete_profile', missingFields };
    }

    await prisma.directory_settings_list.upsert({
      where: { tenant_id: tenantId },
      update: { is_published: true, updated_at: new Date() },
      create: {
        id: tenantId,
        tenant_id: tenantId,
        is_published: true,
        updated_at: new Date(),
      },
    });

    // Create/update the directory listing record — this is what actually
    // shows up in directory search. Identical to the tenant publish route.
    await getDirectPool().query(`
      INSERT INTO directory_listings_list (
        id, tenant_id, business_name, slug, address, city, state, zip_code,
        phone, email, website, latitude, longitude, primary_category,
        secondary_categories, logo_url, description, keywords, is_published,
        subscription_tier, product_count, rating_avg, rating_count,
        business_hours, created_at, updated_at
      )
      SELECT
        t.id,
        t.id as tenant_id,
        COALESCE(bp.business_name, t.name) as business_name,
        COALESCE(ds.slug, t.slug) as slug,
        bp.address_line1 as address,
        bp.city,
        bp.state,
        bp.postal_code as zip_code,
        bp.phone_number as phone,
        bp.email,
        bp.website,
        bp.latitude,
        bp.longitude,
        -- Use Platform Directory Categories from directory settings instead of GBP categories
        ds.primary_category as primary_category,
        ds.secondary_categories as secondary_categories,
        bp.logo_url,
        ds.seo_description as description,
        ds.seo_keywords as keywords,
        true as is_published,
        t.subscription_tier,
        COALESCE((SELECT COUNT(*) FROM inventory_items WHERE tenant_id = t.id AND item_status = 'active'), 0) as product_count,
        0.0 as rating_avg,
        0 as rating_count,
        bp.hours as business_hours,
        NOW() as created_at,
        NOW() as updated_at
      FROM tenants t
      LEFT JOIN tenant_business_profiles_list bp ON bp.tenant_id = t.id
      LEFT JOIN directory_settings_list ds ON ds.tenant_id = t.id
      WHERE t.id = $1
      ON CONFLICT (id) DO UPDATE SET
        business_name = EXCLUDED.business_name,
        slug = EXCLUDED.slug,
        address = EXCLUDED.address,
        city = EXCLUDED.city,
        state = EXCLUDED.state,
        zip_code = EXCLUDED.zip_code,
        phone = EXCLUDED.phone,
        email = EXCLUDED.email,
        website = EXCLUDED.website,
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude,
        primary_category = EXCLUDED.primary_category,
        secondary_categories = EXCLUDED.secondary_categories,
        logo_url = EXCLUDED.logo_url,
        description = EXCLUDED.description,
        keywords = EXCLUDED.keywords,
        business_hours = EXCLUDED.business_hours,
        is_published = true,
        subscription_tier = EXCLUDED.subscription_tier,
        updated_at = NOW()
    `, [tenantId]);

    // Listing went live — restamp the national coverage fact layer.
    import('./LocationMarketEnrichmentService.js')
      .then((m) => m.default.requestNationalCoverageRefresh())
      .catch(() => undefined);

    return { success: true };
  }

  /**
   * Unpublish the tenant's directory listing from both the settings row and
   * the public listing record.
   */
  static async unpublish(tenantId: string): Promise<PublicationResult> {
    // updateMany so a tenant without a settings row (never configured the
    // directory) unpublishes cleanly — orchestrated flows like the presence
    // toggle must not break on a missing row.
    await prisma.directory_settings_list.updateMany({
      where: { tenant_id: tenantId },
      data: { is_published: false, updated_at: new Date() },
    });

    await getDirectPool().query(
      `UPDATE directory_listings_list
       SET is_published = false, updated_at = NOW()
       WHERE tenant_id = $1`,
      [tenantId],
    );

    // Listing went dark — restamp the national coverage fact layer.
    import('./LocationMarketEnrichmentService.js')
      .then((m) => m.default.requestNationalCoverageRefresh())
      .catch(() => undefined);

    return { success: true };
  }
}

export default DirectoryPublicationService;
