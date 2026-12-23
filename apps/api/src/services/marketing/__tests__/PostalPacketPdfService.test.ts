import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../MarketingReceiptPdfService', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  loadPlatformBranding: vi.fn(async () => ({
    platformName: 'VisibleShelf',
    primaryColor: '#0f766e',
    contactEmail: 'hello@visibleshelf.example',
    contactWebsite: 'https://visibleshelf.example',
    logoUrl: 'https://cdn.example/logo.png',
  })),
}));

import QRCode from 'qrcode';
import { generatePacketPdf } from '../PostalPacketPdfService';
import type { PostalPacketPayload } from '../PostalPacketService';

const payload: PostalPacketPayload = {
  campaignId: 'mcamp-3lw69y9y',
  businessName: 'Enson Mart',
  addressLines: ['Enson Mart', '123 Main St', 'Indianapolis, IN 46201'],
  headline: 'Your customers are already looking for you',
  body: 'We keep the numbers short — the search demand says the rest.',
  ctaLabel: 'Scan to see your free diagnostic',
  qrUrl: 'https://app.visibleshelf.example/g/SHORT1',
  qrDestination: 'diagnostic_gallery',
  archetype: 'A5',
  token: 'TOK1',
  filename: 'packet-mcamp-3lw69y9y-a5.pdf',
  demand: {
    campaignId: 'mcamp-3lw69y9y',
    impressions28d: 130,
    clicks28d: 5,
    impressions90d: 380,
    queryCount: 2,
    topQueries: [
      { query: 'enson mart', impressions28d: 67, clicks28d: 2, position28d: 4.8, topPage: 'https://visibleshelf.com/place/enson-mart' },
      { query: 'enson market indianapolis', impressions28d: 63, clicks28d: 3, position28d: 4.2, topPage: 'https://visibleshelf.com/place/enson-mart' },
    ],
    topPage: 'https://visibleshelf.com/place/enson-mart',
  },
  seedTraffic: { views30d: 25, sessions30d: 18 },
  brief: {
    pains: [
      { consequence: 'Shoppers cannot see what is on the shelf.', severity: 'high', fix: 'Publish the catalog.' },
    ],
    capabilityFits: [
      { capability: 'Product catalog', whyItFits: 'Searchers want the inventory.', confidence: 'high' },
    ],
    benefits: ['Free page stays live'],
  },
  offers: [],
  offerLadder: {
    tiers: [],
    offers: [],
    recommendedOfferId: null,
    effectivePriority: [],
    savedPriority: null,
    excluded: [],
    generatedAt: '2026-01-01T00:00:00.000Z',
  },
};

let logoPng: Buffer;

beforeEach(async () => {
  const dataUrl = await QRCode.toDataURL('https://cdn.example/logo.png', { width: 400 });
  logoPng = Buffer.from(dataUrl.split(',')[1], 'base64');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(logoPng, { headers: { 'content-type': 'image/png' } })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('generatePacketPdf', () => {
  it('renders a letter-size multi-page PDF with the packet filename', async () => {
    const { pdfBuffer, filename } = await generatePacketPdf(payload);
    expect(pdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfBuffer.length).toBeGreaterThan(1000);
    expect(filename).toBe('packet-mcamp-3lw69y9y-a5.pdf');
  });

  it('embeds the logo and at least one QR', async () => {
    const { pdfBuffer } = await generatePacketPdf(payload);
    const imageObjects = pdfBuffer.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? [];
    expect(imageObjects.length).toBeGreaterThanOrEqual(2);
  });

  it('still renders the one-page letter when no sections resolve', async () => {
    const { pdfBuffer } = await generatePacketPdf({ ...payload, demand: null, seedTraffic: null, brief: null, offers: [] });
    expect(pdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfBuffer.toString('latin1')).toContain('/Count 1');
  });

  it('renders the demand page from seed traffic alone (no GSC demand)', async () => {
    const { pdfBuffer } = await generatePacketPdf({ ...payload, demand: null });
    expect(pdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfBuffer.toString('latin1')).not.toContain('/Count 1');
  });

  it('renders the offer block(s) when offers are present', async () => {
    const { pdfBuffer } = await generatePacketPdf({
      ...payload,
      offers: [
        {
          id: 'get_established',
          tier: 2,
          name: 'Get Established',
          priceLabel: '$249 once',
          terms: 'one_time',
          blurb: 'A designed website, set up once — no catalog, no checkout, no subscription.',
          postcardLine: 'No website yet? Get Established — a designed website, $249 once, no subscription.',
          linkPath: '/features/website',
          siteCareLabel: '$99/yr',
        },
        {
          id: 'managed_plus',
          tier: 3,
          name: 'Managed+',
          priceLabel: '$99/mo',
          terms: 'monthly',
          blurb: 'We monitor your reviews, keep your hours current, and refresh your catalog — done for you.',
          postcardLine: 'Reviews or hours out of date? Managed+ handles them — $99/mo.',
          linkPath: '/features/reputation',
        },
      ],
    });
    expect(pdfBuffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfBuffer.length).toBeGreaterThan(1000);
  });
});
