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
    const result = await this.makeDefaultRequest<unknown>(
      url,
      { method: 'GET', cache: 'no-store' }
    );
    if (!result.success) throw new Error(getErrorMessage(result.error));
    return result.data;
  }
}

export const altchaChallengeService = AltchaChallengeService.getInstance();
export default AltchaChallengeService;
