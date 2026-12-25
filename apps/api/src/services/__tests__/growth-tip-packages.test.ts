/**
 * GrowthTip package projection — API + web tip engines must communicate the
 * published package ladder, not retired tier names.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { packageNameForTier } from '../GrowthTipService';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const SOURCES = [
  'apps/api/src/services/GrowthTipService.ts',
  'apps/web/src/lib/growth-tips/tipEngine.ts',
];

describe('GrowthTip package projection (API contract)', () => {
  it('maps tier keys to published package names', () => {
    expect(packageNameForTier('directory_presence')).toBe('Get Found');
    expect(packageNameForTier('discovery')).toBe('Get Nearby');
    expect(packageNameForTier('storefront')).toBe('Get Seen');
    expect(packageNameForTier('omnichannel')).toBe('Get Sales');
    expect(packageNameForTier('professional')).toBe('Get Scale');
    expect(packageNameForTier('chain_enterprise')).toBe('Get Chain Gold');
    expect(packageNameForTier('organization')).toBe('Get Franchised');
    expect(packageNameForTier('trial_storefront')).toBe('Get Seen');
  });

  it.each(SOURCES)('%s speaks packages, not tier names', (file) => {
    const src = fs.readFileSync(path.join(REPO_ROOT, file), 'utf-8');
    for (const pkg of ['Get Found', 'Get Nearby', 'Get Seen', 'Get Sales', 'Get Scale', 'Get Chain', 'Get Established']) {
      expect(src, `${file} missing ${pkg}`).toContain(pkg);
    }
    for (const stale of [
      'Your tier includes',
      'Your tier supports',
      'Your Commitment tier',
      'Your Enterprise tier',
      'Your plan includes',
      'Your plan supports',
      'free tier',
      'upgrade your tier',
      'promotion tier',
      'Upgrade to Chain Professional',
      'Upgrade to Chain Enterprise',
      'Upgrade your plan',
    ]) {
      expect(src, `${file} still contains "${stale}"`).not.toContain(stale);
    }
  });
});
