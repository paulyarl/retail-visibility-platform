import { prisma } from '../prisma';
import { logger } from '../logger';
import { usStateTimezone } from '../lib/us-timezone';
import CacheService, { CacheKeys } from '../lib/cache-service';
import { memoryCache, cacheKeys } from './cache';

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function normalizePeriodDay(day: unknown): string | undefined {
  if (typeof day === 'number') return DAY_NAMES[day];
  if (typeof day === 'string') {
    const lower = day.toLowerCase();
    return DAY_NAMES.includes(lower) ? lower : undefined;
  }
  return undefined;
}

/**
 * Builds combined business hours object for business profile storage
 * Combines regular hours from business_hours_list with special hours from business_hours_special_list
 */
export async function buildCombinedHoursObject(tenantId: string): Promise<any | null> {
  try {
    // Get regular hours
    const regularHours = await prisma.business_hours_list.findUnique({
      where: { tenant_id: tenantId },
    });

    // Get special hours
    const specialHours = await prisma.business_hours_special_list.findMany({
      where: { tenant_id: tenantId },
      orderBy: { date: 'asc' },
    });

    if (!regularHours && specialHours.length === 0) {
      return null; // No hours data at all
    }

    const combinedHours: any = {};

    // Add timezone if available
    if (regularHours?.timezone) {
      combinedHours.timezone = regularHours.timezone;
    }

    // Add regular hours (convert periods array to day objects)
    if (regularHours?.periods) {
      const periods = regularHours.periods as any[];
      if (Array.isArray(periods)) {
        // Convert periods array to day-based structure. Periods arrive with
        // numeric days (0=Sunday, Google) or day-name strings (MONDAY).
        periods.forEach((period: any) => {
          const dayName = normalizePeriodDay(period?.day);
          if (dayName && !period?.closed && !combinedHours[dayName]) {
            combinedHours[dayName] = {
              open: period.open,
              close: period.close,
            };
          }
        });
      }
    }

    // Add special hours
    if (specialHours.length > 0) {
      combinedHours.special = specialHours.map((sh: any) => ({
        date: sh.date.toISOString().slice(0, 10), // YYYY-MM-DD format
        end_date: sh.end_date ? sh.end_date.toISOString().slice(0, 10) : null,
        open: sh.open,
        close: sh.close,
        isClosed: sh.isClosed,
        note: sh.note,
        period_index: sh.period_index,
        holiday_key: sh.holiday_key,
        occasion_label: sh.occasion_label,
        recurs_annually: sh.recurs_annually,
      }));
    }

    return Object.keys(combinedHours).length > 0 ? combinedHours : null;
  } catch (error) {
    logger.error('[buildCombinedHoursObject] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return null;
  }
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export function parseProfileHoursToPeriods(hours: any): any[] {
  if (!hours || typeof hours !== 'object') return [];
  const fallbackPeriods: any[] = [];
  for (const day of DAYS) {
    const h = hours[day];
    if (h && typeof h === 'object' && !h.closed && h.open && h.close) {
      fallbackPeriods.push({ day: day.toUpperCase(), open: h.open, close: h.close });
    } else if (typeof h === 'string' && h.toLowerCase() !== 'closed') {
      const match = h.match(/(\d{1,2}:\d{2}\s*[AP]M)\s*-\s*(\d{1,2}:\d{2}\s*[AP]M)/i);
      if (match) {
        fallbackPeriods.push({ day: day.toUpperCase(), open: match[1].trim(), close: match[2].trim() });
      }
    }
  }
  return fallbackPeriods;
}

/**
 * Canonical hours resolver shared by the public and private status endpoints.
 * Canonical source is business_hours_list; when it has no saved periods the
 * chain falls back to the seed listing's business_hours blob, then the
 * business profile hours blob (unclaimed directory seeds live there — the
 * public status endpoint used to read business_hours_list alone and reported
 * every seed 'Closed'). The timezone comes from whichever source supplied
 * hours; if none carries one it's inferred from the listing's state before
 * the America/New_York default.
 */
export async function getTenantBusinessHours(tenantId: string): Promise<{ timezone: string; periods: any[] }> {
  const row = await prisma.business_hours_list.findUnique({ where: { tenant_id: tenantId } });
  let timezone: string | null = row?.timezone || null;
  let periods: any[] = (row?.periods as any) || [];
  let listingState: string | null | undefined;

  if (periods.length === 0) {
    const listing = await prisma.directory_listings_list.findFirst({
      where: { tenant_id: tenantId, directory_presence_seeds: { isNot: null } }
    });
    listingState = listing?.state;
    const listingHours = listing?.business_hours as any;
    if (listingHours && typeof listingHours === 'object') {
      periods = parseProfileHoursToPeriods(listingHours);
      timezone = listingHours.timezone || timezone;
    }

    if (periods.length === 0) {
      const profile = await prisma.tenant_business_profiles_list.findUnique({
        where: { tenant_id: tenantId },
        select: { hours: true },
      });
      const profileHours = profile?.hours as any;
      if (profileHours && typeof profileHours === 'object') {
        periods = parseProfileHoursToPeriods(profileHours);
        timezone = profileHours.timezone || timezone;
      }
    }
  }

  if (!timezone) {
    if (listingState === undefined) {
      const listing = await prisma.directory_listings_list.findFirst({
        where: { tenant_id: tenantId },
        select: { state: true },
      });
      listingState = listing?.state;
    }
    timezone = usStateTimezone(listingState) || 'America/New_York';
  }

  return { timezone, periods };
}

/**
 * Updates the business profile's hours field with combined hours data
 * Only updates existing profiles, doesn't create new ones
 */
export async function updateBusinessProfileHours(tenantId: string): Promise<void> {
  try {
    const combinedHours = await buildCombinedHoursObject(tenantId);

    // Only update if profile exists
    const existingProfile = await prisma.tenant_business_profiles_list.findUnique({
      where: { tenant_id: tenantId },
    });

    if (existingProfile) {
      await prisma.tenant_business_profiles_list.update({
        where: { tenant_id: tenantId },
        data: {
          hours: combinedHours,
          updated_at: new Date(),
        },
      });
      console.log(`[updateBusinessProfileHours] Updated business profile hours for tenant ${tenantId}`);
    } else {
      console.log(`[updateBusinessProfileHours] No business profile found for tenant ${tenantId}, skipping hours update`);
    }
  } catch (error) {
    logger.error('[updateBusinessProfileHours] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
  }
}

/**
 * Clear every API-side cache that can hold a tenant's hours/status verdict.
 * The public status endpoint (`GET /api/public/tenant/:tenantId/business-hours/status`)
 * caches in `memoryCache` (per-process) and the authenticated/alias status
 * endpoints cache through CacheService (Redis + fallback) — both must be
 * dropped on any hours write so the next read reflects the save immediately
 * instead of waiting out the TTL.
 */
export async function invalidateBusinessHoursCaches(tenantId: string): Promise<void> {
  try {
    memoryCache.delete(cacheKeys.businessHoursStatus(tenantId));
    memoryCache.delete(cacheKeys.businessHoursData(tenantId));
    await Promise.all([
      CacheService.del(CacheKeys.BUSINESS_HOURS(tenantId)),
      CacheService.del(CacheKeys.BUSINESS_HOURS_STATUS(tenantId)),
    ]);
  } catch (error) {
    logger.error('[invalidateBusinessHoursCaches] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
  }
}

/**
 * Mirror the canonical hours (business_hours_list + business_hours_special_list)
 * onto the tenant's directory listing. directory_listings_list.business_hours
 * backs directory search's open-now chip/filter and the consolidated listing
 * payload, and was otherwise only refreshed by an explicit profile sync or
 * republish. Returns the listing slug (for web cache revalidation).
 */
export async function syncDirectoryListingHours(tenantId: string): Promise<string | null> {
  try {
    const [row, specials, listing] = await Promise.all([
      prisma.business_hours_list.findUnique({ where: { tenant_id: tenantId } }),
      prisma.business_hours_special_list.findMany({
        where: { tenant_id: tenantId },
        orderBy: [{ date: 'asc' }, { period_index: 'asc' }],
      }),
      prisma.directory_listings_list.findFirst({
        where: { tenant_id: tenantId },
        select: { slug: true, business_hours: true },
      }),
    ]);

    if (!listing) return null;

    const periods = Array.isArray(row?.periods) ? (row!.periods as any[]) : [];
    const existing = (listing.business_hours && typeof listing.business_hours === 'object')
      ? { ...(listing.business_hours as Record<string, any>) }
      : {};

    const listingHours: Record<string, any> = { ...existing };
    delete listingHours.special;

    if (row?.timezone) listingHours.timezone = row.timezone;

    if (periods.length > 0) {
      for (const day of DAY_NAMES) delete listingHours[day];
      for (const period of periods) {
        const dayName = normalizePeriodDay(period?.day);
        if (!dayName || period?.closed || !period?.open || !period?.close) continue;
        if (!listingHours[dayName]) listingHours[dayName] = { open: period.open, close: period.close };
      }
      listingHours.periods = periods;
    }

    if (specials.length > 0) {
      listingHours.special = specials.map((sh: any) => ({
        date: sh.date.toISOString().slice(0, 10),
        endDate: sh.end_date ? sh.end_date.toISOString().slice(0, 10) : null,
        open: sh.open,
        close: sh.close,
        isClosed: sh.isClosed,
        note: sh.note,
        holidayKey: sh.holiday_key,
        occasionLabel: sh.occasion_label,
      }));
    }

    await prisma.$executeRaw`
      UPDATE directory_listings_list
      SET business_hours = ${JSON.stringify(listingHours)}::jsonb,
          updated_at = now()
      WHERE tenant_id = ${tenantId}
    `;
    return listing.slug || null;
  } catch (error) {
    logger.error('[syncDirectoryListingHours] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return null;
  }
}
