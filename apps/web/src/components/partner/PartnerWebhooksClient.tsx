'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Plus, RotateCw, Trash2, Webhook } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';

const EVENTS = [
  { key: 'client.linked', label: 'Client linked' },
  { key: 'client.claimed', label: 'Client claimed' },
  { key: 'client.consent_revoked', label: 'Consent revoked' },
  { key: 'features.changed', label: 'Features changed' },
] as const;

interface Endpoint {
  id: string;
  url: string;
  events: string[];
  status: string;
  created_at: string;
}

interface Delivery {
  id: string;
  event_type: string;
  status: string;
  attempts: number;
  response: string | null;
  created_at: string;
}

export default function PartnerWebhooksClient() {
  const [endpoints, setEndpoints] = useState<Endpoint[] | null>(null);
  const [url, setUrl] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set(EVENTS.map(e => e.key)));
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<Record<string, Delivery[] | undefined>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/webhooks', { credentials: 'include' });
      if (!res.ok) throw new Error(`webhooks ${res.status}`);
      const data = await res.json();
      setEndpoints(data.endpoints ?? []);
    } catch (err) {
      clientLogger.warn('[PartnerWebhooks] load failed', { detail: (err as Error).message });
      setEndpoints([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const toggle = (k: string) =>
    setChecked(prev => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; });

  const register = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/partner/webhooks', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), events: [...checked] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? data.message ?? `register ${res.status}`);
      setSecret(data.secret);
      setUrl('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const rotate = async (id: string) => {
    setError(null);
    const res = await fetch(`/api/partner/webhooks/${id}/rotate-secret`, { method: 'POST', credentials: 'include' });
    const data = await res.json();
    if (!res.ok) { setError(data.error ?? `rotate ${res.status}`); return; }
    setSecret(data.secret);
  };

  const remove = async (id: string) => {
    const res = await fetch(`/api/partner/webhooks/${id}`, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) setError(`delete ${res.status}`);
    await load();
  };

  const toggleDeliveries = async (id: string) => {
    if (deliveries[id] !== undefined) {
      setDeliveries(prev => { const next = { ...prev }; delete next[id]; return next; });
      return;
    }
    setDeliveries(prev => ({ ...prev, [id]: undefined }));
    const res = await fetch(`/api/partner/webhooks/${id}/deliveries?limit=20`, { credentials: 'include' });
    const data = res.ok ? await res.json() : { deliveries: [] };
    setDeliveries(prev => ({ ...prev, [id]: data.deliveries ?? [] }));
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
        <Webhook className="h-4 w-4" /> Outbound webhooks
      </h3>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        Receive signed HTTPS POSTs when client events fire. The signing secret is shown once: verify the
        <code className="mx-1">X-VS-Signature</code> header against the request body.
      </p>

      {secret && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs dark:border-emerald-800 dark:bg-emerald-950">
          <p className="font-medium text-emerald-800 dark:text-emerald-200">Signing secret. Copy it now, it is shown once.</p>
          <code className="mt-1 block break-all text-emerald-900 dark:text-emerald-100">{secret}</code>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="url"
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="https://your-host.example/webhooks/visibleshelf"
          className="min-w-64 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-900"
        />
        {EVENTS.map(e => (
          <label key={e.key} className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
            <input type="checkbox" checked={checked.has(e.key)} onChange={() => toggle(e.key)} /> {e.label}
          </label>
        ))}
        <button
          onClick={register}
          disabled={busy || !url.trim() || checked.size === 0}
          className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add endpoint
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}

      {endpoints === null ? (
        <Loader2 className="mt-4 h-5 w-5 motion-safe:animate-spin text-gray-400" aria-label="Loading webhooks" />
      ) : endpoints.length === 0 ? (
        <p className="mt-4 text-xs text-gray-500">No endpoints registered.</p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-700">
          {endpoints.map(ep => (
            <li key={ep.id} className="py-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <button onClick={() => void toggleDeliveries(ep.id)} className="text-gray-400" aria-label="Toggle deliveries">
                  {deliveries[ep.id] !== undefined ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <code className="break-all text-gray-800 dark:text-gray-200">{ep.url}</code>
                <span className="text-xs text-gray-400">{ep.events.join(', ')}</span>
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${ep.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{ep.status}</span>
                <span className="ml-auto flex items-center gap-1">
                  <button onClick={() => void rotate(ep.id)} className="rounded p-1 text-gray-400 hover:text-blue-600" title="Rotate signing secret"><RotateCw className="h-3.5 w-3.5" /></button>
                  <button onClick={() => void remove(ep.id)} className="rounded p-1 text-gray-400 hover:text-red-600" title="Remove endpoint"><Trash2 className="h-3.5 w-3.5" /></button>
                </span>
              </div>
              {deliveries[ep.id] !== undefined && (
                <ul className="ml-6 mt-1 space-y-0.5 text-xs text-gray-500">
                  {(deliveries[ep.id] ?? []).length === 0 ? (
                    <li>No deliveries yet.</li>
                  ) : (deliveries[ep.id] ?? []).map(d => (
                    <li key={d.id} className="flex gap-2">
                      <span className={d.status === 'delivered' ? 'text-emerald-600' : d.status === 'failed' ? 'text-red-600' : 'text-amber-600'}>{d.status}</span>
                      <span>{d.event_type}</span>
                      <span className="text-gray-400">{d.attempts} attempt{d.attempts === 1 ? '' : 's'}{d.response ? `: ${d.response}` : ''}</span>
                      <span className="ml-auto text-gray-400">{new Date(d.created_at).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
