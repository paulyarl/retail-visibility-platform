import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(process.cwd(), 'src/app/features/catalog/page.tsx'), 'utf8');
const contactSource = readFileSync(join(process.cwd(), 'src/app/contact/ContactPageClient.tsx'), 'utf8');

describe('/features/catalog hero register clarity', () => {
  it('names the supported registers and inventory input paths in the first viewport', () => {
    expect(source).toContain('Connect your Clover or Square register, upload an NRS pricebook');
    expect(source).toContain('Clover or Square register, NRS pricebook, CSV, scan, or manual entry');
    expect(source).not.toContain('Register, pricebook, CSV, or scan');
  });

  it('offers the register inquiry form as an explicit catalog-page CTA', () => {
    expect(source).toContain('href="/contact?topic=pos"');
    expect(source).toContain("label: 'ask_about_pos_connection'");
    expect(source).toContain('Ask about register connection');

    const pricingCta = source.indexOf('See packages and pricing');
    const posCta = source.indexOf('Ask about register connection');
    expect(pricingCta).toBeGreaterThan(-1);
    expect(posCta).toBeGreaterThan(pricingCta);
  });

  it('keeps the contact form aligned with the register paths named on catalog', () => {
    expect(contactSource).toContain('Register connection inquiries');
    expect(contactSource).toContain('Connecting Clover, Square, NRS, or another register');
    expect(contactSource).toContain('<option value="nrs">NRS</option>');
  });
});
