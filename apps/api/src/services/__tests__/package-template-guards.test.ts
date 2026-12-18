/**
 * R0 guards for the package-template key/tier contract:
 *   - public signup package keys (found/nearby/…) normalize to template keys
 *   - every bundled artifact declares the tier its package is allowed to own
 *   - the S1 validation guard rejects a wrong-tier captured draft
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  normalizeTemplatePackageKey,
  expectedTierForTemplatePackage,
} from '../TenantPackageTemplateService';
import { packageTierAlignmentError } from '../TemplateValidationService';

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const TEMPLATES_DIR = path.join(REPO_ROOT, 'shared', 'package-templates');

describe('package template key normalization (Path A)', () => {
  it.each([
    ['found', 'get_found'],
    ['established', 'get_established'],
    ['nearby', 'get_nearby'],
    ['seen', 'get_seen'],
    ['sales', 'get_sales'],
    ['scale', 'get_scale'],
    ['franchised', 'get_franchised'],
    ['partner_certified', 'get_agency'],
  ])('maps public key %s → %s', (publicKey, templateKey) => {
    expect(normalizeTemplatePackageKey(publicKey)).toBe(templateKey);
  });

  it('passes template keys through unchanged', () => {
    expect(normalizeTemplatePackageKey('get_nearby')).toBe('get_nearby');
    expect(normalizeTemplatePackageKey('unknown')).toBe('unknown');
  });
});

describe('package template tier alignment', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, 'manifest.json'), 'utf-8'));

  it('maps every published package to its contract tier', () => {
    expect(expectedTierForTemplatePackage('get_found')).toBe('directory_presence');
    expect(expectedTierForTemplatePackage('get_established')).toBeNull();
    expect(expectedTierForTemplatePackage('get_nearby')).toBe('discovery');
    expect(expectedTierForTemplatePackage('get_seen')).toBe('storefront');
    expect(expectedTierForTemplatePackage('get_sales')).toBe('omnichannel');
    expect(expectedTierForTemplatePackage('get_scale')).toBe('professional');
    expect(expectedTierForTemplatePackage('get_franchised')).toBeNull();
    expect(expectedTierForTemplatePackage('get_agency')).toBeNull();
    expect(expectedTierForTemplatePackage('talk_to_us')).toBeNull();
    expect(expectedTierForTemplatePackage('not_a_package')).toBeUndefined();
  });

  it.each(
    Object.entries(manifest.packages as Record<string, { versions: Record<string, string>; variants?: Record<string, { versions: Record<string, string> }> }>)
      .flatMap(([pkg, entry]) => [
        ...Object.keys(entry.versions).map((v) => [`${pkg}/v${v}.json`, pkg] as const),
        ...Object.entries(entry.variants ?? {}).flatMap(([cat, variant]) =>
          Object.keys(variant.versions).map((v) => [`${pkg}/${cat}/v${v}.json`, pkg] as const),
        ),
      ]),
  )('artifact %s declares its package tier', (relPath, pkg) => {
    const template = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, relPath), 'utf-8'));
    const tierKey = template.tier?.tier_key ?? null;
    expect(packageTierAlignmentError(pkg, tierKey)).toBeNull();
  });

  it('rejects the prod bad-capture shape (get_nearby on directory_presence)', () => {
    expect(packageTierAlignmentError('get_nearby', 'directory_presence')).toContain(
      'must declare tier.tier_key "discovery"',
    );
    expect(packageTierAlignmentError('get_nearby', null)).toContain('must declare tier.tier_key "discovery"');
    expect(packageTierAlignmentError('get_established', 'discovery')).toContain('non-tier package');
    expect(packageTierAlignmentError('get_franchised', 'professional')).toContain('non-tier package');
    expect(packageTierAlignmentError('talk_to_us', 'organization')).toContain('non-tier package');
    expect(packageTierAlignmentError('talk_to_us', null)).toBeNull();
  });
});
