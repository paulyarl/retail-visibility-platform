import type { PlaceListing } from '@/services/PlacesBrowsePublicService';

const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

export interface PlaceCoverageMarket {
  city: string;
  state: string | null;
  count: number;
}

export interface PlaceCoverageSummary {
  totalPlaces: number;
  totalCities: number;
  totalStates: number;
  markets: PlaceCoverageMarket[];
  primaryMarket: PlaceCoverageMarket;
  title: string;
  description: string;
  heroTitle: string;
  heroDescription: string;
  panelHeading: string;
  panelIntro: string;
}

function titleCase(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function stateName(state: string): string {
  const normalized = state.trim();
  return STATE_NAMES[normalized.toUpperCase()] ?? titleCase(normalized);
}

function marketLabel(market: PlaceCoverageMarket): string {
  return market.state ? `${market.city}, ${market.state.toUpperCase()}` : market.city;
}

function plural(count: number, singular: string, pluralWord = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function summarizePlaceCoverage(
  places: PlaceListing[],
  categoryCount = 0,
  totalPlaces = places.length,
): PlaceCoverageSummary | null {
  const byMarket = new Map<string, PlaceCoverageMarket>();

  for (const place of places) {
    const city = place.city?.trim();
    if (!city) continue;
    const state = place.state?.trim() || null;
    const key = `${city.toLowerCase()}|${state?.toLowerCase() ?? ''}`;
    const existing = byMarket.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      byMarket.set(key, { city, state, count: 1 });
    }
  }

  const markets = [...byMarket.values()].sort(
    (a, b) => b.count - a.count || a.city.localeCompare(b.city) || (a.state ?? '').localeCompare(b.state ?? ''),
  );
  const primaryMarket = markets[0];
  if (!primaryMarket) return null;

  const stateKeys = [...new Set(markets.map((market) => market.state?.trim().toUpperCase()).filter(Boolean))] as string[];
  const totalCities = markets.length;
  const totalStates = stateKeys.length;
  const singleState = totalStates === 1 ? stateKeys[0] : null;
  const singleStateName = singleState ? stateName(singleState) : null;

  const scopePhrase = totalStates === 0
    ? totalCities === 1
      ? `in ${primaryMarket.city}`
      : `in ${primaryMarket.city} and ${plural(totalCities - 1, 'nearby community', 'nearby communities')}`
    : singleState
      ? totalCities === 1
        ? `in ${marketLabel(primaryMarket)}`
        : `in ${primaryMarket.city} and ${plural(totalCities - 1, `nearby ${singleStateName} community`, `nearby ${singleStateName} communities`)}`
      : `across ${plural(totalCities, 'market')} in ${plural(totalStates, 'state')}`;

  const categoryPhrase = categoryCount > 0 ? ` across ${plural(categoryCount, 'category', 'categories')}` : '';
  const title = totalStates === 0
    ? `Local Businesses in ${primaryMarket.city} — VisibleShelf`
    : singleState
      ? `Local Businesses in ${marketLabel(primaryMarket)} — VisibleShelf`
      : `Local Businesses Across ${plural(totalStates, 'State')} — VisibleShelf`;
  const description = `Browse ${plural(totalPlaces, 'local business', 'local businesses')} ${scopePhrase}${categoryPhrase} on VisibleShelf. Claim your listing to take control.`;

  return {
    totalPlaces,
    totalCities,
    totalStates,
    markets,
    primaryMarket,
    title,
    description,
    heroTitle: title.replace(' — VisibleShelf', ''),
    heroDescription: `Browse ${plural(totalPlaces, 'local business', 'local businesses')} ${scopePhrase}${categoryPhrase}. Listings are assembled from public information. If this is your business, you can claim the listing for free and correct the details in a few minutes.`,
    panelHeading: totalStates === 0
      ? 'Coverage'
      : singleState
        ? `${singleStateName} coverage`
        : `${totalStates}-state coverage`,
    panelIntro: `VisibleShelf currently lists ${plural(totalPlaces, 'local business', 'local businesses')} ${scopePhrase}${categoryPhrase}. Every listing is assembled from public information and organized by city and category so you can focus on the area you shop in.`,
  };
}
