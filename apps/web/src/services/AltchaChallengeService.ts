/**
 * AltchaChallengeService — fetches ALTCHA proof-of-work challenges for public
 * unauthenticated intake forms through the platform request layer
 * (makeDefaultRequest) instead of the widget library's own raw fetch.
 *
 * No caching: every challenge is unique and single-use (ttl 0, no cacheKey).
 */
import { PublicApiSingleton } from '@/providers/base/PublicApiSingleton';
import { getErrorMessage } from '@/providers/base/FlexibleApiSingleton';

class AltchaChallengeService extends PublicApiSingleton {
  private static instance: AltchaChallengeService;

  private constructor() {
    super('altcha-challenge', { ttl: 0 });
  }

  static getInstance(): AltchaChallengeService {
    if (!AltchaChallengeService.instance) {
      AltchaChallengeService.instance = new AltchaChallengeService();
    }
    return AltchaChallengeService.instance;
  }

  async fetchChallenge(url = '/api/public/altcha/challenge'): Promise<unknown> {
    // ttl: 0 — the request layer caches GET responses by URL (15 min default).
    // A challenge is single-use with a 5-min server TTL; a cached replay hands
    // the widget an already-expired challenge (instant 'expired', unchecked
    // box, payload the API rejects at submit). ttl 0 = explicit always-fresh.
    const result = await this.makeDefaultRequest<unknown>(
      url,
      { method: 'GET', cache: 'no-store' },
      undefined,
      0
    );
    if (!result.success) throw new Error(getErrorMessage(result.error));
    return result.data;
  }
}

export const altchaChallengeService = AltchaChallengeService.getInstance();
export default AltchaChallengeService;
