/**
 * Shop Profile Page
 * Professional public shop profile with exceptional user experience
 * Leverages existing platform assets and provides bi-directional navigation
 */

import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Store, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import ShopProfileClient from './ShopProfileClient';
import { getShopBySlug, type ShopData, type ShopResponse } from './getShopBySlug';
import { tenantPublicService } from '@/services/TenantPublicService';
import { publicDirectoryService } from '@/services/PublicDirectoryService';
import { publicUnifiedCapabilityService } from '@/services/PublicUnifiedCapabilityService';
import { StorefrontOptionFlags } from '@/services/CapabilityResolutionService';
import { publicFaqService } from '@/services/PublicFaqService';
import { PublicFaqOptionsFlags } from '@/services/CapabilityResolutionService';
import { StorefrontStatusPanel } from '@/components/storefront/StorefrontStatusPanel';
import { SocialPixels } from '@/components/tracking/SocialPixels';
import SeedPreviewTracker from '@/components/storefront/SeedPreviewTracker';
import SeedPreviewOwnerContact from '@/components/storefront/SeedPreviewOwnerContact';
import { clientLogger } from '@/lib/client-logger';
import { shopProfileCanonicalUrl } from '@/lib/seo-canonical';

interface ShopProfilePageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ 
    page?: string; 
    search?: string; 
    category?: string; 
    featured?: string;
    view?: string;
  }>;
}

// The shop profile is the same storefront as /tenant/{slug} with a weaker SSR
// payload, so it is suppressed from the index by canonicalizing to the
// storefront home — NOT by noindex (noindex voids the canonical, and a robots
// block stops the crawl before the canonical is read). It stays reachable and
// linked; crawlers keep discovering it (spec §4.9).
// Demo/seed-preview storefronts are sample pages for an unclaimed business —
// they must never be indexed (spec B-11). Conditional so real tenants' shops
// keep their normal crawling behavior.
export async function generateMetadata({ params }: ShopProfilePageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const tenantId = await publicDirectoryService.resolveBySlug(slug);
    if (tenantId) {
      const [tenantInfo, canonicalLookup] = await Promise.all([
        tenantPublicService.getPublicTenantInfo(tenantId),
        tenantPublicService.getStorefrontCanonical(tenantId),
      ]);

      if (tenantInfo?.isDemo) {
        return {
          title: `${tenantInfo.name} — Sample Storefront Preview`,
          robots: { index: false, follow: false },
        };
      }

      const businessName =
        tenantInfo?.profileData?.business_name || tenantInfo?.name || slug;
      const description =
        tenantInfo?.profileData?.business_description ||
        `Shop ${businessName} on VisibleShelf — browse products, hours, and contact information.`;

      return {
        title: `${businessName} — Shop Profile`,
        description,
        alternates: {
          canonical: shopProfileCanonicalUrl(canonicalLookup, tenantId),
        },
      };
    }
  } catch {
    // Fall through to default metadata
  }
  return {};
}

// Loading skeleton component
function ShopProfileSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header Skeleton */}
      <div className="bg-white border-b">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center space-x-4">
            <div className="h-10 w-10 bg-gray-200 rounded animate-pulse" />
            <div className="h-8 w-48 bg-gray-200 rounded animate-pulse" />
          </div>
        </div>
      </div>

      {/* Hero Section Skeleton */}
      <div className="bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="container mx-auto px-4 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <div className="flex items-start space-x-6">
                <div className="h-24 w-24 bg-gray-200 rounded-lg animate-pulse" />
                <div className="flex-1 space-y-3">
                  <div className="h-8 w-64 bg-gray-200 rounded animate-pulse" />
                  <div className="h-4 w-48 bg-gray-200 rounded animate-pulse" />
                  <div className="flex items-center space-x-4">
                    <div className="h-4 w-24 bg-gray-200 rounded animate-pulse" />
                    <div className="h-4 w-32 bg-gray-200 rounded animate-pulse" />
                  </div>
                </div>
              </div>
              <div className="h-20 w-full bg-gray-200 rounded animate-pulse" />
            </div>
            <div>
              <div className="h-64 w-full bg-gray-200 rounded-lg animate-pulse" />
            </div>
          </div>
        </div>
      </div>

      {/* Content Skeleton */}
      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          <div className="lg:col-span-3">
            <div className="h-12 w-full bg-gray-200 rounded animate-pulse mb-6" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-80 w-full bg-gray-200 rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
          <div>
            <div className="h-64 w-full bg-gray-200 rounded-lg animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

// Main Page Component
export default async function ShopProfilePage({ params, searchParams }: ShopProfilePageProps) {
  const { slug } = await params;

  // First, resolve tenant ID and fetch tenant info from base tables
  // This works even when MV excludes non-active tenants
  let businessHours = null;
  let tenantInfo = null;
  let tenantId: string | null = null;

  try {
    tenantId = await publicDirectoryService.resolveBySlug(slug);
    if (tenantId) {
      businessHours = await tenantPublicService.getBusinessHours(tenantId);
      tenantInfo = await tenantPublicService.getPublicTenantInfo(tenantId);
    }
  } catch (error) {
    clientLogger.error('Error fetching tenant info:', { detail: error });
  }

  // Fetch storefront option flags server-side (prioritized — no client waterfall)
  let storefrontOptionFlags: StorefrontOptionFlags | null = null;
  try {
    if (tenantId) {
      storefrontOptionFlags = await publicUnifiedCapabilityService.getStorefrontOptionFlags(tenantId);
    }
  } catch (error) {
    clientLogger.error('Error fetching storefront option flags:', { detail: error });
  }

  // Fetch FAQ options flags server-side (no client waterfall)
  let faqOptionsFlags: PublicFaqOptionsFlags | null = null;
  try {
    if (tenantId) {
      faqOptionsFlags = await publicUnifiedCapabilityService.getFaqOptionsFlags(tenantId);
    }
  } catch (error) {
    clientLogger.error('Error fetching FAQ options flags:', { detail: error });
  }

  // Fetch directory entry options (WhatsApp CTA number/visibility) server-side.
  // Seed-preview/demo tenants resolve to nothing — no settings row, no real
  // tier — so unclaimed previews never emit the CTA.
  let directoryEntryOptions: import('@/services/CapabilityResolutionService').DirectoryEntryOptionsState | null = null;
  try {
    if (tenantId) {
      directoryEntryOptions = await publicUnifiedCapabilityService.getDirectoryEntryOptionsState(tenantId);
    }
  } catch (error) {
    clientLogger.error('Error fetching directory entry options:', { detail: error });
  }
  const whatsappCtaNumber = directoryEntryOptions?.whatsappEnabled ? (directoryEntryOptions?.whatsappCtaNumber ?? null) : null;

  // Check if tenant has non-active status - show status panel instead of "not found"
  const showStatusPanel = tenantInfo ? (
    tenantInfo.subscriptionTier === 'google_only' || 
    tenantInfo.subscriptionTier === 'discovery' ||
    (tenantInfo.locationStatus && tenantInfo.locationStatus !== 'active') ||
    (tenantInfo.statusInfo && !tenantInfo.statusInfo.showStorefront) ||
    tenantInfo.showSubscriptionPanel === true
  ) : false;

  // For non-active tenants, construct minimal shop object from tenantInfo
  // This allows full page layout with status panel
  if (showStatusPanel && tenantInfo) {
    const profileData = tenantInfo.profileData || {};
    const minimalShopData: ShopData = {
      id: tenantInfo.id,
      name: tenantInfo.name,
      slug: tenantInfo.slug || slug,
      business_name: profileData.business_name || tenantInfo.name,
      imageUrl: profileData.logo_url,
      address: profileData.address_line1,
      city: profileData.city,
      state: profileData.state,
      zip_code: profileData.postal_code,
      location: `${profileData.city || ''}${profileData.city && profileData.state ? ', ' : ''}${profileData.state || ''}`,
      phone: profileData.phone_number,
      email: profileData.email,
      website: profileData.website,
      productCount: 0,
      is_published: tenantInfo.hasDirectory,
      primary_category: tenantInfo.directoryData?.primary_category,
      created_at: tenantInfo.createdAt,
    };

    const minimalShopResponse: ShopResponse = {
      success: true,
      data: {
        success: true,
        data: minimalShopData
      }
    };

    return (
      <Suspense fallback={<ShopProfileSkeleton />}>
        {tenantId && <SocialPixels tenantId={tenantId as string} usePublic />}
        {tenantInfo?.isDemo && <SeedPreviewTracker slug={slug} />}
        <ShopProfileClient
          shop={minimalShopResponse}
          businessHours={businessHours?.data}
          tenantInfo={tenantInfo}
          showStatusPanel={true}
          initialOptFlags={storefrontOptionFlags}
          initialFaqFlags={faqOptionsFlags}
          whatsappCtaNumber={whatsappCtaNumber}
        />
      </Suspense>
    );
  }

  // Fetch shop data from MV (only for active tenants)
  const shop = await getShopBySlug(slug);

  // If no shop found and no status panel, show not found page
  if (!shop || !shop.success || !shop.data || !shop.data.success || !shop.data.data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Store className="h-16 w-16 text-gray-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Shop Not Found</h1>
          <p className="text-gray-600 mb-6">
            The shop you're looking for doesn't exist or hasn't been set up yet.
          </p>
          <Link href="/shops" className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Shops
          </Link>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<ShopProfileSkeleton />}>
      {tenantId && <SocialPixels tenantId={tenantId as string} usePublic />}
      {tenantInfo?.isDemo && <SeedPreviewTracker slug={slug} />}
      {tenantInfo?.isDemo && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="container mx-auto px-4 py-2 text-center text-sm text-amber-800">
            This is a sample storefront preview. Products shown are examples — this business has not claimed this page yet.
          </div>
          {/* D-1: owner-facing claim/removal path — anonymous CRM inquiry
              resolved to the seed + logged on its outreach timeline */}
          <div className="container mx-auto px-4 pb-3">
            <SeedPreviewOwnerContact slug={slug} businessName={tenantInfo.name} />
          </div>
        </div>
      )}
      <ShopProfileClient
        shop={shop}
        businessHours={businessHours?.data}
        tenantInfo={tenantInfo}
        showStatusPanel={showStatusPanel}
        initialOptFlags={storefrontOptionFlags}
        initialFaqFlags={faqOptionsFlags}
        whatsappCtaNumber={whatsappCtaNumber}
      />
    </Suspense>
  );
}

