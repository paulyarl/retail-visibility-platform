/**
 * Directory Consolidated API Routes
 * Optimized endpoint that returns all data needed for directory page in a single request
 * Reduces multiple API calls to one consolidated endpoint
 */

import { Router, Request, Response } from 'express';
import { getDirectPool } from '../utils/db-pool';
import { logger } from '../logger';
import { seedPublishableSql } from '../services/directory/seedPublishability';

const router = Router();

/**
 * GET /api/directory/consolidated/:slug
 * 
 * Consolidated endpoint that returns all directory page data in a single request
 * Replaces multiple individual API calls with one optimized endpoint
 * 
 * Returns:
 * - Store listing data
 * - Featured products
 * - Store types
 * - Category counts
 * - Recommendations
 * - Payment gateway status
 */
router.get('/consolidated/:slug', async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const { badge } = req.query;
    const pool = getDirectPool();

    // Build badge filter clause for mv_global_discovery queries
    let badgeFilter = '';
    const badgeParams: any[] = [];
    if (badge && typeof badge === 'string') {
      const badgeTypes = badge.split(',').map(b => b.trim()).filter(Boolean);
      if (badgeTypes.length > 0) {
        badgeFilter = `AND featured_type = ANY($1)`;
        badgeParams.push(badgeTypes);
      }
    }

    // Start all queries in parallel
    const [
      listingResult,
      featuredProductsResult,
      storeTypesResult,
      categoryCountsResult,
      chainLocationsResult,
      randomFeaturedProductsResult,
      recommendationsResult,
      lastViewedResult
    ] = await Promise.allSettled([
      // 1. Store listing data
      pool.query(
        `SELECT
          dll.id,
          dll.tenant_id,
          dll.business_name,
          dll.slug,
          dll.address,
          dll.city,
          dll.state,
          dll.zip_code,
          dll.phone,
          dll.email,
          dll.website,
          dll.latitude,
          dll.longitude,
          dll.primary_category,
          dll.secondary_categories,
          dll.logo_url,
          dll.description,
          dll.business_hours,
          dll.rating_avg,
          dll.rating_count,
          dll.product_count,
          dll.is_featured,
          dll.subscription_tier,
          dll.use_custom_website,
          COALESCE(mec.is_enabled, false) as can_use_external_link,
          dll.is_published,
          dll.created_at,
          dll.updated_at,
          dll.keywords,
          dll.same_as,
          t.is_demo,
          t.demo_expires_at,
          t.organization_id,
          dll.listing_origin,
          dll.public_disclaimer,
          dll.attributes,
          -- Store-photo count for data-aware surface chrome (e.g. the /place
          -- Photos tab hides when the seed has no photos — spec S6).
          (SELECT COUNT(*) FROM directory_photos dp WHERE dp.listing_id = dll.id) AS photo_count,
          dll.delivery_offered,
          dll.pickup_offered,
          dll.fulfillment_as_of,
          dll.fulfillment_source,
          dll.fulfillment_source_name,
          dll.snap_ebt_reported,
          dll.snap_ebt_as_of,
          dll.snap_ebt_source,
          dll.snap_ebt_source_name,
          dsl.description_source AS description_source,
          dsl.seo_description AS owner_seo_description,
          dps.id AS seed_id,
          dps.status AS seed_status,
          -- Community-pick provenance: survives the listing_origin→'claimed'
          -- flip via seed_batch, and survives seed dedupe via the suggestion
          -- row's seed_id re-pointed at the keeper (resolveDuplicates).
          (dps.seed_batch = 'public_suggestion'
            OR dps.community_pick
            OR EXISTS (SELECT 1 FROM directory_presence_suggestions dpsug
                       WHERE dpsug.seed_id = dps.id AND dpsug.status <> 'rejected')
          ) AS community_suggested,
          CASE WHEN ${seedPublishableSql('dll', 'dps')} THEN true ELSE false END AS seed_publishable,
          dps.seo_enrichment->>'meta_title' as meta_title,
          dps.seo_enrichment->>'schema_type_hint' as schema_type_hint,
          (SELECT json_build_object('token', dct.token, 'short_code', dct.short_code)
           FROM directory_claim_tokens dct
           JOIN directory_presence_seeds dps2 ON dps2.id = dct.seed_id
           WHERE dps2.listing_id = dll.id AND dct.consumed_at IS NULL AND dct.expires_at > now()
             AND dps2.seed_fidelity IS DISTINCT FROM 'misaligned'
           LIMIT 1) as active_claim,
          -- Post-claim report short link (/rc/{code}): the code→seed mapping is
          -- permanent — /r/report-scan resolves ignoring expiry/consumption — so
          -- NO consumed/expiry filter here; a claimed seed's consumed-token code
          -- still shortens /r/seed/{seedId}/claimed.
          (SELECT dct.short_code FROM directory_claim_tokens dct
           WHERE dct.seed_id = dps.id AND dct.short_code IS NOT NULL
           ORDER BY dct.created_at DESC LIMIT 1) as report_short_code,
          tsqs.qr_dot_type, tsqs.qr_corner_type, tsqs.qr_corner_dot_type,
          tsqs.qr_dot_color, tsqs.qr_corner_color, tsqs.qr_corner_dot_color,
          tsqs.qr_bg_color, tsqs.qr_custom_colors_enabled,
          tsqs.qr_gradient_enabled, tsqs.qr_gradient_start, tsqs.qr_gradient_end,
          tsqs.qr_gradient_on_dots, tsqs.qr_gradient_on_corners, tsqs.qr_gradient_on_corner_dots,
          tsqs.qr_logo, tsqs.qr_logo_shape
         FROM directory_listings_list dll
         LEFT JOIN tenants t ON t.id = dll.tenant_id
         LEFT JOIN directory_settings_list dsl ON dsl.tenant_id = dll.tenant_id
         LEFT JOIN mv_tenant_effective_capabilities mec ON mec.tenant_id = dll.tenant_id AND mec.feature_key = 'directory_entry_external_link'
         LEFT JOIN directory_presence_seeds dps ON dps.listing_id = dll.id
         LEFT JOIN tenant_storefront_qr_settings tsqs ON tsqs.tenant_id = dll.tenant_id
         WHERE dll.slug = $1 AND dll.is_published = true
           AND (dps.status IS NULL OR dps.status <> 'suppressed')
         LIMIT 1`,
        [slug]
      ),

      // 2. Featured products from mv_global_discovery with sales price support
      pool.query(
        `SELECT DISTINCT ON (inventory_item_id)
          inventory_item_id as id,
          tenant_id,
          sku,
          product_name as name,
          product_title as title,
          product_description as description,
          list_price_cents as price_cents,
          sale_price_cents,
          stock,
          image_url,
          brand,
          item_status,
          availability,
          product_category_name_lower as category_name,
          product_category as category_slug,
          featured_type,
          featured_priority,
          featured_at,
          featured_until,
          featured_is_active as is_actively_featured,
          is_on_sale,
          discount_percentage,
          currency,
          created_at,
          updated_at
        FROM mv_global_discovery
        WHERE tenant_id = (SELECT tenant_id FROM directory_listings_list WHERE slug = $1 AND is_published = true LIMIT 1)
          AND featured_is_active = true
          AND item_status = 'active'
          AND visibility = 'public'
          ${badgeFilter}
        ORDER BY inventory_item_id, featured_priority DESC, featured_at DESC
        LIMIT 6`,
        badgeParams.length > 0 ? [...badgeParams, slug] : [slug]
      ),

      // 3. Store types
      (async () => {
        const { storeTypeDirectoryService } = await import('../services/store-type-directory.service');
        return await storeTypeDirectoryService.getStoreTypes();
      })(),

      // 4. Category counts
      pool.query(
        `SELECT 
          category_name,
          COUNT(*) as store_count
        FROM directory_listings_list
        WHERE is_published = true AND category_name IS NOT NULL
        GROUP BY category_name
        ORDER BY store_count DESC, category_name ASC`,
        []
      ),

      // 4b. Chain sibling locations — "Also visit" strip (Migration 359).
      // Separate settled query so a DB without the chain tables degrades to
      // [] instead of failing the whole consolidated payload.
      pool.query(
        `SELECT sib.slug, sib.business_name, sib.city, sib.state, sib.listing_origin, sib.tenant_id, sibdps.status AS seed_status
         FROM directory_presence_seeds self_dps
         JOIN directory_listings_list self_dl ON self_dl.id = self_dps.listing_id AND self_dl.slug = $1
         JOIN directory_chain_group_members self ON self.seed_id = self_dps.id
         JOIN directory_chain_groups dcg ON dcg.id = self.chain_group_id AND dcg.status <> 'dismissed'
         JOIN directory_chain_group_members sibm ON sibm.chain_group_id = self.chain_group_id AND sibm.seed_id <> self_dps.id
         JOIN directory_presence_seeds sibdps ON sibdps.id = sibm.seed_id AND sibdps.status IN ('published','invited','claimed')
         JOIN directory_listings_list sib ON sib.id = sibdps.listing_id AND sib.is_published = true
         ORDER BY sib.business_name`,
        [slug]
      ),

      // 5. Random featured products
      pool.query(
        `SELECT DISTINCT ON (inventory_item_id)
          inventory_item_id as id,
          product_name as name,
          list_price_cents as price_cents,
          sale_price_cents,
          currency,
          image_url,
          brand,
          product_description as description,
          stock,
          availability,
          tenant_id,
          dsl.slug as store_slug,
          dsl.business_name as store_name,
          dsl.logo_url as store_logo,
          dsl.city as store_city,
          dsl.state as store_state,
          mv.updated_at
        FROM mv_global_discovery mv
        JOIN directory_listings_list dsl ON mv.tenant_id = dsl.tenant_id
        WHERE mv.featured_is_active = true 
          AND dsl.is_published = true
          AND mv.item_status = 'active'
          AND mv.visibility = 'public'
          ${badgeFilter ? badgeFilter.replace('$1', '$1') : ''}
        ORDER BY inventory_item_id, RANDOM()
        LIMIT 12`,
        badgeParams.length > 0 ? badgeParams : []
      ),

      // Note: Recommendations and last viewed are fetched separately by the frontend
      // since they require user/session context that isn't available in this endpoint
      Promise.resolve({ rows: [] }), // Placeholder for consistency
      Promise.resolve({ rows: [] })  // Placeholder for consistency
    ]);

    // Process results
    const listing = listingResult.status === 'fulfilled' && listingResult.value.rows.length > 0 
      ? listingResult.value.rows[0] 
      : null;

    const featuredProducts = featuredProductsResult.status === 'fulfilled' 
      ? featuredProductsResult.value.rows.map((row: any) => ({
          id: row.id,
          tenantId: row.tenant_id,
          sku: row.sku,
          name: row.name,
          title: row.title,
          description: row.description,
          priceCents: row.price_cents,
          salePriceCents: row.sale_price_cents,
          stock: row.stock,
          imageUrl: row.image_url,
          brand: row.brand,
          itemStatus: row.item_status,
          availability: row.availability,
          categoryName: row.category_name,
          categorySlug: row.category_slug,
          featuredType: row.featured_type,
          featuredPriority: row.featured_priority,
          featuredAt: row.featured_at,
          featuredUntil: row.featured_until,
          isFeaturedActive: row.is_actively_featured,
          isOnSale: row.is_on_sale,
          discountPercentage: row.discount_percentage,
          currency: row.currency,
          createdAt: row.created_at,
          updatedAt: row.updated_at
        }))
      : (console.error('[Directory Consolidated] Featured products query failed:', featuredProductsResult.reason), []);

    const storeTypes = storeTypesResult.status === 'fulfilled' 
      ? storeTypesResult.value 
      : [];

    const categoryCounts = categoryCountsResult.status === 'fulfilled' 
      ? categoryCountsResult.value.rows 
      : [];

    const chainLocations = chainLocationsResult.status === 'fulfilled'
      ? chainLocationsResult.value.rows.map((row: any) => ({
          slug: row.slug,
          businessName: row.business_name,
          city: row.city,
          state: row.state,
          listingOrigin: row.listing_origin,
          tenantId: row.tenant_id,
          // Claim state from the sibling's seed row — listing_origin is
          // provenance and misses volunteered-origin unclaimed seeds.
          seedStatus: row.seed_status,
        }))
      : [];

    const randomFeaturedProducts = randomFeaturedProductsResult.status === 'fulfilled' 
      ? randomFeaturedProductsResult.value.rows.map((row: any) => ({
          id: row.id,
          name: row.name,
          priceCents: row.price_cents,
          salePriceCents: row.sale_price_cents,
          currency: row.currency,
          imageUrl: row.image_url,
          brand: row.brand,
          description: row.description,
          stock: row.stock,
          availability: row.availability,
          tenantId: row.tenant_id,
          categoryName: row.category_name,
          categorySlug: row.category_slug,
          hasActivePaymentGateway: row.has_active_payment_gateway,
          paymentGatewayType: row.default_gateway_type,
          storeSlug: row.store_slug,
          storeName: row.store_name,
          storeLogo: row.store_logo,
          storeCity: row.store_city,
          storeState: row.store_state,
          updatedAt: row.updated_at
        }))
      : [];

    const recommendations = recommendationsResult.status === 'fulfilled' 
      ? recommendationsResult.value.rows 
      : [];

    const lastViewed = lastViewedResult.status === 'fulfilled' 
      ? lastViewedResult.value.rows 
      : [];

    // Debug logging
    /* console.log('[Directory Consolidated] Results:', {
      slug,
      listingFound: !!listing,
      tenantId: listing?.tenant_id,
      featuredProductsCount: featuredProducts.length,
      storeTypesCount: Array.isArray(storeTypes) ? storeTypes.length : 0,
      categoryCountsCount: categoryCounts.length,
      featuredProductsStatus: featuredProductsResult.status,
      featuredProductsError: featuredProductsResult.status === 'rejected' ? featuredProductsResult.reason : null
    }); */

    // Transform categories like the original endpoint
    const categories = [];
    
    if (listing?.primary_category) {
      try {
        let primary;
        if (typeof listing.primary_category === 'string') {
          try {
            primary = JSON.parse(listing.primary_category);
          } catch {
            primary = { name: listing.primary_category };
          }
        } else {
          primary = listing.primary_category;
        }
        
        if (primary && primary.name) {
          const slug = primary.id 
            ? primary.id.replace('gcid:', '').replace(/_/g, '-')
            : primary.name.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-');
          
          categories.push({
            id: primary.id || `gcid:${slug}`,
            name: primary.name,
            slug: slug,
            isPrimary: true
          });
        }
      } catch (e) {
        logger.error('[Directory Consolidated] Error parsing primary category:', undefined, { error: { name: (e as any)?.name || 'Error', message: (e as any)?.message || String(e), stack: (e as any)?.stack } });
      }
    }
    
    // Secondary category chips are claim-gated: while the seed is unclaimed
    // the public surface projects the primary only; claiming unlocks the
    // stored secondary filings. listing_origin is provenance, not claim
    // state — volunteered-origin seeds (public_suggestion/owner_submitted/
    // owner_request/chain_spawn) are unclaimed too until their seed status
    // reaches 'claimed'.
    const unclaimedSeed =
      listing?.listing_origin === 'directory_seed' ||
      (!!listing?.seed_id && listing?.seed_status !== 'claimed');
    const secondaryProjected = !unclaimedSeed;
    if (secondaryProjected && listing?.secondary_categories) {
      try {
        let secondary;
        if (typeof listing.secondary_categories === 'string') {
          try {
            secondary = JSON.parse(listing.secondary_categories);
          } catch {
            secondary = [listing.secondary_categories];
          }
        } else {
          secondary = listing.secondary_categories;
        }
        
        if (Array.isArray(secondary)) {
          secondary.forEach((cat: any) => {
            const categoryData = typeof cat === 'string' ? { name: cat } : cat;
            
            if (categoryData && categoryData.name) {
              const slug = categoryData.id 
                ? categoryData.id.replace('gcid:', '').replace(/_/g, '-')
                : categoryData.name.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-');
              
              categories.push({
                id: categoryData.id || `gcid:${slug}`,
                name: categoryData.name,
                slug: slug,
                isPrimary: false
              });
            }
          });
        }
      } catch (e) {
        logger.error('[Directory Consolidated] Error parsing secondary categories:', undefined, { error: { name: (e as any)?.name || 'Error', message: (e as any)?.message || String(e), stack: (e as any)?.stack } });
      }
    }

    // Chain members get a location-qualified display name — "Name — City, ST" —
    // so same-named sibling listings produce distinct H1s and title tags.
    // businessName stays canonical (schema, share text, analytics keys).
    const displayName = (() => {
      const name = listing?.business_name;
      if (!listing?.organization_id || !name) return name;
      const city = listing.city?.trim();
      if (!city || name.toLowerCase().includes(city.toLowerCase())) return name;
      const state = listing.state?.trim();
      return `${name} — ${state ? `${city}, ${state}` : city}`;
    })();

    // Transform the listing to match expected response format
    const transformedListing = listing ? {
      id: listing.id,
      seedId: (listing as any).seed_id || null,
      tenantId: listing.tenant_id,
      businessName: listing.business_name,
      displayName,
      organizationId: (listing as any).organization_id || null,
      slug: listing.slug,
      address: listing.address,
      city: listing.city,
      state: listing.state,
      zipCode: listing.zip_code,
      phone: listing.phone,
      email: listing.email,
      website: listing.website,
      latitude: listing.latitude,
      longitude: listing.longitude,
      primaryCategory: listing.primary_category,
      secondaryCategories: secondaryProjected ? listing.secondary_categories : [],
      logoUrl: listing.logo_url,
      photoCount: Number((listing as any).photo_count ?? 0),
      description: listing.description,
      // Merchant's About-section preference (migration 383): 'owner' means
      // their seo_description wins over the audit-composed public narrative.
      descriptionSource: (listing as any).description_source === 'owner' ? 'owner' : 'auto',
      businessHours: listing.business_hours,
      ratingAvg: listing.rating_avg,
      ratingCount: listing.rating_count,
      productCount: listing.product_count,
      isFeatured: listing.is_featured,
      subscriptionTier: listing.subscription_tier,
      useCustomWebsite: listing.use_custom_website,
      canUseExternalLink: (listing as any).can_use_external_link || false,
      isPublished: listing.is_published,
      isDemo: (listing as any).is_demo || false,
      demoExpiresAt: (listing as any).demo_expires_at || null,
      listingOrigin: (listing as any).listing_origin || null,
      // Community-pick provenance — listing_origin flips to 'claimed' on
      // claim-accept; the seed batch + suggestion link carry the marker
      // past both the flip and seed dedupe.
      communitySuggested: (listing as any).community_suggested === true,
      publicDisclaimer: (listing as any).public_disclaimer || null,
      attributes: Array.isArray((listing as any).attributes) ? (listing as any).attributes : [],
      // First-class fulfillment/SNAP columns (migrations 337/207) — the same
      // facts the store cards badge. The attribute display merges them as
      // synthesized chips so page surfaces emit the same audit-visible
      // signal the cards do.
      deliveryOffered: (listing as any).delivery_offered === true,
      pickupOffered: (listing as any).pickup_offered === true,
      fulfillmentAsOf: (listing as any).fulfillment_as_of || null,
      fulfillmentSource: (listing as any).fulfillment_source || null,
      fulfillmentSourceName: (listing as any).fulfillment_source_name || null,
      snapEbtReported: (listing as any).snap_ebt_reported === true,
      snapEbtAsOf: (listing as any).snap_ebt_as_of || null,
      snapEbtSource: (listing as any).snap_ebt_source || null,
      snapEbtSourceName: (listing as any).snap_ebt_source_name || null,
      activeClaimToken: (listing as any).active_claim?.token || null,
      claimShortCode: (listing as any).active_claim?.short_code || null,
      /** Latest claim-token short code for the seed regardless of token
       *  state — powers the claimed-listing report CTA's /rc/{code} short URL
       *  (unlike claimShortCode, which is null once the token is consumed). */
      reportShortCode: (listing as any).report_short_code || null,
      isClaimed: (listing as any).seed_status === 'claimed',
      seedStatus: (listing as any).seed_status || null,
      /** §4.8 — false means the page is still public but not indexable. */
      seedPublishable: (listing as any).seed_publishable === true,
      // Sibling locations in the same linked chain (Migration 359) — the
      // "Also visit" strip; empty unless an operator verdict-linked the group.
      chainLocations,
      // On-page report-banner QR design — the seed tenant's storefront_qr
      // style row (operator-authored; seed-scoped surface only).
      qrStyle: (listing as any).seed_id && (listing as any).qr_dot_type ? {
        dotType: (listing as any).qr_dot_type,
        cornerType: (listing as any).qr_corner_type,
        cornerDotType: (listing as any).qr_corner_dot_type,
        dotColor: (listing as any).qr_dot_color,
        cornerColor: (listing as any).qr_corner_color,
        cornerDotColor: (listing as any).qr_corner_dot_color,
        bgColor: (listing as any).qr_bg_color,
        customColorsEnabled: !!(listing as any).qr_custom_colors_enabled,
        gradientEnabled: !!(listing as any).qr_gradient_enabled,
        gradientStart: (listing as any).qr_gradient_start,
        gradientEnd: (listing as any).qr_gradient_end,
        gradientOnDots: (listing as any).qr_gradient_on_dots !== false,
        gradientOnCorners: (listing as any).qr_gradient_on_corners !== false,
        gradientOnCornerDots: (listing as any).qr_gradient_on_corner_dots !== false,
        logo: !!(listing as any).qr_logo,
        logoShape: (listing as any).qr_logo_shape || 'square',
      } : null,
      createdAt: listing.created_at,
      updatedAt: listing.updated_at,
      keywords: listing.keywords,
      sameAs: listing.same_as || [],
      metaTitle: listing.meta_title || null,
      schemaTypeHint: listing.schema_type_hint || null,
      categories: categories
    } : null;

    // Check payment gateway status
    let paymentGatewayStatus = { hasActiveGateway: false, defaultGatewayType: null };
    if (listing?.tenant_id) {
      try {
        const gatewayResult = await pool.query(
          `SELECT gateway_type FROM tenant_payment_gateways 
           WHERE tenant_id = $1 AND is_active = true 
           ORDER BY is_default DESC, created_at DESC 
           LIMIT 1`,
          [listing.tenant_id]
        );
        
        if (gatewayResult.rows.length > 0) {
          paymentGatewayStatus = {
            hasActiveGateway: true,
            defaultGatewayType: gatewayResult.rows[0].gateway_type
          };
        }
      } catch (error) {
        logger.error('[Directory Consolidated] Error checking payment gateway:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      }
    }

    res.json({
      success: true,
      data: {
        listing: transformedListing,
        featuredProducts,
        storeTypes,
        categoryCounts,
        randomFeaturedProducts,
        recommendations,
        lastViewed,
        paymentGatewayStatus,
        // Include metadata for debugging
        meta: {
          timestamp: new Date().toISOString(),
          requestsProcessed: {
            listing: listingResult.status,
            featuredProducts: featuredProductsResult.status,
            storeTypes: storeTypesResult.status,
            categoryCounts: categoryCountsResult.status,
            randomFeaturedProducts: randomFeaturedProductsResult.status,
            recommendations: recommendationsResult.status,
            lastViewed: lastViewedResult.status
          }
        }
      }
    });
  } catch (error: any) {
    logger.error('[Directory Consolidated] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'failed_to_fetch_consolidated_data',
      message: (error as any)?.message
    });
  }
});

export default router;
