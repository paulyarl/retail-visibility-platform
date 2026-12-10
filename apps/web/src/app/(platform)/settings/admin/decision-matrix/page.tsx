/**
 * Settings Admin Decision Matrix Page (Slice 6.5)
 *
 * Draft/edit/publish/rollback the public decision matrix control plane.
 */

import Link from 'next/link';
import DecisionMatrixManagement from '@/admin/components/DecisionMatrixManagement';

export default function SettingsAdminDecisionMatrixPage() {
  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Decision Matrix</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Surface × buying-mode control plane — draft cells, publish immutable releases, rollback.
          </p>
        </div>
        <Link href="/settings/admin" className="text-sm text-neutral-500 hover:text-neutral-700">
          ← Back to Admin
        </Link>
      </div>
      <DecisionMatrixManagement />
    </div>
  );
}
