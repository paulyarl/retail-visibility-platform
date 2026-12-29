/**
 * Directory Share Scan Service
 *
 * Dedicated service for the /d/{shortCode} short-URL redirect page — the
 * compact link encoded by the "Scan to Share" QR on /directory/{slug}
 * entry pages. Calls the combined resolve + track API endpoint (GET
 * /api/public/qr/listing-scan/{shortCode}) which resolves the 6-char
 * claim-token short code to the seed's published listing slug AND records
 * a qr_scan_events row (surface 'directory') in one request, then returns
 * the slug so the page can redirect to /directory/{slug}.
 *
 * Mirrors ReportQrScanService for the share-QR family.
 */

import { PublicApiSingleton } from '@/providers/base/PublicApiSingleton';
import { AppContext, CacheIsolation } from '@/utils/contextCacheManager';
import { clientLogger } from '@/lib/client-logger';

export class DirectoryShareScanService extends PublicApiSingleton {
  protected defaultContext: AppContext = AppContext.SHOP;
  protected defaultIsolation: CacheIsolation = CacheIsolation.SHOP;

  private static instance: DirectoryShareScanService;

  private constructor() {
    super('directory-share-scan-service');
  }

  public static getInstance(): DirectoryShareScanService {
    if (!DirectoryShareScanService.instance) {
      DirectoryShareScanService.instance = new DirectoryShareScanService();
    }
    return DirectoryShareScanService.instance;
  }

  /**
   * Resolve a 6-char short code to the published listing slug, recording a
   * 'directory' QR scan event in the same request.
   * @param shortCode - The 6-char alphanumeric short code (e.g., "H7FZQJ")
   * @returns the listing slug or null if not found / unpublished / suppressed
   */
  async resolveAndTrack(
    shortCode: string,
    forwardHeaders?: Record<string, string>,
  ): Promise<string | null> {
    try {
      const normalized = shortCode.toUpperCase();
      const result = await this.makeDefaultRequest<any>(
        `/api/public/qr/listing-scan/${encodeURIComponent(normalized)}`,
        { headers: forwardHeaders },
        `directory-share-scan-${normalized}`,
        0,
        {
          context: AppContext.SHOP,
          isolation: CacheIsolation.SHOP,
        },
      );

      if (!result.success) {
        return null;
      }

      const responseData = result.data?.data || result.data;
      return responseData?.slug || null;
    } catch (error) {
      clientLogger.error('[DirectoryShareScanService] Failed to resolve + track short code:', { detail: error });
      return null;
    }
  }
}

export const directoryShareScanService = DirectoryShareScanService.getInstance();
export default DirectoryShareScanService;
