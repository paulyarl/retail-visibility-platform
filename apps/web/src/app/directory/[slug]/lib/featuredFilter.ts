import type { FeaturedOptionsState } from '@/services/CapabilityResolutionService';

// Merchant gate helper for client-side filtering
export function filterFeaturedProductsByMerchantPreferences(
  products: any[],
  state: FeaturedOptionsState | null
): any[] {
  const prefs = state?.merchantPreferences;
  if (!prefs || !prefs.featured_enabled) return [];
  return products.filter(product => {
    const type = product.featuredType || 'store_selection';
    const key = `featured_${type}` as keyof FeaturedOptionsState['merchantPreferences'];
    return prefs[key] === true;
  });
}
