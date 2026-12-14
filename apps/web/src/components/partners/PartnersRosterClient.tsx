'use client';

/**
 * PartnersRosterClient — the shared partner/agency roster behind
 * /settings/admin/partners and /settings/admin/agencies.
 *
 * A partner is a native external platform relation: an organization stamped
 * with a partner kind in metadata.type ('agency' today; new kinds slot in
 * without UI changes — the Type column/filter reads whatever the DB carries).
 * An agency is one form of partner, so the agencies page renders this same
 * roster pinned to type='agency'.
 *
 * Data: GET /api/admin/partner-program/partners (+?type=) for the list,
 * GET /api/admin/partner-program/orgs/:id/clients for the drawer's client
 * management section (member tenants, agency-linked clients, consent, pending
 * invites).
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Badge, Spinner } from '@/components/ui';
import { Pagination } from '@mantine/core';
import { ChevronRight, X } from 'lucide-react';
import PageHeader, { Icons } from '@/components/PageHeader';
import { clientLogger } from '@/lib/client-logger';

async function fetchJson(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(body?.message || body?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = body?.error;
    throw err;
  }
  return body;
}

interface PartnerRow {
  id: string;
  name: string;
  partner_type: string | null;
  agency_tier: string | null;
  subscription_tier: string | null;
  subscription_status: string | null;
  created_at: string;
  owner_id: string | null;
  owner_email: string | null;
  owner_pending: boolean;
  member_tenants: number;
  linked_clients: number;
  consented_tenants: number;
  pending_invites: number;
}

interface PartnerClient {
  tenant_id: string;
  tenant_name: string;
  location_status: string | null;
  link: 'member' | 'agency_link' | 'none';
  consent: 'active' | 'revoked' | 'none';
  scopes: string[];
  consented_at: string | null;
  invite: { id: string; merchant_email: string; scope: string[]; invited_at: string; expires_at: string } | null;
}

interface PartnerInvitation {
  id: string;
  tenant_id: string;
  merchant_email: string;
  scope: string[];
  package_key: string | null;
  invited_at: string;
  expires_at: string;
}

const PARTNER_TYPE_LABELS: Record<string, string> = {
  agency: 'Agency',
};

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-green-100 text-green-800',
  trial: 'bg-amber-100 text-amber-800',
  past_due: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-100 text-gray-800',
};

const ITEMS_PER_PAGE = 20;
const FILTER_KEYS = ['q', 'type', 'status', 'page'] as const;
const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const filterControlClass = 'h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500';
const actionLinkClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100';

function partnerTypeLabel(type: string | null): string {
  if (!type) return '—';
  return PARTNER_TYPE_LABELS[type] || type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value?: string | null): string {
  return value ? new Date(value).toLocaleDateString() : 'Unknown';
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="min-w-0 text-neutral-900">{children}</dd>
    </div>
  );
}

const PARTNER_KINDS = [
  { value: 'agency', label: 'Agency (manages client merchants)' },
  { value: 'white_label', label: 'White-label (resells under their brand)' },
] as const;

const PARTNER_RUNGS = [
  { value: 'certified', label: 'Certified (10 locations, 5,000 SKUs)' },
  { value: 'growth', label: 'Growth (25 locations, 15,000 SKUs)' },
  { value: 'strategic', label: 'Strategic (100 locations, 50,000 SKUs)' },
] as const;

function CreatePartnerModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [kind, setKind] = useState<string>('agency');
  const [rung, setRung] = useState<string>('certified');
  const [customDomain, setCustomDomain] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setName(''); setOwnerEmail(''); setKind('agency'); setRung('certified'); setCustomDomain(''); setError(null); setErrorCode(null); }
  }, [open]);

  if (!open) return null;

  const create = async (includeOwner: boolean) => {
    if (!name.trim() || (kind === 'white_label' && !customDomain.trim())) return;
    setSubmitting(true);
    setError(null);
    setErrorCode(null);
    try {
      await fetchJson('/api/admin/partner-program/partners', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          kind,
          ...(kind === 'agency' ? { rung } : {}),
          ...(kind === 'white_label' ? { customDomain: customDomain.trim() } : {}),
          ...(includeOwner && ownerEmail.trim() ? { ownerEmail: ownerEmail.trim() } : {}),
        }),
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create partner');
      setErrorCode(err?.code || null);
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await create(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="create-partner-title">
      <form onSubmit={submit} className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <h2 id="create-partner-title" className="text-lg font-semibold text-neutral-900">New partner</h2>
        <p className="mt-1 text-sm text-neutral-500">
          Provisions the agency org, its hero location, and the partner portal surface. Assign an owner now or later.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="partner-name" className="mb-1 block text-sm font-medium text-neutral-700">Partner name</label>
            <input
              id="partner-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
              placeholder="Acme Marketing Group"
              className={filterControlClass}
            />
          </div>
          <div>
            <label htmlFor="partner-owner-email" className="mb-1 block text-sm font-medium text-neutral-700">
              Owner email <span className="font-normal text-neutral-400">(optional — assign later)</span>
            </label>
            <input
              id="partner-owner-email"
              type="email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="contact@agency.com"
              className={filterControlClass}
            />
            <p className="mt-1 text-xs text-neutral-500">Must be an existing user. Leave blank and assign from the partner drawer.</p>
          </div>
          <div>
            <label htmlFor="partner-kind" className="mb-1 block text-sm font-medium text-neutral-700">Partner kind</label>
            <select
              id="partner-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className={filterControlClass}
            >
              {PARTNER_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </div>
          {kind === 'agency' && (
            <div>
              <label htmlFor="partner-rung" className="mb-1 block text-sm font-medium text-neutral-700">Program rung</label>
              <select
                id="partner-rung"
                value={rung}
                onChange={(e) => setRung(e.target.value)}
                className={filterControlClass}
              >
                {PARTNER_RUNGS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <p className="mt-1 text-xs text-neutral-500">Certified is the entry rung. Growth and Strategic add the co-marketing and white-label tabs.</p>
            </div>
          )}
          {kind === 'white_label' && (
            <div>
              <label htmlFor="partner-domain" className="mb-1 block text-sm font-medium text-neutral-700">Custom domain *</label>
              <input
                id="partner-domain"
                type="text"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                required={kind === 'white_label'}
                placeholder="shop.partnerbrand.com"
                className={filterControlClass}
              />
              <p className="mt-1 text-xs text-neutral-500">Serves the partner’s public surfaces. DNS verification starts after creation.</p>
            </div>
          )}
        </div>
        {error && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <p>{error}</p>
            {errorCode === 'owner_not_found' && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => create(false)}
                className="mt-2 min-h-11 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Creating…' : 'Create anyway without owner'}
              </button>
            )}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-neutral-300 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Cancel</button>
          <button
            type="submit"
            disabled={submitting || !name.trim() || (kind === 'white_label' && !customDomain.trim())}
            className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Creating…' : 'Create partner'}
          </button>
        </div>
      </form>
    </div>
  );
}

function PartnerDetailDrawer({ partner, onClose, onChanged }: { partner: PartnerRow | null; onClose: () => void; onChanged: () => void }) {
  const drawerRef = useRef<HTMLElement>(null);
  const [clients, setClients] = useState<PartnerClient[] | null>(null);
  const [invitations, setInvitations] = useState<PartnerInvitation[]>([]);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [ownerEmailInput, setOwnerEmailInput] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignMessage, setAssignMessage] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  useEffect(() => {
    if (!partner) return;
    setClients(null);
    setInvitations([]);
    setClientsError(null);
    setOwnerEmailInput('');
    setAssignMessage(null);
    setAssignError(null);
    fetchJson(`/api/admin/partner-program/orgs/${partner.id}/clients`)
      .then((res) => {
        setClients(res.clients || []);
        setInvitations(res.invitations || []);
      })
      .catch((err) => setClientsError(err?.message || 'Failed to load clients'));
  }, [partner?.id]);

  useEffect(() => {
    if (!partner) return;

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
  }, [partner, onClose]);

  if (!partner) return null;

  const statusColor = STATUS_COLORS[partner.subscription_status || ''] || 'bg-neutral-100 text-neutral-800';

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
        aria-labelledby="partner-drawer-title"
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-neutral-200 bg-white shadow-2xl outline-none"
      >
        <header className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="partner-drawer-title" className="break-words text-lg font-semibold text-neutral-900">
              {partner.name}
            </h2>
            <p className="mt-1 break-all font-mono text-xs text-neutral-500">{partner.id}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close partner details"
            className="rounded-lg p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">{partnerTypeLabel(partner.partner_type)}</Badge>
            {partner.agency_tier && <Badge variant="default">{partner.agency_tier}</Badge>}
            <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusColor}`}>
              {partner.subscription_status || 'unknown'}
            </span>
          </div>

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900">Details</h3>
            <dl className="mt-2 divide-y divide-neutral-100 border-y border-neutral-200">
              <DetailRow label="Partner type">{partnerTypeLabel(partner.partner_type)}</DetailRow>
              <DetailRow label="Organization tier">{partner.subscription_tier || '—'}</DetailRow>
              <DetailRow label="Owner">
                {partner.owner_pending
                  ? <span className="text-amber-700">Unassigned (an operator holds ownership)</span>
                  : partner.owner_email || '—'}
              </DetailRow>
              <DetailRow label="Member tenants">{partner.member_tenants}</DetailRow>
              <DetailRow label="Linked clients">{partner.linked_clients}</DetailRow>
              <DetailRow label="Consented">{partner.consented_tenants}</DetailRow>
              <DetailRow label="Pending invites">{partner.pending_invites}</DetailRow>
              <DetailRow label="Created">{formatDate(partner.created_at)}</DetailRow>
            </dl>
          </section>

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900">{partner.owner_pending ? 'Assign owner' : 'Reassign owner'}</h3>
            <p className="mt-1 text-xs text-neutral-500">
              Grants ORG_OWNER on the org and OWNER on the hero location; moves ownership to that user.
            </p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!ownerEmailInput.trim()) return;
                setAssigning(true);
                setAssignError(null);
                setAssignMessage(null);
                try {
                  await fetchJson(`/api/admin/partner-program/orgs/${partner.id}/assign-owner`, {
                    method: 'POST',
                    body: JSON.stringify({ email: ownerEmailInput.trim() }),
                  });
                  setAssignMessage(`Ownership assigned to ${ownerEmailInput.trim()}`);
                  setOwnerEmailInput('');
                  onChanged();
                } catch (err: any) {
                  setAssignError(err?.message || 'Failed to assign owner');
                } finally {
                  setAssigning(false);
                }
              }}
            >
              <input
                type="email"
                value={ownerEmailInput}
                onChange={(e) => setOwnerEmailInput(e.target.value)}
                placeholder="owner@agency.com"
                aria-label="Owner email"
                className={filterControlClass}
              />
              <button
                type="submit"
                disabled={assigning || !ownerEmailInput.trim()}
                className="min-h-11 shrink-0 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {assigning ? 'Assigning…' : 'Assign'}
              </button>
            </form>
            {assignMessage && <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{assignMessage}</p>}
            {assignError && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{assignError}</p>}
          </section>

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900">Actions</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Link href="/settings/admin/partner" className={actionLinkClass}>
                Partner Cockpit
              </Link>
              <Link href="/settings/admin/organizations" className={actionLinkClass}>
                Organizations
              </Link>
            </div>
          </section>

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900">Client management</h3>
            {clients === null && !clientsError && (
              <div className="mt-4 flex justify-center"><Spinner /></div>
            )}
            {clientsError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{clientsError}</p>
            )}
            {clients && clients.length === 0 && !clientsError && (
              <p className="mt-3 text-sm text-neutral-500">No client tenants yet.</p>
            )}
            {clients && clients.length > 0 && (
              <ul className="mt-3 divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                {clients.map((c) => (
                  <li key={c.tenant_id} className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/settings/admin/crm/tenants/${c.tenant_id}`}
                        className="min-w-0 truncate text-sm font-medium text-blue-700 hover:underline"
                      >
                        {c.tenant_name || c.tenant_id}
                      </Link>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge variant={c.link === 'member' ? 'info' : 'default'}>
                          {c.link === 'member' ? 'member' : 'agency link'}
                        </Badge>
                        <Badge
                          variant={c.consent === 'active' ? 'success' : c.consent === 'revoked' ? 'error' : 'default'}
                        >
                          {c.consent === 'none' ? 'no consent' : c.consent}
                        </Badge>
                      </div>
                    </div>
                    {(c.scopes.length > 0 || c.invite) && (
                      <p className="mt-1 text-xs text-neutral-500">
                        {c.scopes.length > 0 && <span>scopes: {c.scopes.join(', ')}</span>}
                        {c.invite && (
                          <span className={c.scopes.length > 0 ? 'ml-2' : ''}>
                            invite pending → {c.invite.merchant_email} (expires {formatDate(c.invite.expires_at)})
                          </span>
                        )}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {invitations.length > 0 && (
              <div className="mt-4">
                <h4 className="text-sm font-medium text-neutral-600">Pending invitations</h4>
                <ul className="mt-2 space-y-1.5">
                  {invitations.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <span className="font-medium">{i.merchant_email}</span>
                      <span className="border-l border-amber-300 pl-2 font-mono">{i.tenant_id}</span>
                      <span className="border-l border-amber-300 pl-2">scope {i.scope.join(', ')}</span>
                      {i.package_key && <span className="border-l border-amber-300 pl-2">{i.package_key}</span>}
                      <span className="border-l border-amber-300 pl-2">expires {formatDate(i.expires_at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}

export interface PartnersRosterClientProps {
  /** Pin the roster to a partner kind (e.g. 'agency' → the agencies page). */
  fixedType?: string;
  title: string;
  description: string;
}

function RosterInner({ fixedType, title, description }: PartnersRosterClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<PartnerRow | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const searchQuery = searchParams.get('q') || '';
  const [searchInput, setSearchInput] = useState(searchQuery);
  const lastSubmittedSearch = useRef<string | null>(null);
  const previousSearchQuery = useRef(searchQuery);
  const typeFilter = fixedType || searchParams.get('type') || 'all';
  const statusFilter = searchParams.get('status') || 'all';
  const currentPage = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const loadPartners = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = fixedType ? `?type=${encodeURIComponent(fixedType)}` : '';
      const res = await fetchJson(`/api/admin/partner-program/partners${qs}`);
      setPartners(res.partners || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load partners');
      clientLogger.error('Partners roster load error:', { detail: err });
    } finally {
      setLoading(false);
    }
  }, [fixedType]);

  useEffect(() => { void loadPartners(); }, [loadPartners]);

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
    if (page <= 1) params.delete('page'); else params.set('page', String(page));
    replaceQuery(params);
  };

  const clearFilters = () => {
    const params = new URLSearchParams(searchParams.toString());
    FILTER_KEYS.forEach((key) => params.delete(key));
    replaceQuery(params);
  };

  const closeDrawer = useCallback(() => setSelectedPartner(null), []);

  const partnerTypes = useMemo(
    () => Array.from(new Set(partners.map((p) => p.partner_type).filter(Boolean) as string[])).sort(),
    [partners],
  );
  const statuses = useMemo(
    () => Array.from(new Set(partners.map((p) => p.subscription_status).filter(Boolean) as string[])).sort(),
    [partners],
  );

  const filtered = useMemo(() => {
    let rows = partners;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      rows = rows.filter((p) =>
        p.name?.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q),
      );
    }
    if (typeFilter !== 'all') rows = rows.filter((p) => p.partner_type === typeFilter);
    if (statusFilter !== 'all') rows = rows.filter((p) => (p.subscription_status || 'unknown') === statusFilter);
    return rows;
  }, [partners, searchQuery, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const pageRows = filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  return (
    <div className="min-h-screen bg-neutral-50">
      <div className="container mx-auto px-4 py-8">
        <PageHeader
          title={title}
          description={description}
          icon={Icons.Users}
          backLink={{ href: '/settings/admin', label: 'Back to Admin' }}
        />

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            + New partner
          </button>
        </div>

        {error && (
          <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or ID…"
              className={filterControlClass}
              aria-label="Search partners"
            />
            <select
              value={typeFilter}
              onChange={(e) => updateFilter('type', e.target.value)}
              className={filterControlClass}
              aria-label="Partner type"
              disabled={Boolean(fixedType)}
            >
              <option value="all">All partner types</option>
              {partnerTypes.map((t) => (
                <option key={t} value={t}>{partnerTypeLabel(t)}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => updateFilter('status', e.target.value)}
              className={filterControlClass}
              aria-label="Subscription status"
            >
              <option value="all">All statuses</option>
              {statuses.map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={clearFilters}
              className="h-10 rounded-lg border border-neutral-300 px-3 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Clear filters
            </button>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-lg border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-left text-sm font-medium text-neutral-600">
                  <th className="px-4 py-3">Partner</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Members</th>
                  <th className="px-4 py-3 text-right">Clients</th>
                  <th className="px-4 py-3 text-right">Consented</th>
                  <th className="px-4 py-3 text-right">Invites</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} className="px-4 py-12 text-center"><Spinner /></td></tr>
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-neutral-500">
                      {fixedType
                        ? `No ${partnerTypeLabel(fixedType).toLowerCase()} partners yet — create the first one.`
                        : 'No partners yet — create the first one.'}
                    </td>
                  </tr>
                ) : pageRows.map((p) => (
                  <tr
                    key={p.id}
                    className="cursor-pointer border-b border-neutral-100 transition-colors last:border-b-0 hover:bg-neutral-50"
                    onClick={() => setSelectedPartner(p)}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-neutral-900">{p.name}</div>
                      <div className="font-mono text-xs text-neutral-500">{p.id}</div>
                    </td>
                    <td className="px-4 py-3"><Badge variant="info">{partnerTypeLabel(p.partner_type)}</Badge></td>
                    <td className="px-4 py-3"><Badge variant="default">{p.agency_tier || p.subscription_tier || '—'}</Badge></td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[p.subscription_status || ''] || 'bg-neutral-100 text-neutral-800'}`}>
                        {p.subscription_status || 'unknown'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">{p.member_tenants}</td>
                    <td className="px-4 py-3 text-right">{p.linked_clients}</td>
                    <td className="px-4 py-3 text-right">{p.consented_tenants}</td>
                    <td className="px-4 py-3 text-right">{p.pending_invites}</td>
                    <td className="px-4 py-3 text-neutral-500">{formatDate(p.created_at)}</td>
                    <td className="px-4 py-3 text-neutral-400"><ChevronRight className="h-4 w-4" aria-hidden="true" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex justify-center border-t border-neutral-200 px-4 py-3">
              <Pagination total={totalPages} value={currentPage} onChange={updatePage} />
            </div>
          )}
        </div>
      </div>

      <PartnerDetailDrawer partner={selectedPartner} onClose={closeDrawer} onChanged={loadPartners} />
      <CreatePartnerModal open={showCreate} onClose={() => setShowCreate(false)} onCreated={loadPartners} />
    </div>
  );
}

export default function PartnersRosterClient(props: PartnersRosterClientProps) {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-neutral-50"><Spinner size="lg" /></div>}>
      <RosterInner {...props} />
    </Suspense>
  );
}
