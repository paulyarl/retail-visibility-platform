import { describe, it, expect } from 'vitest';
import { buildWhatsAppCtaHref } from './PublicWhatsAppCta';

describe('buildWhatsAppCtaHref', () => {
  it('builds a wa.me href with digits only', () => {
    const href = buildWhatsAppCtaHref('+1 (317) 555-0100', { surface: 'directory', businessName: 'Test' });
    expect(href).toMatch(/^https:\/\/wa\.me\/13175550100\?text=/);
  });

  it('returns null without a valid number', () => {
    expect(buildWhatsAppCtaHref('', { surface: 'directory', businessName: 'Test' })).toBeNull();
    expect(buildWhatsAppCtaHref('abc', { surface: 'directory', businessName: 'Test' })).toBeNull();
  });

  it('directory prefill mentions the listing', () => {
    const href = buildWhatsAppCtaHref('13175550100', { surface: 'directory', businessName: 'African Market' })!;
    expect(decodeURIComponent(href.split('text=')[1])).toBe('Hi African Market, I found your listing on VisibleShelf and wanted to ask a question.');
  });

  it('storefront prefill mentions the storefront', () => {
    const href = buildWhatsAppCtaHref('13175550100', { surface: 'storefront', businessName: 'Niftytek' })!;
    expect(decodeURIComponent(href.split('text=')[1])).toBe('Hi Niftytek, I found your storefront and wanted to ask a question.');
  });

  it('product prefill asks availability and appends the product URL', () => {
    const href = buildWhatsAppCtaHref('13175550100', {
      surface: 'product',
      businessName: 'Baraka',
      productName: 'Coca-Cola 12oz',
      productUrl: 'https://visibleshelf.com/products/abc',
    })!;
    const text = decodeURIComponent(href.split('text=')[1]);
    expect(text).toContain('Hi Baraka, is Coca-Cola 12oz available right now?');
    expect(text).toContain('https://visibleshelf.com/products/abc');
  });

  it('product prefill falls back gracefully without a product name', () => {
    const href = buildWhatsAppCtaHref('13175550100', { surface: 'product', businessName: 'Baraka' })!;
    expect(decodeURIComponent(href.split('text=')[1])).toContain('is this item available right now?');
  });

  it('place prefill matches the directory framing', () => {
    const href = buildWhatsAppCtaHref('13175550100', { surface: 'place', businessName: 'Shop' })!;
    expect(decodeURIComponent(href.split('text=')[1])).toContain('I found your listing on VisibleShelf');
  });

  it('encodes special characters safely', () => {
    const href = buildWhatsAppCtaHref('13175550100', { surface: 'product', businessName: 'A & B', productName: 'Rice 5kg?' })!;
    expect(href).not.toContain('?available right now?'); // raw chars must be encoded
    expect(decodeURIComponent(href.split('text=')[1])).toContain('Rice 5kg?');
  });
});
