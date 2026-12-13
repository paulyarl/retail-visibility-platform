'use client';

import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Loader2, Plus, Trash2 } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';

interface ApiKey {
  id: string;
  prefix: string;
  label: string | null;
  status: string;
  last_used_at: string | null;
  created_at: string;
}

export default function PartnerApiKeysClient() {
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [label, setLabel] = useState('');
  const [minted, setMinted] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/api-keys', { credentials: 'include' });
      if (!res.ok) throw new Error(`api-keys ${res.status}`);
      const data = await res.json();
      setKeys(data.keys ?? []);
    } catch (err) {
      clientLogger.warn('[PartnerApiKeys] load failed', { detail: (err as Error).message });
      setKeys([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const mint = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/partner/api-keys', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `mint ${res.status}`);
      setMinted(data.apiKey);
      setLabel('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    const res = await fetch(`/api/partner/api-keys/${id}`, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) setError(`revoke ${res.status}`);
    await load();
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
        <KeyRound className="h-4 w-4" /> Agency API keys
      </h3>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        Bearer credentials for the machine-facing API at <code>/api/v1/agency</code>: roster, analytics
        and webhook management. Keys are shown once at creation.
      </p>

      {minted && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs dark:border-emerald-800 dark:bg-emerald-950">
          <p className="font-medium text-emerald-800 dark:text-emerald-200">API key. Copy it now, it is shown once.</p>
          <code className="mt-1 block break-all text-emerald-900 dark:text-emerald-100">{minted}</code>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="Label (e.g. production-sync)"
          className="min-w-48 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-900"
        />
        <button
          onClick={mint}
          disabled={busy}
          className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Mint key
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}

      {keys === null ? (
        <Loader2 className="mt-4 h-5 w-5 motion-safe:animate-spin text-gray-400" aria-label="Loading API keys" />
      ) : keys.length === 0 ? (
        <p className="mt-4 text-xs text-gray-500">No keys yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-700">
          {keys.map(k => (
            <li key={k.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <code className="text-gray-800 dark:text-gray-200">{k.prefix}…</code>
              {k.label && <span className="text-xs text-gray-500">{k.label}</span>}
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${k.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{k.status}</span>
              <span className="text-xs text-gray-400">
                {k.last_used_at ? `used ${new Date(k.last_used_at).toLocaleDateString()}` : 'never used'}
              </span>
              {k.status === 'active' && (
                <button onClick={() => void revoke(k.id)} className="ml-auto rounded p-1 text-gray-400 hover:text-red-600" title="Revoke key"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
