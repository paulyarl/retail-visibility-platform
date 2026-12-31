import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { publicUnifiedCapabilityService } from '@/services/PublicUnifiedCapabilityService'
import { contextAwareCacheService } from '@/services/contextAwareCacheService'

export async function POST(req: Request) {
  try {
    const secret = process.env.REVALIDATE_SECRET || ''
    const hdr = req.headers.get('x-revalidate-secret') || ''
    if (!secret || hdr !== secret) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }

    const body = await req.json().catch(() => ({})) as { tenantId?: string, paths?: string[] }
    const tenantId = body?.tenantId
    const paths = Array.isArray(body?.paths) ? body.paths : []

    if (!tenantId) {
      return NextResponse.json({ error: 'tenantId_required' }, { status: 400 })
    }

    // Default set of public paths to refresh
    const defaults = [
      `/t/${tenantId}`,
      `/t/${tenantId}/items`,
      `/t/${tenantId}/categories`,
      `/t/${tenantId}/feed-validation`,
    ]

    const targets = [...new Set([...(paths || []), ...defaults])]
    for (const p of targets) {
      try { revalidatePath(p) } catch {}
    }

    // The unified-capability state (layouts, option flags) is kept in this
    // process's capCache Map — server-side fetches of /directory, /tenant and
    // /products read it, so config flips surface only after it is cleared.
    await publicUnifiedCapabilityService.invalidateTenantCapabilities(tenantId).catch(() => {})

    // Sweep the per-tenant hours caches used by SSR page renders (the API
    // calls this route after an hours/special-hours write). Patterns match the
    // semantic cacheKey prefixes across every context manager.
    const hoursPatterns = [
      `business-hours-${tenantId}*`,
      `business-hours-special-${tenantId}*`,
      `tenant-business-hours-${tenantId}*`,
      `public-business-hours-${tenantId}*`,
      `tenant-hours-${tenantId}*`,
      `tenant-store-status-${tenantId}*`,
      `store-status-${tenantId}*`,
      `hours-status-v2-${tenantId}*`,
      `hours-status-${tenantId}*`,
      `business-hours-v2-${tenantId}*`,
    ]
    for (const pattern of hoursPatterns) {
      try { await contextAwareCacheService.removeByPattern(pattern) } catch {}
    }
    // Directory consolidated payloads are cached per slug — clear any slug
    // referenced by the revalidated paths.
    for (const p of targets) {
      const m = /^\/directory\/([^/?#]+)/.exec(p)
      if (m) {
        try { await contextAwareCacheService.removeByPattern(`directory-consolidated-${m[1]}*`) } catch {}
      }
    }

    return NextResponse.json({ success: true, revalidated: targets, capabilities: tenantId }, { status: 200 })
  } catch (e) {
    return NextResponse.json({ error: 'revalidate_failed' }, { status: 500 })
  }
}
