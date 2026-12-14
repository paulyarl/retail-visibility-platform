'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Users, Receipt, GraduationCap, Loader2, Webhook, Megaphone, Palette } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import AccessDenied from '@/components/AccessDenied';
import { clientLogger } from '@/lib/client-logger';
import { partnerErrorMessage } from '@/lib/partner-errors';

export interface PartnerTenant {
  id: string;
  name: string;
  slug?: string | null;
  subscription_tier?: string | null;
  subscription_status?: string | null;
  trial_ends_at?: string | null;
  is_demo?: boolean;
  metadata?: Record<string, any> | null;
  /** Active agency_client_authorizations scopes (§9.5.0) — empty = no consent on file. */
  consentScopes?: string[];
}

export interface PartnerOrganization {
  id: string;
  name: string;
  subscriptionTier?: string | null;
  subscriptionStatus?: string | null;
  agencyTier: string;
  billingMode: string;
  whitelabel: boolean;
}

export interface PartnerPortalContextValue {
  organization: PartnerOrganization;
  orgRole: string;
  heroTenantId: string | null;
  tenants: PartnerTenant[];
  /** Org effective-capabilities allowedTabs — gates the partner nav tabs. */
  allowedTabs: string[];
  reload: () => Promise<void>;
}

const PartnerPortalContext = createContext<PartnerPortalContextValue | null>(null);

export function usePartnerPortal(): PartnerPortalContextValue {
  const ctx = useContext(PartnerPortalContext);
  if (!ctx) throw new Error('usePartnerPortal must be used within PartnerPortalShell');
  return ctx;
}

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  /** OrgTabKey required in allowedTabs — undefined = always shown. */
  tabGate?: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'overview', label: 'Overview', href: '/partner/app', icon: LayoutDashboard },
  { key: 'clients', label: 'Clients', href: '/partner/app/clients', icon: Users },
  { key: 'billing', label: 'Billing', href: '/partner/app/billing', icon: Receipt },
  { key: 'certification', label: 'Certification', href: '/partner/app/certification', icon: GraduationCap, tabGate: 'certification' },
  { key: 'co-marketing', label: 'Co-Marketing', href: '/partner/app/co-marketing', icon: Megaphone, tabGate: 'co_marketing' },
  { key: 'white-label', label: 'White-Label', href: '/partner/app/white-label', icon: Palette, tabGate: 'white_label' },
  { key: 'integrations', label: 'Integrations', href: '/partner/app/integrations', icon: Webhook },
];

async function fetchJson(path: string): Promise<any> {
  const res = await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(partnerErrorMessage(body?.error, res.status));
    err.status = res.status;
    err.code = body?.error;
    throw err;
  }
  return body;
}

export default function PartnerPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [ctx, setCtx] = useState<PartnerPortalContextValue | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ status?: number; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorState(null);
    try {
      const me = await fetchJson('/api/partner/me');
      let allowedTabs: string[] = [];
      try {
        const caps = await fetchJson(`/api/organizations/${me.organization.id}/effective-capabilities`);
        allowedTabs = caps?.data?.allowedTabs || caps?.allowedTabs || [];
      } catch (capsErr) {
        // Tab gating fails open to the base nav — capabilities are advisory here.
        clientLogger.warn('[PartnerPortal] effective-capabilities unavailable', { detail: capsErr });
      }
      setCtx({
        organization: me.organization,
        orgRole: me.orgRole || 'member',
        heroTenantId: me.heroTenantId ?? null,
        tenants: me.tenants || [],
        allowedTabs,
        reload: load,
      });
    } catch (err: any) {
      clientLogger.error('[PartnerPortal] bootstrap failed', { detail: err });
      setErrorState({ status: err?.status, message: err?.message || 'Failed to load partner portal' });
      setCtx(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !ctx) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading partner portal" />
      </div>
    );
  }

  if (errorState || !ctx) {
    const notPartner = errorState?.status === 404 || errorState?.status === 403;
    return (
      <AccessDenied
        title={notPartner ? 'No partner organization' : 'Partner portal unavailable'}
        message={
          notPartner
            ? 'This account isn\u2019t attached to a partner roster. The portal is for certified partners — start with the free certification.'
            : errorState?.message || 'Something went wrong loading the partner portal.'
        }
      />
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => !item.tabGate || ctx.allowedTabs.includes(item.tabGate));

  return (
    <PartnerPortalContext.Provider value={ctx}>
      <div className="space-y-4">
        <PageHeader
          title={ctx.organization.name}
          description={`Partner portal · ${ctx.organization.agencyTier.charAt(0).toUpperCase() + ctx.organization.agencyTier.slice(1)} partner`}
        />
        <nav className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-700 -mb-1" aria-label="Partner portal">
          {visibleNav.map((item) => {
            const active = item.href === '/partner/app' ? pathname === item.href : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors min-h-[44px] ${
                  active
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-300'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
        {children}
      </div>
    </PartnerPortalContext.Provider>
  );
}
