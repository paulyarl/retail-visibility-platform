'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, Spinner, Badge } from '@/components/ui';
import { crmAdminService } from '@/services/crm/CrmAdminService';
import CrmPageShell from '@/components/crm/CrmPageShell';
import type { CrmInquiry, InquiryStatus, InquiryPriority } from '@/types/crm';
import { clientLogger } from '@/lib/client-logger';

const STATUS_COLORS: Record<string, string> = {
  open: 'bg-blue-100 text-blue-800',
  in_progress: 'bg-amber-100 text-amber-800',
  resolved: 'bg-green-100 text-green-800',
  closed: 'bg-gray-100 text-gray-800',
};

const STATUS_OPTIONS: InquiryStatus[] = ['open', 'in_progress', 'resolved', 'closed'];
const PRIORITY_OPTIONS: InquiryPriority[] = ['low', 'medium', 'high', 'urgent'];

/**
 * Admin inquiry detail — the operator visibility surface. Tenant inquiries
 * file against merchant tenants, so without this view the platform admin
 * could see that an inquiry exists (Requests Hub) but never what it says —
 * which defeats the shadow/fallback coverage lanes entirely.
 */
export default function AdminInquiryDetailPage() {
  const params = useParams();
  const inquiryId = params.inquiryId as string;

  const [inquiry, setInquiry] = useState<CrmInquiry | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const data = await crmAdminService.getInquiry(inquiryId);
        setInquiry(data);
      } catch (err: any) {
        clientLogger.error('[Admin Inquiry Detail] Load error:', { detail: err });
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [inquiryId]);

  async function handleUpdate(patch: { status?: InquiryStatus; priority?: InquiryPriority }) {
    if (!inquiry) return;
    setUpdating(true);
    try {
      const updated = await crmAdminService.updateInquiry(inquiryId, patch);
      setInquiry(updated);
    } catch (err) {
      clientLogger.error('[Admin Inquiry Detail] Update error:', { detail: err });
    } finally {
      setUpdating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20"><Spinner size="lg" /></div>
    );
  }

  if (notFound || !inquiry) {
    return (
      <CrmPageShell
        title="Inquiry not found"
        breadcrumbs={[
          { label: 'Settings', href: '/settings' },
          { label: 'Admin' },
          { label: 'CRM', href: '/settings/admin/crm' },
          { label: 'Requests', href: '/settings/admin/crm/requests' },
          { label: 'Inquiry' },
        ]}
      >
        <Card><CardContent>
          <div className="text-center py-12">
            <p className="text-neutral-500">This inquiry does not exist or was removed.</p>
            <Link href="/settings/admin/crm/requests" className="text-sm text-amber-600 hover:text-amber-700 mt-2 inline-block">
              ← Back to Requests Hub
            </Link>
          </div>
        </CardContent></Card>
      </CrmPageShell>
    );
  }

  const senderName = (inquiry as any).sender_name;
  const senderEmail = (inquiry as any).sender_email;
  const senderPhone = (inquiry as any).sender_phone;
  const senderLine = [
    senderName,
    senderEmail ? `<${senderEmail}>` : null,
    senderPhone,
  ].filter(Boolean).join(' · ');

  return (
    <CrmPageShell
      title={inquiry.subject || 'Inquiry'}
      subtitle={`Filed against ${(inquiry as any).tenant_name || inquiry.tenant_id}`}
      breadcrumbs={[
        { label: 'Settings', href: '/settings' },
        { label: 'Admin' },
        { label: 'CRM', href: '/settings/admin/crm' },
        { label: 'Requests', href: '/settings/admin/crm/requests' },
        { label: 'Inquiry' },
      ]}
      actions={
        <div className="flex items-center gap-2">
          <select
            value={inquiry.status || 'open'}
            disabled={updating}
            onChange={(e) => handleUpdate({ status: e.target.value as InquiryStatus })}
            className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-sm"
          >
            {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
          </select>
          <select
            value={inquiry.priority || 'medium'}
            disabled={updating}
            onChange={(e) => handleUpdate({ priority: e.target.value as InquiryPriority })}
            className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-sm"
          >
            {PRIORITY_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardContent>
            <div className="flex items-center gap-2 mb-4">
              <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[inquiry.status || 'open']}`}>
                {(inquiry.status || 'open').replace('_', ' ')}
              </span>
              {inquiry.priority && (
                <Badge variant={inquiry.priority === 'urgent' ? 'error' : inquiry.priority === 'high' ? 'warning' : 'default'}>
                  {inquiry.priority}
                </Badge>
              )}
              {(inquiry as any).source && (
                <span className="text-xs text-neutral-400">{(inquiry as any).source}</span>
              )}
            </div>
            {inquiry.body ? (
              <div className="whitespace-pre-wrap text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                {inquiry.body}
              </div>
            ) : (
              <p className="text-sm text-neutral-400 italic">No message body.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-white mb-3">Details</h3>
            <dl className="space-y-3 text-sm">
              {senderLine && (
                <div>
                  <dt className="text-xs text-neutral-400 uppercase tracking-wide">From</dt>
                  <dd className="text-neutral-700 dark:text-neutral-300 mt-0.5 break-words">{senderLine}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-neutral-400 uppercase tracking-wide">Tenant</dt>
                <dd className="mt-0.5">
                  <Link
                    href={`/settings/admin/crm/tenants/${inquiry.tenant_id}`}
                    className="text-amber-600 hover:text-amber-700 dark:text-amber-400"
                  >
                    {(inquiry as any).tenant_name || inquiry.tenant_id} →
                  </Link>
                </dd>
              </div>
              {(inquiry as any).assigned_to && (
                <div>
                  <dt className="text-xs text-neutral-400 uppercase tracking-wide">Assigned</dt>
                  <dd className="text-neutral-700 dark:text-neutral-300 mt-0.5">{(inquiry as any).assigned_to}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-neutral-400 uppercase tracking-wide">Created</dt>
                <dd className="text-neutral-700 dark:text-neutral-300 mt-0.5">
                  {(inquiry as any).created_at ? new Date((inquiry as any).created_at).toLocaleString() : '—'}
                </dd>
              </div>
              {senderEmail && (
                <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <a
                    href={`mailto:${senderEmail}?subject=${encodeURIComponent('Re: ' + (inquiry.subject || 'your inquiry'))}`}
                    className="inline-block text-sm bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
                  >
                    Reply by email
                  </a>
                  <p className="text-xs text-neutral-400 mt-2">
                    Replies go straight to the sender — the tenant is not copied.
                  </p>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>
    </CrmPageShell>
  );
}
