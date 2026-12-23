/**
 * Claim QR short-URL redirect helper
 *
 * Shared resolve + track + redirect logic for the /q/, /qw/, /qs/ short-URL
 * pages. Each page is a thin wrapper that passes its delivery surface; the
 * surface is a typed `ClaimQrSurface` so per-surface scan tracking can never
 * drift (no free-string surface param to mistype).
 *
 * Flow:
 *   1. Resolve the 6-char short code → claim token via the combined
 *      /api/public/qr/claim-scan endpoint (records the qr_scan_events row
 *      with the correct surface in the same request).
 *   2. notFound() if the code is invalid / expired / consumed.
 *   3. redirect() to /place/claim/{token} — ABSOLUTE on the platform origin.
 *
 * The claim flow is a `public` surface (surface-class table,
 * `lib/storefront-routing.ts`): it lives on the platform host only, so the
 * target is emitted absolute. A host-relative redirect would keep the visitor
 * on whatever host the short link was opened on — serving the platform's claim
 * page under a tenant's custom domain, and 404ing outright on any host whose
 * allowlist refuses the target.
 *
 * `redirect()` and `notFound()` throw Next.js control-flow errors, so they
 * propagate up from this helper to the calling page component.
 */

import { redirect, notFound } from 'next/navigation';
import { platformOrigin } from '@/lib/storefront-routing';
import { scanTrackingHeaders } from '@/lib/scan-tracking-headers';
import { claimQrScanService, type ClaimQrSurface } from '@/services/ClaimQrScanService';

export async function resolveClaimQrAndRedirect(
  shortCode: string,
  surface: ClaimQrSurface,
): Promise<never> {
  const token = await claimQrScanService.resolveAndTrack(
    shortCode,
    surface,
    await scanTrackingHeaders(),
  );

  if (!token) {
    notFound();
  }

  redirect(`${platformOrigin()}/place/claim/${token}`);
}
