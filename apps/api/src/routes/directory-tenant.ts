/**
 * Directory Tenant Routes
 * Tenant-facing directory listing management
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { Prisma } from '@prisma/client';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { z } from 'zod';
import { getDirectPool } from '../utils/db-pool';
import { logger } from '../logger';
import { generateListingEnrichmentLogId } from '../lib/id-generator';
import { normalizeCategoryKey } from '../services/intelligence/IntelligenceProfileService';
import { resolveDirectorySeo } from '../services/SeedSeoFallbackService';

const router = Router();

// The audit/seed-composed About narrative for a listing slug — the same text
// the public place page shows in auto mode. Best-effort: null when no audit or
// category narrative exists, never throws.
async function resolveAutomatedNarrative(slug: string | null | undefined): Promise<string | null> {
  if (!slug) return null;
  try {
    const { MarketIntelService } = await import('../services/MarketIntelService');
    const summary = await MarketIntelService.getInstance().getTeaserSummary(slug);
    return summary?.publicNarrative || null;
  } catch {
    return null;
  }
}

// Resolves the controlled product-line vocabulary for a set of category display
// names, matching on either the lowercased name or the platform_categories slug.
async function resolveProductLineDefinitions(pool: any, categoryNames: string[]) {
  const catNames = Array.from(new Set(
    categoryNames.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean),
  ));
  if (!catNames.length) return [];
  const catRows = await pool.query(
    'SELECT slug FROM platform_categories WHERE LOWER(name) = ANY($1::text[])',
    [catNames],
  );
  const catSlugs = catRows.rows.map((r: any) => r.slug).filter(Boolean);
  const catKeys = Array.from(new Set([...catNames, ...catSlugs]));
  const rows = await pool.query(
    `SELECT attribute_key, label, sort_order
     FROM directory_attribute_definitions
     WHERE is_active = true AND group_key = 'product_lines'
       AND (applies_to_categories IS NULL OR applies_to_categories && $1::text[])
     ORDER BY sort_order ASC, label ASC`,
    [catKeys],
  );
  return rows.rows.map((r: any) => ({
    attributeKey: r.attribute_key,
    label: r.label,
    sortOrder: r.sort_order,
  }));
}

// Non-product controlled vocabulary (payments, accessibility, ownership,
// service options, certifications, other) — the same category-union scoping as
// product lines, grouped for the merchant-facing Store Features editor.
async function resolveFeatureDefinitions(pool: any, categoryNames: string[]) {
  const catNames = Array.from(new Set(
    categoryNames.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean),
  ));
  const catKeys = catNames.length ? await (async () => {
    const catRows = await pool.query(
      'SELECT slug FROM platform_categories WHERE LOWER(name) = ANY($1::text[])',
      [catNames],
    );
    const catSlugs = catRows.rows.map((r: any) => r.slug).filter(Boolean);
    return Array.from(new Set([...catNames, ...catSlugs]));
  })() : [];
  // Universal definitions (NULL scope) are the bulk of these groups; when no
  // category is set yet, only universal ones resolve.
  const rows = catKeys.length
    ? await pool.query(
        `SELECT attribute_key, label, group_key, sort_order
         FROM directory_attribute_definitions
         WHERE is_active = true AND group_key <> 'product_lines'
           AND (applies_to_categories IS NULL OR applies_to_categories && $1::text[])
         ORDER BY sort_order ASC, label ASC`,
        [catKeys],
      )
    : await pool.query(
        `SELECT attribute_key, label, group_key, sort_order
         FROM directory_attribute_definitions
         WHERE is_active = true AND group_key <> 'product_lines'
           AND applies_to_categories IS NULL
         ORDER BY sort_order ASC, label ASC`,
      );
  return rows.rows.map((r: any) => ({
    attributeKey: r.attribute_key,
    label: r.label,
    groupKey: r.group_key,
    sortOrder: r.sort_order,
  }));
}

// Validation schemas
const updateListingSchema = z.object({
  seo_description: z.string().max(2000).optional(),
  seo_keywords: z.array(z.string()).max(10).optional(),
  primary_category: z.string().optional(),
  secondary_categories: z.array(z.string()).max(5).optional(),
  description_source: z.enum(['auto', 'owner']).optional(),
  feature_attributes: z.array(z.string().max(64)).max(100).optional(),
  product_lines: z.array(z.string().max(64)).max(60).optional(),
  product_line_custom: z.array(z.object({
    key: z.string().max(64),
    label: z.string().min(1).max(100),
  })).max(60).optional(),
  is_featured: z.boolean().optional(),
  featured_until: z.string().datetime().optional(),
});

/**
 * GET /api/tenants/:id/directory/listing
 * Get directory listing for a tenant
 */
router.get('/:id/directory/listing', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { id: tenantId } = req.params;

    // Get or create directory settings
    let settings = await prisma.directory_settings_list.findUnique({
      where: { tenant_id: tenantId },
    });

    if (!settings) {
      // Auto-create settings from business profile
      const tenant = await prisma.tenants.findUnique({
        where: { id: tenantId },
        include: { tenant_business_profiles_list: true },
      });

      if (!tenant) {
        return res.status(404).json({ error: 'tenant_not_found' });
      }

      // Generate slug from business name
      const businessName = tenant.tenant_business_profiles_list?.business_name || tenant.name;
      const baseSlug = businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      // Ensure unique slug
      let slug = baseSlug;
      let counter = 1;
      while (await prisma.directory_settings_list.findUnique({ where: { slug } })) {
        slug = `${baseSlug}-${counter}`;
        counter++;
      }

      settings = await prisma.directory_settings_list.upsert({
        where: { id: tenantId },
        update: {
          slug,
          updated_at: new Date(),
        },
        create: {
          id: tenantId,
          tenant_id: tenantId,
          slug,
          is_published: false,
          updated_at: new Date(),
        },
      });
    }

    // Check if currently featured
    const activeFeatured = await prisma.directory_featured_listings_list.findFirst({
      where: {
        tenant_id: tenantId,
        featured_until: { gt: new Date() },
      },
      orderBy: { featured_from: 'desc' },
    });

    // Get business profile for preview
    const businessProfile = await prisma.tenant_business_profiles_list.findUnique({
      where: { tenant_id: tenantId },
    });

    // If published, get the actual slug + seed metadata from the published listing
    let actualSlug = settings.slug;
    let listingOrigin: string | null = null;
    let publicDisclaimer: string | null = null;
    // The website the public listing actually links to (dll.website, filled by
    // sync-profile); the profile column is the fallback for unpublished rows.
    let listingWebsite: string | null = null;
    if (settings.is_published) {
      const pool = getDirectPool();
      const publishedListing = await pool.query(
        'SELECT slug, listing_origin, public_disclaimer, website FROM directory_listings_list WHERE tenant_id = $1 AND is_published = true LIMIT 1',
        [tenantId]
      );
      if (publishedListing.rows.length > 0) {
        actualSlug = publishedListing.rows[0].slug;
        listingOrigin = publishedListing.rows[0].listing_origin;
        publicDisclaimer = publishedListing.rows[0].public_disclaimer;
        listingWebsite = publishedListing.rows[0].website;
      }
    }

    // Tenant subscription tier — the tier lives on the tenant row, not the
    // listing. The frontend's getDirectoryListingUrl needs it to resolve
    // /place/{slug} (directory_presence) vs /directory/{slug} (subscribed).
    const tenantTier = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { subscription_tier: true, org_standing_mode: true },
    });

    // Owner-authored description/keywords fall back to the seed's composed SEO
    // content (read-only) so a seeded tenant isn't looking at empty fields the
    // platform already filled on its listing.
    const seo = await resolveDirectorySeo(tenantId, {
      description: settings.seo_description,
      keywords: settings.seo_keywords as string[] | null,
    });

    // Carried-product attribution lives on the actual listing, not directory
    // settings. Expose the current owner selections plus the controlled
    // category-scoped vocabulary the merchant is allowed to choose from.
    const pool = getDirectPool();
    const listingRows = await pool.query(
      'SELECT attributes FROM directory_listings_list WHERE tenant_id = $1 LIMIT 1',
      [tenantId],
    );
    // Definitions are scoped by the union of primary + secondary categories:
    // a Burmese grocery that is also a general grocery store should see the
    // vocabulary of both.
    const defCategories = [
      settings.primary_category,
      ...((settings.secondary_categories as string[] | null) || []),
    ].filter((c): c is string => typeof c === 'string' && !!c);
    const productLineDefinitions = await resolveProductLineDefinitions(pool, defCategories);
    const featureDefinitions = await resolveFeatureDefinitions(pool, defCategories);

    // Transform snake_case to camelCase for frontend
    return res.json({
      id: settings.id,
      tenantId: settings.tenant_id,
      isPublished: settings.is_published,
      seoDescription: seo.description.value || null,
      seoKeywords: seo.keywords.value,
      seoDescriptionSource: seo.description.source,
      seoKeywordsSource: seo.keywords.source,
      primaryCategory: settings.primary_category,
      secondaryCategories: settings.secondary_categories,
      slug: actualSlug,
      // Website on file — the published listing's URL wins (it is what the CTA
      // and contact panel link to); the business profile covers unpublished listings.
      website: listingWebsite || businessProfile?.website || null,
      createdAt: settings.created_at,
      updatedAt: settings.updated_at,
      isFeatured: !!activeFeatured,
      featuredUntil: activeFeatured?.featured_until,
      listingOrigin,
      publicDisclaimer,
      subscriptionTier: tenantTier?.subscription_tier ?? null,
      // Canonical unclaimed-seed marker — listingOrigin is provenance and
      // misses volunteered seed origins (public_suggestion et al).
      isUnclaimedSeed: tenantTier?.org_standing_mode === 'directory_seed',
      // About-section narrative control (migration 383). `automatedDescription`
      // is the audit/seed-composed narrative the public page shows in auto
      // mode — exposed here so the merchant can adopt it as an editable
      // template for their own voice.
      descriptionSource: (settings as any).description_source === 'owner' ? 'owner' : 'auto',
      automatedDescription: await resolveAutomatedNarrative(actualSlug),
      attributes: Array.isArray(listingRows.rows[0]?.attributes) ? listingRows.rows[0].attributes : [],
      productLineDefinitions,
      featureDefinitions,
      businessProfile: businessProfile ? {
        businessName: businessProfile.business_name,
        city: businessProfile.city,
        state: businessProfile.state,
        logoUrl: businessProfile.logo_url,
      } : undefined,
    });
  } catch (error: any) {
    logger.error('[GET /tenants/:id/directory/listing] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_listing' });
  }
});

/**
 * GET /api/tenants/:id/directory/product-line-definitions?categories=a,b,c
 * Controlled product-line vocabulary for an arbitrary category set — used by the
 * settings panel to refresh suggestions live as the merchant edits categories
 * before saving.
 */
router.get('/:id/directory/product-line-definitions', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const raw = String(req.query.categories || '');
    const categories = raw.split(',').map((c) => c.trim()).filter(Boolean).slice(0, 10);
    const pool = getDirectPool();
    const definitions = await resolveProductLineDefinitions(pool, categories);
    const featureDefinitions = await resolveFeatureDefinitions(pool, categories);
    return res.json({ definitions, featureDefinitions });
  } catch (error: any) {
    logger.error('[GET /tenants/:id/directory/product-line-definitions] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_product_line_definitions' });
  }
});

/**
 * PATCH /api/tenants/:id/directory/listing
 * Update directory listing settings
 */
router.patch('/:id/directory/listing', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  // console.log('[PATCH /tenants/:id/directory/listing] ===== REQUEST RECEIVED =====');
  // console.log('[PATCH /tenants/:id/directory/listing] Tenant ID:', req.params.id);
  // console.log('[PATCH /tenants/:id/directory/listing] User:', req.user?.userId);
  // console.log('[PATCH /tenants/:id/directory/listing] Body:', JSON.stringify(req.body, null, 2));
  // console.log('[PATCH /tenants/:id/directory/listing] Headers:', {
  //   'content-type': req.headers['content-type'],
  //   'authorization': req.headers.authorization ? 'PRESENT' : 'MISSING',
  //   'x-csrf-token': req.headers['x-csrf-token'] ? 'PRESENT' : 'MISSING',
  //   'x-tenant-id': req.headers['x-tenant-id']
  // });
  try {
    const { id: tenantId } = req.params;
    
    // Extract only the snake_case fields we need (ignore camelCase duplicates).
    // Keys are derived from the schema so new fields can't drift out of the whitelist.
    const cleanBody = Object.fromEntries(
      Object.keys(updateListingSchema.shape).map((key) => [key, req.body[key]])
    );
    
    const parsed = updateListingSchema.safeParse(cleanBody);

    if (!parsed.success) {
      logger.error('[PATCH /tenants/:id/directory/listing] Validation failed:', undefined, { error: { name: 'Error', message: String(parsed.error.flatten()) } });
      return res.status(400).json({ error: 'invalid_payload', details: parsed.error.flatten() });
    }

    // console.log('[PATCH /tenants/:id/directory/listing] Validation passed. Parsed data:', JSON.stringify(parsed.data, null, 2));
    // console.log('[PATCH /tenants/:id/directory/listing] About to upsert...');

    const updated = await prisma.directory_settings_list.upsert({
      where: { tenant_id: tenantId },
      update: {
        seo_description: parsed.data.seo_description,
        seo_keywords: parsed.data.seo_keywords,
        primary_category: parsed.data.primary_category,
        secondary_categories: parsed.data.secondary_categories,
        ...(parsed.data.description_source !== undefined
          ? { description_source: parsed.data.description_source }
          : {}),
        updated_at: new Date(),
      },
      create: {
        id: tenantId,
        tenant_id: tenantId,
        seo_description: parsed.data.seo_description,
        seo_keywords: parsed.data.seo_keywords,
        primary_category: parsed.data.primary_category,
        secondary_categories: parsed.data.secondary_categories,
        description_source: parsed.data.description_source || 'auto',
        updated_at: new Date(),
      },
    });

    console.log('[PATCH /tenants/:id/directory/listing] Upsert completed successfully. Updated record:', JSON.stringify(updated, null, 2));
    
    const pool = getDirectPool();

    // Owner-controlled attribute writeback. The submitted keys are the complete
    // owner-selected sets: carries_* product lines plus controlled feature
    // attributes (payments, accessibility, …). Unchecked controlled keys are
    // removed — the merchant is the authority on their own listing — while
    // anything outside the controlled universe (sourced evidence with unknown
    // keys) is preserved untouched.
    if (parsed.data.product_lines !== undefined || parsed.data.product_line_custom !== undefined
        || parsed.data.feature_attributes !== undefined) {
      const requested = Array.from(new Set(
        (parsed.data.product_lines || [])
          .map((k) => String(k).trim().toLowerCase())
          .filter((k) => k.startsWith('carries_') && !k.startsWith('carries_custom_')),
      ));
      const customByKey = new Map<string, { key: string; label: string }>();
      for (const raw of parsed.data.product_line_custom || []) {
        const key = String(raw.key || '').trim().toLowerCase();
        const label = String(raw.label || '').trim().replace(/\s+/g, ' ').slice(0, 100);
        if (!label || !/^carries_custom_[a-z0-9_]+$/.test(key)) {
          return res.status(400).json({ error: 'invalid_custom_product_line' });
        }
        customByKey.set(key, { key, label });
      }
      if (requested.length + customByKey.size > 60) {
        return res.status(400).json({ error: 'too_many_product_lines' });
      }
      const defs = requested.length
        ? await pool.query(
            `SELECT attribute_key, label FROM directory_attribute_definitions
             WHERE is_active = true AND group_key = 'product_lines' AND attribute_key = ANY($1::text[])`,
            [requested],
          )
        : { rows: [] };
      if (defs.rows.length !== requested.length) {
        return res.status(400).json({ error: 'invalid_product_line' });
      }
      // Feature attributes (non-product controlled keys). Only validated when
      // the field is submitted; when the merchant editor isn't using it, the
      // existing feature attributes ride through untouched via the preserve
      // filter below.
      const featureRequested = Array.from(new Set(
        (parsed.data.feature_attributes || [])
          .map((k) => String(k).trim().toLowerCase())
          .filter((k) => k && !k.startsWith('carries_')),
      ));
      const featureDefs = featureRequested.length
        ? await pool.query(
            `SELECT attribute_key, label FROM directory_attribute_definitions
             WHERE is_active = true AND group_key <> 'product_lines' AND attribute_key = ANY($1::text[])`,
            [featureRequested],
          )
        : { rows: [] };
      if (featureDefs.rows.length !== featureRequested.length) {
        return res.status(400).json({ error: 'invalid_feature_attribute' });
      }

      const current = await pool.query(
        'SELECT attributes FROM directory_listings_list WHERE tenant_id = $1 LIMIT 1',
        [tenantId],
      );
      const currentAttrs = Array.isArray(current.rows[0]?.attributes) ? current.rows[0].attributes : [];
      // The controlled feature universe: any active non-product definition key.
      // These are the keys the merchant owns; everything else is preserved.
      const featureUniverseRows = await pool.query(
        `SELECT attribute_key FROM directory_attribute_definitions
         WHERE is_active = true AND group_key <> 'product_lines'`,
      );
      const featureUniverse = new Set(featureUniverseRows.rows.map((r: any) => r.attribute_key));
      const productFieldsSubmitted = parsed.data.product_lines !== undefined
        || parsed.data.product_line_custom !== undefined;
      const preservedAttrs = currentAttrs.filter((a: any) => {
        const key = String(a?.key || '');
        // Product-line keys are only owner-controlled when the editor submits
        // the product fields; otherwise they ride through untouched.
        if (key.startsWith('carries_')) return !productFieldsSubmitted;
        // Feature keys are only owner-controlled when the editor submits the
        // field; otherwise they ride through untouched.
        if (parsed.data.feature_attributes !== undefined && featureUniverse.has(key)) return false;
        return true;
      });
      const today = new Date().toISOString().slice(0, 10);
      const featureAttrs = featureDefs.rows.map((d: any) => ({
        key: d.attribute_key,
        label: d.label,
        sourcePlatform: 'owner_confirmed',
        asOf: today,
        ownerConfirmed: true,
      }));
      const controlledAttrs = defs.rows.map((d: any) => ({
        key: d.attribute_key,
        label: d.label,
        sourcePlatform: 'owner_confirmed',
        asOf: today,
        ownerConfirmed: true,
      }));
      const customAttrs = Array.from(customByKey.values()).map((d) => ({
        key: d.key,
        label: d.label,
        sourcePlatform: 'owner_confirmed',
        asOf: today,
        ownerConfirmed: true,
      }));
      await pool.query(
        `UPDATE directory_listings_list
         SET attributes = $2::jsonb, updated_at = NOW()
         WHERE tenant_id = $1`,
        [tenantId, JSON.stringify([...preservedAttrs, ...featureAttrs, ...controlledAttrs, ...customAttrs])],
      );
    }

    // Sync categories to directory_listing_categories table for materialized view
    if (parsed.data.primary_category || parsed.data.secondary_categories) {
      
      // Delete existing category associations
      await pool.query(
        'DELETE FROM directory_listing_categories WHERE listing_id = $1',
        [tenantId]
      );
      
      // Find platform category IDs by slug/name
      const categories = [
        ...(parsed.data.primary_category ? [{ name: parsed.data.primary_category, isPrimary: true }] : []),
        ...(parsed.data.secondary_categories || []).map(name => ({ name, isPrimary: false }))
      ];
      
      for (const cat of categories) {
        // Find category by slug or name
        const categoryResult = await pool.query(
          `SELECT id FROM platform_categories 
           WHERE slug = $1 OR name = $1 
           LIMIT 1`,
          [cat.name]
        );
        
        if (categoryResult.rows.length > 0) {
          const categoryId = categoryResult.rows[0].id;
          
          // Insert into directory_listing_categories
          await pool.query(
            `INSERT INTO directory_listing_categories (listing_id, category_id, is_primary)
             VALUES ($1, $2, $3)
             ON CONFLICT (listing_id, category_id) DO UPDATE
             SET is_primary = EXCLUDED.is_primary`,
            [tenantId, categoryId, cat.isPrimary]
          );
        }
      }
      
      console.log('[PATCH /tenants/:id/directory/listing] Synced categories to directory_listing_categories');
    }
    
    // Also update directory_listings_list if the listing is published
    // This ensures the public directory page reflects the changes immediately
    const setClauses = [
      'primary_category = $2',
      'secondary_categories = $3',
      'is_featured = $4',
      'updated_at = NOW()',
    ];
    const updateParams: any[] = [
      tenantId,
      parsed.data.primary_category || null,
      parsed.data.secondary_categories || null,
      parsed.data.is_featured || false,
    ];
    let paramIdx = 5;
    const descriptionEdited = 'seo_description' in (req.body || {}) && req.body.seo_description !== undefined;
    const keywordsEdited = 'seo_keywords' in (req.body || {}) && req.body.seo_keywords !== undefined;
    if (descriptionEdited) {
      setClauses.push(`description = $${paramIdx}`);
      updateParams.push(parsed.data.seo_description || null);
      paramIdx++;
    }
    if (keywordsEdited) {
      setClauses.push(`keywords = $${paramIdx}`);
      updateParams.push(parsed.data.seo_keywords || null);
      paramIdx++;
    }

    await pool.query(
      `UPDATE directory_listings_list SET ${setClauses.join(', ')} WHERE tenant_id = $1 AND is_published = true`,
      updateParams,
    );
    console.log('[PATCH /tenants/:id/directory/listing] Updated directory_listings_list');

    // Shelf mint — the mv shelf endpoints resolve platform_categories only,
    // so an owner-typed label with no platform row would 404 the listing's
    // category chip (same mint createSeed/publishSeed run). Best-effort.
    try {
      const { default: categoryVocabularyService } = await import('../services/CategoryVocabularyService');
      for (const shelfLabel of [parsed.data.primary_category, ...(parsed.data.secondary_categories ?? [])]) {
        if (shelfLabel?.trim()) {
          await categoryVocabularyService.ensurePlatformShelf(shelfLabel);
        }
      }
    } catch (err) {
      logger.warn('[PATCH /tenants/:id/directory/listing] shelf mint failed', undefined, {
        error: (err as Error).message,
      });
    }

    // Owner edit provenance: stamp directory_listing_enrichment_log so market
    // enrichment never clobbers owner-authored content.
    if (descriptionEdited || keywordsEdited) {
      try {
        const listingResult = await pool.query(
          'SELECT id, primary_category, city, state FROM directory_listings_list WHERE tenant_id = $1 AND is_published = true LIMIT 1',
          [tenantId],
        );
        const listing = listingResult.rows[0];
        if (listing) {
          const projected: string[] = [];
          const fieldsValues: any = {};
          if (descriptionEdited) {
            projected.push('description');
            fieldsValues.description = parsed.data.seo_description || null;
          }
          if (keywordsEdited) {
            projected.push('keywords');
            fieldsValues.keywords = parsed.data.seo_keywords || [];
          }
          await pool.query(
            `INSERT INTO directory_listing_enrichment_log
              (id, tenant_id, listing_id, category_key, city, state, fields_projected, fields_skipped, skip_reasons, fields_values, intelligence_profile_id, composer_version, enriched_at, enriched_by, trigger_source)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NULL, 'owner_edit')`,
            [
              generateListingEnrichmentLogId(),
              tenantId,
              listing.id,
              normalizeCategoryKey(listing.primary_category || ''),
              listing.city || '',
              listing.state || '',
              projected,
              [],
              null,
              JSON.stringify(fieldsValues),
              null,
              1,
            ],
          );
        }
      } catch (logErr: any) {
        logger.error('[PATCH /tenants/:id/directory/listing] Failed to stamp owner_edit log:', undefined, {
          error: { name: logErr?.name || 'Error', message: logErr?.message || String(logErr) },
        });
      }
    }
    
    // Refresh directory_gbp_listings materialized view to sync featured status
    // This ensures the featured stores API reflects the changes immediately
    try {
      await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_gbp_listings');
      console.log('[PATCH /tenants/:id/directory/listing] Refreshed directory_gbp_listings MV');
    } catch (mvError: any) {
      // If concurrent refresh fails, try non-concurrent
      if (mvError?.code === '55000') {
        console.warn('[PATCH /tenants/:id/directory/listing] Concurrent MV refresh failed, trying blocking refresh');
        await pool.query('REFRESH MATERIALIZED VIEW directory_gbp_listings');
        console.log('[PATCH /tenants/:id/directory/listing] Refreshed directory_gbp_listings MV (blocking)');
      } else {
        logger.error('[PATCH /tenants/:id/directory/listing] MV refresh failed:', undefined, { error: { name: (mvError as any)?.name || 'Error', message: (mvError as any)?.message || String(mvError), stack: (mvError as any)?.stack } });
        // Don't fail the request for MV refresh errors
      }
    }
    
    // Refresh materialized view to reflect category changes in directory
    try {
      await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_category_products');
      console.log('[PATCH /tenants/:id/directory/listing] Refreshed directory_category_products MV');
    } catch (mvError: any) {
      // If concurrent refresh fails, try non-concurrent
      if (mvError?.code === '55000') {
        console.warn('[PATCH /tenants/:id/directory/listing] Concurrent MV refresh failed, trying blocking refresh');
        await pool.query('REFRESH MATERIALIZED VIEW directory_category_products');
        console.log('[PATCH /tenants/:id/directory/listing] Refreshed directory_category_products MV (blocking)');
      } else {
        logger.error('[PATCH /tenants/:id/directory/listing] MV refresh failed:', undefined, { error: { name: (mvError as any)?.name || 'Error', message: (mvError as any)?.message || String(mvError), stack: (mvError as any)?.stack } });
        // Don't fail the request for MV refresh errors
      }
    }
    
    // Refresh directory_gbp_stats MV to ensure featured stores API works
    try {
      await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_gbp_stats');
      console.log('[PATCH /tenants/:id/directory/listing] Refreshed directory_gbp_stats MV');
    } catch (mvError: any) {
      // If concurrent refresh fails, try non-concurrent
      if (mvError?.code === '55000') {
        console.warn('[PATCH /tenants/:id/directory/listing] Concurrent GBP stats MV refresh failed, trying blocking refresh');
        await pool.query('REFRESH MATERIALIZED VIEW directory_gbp_stats');
        console.log('[PATCH /tenants/:id/directory/listing] Refreshed directory_gbp_stats MV (blocking)');
      } else {
        logger.error('[PATCH /tenants/:id/directory/listing] GBP stats MV refresh failed:', undefined, { error: { name: (mvError as any)?.name || 'Error', message: (mvError as any)?.message || String(mvError), stack: (mvError as any)?.stack } });
        // Don't fail the request for MV refresh errors
      }
    }
    
    // Return the updated record
    return res.json(updated);
  } catch (error: any) {
    logger.error('[PATCH /tenants/:id/directory/listing] ===== ERROR =====', undefined);
    logger.error('[PATCH /tenants/:id/directory/listing] Error details:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    logger.error('[PATCH /tenants/:id/directory/listing] Error message:', undefined, { error: { name: 'Error', message: String(error.message) } });
    logger.error('[PATCH /tenants/:id/directory/listing] Error stack:', undefined, { error: { name: 'Error', message: String(error.stack) } });
    return res.status(500).json({ error: 'failed_to_update_listing' });
  }
});

/**
 * POST /api/tenants/:id/directory/publish
 * Publish listing to directory
 */
router.post('/:id/directory/publish', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { id: tenantId } = req.params;

    const { DirectoryPublicationService } = await import('../services/DirectoryPublicationService');
    const result = await DirectoryPublicationService.publish(tenantId);

    if (!result.success) {
      if (result.error === 'tenant_not_found') {
        return res.status(404).json({ error: 'tenant_not_found' });
      }
      if (result.error === 'incomplete_profile') {
        return res.status(400).json({
          error: 'incomplete_profile',
          message: `Missing required fields: ${(result.missingFields || []).join(', ')}. Please update your business profile.`
        });
      }
      return res.status(500).json({ error: 'failed_to_publish' });
    }

    const updated = await prisma.directory_settings_list.findUnique({ where: { tenant_id: tenantId } });
    return res.json({ success: true, listing: updated });
  } catch (error: any) {
    logger.error('[POST /tenants/:id/directory/publish] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_publish' });
  }
});

/**
 * POST /api/tenants/:id/directory/sync-profile
 * Sync profile data (logo, business name, etc.) to directory_listings_list
 */
router.post('/:id/directory/sync-profile', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { id: tenantId } = req.params;
    
    console.log('[POST /tenants/:id/directory/sync-profile] Syncing profile data for tenant:', tenantId);
    
    // Check if directory listing exists and is published
    const existingListing = await getDirectPool().query(
      'SELECT id FROM directory_listings_list WHERE tenant_id = $1',
      [tenantId]
    );
    
    if (existingListing.rows.length === 0) {
      return res.status(404).json({ error: 'no_directory_listing', message: 'No directory listing found to sync' });
    }
    
    // Sync profile data to directory_listings_list
    const result = await getDirectPool().query(`
      UPDATE directory_listings_list dll
      SET 
        business_name = COALESCE(bp.business_name, t.name),
        address = bp.address_line1,
        city = bp.city,
        state = bp.state,
        zip_code = bp.postal_code,
        phone = bp.phone_number,
        email = bp.email,
        website = bp.website,
        latitude = bp.latitude,
        longitude = bp.longitude,
        logo_url = bp.logo_url,
        business_hours = bp.hours,
        updated_at = NOW()
      FROM tenants t
      LEFT JOIN tenant_business_profiles_list bp ON bp.tenant_id = t.id
      WHERE dll.tenant_id = $1 AND t.id = $1
      RETURNING dll.logo_url, dll.business_name
    `, [tenantId]);
    
    if (result.rows.length === 0) {
      return res.status(500).json({ error: 'sync_failed', message: 'Failed to sync profile data' });
    }
    
    console.log('[POST /tenants/:id/directory/sync-profile] Synced profile data:', result.rows[0]);
    
    return res.json({ 
      success: true, 
      message: 'Profile data synced to directory listing',
      syncedData: {
        businessName: result.rows[0].business_name,
        logoUrl: result.rows[0].logo_url
      }
    });
  } catch (error: any) {
    logger.error('[POST /tenants/:id/directory/sync-profile] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_sync_profile', message: error.message });
  }
});

/**
 * POST /api/tenants/:id/directory/refresh
 * Manually refresh materialized views for this tenant
 */
router.post('/:id/directory/refresh', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { id: tenantId } = req.params;
    
    console.log('[POST /tenants/:id/directory/refresh] Manually refreshing materialized views...');
    
    // Force refresh of materialized views (bypasses debounce)
    const pool = getDirectPool();
    
    // Product category views
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_category_listings');
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_category_stats');
    
    // GBP category views
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_gbp_listings');
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY directory_gbp_stats');
    
    console.log('[POST /tenants/:id/directory/refresh] All materialized views refreshed successfully');
    
    return res.json({ 
      success: true, 
      message: 'Directory materialized views refreshed',
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    logger.error('[POST /tenants/:id/directory/refresh] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_refresh_views', message: error.message });
  }
});

/**
 * POST /api/tenants/:id/directory/unpublish
 * Remove listing from directory
 */
router.post('/:id/directory/unpublish', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { id: tenantId } = req.params;

    const { DirectoryPublicationService } = await import('../services/DirectoryPublicationService');
    await DirectoryPublicationService.unpublish(tenantId);

    const updated = await prisma.directory_settings_list.findUnique({ where: { tenant_id: tenantId } });
    return res.json({ success: true, listing: updated });
  } catch (error: any) {
    logger.error('[POST /tenants/:id/directory/unpublish] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_unpublish' });
  }
});

/**
 * GET /api/tenants/:id/directory/quality-check
 * Self-service quality check for a tenant's own directory listing
 */
router.get('/:id/directory/quality-check', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { id: tenantId } = req.params;

    const profile = await prisma.tenant_business_profiles_list.findUnique({ where: { tenant_id: tenantId } });
    const settings = await prisma.directory_settings_list.findUnique({ where: { tenant_id: tenantId } });
    const itemCount = await prisma.inventory_items.count({
      where: { tenant_id: tenantId, item_status: 'active' },
    });

    // Same fallback the settings panel shows, so the check doesn't nag for a
    // description the panel already prefilled from the seeded listing.
    const seo = await resolveDirectorySeo(tenantId, {
      description: settings?.seo_description,
      keywords: settings?.seo_keywords as string[] | null,
    });

    const checks = {
      business_name: !!profile?.business_name,
      address: !!profile?.address_line1,
      cityState: !!(profile?.city && profile?.state),
      phone: !!profile?.phone_number,
      email: !!profile?.email,
      website: !!profile?.website,
      logo: !!profile?.logo_url,
      hours: !!profile?.hours,
      description: seo.description.value.length > 100,
      category: !!settings?.primary_category,
      hasItems: itemCount > 0,
      hasMultipleItems: itemCount > 10,
    };

    const completedChecks = Object.values(checks).filter(Boolean).length;
    const totalChecks = Object.keys(checks).length;
    const completenessPercent = Math.round((completedChecks / totalChecks) * 100);

    const recommendations: string[] = [];
    if (!checks.business_name) recommendations.push('Add business name');
    if (!checks.address) recommendations.push('Add street address');
    if (!checks.cityState) recommendations.push('Add city and state');
    if (!checks.phone) recommendations.push('Add phone number for better local SEO');
    if (!checks.email) recommendations.push('Add email address');
    if (!checks.website) recommendations.push('Add website URL');
    if (!checks.logo) recommendations.push('Upload business logo');
    if (!checks.hours) recommendations.push('Add business hours');
    if (!checks.description) recommendations.push('Add detailed description (150+ words)');
    if (!checks.category) recommendations.push('Select primary category');
    if (!checks.hasItems) recommendations.push('Add products to showcase');
    if (!checks.hasMultipleItems) recommendations.push('Add more products (10+ recommended)');

    return res.json({
      completenessPercent,
      checks,
      recommendations,
      itemCount,
      descriptionSource: seo.description.source,
      canPublish: checks.business_name && checks.cityState && checks.category,
    });
  } catch (error: any) {
    logger.error('[GET /tenants/:id/directory/quality-check] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_check_quality' });
  }
});

/**
 * Any-business intel report — tenant request + status surface
 * (ANY_BUSINESS_INTEL_REPORT_SPEC §4/M2). The authenticated tenant's
 * "request my free intel report" lands on the prospect queue as an
 * intel_report_request row (business_snapshot.tenant_id = tenant) — the
 * operator resolves it to a campaign + prospect there. GET reports
 * requested/ready so the dashboard card can render state.
 */
router.post('/:id/intel-report/request', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.id;
    const seedId = typeof req.body?.seedId === 'string' ? req.body.seedId : undefined;
    const { default: reportSubjectService } = await import('../services/ReportSubjectService.js');
    const result = await reportSubjectService.recordRequest(
      { tenantId, seedId, note: typeof req.body?.note === 'string' ? req.body.note.slice(0, 2000) : undefined },
      {
        region: 'us-east-1',
        userId: (req as any).user?.id ?? (req as any).user?.userId,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );
    if (result.kind === 'campaign_exists') {
      return res.json({ success: true, data: { kind: 'campaign_exists', campaignId: result.campaignId } });
    }
    return res.status(result.created ? 201 : 200).json({ success: true, data: { kind: result.kind, queueEntryId: result.entry?.id } });
  } catch (error: any) {
    logger.error('[POST /tenants/:id/intel-report/request] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    return res.status(500).json({ error: 'failed_to_record_request' });
  }
});

router.get('/:id/intel-report', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.id;
    // Tenant's business campaigns → prospect → latest minted report link.
    // Preview-flagged rows (operator preview mints) never count as delivered.
    const links = await prisma.$queryRaw<any[]>`
      SELECT prl.code, prl.created_at
      FROM mkt_prospect_report_links prl
      JOIN mkt_campaigns_list mc ON mc.id = prl.campaign_id
      WHERE prl.preview IS NOT TRUE
        AND (mc.tenant_id = ${tenantId}
         OR prl.business_prospect_id IN (
           SELECT business_prospect_id FROM mkt_campaigns_list
           WHERE tenant_id = ${tenantId} AND business_prospect_id IS NOT NULL
         ))
      -- Prefer the link minted under THIS tenant's campaign: a
      -- chain-shared prospect has one link row per location, and the
      -- newest chain-wide row may be a sibling location's.
      ORDER BY CASE WHEN mc.tenant_id = ${tenantId} THEN 0 ELSE 1 END,
               prl.created_at DESC
      LIMIT 1
    `;
    const latest = links[0];
    if (latest) {
      const { unifiedConfig } = await import('../config/unifiedConfig.js');
      const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
      return res.json({
        state: 'ready',
        url: `${baseUrl}/r/pr/${latest.code}`,
        deliveredAt: latest.created_at,
      });
    }
    const pending = await prisma.$queryRaw<any[]>`
      SELECT id, created_at FROM mkt_prospect_queue
      WHERE source_kind = 'intel_report_request'
        AND status NOT IN ('dismissed')
        AND business_snapshot->>'tenant_id' = ${tenantId}
      ORDER BY created_at DESC LIMIT 1
    `;
    if (pending[0]) {
      return res.json({ state: 'requested', requestedAt: pending[0].created_at, queueEntryId: pending[0].id });
    }
    return res.json({ state: 'none' });
  } catch (error: any) {
    logger.error('[GET /tenants/:id/intel-report] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    return res.status(500).json({ error: 'failed_to_load' });
  }
});

export default router;
