/**
 * Visitor-header forwarding for the server-side resolve + track calls.
 *
 * The short-URL redirect pages (/q/, /r/, /rb/, /rc/, /r/pr/, /cf/, /i/, /r/seed/)
 * are Next.js server components that call the API's resolve+track endpoints
 * with a server-side fetch. Without forwarding, the API records the fetch's
 * own UA ("node") — every scan lands as device 'unknown', referrer null,
 * geo null. Passing these through keeps the visitor's real metadata on the
 * qr_scan_events row.
 *
 * Server-only — reads the incoming request headers via next/headers.
 */

import { headers } from 'next/headers';

const FORWARDED_HEADERS = [
  'user-agent',
  'referer',
  'x-forwarded-for',
  'x-real-ip',
  // Edge geo headers (Vercel / Cloudflare) — read by scanGeoFromRequest on
  // the API side.
  'x-vercel-ip-country',
  'x-vercel-ip-city',
  'cf-ipcountry',
  'cf-ipcity',
] as const;

export async function scanTrackingHeaders(): Promise<Record<string, string>> {
  try {
    const incoming = await headers();
    const out: Record<string, string> = {};
    for (const name of FORWARDED_HEADERS) {
      const value = incoming.get(name);
      if (value) out[name] = value;
    }
    return out;
  } catch {
    // headers() throws outside a request scope — tracking still proceeds,
    // just without forwarded visitor metadata.
    return {};
  }
}
