'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Card, CardHeader, CardTitle, CardContent, Badge, Alert } from '@/components/ui';
import { Pagination } from '@mantine/core';
import { ChevronRight, X } from 'lucide-react';
import PageHeader, { Icons } from '@/components/PageHeader';
import TenantCommsActions from '@/components/crm/TenantCommsActions';
import SurfacePolicyReadoutCard from '@/components/policy/SurfacePolicyReadoutCard';
import { platformHomeService } from '@/services/PlatformHomeSingletonService';
import { packageTemplatesAdminService } from '@/services/PackageTemplatesAdminService';
import { clientLogger } from '@/lib/client-logger';

type Tenant = {
  id: string;
  name: string;
  subscriptionTier?: string;
  subscriptionStatus?: string;
  locationStatus?: string;
  trialEndsAt?: string;
  subscriptionEndsAt?: string;
  createdAt?: string;
  metadata?: {
    businessName?: string;
    city?: string;
    state?: string;
  };
  organization?: {
    id: string;
    name: string;
    subscriptionStatus?: string;
    subscriptionTier?: string;
  } | null;
};

const SUBSCRIPTION_STATUSES = [
  { value: 'trial', label: 'Trial', color: 'bg-neutral-100 text-neutral-800' },
  { value: 'active', label: 'Active', color: 'bg-green-100 text-green-800' },
  { value: 'past_due', label: 'Past Due', color: 'bg-red-100 text-red-800' },
  { value: 'cancelled', label: 'Cancelled', color: 'bg-gray-100 text-gray-800' },
] as const;

const LOCATION_STATUSES = [
  { value: 'active', label: 'Active', color: 'bg-green-100 text-green-800' },
  { value: 'pending', label: 'Pending', color: 'bg-yellow-100 text-yellow-800' },
  { value: 'inactive', label: 'Inactive', color: 'bg-orange-100 text-orange-800' },
  { value: 'closed', label: 'Closed', color: 'bg-red-100 text-red-800' },
  { value: 'archived', label: 'Archived', color: 'bg-gray-100 text-gray-800' },
] as const;

const TIERS = [
  { value: 'discovery', label: 'Discovery', color: 'bg-cyan-100 text-cyan-800' },
  { value: 'commitment', label: 'Commitment', color: 'bg-teal-100 text-teal-800' },
  { value: 'storefront', label: 'Storefront', color: 'bg-lime-100 text-lime-800' },
  { value: 'starter', label: 'Starter', color: 'bg-blue-100 text-blue-800' },
  { value: 'professional', label: 'Professional', color: 'bg-purple-100 text-purple-800' },
  { value: 'enterprise', label: 'Enterprise', color: 'bg-indigo-100 text-indigo-800' },
  { value: 'custom', label: 'Custom', color: 'bg-amber-100 text-amber-800' },
] as const;

const ITEMS_PER_PAGE = 20;
const FILTER_KEYS = ['q', 'subscription', 'location', 'organization', 'tier', 'page'] as const;
const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const filterControlClass = 'h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500';
const actionLinkClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100';
const secondaryButtonClass = 'inline-flex h-10 items-center justify-center rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50';

type FilterValue<T extends string> = T | 'all';

function readFilter<T extends string>(value: string | null, allowed: readonly T[]): FilterValue<T> {
  return value && (allowed as readonly string[]).includes(value) ? value as T : 'all';
}

function readPage(value: string | null): number {
  const parsed = Number.parseInt(value || '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function formatDate(value?: string): string {
  return value ? new Date(value).toLocaleDateString() : 'Unknown';
}

// Subscription hierarchy logic - resolve conflicts between tenant and organization subscriptions
function getEffectiveSubscriptionStatus(tenant: Tenant) {
  const tenantStatus = tenant.subscriptionStatus;
  const orgStatus = tenant.organization?.subscriptionStatus;

  // Priority 1: If tenant has active or cancelled subscription, use that (user's explicit choice)
  if (tenantStatus === 'active' || tenantStatus === 'cancelled') {
    return tenantStatus;
  }

  // Priority 2: If tenant is past due or trial, check if organization has better status
  if (tenantStatus === 'past_due' || tenantStatus === 'trial') {
    if (orgStatus === 'active') {
      return 'active'; // Inherit organization's active status
    }
  }

  // Priority 3: If both are past due, use tenant's status (more specific)
  if (tenantStatus === 'past_due' && orgStatus === 'past_due') {
    return tenantStatus;
  }

  // Priority 4: Default to tenant's status
  return tenantStatus || 'active';
}

function getSubscriptionTier(tenant: Tenant) {
  const tenantTier = tenant.subscriptionTier;
  const orgTier = tenant.organization?.subscriptionTier;

  // If tenant has a tier, use it (tenant can have higher tier than organization)
  if (tenantTier) {
    return tenantTier;
  }

  // Otherwise inherit organization's tier
  return orgTier || 'discovery';
}

function getSubscriptionStatusInfo(status?: string) {
  return SUBSCRIPTION_STATUSES.find(s => s.value === status) || SUBSCRIPTION_STATUSES[1];
}

function getLocationStatusInfo(status?: string) {
  return LOCATION_STATUSES.find(s => s.value === (status || 'active')) || LOCATION_STATUSES[0];
}

function getTierInfo(tier?: string) {
  return TIERS.find(t => t.value === tier) || {
    value: tier || 'unknown',
    label: tier || 'discovery',
    color: 'bg-neutral-100 text-neutral-800',
  };
}

function TableSkeletonRows({ rows = 8 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} className="border-b border-neutral-100 last:border-b-0" aria-hidden="true">
          {Array.from({ length: 8 }, (_, cell) => (
            <td key={cell} className="px-4 py-3">
              <div
                className="h-4 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none"
                style={{ width: `${cell === 0 ? 78 : cell === 1 ? 88 : 58 + ((row + cell) % 3) * 10}%` }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="min-w-0 text-neutral-900">{children}</dd>
    </div>
  );
}

function DrawerActionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={actionLinkClass}>
      {children}
    </Link>
  );
}

function TenantDetailDrawer({ tenant, onClose }: { tenant: Tenant | null; onClose: () => void }) {
  const drawerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!tenant) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const frame = window.requestAnimationFrame(() => drawerRef.current?.focus());

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab' || !drawerRef.current) return;
      const focusable = Array.from(drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [tenant, onClose]);

  if (!tenant) return null;

  const effectiveStatus = getEffectiveSubscriptionStatus(tenant);
  const effectiveStatusInfo = getSubscriptionStatusInfo(effectiveStatus);
  const locationStatusInfo = getLocationStatusInfo(tenant.locationStatus);
  const tenantTier = getSubscriptionTier(tenant);
  const tierInfo = getTierInfo(tenantTier);
  const hasInheritedStatus = tenant.subscriptionStatus !== effectiveStatus;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-neutral-950/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tenant-drawer-title"
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-neutral-200 bg-white shadow-2xl outline-none"
      >
        <header className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="tenant-drawer-title" className="break-words text-lg font-semibold text-neutral-900">
              {tenant.name}
            </h2>
            <p className="mt-1 break-all font-mono text-xs text-neutral-500">{tenant.id}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tenant details"
            className="rounded-lg p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={effectiveStatusInfo.color}>{effectiveStatusInfo.label}</Badge>
            {hasInheritedStatus && tenant.organization?.name && (
              <Badge variant="outline">via {tenant.organization.name}</Badge>
            )}
            <Badge className={locationStatusInfo.color}>{locationStatusInfo.label}</Badge>
            <Badge className={tierInfo.color}>{tenantTier}</Badge>
          </div>

          {hasInheritedStatus && (
            <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
              Status inherited from organization
              {tenant.subscriptionStatus && (
                <span className="ml-1">
                  (was: {tenant.subscriptionStatus})
                </span>
              )}
            </div>
          )}

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900">Details</h3>
            <dl className="mt-2 divide-y divide-neutral-100 border-y border-neutral-200">
              <DetailRow label="ID">
                <span className="break-all font-mono text-xs">{tenant.id}</span>
              </DetailRow>
              <DetailRow label="Organization">
                {tenant.organization?.name || 'Standalone'}
              </DetailRow>
              {(tenant.metadata?.city || tenant.metadata?.state) && (
                <DetailRow label="Location">
                  {tenant.metadata?.city}{tenant.metadata?.city && tenant.metadata?.state ? ', ' : ''}{tenant.metadata?.state}
                </DetailRow>
              )}
              <DetailRow label="Created">
                {formatDate(tenant.createdAt)}
              </DetailRow>
              {tenant.trialEndsAt && (
                <DetailRow label="Trial ends">
                  {formatDate(tenant.trialEndsAt)}
                </DetailRow>
              )}
              {tenant.subscriptionEndsAt && (
                <DetailRow label="Subscription ends">
                  {formatDate(tenant.subscriptionEndsAt)}
                </DetailRow>
              )}
              <DetailRow label="Subscription">
                {effectiveStatusInfo.label}
              </DetailRow>
              <DetailRow label="Tier">
                {tenantTier}
              </DetailRow>
            </dl>
          </section>

          {/* §3.2 — cockpit readout: per-surface policy eligibility for this
              tenant (Google gating, flagged counts, reserve-pickup state). */}
          <div className="mt-6">
            <SurfacePolicyReadoutCard tenantId={tenant.id} />
          </div>

          <section className="mt-6 pb-2">
            <h3 className="text-sm font-semibold text-neutral-900">Actions</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <DrawerActionLink href={`/tenants?id=${tenant.id}`}>
                Tenant Management
              </DrawerActionLink>
              <DrawerActionLink href={`/t/${tenant.id}/dashboard`}>
                View Dashboard
              </DrawerActionLink>
              <DrawerActionLink href={`/t/${tenant.id}/settings/payment-gateways`}>
                Manage Payment Gateway
              </DrawerActionLink>
              <DrawerActionLink href={`/settings/subscription?tenantId=${tenant.id}`}>
                Manage Subscription
              </DrawerActionLink>
              <DrawerActionLink href={`/t/${tenant.id}/settings/location-status`}>
                View Status
              </DrawerActionLink>
              <DrawerActionLink href={`/t/${tenant.id}/settings/onboarding`}>
                Manage Profile
              </DrawerActionLink>
            </div>
          </section>

          <section className="mt-6 pb-2">
            <h3 className="text-sm font-semibold text-neutral-900">Communications</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <TenantCommsActions
                tenantId={tenant.id}
                tenantName={tenant.name}
                buttonClassName={actionLinkClass}
              />
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}

function AdminTenantsPageFallback() {
  return (
    <div className="min-h-screen bg-neutral-50">
      <div className="container mx-auto px-4 py-8">
        <div className="h-8 w-72 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none" />
        <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-4">
          <div className="h-10 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none" />
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-10 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminTenantsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [tenants, setTenants] = useState<Tenant[]>([]);
  // tenantId → latest applied package template (§7 cockpit ledger join)
  const [templateByTenant, setTemplateByTenant] = useState<Map<string, { packageKey: string; version: number }>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTenant, setSelectedTenant] = useState<Tenant | null>(null);

  // Admin filtering state, backed by the URL so refresh and share preserve the operator view
  const searchQuery = searchParams.get('q') || '';
  const [searchInput, setSearchInput] = useState(searchQuery);
  const lastSubmittedSearch = useRef<string | null>(null);
  const previousSearchQuery = useRef(searchQuery);
  const subscriptionFilter = readFilter(searchParams.get('subscription'), SUBSCRIPTION_STATUSES.map(s => s.value));
  const locationFilter = readFilter(searchParams.get('location'), LOCATION_STATUSES.map(s => s.value));
  const organizationFilter = readFilter(searchParams.get('organization'), ['chain', 'standalone'] as const);
  const tierFilter = readFilter(searchParams.get('tier'), TIERS.map(t => t.value));
  const currentPage = readPage(searchParams.get('page'));

  useEffect(() => {
    loadTenants();
  }, []);

  const loadTenants = async () => {
    try {
      setLoading(true);
      setError(null);
      const [data, ledgerRes] = await Promise.all([
        platformHomeService.getTenants(),
        // Template ledger — newest application per tenant drives the badge.
        packageTemplatesAdminService.getLedger({ limit: 500 }),
      ]);
      setTenants(data || []);
      const byTenant = new Map<string, { packageKey: string; version: number }>();
      for (const row of ledgerRes?.ledger ?? []) {
        if (!byTenant.has(row.tenant_id)) {
          byTenant.set(row.tenant_id, { packageKey: row.package_key, version: row.version });
        }
      }
      setTemplateByTenant(byTenant);
    } catch (err) {
      setError("Failed to load tenants");
      clientLogger.error('Admin tenants page error:', { detail: err });
    } finally {
      setLoading(false);
    }
  };

  const replaceQuery = useCallback((params: URLSearchParams) => {
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router]);

  const updateFilter = useCallback((key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (!value || value === 'all') {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    params.delete('page');
    replaceQuery(params);
  }, [replaceQuery, searchParams]);

  useEffect(() => {
    if (previousSearchQuery.current === searchQuery) return;
    const changedByDebounce = searchQuery === lastSubmittedSearch.current;
    previousSearchQuery.current = searchQuery;
    if (!changedByDebounce) setSearchInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (searchInput === searchQuery) return;
    const timeout = window.setTimeout(() => {
      lastSubmittedSearch.current = searchInput;
      updateFilter('q', searchInput);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [searchInput, searchQuery, updateFilter]);

  const updatePage = (page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (page <= 1) {
      params.delete('page');
    } else {
      params.set('page', String(page));
    }
    replaceQuery(params);
  };

  const clearFilters = () => {
    const params = new URLSearchParams(searchParams.toString());
    FILTER_KEYS.forEach(key => params.delete(key));
    replaceQuery(params);
  };

  const closeDrawer = useCallback(() => {
    setSelectedTenant(null);
  }, []);

  // Filter tenants based on admin criteria
  const filteredTenants = useMemo(() => {
    let filtered = tenants;

    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      filtered = filtered.filter(tenant =>
        tenant.name.toLowerCase().includes(query) ||
        tenant.id.toLowerCase().includes(query) ||
        tenant.metadata?.city?.toLowerCase().includes(query) ||
        tenant.organization?.name?.toLowerCase().includes(query)
      );
    }

    // Organization filter
    if (organizationFilter === 'chain') {
      filtered = filtered.filter(tenant => tenant.organization);
    } else if (organizationFilter === 'standalone') {
      filtered = filtered.filter(tenant => !tenant.organization);
    }

    // Subscription status filter - use effective status
    if (subscriptionFilter !== 'all') {
      filtered = filtered.filter(tenant => getEffectiveSubscriptionStatus(tenant) === subscriptionFilter);
    }

    // Location status filter
    if (locationFilter !== 'all') {
      filtered = filtered.filter(tenant => (tenant.locationStatus || 'active') === locationFilter);
    }

    // Tier filter - use effective tier
    if (tierFilter !== 'all') {
      filtered = filtered.filter(tenant => getSubscriptionTier(tenant) === tierFilter);
    }

    return filtered;
  }, [tenants, searchQuery, organizationFilter, subscriptionFilter, locationFilter, tierFilter]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredTenants.length / ITEMS_PER_PAGE));
  const activePage = Math.min(currentPage, totalPages);
  const paginatedTenants = filteredTenants.slice(
    (activePage - 1) * ITEMS_PER_PAGE,
    activePage * ITEMS_PER_PAGE
  );

  return (
    <div className="min-h-screen bg-neutral-50">
      <PageHeader
        title="Platform Tenant Management"
        description="Comprehensive view of all platform tenants with advanced filtering"
        icon={Icons.Settings}
      />

      <div className="container mx-auto px-4 py-6">
        {error && (
          <Alert variant="error" className="mb-4">
            {error}
          </Alert>
        )}

        {/* Admin Filters */}
        <Card className="mb-4" padding="sm">
          <CardContent>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-neutral-900">Admin Filters</h2>
              {loading ? (
                <div
                  className="h-4 w-44 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none"
                  role="status"
                  aria-label="Loading tenants…"
                />
              ) : (
                <div className="text-sm text-neutral-600 tabular-nums">
                  Showing {paginatedTenants.length} of {filteredTenants.length} tenants
                  {filteredTenants.length !== tenants.length && ` (from ${tenants.length} total)`}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(16rem,1.5fr)_repeat(4,minmax(10rem,1fr))]">
              <div className="col-span-2 lg:col-span-1">
                <label htmlFor="tenant-search" className="sr-only">Search tenants</label>
                <input
                  id="tenant-search"
                  type="search"
                  placeholder="Search tenants by name, ID, city, or organization..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className={filterControlClass}
                />
              </div>

              <div>
                <label htmlFor="organization-filter" className="mb-1 block text-sm font-medium text-neutral-700">Organization Type</label>
                <select
                  id="organization-filter"
                  value={organizationFilter}
                  onChange={(e) => updateFilter('organization', e.target.value)}
                  className={filterControlClass}
                >
                  <option value="all">All</option>
                  <option value="chain">Chain</option>
                  <option value="standalone">Standalone</option>
                </select>
              </div>

              <div>
                <label htmlFor="subscription-filter" className="mb-1 block text-sm font-medium text-neutral-700">Subscription Status</label>
                <select
                  id="subscription-filter"
                  value={subscriptionFilter}
                  onChange={(e) => updateFilter('subscription', e.target.value)}
                  className={filterControlClass}
                >
                  <option value="all">All</option>
                  {SUBSCRIPTION_STATUSES.map(status => (
                    <option key={status.value} value={status.value}>{status.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="tier-filter" className="mb-1 block text-sm font-medium text-neutral-700">Subscription Tier</label>
                <select
                  id="tier-filter"
                  value={tierFilter}
                  onChange={(e) => updateFilter('tier', e.target.value)}
                  className={filterControlClass}
                >
                  <option value="all">All</option>
                  {TIERS.map(tier => (
                    <option key={tier.value} value={tier.value}>{tier.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="location-filter" className="mb-1 block text-sm font-medium text-neutral-700">Location Status</label>
                <select
                  id="location-filter"
                  value={locationFilter}
                  onChange={(e) => updateFilter('location', e.target.value)}
                  className={filterControlClass}
                >
                  <option value="all">All</option>
                  {LOCATION_STATUSES.map(status => (
                    <option key={status.value} value={status.value}>{status.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Tenants Table */}
        <Card padding="none" className="overflow-hidden">
          <CardHeader className="mb-0 border-b border-neutral-200 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="text-base">
                Platform Tenants
                {loading ? (
                  <span
                    className="ml-2 inline-block h-4 w-16 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none"
                    role="status"
                    aria-label="Loading tenant count"
                  />
                ) : (
                  <span className="ml-2 text-sm font-normal text-neutral-600">
                    ({filteredTenants.length} filtered)
                  </span>
                )}
              </CardTitle>
              <button
                type="button"
                onClick={loadTenants}
                disabled={loading}
                className={`${secondaryButtonClass} disabled:opacity-60`}
              >
                Refresh
              </button>
            </div>
          </CardHeader>
          <CardContent>
            {!loading && filteredTenants.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-neutral-500">No tenants found matching the current filters</p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className={`${secondaryButtonClass} mt-4`}
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <div className="max-h-[68vh] overflow-auto">
                  <table className="w-full min-w-[1080px] border-collapse text-sm">
                    <thead className="sticky top-0 z-10 bg-neutral-50">
                      <tr className="border-b border-neutral-200">
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Name</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">ID</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Subscription Tier</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Template</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Subscription Status</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Location Status</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Organization</th>
                        <th className="px-4 py-3 text-left text-sm font-medium text-neutral-600">Created</th>
                        <th className="w-12 px-3 py-3 text-right text-sm font-medium text-neutral-600">
                          <span className="sr-only">Details</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableSkeletonRows />
                      ) : (
                        paginatedTenants.map(tenant => {
                          const effectiveStatus = getEffectiveSubscriptionStatus(tenant);
                          const effectiveStatusInfo = getSubscriptionStatusInfo(effectiveStatus);
                          const locationStatusInfo = getLocationStatusInfo(tenant.locationStatus);
                          const tenantTier = getSubscriptionTier(tenant);
                          const tierInfo = getTierInfo(tenantTier);
                          const hasInheritedStatus = tenant.subscriptionStatus !== effectiveStatus;

                          return (
                            <tr
                              key={tenant.id}
                              className="cursor-pointer border-b border-neutral-100 transition-colors last:border-b-0 hover:bg-blue-50/50 active:bg-blue-100/60"
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest('button,a')) return;
                                setSelectedTenant(tenant);
                              }}
                            >
                              <td className="max-w-56 px-4 py-3 align-top">
                                <div className="break-words font-medium text-neutral-900">{tenant.name}</div>
                                {tenant.metadata?.city && (
                                  <div className="mt-0.5 text-xs text-neutral-500">
                                    {tenant.metadata.city}, {tenant.metadata.state}
                                  </div>
                                )}
                              </td>
                              <td className="max-w-36 px-4 py-3 align-top">
                                <span className="block truncate font-mono text-xs text-neutral-600" title={tenant.id}>
                                  {tenant.id}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 align-top">
                                <Badge className={tierInfo.color}>{tenantTier}</Badge>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 align-top">
                                {templateByTenant.has(tenant.id) ? (
                                  <Link
                                    href="/settings/admin/package-templates"
                                    title="Applied package template — open cockpit"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                                      {templateByTenant.get(tenant.id)!.packageKey} v{templateByTenant.get(tenant.id)!.version}
                                    </Badge>
                                  </Link>
                                ) : (
                                  <span className="text-xs text-neutral-300">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 align-top">
                                <div className="flex flex-col items-start gap-1">
                                  <Badge className={effectiveStatusInfo.color}>
                                    {effectiveStatusInfo.label}
                                  </Badge>
                                  {hasInheritedStatus && tenant.organization?.name && (
                                    <span className="text-xs text-neutral-500">via {tenant.organization.name}</span>
                                  )}
                                  {tenant.trialEndsAt && (
                                    <span className="text-xs text-neutral-500">
                                      Trial ends: {formatDate(tenant.trialEndsAt)}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 align-top">
                                <Badge className={locationStatusInfo.color}>
                                  {locationStatusInfo.label}
                                </Badge>
                              </td>
                              <td className="max-w-44 px-4 py-3 align-top text-neutral-700">
                                <span className="block truncate" title={tenant.organization?.name || 'Standalone'}>
                                  {tenant.organization?.name || 'Standalone'}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 align-top text-neutral-600 tabular-nums">
                                {formatDate(tenant.createdAt)}
                              </td>
                              <td className="px-3 py-3 text-right align-middle">
                                <button
                                  type="button"
                                  aria-label={`View details for ${tenant.name}`}
                                  onClick={() => setSelectedTenant(tenant)}
                                  className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-blue-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-200"
                                >
                                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {!loading && totalPages > 1 && (
                  <div className="flex justify-center border-t border-neutral-200 px-4 py-3">
                    <Pagination
                      total={totalPages}
                      value={activePage}
                      onChange={updatePage}
                      size="sm"
                    />
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <TenantDetailDrawer tenant={selectedTenant} onClose={closeDrawer} />
    </div>
  );
}

export default function AdminTenantsPage() {
  return (
    <Suspense fallback={<AdminTenantsPageFallback />}>
      <AdminTenantsPageContent />
    </Suspense>
  );
}
