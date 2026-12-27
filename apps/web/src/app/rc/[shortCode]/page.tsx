import { resolveReportQrAndRedirect } from '@/lib/report-qr-redirect';

export const dynamic = 'force-dynamic';

/**
 * Claimed-listing report short link — /rc/{shortCode}.
 *
 * The post-claim sibling of /rb/{code} (banner): the report CTA on a claimed
 * business's /directory/{slug} listing encodes this short path when the seed
 * has a claim-token short code (the code→seed mapping outlives the consumed
 * claim token — /r/report-scan resolves regardless of token state). Records a
 * `report_claimed` scan — its own surface, outside both report_banner and the
 * operator report_delivery_* funnel — then redirects to /seed-report/{seedId}.
 */
export default async function ReportQrClaimedPage({
  params,
}: {
  params: Promise<{ shortCode: string }>;
}) {
  const { shortCode } = await params;
  // Surface 'claimed' → qr_scan_events surface 'report_claimed'
  return resolveReportQrAndRedirect(shortCode, 'claimed');
}
