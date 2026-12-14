'use client';

import { useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, Badge, Modal, Input, Spinner } from '@/components/ui';
import { Button } from '@mantine/core';
import { Package, Download, Wrench, Layers, ChevronRight, X, Trash2 } from 'lucide-react';
import PageHeader, { Icons } from '@/components/PageHeader';
import { useTenantOrganizations } from '@/hooks/useTenantOrganizations';
import { type Organization } from '@/lib/singletons/TenantOrganizationsSingleton';
import { useToast } from '@/components/ui/use-toast';
import { ToastContainer } from '@/components/ui';
import { tierSystemService, type Tier } from '@/services/TierSystemService';
import { AdminOrganizationsService } from '@/services/AdminOrganizationsService';
import { organizationService } from '@/services/OrganizationService';
import { clientLogger } from '@/lib/client-logger';

const filterControlClass = 'h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500';
const drawerActionClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60';
const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const KIND_LABELS: Record<string, string> = { agency: 'Agency', white_label: 'White-label' };
function kindLabel(type: string | null | undefined): string {
  if (!type) return 'Organization';
  return KIND_LABELS[type] || type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

interface OrgProductTypeEntry {
  type: string;
  count: number;
}
interface OrgProductTypeSummary {
  orgId: string;
  orgName: string;
  productTypes: OrgProductTypeEntry[];
  totalItems: number;
}

const PRODUCT_TYPE_ICONS: Record<string, { icon: typeof Package; color: string; label: string }> = {
  physical: { icon: Package, color: 'text-blue-600', label: 'Physical' },
  digital: { icon: Download, color: 'text-violet-600', label: 'Digital' },
  service: { icon: Wrench, color: 'text-amber-600', label: 'Service' },
  hybrid: { icon: Layers, color: 'text-cyan-600', label: 'Hybrid' },
};

const KIND_FILTER_OPTIONS = [
  { value: 'all', label: 'All Kinds' },
  { value: 'org', label: 'Organization' },
  { value: 'agency', label: 'Agency' },
  { value: 'white_label', label: 'White-label' },
];

// Force dynamic rendering to prevent prerendering issues
export const dynamic = 'force-dynamic';

const ITEMS_PER_PAGE = 10;

export default function AdminOrganizationsPage() {
  const { toast, toasts, removeToast } = useToast();
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  const [productTypeSummary, setProductTypeSummary] = useState<Record<string, OrgProductTypeSummary>>({});
  const [kindFilter, setKindFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');

  const {
    organizations,
    availableTenants,
    loading,
    error,
    processing,
    createOrganization,
    updateOrganization,
    addTenantToOrganization,
    removeTenantFromOrganization,
    refresh,
    refreshTenants,
    clearError,
  } = useTenantOrganizations('admin', { autoInitialize: true });

  useEffect(() => {
    const fetchProductTypeSummary = async () => {
      try {
        const map = await AdminOrganizationsService.getInstance().getProductTypeSummary();
        setProductTypeSummary(map as Record<string, OrgProductTypeSummary>);
      } catch (error) {
        clientLogger.error('Failed to fetch product type summary:', { detail: error });
      }
    };
    fetchProductTypeSummary();
  }, []);

  useEffect(() => {
    const fetchTiers = async () => {
      try {
        setTiersLoading(true);
        const tierData = await tierSystemService.getTierSystemTiers();
        if (tierData) {
          const orgTiers = tierData
            .filter(tier => tier.type === 'organization' && tier.isActive)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          setTiers(orgTiers);
        }
      } catch (error) {
        clientLogger.error('Failed to fetch tiers:', { detail: error });
        toast('Failed to load tier data. Using fallback pricing.', { variant: 'error' });
      } finally {
        setTiersLoading(false);
      }
    };
    fetchTiers();
  }, [toast]);

  const getTierById = (tierId: string): Tier | undefined =>
    tiers.find(tier => tier.id === tierId || tier.slug === tierId);

  const getTierDisplayName = (tierId: string): string => {
    const tier = getTierById(tierId);
    return tier?.displayName || tier?.name || tierId;
  };

  const getTierPrice = (tierId: string): string => {
    const tier = getTierById(tierId);
    if (!tier) return '$0/mo';
    const price = parseFloat(tier.price) || 0;
    const interval = tier.billingInterval || 'monthly';
    const currency = tier.currency || 'USD';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price) + `/${interval === 'yearly' ? 'yr' : 'mo'}`;
  };

  const getTierLimits = (tierId: string) => {
    const tier = getTierById(tierId);
    return {
      maxLocations: tier?.maxLocations || 5,
      maxTotalSKUs: tier?.maxSkus || 2500,
      displayName: tier?.displayName || tier?.name || tierId,
      price: getTierPrice(tierId),
    };
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [showManageModal, setShowManageModal] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState<Organization | null>(null);
  const [selectedTenantId, setSelectedTenantId] = useState('');

  const getAvailableTenantsForOrg = () => {
    if (!selectedOrg) return availableTenants;
    const currentTenantIds = new Set(selectedOrg.tenants.map(t => t.id));
    return availableTenants.filter(tenant => !currentTenantIds.has(tenant.id));
  };

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newOrgKind, setNewOrgKind] = useState<'org' | 'agency' | 'white_label'>('org');
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgTier, setNewOrgTier] = useState('chain_starter');
  const [newOrgMaxLocations, setNewOrgMaxLocations] = useState('5');
  const [newOrgMaxSKUs, setNewOrgMaxSKUs] = useState('2500');
  const [newPartnerOwnerEmail, setNewPartnerOwnerEmail] = useState('');
  const [newPartnerRung, setNewPartnerRung] = useState<'certified' | 'growth' | 'strategic'>('certified');
  const [newPartnerDomain, setNewPartnerDomain] = useState('');
  const [creatingPartner, setCreatingPartner] = useState(false);

  const [showEditTierModal, setShowEditTierModal] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [editTier, setEditTier] = useState('chain_starter');
  const [editStatus, setEditStatus] = useState('active');
  const [editMaxLocations, setEditMaxLocations] = useState('5');
  const [editMaxSKUs, setEditMaxSKUs] = useState('2500');
  const [editReason, setEditReason] = useState('');

  const [drawerOrg, setDrawerOrg] = useState<Organization | null>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const [deletingOrg, setDeletingOrg] = useState<Organization | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const openManageModal = (org: Organization) => {
    setSelectedOrg(org);
    setShowManageModal(true);
  };

  const handleAddTenant = async (orgId: string) => {
    if (!selectedTenantId) return;
    try {
      const result = await addTenantToOrganization(orgId, selectedTenantId);
      if (result) {
        const newTenant = { id: result.id, name: result.name, _count: { items: 0 } };
        if (selectedOrg && selectedOrg.id === orgId) {
          setSelectedOrg({ ...selectedOrg, tenants: [...selectedOrg.tenants, newTenant], stats: { ...selectedOrg.stats, totalLocations: selectedOrg.stats.totalLocations + 1 } });
        }
        await refresh();
        const tenantName = result.name || availableTenants.find(t => t.id === selectedTenantId)?.name || 'Tenant';
        const orgName = organizations.find(o => o.id === orgId)?.name || 'Organization';
        toast(`✅ Successfully added "${tenantName}" to "${orgName}"`, { variant: 'success' });
        setSelectedTenantId('');
      } else {
        throw new Error('Failed to add tenant to organization');
      }
    } catch (error: any) {
      clientLogger.error('Failed to add tenant:', { detail: error });
      toast(error.message || 'Failed to add tenant. Please try again.', { variant: 'error' });
    }
  };

  const handleRemoveTenant = async (orgId: string, tenantId: string) => {
    try {
      const result = await removeTenantFromOrganization(orgId, tenantId);
      if (result) {
        if (selectedOrg && selectedOrg.id === orgId) {
          setSelectedOrg({ ...selectedOrg, tenants: selectedOrg.tenants.filter(t => t.id !== tenantId), stats: { ...selectedOrg.stats, totalLocations: selectedOrg.stats.totalLocations - 1 } });
        }
        await refresh();
        const tenantName = selectedOrg?.tenants.find(t => t.id === tenantId)?.name || result.name || 'Tenant';
        const orgName = organizations.find(o => o.id === orgId)?.name || 'Organization';
        toast(`✅ Successfully removed "${tenantName}" from "${orgName}"`, { variant: 'success' });
      } else {
        throw new Error('Failed to remove tenant from organization');
      }
    } catch (error: any) {
      clientLogger.error('Failed to remove tenant:', { detail: error });
      toast(error.message || 'Failed to remove tenant. Please try again.', { variant: 'error' });
    }
  };

  const handleDeleteOrganization = async () => {
    if (!deletingOrg || deleteConfirmText.trim() !== deletingOrg.name) return;
    setDeleting(true);
    try {
      await organizationService.deleteOrganization(deletingOrg.id);
      await refresh();
      toast(`✅ Deleted "${deletingOrg.name}"`, { variant: 'success' });
      setDeletingOrg(null);
      setDeleteConfirmText('');
      if (drawerOrg?.id === deletingOrg.id) setDrawerOrg(null);
    } catch (error: any) {
      clientLogger.error('Failed to delete organization:', { detail: error });
      toast(error?.message || 'Failed to delete organization. Please try again.', { variant: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  // Drawer keyboard handling — Escape closes, Tab stays inside while open.
  useEffect(() => {
    if (!drawerOrg) return;
    const previousOverflow = document.body.style.overflow;
    const frame = window.requestAnimationFrame(() => drawerRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setDrawerOrg(null); return; }
      if (event.key !== 'Tab' || !drawerRef.current) return;
      const focusable = Array.from(drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOrg]);

  const openEditTierModal = (org: Organization) => {
    setEditingOrg(org);
    setEditTier(org.subscriptionTier);
    setEditStatus(org.subscriptionStatus);
    setEditMaxLocations(org.maxLocations.toString());
    setEditMaxSKUs(org.maxTotalSKUs.toString());
    setEditReason('');
    setShowEditTierModal(true);
  };

  const handleUpdateOrganizationTier = async () => {
    if (!editingOrg || !editReason.trim()) {
      toast('Please provide a reason for the tier change', { variant: 'error' });
      return;
    }
    try {
      const result = await updateOrganization(editingOrg.id, {
        subscription_tier: editTier,
        subscription_status: editStatus,
        max_locations: parseInt(editMaxLocations) || 5,
        reason: editReason.trim()
      });
      if (result) {
        const changes = [];
        if (editingOrg.subscriptionTier !== editTier) changes.push(`Tier: ${getTierDisplayName(editingOrg.subscriptionTier)} → ${getTierDisplayName(editTier)}`);
        if (editingOrg.subscriptionStatus !== editStatus) changes.push(`Status: ${editingOrg.subscriptionStatus} → ${editStatus}`);
        const orgName = result.name || editingOrg.name;
        if (changes.length === 0) toast(`✅ Successfully updated "${orgName}"`, { variant: 'success' });
        else toast(`✅ Successfully updated "${orgName}": ${changes.join(', ')}`, { variant: 'success' });
        setShowEditTierModal(false);
        setEditingOrg(null);
        setEditReason('');
      } else {
        throw new Error('Failed to update organization');
      }
    } catch (error: any) {
      clientLogger.error('Failed to update organization:', { detail: error });
      toast(error.message || 'Failed to update organization. Please try again.', { variant: 'error' });
    }
  };

  const handleCreateOrganization = async () => {
    if (!newOrgName.trim()) {
      toast('Please enter an organization name', { variant: 'error' });
      return;
    }
    // Partner (agency) — provisions the full shell: agency-stamped org,
    // hero location, and the partner portal surface. Owner is optional and
    // can be assigned later from the partners roster.
    if (newOrgKind !== 'org') {
      setCreatingPartner(true);
      try {
        const res = await fetch('/api/admin/partner-program/partners', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: newOrgName.trim(),
            kind: newOrgKind,
            ...(newOrgKind === 'agency' ? { rung: newPartnerRung } : {}),
            ...(newOrgKind === 'white_label' ? { customDomain: newPartnerDomain.trim() } : {}),
            ...(newPartnerOwnerEmail.trim() ? { ownerEmail: newPartnerOwnerEmail.trim() } : {}),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.message || body?.error || `Request failed (${res.status})`);
        await refresh();
        toast(`✅ Partner "${newOrgName.trim()}" created${newPartnerOwnerEmail.trim() ? '' : ' — owner unassigned'}`, { variant: 'success' });
        setShowCreateModal(false);
        setNewOrgKind('org');
        setNewOrgName('');
        setNewPartnerOwnerEmail('');
        setNewPartnerRung('certified');
        setNewPartnerDomain('');
      } catch (error: any) {
        clientLogger.error('Failed to create partner:', { detail: error });
        toast(error.message || 'Failed to create partner. Please try again.', { variant: 'error' });
      } finally {
        setCreatingPartner(false);
      }
      return;
    }
    try {
      await createOrganization({ name: newOrgName.trim(), subscription_tier: newOrgTier, max_locations: parseInt(newOrgMaxLocations) || 10 });
      const tierName = getTierDisplayName(newOrgTier);
      toast(`✅ Successfully created "${newOrgName.trim()}" (${tierName})`, { variant: 'success' });
      setShowCreateModal(false);
      setNewOrgName('');
      setNewOrgTier('chain_starter');
      setNewOrgMaxLocations('10');
      setNewOrgMaxSKUs('50000');
    } catch (error: any) {
      clientLogger.error('Failed to create organization:', { detail: error });
      toast(error.message || 'Failed to create organization. Please try again.', { variant: 'error' });
    }
  };

  // An org's subscriptionTier may be the tier slug or id — normalize through
  // getTierById so both match the filter options below.
  const orgTierKey = (org: Organization): string => {
    const tier = getTierById(org.subscriptionTier);
    return tier?.slug || tier?.id || org.subscriptionTier;
  };

  const tierFilterOptions: { value: string; label: string }[] = [];
  {
    const seen = new Set<string>();
    for (const tier of tiers) {
      const key = tier.slug || tier.id;
      if (seen.has(key)) continue;
      seen.add(key);
      tierFilterOptions.push({ value: key, label: tier.displayName || tier.name || key });
    }
    for (const org of organizations) {
      const key = orgTierKey(org);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      tierFilterOptions.push({ value: key, label: getTierDisplayName(org.subscriptionTier) });
    }
  }

  const filteredOrgs = organizations.filter((org) => {
    const kindMatch = kindFilter === 'all' || (kindFilter === 'org' ? !org.partnerType : org.partnerType === kindFilter);
    const tierMatch = tierFilter === 'all' || orgTierKey(org) === tierFilter;
    return kindMatch && tierMatch;
  });
  const totalPages = Math.max(1, Math.ceil(filteredOrgs.length / ITEMS_PER_PAGE));
  const pageOrgs = filteredOrgs.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  if (loading) {
    return (
      <div className="container mx-auto p-6">
        <PageHeader title="Organizations" description="Loading..." icon={Icons.Settings} backLink={{ href: '/settings/admin', label: 'Back to Admin' }} />
        <div className="mt-8 flex justify-center"><Spinner /></div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6">
      <PageHeader title="Organizations" description="Manage chain organizations and multi-location accounts" icon={Icons.Settings} backLink={{ href: '/settings/admin', label: 'Back to Admin' }} />

      <div className="mt-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4 flex-wrap">
            {filteredOrgs.length > 0 ? (
              <p className="text-sm font-medium text-neutral-700 tabular-nums">
                Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1}-{Math.min(currentPage * ITEMS_PER_PAGE, filteredOrgs.length)} of {filteredOrgs.length} organizations
              </p>
            ) : <div />}
            <div className="w-44">
              <select
                value={kindFilter}
                onChange={(e) => { setKindFilter(e.target.value); setCurrentPage(1); }}
                className={filterControlClass}
                aria-label="Organization kind filter"
              >
                {KIND_FILTER_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div className="w-52">
              <select
                value={tierFilter}
                onChange={(e) => { setTierFilter(e.target.value); setCurrentPage(1); }}
                className={filterControlClass}
                aria-label="Tier filter"
              >
                <option value="all">All Tiers</option>
                {tierFilterOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>
          <Button variant="filled" style={{ color: 'white' }} size="sm" onClick={() => setShowCreateModal(true)}>+ Create New Organization</Button>
        </div>

        <Card padding="none" className="overflow-hidden">
          {filteredOrgs.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-neutral-500">
                {kindFilter === 'all' && tierFilter === 'all' ? 'No organizations yet — create the first one.' : 'No organizations match the selected filters.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-left">
                    <th scope="col" className="px-4 py-3 text-sm font-medium text-neutral-600">Organization</th>
                    <th scope="col" className="px-4 py-3 text-sm font-medium text-neutral-600">Kind</th>
                    <th scope="col" className="px-4 py-3 text-sm font-medium text-neutral-600">Tier</th>
                    <th scope="col" className="px-4 py-3 text-sm font-medium text-neutral-600">Price</th>
                    <th scope="col" className="px-4 py-3 text-sm font-medium text-neutral-600">Status</th>
                    <th scope="col" className="px-4 py-3 text-right text-sm font-medium text-neutral-600">Locations</th>
                    <th scope="col" className="px-4 py-3 text-right text-sm font-medium text-neutral-600">SKUs</th>
                    <th scope="col" className="px-4 py-3 text-right text-sm font-medium text-neutral-600">Utilization</th>
                    <th scope="col" className="px-4 py-3 text-sm font-medium text-neutral-600">Created</th>
                    <th scope="col" className="w-12 px-3 py-3"><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pageOrgs.map((org) => {
                    const limit = getTierLimits(org.subscriptionTier).maxTotalSKUs;
                    const utilization = limit > 0 ? ((org.stats.totalSKUs / limit) * 100).toFixed(1) : '0.0';
                    return (
                      <tr
                        key={org.id}
                        className="cursor-pointer border-b border-neutral-100 transition-colors last:border-b-0 hover:bg-blue-50/50 active:bg-blue-100/60"
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button,a,input,select')) return;
                          setDrawerOrg(org);
                        }}
                      >
                        <td className="px-4 py-3">
                          <button type="button" className="font-semibold text-left text-neutral-900 hover:text-blue-700" onClick={() => setDrawerOrg(org)}>
                            {org.name}
                          </button>
                          <div className="font-mono text-xs text-neutral-500">{org.id}</div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={org.partnerType ? 'info' : 'default'}>{kindLabel(org.partnerType)}</Badge>
                        </td>
                        <td className="px-4 py-3"><Badge variant="default">{org.subscriptionTier}</Badge></td>
                        <td className="px-4 py-3 text-neutral-700 tabular-nums">{getTierPrice(org.subscriptionTier)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={org.subscriptionStatus === 'active' ? 'success' : 'default'}>{org.subscriptionStatus}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{org.stats.totalLocations} / {org.maxLocations}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{org.stats.totalSKUs.toLocaleString()} / {limit.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{utilization}%</td>
                        <td className="px-4 py-3 text-neutral-500">{new Date(org.createdAt).toLocaleDateString()}</td>
                        <td className="px-4 py-3 text-neutral-400"><ChevronRight className="h-4 w-4" aria-hidden="true" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>Previous</Button>
            <span className="text-sm font-medium text-neutral-700 tabular-nums">Page {currentPage} of {totalPages}</span>
            <Button variant="secondary" size="sm" onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages}>Next</Button>
          </div>
        )}
      </div>

      {drawerOrg && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setDrawerOrg(null)} aria-hidden="true" />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="org-drawer-title"
            tabIndex={-1}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-neutral-200 bg-white shadow-2xl outline-none"
          >
            <header className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4">
              <div className="min-w-0">
                <h2 id="org-drawer-title" className="break-words text-lg font-semibold text-neutral-900">{drawerOrg.name}</h2>
                <p className="mt-1 break-all font-mono text-xs text-neutral-500">{drawerOrg.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOrg(null)}
                aria-label="Close organization details"
                className="rounded-lg p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={drawerOrg.partnerType ? 'info' : 'default'}>{kindLabel(drawerOrg.partnerType)}</Badge>
                <Badge variant="default">{drawerOrg.subscriptionTier}</Badge>
                <Badge variant="info">{getTierPrice(drawerOrg.subscriptionTier)}</Badge>
                <Badge variant={drawerOrg.subscriptionStatus === 'active' ? 'success' : 'default'}>{drawerOrg.subscriptionStatus}</Badge>
              </div>

              {(() => {
                const ptSummary = productTypeSummary[drawerOrg.id];
                return ptSummary && ptSummary.productTypes.length > 0 ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {ptSummary.productTypes.map((pt) => {
                      const config = PRODUCT_TYPE_ICONS[pt.type] || { icon: Package, color: 'text-gray-600', label: pt.type };
                      const Icon = config.icon;
                      return (
                        <div key={pt.type} className={`flex items-center gap-1.5 rounded-lg bg-neutral-50 px-2.5 py-1 text-xs dark:bg-neutral-800/50 ${config.color}`}>
                          <Icon className="h-3.5 w-3.5" />
                          <span className="font-medium">{config.label}</span>
                          <span className="text-neutral-500 tabular-nums">{pt.count}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : null;
              })()}

              <section className="mt-6">
                <h3 className="text-sm font-semibold text-neutral-900">Details</h3>
                <dl className="mt-2 divide-y divide-neutral-100 border-y border-neutral-200">
                  <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm"><dt className="text-neutral-500">Kind</dt><dd className="text-neutral-900">{kindLabel(drawerOrg.partnerType)}</dd></div>
                  <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm"><dt className="text-neutral-500">Locations</dt><dd className="text-neutral-900 tabular-nums">{drawerOrg.stats.totalLocations} / {drawerOrg.maxLocations}</dd></div>
                  <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm"><dt className="text-neutral-500">SKUs</dt><dd className="text-neutral-900 tabular-nums">{drawerOrg.stats.totalSKUs.toLocaleString()} / {getTierLimits(drawerOrg.subscriptionTier).maxTotalSKUs.toLocaleString()}</dd></div>
                  <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm"><dt className="text-neutral-500">Created</dt><dd className="text-neutral-900">{new Date(drawerOrg.createdAt).toLocaleDateString()}</dd></div>
                </dl>
              </section>

              <section className="mt-6">
                <h3 className="text-sm font-semibold text-neutral-900">Locations</h3>
                {drawerOrg.tenants.length === 0 ? (
                  <p className="mt-3 text-sm text-neutral-500">No locations yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                    {drawerOrg.tenants.map((tenant) => (
                      <li key={tenant.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <span className="min-w-0 truncate text-sm font-medium text-neutral-900">{tenant.name}</span>
                        <Badge variant="default">{tenant._count.items} SKUs</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="mt-6">
                <h3 className="text-sm font-semibold text-neutral-900">Actions</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <button type="button" className={drawerActionClass} onClick={() => window.location.href = `/settings/organization?organizationId=${drawerOrg.id}`}>
                    View Dashboard
                  </button>
                  <button type="button" className={drawerActionClass} onClick={() => { openManageModal(drawerOrg); }}>
                    Manage Locations
                  </button>
                  <button type="button" className={drawerActionClass} onClick={() => { openEditTierModal(drawerOrg); }}>
                    Edit Tier
                  </button>
                </div>
              </section>

              <section className="mt-8 border-t border-red-200 pt-5">
                <h3 className="text-sm font-semibold text-red-700">Danger zone</h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Unlinks {drawerOrg.stats.totalLocations} location{drawerOrg.stats.totalLocations === 1 ? '' : 's'} and permanently deletes this {drawerOrg.partnerType ? `${kindLabel(drawerOrg.partnerType).toLowerCase()} and its partner records` : 'organization'}.
                </p>
                <button
                  type="button"
                  onClick={() => { setDeletingOrg(drawerOrg); setDeleteConfirmText(''); }}
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 active:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete {kindLabel(drawerOrg.partnerType).toLowerCase()}
                </button>
              </section>
            </div>
          </aside>
        </>
      )}

      <Modal
        isOpen={!!deletingOrg}
        onClose={() => { if (!deleting) { setDeletingOrg(null); setDeleteConfirmText(''); } }}
        title={deletingOrg ? `Delete ${kindLabel(deletingOrg.partnerType).toLowerCase()} "${deletingOrg.name}"?` : 'Delete organization?'}
      >
        {deletingOrg && (
          <div className="space-y-4">
            <div className="rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-red-800">
                This permanently deletes <strong>{deletingOrg.name}</strong>. Its {deletingOrg.stats.totalLocations} location{deletingOrg.stats.totalLocations === 1 ? '' : 's'} will be unlinked (not deleted).
                {deletingOrg.partnerType && ' Partner records — consents, invitations, ledgers, referrals, API keys — are permanently deleted.'}
              </p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-neutral-700">
                Type <span className="font-mono">{deletingOrg.name}</span> to confirm
              </label>
              <Input value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value)} disabled={deleting} autoFocus />
            </div>
          </div>
        )}
        <div className="flex gap-3 justify-end border-t border-neutral-200 p-4">
          <Button variant="ghost" onClick={() => { setDeletingOrg(null); setDeleteConfirmText(''); }} disabled={deleting}>Cancel</Button>
          <Button color="red" onClick={handleDeleteOrganization} disabled={deleting || deleteConfirmText.trim() !== deletingOrg?.name}>
            {deleting ? 'Deleting…' : 'Delete permanently'}
          </Button>
        </div>
      </Modal>

      <Modal isOpen={showManageModal} onClose={() => { setShowManageModal(false); setSelectedOrg(null); setSelectedTenantId(''); }} title="Manage Locations" description={selectedOrg ? `Add or remove locations for ${selectedOrg.name}` : ''}>
        {selectedOrg && (
          <div className="space-y-4">
            <div>
              <h4 className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 mb-2">Current Locations ({selectedOrg.tenants.length})</h4>
              {selectedOrg.tenants.length === 0 ? <p className="text-sm text-neutral-600">No locations yet</p> : (
                <div className="space-y-2">
                  {selectedOrg.tenants.map((tenant) => (
                    <div key={tenant.id} className="flex items-center justify-between p-3 bg-neutral-50 rounded">
                      <div className="inline-block px-3 py-1 bg-primary-100 dark:bg-primary-900/30 rounded-lg">
                        <span className="font-bold text-primary-900 dark:text-primary-100">{tenant.name}</span>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => handleRemoveTenant(selectedOrg.id, tenant.id)} className="text-red-600 hover:text-red-700 hover:bg-red-50">Remove</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 mb-2">Add Location</h4>
              {(() => {
                const available = getAvailableTenantsForOrg();
                return available.length === 0 ? (
                  <p className="text-sm text-neutral-600">{selectedOrg?.tenants.length === 0 ? 'No available tenants to add' : 'All available tenants are already in this organization'}</p>
                ) : (
                  <div className="flex gap-2">
                    <select value={selectedTenantId} onChange={(e) => setSelectedTenantId(e.target.value)} className="w-64 px-3 py-2 border border-neutral-300 rounded-lg focus:ring-2 focus:ring-primary-500">
                      <option value="">Select a tenant…</option>
                      {available.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
                    </select>
                    <Button variant="primary" size="sm" onClick={() => handleAddTenant(selectedOrg.id)} disabled={!selectedTenantId}>Add</Button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
        <div className="flex gap-3 justify-end p-4 border-t border-neutral-200">
          <Button variant="ghost" onClick={() => { setShowManageModal(false); setSelectedOrg(null); setSelectedTenantId(''); }}>Close</Button>
        </div>
      </Modal>

      <Modal isOpen={showCreateModal} onClose={() => { if (!processing && !creatingPartner) { setShowCreateModal(false); setNewOrgName(''); } }} title={newOrgKind !== 'org' ? 'Create Partner' : 'Create New Organization'}>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Kind *</label>
            <select value={newOrgKind} onChange={(e) => setNewOrgKind(e.target.value as 'org' | 'agency' | 'white_label')} disabled={processing || creatingPartner} className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500">
              <option value="org">Organization (multi-location chain)</option>
              <option value="agency">Partner (agency — manages client merchants)</option>
              <option value="white_label">Partner (white-label — resells under their brand)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">{newOrgKind !== 'org' ? 'Partner Name *' : 'Organization Name *'}</label>
            <Input value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} placeholder={newOrgKind === 'agency' ? 'e.g., Acme Marketing Group' : newOrgKind === 'white_label' ? 'e.g., Acme Commerce Co' : 'e.g., Acme Restaurant Chain'} disabled={processing || creatingPartner} />
          </div>
          {newOrgKind !== 'org' ? (
            <>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Owner Email <span className="text-neutral-400 font-normal">(optional — assign later)</span></label>
                <Input type="email" value={newPartnerOwnerEmail} onChange={(e) => setNewPartnerOwnerEmail(e.target.value)} placeholder="contact@agency.com" disabled={creatingPartner} />
                <p className="mt-1 text-xs text-neutral-500">Must be an existing user. Leave blank and assign from the partners roster.</p>
              </div>
              {newOrgKind === 'agency' ? (
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Program Rung *</label>
                  <select value={newPartnerRung} onChange={(e) => setNewPartnerRung(e.target.value as 'certified' | 'growth' | 'strategic')} disabled={creatingPartner} className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500">
                    <option value="certified">Certified (10 locations, 5,000 SKUs)</option>
                    <option value="growth">Growth (25 locations, 15,000 SKUs)</option>
                    <option value="strategic">Strategic (100 locations, 50,000 SKUs)</option>
                  </select>
                  <p className="mt-1 text-xs text-neutral-500">Certified is the entry rung. Growth adds the co-marketing tab; Strategic adds white-label.</p>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Custom Domain *</label>
                  <Input value={newPartnerDomain} onChange={(e) => setNewPartnerDomain(e.target.value)} placeholder="shop.partnerbrand.com" disabled={creatingPartner} />
                  <p className="mt-1 text-xs text-neutral-500">Serves the partner’s public surfaces. DNS verification starts after creation.</p>
                </div>
              )}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <p className="text-sm text-blue-800"><strong>Note:</strong> {newOrgKind === 'agency' ? 'Provisions the agency org, its hero location, and the partner portal surface at the selected rung.' : 'Provisions the white-label org, its hero location, the white-label config tab, and registers the custom domain for its public surfaces.'}</p>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Subscription Tier *</label>
                <select value={newOrgTier} onChange={(e) => { const id = e.target.value; setNewOrgTier(id); const l = getTierLimits(id); setNewOrgMaxLocations(l.maxLocations.toString()); setNewOrgMaxSKUs(l.maxTotalSKUs.toString()); }} disabled={tiersLoading} className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500">
                  {tiersLoading ? <option value="">Loading tiers…</option> : tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.name} - {getTierPrice(tier.id)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Max Locations *</label>
                <Input type="number" value={newOrgMaxLocations} onChange={(e) => setNewOrgMaxLocations(e.target.value)} placeholder="5" disabled={processing} min="1" />
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                <p className="text-sm text-blue-800"><strong>Note:</strong> Organizations are for multi-location chains.</p>
              </div>
            </>
          )}
        </div>
        <div className="flex gap-3 justify-end p-4 border-t border-neutral-200">
          <Button variant="ghost" onClick={() => { setShowCreateModal(false); setNewOrgName(''); }} disabled={processing || creatingPartner}>Cancel</Button>
          <Button variant="primary" onClick={handleCreateOrganization} disabled={processing || creatingPartner || !newOrgName.trim() || (newOrgKind === 'white_label' && !newPartnerDomain.trim())}>{processing || creatingPartner ? 'Creating…' : newOrgKind !== 'org' ? 'Create Partner' : 'Create Organization'}</Button>
        </div>
      </Modal>

      <Modal isOpen={showEditTierModal} onClose={() => { if (!processing) { setShowEditTierModal(false); setEditingOrg(null); setEditReason(''); } }} title="Edit Organization Tier" description={editingOrg ? `Update subscription tier for ${editingOrg.name}` : ''}>
        {editingOrg && (
          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-sm text-blue-800">
                <strong>Current:</strong> {getTierDisplayName(editingOrg.subscriptionTier)}<br />
                <strong>Status:</strong> {editingOrg.subscriptionStatus}
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Subscription Tier *</label>
              <select value={editTier} onChange={(e) => { const id = e.target.value; setEditTier(id); const l = getTierLimits(id); setEditMaxLocations(l.maxLocations.toString()); setEditMaxSKUs(l.maxTotalSKUs.toString()); }} disabled={tiersLoading} className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500">
                {tiersLoading ? <option value="">Loading tiers…</option> : tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.name} - {getTierPrice(tier.id)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Subscription Status</label>
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} disabled={processing} className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500">
                {['trial', 'active', 'past_due', 'canceled', 'expired'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Reason for Change * (Required for audit trail)</label>
              <textarea value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="e.g., Customer upgraded via sales call" rows={3} disabled={processing} className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500" />
            </div>
          </div>
        )}
        <div className="flex gap-3 justify-end p-4 border-t border-neutral-200">
          <Button variant="ghost" onClick={() => { setShowEditTierModal(false); setEditingOrg(null); setEditReason(''); }} disabled={processing}>Cancel</Button>
          <Button variant="primary" onClick={handleUpdateOrganizationTier} disabled={processing || !editReason.trim()}>{processing ? 'Updating…' : 'Update Organization'}</Button>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} onClose={removeToast} />
    </div>
  );
}
