import { describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/db-pool', () => ({ getDirectPool: vi.fn() }));
vi.mock('../../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { businessNameFromQuery, classifyQuery, tokenize } from '../SeoDemandMatchService';

function store(name: string, overrides: Record<string, unknown> = {}) {
  return {
    kind: 'listing',
    id: `id-${name}`,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    city: 'Indianapolis',
    state: 'IN',
    category: 'Grocery Store',
    seedId: null,
    seedStatus: null,
    claimed: false,
    campaignId: null,
    hasAudit: false,
    tokens: tokenize(name),
    ...overrides,
  } as any;
}

const noMarkets: any[] = [];


describe('businessNameFromQuery', () => {
  it('strips local-intent modifiers and market names from unmatched store queries', () => {
    expect(businessNameFromQuery('saraga near me')).toBe('Saraga');
    expect(businessNameFromQuery('patel brother near me')).toBe('Patel Brother');
    expect(businessNameFromQuery('manna market indianapolis in', 'indianapolis', 'IN')).toBe('Manna Market');
  });
});

describe('classifyQuery demand types', () => {
  it('classifies retailer sourcing and wholesale queries separately from retail demand', () => {
    for (const query of [
      'midwest independent grocery distributor',
      'latin grocery supplier',
      'where do independent retailers usually discover wholesale coffee and tea brands to carry in their stores?',
      'wholesale grocery market near me',
      'midwestretailsupply.com',
      'authorized retailers',
    ]) {
      const c = classifyQuery({ query_norm: query, top_page: null }, [], noMarkets);
      expect(c.intent, query).toBe('supplier');
      expect(c.route, query).toBe('b2b_signal');
    }
  });

  it('classifies product and brand availability queries separately', () => {
    for (const query of [
      'akawi cheese near me',
      'huel in stores',
      'taharka ice cream where to buy',
      'no mans land jerky near me',
      'row 7 seeds location',
      'where to buy soursop',
      'dried seafood market',
    ]) {
      const c = classifyQuery({ query_norm: query, top_page: null }, [], noMarkets);
      expect(c.intent, query).toBe('product');
      expect(c.route, query).toBe('product_signal');
    }
  });

  it('keeps retail equipment sourcing out of consumer product demand', () => {
    for (const query of [
      'c store shelving near me',
      'convenience store shelving near me',
      'gondola shelving for grocery store',
    ]) {
      const c = classifyQuery({ query_norm: query, top_page: null }, [], noMarkets);
      expect(c.intent, query).toBe('supplier');
      expect(c.route, query).toBe('b2b_signal');
    }
  });

  it('classifies chain location research separately', () => {
    for (const query of [
      'misfit market locations',
      'where is the nearest iceland store',
      'swiss colony stores near me',
      'earth fare near me',
    ]) {
      const c = classifyQuery({ query_norm: query, top_page: null }, [], noMarkets);
      expect(c.intent, query).toBe('chain');
      expect(c.route, query).toBe('chain_signal');
    }
  });

  it('classifies informational research separately', () => {
    const c = classifyQuery({ query_norm: 'list of non union grocery stores', top_page: null }, [], noMarkets);
    expect(c.intent).toBe('informational');
    expect(c.route).toBe('content_signal');
  });
  it('classifies known chain and brand-adjacent queries', () => {
    expect(classifyQuery({ query_norm: 'h mart', top_page: null }, [], noMarkets).intent).toBe('chain');
    expect(classifyQuery({ query_norm: 'visishelf', top_page: null }, [], noMarkets).intent).toBe('brand');
  });

  it('classifies irrelevant non-grocery demand as noise', () => {
    const c = classifyQuery({ query_norm: 'pawworldinternational.com', top_page: null }, [], noMarkets);
    expect(c.intent).toBe('noise');
    expect(c.route).toBe('noise_signal');
  });
});

describe('classifyQuery categories and entities', () => {
  it('expands cultural category recognition', () => {
    const cases: Array<[string, string]> = [
      ['west indian grocery store near me', 'Caribbean Grocery Store'],
      ['sri lankan grocery store near me', 'Indian Grocery Store'],
      ['tienda hispana near me', 'Hispanic Grocery Store'],
      ['polish store near me', 'Eastern European Grocery Store'],
      ['mexican grocery store near me', 'Mexican Grocery Store'],
      ['somali store near me', 'African Grocery Store'],
      ['burma grocery store', 'Asian Grocery Store'],
      ['muslim grocery store', 'Halal Grocery Store'],
      ['ethiopia supermarket', 'Ethiopian Grocery Store'],
    ];
    for (const [query, category] of cases) {
      const c = classifyQuery({ query_norm: query, top_page: null }, [], noMarkets);
      expect(c.intent, query).toBe('category');
      expect(c.category, query).toBe(category);
    }
  });

  it('treats an exact legal business name as navigational even when its tokens are generic', () => {
    const s = store('Ethiopian Market LLC', { category: 'Ethiopian Grocery Store' });
    const c = classifyQuery(
      { query_norm: 'ethiopian market llc', top_page: 'https://visibleshelf.com/place/ethiopian-market-llc' },
      [s],
      noMarkets,
    );
    expect(c.intent).toBe('store');
    expect(c.match_id).toBe(s.id);
  });

  it('uses an exact landing-page match for exact generic business names', () => {
    const s = store('Ethiopian Market', { category: 'Ethiopian Grocery Store' });
    const c = classifyQuery(
      { query_norm: 'ethiopian market', top_page: 'https://visibleshelf.com/place/ethiopian-market' },
      [s],
      noMarkets,
    );
    expect(c.intent).toBe('store');
    expect(c.match_id).toBe(s.id);
  });

  it('uses a landing-page entity match when a legal suffix is omitted', () => {
    const s = store('Ethiopian Market LLC', {
      slug: 'ethiopian-market-llc',
      category: 'Ethiopian Grocery Store',
    });
    const c = classifyQuery(
      { query_norm: 'ethiopian market', top_page: 'https://visibleshelf.com/place/ethiopian-market-llc' },
      [s],
      noMarkets,
    );
    expect(c.intent).toBe('store');
    expect(c.match_id).toBe(s.id);
  });

  it('matches concatenated name variants against multi-word business names', () => {
    const s = store('Viet Hua Food Market', {
      slug: 'viet-hua-food-market-madison-ave',
      category: 'Asian Grocery Store',
    });
    for (const query of ['viethua', 'viethua market']) {
      const c = classifyQuery(
        { query_norm: query, top_page: 'https://visibleshelf.com/place/viet-hua-food-market-madison-ave' },
        [s],
        noMarkets,
      );
      expect(c.intent, query).toBe('store');
      expect(c.match_id, query).toBe(s.id);
    }
  });

  it('does not let generic category-language business names capture category demand', () => {
    const s = store('Polish Market', { category: 'Eastern European Grocery Store' });
    for (const topPage of [null, 'https://visibleshelf.com/place/polish-market']) {
      const c = classifyQuery({ query_norm: 'polish store near me', top_page: topPage }, [s], noMarkets);
      expect(c.intent).toBe('category');
      expect(c.category).toBe('Eastern European Grocery Store');
    }
  });

  it('does not turn a category-plus-place pattern into a fake business when no market is known', () => {
    const c = classifyQuery({ query_norm: 'grocery whiting', top_page: 'https://visibleshelf.com/place' }, [], noMarkets);
    expect(c.intent).not.toBe('store');
    expect(c.route).not.toBe('seed_signal');
  });

  it('treats distinctive near-me names as unmatched store demand', () => {
    for (const query of ['saraga near me', 'patel brother near me', "jebbia's", 'pajer superette']) {
      const c = classifyQuery({ query_norm: query, top_page: null }, [], noMarkets);
      expect(c.intent, query).toBe('store');
      expect(c.route, query).toBe('seed_signal');
    }
  });

  it('does not treat generic specialty-market language as a business name', () => {
    const c = classifyQuery({ query_norm: 'specialty market', top_page: null }, [], noMarkets);
    expect(c.intent).toBe('category');
    expect(c.category).toBe('Specialty Food Store');
  });

  it('uses known markets for category-plus-place queries', () => {
    const market = { city: 'Whiting', state: 'IN', re: /\bwhiting\b/, slug: 'whiting-in', weight: 1 };
    const c = classifyQuery({ query_norm: 'grocery whiting', top_page: null }, [], [market]);
    expect(c.intent).toBe('category_market');
    expect(c.route).toBe('seek_batch');
    expect(c.city).toBe('Whiting');
    expect(c.state).toBe('IN');
  });

  it('routes demand matched to a suppressed seed as resurface_seed', () => {
    const s = store('Manna Market', { seedId: 'seed-fw-1', seedStatus: 'suppressed', city: 'Fort Wayne' });
    const market = { city: 'Fort Wayne', state: 'IN', re: /\bfort wayne\b/, slug: 'fort-wayne-in', weight: 1 };
    const c = classifyQuery({ query_norm: 'manna market fort wayne', top_page: null }, [s], [market]);
    expect(c.intent).toBe('store');
    expect(c.route).toBe('resurface_seed');
    expect(c.seed_id).toBe('seed-fw-1');
    expect(c.city).toBe('Fort Wayne');
  });

  it('attributes a cross-market name match to the query market as unseeded demand', () => {
    const s = store('Manna Market', { seedId: 'seed-indy-1', city: 'Indianapolis', state: 'IN' });
    const market = { city: 'Fort Wayne', state: 'IN', re: /\bfort wayne\b/, slug: 'fort-wayne-in', weight: 1 };
    const c = classifyQuery({ query_norm: 'manna market fort wayne', top_page: null }, [s], [market]);
    expect(c.intent).toBe('store');
    expect(c.route).toBe('seed_signal');
    expect(c.city).toBe('Fort Wayne');
    expect(c.state).toBe('IN');
    expect(c.seed_id).toBeNull();
    expect(c.campaign_id).toBeNull();
    expect(c.match_name).toBe('Manna Market');
  });
});
