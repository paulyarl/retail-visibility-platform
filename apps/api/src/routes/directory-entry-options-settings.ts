import { Router } from 'express';
import { prisma } from '../prisma';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { z } from 'zod';
import {
  invalidateEffectiveCapabilities,
  resolveEffectiveCapabilities,
} from '../services/EffectiveCapabilityResolver';
import { generateDirectoryEntrySettingsId } from '../lib/id-generator';
import { sanitizeSectionsConfig } from '../lib/surface-section-keys';
import { logger } from '../logger';

const router = Router();

// Validation schema for directory entry options — only directory-entry-relevant fields
const directoryEntryOptionsSchema = z.object({
  directory_entry_opt_enabled: z.boolean().optional(),
  directory_entry_layout: z.enum(['classic', 'editorial', 'immersive', 'premium']).optional(),
  hours_display: z.boolean().optional(),
  map_display: z.boolean().optional(),
  location_display: z.boolean().optional(),
  storefront_social_media: z.boolean().optional(),
  storefront_contact: z.boolean().optional(),
  interactive_maps: z.boolean().optional(),
  enhanced_seo: z.boolean().optional(),
  external_link_enabled: z.boolean().optional(),
  gallery_display_mode: z.enum(['carousel', 'magazine']).optional(),
  attributes_display: z.boolean().nullable().optional(),
  whatsapp_display: z.boolean().nullable().optional(),
  whatsapp_number: z.string().regex(/^\+?[0-9]{8,15}$/, 'WhatsApp number must be E.164 digits').max(32).nullable().optional(),
  cta_display: z.boolean().nullable().optional(),
  cta_destination: z.enum(['storefront', 'website']).nullable().optional(),
  email_display: z.boolean().nullable().optional(),
  // Page-keyed SectionsConfig (page/section registry, spec §2.5)
  sections: z.any().optional(),
});

// Default settings for directory entry — only directory-entry-relevant fields
export const DEFAULT_DIRECTORY_ENTRY_SETTINGS = {
  directory_entry_opt_enabled: true,
  directory_entry_layout: 'classic',
  hours_display: true,
  map_display: true,
  location_display: true,
  storefront_social_media: true,
  storefront_contact: true,
  interactive_maps: true,
  enhanced_seo: false,
  external_link_enabled: false,
  gallery_display_mode: 'carousel',
  attributes_display: null as boolean | null,
  whatsapp_display: null as boolean | null,
  whatsapp_number: null as string | null,
  cta_display: true as boolean | null,
  cta_destination: 'storefront' as string | null,
  email_display: null as boolean | null,
};

// Get directory entry options settings for a tenant
router.get('/:tenantId/directory-entry-options', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.params;

    // Query dedicated directory entry settings table
    let settings = await prisma.tenant_directory_entry_settings.findUnique({
      where: { tenant_id: tenantId },
    });

    // Fallback to old table for backward compatibility during transition
    if (!settings) {
      const oldSettings = await prisma.tenant_storefront_options_settings.findUnique({
        where: { tenant_id_page_type: { tenant_id: tenantId, page_type: 'directory_entry' } },
      });
      if (oldSettings) {
        settings = {
          id: oldSettings.id,
          tenant_id: oldSettings.tenant_id,
          directory_entry_opt_enabled: oldSettings.storefront_opt_enabled ?? true,
          directory_entry_layout: oldSettings.directory_entry_layout || 'classic',
          hours_display: oldSettings.hours_display ?? true,
          map_display: oldSettings.map_display ?? true,
          location_display: oldSettings.location_display ?? true,
          storefront_social_media: oldSettings.storefront_social_media ?? true,
          storefront_contact: oldSettings.storefront_contact ?? true,
          interactive_maps: oldSettings.interactive_maps ?? true,
          enhanced_seo: oldSettings.enhanced_seo ?? false,
          external_link_enabled: oldSettings.external_link_enabled ?? false,
          gallery_display_mode: (oldSettings as any).gallery_display_mode || 'carousel',
          attributes_display: (oldSettings as any).attributes_display ?? null,
          whatsapp_display: null,
          whatsapp_number: null,
          email_display: null,
          created_at: oldSettings.created_at,
          updated_at: oldSettings.updated_at,
        } as any;
      }
    }

    // Resolve the layout gate from the effective capability contract — the
    // same bag the unified capabilities endpoint serves the settings UI
    // (tier + inheritance + purchases + overrides + vetoes). Resolving from
    // raw tier features here let the picker offer layouts the PUT rejects.
    const eff = await resolveEffectiveCapabilities(tenantId);
    const dirState = eff?.effective.directory_entry;
    const allowedLayouts = dirState?.enabled ? dirState.allowed_layouts : [];
    const rawLayout = (settings?.directory_entry_layout as string) || 'classic';
    const effectiveLayout: 'classic' | 'editorial' | 'immersive' | 'premium' =
      allowedLayouts.includes(rawLayout as any)
        ? rawLayout as any
        : (allowedLayouts[0] || 'classic');

    if (!settings) {
      return res.json({
        success: true,
        settings: {
          ...DEFAULT_DIRECTORY_ENTRY_SETTINGS,
          directory_entry_layout: effectiveLayout,
        },
      });
    }

    res.json({
      success: true,
      settings: {
        directory_entry_opt_enabled: settings.directory_entry_opt_enabled ?? true,
        directory_entry_layout: effectiveLayout,
        hours_display: settings.hours_display,
        map_display: settings.map_display,
        location_display: settings.location_display,
        storefront_social_media: settings.storefront_social_media,
        storefront_contact: settings.storefront_contact,
        interactive_maps: settings.interactive_maps,
        enhanced_seo: settings.enhanced_seo,
        external_link_enabled: settings.external_link_enabled ?? false,
        gallery_display_mode: settings.gallery_display_mode || 'carousel',
        attributes_display: (settings as any).attributes_display ?? null,
        whatsapp_display: (settings as any).whatsapp_display ?? null,
        whatsapp_number: (settings as any).whatsapp_number ?? null,
        cta_display: (settings as any).cta_display ?? true,
        cta_destination: (settings as any).cta_destination || 'storefront',
        email_display: (settings as any).email_display ?? null,
        sections: (settings as any).sections ?? null,
      },
    });
  } catch (error) {
    logger.error('Error fetching directory entry options settings:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to fetch directory entry options settings',
    });
  }
});

// Update directory entry options settings for a tenant
router.put('/:tenantId/directory-entry-options', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.params;

    // Validate request body
    const validationResult = directoryEntryOptionsSchema.safeParse(req.body);
    if (!validationResult.success) {
      return res.status(400).json({
        success: false,
        error: 'validation_error',
        message: 'Invalid directory entry options settings data',
        details: validationResult.error.issues,
      });
    }

    const data = validationResult.data;

    // Sanitize the page/section registry config (whole-map replace, like
    // storefront-layouts-settings); null clears back to defaults.
    if (data.sections !== undefined && data.sections !== null) {
      const result = sanitizeSectionsConfig('directory', data.sections);
      if (!result.ok) {
        return res.status(400).json({
          success: false,
          error: 'validation_error',
          message: `Invalid sections config: ${result.error}`,
        });
      }
      data.sections = result.config;
    }

    // Enforce capability gates against the same effective contract the
    // settings UI reads (tier + inheritance + purchases + overrides + vetoes).
    // Resolved once for the layout gate and the shelf-siblings pin.
    const needsCapabilities = !!data.directory_entry_layout || (data.sections !== undefined && data.sections !== null);
    const dirState = needsCapabilities
      ? (await resolveEffectiveCapabilities(tenantId))?.effective.directory_entry
      : undefined;

    // Layout gate — a layout the picker offered never 403s.
    if (data.directory_entry_layout) {
      if (!dirState?.enabled || !dirState.allowed_layouts.includes(data.directory_entry_layout)) {
        return res.status(403).json({
          success: false,
          error: 'tier_restricted',
          message: `Layout '${data.directory_entry_layout}' is not available on your current plan`,
        });
      }
    }

    // Shelf-siblings rail — pinned on for tiers without the paid hide
    // capability (migration 456): silently restore it in the stored entry
    // config so a crafted sections map can't remove or disable it.
    if (data.sections && !dirState?.can_hide_shelf_siblings) {
      const entry = (data.sections as any)?.entry;
      if (entry && Array.isArray(entry.sections)) {
        const list = entry.sections as any[];
        const idx = list.findIndex((s) => s?.key === 'shelf-siblings');
        if (idx === -1) {
          const tail = list.findIndex((s) => s?.key === 'last-viewed');
          list.splice(tail === -1 ? list.length : tail, 0, { key: 'shelf-siblings' });
        } else if (list[idx]?.enabled === false) {
          list[idx] = { ...list[idx], enabled: true };
        }
      }
    }

    // Upsert into dedicated directory entry settings table
    const settings = await prisma.tenant_directory_entry_settings.upsert({
      where: { tenant_id: tenantId },
      update: {
        ...data,
        updated_at: new Date(),
      },
      create: {
        id: generateDirectoryEntrySettingsId(tenantId),
        tenant_id: tenantId,
        ...data,
      },
    });

    invalidateEffectiveCapabilities(tenantId);

    res.json({
      success: true,
      settings: {
        directory_entry_opt_enabled: settings.directory_entry_opt_enabled ?? true,
        directory_entry_layout: settings.directory_entry_layout || 'classic',
        hours_display: settings.hours_display,
        map_display: settings.map_display,
        location_display: settings.location_display,
        storefront_social_media: settings.storefront_social_media,
        storefront_contact: settings.storefront_contact,
        interactive_maps: settings.interactive_maps,
        enhanced_seo: settings.enhanced_seo,
        external_link_enabled: settings.external_link_enabled ?? false,
        gallery_display_mode: settings.gallery_display_mode || 'carousel',
        attributes_display: (settings as any).attributes_display ?? null,
        whatsapp_display: (settings as any).whatsapp_display ?? null,
        whatsapp_number: (settings as any).whatsapp_number ?? null,
        cta_display: (settings as any).cta_display ?? true,
        cta_destination: (settings as any).cta_destination || 'storefront',
        email_display: (settings as any).email_display ?? null,
        sections: (settings as any).sections ?? null,
      },
    });
  } catch (error) {
    logger.error('Error updating directory entry options settings:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to update directory entry options settings',
    });
  }
});

export default router;
