'use client';

import { Check, Circle } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';

const RUNGS = [
  { key: 'certified', label: 'Certified', note: 'Free · partner portal + client package pricing' },
  { key: 'growth', label: 'Growth', note: 'Co-marketing support + priority feature requests' },
  { key: 'strategic', label: 'Strategic', note: 'White-label dashboard + named partnership contact' },
] as const;

const order = (k: string) => Math.max(0, RUNGS.findIndex((r) => r.key === k));

export default function PartnerCertificationClient() {
  const { organization } = usePartnerPortal();
  const current = order(organization.agencyTier);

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
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Tier progression is reviewed monthly from client billings. Course progress tracking ships with the partner learning modules.
      </p>
    </div>
  );
}
