/**
 * Storefront SEO labels + JSON-LD (spec §4.9 / RC11).
 *
 * Structured data is basic discoverability, not a paid enhancement: it is
 * emitted for every tenant, outside the `enhanced_seo` capability. The
 * capability still gates keywords and enriched copy.
 */

export interface StorefrontTypeLabel {
  title: string;
  desc: string;
  schemaType: string;
}

export const STOREFRONT_TYPE_LABELS: Record<string, StorefrontTypeLabel> = {
  retail: { title: 'Store Catalog', desc: 'Browse products', schemaType: 'Store' },
  online: { title: 'Online Store', desc: 'Shop online', schemaType: 'OnlineStore' },
  service: { title: 'Services', desc: 'Book professional services', schemaType: 'Service' },
  social: { title: 'Shop', desc: 'Discover and shop', schemaType: 'Store' },
  flexible: { title: 'Store & Services', desc: 'Browse products and services', schemaType: 'Store' },
  none: { title: 'Storefront', desc: 'View store', schemaType: 'Store' },
};

export function storefrontTypeLabel(type: string | null | undefined): StorefrontTypeLabel {
  return STOREFRONT_TYPE_LABELS[type ?? ''] ?? STOREFRONT_TYPE_LABELS.retail;
}

export interface StorefrontSchemaAddress {
  streetAddress?: string | null;
  addressLocality?: string | null;
  addressRegion?: string | null;
  postalCode?: string | null;
  addressCountry?: string | null;
}

export interface StorefrontSchemaInput {
  type: string | null | undefined;
  businessName: string;
  description: string;
  imageUrl?: string | null;
  address?: StorefrontSchemaAddress | null;
  telephone?: string | null;
  email?: string | null;
  website?: string | null;
  keywords?: string[] | null;
  /** Combined profile.hours object ({monday:{open,close}…|periods[], special[], timezone?}). */
  hours?: Record<string, unknown> | null;
}

/** `PostalAddress` with null/empty fields stripped — JSON-LD should not carry nulls. */
function postalAddress(address: StorefrontSchemaAddress): Record<string, string> | undefined {
  const entries = Object.entries(address).filter(
    ([, value]) => typeof value === 'string' && value.trim() !== '',
  ) as [string, string][];
  if (entries.length === 0) return undefined;
  return { '@type': 'PostalAddress', ...Object.fromEntries(entries) };
}

const SCHEMA_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const SCHEMA_DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function daySpec(dayName: string, open?: string | null, close?: string | null) {
  if (!open || !close) return undefined;
  const i = SCHEMA_DAYS.indexOf(dayName as (typeof SCHEMA_DAYS)[number]);
  if (i < 0) return undefined;
  return {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: dayName[0].toUpperCase() + dayName.slice(1),
    opens: open,
    closes: close,
  };
}

/**
 * openingHoursSpecification from the combined hours object. Supports the
 * merged profile shape ({monday:{open,close},…}) and the raw periods array
 * ({day:number 0=Sunday|'MONDAY', open, close}[]).
 */
function openingHoursSpecification(hours: Record<string, unknown>): Record<string, unknown>[] {
  const specs: Record<string, unknown>[] = [];
  const periods = hours.periods;
  if (Array.isArray(periods)) {
    for (const p of periods as Array<Record<string, unknown>>) {
      const dayName =
        typeof p.day === 'number'
          ? SCHEMA_DAY_NAMES[p.day]
          : String(p.day ?? '').toLowerCase();
      const spec = daySpec(dayName ?? '', (p.open ?? p.start) as string, (p.close ?? p.end) as string);
      if (spec) specs.push(spec);
    }
    return specs;
  }
  for (const d of SCHEMA_DAYS) {
    const h = hours[d] as { open?: string; close?: string } | undefined;
    const spec = daySpec(d, h?.open, h?.close);
    if (spec) specs.push(spec);
  }
  return specs;
}

/**
 * specialOpeningHoursSpecification — one dated entry per non-closed special row
 * (schema.org has no "closed" flag; omit closed dates — the absence of a spec
 * for the date means closed, matching the convention Kloudz uses). Only
 * today-and-future dates are emitted (tenant-tz today).
 */
function specialOpeningHoursSpecification(hours: Record<string, unknown>): Record<string, unknown>[] {
  const special = hours.special;
  if (!Array.isArray(special)) return [];
  const timeZone = typeof hours.timezone === 'string' ? hours.timezone : undefined;
  const todayDate = new Date().toLocaleDateString('en-CA', { timeZone });
  return (special as Array<Record<string, unknown>>)
    .filter((sh) => !sh.isClosed && typeof sh.date === 'string' &&
      (((sh.end_date as string) || (sh.date as string)) >= todayDate))
    .map((sh) => ({
      '@type': 'OpeningHoursSpecification',
      validFrom: sh.date,
      // A multi-day special is a continuous interval — validThrough its end date.
      validThrough: (sh.end_date as string) || sh.date,
      opens: (sh.open as string) ?? '00:00',
      closes: (sh.close as string) ?? '23:59',
    }));
}

export function buildStorefrontSchema(input: StorefrontSchemaInput): Record<string, unknown> {
  const label = storefrontTypeLabel(input.type);
  const address = input.address ? postalAddress(input.address) : undefined;
  const keywords = (input.keywords ?? []).filter((tag) => tag && tag.trim() !== '');

  const regularHours = input.hours ? openingHoursSpecification(input.hours) : [];
  const specialHours = input.hours ? specialOpeningHoursSpecification(input.hours) : [];

  return {
    '@context': 'https://schema.org',
    '@type': label.schemaType,
    name: input.businessName,
    openingHoursSpecification: regularHours.length > 0 ? regularHours : undefined,
    specialOpeningHoursSpecification: specialHours.length > 0 ? specialHours : undefined,
    description: input.description,
    image: input.imageUrl ? [input.imageUrl] : undefined,
    address,
    telephone: input.telephone || undefined,
    email: input.email || undefined,
    website: input.website || undefined,
    keywords: keywords.length > 0 ? keywords.join(', ') : undefined,
  };
}
