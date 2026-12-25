/**
 * Surface-policy copy (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md §3.3).
 *
 * The disclaimer is a shared constant so the legal line cannot drift
 * between pages — every Google-surface marketing claim carries the `*`
 * footnote pointing here verbatim.
 */

export const SURFACE_POLICY_DISCLAIMER =
  "*Google product surfaces (Search, Shopping, Maps, See What's In Store) are available for products and categories permitted under Google's listing policies. Age-restricted and regulated categories are not eligible for Google product listings.";

/** §3.1 readout shapes — mirrors the API DTOs (web can't import apps/api). */
export type SurfaceState = 'ineligible_tenant' | 'items_gated' | 'eligible';
export type CheckoutSurfaceState = 'reserve_only' | 'partial_reserve' | 'eligible';

export interface SurfacePolicyReadout {
  tenantRegulated: boolean;
  matchedCategory: string | null;
  flaggedItemCount: number;
  eligibleItemCount: number;
  surfaces: {
    gmc_products: SurfaceState;
    swis_local: SurfaceState;
    meta_feed: SurfaceState;
    tiktok_feed: SurfaceState;
    checkout: CheckoutSurfaceState;
  };
}

export interface SurfacePolicyCategoryReadout {
  policies: { id: string; name: string | null; channels: string[]; enforcement: string }[];
  ageTags: string[];
}

/** §3.2 — honest tenant-facing copy for the regulated-catalog state. */
export const REGULATED_CATALOG_NOTICE =
  'Your catalog category is restricted on Google commerce surfaces. ' +
  'Your Business Profile stays live — products can still be reserved for in-store pickup.';

/** §3.2 — pre-tenant claim page copy (informational, never blocking). */
export const CATEGORY_POLICY_NOTICE =
  "Google shopping surfaces aren't available for this business category; your listing and storefront are unaffected.";
