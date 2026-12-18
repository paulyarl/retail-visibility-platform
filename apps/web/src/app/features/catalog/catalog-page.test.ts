import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(process.cwd(), 'src/app/features/catalog/page.tsx'), 'utf8');
const contactSource = readFileSync(join(process.cwd(), 'src/app/contact/ContactPageClient.tsx'), 'utf8');

describe('/features/catalog hero POS clarity', () => {
  it('names the supported POS and inventory input paths in the first viewport', () => {
    expect(source).toContain('Connect Clover POS or Square POS, upload an NRS pricebook');
    expect(source).toContain('Clover POS, Square POS, NRS pricebook, CSV, scan, or manual entry');
    expect(source).not.toContain('Register, pricebook, CSV, or scan');
  });

  it('offers the POS inquiry form as an explicit catalog-page CTA', () => {
    expect(source).toContain('href="/contact?topic=pos"');
    expect(source).toContain("label: 'ask_about_pos_connection'");
    expect(source).toContain('Ask about POS connection');

    const pricingCta = source.indexOf('See packages and pricing');
    const posCta = source.indexOf('Ask about POS connection');
    expect(pricingCta).toBeGreaterThan(-1);
    expect(posCta).toBeGreaterThan(pricingCta);
  });

  it('keeps the contact form aligned with the POS paths named on catalog', () => {
    expect(contactSource).toContain('POS connection inquiries');
    expect(contactSource).toContain('Connecting Clover, Square, NRS, or another POS');
    expect(contactSource).toContain('<option value="nrs">NRS</option>');
  });
});
