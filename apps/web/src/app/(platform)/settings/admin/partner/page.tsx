'use client';

/**
 * Admin Partner Program cockpit — /settings/admin/partner
 *
 * The operator surface for the agency partner program
 * (AGENCY_ENGAGEMENT_SPEC Appendix D.2). Five scoped tabs:
 *
 *   agencies        — every agency org with client/consent coverage
 *   review          — AI generation review queue (approve / reject)
 *   comarketing     — Growth-tier co-marketing request intake + triage
 *   certifications  — LMS enrollments across orgs + certificate issuance
 *   machine         — v1 API keys + webhook endpoints/deliveries oversight
 *
 * Data: /api/admin/partner-program/* (cross-org), /api/admin/partner-review/*
 * (queue + decisions), /api/admin/partner-certification/* (issue certificate).
 * The deeper org-scoped ops (pilot consent, invoice/payout) stay on
 * /api/admin/partner-consent|partner-billing until they get screens.
 */

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, Badge, Spinner, ToastContainer } from '@/components/ui';
import { Button } from '@mantine/core';
import PageHeader, { Icons } from '@/components/PageHeader';
import { useToast } from '@/components/ui/use-toast';
import { clientLogger } from '@/lib/client-logger';

export const dynamic = 'force-dynamic';

async function fetchJson(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(body?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return body;
}

type Tab = 'agencies' | 'review' | 'comarketing' | 'certifications' | 'machine';

const TABS: { key: Tab; label: string }[] = [
  { key: 'agencies', label: 'Agencies' },
  { key: 'review', label: 'AI Review Queue' },
  { key: 'comarketing', label: 'Co-Marketing' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'machine', label: 'Machine Surface' },
];

const STATUS_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'error' | 'info'> = {
  active: 'success', authorized: 'success', delivered: 'success', approved: 'success',
  certified: 'success', completed: 'success', submitted: 'info', pending: 'info',
  enrolled: 'info', in_progress: 'info', in_review: 'warning', past_due: 'warning',
  declined: 'error', rejected: 'error', failed: 'error', revoked: 'error',
  lapsed: 'error', disabled: 'error',
};

function StatusBadge({ value }: { value: string | null | undefined }) {
  const v = value || 'unknown';
  return <Badge variant={STATUS_VARIANT[v] || 'default'}>{v}</Badge>;
}

function fmt(ts: string | null | undefined) {
  return ts ? new Date(ts).toLocaleString() : '—';
}

export default function AdminPartnerProgramPage() {
  const searchParams = useSearchParams();
  const tab = (TABS.some(t => t.key === searchParams.get('tab')) ? searchParams.get('tab') : 'agencies') as Tab;
  const { toast, toasts, removeToast } = useToast();

  const [orgs, setOrgs] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [coMarketing, setCoMarketing] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [machine, setMachine] = useState<{ endpoints: any[]; deliveries: any[]; apiKeys: any[] }>({ endpoints: [], deliveries: [], apiKeys: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [orgsRes, queueRes, coRes, certRes, machineRes] = await Promise.all([
        fetchJson('/api/admin/partner-program/orgs'),
        fetchJson('/api/admin/partner-review/queue?status=pending&limit=100'),
        fetchJson('/api/admin/partner-program/co-marketing'),
        fetchJson('/api/admin/partner-program/certifications'),
        fetchJson('/api/admin/partner-program/machine'),
      ]);
      setOrgs(orgsRes.orgs || []);
      setQueue(queueRes.items || []);
      setCoMarketing(coRes.requests || []);
      setEnrollments(certRes.enrollments || []);
      setMachine({
        endpoints: machineRes.endpoints || [],
        deliveries: machineRes.deliveries || [],
        apiKeys: machineRes.apiKeys || [],
      });
    } catch (error) {
      clientLogger.error('Failed to load partner program data', { detail: error });
      toast('Failed to load partner program data', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (id: string, status: 'approved' | 'rejected') => {
    setBusyId(id);
    try {
      await fetchJson(`/api/admin/partner-review/queue/${id}/decide`, { method: 'POST', body: JSON.stringify({ status }) });
      setQueue(q => q.filter(i => i.id !== id));
      toast(`Generation ${status}`, { variant: 'success' });
    } catch (error) {
      toast(`Decision failed: ${(error as any)?.message || error}`, { variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const setCoMarketingStatus = async (id: string, status: string) => {
    setBusyId(id);
    try {
      await fetchJson(`/api/admin/partner-program/co-marketing/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setCoMarketing(rows => rows.map(r => r.id === id ? { ...r, status } : r));
      toast(`Request marked ${status}`, { variant: 'success' });
    } catch (error) {
      toast(`Update failed: ${(error as any)?.message || error}`, { variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const certify = async (orgId: string, userId: string) => {
    setBusyId(`${orgId}:${userId}`);
    try {
      const res = await fetchJson(`/api/admin/partner-certification/orgs/${orgId}/enrollments/${userId}/certify`, { method: 'POST' });
      setEnrollments(rows => rows.map(r =>
        r.organization_id === orgId && r.user_id === userId
          ? { ...r, status: 'certified', certificate_id: res.certificate_id, certified_at: new Date().toISOString() }
          : r
      ));
      toast(`Certificate issued: ${res.certificate_id}`, { variant: 'success' });
    } catch (error) {
      toast(`Certify failed: ${(error as any)?.message || error}`, { variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 p-6">
      <PageHeader
        title="Partner Program"
        description="Agency partner operations: orgs, AI review, co-marketing, certifications, and the machine surface"
        icon={Icons.Users}
        backLink={{ href: '/settings/admin', label: 'Back to Admin' }}
      />

      <div className="mt-6 flex flex-wrap gap-2" role="tablist">
        {TABS.map(t => (
          <a
            key={t.key}
            href={`/settings/admin/partner?tab=${t.key}`}
            role="tab"
            aria-selected={tab === t.key}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
              tab === t.key
                ? 'bg-primary-600 text-white'
                : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'
            }`}
          >
            {t.label}
          </a>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-24"><Spinner size="lg" /></div>
      ) : (
        <div className="mt-6 space-y-4">
          {tab === 'agencies' && (
            <Card className="p-0 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-xs font-semibold text-neutral-500">
                      <th className="px-4 py-3">Organization</th>
                      <th className="px-4 py-3">Tier</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Members</th>
                      <th className="px-4 py-3 text-right">Linked Clients</th>
                      <th className="px-4 py-3 text-right">Consented</th>
                      <th className="px-4 py-3 text-right">Pending Invites</th>
                      <th className="px-4 py-3">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orgs.length === 0 && (
                      <tr><td colSpan={8} className="px-4 py-10 text-center text-neutral-500">No agency organizations yet. Provision one from Organizations, then stamp metadata.type=&quot;agency&quot;.</td></tr>
                    )}
                    {orgs.map(o => (
                      <tr key={o.id} className="border-b border-neutral-100 dark:border-neutral-800">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">{o.name}</div>
                          <div className="text-xs text-neutral-500 font-mono">{o.id}</div>
                        </td>
                        <td className="px-4 py-3"><Badge variant="default">{o.agency_tier || 'certified'}</Badge></td>
                        <td className="px-4 py-3"><StatusBadge value={o.subscription_status} /></td>
                        <td className="px-4 py-3 text-right">{o.member_tenants}</td>
                        <td className="px-4 py-3 text-right">{o.linked_clients}</td>
                        <td className="px-4 py-3 text-right">{o.consented_tenants}</td>
                        <td className="px-4 py-3 text-right">{o.pending_invites}</td>
                        <td className="px-4 py-3 text-neutral-500">{fmt(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'review' && (
            <>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Pending agent generations that require human sign-off before use. Approved copy is what the partner sees.
              </p>
              {queue.length === 0 && <Card className="p-8 text-center text-neutral-500">Review queue is empty.</Card>}
              {queue.map(item => (
                <Card key={item.id} className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info">{item.agent}</Badge>
                    <Badge variant="default">{item.item_type}</Badge>
                    <StatusBadge value={item.status} />
                    <span className="text-xs text-neutral-500 font-mono">org {item.organization_id}</span>
                    <span className="ml-auto text-xs text-neutral-500">{fmt(item.created_at)}</span>
                  </div>
                  <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-neutral-50 dark:bg-neutral-900 p-3 text-xs text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap">
                    {typeof item.payload_json === 'string' ? item.payload_json : JSON.stringify(item.payload_json, null, 2)}
                  </pre>
                  <div className="mt-3 flex gap-2 justify-end">
                    <Button variant="light" color="red" size="sm" loading={busyId === item.id} onClick={() => decide(item.id, 'rejected')}>Reject</Button>
                    <Button variant="filled" size="sm" loading={busyId === item.id} onClick={() => decide(item.id, 'approved')}>Approve</Button>
                  </div>
                </Card>
              ))}
            </>
          )}

          {tab === 'comarketing' && (
            <Card className="p-0 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-xs font-semibold text-neutral-500">
                      <th className="px-4 py-3">Request</th>
                      <th className="px-4 py-3">Org</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Quarter</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Submitted</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coMarketing.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-neutral-500">No co-marketing requests yet.</td></tr>
                    )}
                    {coMarketing.map(r => (
                      <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800 align-top">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">{r.title}</div>
                          {r.description && <div className="text-xs text-neutral-500 line-clamp-2">{r.description}</div>}
                        </td>
                        <td className="px-4 py-3">{r.org_name}</td>
                        <td className="px-4 py-3"><Badge variant="default">{r.type}</Badge></td>
                        <td className="px-4 py-3">{r.quarter || '—'}</td>
                        <td className="px-4 py-3"><StatusBadge value={r.status} /></td>
                        <td className="px-4 py-3 text-neutral-500">{fmt(r.created_at)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 justify-end">
                            {r.status === 'submitted' && (
                              <Button variant="light" size="xs" loading={busyId === r.id} onClick={() => setCoMarketingStatus(r.id, 'in_review')}>In review</Button>
                            )}
                            {(r.status === 'submitted' || r.status === 'in_review') && (
                              <>
                                <Button variant="light" color="green" size="xs" loading={busyId === r.id} onClick={() => setCoMarketingStatus(r.id, 'approved')}>Approve</Button>
                                <Button variant="light" color="red" size="xs" loading={busyId === r.id} onClick={() => setCoMarketingStatus(r.id, 'declined')}>Decline</Button>
                              </>
                            )}
                            {r.status === 'approved' && (
                              <Button variant="light" size="xs" loading={busyId === r.id} onClick={() => setCoMarketingStatus(r.id, 'completed')}>Complete</Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'certifications' && (
            <Card className="p-0 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-xs font-semibold text-neutral-500">
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Org</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Enrolled</th>
                      <th className="px-4 py-3">Completed</th>
                      <th className="px-4 py-3">Certificate</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-neutral-500">No enrollments yet.</td></tr>
                    )}
                    {enrollments.map(e => (
                      <tr key={`${e.organization_id}:${e.user_id}`} className="border-b border-neutral-100 dark:border-neutral-800">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">{e.user_email || e.user_id}</div>
                          <div className="text-xs text-neutral-500 font-mono">{e.user_id}</div>
                        </td>
                        <td className="px-4 py-3">{e.org_name}</td>
                        <td className="px-4 py-3"><StatusBadge value={e.status} /></td>
                        <td className="px-4 py-3 text-neutral-500">{fmt(e.enrolled_at)}</td>
                        <td className="px-4 py-3 text-neutral-500">{fmt(e.completed_at)}</td>
                        <td className="px-4 py-3 font-mono text-xs">{e.certificate_id || '—'}</td>
                        <td className="px-4 py-3 text-right">
                          {e.status === 'completed' && (
                            <Button variant="filled" size="xs" loading={busyId === `${e.organization_id}:${e.user_id}`} onClick={() => certify(e.organization_id, e.user_id)}>Issue certificate</Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'machine' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-neutral-600 dark:text-neutral-400 mb-2">API Keys (v1)</h3>
                <Card className="p-0 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-xs font-semibold text-neutral-500">
                          <th className="px-4 py-3">Org</th>
                          <th className="px-4 py-3">Key</th>
                          <th className="px-4 py-3">Label</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Last used</th>
                          <th className="px-4 py-3">Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {machine.apiKeys.length === 0 && (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-neutral-500">No API keys minted yet. Partners mint them from the portal Integrations tab.</td></tr>
                        )}
                        {machine.apiKeys.map(k => (
                          <tr key={k.id} className="border-b border-neutral-100 dark:border-neutral-800">
                            <td className="px-4 py-3">{k.org_name}</td>
                            <td className="px-4 py-3 font-mono text-xs">{k.prefix}…</td>
                            <td className="px-4 py-3">{k.label || '—'}</td>
                            <td className="px-4 py-3"><StatusBadge value={k.status} /></td>
                            <td className="px-4 py-3 text-neutral-500">{fmt(k.last_used_at)}</td>
                            <td className="px-4 py-3 text-neutral-500">{fmt(k.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Webhook Endpoints</h3>
                <Card className="p-0 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-xs font-semibold text-neutral-500">
                          <th className="px-4 py-3">Org</th>
                          <th className="px-4 py-3">URL</th>
                          <th className="px-4 py-3">Events</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Failed</th>
                          <th className="px-4 py-3">Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {machine.endpoints.length === 0 && (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-neutral-500">No webhook endpoints registered yet.</td></tr>
                        )}
                        {machine.endpoints.map(e => (
                          <tr key={e.id} className="border-b border-neutral-100 dark:border-neutral-800">
                            <td className="px-4 py-3">{e.org_name}</td>
                            <td className="px-4 py-3 font-mono text-xs max-w-xs truncate">{e.url}</td>
                            <td className="px-4 py-3 text-xs">{Array.isArray(e.events) ? e.events.join(', ') : e.events}</td>
                            <td className="px-4 py-3"><StatusBadge value={e.status} /></td>
                            <td className="px-4 py-3 text-right">{e.failed_deliveries}</td>
                            <td className="px-4 py-3 text-neutral-500">{fmt(e.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-neutral-600 dark:text-neutral-400 mb-2">Recent Deliveries</h3>
                <Card className="p-0 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200 dark:border-neutral-700 text-left text-xs font-semibold text-neutral-500">
                          <th className="px-4 py-3">Event</th>
                          <th className="px-4 py-3">Org</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Attempts</th>
                          <th className="px-4 py-3">Response</th>
                          <th className="px-4 py-3">Created</th>
                          <th className="px-4 py-3">Delivered</th>
                        </tr>
                      </thead>
                      <tbody>
                        {machine.deliveries.length === 0 && (
                          <tr><td colSpan={7} className="px-4 py-8 text-center text-neutral-500">No deliveries yet.</td></tr>
                        )}
                        {machine.deliveries.map(d => (
                          <tr key={d.id} className="border-b border-neutral-100 dark:border-neutral-800">
                            <td className="px-4 py-3"><Badge variant="default">{d.event_type}</Badge></td>
                            <td className="px-4 py-3">{d.org_name || '—'}</td>
                            <td className="px-4 py-3"><StatusBadge value={d.status} /></td>
                            <td className="px-4 py-3 text-right">{d.attempts}</td>
                            <td className="px-4 py-3 text-xs">
                              {d.response_status ?? '—'}
                              {d.last_error && <div className="text-red-600 dark:text-red-400 max-w-xs truncate" title={d.last_error}>{d.last_error}</div>}
                            </td>
                            <td className="px-4 py-3 text-neutral-500">{fmt(d.created_at)}</td>
                            <td className="px-4 py-3 text-neutral-500">{fmt(d.delivered_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            </div>
          )}
        </div>
      )}

      <ToastContainer toasts={toasts} onClose={removeToast} />
    </div>
  );
}
