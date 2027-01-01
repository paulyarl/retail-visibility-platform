"use client";

import { useEffect, useLayoutEffect, useState, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Card, Button } from '@mantine/core';
import { Badge, AnimatedCard } from "@/components/ui";
import { useCountUp } from "@/hooks/useCountUp";
import { usePlatformComplete } from "@/hooks/dashboard/usePlatformComplete";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useUTM } from "@/hooks/useUTM";
import { platformHomeService } from '@/services/PlatformHomeSingletonService';
import { useStoreStatus } from "@/hooks/useStoreStatus";
import { tenantPublicService } from '@/services/TenantPublicService';
import { platformPublicService } from '@/services/PlatformPublicService';
import { usePartnerEligibility } from '@/hooks/usePartnerEligibility';
import Image from "next/image";
import { canManageTenantSettings } from "@/lib/auth/access-control";
import PublicFooter from "@/components/PublicFooter";
import FeaturesShowcase, { ShowcaseMode } from "@/components/FeaturesShowcase";
import { StorefrontDemoPanel } from "@/components/landing/StorefrontDemoPanel";
import { NarrativeSpineBand } from "@/components/landing/NarrativeSpineBand";
import { computeStoreStatus } from "@/lib/hours-utils";
import { SubscriptionStatusGuide } from "@/components/subscription/SubscriptionStatusGuide";
import { trackBehaviorClient } from '@/utils/behaviorTracking';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { clientLogger } from '@/lib/client-logger';
import { tenantSetupPath } from '@/lib/tenant-navigation';
import { SurfacePolicyFootnote } from '@/components/policy/SurfacePolicyFootnote';
import { TIER_PRICING } from '@/lib/tiers/tier-features';

const LandingHero = dynamic(
  () => import("@/components/landing/LandingHero").then((m) => m.LandingHero),
  { ssr: false }
);


export default function PlatformHomeClient({ introRendered }: { introRendered: boolean }) {
  // Prevent SSR rendering of Mantine components
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    // Track landing page view
    trackBehaviorClient({
      entityType: 'platform',
      entityId: 'platform_home',
      entityName: 'Platform Home',
      pageType: 'platform_home'
    });
  }, []);

  if (!mounted) {
    // The hero + summary above this are server-rendered, so the placeholder
    // only covers the interactive remainder — a full-viewport spinner here
    // would push the footer down and then collapse it on hydration.
    return (
      <div className="min-h-[50vh] bg-neutral-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return <Home introRendered={introRendered} />;
}

function Home({ introRendered }: { introRendered: boolean }) {
  const { isAuthenticated, isLoading: authLoading, user } = useAuth();
  const { withUTM } = useUTM();
  // Agency members land on their portal; everyone else gets the public
  // program page. Visitors skip the eligibility fetch entirely.
  const partnerEligible = usePartnerEligibility(isAuthenticated);

  // Use consolidated platform dashboard hook
  const { loading } = usePlatformComplete({ isAuthenticated });

  const [scopedLinks, setScopedLinks] = useState<{ items: string; createItem: string; tenants: string; settingsTenant: string }>({
    items: "/items",
    createItem: "/items?create=true",
    tenants: "/tenants",
    settingsTenant: "/settings",
  });
  const [hoursInfo, setHoursInfo] = useState<{ hasHours: boolean; today?: string } | null>(null);
  const [tenantData, setTenantData] = useState<{ name: string; logoUrl?: string; bannerUrl?: string } | null>(null);
  const [showcaseMode, setShowcaseMode] = useState<ShowcaseMode>('hybrid');
  const [platformStats, setPlatformStats] = useState({
    activeRetailers: 0,
    activeRetailersFormatted: '0',
    productsListed: 0,
    productsListedFormatted: '0',
    storefrontsLive: 0,
    storefrontsLiveFormatted: '0',
    platformUptime: 99.9,
    platformUptimeFormatted: '99.9%',
    // Additional fields for authenticated users
    totalUsers: 0,
    activeUsers: 0,
    systemHealth: null,
    growthMetrics: null
  });

  // Extract stats from platform stats state (after it's loaded)
  const stats = useMemo(() => ({
    total: platformStats.productsListed || 0,
    active: platformStats.productsListed || 0,
    syncIssues: 0, // Platform doesn't have sync issues
    locations: platformStats.activeRetailers || 0,
    isChain: false, // Platform view shows all tenants
    organizationName: null, // Platform view
  }), [platformStats.productsListed, platformStats.activeRetailers]);
  const selectedTenantId = null; // Platform view doesn't have selected tenant

  // Fetch platform stats for all users (public and authenticated)
  useEffect(() => {
    if (!authLoading) {
      const fetchPlatformStats = async () => {
        try {
          let statsData;

          if (isAuthenticated) {
            // Authenticated users get full data from platform dashboard
            const { platformDashboardService } = await import('@/services/PlatformDashboardSingletonService');
            const dashboardData = await platformDashboardService.getPlatformDashboard();
            //  console.log('Platform dashboardData:', dashboardData);
            statsData = dashboardData?.stats;
            //  console.log('About to setPlatformStats with data:', statsData);
          } else {
            // Public users get limited data from public service
            statsData = await platformPublicService.getPlatformStats();
            //   console.log('Platform statsData:', statsData);
          }

          // Transform to match expected state format
          setPlatformStats({
            activeRetailers: (statsData as any).activeRetailers || (statsData as any).activeTenants || (statsData as any).totalTenants || 0,
            activeRetailersFormatted: ((statsData as any).activeRetailers || (statsData as any).activeTenants || (statsData as any).totalTenants || 0).toLocaleString(),
            productsListed: (statsData as any).productsListed || (statsData as any).activeItems || (statsData as any).totalItems || (statsData as any).totalProducts || 0,
            productsListedFormatted: ((statsData as any).productsListed || (statsData as any).activeItems || (statsData as any).totalItems || (statsData as any).totalProducts || 0).toLocaleString(),
            storefrontsLive: (statsData as any).storefrontsLive || Math.floor(((statsData as any).activeTenants || (statsData as any).totalTenants || 0) * 0.5),
            storefrontsLiveFormatted: ((statsData as any).storefrontsLive || Math.floor(((statsData as any).activeTenants || (statsData as any).totalTenants || 0) * 0.5)).toLocaleString(),
            platformUptime: (statsData as any).platformUptime || 99.9,
            platformUptimeFormatted: (statsData as any).platformUptimeFormatted || '99.9%',
            // Add additional data for authenticated users
            totalUsers: (statsData as any).totalUsers || 0,
            activeUsers: (statsData as any).activeUsers || 0,
            systemHealth: (statsData as any).systemHealth || null,
            growthMetrics: (statsData as any).growthMetrics || null
          });
        } catch (error) {
          // Silently fail - platform stats are non-critical for user experience
          clientLogger.warn('[Platform Stats] Failed to load public stats, using defaults');
        }
      };
      fetchPlatformStats();
    }
  }, [isAuthenticated, authLoading]);

  // Fetch showcase mode configuration
  useEffect(() => {
    const fetchShowcaseConfig = async () => {
      try {
        // Check for preview mode in URL
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const preview = params.get('preview_showcase') as ShowcaseMode;
          if (preview) {
            setShowcaseMode(preview);
            return;
          }
        }

        // Use platformPublicService for consistent caching and metrics
        const config = await platformPublicService.getFeaturesShowcaseConfig();
        // console.log(`config: ${config}`);
        // Map config mode to expected ShowcaseMode type
        const modeMap: Record<string, ShowcaseMode> = {
          'hybrid': 'hybrid',
          'featured': 'grid',
          'recent': 'slider',
          'trending': 'tabs'
        };
        setShowcaseMode(modeMap[config.mode] || 'hybrid');
      } catch (error) {
        // Silently fail - showcase config is non-critical, defaults to 'hybrid'
        clientLogger.warn('[Showcase Config] Failed to load config, using hybrid mode');
        setShowcaseMode('hybrid');
      }
    };
    fetchShowcaseConfig();
  }, []);

  // Fetch tenant business hours when a tenant is selected
  useEffect(() => {
    const fetchHours = async () => {
      try {
        if (!selectedTenantId) { setHoursInfo(null); return; }

        // Use TenantPublicService for tenant profile data
        const profile = await tenantPublicService.getPublicTenantProfile(selectedTenantId);

        if (!profile) {
          setHoursInfo(null);
          return;
        }


        const hours = profile?.hours;
        let hasHours = false;
        if (Array.isArray(hours)) hasHours = hours.length > 0;
        else if (hours && typeof hours === 'object') hasHours = Object.keys(hours).filter(k => k !== 'timezone' && k !== 'special').length > 0;

        // Use shared utility to compute store status (handles special hours too!)
        const status = computeStoreStatus(hours);
        const today = status?.label;

        setHoursInfo({ hasHours, today });
      } catch {
        setHoursInfo(null);
      }
    };
    fetchHours();
  }, [selectedTenantId]);

  // Fetch tenant details (logo/banner) when tenant ID is available
  useEffect(() => {
    const fetchTenantDetails = async () => {
      if (!selectedTenantId) return;

      try {
        // Use appropriate service based on authentication state
        const tenantInfo = isAuthenticated
          ? await platformHomeService.getTenant(selectedTenantId)
          : await tenantPublicService.getPublicTenantInfo(selectedTenantId);

        if (tenantInfo) {
          setTenantData({
            name: tenantInfo.name,
            logoUrl: tenantInfo.logoUrl,
            bannerUrl: tenantInfo.bannerUrl,
          });
        }
      } catch (error) {
        // Silently fail - tenant details are non-critical for dashboard
        clientLogger.warn('[Tenant Details] Failed to load logo/banner, continuing without them');
      }
    };

    fetchTenantDetails();
  }, [selectedTenantId]);

  // Compute tenant-scoped quick action links independently for faster UI readiness
  useLayoutEffect(() => {
    const override = typeof window !== 'undefined' ? localStorage.getItem('ff_tenant_urls') === 'on' : false;
    // Try to get tenantId from multiple sources
    const tenantId = selectedTenantId || (typeof window !== 'undefined' ? localStorage.getItem('tenantId') : null);
    const on = override || process.env.NEXT_PUBLIC_FF_TENANT_URLS !== 'false';

    if (on && tenantId) {
      setScopedLinks({
        items: `/t/${tenantId}/items`,
        createItem: `/t/${tenantId}/items?create=true`,
        tenants: `/tenants`,
        settingsTenant: `/t/${tenantId}/settings`,
      });
    } else {
      setScopedLinks({ items: "/items", createItem: "/items?create=true", tenants: "/tenants", settingsTenant: "/settings" });
    }
  }, [selectedTenantId, loading]);

  // Animated counts for metrics
  const inventoryCount = useCountUp(stats.total);
  const listingsCount = useCountUp(stats.active);
  const syncIssuesCount = useCountUp(stats.syncIssues);
  const locationsCount = useCountUp(stats.locations);
  // console.log(`Selected TenantId: ${selectedTenantId}`);
  const { status: hoursStatus } = useStoreStatus(selectedTenantId || undefined, false); // Public scope

  // The hero + summary are server-rendered for visitors (see page.tsx). This
  // fallback only fires when the server could not tell the session apart from
  // a stale auth cookie, so the visitor still gets the intro after hydration.
  const showHero = !introRendered && !isAuthenticated && !authLoading;

  return (
    <div className="vs-home-redesign min-h-screen bg-neutral-50 flex flex-col">
      {/* Animated shader hero for unauthenticated visitors */}
      {showHero && <LandingHero businessCount={platformStats.activeRetailers} />}
      {showHero && <NarrativeSpineBand />}

      {/* Main Content */}
      <main 
        id="landing-content"
        className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-6 sm:py-8 scroll-mt-0"
      >
        {/* Subscription Status Guide: only visible during maintenance or freeze windows */}
        {isAuthenticated && <SubscriptionStatusGuide />}

        {/* Banner Hero Section (if authenticated and banner exists) */}
        {isAuthenticated && tenantData?.bannerUrl && (
          <div className="mb-6 sm:mb-8">
            <div className="relative w-full h-40 sm:h-48 md:h-64 rounded-lg overflow-hidden shadow-lg">
              <Image
                src={tenantData.bannerUrl}
                alt={`${tenantData.name} banner`}
                fill
                className="object-cover"
                priority
              />
            </div>

          </div>
        )}

        {/* Welcome Section — authenticated only. Visitors open on the
            executive summary instead (the summary band below), so the
            internal "Platform Overview" label never reaches them. */}
        {isAuthenticated && (
          <div className="mb-6 sm:mb-8">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 mb-2">
              {tenantData?.logoUrl && (
                <div className="relative w-12 h-12 sm:w-16 sm:h-16 flex-shrink-0">
                  <Image
                    src={tenantData.logoUrl}
                    alt={tenantData.name}
                    fill
                    className="object-contain rounded-lg"
                  />
                  {/* Hours Badge - Status */}
                  <HoursStatusBadge status={hoursStatus} />

                </div>
              )}
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900">
                  {user?.firstName
                    ? `Welcome, ${user.firstName}!`
                    : (user?.businessName
                      ? `${user.businessName} Dashboard`
                      : 'Welcome to Your Dashboard')}
                </h2>
                <p className="text-sm sm:text-base text-neutral-600 mt-1">
                  {stats.isChain
                    ? `Managing ${stats.locations} locations across ${stats.organizationName || 'your organization'}`
                    : 'Manage your retail inventory and visibility across platforms'}
                </p>
              </div>
            </div>
          </div>
        )}
        {/* Visitor flow — the executive summary is server-rendered above by
            page.tsx; this is the interactive remainder. */}
        {!isAuthenticated && !authLoading && (
          <div className="vs-visitor-flow mb-6 sm:mb-8">

            {/* Public Platform Health - For visitors/non-authenticated users */}
            <div className="vs-metrics-grid grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 md:gap-6 mb-6 sm:mb-8">
              <AnimatedCard delay={0} className="p-4 sm:p-5 md:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-neutral-600">Shops on VisibleShelf</p>
                    <motion.p
                      className="text-2xl sm:text-3xl font-bold text-neutral-900 mt-1 sm:mt-2"
                      initial={{ scale: 0.5 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.2, type: "spring" }}
                    >
                      {platformStats.activeRetailersFormatted}
                    </motion.p>
                    <p className="text-xs sm:text-sm text-neutral-500 mt-0.5 sm:mt-1">making their shelves visible</p>
                  </div>
                  <div className="h-10 w-10 sm:h-12 sm:w-12 bg-primary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </div>
                </div>
              </AnimatedCard>

              <AnimatedCard delay={0.1} className="p-4 sm:p-5 md:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-neutral-600">Products Listed</p>
                    <motion.p
                      className="text-2xl sm:text-3xl font-bold text-neutral-900 mt-1 sm:mt-2"
                      initial={{ scale: 0.5 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.3, type: "spring" }}
                    >
                      {platformStats.productsListedFormatted}
                    </motion.p>
                    <p className="text-xs sm:text-sm text-neutral-500 mt-0.5 sm:mt-1">products live on shelves shoppers can see</p>
                  </div>
                  <div className="h-12 w-12 bg-success rounded-lg flex items-center justify-center">
                    <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                    </svg>
                  </div>
                </div>
              </AnimatedCard>

              <AnimatedCard delay={0.2} className="p-4 sm:p-5 md:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-neutral-600">Avg. products per shop</p>
                    <motion.p
                      className="text-2xl sm:text-3xl font-bold text-neutral-900 mt-1 sm:mt-2"
                      initial={{ scale: 0.5 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.4, type: "spring" }}
                    >
                      {platformStats.activeRetailers > 0
                        ? Math.round(platformStats.productsListed / platformStats.activeRetailers).toLocaleString()
                        : '—'}
                    </motion.p>
                    <p className="text-xs sm:text-sm text-neutral-500 mt-0.5 sm:mt-1">products live per shop</p>
                  </div>
                  <div className="h-10 w-10 sm:h-12 sm:w-12 bg-info rounded-lg flex items-center justify-center flex-shrink-0">
                    <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                  </div>
                </div>
              </AnimatedCard>
            </div>

            {/* Help Desk Support CTA — moved to the end of the visitor flow;
                it was reading as the fifth band, before the product was
                explained. */}
          </div>
        )}

        {/* Platform Overview - Only for chains with multiple locations */}
        {!loading && stats.isChain && stats.locations > 1 && (
          <div className="mb-6 sm:mb-8">
            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 mb-4">
              <h3 className="text-lg sm:text-xl font-semibold text-neutral-900 flex-1 min-w-0">
                {stats.organizationName} - Platform Overview
              </h3>
              <Badge variant="default" className="bg-primary-600 text-white flex-shrink-0">
                {stats.locations} Locations
              </Badge>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
              <Card className="p-3 sm:p-4">
                <p className="text-xs sm:text-sm text-neutral-600 mb-1">Total Locations</p>
                <p className="text-xl sm:text-2xl font-bold text-neutral-900">{stats.locations}</p>
                <p className="text-xs text-neutral-500 mt-1">Across organization</p>
              </Card>
              <Card className="p-3 sm:p-4">
                <p className="text-xs sm:text-sm text-neutral-600 mb-1">Organization Type</p>
                <p className="text-xl sm:text-2xl font-bold text-neutral-900">Chain</p>
                <p className="text-xs text-neutral-500 mt-1">Multi-location</p>
              </Card>
              <Card className="p-3 sm:p-4">
                <p className="text-xs sm:text-sm text-neutral-600 mb-1">Current View</p>
                <p className="text-base sm:text-lg font-bold text-neutral-900 truncate" title={selectedTenantId || ''}>
                  {selectedTenantId ? 'Single Location' : 'All'}
                </p>
                <Link href="/tenants" className="text-xs text-primary-600 hover:underline mt-1 block">
                  Switch location
                </Link>
              </Card>
              <Card className="p-3 sm:p-4">
                <p className="text-xs sm:text-sm text-neutral-600 mb-1">Quick Access</p>
                <Link href="/tenants">
                  <Button variant="gradient" style={{ color: 'white' }} size="sm" className="w-full mt-1">
                    View All Locations
                  </Button>
                </Link>
              </Card>
            </div>
            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-900">
                <strong>Note:</strong> Metrics below show data for the currently selected location.
                <Link href="/tenants" className="text-blue-600 hover:underline ml-1">
                  Switch locations
                </Link> to view different store data.
              </p>
            </div>
          </div>
        )}

        {/* Empty State - Only show for authenticated users */}
        {!loading && isAuthenticated && stats.total === 0 && (
          <Card className="col-span-full text-center p-6 sm:p-8 md:p-12 mb-6 sm:mb-8">
            <div className="max-w-md mx-auto">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center border-2 border-neutral-900 bg-blue-600 text-white"><svg aria-hidden="true" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4.2 9.4 5.6 5h12.8l1.4 4.4M4.2 9.4v10.8h16V9.4M9.8 20.2v-5.6h4.4v5.6" /></svg></div>
              <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 mb-2">Welcome to Your Dashboard!</h3>
              <p className="text-sm sm:text-base text-neutral-600 mb-6">
                Let's get your storefront up and running. Start by adding your first product.
              </p>
              <Link href={scopedLinks.createItem}>
                <Button variant="gradient" style={{ color: 'white' }} size="lg" className="w-full sm:w-auto">
                  <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Add Your First Product
                </Button>
              </Link>
            </div>
          </Card>
        )}

        {/* Hero Metrics — authenticated only. `stats` derives from
            platformStats, so for visitors this row repeats the
            platform-health badges above with the same numbers under
            tenant labels (Catalog Size = Products Listed, etc.). */}
        {isAuthenticated && !loading && stats.total > 0 && stats.isChain && stats.locations > 1 && (
          <h3 className="text-lg font-semibold text-neutral-900 mb-4">
            Current Location Metrics
          </h3>
        )}
        {isAuthenticated && (loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i} className="p-6">
                <div className="animate-pulse">
                  <div className="h-4 bg-neutral-200 rounded w-24 mb-3"></div>
                  <div className="h-10 bg-neutral-200 rounded w-16 mb-2"></div>
                  <div className="h-3 bg-neutral-200 rounded w-20"></div>
                </div>
              </Card>
            ))}
          </div>
        ) : stats.total > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <Link href={scopedLinks.items}>
              <AnimatedCard delay={0} className="p-6 cursor-pointer hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-neutral-600">Catalog Size</p>
                    <motion.p
                      className="text-3xl font-bold text-neutral-900 mt-2"
                      initial={{ scale: 0.5 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.2, type: "spring" }}
                    >
                      {inventoryCount}
                    </motion.p>
                    <p className="text-sm text-neutral-500 mt-1">total products</p>
                  </div>
                  <motion.div
                    className="h-12 w-12 bg-primary-100 rounded-lg flex items-center justify-center"
                    whileHover={{ scale: 1.1, rotate: 5 }}
                    transition={{ type: "spring", stiffness: 400 }}
                  >
                    <svg aria-hidden="true" className="h-6 w-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                    </svg>
                  </motion.div>
                </div>
              </AnimatedCard>
            </Link>

            <AnimatedCard delay={0.1} className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-600">Live Products</p>
                  <motion.p
                    className="text-3xl font-bold text-neutral-900 mt-2"
                    initial={{ scale: 0.5 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.3, type: "spring" }}
                  >
                    {listingsCount}
                  </motion.p>
                  <p className="text-sm text-neutral-500 mt-1">synced to Google</p>
                </div>
                <motion.div
                  className="h-12 w-12 bg-success rounded-lg flex items-center justify-center"
                  whileHover={{ scale: 1.1, rotate: 5 }}
                  transition={{ type: "spring", stiffness: 400 }}
                >
                  <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </motion.div>
              </div>
            </AnimatedCard>

            {/* Google Sync Status - Actionable metric */}
            <AnimatedCard delay={0.2} className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-600">Sync issues</p>
                  <motion.p
                    className="text-3xl font-bold text-neutral-900 mt-2"
                    initial={{ scale: 0.5 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.4, type: "spring" }}
                  >
                    {syncIssuesCount}
                  </motion.p>
                  <p className="text-sm text-neutral-500 mt-1">{syncIssuesCount > 0 ? 'items need sync' : 'all products are synced'}</p>
                </div>
                <motion.div
                  className={`h-12 w-12 ${syncIssuesCount > 0 ? 'bg-warning' : 'bg-success'} rounded-lg flex items-center justify-center`}
                  whileHover={{ scale: 1.1, rotate: 5 }}
                  transition={{ type: "spring", stiffness: 400 }}
                >
                  <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </motion.div>
              </div>
            </AnimatedCard>

            {/* Locations Count - Context-aware */}
            <Link href={scopedLinks.tenants}>
              <AnimatedCard delay={0.3} className="p-6 cursor-pointer hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-neutral-600">
                      {stats.isChain ? 'Chain Locations' : 'Your Locations'}
                    </p>
                    <motion.p
                      className="text-3xl font-bold text-neutral-900 mt-2"
                      initial={{ scale: 0.5 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.5, type: "spring" }}
                    >
                      {locationsCount}
                    </motion.p>
                    <p className="text-sm text-neutral-500 mt-1">
                      {stats.isChain && stats.organizationName ? stats.organizationName : 'manage stores'}
                    </p>
                  </div>
                  <motion.div
                    className="h-12 w-12 bg-info rounded-lg flex items-center justify-center"
                    whileHover={{ scale: 1.1, rotate: 5 }}
                    transition={{ type: "spring", stiffness: 400 }}
                  >
                    <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </motion.div>
                </div>
              </AnimatedCard>
            </Link>
          </div>
        ) : null)}

        {/* Business Hours Card (tenant-scoped) */}
        {isAuthenticated && selectedTenantId && (
          <div className="mb-6">
            <AnimatedCard delay={0.35} className="p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-3">
                    <svg aria-hidden="true" className="h-5 w-5 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <h3 className="text-base sm:text-lg font-bold text-neutral-900">Business Hours</h3>
                  </div>
                  {hoursInfo?.hasHours ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      {hoursInfo.today ? (() => {
                        // Parse status from label (e.g., "Open now • Closes at 5:00 PM" or "Closed • Opens today at 9:00 AM")
                        const isOpen = hoursInfo.today.startsWith('Open');
                        const dotColor = isOpen ? 'bg-green-500' : 'bg-red-500';
                        const statusText = isOpen ? 'Open' : 'Closed';
                        const statusColor = isOpen ? 'text-green-700' : 'text-red-700';

                        return (
                          <>
                            <span className={`inline-block w-2.5 h-2.5 rounded-full ${dotColor}`}></span>
                            <span className={`font-semibold ${statusColor}`}>{statusText}</span>
                            <span className="text-neutral-400">•</span>
                            <span className="text-sm sm:text-base text-neutral-900">{hoursInfo.today}</span>
                          </>
                        );
                      })() : <span className="text-sm sm:text-base text-neutral-900">Hours configured</span>}


                      {/* Hours Badge - Status */}
                      <HoursStatusBadge status={hoursStatus} />
                    </div>
                  ) : (
                    <p className="text-sm sm:text-base text-neutral-500">
                      Set your store hours to display them here.
                    </p>
                  )}
                </div>
                {(() => {
                  // Use centralized permission helper
                  if (!user || !canManageTenantSettings(user, selectedTenantId)) return null;
                  return (
                    <Link href={`/t/${selectedTenantId}/settings/hours`} className="w-full sm:w-auto">
                      <Button variant='gradient' style={{ color: 'white' }} size="md" className="w-full sm:w-auto whitespace-nowrap font-semibold">
                        {hoursInfo?.hasHours ? 'Manage hours' : 'Set hours'}
                      </Button>
                    </Link>
                  );
                })()}
              </div>
            </AnimatedCard>
          </div>
        )}

        {/* Quick Actions - Different for authenticated vs visitors */}
        <div className="vs-quick-grid grid grid-cols-1 lg:grid-cols-2 gap-6">
          {isAuthenticated ? (
            <>
              <AnimatedCard delay={0.4} hover={false}>
                <div className="p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-3 w-3 rounded-full bg-blue-500"></div>
                    <div className="flex-1">
                      <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">Quick Actions</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Get started with common tasks</p>
                    </div>
                  </div>
                  <div className="space-y-2 sm:space-y-3">
                    {selectedTenantId && (
                      <Link href={`/tenant/${selectedTenantId}`} className="block" target="_blank">
                        <Button variant="primary" className="w-full justify-start" size="md" style={{ color: 'white' }}>
                          <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                          </svg>
                          View Your Storefront
                        </Button>
                      </Link>
                    )}
                    <Link href={scopedLinks.tenants} className="block">
                      <Button variant='gradient' style={{ color: 'white' }} className="w-full justify-start" size="md">
                        <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                        </svg>
                        Manage Locations
                      </Button>
                    </Link>
                    <Link href={scopedLinks.items} className="block">
                      <Button variant='gradient' style={{ color: 'white' }} className="w-full justify-start" size="md">
                        <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                        </svg>
                        View Inventory
                      </Button>
                    </Link>
                    <Link href={scopedLinks.createItem} className="block">
                      <Button variant='gradient' style={{ color: 'white' }} className="w-full justify-start" size="md">
                        <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        Add New Product
                      </Button>
                    </Link>
                  </div>
                </div>
              </AnimatedCard>

              <AnimatedCard delay={0.5} hover={false}>
                <div className="p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-3 w-3 rounded-full bg-green-500"></div>
                    <div className="flex-1">
                      <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">Getting Started</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Complete your store setup</p>
                    </div>
                  </div>
                  <div className="space-y-3 sm:space-y-4">
                    <Link href={selectedTenantId ? tenantSetupPath(selectedTenantId) : "/tenants"} className="flex items-start gap-3 p-3 sm:p-4 rounded-lg hover:bg-neutral-50 transition-colors cursor-pointer group">
                      <div className="h-7 w-7 sm:h-6 sm:w-6 rounded-full bg-primary-600 text-white flex items-center justify-center text-sm font-medium flex-shrink-0 group-hover:scale-110 transition-transform">
                        1
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 group-hover:text-primary-600 transition-colors text-sm sm:text-base">Complete Business Profile</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">Set up your store identity and details</p>
                      </div>
                    </Link>
                    <Link href={scopedLinks.createItem} className="flex items-start gap-3 p-3 sm:p-4 rounded-lg hover:bg-neutral-50 transition-colors cursor-pointer group">
                      <div className="h-7 w-7 sm:h-6 sm:w-6 rounded-full bg-neutral-300 text-neutral-600 flex items-center justify-center text-sm font-medium flex-shrink-0 group-hover:bg-primary-600 group-hover:text-white group-hover:scale-110 transition-transform">
                        2
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 group-hover:text-primary-600 transition-colors text-sm sm:text-base">Add inventory items</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">Upload products with photos</p>
                      </div>
                    </Link>
                    <Link href={scopedLinks.settingsTenant} className="flex items-start gap-3 p-3 sm:p-4 rounded-lg hover:bg-neutral-50 transition-colors cursor-pointer group">
                      <div className="h-7 w-7 sm:h-6 sm:w-6 rounded-full bg-neutral-300 text-neutral-600 flex items-center justify-center text-sm font-medium flex-shrink-0 group-hover:bg-primary-600 group-hover:text-white group-hover:scale-110 transition-transform">
                        3
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 group-hover:text-primary-600 transition-colors text-sm sm:text-base">Connect to Google</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">Sync with Google Merchant Center</p>
                      </div>
                    </Link>
                  </div>
                </div>
              </AnimatedCard>
            </>
          ) : (
            // Visitor Quick Actions
            <>
              <AnimatedCard delay={0.4} hover={false}>
                <div className="p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-3 w-3 rounded-full bg-orange-500"></div>
                    <div className="flex-1">
                      <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">Why retailers choose us</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Your inventory, everywhere shoppers look</p>
                    </div>
                  </div>
                  <div className="space-y-3 sm:space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg bg-success flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 text-sm sm:text-base">Already listed? It&apos;s yours</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">We seed the directory from public business info — claim your listing free in a few minutes, pick your own web address, and its 5 product slots put your first items on the map</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg bg-indigo-100 flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 text-sm sm:text-base">Connect your inventory</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">Sync from Clover, upload a pricebook, or add twenty items by hand — your real shelves, not a placeholder</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg bg-primary-100 flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 text-sm sm:text-base">Put your products on the map</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">Your products show up on Google Search, Shopping &amp; Maps* (via Google SWIS), in our directory, and at your own web address</p>
                        {/* §3.3 — footnoted variant for unflagged tenants;
                            regulated tenants get the readout on the GMC
                            connect screen before first sync (§3.2). */}
                        <SurfacePolicyFootnote className="mt-1 text-neutral-400" />
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg bg-info flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-neutral-900 text-sm sm:text-base">Sell on your terms</p>
                        <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">Deposits, pickup, delivery, or full online checkout — switch it on when you&apos;re ready</p>
                      </div>
                    </div>
                  </div>
                </div>
              </AnimatedCard>

              <AnimatedCard delay={0.5} hover={false}>
                <div className="p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-3 w-3 rounded-full bg-blue-500"></div>
                    <div className="flex-1">
                      <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">Start today</h3>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Get Found is free — create your account, add your products, pay only when you're ready to grow</p>
                    </div>
                  </div>
                  <div className="space-y-3 sm:space-y-4">
                    <a
                      href={withUTM('/auth/signup?utm_content=start_free')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                      onClick={() =>
                        trackBehaviorClient({
                          entityType: 'platform',
                          entityId: 'home_start_free_signup',
                          entityName: 'Create free account (start-free card)',
                          pageType: 'platform_home',
                        })
                      }
                    >
                      <Button variant="gradient" className="w-full justify-start" size="md" style={{ color: 'white' }}>
                        <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                        </svg>
                        Create free account
                      </Button>
                    </a>
                    <a
                      href="/auth/login"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                      onClick={() =>
                        trackBehaviorClient({
                          entityType: 'platform',
                          entityId: 'home_start_free_signin',
                          entityName: 'Sign In (start-free card)',
                          pageType: 'platform_home',
                        })
                      }
                    >
                      <Button variant="outline" className="w-full justify-start" size="md">
                        <svg aria-hidden="true" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                        </svg>
                        Sign In
                      </Button>
                    </a>
                    <div className="pt-3 sm:pt-4 border-t border-neutral-200">
                      <p className="text-xs sm:text-sm text-neutral-600 mb-2">Questions?</p>
                      <Link href="/support" className="text-xs sm:text-sm text-primary-600 hover:underline">
                        Contact our team
                      </Link>
                    </div>
                  </div>
                </div>
              </AnimatedCard>
            </>
          )}
        </div>

        {/* Directory + Places — the two public browse surfaces: the directory
            holds every seed, Places holds the unclaimed ones. */}
        <AnimatedCard delay={0.6} hover={true} className="vs-directory-panel mt-8 overflow-hidden">
          <div className="relative bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-600 p-8 md:p-12">
            {/* Background Pattern */}
            <div className="absolute inset-0 opacity-10">
              <div className="absolute inset-0" style={{
                backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
              }} />
            </div>

            <div className="relative z-10">
              <div className="flex flex-col md:flex-row items-center gap-8">
                {/* Icon & Branding */}
                <div className="flex-shrink-0">
                  <div className="relative">
                    <div className="absolute inset-0 bg-white/20 rounded-3xl"></div>
                    <div className="relative bg-white/10 border-2 border-white/30 rounded-3xl p-6 md:p-8">
                      <svg aria-hidden="true" className="w-16 h-16 md:w-20 md:h-20 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Content */}
                <div className="flex-1 text-center md:text-left">
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-white/20 rounded-full text-white text-sm font-semibold mb-4">
                    <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
                    The directory
                  </div>
                  <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">
                    Your store, on a shelf shoppers browse
                  </h2>
                  <p className="text-lg md:text-xl text-white/90 mb-6 max-w-2xl">
                    We build the directory from public business information, so your store may already be
                    listed. Unclaimed listings also live on Places, where the owner can claim them.
                  </p>

                  {/* Features Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                    <div className="flex items-center gap-3 text-white/90">
                      <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                        </svg>
                      </div>
                      <span className="text-sm font-medium">Browse by category</span>
                    </div>
                    <div className="flex items-center gap-3 text-white/90">
                      <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </div>
                      <span className="text-sm font-medium">Search by location</span>
                    </div>
                    <div className="flex items-center gap-3 text-white/90">
                      <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0">
                        <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.2 9.4 5.6 5h12.8l1.4 4.4M4.2 9.4v10.8h16V9.4M9.8 20.2v-5.6h4.4v5.6" />
                        </svg>
                      </div>
                      <span className="text-sm font-medium">Filter by store type</span>
                    </div>
                  </div>

                  {/* CTAs — the directory and its Places partner */}
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <Link href="/directory" target="_blank" rel="noopener noreferrer">
                      <Button
                        variant='gradient' style={{ color: 'white' }}
                        size="lg"
                        className="bg-white text-indigo-600 hover:bg-gray-50 shadow-xl hover:shadow-2xl transform hover:scale-105 transition-transform duration-200 font-bold text-lg px-8 py-6"
                      >
                        <svg aria-hidden="true" className="w-6 h-6 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        Browse the directory
                        <svg aria-hidden="true" className="w-5 h-5 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                        </svg>
                      </Button>
                    </Link>
                    <Link
                      href="/place"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl text-white font-semibold border-2 border-white/30 hover:bg-white/10 transition-colors"
                    >
                      <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      Browse Places
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </AnimatedCard>

        {/* The one claim CTA — merged from the old mid-band card and the
            already-listed card so the page asks once. Kept AFTER the
            directory pillar: browse/demo first, claim second — same flow as
            the storefront panel + post-demo CTA below it. */}
        <div className="vs-claim-band mt-8 rounded-2xl bg-blue-50 border-2 border-emerald-100 p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-blue-600 flex items-center justify-center flex-shrink-0">
            <svg aria-hidden="true" className="w-7 h-7 sm:w-8 sm:h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div className="flex-1 text-center sm:text-left">
            <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mb-1">
              Make your page yours — then connect your inventory
            </h3>
            <p className="text-sm text-neutral-600">
              Your business may already be listed. Claiming is free on Get Found — usually only a few minutes. Verify your hours, photos, and contact details; Get Nearby (${TIER_PRICING.discovery}/mo) then connects your inventory so your products can reach your page and Google — helping neighbors choose your counter before they drive past it. Not listed yet? Get Found is free — a free account opens a fresh listing.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 flex-shrink-0">
            <Link
              href="/directory"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackBehaviorClient({
                  entityType: 'platform',
                  entityId: 'home_already_listed_claim',
                  entityName: 'Claim your free listing (already-listed card)',
                  pageType: 'platform_home',
                })
              }
            >
              <Button variant="gradient" size="md" style={{ color: 'white' }}>
                Claim your free listing
              </Button>
            </Link>
            {!isAuthenticated && !authLoading && (
              <a
                href={withUTM('/auth/signup?utm_content=claim_band')}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackBehaviorClient({
                    entityType: 'platform',
                    entityId: 'home_claim_band_signup',
                    entityName: 'Create free account (already-listed card)',
                    pageType: 'platform_home',
                  })
                }
              >
                <Button variant="outline" size="md">
                  Create free account
                </Button>
              </a>
            )}
            <Link prefetch={false} href={withUTM('/features')} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="md">
                See features &amp; pricing
              </Button>
            </Link>
          </div>
        </div>

        {/* Storefront demo — "one store, three addresses" canonical-ladder
            triptych beside the directory pillar (PIONEER_RECRUITMENT_SPEC §3) */}
        <StorefrontDemoPanel />

        {/* Post-demo CTA — the storefront answer to the directory claim
            cards: demo proves the product, this closes with account
            creation. Visitors only (mirrors "Get Started Today"). */}
        {!isAuthenticated && !authLoading && (
          <AnimatedCard delay={0.8} hover={false} className="vs-demo-close mt-8">
            <div className="p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
              <div className="flex-1 text-center sm:text-left">
                <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mb-1">
                  Ready to open your storefront?
                </h3>
                <p className="text-sm text-neutral-600">
                  You just saw what a store looks like on all three addresses — same store, your choice of address. Create a free account and yours is next.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 flex-shrink-0">
                <a
                  href={withUTM('/auth/signup?utm_content=postdemo')}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackBehaviorClient({
                      entityType: 'platform',
                      entityId: 'home_postdemo_signup',
                      entityName: 'Create free account (post-demo)',
                      pageType: 'platform_home',
                    })
                  }
                >
                  <Button variant="gradient" size="md" style={{ color: 'white' }}>
                    Create free account
                  </Button>
                </a>
                <Link
                  href="/auth/login"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackBehaviorClient({
                      entityType: 'platform',
                      entityId: 'home_postdemo_signin',
                      entityName: 'Sign In (post-demo)',
                      pageType: 'platform_home',
                    })
                  }
                >
                  <Button variant="outline" size="md">
                    Sign In
                  </Button>
                </Link>
              </div>
            </div>
          </AnimatedCard>
        )}

        {/* Features Showcase / tier explorer — last in the visitor flow:
            directory → storefront demo → growth options. Visibility
            surfaces first, then the tiers they ladder into. */}
        {!isAuthenticated && !authLoading && (
          <div className="vs-growth-showcase my-8 sm:my-12">
            <FeaturesShowcase mode={showcaseMode} />
          </div>
        )}

        {/* Network motif — compact illustrative flow routing to the depth page;
            spec §4.9 for `/`: compact motif only, never displacing live proof. */}
        {!isAuthenticated && !authLoading && (
          <div className="my-8 sm:my-12">
            <Link href="/why-visibleshelf" className="group block border-2 border-neutral-900 bg-white p-4 sm:p-6 hover:bg-neutral-50">
              <div className="flex items-center gap-5 sm:gap-8">
                <img
                  src="/images/marketing/hero-art/why-visibleshelf-flow.svg"
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none h-24 w-auto flex-shrink-0 select-none sm:h-32"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-500">Illustrative flow</p>
                  <h3 className="mt-1 text-lg sm:text-xl font-bold text-neutral-900">From scattered to connected</h3>
                  <p className="mt-1 text-sm text-neutral-600">
                    Fragmented public records resolve into a connected network of local stores.{' '}
                    <span className="font-semibold text-blue-700 group-hover:underline">Why VisibleShelf →</span>
                  </p>
                </div>
              </div>
            </Link>
          </div>
        )}

        {/* Help Desk Support CTA — closes the visitor flow, after the pitch
            and the tiers, where a support ask belongs. */}
        {!isAuthenticated && !authLoading && (
          <div className="my-8 sm:my-12">
            <div className="vs-support-band rounded-2xl bg-blue-50 border-2 border-blue-100 p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-blue-600 flex items-center justify-center flex-shrink-0">
                <svg aria-hidden="true" className="w-7 h-7 sm:w-8 sm:h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="flex-1 text-center sm:text-left">
                <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mb-1">
                  Need help? We are here for you
                </h3>
                <p className="text-sm text-neutral-600">
                  Questions about the platform? Send us a note — no account needed, and we will point you in the right direction.
                </p>
              </div>
              <Link href="/support" className="flex-shrink-0">
                <Button variant="gradient" size="md" style={{ color: 'white' }}>
                  Contact Help Desk
                </Button>
              </Link>
            </div>
          </div>
        )}

        {/* Value Showcase - Only show to authenticated users with products.
            Leads with the platform's own discovery surfaces (directory map,
            storefronts); Google is framed as a syndication channel, not the
            destination. */}
        {isAuthenticated && !loading && stats.total > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 mt-6 sm:mt-8">
            {/* Directory & Map - the platform's product discovery surface */}
            <AnimatedCard delay={0.6} hover={false}>
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white flex-1 min-w-0">On the Map</h3>
                  <Badge variant="success" className="flex-shrink-0">Live</Badge>
                </div>
                <div className="space-y-3 sm:space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 sm:h-12 sm:w-12 bg-primary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                      <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-neutral-900 text-sm sm:text-base">{stats.active.toLocaleString()} Products on the Map</p>
                      <p className="text-xs sm:text-sm text-neutral-600">Shoppers see what's in stores near them</p>
                    </div>
                  </div>
                  <Link
                    href="/directory"
                    onClick={() => trackBehaviorClient({ entityType: 'platform', entityId: 'home_value_directory', entityName: 'Home Value Card - Directory', pageType: 'platform_home' })}
                  >
                    <Button variant='gradient' style={{ color: 'white' }} className="w-full" size="md">
                      Browse the directory
                    </Button>
                  </Link>
                </div>
              </div>
            </AnimatedCard>

            {/* Storefronts - the platform's own storefront network */}
            <AnimatedCard delay={0.7} hover={false}>
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white flex-1 min-w-0">Live Storefronts</h3>
                  <Badge variant="success" className="flex-shrink-0">{platformStats.storefrontsLiveFormatted}</Badge>
                </div>
                <div className="space-y-3 sm:space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 sm:h-12 sm:w-12 bg-primary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                      <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-neutral-900 text-sm sm:text-base">{platformStats.storefrontsLiveFormatted} Storefronts Live</p>
                      <p className="text-xs sm:text-sm text-neutral-600">Each store's own shop — hours, catalog, directions</p>
                    </div>
                  </div>
                  <Link
                    href="/shops"
                    onClick={() => trackBehaviorClient({ entityType: 'platform', entityId: 'home_value_storefronts', entityName: 'Home Value Card - Storefronts', pageType: 'platform_home' })}
                  >
                    <Button variant="gradient" className="w-full" size="md" style={{ color: 'white' }}>
                      Browse Storefronts
                    </Button>
                  </Link>
                </div>
              </div>
            </AnimatedCard>

            {/* Google - a syndication channel, not the destination */}
            <AnimatedCard delay={0.8} hover={false}>
              <div className="p-6">
                <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white mb-4">Also on Google</h3>
                <div className="space-y-3 sm:space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 sm:h-12 sm:w-12 bg-success rounded-lg flex items-center justify-center flex-shrink-0">
                      <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-neutral-900 text-sm sm:text-base">Google Shopping Syndication</p>
                      <p className="text-xs sm:text-sm text-neutral-600">One catalog, pushed to Google too</p>
                    </div>
                  </div>
                  <Link
                    href={scopedLinks.settingsTenant}
                    onClick={() => trackBehaviorClient({ entityType: 'platform', entityId: 'home_value_google', entityName: 'Home Value Card - Google', pageType: 'platform_home' })}
                  >
                    <Button variant="gradient" className="w-full" size="md" style={{ color: 'white' }}>
                      Manage Channels
                    </Button>
                  </Link>
                </div>
              </div>
            </AnimatedCard>
          </div>
        )}

        {/* Partner program — the quiet closer for both scopes: visitors get
            the public program page, signed-in agency members jump straight
            to their portal. */}
        <div className="my-8 sm:my-12">
          <div className="vs-partner-band rounded-2xl bg-indigo-50 border-2 border-indigo-100 p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-indigo-600 flex items-center justify-center flex-shrink-0">
              <svg aria-hidden="true" className="w-7 h-7 sm:w-8 sm:h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <div className="flex-1 text-center sm:text-left">
              <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mb-1">
                Running stores for clients? One portal for your whole book
              </h3>
              <p className="text-sm text-neutral-600">
                The partner program gives agencies and consultants wholesale pricing at roughly sixty percent of list, signed consent on every client link, and a monthly ledger instead of per-store invoices. Certification is free.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 flex-shrink-0">
              <a
                href={partnerEligible === true ? '/partner/app' : '/partner'}
                onClick={() =>
                  trackBehaviorClient({
                    entityType: 'platform',
                    entityId: 'home_partner_program',
                    entityName: 'Partner program (partner band)',
                    pageType: 'platform_home',
                  })
                }
              >
                <Button variant="gradient" size="md" style={{ color: 'white' }}>
                  {partnerEligible === true ? 'Open your partner portal' : 'Explore the partner program'}
                </Button>
              </a>
              <a href="/partner/pricing">
                <Button variant="outline" size="md">
                  Wholesale pricing
                </Button>
              </a>
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
