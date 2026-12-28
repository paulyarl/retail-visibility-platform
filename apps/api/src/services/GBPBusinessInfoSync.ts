/**
 * Google Business Profile - Business Info Sync Service
 * 
 * Syncs business information from platform to Google Business Profile:
 * - Business name
 * - Phone number
 * - Website URL
 * - Address
 * - Description
 * - Categories (primary + secondary)
 * 
 * This service enables the platform to be the single source of truth
 * for businesses syncing their data to Google.
 */

import { prisma } from '../prisma';
import { findGoogleToken, resolveGoogleAccessToken } from '../lib/google/token-store';
import { gbpFetch, GBP_BUSINESS_INFORMATION_BASE } from '../lib/google/gbp-transport';
import { logger } from '../logger';

interface BusinessInfo {
  name?: string;
  phone?: string;
  website?: string;
  address?: {
    addressLines?: string[];
    locality?: string;        // city
    administrativeArea?: string;  // state
    postalCode?: string;
    regionCode?: string;      // country code, e.g., 'US'
  };
  description?: string;
}

interface CategoryInfo {
  primaryCategoryId?: string;
  secondaryCategoryIds?: string[];
}

interface SyncResult {
  success: boolean;
  field: string;
  error?: string;
  skipped?: boolean;
  reason?: string;
}

interface FullSyncResult {
  success: boolean;
  results: SyncResult[];
  syncedFields: string[];
  failedFields: string[];
  skippedFields: string[];
}

/**
 * Get valid GBP access token for a tenant
 * Reads from unified google_oauth_tokens_list (encrypted) with fallback to legacy tenants table columns.
 * Handles token refresh if expired.
 */
async function getValidAccessToken(tenantId: string): Promise<string | null> {
  try {
    // First, try the unified OAuth token store (Business Profile client)
    const tokenRecord = await findGoogleToken('gbp', { tenantId });

    if (tokenRecord) {
      const token = await resolveGoogleAccessToken('gbp', tokenRecord);
      if (!token) {
        logger.error(`[GBPBusinessInfoSync] Token refresh failed for tenant ${tenantId}`, undefined);
        return null;
      }
      return token;
    }

    // Fallback: legacy tenants table columns (plain text, unencrypted)
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: {
        google_business_access_token: true,
        google_business_refresh_token: true,
        google_business_token_expiry: true,
      }
    });

    if (!tenant?.google_business_access_token) {
      console.log(`[GBPBusinessInfoSync] No GBP token for tenant ${tenantId}`);
      return null;
    }

    // Check if token is expired
    if (tenant.google_business_token_expiry && new Date(tenant.google_business_token_expiry) < new Date()) {
      if (tenant.google_business_refresh_token) {
        const { google } = await import('googleapis');
        const oauth2Client = new google.auth.OAuth2(
          process.env.GOOGLE_BUSINESS_CLIENT_ID,
          process.env.GOOGLE_BUSINESS_CLIENT_SECRET
        );
        oauth2Client.setCredentials({ refresh_token: tenant.google_business_refresh_token });
        
        try {
          const { credentials } = await oauth2Client.refreshAccessToken();
          
          await prisma.tenants.update({
            where: { id: tenantId },
            data: {
              google_business_access_token: credentials.access_token,
              google_business_token_expiry: credentials.expiry_date ? new Date(credentials.expiry_date) : null,
            }
          });
          
          return credentials.access_token!;
        } catch (refreshError) {
          logger.error(`[GBPBusinessInfoSync] Legacy token refresh failed for tenant ${tenantId}:`, undefined, { error: { name: (refreshError as any)?.name || 'Error', message: (refreshError as any)?.message || String(refreshError), stack: (refreshError as any)?.stack } });
          return null;
        }
      }
      return null;
    }

    return tenant.google_business_access_token;
  } catch (error) {
    logger.error(`[GBPBusinessInfoSync] Error getting token for tenant ${tenantId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return null;
  }
}

/**
 * Get linked GBP location for a tenant
 */
async function getLinkedLocation(tenantId: string): Promise<string | null> {
  try {
    const account = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      include: {
        gbp_locations_list: {
          take: 1,
          orderBy: { updated_at: 'desc' }
        }
      }
    });

    return account?.gbp_locations_list[0]?.location_id || null;
  } catch (error) {
    logger.error(`[GBPBusinessInfoSync] Error getting linked location for tenant ${tenantId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return null;
  }
}

/**
 * Sync business name to Google
 */
export async function syncBusinessName(
  tenantId: string,
  businessName: string
): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'name', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'name', skipped: true, reason: 'No GBP location linked' };
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=title`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: businessName,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync business name:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'name', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced business name for tenant ${tenantId}`);
    return { success: true, field: 'name' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing business name:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'name', error: error.message };
  }
}

/**
 * Sync phone number to Google
 */
export async function syncPhoneNumber(
  tenantId: string,
  phoneNumber: string
): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'phone', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'phone', skipped: true, reason: 'No GBP location linked' };
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=phoneNumbers`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phoneNumbers: {
            primaryPhone: phoneNumber,
          },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync phone:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'phone', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced phone for tenant ${tenantId}`);
    return { success: true, field: 'phone' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing phone:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'phone', error: error.message };
  }
}

/**
 * Sync website URL to Google
 */
export async function syncWebsite(
  tenantId: string,
  websiteUrl: string
): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'website', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'website', skipped: true, reason: 'No GBP location linked' };
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=websiteUri`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          websiteUri: websiteUrl,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync website:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'website', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced website for tenant ${tenantId}`);
    return { success: true, field: 'website' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing website:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'website', error: error.message };
  }
}

/**
 * Sync address to Google
 */
export async function syncAddress(
  tenantId: string,
  address: {
    street: string;
    city: string;
    state: string;
    zip: string;
    country?: string;
  }
): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'address', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'address', skipped: true, reason: 'No GBP location linked' };
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=storefrontAddress`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          storefrontAddress: {
            addressLines: [address.street],
            locality: address.city,
            administrativeArea: address.state,
            postalCode: address.zip,
            regionCode: address.country || 'US',
          },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync address:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'address', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced address for tenant ${tenantId}`);
    return { success: true, field: 'address' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing address:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'address', error: error.message };
  }
}

/**
 * Sync business description to Google
 */
export async function syncDescription(
  tenantId: string,
  description: string
): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'description', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'description', skipped: true, reason: 'No GBP location linked' };
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=profile`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          profile: {
            description: description,
          },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync description:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'description', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced description for tenant ${tenantId}`);
    return { success: true, field: 'description' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing description:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'description', error: error.message };
  }
}

/**
 * Sync categories to Google
 * Note: Category IDs must be valid GBP category IDs (e.g., "gcid:grocery_store")
 */
export async function syncCategories(
  tenantId: string,
  primaryCategoryId: string,
  secondaryCategoryIds?: string[]
): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'categories', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'categories', skipped: true, reason: 'No GBP location linked' };
    }

    const categoriesPayload: any = {
      primaryCategory: {
        name: primaryCategoryId,
      },
    };

    if (secondaryCategoryIds && secondaryCategoryIds.length > 0) {
      categoriesPayload.additionalCategories = secondaryCategoryIds.map(id => ({
        name: id,
      }));
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=categories`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          categories: categoriesPayload,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync categories:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'categories', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced categories for tenant ${tenantId}`);
    return { success: true, field: 'categories' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing categories:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'categories', error: error.message };
  }
}

/**
 * Sync regular business hours to Google Business Profile.
 * Reads from business_hours_list table and converts to GBP regularHours format.
 *
 * GBP format:
 *   regularHours: {
 *     periods: [
 *       { openDay: "MONDAY", openTime: "9:00", closeDay: "MONDAY", closeTime: "17:00" }
 *     ]
 *   }
 */
export async function syncBusinessHours(tenantId: string): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'regularHours', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'regularHours', skipped: true, reason: 'No GBP location linked' };
    }

    // Read business hours from database
    const businessHours = await prisma.business_hours_list.findUnique({
      where: { tenant_id: tenantId },
    });

    if (!businessHours) {
      return { success: true, field: 'regularHours', skipped: true, reason: 'No business hours configured' };
    }

    const periods = (businessHours.periods as unknown as Array<{ day: string; open: string; close: string }>) || [];
    if (periods.length === 0) {
      return { success: true, field: 'regularHours', skipped: true, reason: 'No hours periods set' };
    }

    // Convert to GBP format. Overnight windows (close earlier than open —
    // e.g. 11:00–03:00) roll closeDay to the next weekday.
    const GBP_DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
    const gbpPeriods = periods.map(p => {
      const openDay = p.day.toUpperCase();
      let closeDay = openDay;
      if (p.close <= p.open) {
        const idx = GBP_DAYS.indexOf(openDay);
        if (idx !== -1) closeDay = GBP_DAYS[(idx + 1) % 7];
      }
      return {
        openDay,
        openTime: p.open,
        closeDay,
        closeTime: p.close,
      };
    });

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=regularHours`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          regularHours: { periods: gbpPeriods },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync business hours:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'regularHours', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced regular business hours for tenant ${tenantId} (${gbpPeriods.length} periods)`);
    return { success: true, field: 'regularHours' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing business hours:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'regularHours', error: error.message };
  }
}

/**
 * Sync special business hours to Google Business Profile.
 * Reads from business_hours_special_list table and converts to GBP specialHours format.
 *
 * GBP format:
 *   specialHours: {
 *     specialHourPeriods: [
 *       { startDate: { year: 2024, month: 1, day: 1 }, openTime: "9:00", closeTime: "17:00" }
 *     ]
 *   }
 */
export async function syncSpecialHours(tenantId: string): Promise<SyncResult> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, field: 'specialHours', error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: true, field: 'specialHours', skipped: true, reason: 'No GBP location linked' };
    }

    // Read special hours from database
    const specialHours = await prisma.business_hours_special_list.findMany({
      where: { tenant_id: tenantId },
      orderBy: { date: 'asc' },
    });

    if (specialHours.length === 0) {
      return { success: true, field: 'specialHours', skipped: true, reason: 'No special hours configured' };
    }

    // Convert to GBP format — multi-day rows (end_date) expand into per-day
    // segments so Google renders concrete per-date ranges: a continuous open
    // span emits [open→24:00) on the start day, 00:00→24:00 on middle days
    // and 00:00→close on the end day; a closed span emits one isClosed period
    // per covered date.
    const nextIsoDay = (iso: string) => {
      const d = new Date(`${iso}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString().slice(0, 10);
    };
    const toGbpDate = (iso: string) => {
      const [year, month, day] = iso.split('-').map(Number);
      return { year, month, day };
    };

    const gbpSpecialPeriods: any[] = [];
    for (const s of specialHours) {
      // date is stored UTC-midnight for the tenant-tz calendar date — read the
      // ISO slice, not server-local getters (off-by-one on non-UTC hosts).
      const iso = s.date.toISOString().slice(0, 10); // YYYY-MM-DD
      const endIso = s.end_date ? s.end_date.toISOString().slice(0, 10) : null;
      const spansDays = !!endIso && endIso > iso;
      const lastDay = spansDays ? endIso : iso;

      if (s.isClosed) {
        for (let d = iso; d <= lastDay && gbpSpecialPeriods.length < 200; d = nextIsoDay(d)) {
          gbpSpecialPeriods.push({ startDate: toGbpDate(d), isClosed: true });
        }
        continue;
      }

      if (!spansDays) {
        const period: any = {
          startDate: toGbpDate(iso),
          openTime: s.open || '00:00',
          closeTime: s.close || '23:59',
        };
        // Overnight special (close earlier than open) — endDate rolls to the
        // next calendar date or GBP reads a backwards window.
        if (s.open && s.close && s.close <= s.open) {
          period.endDate = toGbpDate(nextIsoDay(iso));
        }
        gbpSpecialPeriods.push(period);
        continue;
      }

      for (let d = iso; d <= lastDay && gbpSpecialPeriods.length < 200; d = nextIsoDay(d)) {
        gbpSpecialPeriods.push({
          startDate: toGbpDate(d),
          openTime: d === iso ? (s.open || '00:00') : '00:00',
          closeTime: d === lastDay ? (s.close || '23:59') : '24:00',
        });
      }
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=specialHours`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          specialHours: { specialHourPeriods: gbpSpecialPeriods },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync special hours:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, field: 'specialHours', error: `API error: ${response.status}` };
    }

    console.log(`[GBPBusinessInfoSync] Synced special business hours for tenant ${tenantId} (${gbpSpecialPeriods.length} periods)`);
    return { success: true, field: 'specialHours' };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing special hours:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, field: 'specialHours', error: error.message };
  }
}

/**
 * Sync all business info to Google in one call
 * More efficient than individual calls
 */
export async function syncAllBusinessInfo(
  tenantId: string,
  info: BusinessInfo & CategoryInfo
): Promise<FullSyncResult> {
  const results: SyncResult[] = [];
  const syncedFields: string[] = [];
  const failedFields: string[] = [];
  const skippedFields: string[] = [];

  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return {
        success: false,
        results: [{ success: false, field: 'all', error: 'No valid access token' }],
        syncedFields: [],
        failedFields: ['all'],
        skippedFields: [],
      };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return {
        success: true,
        results: [{ success: true, field: 'all', skipped: true, reason: 'No GBP location linked' }],
        syncedFields: [],
        failedFields: [],
        skippedFields: ['all'],
      };
    }

    // Build update mask and payload
    const updateMaskParts: string[] = [];
    const payload: any = {};

    if (info.name) {
      updateMaskParts.push('title');
      payload.title = info.name;
    }

    if (info.phone) {
      updateMaskParts.push('phoneNumbers');
      payload.phoneNumbers = { primaryPhone: info.phone };
    }

    if (info.website) {
      updateMaskParts.push('websiteUri');
      payload.websiteUri = info.website;
    }

    if (info.address) {
      updateMaskParts.push('storefrontAddress');
      payload.storefrontAddress = {
        addressLines: info.address.addressLines || [],
        locality: info.address.locality,
        administrativeArea: info.address.administrativeArea,
        postalCode: info.address.postalCode,
        regionCode: info.address.regionCode || 'US',
      };
    }

    if (info.description) {
      updateMaskParts.push('profile');
      payload.profile = { description: info.description };
    }

    if (info.primaryCategoryId) {
      updateMaskParts.push('categories');
      payload.categories = {
        primaryCategory: { name: info.primaryCategoryId },
      };
      if (info.secondaryCategoryIds && info.secondaryCategoryIds.length > 0) {
        payload.categories.additionalCategories = info.secondaryCategoryIds.map(id => ({ name: id }));
      }
    }

    if (updateMaskParts.length === 0) {
      return {
        success: true,
        results: [{ success: true, field: 'all', skipped: true, reason: 'No fields to sync' }],
        syncedFields: [],
        failedFields: [],
        skippedFields: ['all'],
      };
    }

    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?updateMask=${updateMaskParts.join(',')}`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to sync all business info:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      
      return {
        success: false,
        results: [{ success: false, field: 'all', error: `API error: ${response.status} - ${error}` }],
        syncedFields: [],
        failedFields: updateMaskParts,
        skippedFields: [],
      };
    }

    console.log(`[GBPBusinessInfoSync] Synced all business info for tenant ${tenantId}:`, updateMaskParts);

    // Record sync timestamp
    await recordSyncTimestamp(tenantId, updateMaskParts);

    // Sync business hours (gated by storefront type + hours display + GBP capability)
    const { isGBPHoursSyncAllowed } = await import('../lib/google/capability-gate');
    const hoursAllowed = await isGBPHoursSyncAllowed(tenantId);

    if (hoursAllowed) {
      const hoursResult = await syncBusinessHours(tenantId);
      results.push(hoursResult);
      if (hoursResult.success && !hoursResult.skipped) {
        syncedFields.push('regularHours');
      } else if (!hoursResult.success) {
        failedFields.push('regularHours');
      } else {
        skippedFields.push('regularHours');
      }

      // Sync special hours (separate API call)
      const specialResult = await syncSpecialHours(tenantId);
      results.push(specialResult);
      if (specialResult.success && !specialResult.skipped) {
        syncedFields.push('specialHours');
      } else if (!specialResult.success) {
        failedFields.push('specialHours');
      } else {
        skippedFields.push('specialHours');
      }
    } else {
      console.log(`[GBPBusinessInfoSync] Skipping hours sync for tenant ${tenantId} — not allowed by capability gate`);
      skippedFields.push('regularHours', 'specialHours');
    }

    return {
      success: true,
      results: [...updateMaskParts.map(field => ({ success: true, field })), ...results.slice(-2)],
      syncedFields: [...updateMaskParts, ...syncedFields.filter(f => f === 'regularHours' || f === 'specialHours')],
      failedFields: [...failedFields.filter(f => f === 'regularHours' || f === 'specialHours')],
      skippedFields: [...skippedFields.filter(f => f === 'regularHours' || f === 'specialHours')],
    };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error syncing all business info:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return {
      success: false,
      results: [{ success: false, field: 'all', error: error.message }],
      syncedFields: [],
      failedFields: ['all'],
      skippedFields: [],
    };
  }
}

/**
 * Record sync timestamp in tenant metadata
 */
async function recordSyncTimestamp(tenantId: string, fields: string[]): Promise<void> {
  try {
    // Update tenant_business_profiles_list with sync timestamp
    await prisma.tenant_business_profiles_list.updateMany({
      where: { tenant_id: tenantId },
      data: {
        updated_at: new Date(),
      }
    });

    console.log(`[GBPBusinessInfoSync] Recorded sync timestamp for tenant ${tenantId}`);
  } catch (error) {
    logger.error(`[GBPBusinessInfoSync] Error recording sync timestamp:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
  }
}

/**
 * Get sync status for a tenant
 */
export async function getSyncStatus(tenantId: string): Promise<{
  hasGBPConnection: boolean;
  hasLinkedLocation: boolean;
  lastSyncedAt: Date | null;
  canSync: boolean;
}> {
  try {
    // Check unified OAuth token store first
    const account = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      include: { google_oauth_tokens_list: { where: { provider: 'gbp' }, take: 1 } },
    });

    // Fallback to legacy tenants table
    let hasLegacyToken = false;
    if (account?.google_oauth_tokens_list.length === 0) {
      const tenant = await prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { google_business_access_token: true }
      });
      hasLegacyToken = !!tenant?.google_business_access_token;
    }

    const hasGBPConnection = !!(account?.google_oauth_tokens_list.length || hasLegacyToken);

    const locationId = await getLinkedLocation(tenantId);

    const businessProfile = await prisma.tenant_business_profiles_list.findFirst({
      where: { tenant_id: tenantId },
      select: {
        updated_at: true,
      }
    });

    return {
      hasGBPConnection,
      hasLinkedLocation: !!locationId,
      lastSyncedAt: businessProfile?.updated_at || null,
      canSync: hasGBPConnection && !!locationId,
    };
  } catch (error) {
    logger.error(`[GBPBusinessInfoSync] Error getting sync status:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return {
      hasGBPConnection: false,
      hasLinkedLocation: false,
      lastSyncedAt: null,
      canSync: false,
    };
  }
}

// ============================================================================
// READ FROM GOOGLE - Fetch current data from Google Business Profile
// ============================================================================

export interface GoogleBusinessData {
  name: string | null;
  phone: string | null;
  website: string | null;
  address: {
    street: string | null;
    city: string | null;
    state: string | null;
    zip: string | null;
    country: string | null;
    formatted: string | null;
  } | null;
  description: string | null;
  categories: {
    primary: { id: string; name: string } | null;
    secondary: { id: string; name: string }[];
  };
  openInfo: {
    status: 'OPEN' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY' | null;
    canReopen: boolean | null;
    openingDate: string | null;
  } | null;
  regularHours: {
    periods: Array<{
      openDay: string;
      openTime: string;
      closeDay: string;
      closeTime: string;
    }>;
  } | null;
  metadata: {
    hasVoiceOfMerchant: boolean;
    canModifyServiceList: boolean;
    canHaveFoodMenus: boolean;
  } | null;
  lastFetchedAt: string;
}

export interface ComparisonField {
  field: string;
  label: string;
  localValue: string | null;
  googleValue: string | null;
  status: 'synced' | 'local_only' | 'google_only' | 'conflict' | 'not_set';
  canSync: boolean;
}

export interface ComparisonResult {
  success: boolean;
  fields: ComparisonField[];
  summary: {
    synced: number;
    conflicts: number;
    localOnly: number;
    googleOnly: number;
    notSet: number;
  };
  googleData: GoogleBusinessData | null;
  error?: string;
}

/**
 * Read current business data from Google Business Profile
 */
export async function readFromGoogle(tenantId: string): Promise<{
  success: boolean;
  data: GoogleBusinessData | null;
  error?: string;
}> {
  try {
    const accessToken = await getValidAccessToken(tenantId);
    if (!accessToken) {
      return { success: false, data: null, error: 'No valid access token' };
    }

    const locationId = await getLinkedLocation(tenantId);
    if (!locationId) {
      return { success: false, data: null, error: 'No GBP location linked' };
    }

    // Fetch location data from Google
    const response = await gbpFetch(
      `${GBP_BUSINESS_INFORMATION_BASE}/locations/${locationId}?readMask=name,title,phoneNumbers,websiteUri,storefrontAddress,profile,categories,openInfo,regularHours,metadata`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      const error = await response.text();
      logger.error(`[GBPBusinessInfoSync] Failed to read from Google:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, data: null, error: `API error: ${response.status}` };
    }

    const googleLocation = await response.json() as {
      title?: string;
      phoneNumbers?: { primaryPhone?: string };
      websiteUri?: string;
      storefrontAddress?: {
        addressLines?: string[];
        locality?: string;
        administrativeArea?: string;
        postalCode?: string;
        regionCode?: string;
      };
      profile?: { description?: string };
      categories?: {
        primaryCategory?: { name?: string; displayName?: string };
        additionalCategories?: Array<{ name?: string; displayName?: string }>;
      };
      openInfo?: {
        status?: string;
        canReopen?: boolean;
        openingDate?: { year?: number; month?: number; day?: number };
      };
      regularHours?: {
        periods?: Array<{
          openDay?: string;
          openTime?: { hours?: number; minutes?: number };
          closeDay?: string;
          closeTime?: { hours?: number; minutes?: number };
        }>;
      };
      metadata?: {
        hasVoiceOfMerchant?: boolean;
        canModifyServiceList?: boolean;
        canHaveFoodMenus?: boolean;
      };
    };

    // Parse the response into our standard format
    const data: GoogleBusinessData = {
      name: googleLocation.title || null,
      phone: googleLocation.phoneNumbers?.primaryPhone || null,
      website: googleLocation.websiteUri || null,
      address: googleLocation.storefrontAddress ? {
        street: googleLocation.storefrontAddress.addressLines?.join(', ') || null,
        city: googleLocation.storefrontAddress.locality || null,
        state: googleLocation.storefrontAddress.administrativeArea || null,
        zip: googleLocation.storefrontAddress.postalCode || null,
        country: googleLocation.storefrontAddress.regionCode || null,
        formatted: formatAddressFromGoogle(googleLocation.storefrontAddress),
      } : null,
      description: googleLocation.profile?.description || null,
      categories: {
        primary: googleLocation.categories?.primaryCategory ? {
          id: googleLocation.categories.primaryCategory.name || '',
          name: googleLocation.categories.primaryCategory.displayName || googleLocation.categories.primaryCategory.name || '',
        } : null,
        secondary: (googleLocation.categories?.additionalCategories || []).map((cat: any) => ({
          id: cat.name || '',
          name: cat.displayName || cat.name || '',
        })),
      },
      openInfo: googleLocation.openInfo ? {
        status: (googleLocation.openInfo.status as 'OPEN' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY') || null,
        canReopen: googleLocation.openInfo.canReopen || null,
        openingDate: googleLocation.openInfo.openingDate ? 
          `${googleLocation.openInfo.openingDate.year}-${googleLocation.openInfo.openingDate.month}-${googleLocation.openInfo.openingDate.day}` : null,
      } : null,
      regularHours: googleLocation.regularHours ? {
        periods: (googleLocation.regularHours.periods || []).map((p: any) => ({
          openDay: p.openDay || '',
          openTime: p.openTime?.hours ? `${p.openTime.hours}:${p.openTime.minutes || '00'}` : '',
          closeDay: p.closeDay || '',
          closeTime: p.closeTime?.hours ? `${p.closeTime.hours}:${p.closeTime.minutes || '00'}` : '',
        })),
      } : null,
      metadata: googleLocation.metadata ? {
        hasVoiceOfMerchant: googleLocation.metadata.hasVoiceOfMerchant || false,
        canModifyServiceList: googleLocation.metadata.canModifyServiceList || false,
        canHaveFoodMenus: googleLocation.metadata.canHaveFoodMenus || false,
      } : null,
      lastFetchedAt: new Date().toISOString(),
    };

    console.log(`[GBPBusinessInfoSync] Read data from Google for tenant ${tenantId}`);
    return { success: true, data };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error reading from Google:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return { success: false, data: null, error: error.message };
  }
}

/**
 * Compare local data with Google data
 */
export async function compareWithGoogle(tenantId: string): Promise<ComparisonResult> {
  try {
    // Read from Google
    const googleResult = await readFromGoogle(tenantId);
    if (!googleResult.success || !googleResult.data) {
      return {
        success: false,
        fields: [],
        summary: { synced: 0, conflicts: 0, localOnly: 0, googleOnly: 0, notSet: 0 },
        googleData: null,
        error: googleResult.error,
      };
    }

    const googleData = googleResult.data;

    // Get local data
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: {
        name: true,
        location_status: true,
      }
    });

    const businessProfile = await prisma.tenant_business_profiles_list.findFirst({
      where: { tenant_id: tenantId },
    });

    // Compare fields
    const fields: ComparisonField[] = [];

    // Business Name
    fields.push(compareField(
      'name',
      'Business Name',
      businessProfile?.business_name || tenant?.name || null,
      googleData.name,
      true
    ));

    // Phone
    fields.push(compareField(
      'phone',
      'Phone Number',
      businessProfile?.phone_number || null,
      googleData.phone,
      true
    ));

    // Website
    fields.push(compareField(
      'website',
      'Website',
      businessProfile?.website || null,
      googleData.website,
      true
    ));

    // Address
    const localAddress = businessProfile?.address_line1 && businessProfile?.city && businessProfile?.state
      ? `${businessProfile.address_line1}, ${businessProfile.city}, ${businessProfile.state} ${businessProfile.postal_code || ''}`
      : null;
    fields.push(compareField(
      'address',
      'Address',
      localAddress,
      googleData.address?.formatted || null,
      true
    ));

    // Description
    fields.push(compareField(
      'description',
      'Description',
      businessProfile?.business_description || null,
      googleData.description,
      true
    ));

    // Primary Category
    fields.push(compareField(
      'primaryCategory',
      'Primary Category',
      businessProfile?.gbp_category_name || null,
      googleData.categories.primary?.name || null,
      true
    ));

    // Store Status
    const localStatus = mapLocalStatusToGoogle(tenant?.location_status as any);
    fields.push(compareField(
      'storeStatus',
      'Store Status',
      localStatus,
      googleData.openInfo?.status || null,
      true
    ));

    // Calculate summary
    const summary = {
      synced: fields.filter(f => f.status === 'synced').length,
      conflicts: fields.filter(f => f.status === 'conflict').length,
      localOnly: fields.filter(f => f.status === 'local_only').length,
      googleOnly: fields.filter(f => f.status === 'google_only').length,
      notSet: fields.filter(f => f.status === 'not_set').length,
    };

    return {
      success: true,
      fields,
      summary,
      googleData,
    };
  } catch (error: any) {
    logger.error(`[GBPBusinessInfoSync] Error comparing with Google:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return {
      success: false,
      fields: [],
      summary: { synced: 0, conflicts: 0, localOnly: 0, googleOnly: 0, notSet: 0 },
      googleData: null,
      error: error.message,
    };
  }
}

/**
 * Helper: Compare a single field
 */
function compareField(
  field: string,
  label: string,
  localValue: string | null,
  googleValue: string | null,
  canSync: boolean
): ComparisonField {
  // Normalize values for comparison
  const normalizedLocal = normalizeValue(localValue);
  const normalizedGoogle = normalizeValue(googleValue);

  let status: ComparisonField['status'];

  if (!normalizedLocal && !normalizedGoogle) {
    status = 'not_set';
  } else if (normalizedLocal && !normalizedGoogle) {
    status = 'local_only';
  } else if (!normalizedLocal && normalizedGoogle) {
    status = 'google_only';
  } else if (normalizedLocal === normalizedGoogle) {
    status = 'synced';
  } else {
    status = 'conflict';
  }

  return {
    field,
    label,
    localValue,
    googleValue,
    status,
    canSync,
  };
}

/**
 * Helper: Normalize value for comparison
 */
function normalizeValue(value: string | null): string | null {
  if (!value) return null;
  return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Helper: Format address from Google response
 */
function formatAddressFromGoogle(address: any): string | null {
  if (!address) return null;
  const parts = [
    address.addressLines?.join(', '),
    address.locality,
    address.administrativeArea,
    address.postalCode,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

/**
 * Helper: Map local status to Google status string
 */
function mapLocalStatusToGoogle(status: string | null): string | null {
  switch (status) {
    case 'active':
      return 'OPEN';
    case 'inactive':
      return 'CLOSED_TEMPORARILY';
    case 'closed':
      return 'CLOSED_PERMANENTLY';
    default:
      return null;
  }
}
