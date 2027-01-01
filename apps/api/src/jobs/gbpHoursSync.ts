import { randomUUID } from 'crypto'
import { prisma } from '../prisma'
import { audit } from '../audit'
import { gbpFetch, GBP_BUSINESS_INFORMATION_BASE } from '../lib/google/gbp-transport'
import { usStateTimezone } from '../lib/us-timezone'

export type GbpHoursPayload = {
  tenantId: string
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

export async function runGbpHoursSync(payload: GbpHoursPayload) {
  const { tenantId } = payload
  // Load platform hours (source of truth). The scaffold row resolves the
  // business's zone from its listing state before the Eastern last resort.
  const listing = await prisma.directory_listings_list.findFirst({
    where: { tenant_id: tenantId },
    select: { state: true },
  })
  const hours = await prisma.business_hours_list.upsert({
    where: { tenant_id: tenantId },
    update: {},
    create: {
      id: randomUUID(),
      tenant_id: tenantId,
      timezone: usStateTimezone(listing?.state) || 'America/New_York',
      periods: [] as any,
      updated_at: new Date(),
    },
  })
  const specials = await prisma.business_hours_special_list.findMany({ where: { tenant_id: tenantId } })

  // Build GBP payload (shape simplified)
  // Note: GBP supports multiple special hour periods per date.
  // Multi-day rows (end_date) expand to per-day segments — Google's language:
  // start day open→24:00, middle days 00:00→24:00, end day 00:00→close;
  // a closed span emits one closed row per covered date.
  const nextIsoDay = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 1)
    return d.toISOString().slice(0, 10)
  }
  const expandedSpecials = specials.flatMap((s) => {
    const iso = s.date.toISOString().slice(0, 10)
    const endIso = s.end_date ? s.end_date.toISOString().slice(0, 10) : null
    if (!endIso || endIso <= iso) {
      return [{
        date: iso, isClosed: s.isClosed,
        openTime: s.open || undefined, closeTime: s.close || undefined,
        note: s.note || undefined,
      }]
    }
    const rows: any[] = []
    for (let d = iso; d <= endIso && rows.length < 62; d = nextIsoDay(d)) {
      const first = d === iso
      const last = d === endIso
      rows.push({
        date: d,
        isClosed: s.isClosed,
        openTime: s.isClosed ? undefined : (first ? s.open || undefined : '00:00'),
        closeTime: s.isClosed ? undefined : (last ? s.close || undefined : '24:00'),
        note: first ? s.note || undefined : undefined,
      })
    }
    return rows
  })
  const gbpPayload = {
    regularHours: {
      periods: (hours.periods as any[]).map((p: any) => ({ day: p.day, openTime: p.open, closeTime: p.close })),
    },
    specialHours: expandedSpecials,
    timezone: hours.timezone,
  }

  // Attempt a real call if configured
  const base = process.env.GOOGLE_BUSINESS_API_URL || GBP_BUSINESS_INFORMATION_BASE.replace(/\/v1$/, '')
  const realCall = String(process.env.GBP_HOURS_REAL_CALL || '').toLowerCase() === 'true'
  const locationName = process.env.GBP_LOCATION_NAME // e.g. accounts/123/locations/456
  const accessToken = process.env.GBP_ACCESS_TOKEN // ideally retrieved per-tenant; env for pilot simplicity

  let attempt = (hours.sync_attempts || 0) + 1
  let lastError: string | null = null

  for (let i = 0; i < 5; i++) {
    try {
      if (realCall && locationName && accessToken) {
        const url = `${base.replace(/\/$/, '')}/v1/${locationName}?updateMask=regularHours,specialHours,locationTimeZone`
        const body = {
          regularHours: gbpPayload.regularHours,
          specialHours: {
            specialHourPeriods: gbpPayload.specialHours.map((s: any) => ({
              startDate: s.date,
              openTime: s.openTime,
              endDate: s.date,
              closeTime: s.closeTime,
              closed: s.isClosed,
            })),
          },
          locationTimeZone: gbpPayload.timezone,
        }
        const res = await gbpFetch(url, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        })
        if (!res.ok) {
          const txt = await res.text().catch(() => res.statusText)
          throw new Error(`GBP_PATCH_failed ${res.status} ${txt}`)
        }
      } else {
        // simulate network latency when real call disabled/missing config
        await sleep(150)
      }

      await prisma.business_hours_list.update({
        where: { tenant_id: tenantId },
        data: { last_synced_at: new Date(), sync_attempts: attempt, last_error: null, updated_at: new Date() },
      })

      try {
        await audit({ tenantId, actor: null, action: 'sync', payload: { entity: 'gbp.hours', ok: true } as any })
      } catch {}

      return { ok: true }
    } catch (e: any) {
      lastError = String(e?.message || e)
      const backoff = Math.min(1000 * Math.pow(2, i), 8000)
      await sleep(backoff)
    }
  }

  await prisma.business_hours_list.update({ where: { tenant_id: tenantId }, data: { sync_attempts: attempt, last_error: lastError, updated_at: new Date() } })
  try {
    await audit({ tenantId, actor: null, action: 'sync', payload: { entity: 'gbp.hours', ok: false, error: lastError } as any })
  } catch {}
  return { ok: false, error: lastError }
}
