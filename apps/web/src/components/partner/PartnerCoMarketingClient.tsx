'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, Send } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';

const TYPES = [
  { key: 'webinar', label: 'Joint webinar' },
  { key: 'case_study', label: 'Case study' },
  { key: 'joint_campaign', label: 'Joint campaign' },
  { key: 'event', label: 'Event' },
  { key: 'other', label: 'Other' },
] as const;

interface CoRequest {
  id: string;
  type: string;
  title: string;
  description: string | null;
  quarter: string | null;
  status: string;
  created_at: string;
}

const STATUS_TONE: Record<string, string> = {
  submitted: 'bg-blue-100 text-blue-700',
  in_review: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  declined: 'bg-red-100 text-red-700',
  completed: 'bg-gray-100 text-gray-600',
};

export default function PartnerCoMarketingClient() {
  const [requests, setRequests] = useState<CoRequest[] | null>(null);
  const [gated, setGated] = useState(false);
  const [type, setType] = useState<string>('webinar');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [quarter, setQuarter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/co-marketing', { credentials: 'include' });
      if (res.status === 403) { setGated(true); return; }
      if (!res.ok) throw new Error(`co-marketing ${res.status}`);
      const data = await res.json();
      setRequests(data.requests ?? []);
    } catch (err) {
      clientLogger.warn('[PartnerCoMarketing] load failed', { detail: (err as Error).message });
      setRequests([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/partner/co-marketing', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          title: title.trim(),
          description: description.trim() || undefined,
          quarter: quarter.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `submit ${res.status}`);
      setTitle('');
      setDescription('');
      setQuarter('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (gated) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-800">
        <Megaphone className="mx-auto h-8 w-8 text-gray-300" />
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          Co-marketing is a Growth-tier program. Reach 10+ live clients and your partner manager
          opens the quarterly budget and joint-activity queue.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Megaphone className="h-4 w-4" /> Co-marketing program
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Joint webinars, case studies and campaigns coordinated with your partner manager. Submit a
          request and the Partner Ops queue picks it up.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
            Activity type
            <select
              value={type}
              onChange={e => setType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-normal dark:border-gray-600 dark:bg-gray-900"
            >
              {TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
            Quarter (optional)
            <input
              value={quarter}
              onChange={e => setQuarter(e.target.value)}
              placeholder="2027-Q1"
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-normal dark:border-gray-600 dark:bg-gray-900"
            />
          </label>
        </div>
        <label className="mt-3 block text-xs font-medium text-gray-600 dark:text-gray-300">
          Title
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="How local shops get found on Google Maps"
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-normal dark:border-gray-600 dark:bg-gray-900"
          />
        </label>
        <label className="mt-3 block text-xs font-medium text-gray-600 dark:text-gray-300">
          Details (optional)
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={3}
            placeholder="Audience, format, timing, what each side brings"
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-normal dark:border-gray-600 dark:bg-gray-900"
          />
        </label>
        <div className="mt-3 flex items-center gap-3">
          <button
            onClick={submit}
            disabled={busy || !title.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" /> : <Send className="h-3.5 w-3.5" />} Submit request
          </button>
          {error && <span className="text-xs text-red-600">{error}</span>}
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Your requests</h3>
        {requests === null ? (
          <Loader2 className="mt-3 h-5 w-5 motion-safe:animate-spin text-gray-400" aria-label="Loading requests" />
        ) : requests.length === 0 ? (
          <p className="mt-3 text-xs text-gray-500">Nothing submitted yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
            {requests.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="text-gray-800 dark:text-gray-200">{r.title}</span>
                <span className="text-xs text-gray-400">{TYPES.find(t => t.key === r.type)?.label ?? r.type}{r.quarter ? ` · ${r.quarter}` : ''}</span>
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_TONE[r.status] ?? 'bg-gray-100 text-gray-500'}`}>{r.status.replace('_', ' ')}</span>
                <span className="ml-auto text-xs text-gray-400">{new Date(r.created_at).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
