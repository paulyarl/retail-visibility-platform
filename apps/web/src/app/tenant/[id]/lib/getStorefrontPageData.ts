/**
 * Shared storefront sub-page data assembly (spec §2.6 step 1).
 * Each page route calls this, then renders shell + SectionRenderer.
 */

import { headers } from 'next/headers';
import { tenantPublicService } from '@/services/TenantPublicService';
import { publicDirectoryService } from '@/services/PublicDirectoryService';
import { publicUnifiedCapabilityService } from '@/services/PublicUnifiedCapabilityService';
import { directoryListingService } from '@/services/DirectoryListingSingletonService';
import { storefrontSingletonService } from '@/services/StorefrontSingletonService';
import { getTenantMapLocation } from '@/lib/map-utils';
import { clientLogger } from '@/lib/client-logger';
import { isTenantHostName, platformOrigin, storefrontPath } from '@/lib/storefront-routing';
import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildStorefrontNav } from '@/lib/page-sections/nav';
import type { SectionDataBag, SectionsConfig } from '@/lib/page-sections/types';

function toBusinessHours(raw: any) {
  if (!raw) return null;
  if (raw.periods && Array.isArray(raw.periods)) {
    const { periods, timezone } = raw;
    const hours: any = { timezone, periods };
    periods.forEach((period: any) => {
      const dayName = period.day?.toUpperCase();
      if (dayName && !hours[dayName]) {
        hours[dayName] = { open: period.open, close: period.close };
      }
    });
    return hours;
  }
  return raw;
}

export async function getStorefrontPageData(idOrSlug: string) {
  try {
    const resolvedTenantId = await publicDirectoryService.resolveBySlug(idOrSlug);
    const tenant = await tenantPublicService.getPublicTenantInfo(resolvedTenantId);
    const tenantData = (tenant as any)?.data || tenant;
    if (!tenantData) return null;

    const [galleryState, photos, categoriesData, hoursResponse, mapLocation, optionFlags, faqState, crmState, productsData, dirEntryOptions] = await Promise.all([
      publicUnifiedCapabilityService.getStorefrontGalleryState(resolvedTenantId).catch(() => null),
      directoryListingService.getDirectoryListingPhotos(resolvedTenantId).catch(() => []),
      storefrontSingletonService.getStorefrontCategories(resolvedTenantId).catch(() => null),
      tenantPublicService.getBusinessHours(resolvedTenantId).catch(() => null),
      getTenantMapLocation(resolvedTenantId).catch(() => null),
      publicUnifiedCapabilityService.getStorefrontOptionFlags(resolvedTenantId).catch(() => null),
      publicUnifiedCapabilityService.getFaqOptionsState(resolvedTenantId).catch(() => null),
      publicUnifiedCapabilityService.getCrmOptionsState(resolvedTenantId).catch(() => null),
      storefrontSingletonService.getStorefrontProducts(resolvedTenantId, { limit: 48 }).catch(() => null),
      // WhatsApp CTA state (capability + merchant toggle) — same resolution
      // the storefront header uses for the chat icon.
      publicUnifiedCapabilityService.getDirectoryEntryOptionsState(resolvedTenantId).catch(() => null),
    ]);

    const categories = (categoriesData?.categories || [])
      .filter((c: any) => c.isActive !== false && parseInt(c.productCount) > 0)
      .map((c: any) => ({ id: c.id, name: c.name, slug: c.slug, productCount: parseInt(c.productCount) || 0 }));

    const hoursRaw = (hoursResponse as any)?.data || hoursResponse;

    return {
      tenant: tenantData,
      resolvedTenantId,
      galleryState,
      photos: photos || [],
      categories,
      businessHours: toBusinessHours(hoursRaw),
      mapLocation,
      optionFlags,
      faqState,
      crmState,
      dirEntryOptions,
      products: (productsData as any)?.items || [],
      // Directory listing attribute chips — rides the tenant-info response;
      // the `attributes` section renders them as audit-visible signal.
      listingAttributes: Array.isArray((tenantData as any)?.listingAttributes)
        ? (tenantData as any).listingAttributes
        : [],
      // First-class fulfillment/SNAP columns — merged into the attributes
      // display as chips (same facts the store cards badge).
      listingFulfillment: (tenantData as any)?.listingFulfillment ?? null,
    };
  } catch (error) {
    clientLogger.error('Error fetching storefront page data:', { detail: error });
    return null;
  }
}

export async function buildStorefrontBag(params: { id: string; data: NonNullable<Awaited<ReturnType<typeof getStorefrontPageData>>> }) {
  const { id, data } = params;
  const { tenant } = data;
  const profile = tenant?.profileData || {};
  const meta = tenant?.metadata || {};
  const businessName = meta.businessName || tenant?.name || 'Store';
  const tenantSlug = tenant?.slug || id;

  const reqHost = ((await headers()).get('x-forwarded-host') ?? (await headers()).get('host') ?? '').split(':')[0];
  const tenantHost = isTenantHostName(reqHost);
  const sp = (p: string) => storefrontPath(tenantHost, id, p);
  const storefrontOrigin = tenantHost
    ? `${reqHost.includes('localhost') ? 'http' : 'https'}://${reqHost}`
    : platformOrigin();

  const social = { ...(tenant?.socialLinks || {}), ...(meta.social_links || {}), ...(profile.social_links || {}), ...meta };
  const socialLinks: { platform: string; url: string }[] = [];
  if (social.facebook) socialLinks.push({ platform: 'Facebook', url: social.facebook });
  if (social.instagram) socialLinks.push({ platform: 'Instagram', url: social.instagram });
  if (social.twitter || social.x) socialLinks.push({ platform: 'X', url: social.twitter || social.x });
  if (social.linkedin) socialLinks.push({ platform: 'LinkedIn', url: social.linkedin });
  if (social.youtube) socialLinks.push({ platform: 'YouTube', url: social.youtube });
  if (social.tiktok) socialLinks.push({ platform: 'TikTok', url: social.tiktok });

  const bag: SectionDataBag = {
    surface: 'storefront',
    entity: tenant,
    profile,
    meta,
    displayName: businessName,
    slug: tenantSlug,
    description: profile.business_description || meta.business_description || null,
    logoUrl: profile.logo_url || meta.logo_url || tenant?.logoUrl || null,
    bannerUrl: profile.banner_url || meta.banner_url || tenant?.bannerUrl || null,
    category: profile.gbp_category_name || tenant?.primaryCategory || null,
    contact: {
      address: [profile.address_line1, profile.address_line2, [profile.city, profile.state].filter(Boolean).join(', '), profile.postal_code]
        .filter(Boolean)
        .filter((s: string) => s.trim() !== '')
        .join(', ') || null,
      phone: profile.phone_number || meta.phone || null,
      email: profile.email || meta.email || null,
      website: profile.website || meta.website || null,
      // WhatsApp CTA — same capability/consent resolution as the header icon
      // (owner-opted-in whatsapp_number or their WhatsApp channel, never NAP).
      whatsapp: data.dirEntryOptions?.whatsappEnabled
        ? (data.dirEntryOptions.whatsappCtaNumber ?? null)
        : null,
    },
    socialLinks,
    attributes: data.listingAttributes,
    fulfillment: data.listingFulfillment,
    categories: data.categories,
    photos: data.photos,
    galleryState: data.galleryState,
    hours: data.businessHours,
    mapLocation: data.mapLocation,
    tenantId: data.resolvedTenantId,
    optionFlags: data.optionFlags,
    faqFlags: data.faqState
      ? {
          enabled: (data.faqState as any).storefrontEnabled !== false && (data.faqState as any).merchantPreferences?.faq_enabled !== false,
          feedbackEnabled: !!(data.faqState as any).displayEnabled,
        }
      : null,
    crmFlags: data.crmState
      ? { inquiryStorefrontEnabled: !!(data.crmState as any).inquiryStorefrontEnabled && (data.crmState as any).merchantPreferences?.crm_enabled !== false }
      : null,
    products: data.products,
    pathFor: sp,
    layout: 'classic', // overwritten below once effective layout is resolved
  };

  // Effective layout: the merchant's chosen variant when the storefront_layouts
  // capability is active; 'classic' otherwise.
  const LAYOUT_VARIANTS = ['classic', 'editorial', 'immersive'];
  const layout =
    tenant?.storefront_layouts_enabled && LAYOUT_VARIANTS.includes(tenant?.storefront_layout)
      ? (tenant.storefront_layout as string)
      : 'classic';
  bag.layout = layout;

  const storedSections = (tenant?.storefront_pages ?? null) as SectionsConfig | null;
  const nav = buildStorefrontNav(storedSections, sp);

  return { bag, sp, storefrontOrigin, tenantSlug, businessName, nav, storedSections, layout };
}

export function resolveStorefrontPage(pageKey: string, storedSections: SectionsConfig | null) {
  return mergeWithDefaults('storefront', pageKey, storedSections?.[pageKey]);
}
