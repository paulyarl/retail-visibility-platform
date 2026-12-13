/**
 * AltchaService — proof-of-work challenge issuance + verification for public
 * unauthenticated intake forms (help desk, tenant inquiry, lead-gen).
 *
 * Stronger than the math CAPTCHA it replaces: the client must burn real CPU
 * solving a computational puzzle, so bulk abuse becomes expensive. The math
 * CAPTCHA's seed travels with the answer — any bot can compute it; ALTCHA's
 * cost cannot be shortcut.
 *
 * Key resolution, first hit wins:
 *   1. ALTCHA_HMAC_KEY env — explicit operator key
 *   2. sha256('altcha-hmac-v1:' + auth0ClientSecret) — domain-separated
 *      derivation from an existing stable secret, so no new env is required
 *      for the key to be stable across restarts and instances.
 *
 * Replay protection: verified payloads are remembered in-process until their
 * challenge expires, so a single solution cannot be reused indefinitely.
 * Multi-instance replay sharing is intentionally out of scope — even partial
 * coverage raises the abuse cost, and each instance still enforces per-challenge
 * CPU cost for fresh solves.
 */
import { createHash } from 'crypto';
import { unifiedConfig } from '../config/unifiedConfig';
import { logger } from '../logger';

const CHALLENGE_TTL_MS = 5 * 60 * 1000; // challenge expires after 5 minutes
// altcha-lib's DEFAULT_MAX_NUMBER (1e6) is too high for real devices —
// Firefox's crypto.subtle in workers is several times slower than Chrome's
// (upstream altcha-org/altcha#146), so a near-max solve blows past the
// widget's 90s timeout and fails deterministically on slower engines
// ("Failed to find solution"). The maintainer recommends < 100k
// (altcha-org/altcha#25, altcha-lib#2) — still a real PoW cost (~0.1-0.5s
// Chrome, a few seconds on Firefox/low-end devices).
const CHALLENGE_MAX_NUMBER = 100_000;

class AltchaService {
  private static instance: AltchaService;
  private replayCache = new Map<string, number>(); // payload hash → expiry timestamp

  static getInstance(): AltchaService {
    if (!AltchaService.instance) AltchaService.instance = new AltchaService();
    return AltchaService.instance;
  }

  private get hmacKey(): string {
    const explicit = process.env.ALTCHA_HMAC_KEY;
    if (explicit) return explicit;
    return createHash('sha256')
      .update('altcha-hmac-v1:' + (unifiedConfig.auth0ClientSecret || 'altcha-dev-fallback'))
      .digest('hex');
  }

  private pruneReplayCache(): void {
    const now = Date.now();
    for (const [key, expiry] of this.replayCache) {
      if (expiry < now) this.replayCache.delete(key);
    }
  }

  async createChallenge(): Promise<unknown> {
    const { createChallenge } = await import('altcha-lib/v1');
    return createChallenge({
      hmacKey: this.hmacKey,
      maxnumber: CHALLENGE_MAX_NUMBER,
      expires: new Date(Date.now() + CHALLENGE_TTL_MS),
    });
  }

  /**
   * Verify a base64 ALTCHA payload from the widget. Returns true only for a
   * valid, unexpired, not-previously-used solution. Never throws.
   */
  async verifyPayload(payload: string | undefined | null): Promise<boolean> {
    if (!payload || typeof payload !== 'string') return false;
    try {
      const { verifySolution } = await import('altcha-lib/v1');
      const ok = await verifySolution(payload, this.hmacKey, true);
      if (!ok) return false;

      const key = createHash('sha256').update(payload).digest('hex');
      this.pruneReplayCache();
      if (this.replayCache.has(key)) {
        return false; // replay — this exact solution was already consumed
      }
      this.replayCache.set(key, Date.now() + CHALLENGE_TTL_MS);
      return true;
    } catch (err) {
      logger.error('[AltchaService] verify error (treating as failure)', undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return false;
    }
  }
}

export default AltchaService.getInstance();

/**
 * Shared intake-challenge verification for public forms. Accepts a valid
 * ALTCHA proof-of-work payload, or — during the transition window — the
 * legacy math CAPTCHA. Set INTAKE_REQUIRE_ALTCHA=true to drop the math
 * fallback once the widget is verified live.
 */
export async function verifyIntakeChallenge(body: any): Promise<boolean> {
  if (await AltchaService.getInstance().verifyPayload(body?.altcha)) return true;
  if (process.env.INTAKE_REQUIRE_ALTCHA === 'true') return false;
  try {
    const [a, b] = String(body?.captcha_seed || '').split(',').map(Number);
    if (!isNaN(a) && !isNaN(b) && Number(body?.captcha_answer) === a + b) return true;
  } catch { /* fall through */ }
  return false;
}
