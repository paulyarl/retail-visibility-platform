'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Palette, Save } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';

interface Settings {
  brandName?: string;
  logoUrl?: string;
  primaryColor?: string;
  supportEmail?: string;
  supportUrl?: string;
  storefrontDomain?: string;
}

const FIELDS: { key: keyof Settings; label: string; placeholder: string; type?: string }[] = [
  { key: 'brandName', label: 'Brand name', placeholder: 'Your agency platform name' },
  { key: 'logoUrl', label: 'Logo URL', placeholder: 'https://cdn.example.com/logo.svg', type: 'url' },
  { key: 'primaryColor', label: 'Primary color', placeholder: '#1a56db' },
  { key: 'supportEmail', label: 'Support email', placeholder: 'support@agency.com', type: 'email' },
  { key: 'supportUrl', label: 'Support URL', placeholder: 'https://help.agency.com', type: 'url' },
  { key: 'storefrontDomain', label: 'Storefront domain', placeholder: 'shop.agency.com' },
];

export default function PartnerWhiteLabelClient() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/white-label', { credentials: 'include' });
      const data = await res.json();
      if (res.status === 403) { setError('white_label_not_enabled'); return; }
      if (!res.ok) throw new Error(`white-label ${res.status}`);
      setSettings(data.settings ?? {});
    } catch (err) {
      clientLogger.warn('[PartnerWhiteLabel] load failed', { detail: (err as Error).message });
      setError('load_failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!settings) return;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch('/api/partner/white-label', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `save ${res.status}`);
      setSettings(data.settings);
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (error === 'white_label_not_enabled') {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-800">
        <Palette className="mx-auto h-8 w-8 text-gray-300" />
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">White-label is a Strategic-tier program. Talk to your partner manager about eligibility.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <Palette className="h-4 w-4" /> Brand settings
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Applied to client-facing surfaces your storefront domain serves. The partner dashboard domain
          (platform.your-domain) is designed but not yet shipped: your partner manager can confirm availability.
        </p>

        {settings === null ? (
          <Loader2 className="mt-4 h-5 w-5 motion-safe:animate-spin text-gray-400" aria-label="Loading settings" />
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {FIELDS.map(f => (
                <label key={f.key} className="block text-xs font-medium text-gray-600 dark:text-gray-300">
                  {f.label}
                  <input
                    type={f.type ?? 'text'}
                    value={settings[f.key] ?? ''}
                    onChange={e => setSettings(s => ({ ...s!, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-normal dark:border-gray-600 dark:bg-gray-900"
                  />
                </label>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                onClick={save}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save
              </button>
              {saved && <span className="text-xs text-emerald-600">Saved.</span>}
              {error && error !== 'white_label_not_enabled' && <span className="text-xs text-red-600">{error}</span>}
            </div>
          </>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">White-label terms</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-gray-600 dark:text-gray-300">
          <li>Flat per-merchant platform fee replaces the per-package wholesale ladder. Your retail pricing is yours to set.</li>
          <li>Platform-billed add-ons and multi-location upgrades pay a revenue share. No single charge is both margin and share.</li>
          <li>Client storefronts can serve on your domain today. Dashboard-domain white-label ships after program launch.</li>
        </ul>
      </div>
    </div>
  );
}
