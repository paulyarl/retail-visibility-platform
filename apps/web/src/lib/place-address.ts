/**
 * formatPlaceAddress — one address formatting rule for the /place shelf
 * graph. Seed rows are inconsistent: some carry the full address in
 * `address` (city/state/zip embedded, zipCode null) while others carry
 * street-only plus separate city/state/zip. Blind concatenation produced
 * "1108 E Stop 11 Rd, Indianapolis, IN 46227, Indianapolis, IN".
 *
 * Rule: when the street already contains the city or state token, treat it
 * as a full address and append nothing; otherwise compose
 * "street, city, ST zip" with no comma before the zip (copy row C-28).
 */
export function formatPlaceAddress(parts: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
}): string {
  const street = (parts.address || '').trim();
  const city = (parts.city || '').trim();
  const state = (parts.state || '').trim();
  const zip = (parts.zipCode || '').trim();

  const streetLower = street.toLowerCase();
  const streetHasPlace =
    (city && streetLower.includes(city.toLowerCase())) ||
    (state && new RegExp(`[,\s]${state.toLowerCase()}\b`).test(streetLower));

  if (streetHasPlace) {
    // Already a full address — append the zip only when it isn't there.
    return zip && !street.includes(zip) ? `${street} ${zip}` : street;
  }

  const base = [street, city, state].filter(Boolean).join(', ');
  return zip ? `${base}${base ? ' ' : ''}${zip}` : base;
}
