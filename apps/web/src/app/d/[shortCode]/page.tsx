import { redirect, notFound } from 'next/navigation';
import { platformOrigin } from '@/lib/storefront-routing';
import { scanTrackingHeaders } from '@/lib/scan-tracking-headers';
import { directoryShareScanService } from '@/services/DirectoryShareScanService';

export const dynamic = 'force-dynamic';

/**
 * Directory share short link — /d/{shortCode}.
 *
 * The compact URL the "Scan to Share" QR on /directory/{slug} encodes instead
 * of the raw page URL — a shorter payload means fewer QR modules and a more
 * legible code (same trick as the report CTA's /rc/{code}).
 *
 * The API's resolve+track endpoint records the 'directory' surface scan
 * server-side, so the redirect target stays bare — no ?source=qr param,
 * which would double-count via the client-side useQrScanTracking hook.
 */
export default async function DirectorySharePage({
  params,
}: {
  params: Promise<{ shortCode: string }>;
}) {
  const { shortCode } = await params;

  const slug = await directoryShareScanService.resolveAndTrack(
    shortCode,
    await scanTrackingHeaders(),
  );

  if (!slug) {
    notFound();
  }

  // /directory is a `directory`-class surface — platform origin.
  redirect(`${platformOrigin()}/directory/${slug}`);
}
