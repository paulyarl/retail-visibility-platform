import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BANNED_PHRASES, BANNED_PHRASE_PATTERN } from './banned-phrases';

/**
 * Contract guard: §16.2 banned phrases never appear on merchant-facing
 * marketing surfaces (merchant-communication pivot, D7 — banned phrases bind
 * immediately, enforced here rather than by a manual copy-edit pass).
 *
 * Same precedent as `no-hardcoded-tier-prices.test.ts`: marketing copy
 * drifts unless a test holds the line. The ban covers user-facing strings
 * AND comments — a banned word in a comment is where the next piece of copy
 * gets drafted from.
 *
 * Scope is the public/marketing surface inventory — the merchant-first
 * register. Admin console (`settings/admin`, `marketing-ops`) and internal
 * tooling use a separate register (D7) and stay out of scope; a file must
 * be added to MARKETING_SCOPE to be covered.
 *
 * Fix a hit by writing the merchant's evidence instead of the adjective:
 *   "it unlocks your first 5 products" → "it stocks your first 5 products"
 */

const SRC = join(process.cwd(), 'src');

/**
 * Directories are walked recursively; files are scanned directly. Every
 * entry must exist — a renamed path fails the existence test below so the
 * scope can't silently shrink.
 */
const MARKETING_SCOPE: readonly string[] = [
  'app/features',
  'app/place',
  'app/pioneer',
  'app/why-visibleshelf',
  'app/getting-started',
  'app/faq',
  'app/(platform)/page.tsx',
  'app/(platform)/PlatformHomeClient.tsx',
  'app/(platform)/PlatformSummaryBand.tsx',
  'app/(platform)/settings/offerings',
  'app/directory',
  'app/retail',
  'app/shops',
  'app/solutions',
  'components/landing',
  'components/PublicChromeHeader.tsx',
  'components/app-shell/AppShell.tsx',
  'components/signup',
  'components/marketing',
  'components/merchant',
  'components/commerce',
  'components/features',
  'components/FeaturesShowcase.tsx',
  'components/tiers',
  'lib/package-ladder.ts',
  'lib/tiers/public-pricing.ts',
];

function collectFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        walk(full);
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        files.push(full);
      }
    }
  };
  for (const entry of MARKETING_SCOPE) {
    const abs = join(SRC, entry);
    if (!existsSync(abs)) continue; // existence asserted in the second test
    if (statSync(abs).isDirectory()) walk(abs);
    else files.push(abs);
  }
  return files;
}

describe('banned-phrase contract (§16.2)', () => {
  it('has no banned phrases on marketing surfaces', () => {
    const offenders: string[] = [];

    for (const file of collectFiles()) {
      const rel = relative(SRC, file).replace(/\\/g, '/');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          const hit = line.match(BANNED_PHRASE_PATTERN);
          if (hit) offenders.push(`${rel}:${index + 1}  "${hit[1]}" — ${line.trim().slice(0, 100)}`);
        });
    }

    expect(offenders).toEqual([]);
  }, 60_000);

  it('scope entries all exist — the guard cannot shrink silently', () => {
    const missing = MARKETING_SCOPE.filter((entry) => !existsSync(join(SRC, entry)));
    expect(missing).toEqual([]);
  });

  it('banned list itself is non-empty and matches its own pattern', () => {
    expect(BANNED_PHRASES.length).toBeGreaterThan(0);
    for (const phrase of BANNED_PHRASES) {
      expect(BANNED_PHRASE_PATTERN.test(phrase)).toBe(true);
    }
  });
});
