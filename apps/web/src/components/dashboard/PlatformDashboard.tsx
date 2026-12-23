"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Button, Tooltip } from '@mantine/core';
import { Badge } from "@/components/ui";
import { usePlatformSettings } from "@/contexts/PlatformSettingsContext";
import { useAuth } from "@/contexts/AuthContext";
import { usePartnerEligibility } from "@/hooks/usePartnerEligibility";
import { isPlatformAdmin } from "@/lib/auth/access-control";
import SubscriptionUsageBadge from "@/components/subscription/SubscriptionUsageBadge";
import { SubscriptionStatusGuide } from "@/components/subscription/SubscriptionStatusGuide";
import PublicFooter from "@/components/PublicFooter";

interface QuickAction {
  href: string;
  label: string;
  tag?: string;
  icon: React.ReactNode;
}

const PLATFORM_STAFF_ROLES = new Set(['PLATFORM_ADMIN', 'PLATFORM_SUPPORT']);

const ADMIN_ACTIONS: QuickAction[] = [
  {
    href: "/settings/admin",
    label: "Admin Dashboard",
    tag: "Admin",
    icon: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1h-4a1 1 0 01-1-1V5z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
      </>
    ),
  },
];

const QUICK_ACTIONS: QuickAction[] = [
  {
    href: "/tenants",
    label: "My Stores",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
    ),
  },
  {
    href: "/directory",
    label: "Directory",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    ),
  },
  {
    href: "/settings/crm",
    label: "Support & Tickets",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
    ),
  },
  {
    href: "/settings/subscription",
    label: "Subscription",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    ),
  },
  {
    href: "/settings/billing/invoices",
    label: "Billing & Invoices",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    ),
  },
  {
    href: "/settings/security",
    label: "Security",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
    ),
  },
  {
    href: "/settings/profile",
    label: "Profile",
    icon: (
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    ),
  },
];

const PARTNER_ACTION: QuickAction = {
  href: "/partner/app",
  label: "Partner Portal",
  tag: "Partner",
  icon: (
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
  ),
};

const ORG_ACTION: QuickAction = {
  href: "/settings/organization",
  label: "Organization",
  icon: (
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
  ),
};

const SETTINGS_INDEX_ACTION: QuickAction = {
  href: "/settings",
  label: "Settings",
  icon: (
    <>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37a1.724 1.724 0 002.572-1.065c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 002.572-1.065c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 002.572-1.065c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 002.572-1.065c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 002.572-1.065c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 002.572-1.065c.426-1.756 2.924-1.756 3.35 0" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </>
  ),
};

function ChevronRight() {
  return (
    <svg aria-hidden="true" className="w-4 h-4 text-neutral-400 group-hover:text-primary-600 transition-colors flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  );
}

export default function PlatformDashboard() {
  const { settings } = usePlatformSettings();
  const { isAuthenticated, isLoading: authLoading, logout, user, currentTenantId } = useAuth();
  const router = useRouter();
  const partnerEligible = usePartnerEligibility();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // This page is the signed-in hub. Anonymous visitors belong on the
  // public home page, which already carries the marketing surface.
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/');
    }
  }, [authLoading, isAuthenticated, router]);

  if (authLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="text-center">
          <div className="motion-safe:animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading dashboard…</p>
        </div>
      </div>
    );
  }

  const tenants = user?.tenants ?? [];
  const primaryTenantId = currentTenantId ?? tenants[0]?.id;
  const isPlatformStaff = !!user && PLATFORM_STAFF_ROLES.has(user.role);
  const isPartner = partnerEligible === true || (user ? isPlatformAdmin(user) : false);
  const actions: QuickAction[] = [
    ...(isPlatformStaff ? ADMIN_ACTIONS : []),
    ...(isPartner ? [PARTNER_ACTION] : []),
    ...QUICK_ACTIONS,
    ...(tenants.some((t) => t.organizationId) ? [ORG_ACTION] : []),
    SETTINGS_INDEX_ACTION,
  ];

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between gap-4">
            {settings?.logoUrl ? (
              <Link href="/">
                <Image
                  src={settings.logoUrl}
                  alt={settings.platformName || 'Platform Logo'}
                  width={150}
                  height={40}
                  style={{ height: 'auto', width: 'auto' }}
                  priority
                  className="object-contain cursor-pointer"
                />
              </Link>
            ) : (
              <Link href="/">
                <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 cursor-pointer hover:text-primary-600 transition-colors">
                  {settings?.platformName || 'VisibleShelf'}
                </h1>
              </Link>
            )}

            {/* Desktop Navigation */}
            <div className="hidden sm:flex items-center gap-2 md:gap-3">
              {isPlatformStaff && (
                <Tooltip label="Platform administration">
                  <Link href="/settings/admin">
                    <Button
                      variant="subtle"
                      size="sm"
                      className="flex items-center gap-2 text-amber-700 hover:text-amber-800 hover:bg-amber-50 active:bg-amber-100 transition-colors duration-200"
                    >
                      <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM14 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zM14 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                      </svg>
                      Admin
                    </Button>
                  </Link>
                </Tooltip>
              )}
              {primaryTenantId && (
                <SubscriptionUsageBadge variant="compact" tenantId={primaryTenantId} />
              )}
              <Tooltip label="Manage your store locations">
                <Link href="/tenants">
                  <Button
                    variant="subtle"
                    size="sm"
                    className="flex items-center gap-2 text-neutral-700 hover:text-primary-600 hover:bg-primary-50 active:bg-primary-100 transition-colors duration-200"
                  >
                    <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                    My Stores
                  </Button>
                </Link>
              </Tooltip>
              <Tooltip label="Account and app settings">
                <Link href="/settings">
                  <Button
                    variant="subtle"
                    size="sm"
                    className="flex items-center gap-2 text-neutral-700 hover:text-primary-600 hover:bg-primary-50 active:bg-primary-100 transition-colors duration-200"
                  >
                    <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37a1.724 1.724 0 002.572-1.065c-.426-1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573 1.066c1.543-.94 3.31-.826 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    Settings
                  </Button>
                </Link>
              </Tooltip>
              <Tooltip label="Sign out of your account">
                <Button
                  variant='gradient' style={{color: 'white'}}
                  size="sm"
                  className="bg-neutral-100 hover:bg-red-50 text-neutral-700 hover:text-red-600 border border-neutral-300 hover:border-red-300 shadow-sm hover:shadow-md active:shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 flex items-center gap-2"
                  onClick={async () => { await logout(); }}
                >
                  <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                  </svg>
                  Sign Out
                </Button>
              </Tooltip>
            </div>

            {/* Mobile Menu Button */}
            <button
              className="sm:hidden p-2 rounded-lg hover:bg-neutral-100 transition-colors"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle menu"
            >
              <svg aria-hidden="true" className="h-6 w-6 text-neutral-900" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>

          {/* Mobile Menu */}
          {mobileMenuOpen && (
            <div className="sm:hidden mt-4 pb-2 space-y-2 border-t border-neutral-200 pt-4">
              {isPlatformStaff && (
                <Link href="/settings/admin" className="block" onClick={() => setMobileMenuOpen(false)}>
                  <Button
                    variant="subtle"
                    className="w-full justify-start flex items-center gap-2 text-amber-700 hover:text-amber-800 hover:bg-amber-50"
                    size="md"
                  >
                    <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM14 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zM14 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                    </svg>
                    Admin
                  </Button>
                </Link>
              )}
              <Link href="/tenants" className="block" onClick={() => setMobileMenuOpen(false)}>
                <Button
                  variant="subtle"
                  className="w-full justify-start flex items-center gap-2 text-neutral-700 hover:text-primary-600"
                  size="md"
                >
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  My Stores
                </Button>
              </Link>
              <Link href="/settings" className="block" onClick={() => setMobileMenuOpen(false)}>
                <Button
                  variant="subtle"
                  className="w-full justify-start flex items-center gap-2 text-neutral-700 hover:text-primary-600"
                  size="md"
                >
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 001.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37a1.724 1.724 0 002.572-1.065c-.426-1.756-2.924-1.756 0-3.35 0" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Settings
                </Button>
              </Link>
              <Button
                variant='gradient' style={{color: 'white'}}
                className="w-full bg-neutral-100 hover:bg-red-50 text-neutral-700 hover:text-red-600 border border-neutral-300 hover:border-red-300 shadow-sm hover:shadow-md active:shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 flex items-center justify-center gap-2"
                size="md"
                onClick={async () => { setMobileMenuOpen(false); await logout(); }}
              >
                <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Sign Out
              </Button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-6 sm:py-8">
        {/* Welcome Section */}
        <div className="mb-6 sm:mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900">
            {user?.firstName
              ? `Welcome, ${user.firstName}! | Platform Dashboard`
              : (user?.businessName
                  ? `${user.businessName} | Platform Dashboard`
                  : 'Platform Dashboard')}
          </h2>
          <p className="text-sm sm:text-base text-neutral-600 mt-1">
            Manage your retail inventory and visibility across all your store locations
          </p>
        </div>

        {/* Subscription alerts — needs a tenant context to render */}
        {primaryTenantId && (
          <div className="mb-6 sm:mb-8">
            <SubscriptionStatusGuide tenantId={primaryTenantId} />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Stores + quick actions */}
          <section className="lg:col-span-2 space-y-10">
            <div>
              <div className="flex items-baseline justify-between border-b-2 border-neutral-900 pb-2">
                <h3 className="text-lg font-semibold text-neutral-900">Your stores</h3>
                <Link
                  href="/tenants"
                  className="text-sm text-primary-600 hover:text-primary-700 hover:underline focus-visible:outline-2 focus-visible:outline-primary-600"
                >
                  Manage stores
                </Link>
              </div>

              {tenants.length > 0 ? (
                <ul className="divide-y divide-neutral-200 border-b border-neutral-200">
                  {tenants.map((tenant) => (
                    <li key={tenant.id}>
                      <Link
                        href={`/t/${tenant.id}/dashboard`}
                        className="group flex items-center justify-between gap-4 py-3.5 px-2 -mx-2 hover:bg-white active:bg-neutral-100 focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-primary-600 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-neutral-900 truncate">{tenant.name}</p>
                          {tenant.organizationId && (
                            <p className="text-xs text-neutral-500 mt-0.5">Organization location</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <Badge variant={tenant.role === 'OWNER' ? 'info' : 'default'}>
                            {tenant.role.toLowerCase()}
                          </Badge>
                          <ChevronRight />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="border-b border-neutral-200 py-10 text-center">
                  <p className="text-sm text-neutral-600">No stores yet.</p>
                  <Link
                    href="/tenants"
                    className="inline-flex items-center gap-1 mt-3 text-sm font-medium text-primary-600 hover:text-primary-700 hover:underline focus-visible:outline-2 focus-visible:outline-primary-600"
                  >
                    Add a store
                    <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-lg font-semibold text-neutral-900 border-b-2 border-neutral-900 pb-2">Quick Actions</h3>
              <ul className="divide-y divide-neutral-200 border-b border-neutral-200">
                {actions.map((action) => (
                  <li key={action.href}>
                    <Link
                      href={action.href}
                      className="group flex items-center justify-between gap-4 py-3.5 px-2 -mx-2 hover:bg-white active:bg-neutral-100 focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-primary-600 transition-colors"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <svg aria-hidden="true" className="h-5 w-5 text-neutral-500 group-hover:text-primary-600 transition-colors flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          {action.icon}
                        </svg>
                        <span className="text-sm font-medium text-neutral-900">{action.label}</span>
                        {action.tag && (
                          <Badge variant="warning">{action.tag}</Badge>
                        )}
                      </span>
                      <ChevronRight />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Plan rail */}
          <aside className="lg:col-span-1">
            {primaryTenantId ? (
              <SubscriptionUsageBadge variant="card" showUpgradeLink tenantId={primaryTenantId} />
            ) : (
              <div className="border border-neutral-200 bg-white p-5">
                <p className="text-sm font-medium text-neutral-900">Subscription</p>
                <p className="text-sm text-neutral-600 mt-1">
                  Create or claim a store to choose a plan.
                </p>
                <Link
                  href="/tenants"
                  className="inline-flex items-center gap-1 mt-3 text-sm font-medium text-primary-600 hover:text-primary-700 hover:underline focus-visible:outline-2 focus-visible:outline-primary-600"
                >
                  Go to My Stores
                  <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* Footer */}
      <PublicFooter />
    </div>
  );
}
