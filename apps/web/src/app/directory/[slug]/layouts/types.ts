import type { PublicFaqOptionsFlags, PublicCrmOptionsFlags, FeaturedOptionsState, DirectoryEntryOptionsState } from '@/services/CapabilityResolutionService';
import type { ActiveFeaturedResult } from '@/services/ActiveFeaturedService';
import type { ShelfSiblings, SecondaryShelf } from '@/lib/place-shelves';

export type DirectoryEntryLayoutKey = 'classic' | 'editorial' | 'immersive' | 'premium';

export interface DirectoryEntryLayoutProps {
  tenantId: string;
  listing: any;
  tenantLogo: string | null;
  businessProfile: any;
  businessHours: any;
  storefrontCategories: { categories: any[]; uncategorizedCount: number };
  featuredProducts: any[];
  activeFeatured?: ActiveFeaturedResult;
  relatedProducts: any[];
  tenantInfo: any;
  slugForRelated: string;
  showStatusPanel: boolean;
  hoursStatus: any;
  isRetailStore: boolean;
  isOnlineStore: boolean;
  isServiceStore: boolean;
  showsHours: boolean;
  showsMap: boolean;
  showsLocation: boolean;
  currentUrl: string;
  baseUrl: string;
  faqFlags: PublicFaqOptionsFlags | null;
  crmFlags: PublicCrmOptionsFlags | null;
  paymentGatewayStatus: { hasActiveGateway: boolean; defaultGatewayType: string | null };
  featuredOptionsState: FeaturedOptionsState | null;
  actualProductCount: number;
  storeStatus: any;
  fullAddress: string;
  isDemo?: boolean;
  demoExpiresAt?: string | null;
  spotlightCoupon?: any;
  directoryEntryOptions?: DirectoryEntryOptionsState | null;
  isStorefrontEnabled?: boolean;
  /** "More {shelf} in {city}" seed-siblings rail — entry page only. */
  shelfSiblings?: ShelfSiblings | null;
  /** Secondary-shelf chips for the "Browse more places" strip — the claimed
   *  listing's secondary_categories resolved to live shelves. */
  secondaryShelves?: SecondaryShelf[];
}
