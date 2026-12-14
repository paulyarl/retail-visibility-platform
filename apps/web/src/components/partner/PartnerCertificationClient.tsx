'use client';

import { useCallback, useEffect, useState } from 'react';
import { Award, Check, Circle, Loader2, Play } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';
import { usePartnerPortal } from './PartnerPortalShell';

const RUNGS = [
  { key: 'certified', label: 'Certified', note: 'Free · partner portal + client package pricing' },
  { key: 'growth', label: 'Growth', note: 'Co-marketing support + priority feature requests' },
  { key: 'strategic', label: 'Strategic', note: 'White-label dashboard + named partnership contact' },
] as const;

interface Module {
  key: string;
  label: string;
  hours: number;
  required: boolean;
  completed_at: string | null;
}

interface Enrollment {
  status: string;
  modules: Module[];
  percent: number;
  required_completed: number;
  required_total: number;
  enrolled_at: string;
  completed_at: string | null;
  certified_at: string | null;
  certificate_id: string | null;
}

const order = (k: string) => Math.max(0, RUNGS.findIndex((r) => r.key === k));

export default function PartnerCertificationClient() {
  const { organization } = usePartnerPortal();
  const current = order(organization.agencyTier);
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/certification', { credentials: 'include' });
      if (!res.ok) throw new Error(`certification ${res.status}`);
      const data = await res.json();
      setEnrolled(data.enrolled);
      setEnrollment(data.enrollment);
    } catch (err) {
      clientLogger.warn('[PartnerCertification] load failed', { detail: (err as Error).message });
      setEnrolled(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const enroll = async () => {
    setBusy('enroll');
    const res = await fetch('/api/partner/certification/enroll', { method: 'POST', credentials: 'include' });
    if (!res.ok) setError(`enroll ${res.status}`);
    setBusy(null);
    await load();
  };

  const completeModule = async (key: string) => {
    setBusy(key);
    setError(null);
    const res = await fetch(`/api/partner/certification/modules/${key}/complete`, { method: 'POST', credentials: 'include' });
    if (!res.ok) setError(`complete ${res.status}`);
    setBusy(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Certification tier</span>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-gray-700">
          {RUNGS.map((rung, i) => {
            const reached = i <= current;
            const isCurrent = i === current;
            return (
              <div key={rung.key} className="flex items-center gap-3 px-5 py-3.5">
                {reached
                  ? <Check className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" aria-label={isCurrent ? 'Current tier' : 'Achieved'} />
                  : <Circle className="h-4 w-4 text-gray-300 dark:text-gray-600 shrink-0" aria-hidden />}
                <div className="min-w-0">
                  <div className={`text-sm font-medium ${isCurrent ? 'text-blue-600 dark:text-blue-400' : reached ? '' : 'text-gray-400 dark:text-gray-500'}`}>
                    {rung.label}{isCurrent && <span className="ml-2 text-xs font-normal">(current)</span>}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{rung.note}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Learning modules</span>
          {enrollment && (
            <span className="ml-auto text-xs text-gray-500">
              {enrollment.required_completed}/{enrollment.required_total} required · {enrollment.percent}%
            </span>
          )}
        </div>

        {enrolled === null ? (
          <div className="px-5 py-4"><Loader2 className="h-5 w-5 motion-safe:animate-spin text-gray-400" aria-label="Loading" /></div>
        ) : !enrolled ? (
          <div className="px-5 py-4">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Nine hours across four required modules plus an optional advanced track. Progress saves as you go.
            </p>
            <button
              onClick={enroll}
              disabled={busy === 'enroll'}
              className="mt-3 flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {busy === 'enroll' ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" /> : <Play className="h-3.5 w-3.5" />} Start certification
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-700">
            {enrollment!.modules.map((m) => (
              <div key={m.key} className="flex items-center gap-3 px-5 py-3">
                {m.completed_at
                  ? <Check className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" aria-label="Complete" />
                  : <Circle className="h-4 w-4 text-gray-300 dark:text-gray-600 shrink-0" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{m.label}{!m.required && <span className="ml-2 text-xs font-normal text-gray-400">(optional)</span>}</div>
                  <div className="text-xs text-gray-500">{m.hours}h{m.completed_at ? ` · completed ${new Date(m.completed_at).toLocaleDateString()}` : ''}</div>
                </div>
                {!m.completed_at && (
                  <button
                    onClick={() => void completeModule(m.key)}
                    disabled={busy === m.key || enrollment!.status === 'certified'}
                    className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-600 hover:border-blue-400 hover:text-blue-600 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300"
                  >
                    {busy === m.key ? 'Saving…' : 'Mark complete'}
                  </button>
                )}
              </div>
            ))}
            <div className="px-5 py-3.5">
              {enrollment!.status === 'certified' ? (
                <p className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
                  <Award className="h-4 w-4" /> Certified. Certificate <code className="text-xs">{enrollment!.certificate_id}</code>
                </p>
              ) : enrollment!.status === 'completed' ? (
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  Coursework complete. Your partner manager runs the assessment and issues the certificate.
                </p>
              ) : (
                <p className="text-xs text-gray-500">
                  Finish the four required modules to sit the assessment with your partner manager.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Tier progression is reviewed monthly from client billings. The assessment is a working session
        with your partner manager, not a multiple-choice quiz.
      </p>
    </div>
  );
}
