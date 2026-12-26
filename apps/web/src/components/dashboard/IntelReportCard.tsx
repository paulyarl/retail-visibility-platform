"use client";

import { useEffect, useState } from "react";
import { Radar, ArrowRight, Loader2 } from "lucide-react";
import { api } from "@/lib/api";

/**
 * Any-business intel report — tenant delivery surface
 * (ANY_BUSINESS_INTEL_REPORT_SPEC §4/M2). Reads the tenant's request state
 * and renders one of:
 *   none      → offer + "Request my free report" (lands on the ops queue)
 *   requested → pending note (an operator is generating it)
 *   ready     → link to the minted report (/r/pr/{code} → report page)
 */
type IntelReportState =
  | { state: 'none' }
  | { state: 'requested'; requestedAt?: string }
  | { state: 'ready'; url: string; deliveredAt?: string };

export default function IntelReportCard({ tenantId }: { tenantId: string }) {
  const [report, setReport] = useState<IntelReportState | null>(null);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get(`/api/tenants/${tenantId}/intel-report`, { skipAuthRedirect: true })
      .then(async (resp) => {
        if (!cancelled && resp.ok) setReport(await resp.json());
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tenantId]);

  const requestReport = () => {
    setRequesting(true);
    api.post(`/api/tenants/${tenantId}/intel-report/request`, undefined, { skipAuthRedirect: true })
      .then((resp) => { if (resp.ok) setReport({ state: 'requested' }); })
      .catch(() => {})
      .finally(() => setRequesting(false));
  };

  if (!report) return null;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-2">
        <Radar className="w-5 h-5 text-indigo-600" />
        <h3 className="font-semibold text-gray-900">Business Intel Report</h3>
      </div>

      {report.state === 'ready' ? (
        <>
          <p className="text-sm text-gray-600 mb-3">
            Your intel report is ready — how your business shows up across public
            directories, search, and AI answers.
          </p>
          <a
            href={report.url}
            className="inline-flex items-center text-sm font-medium text-blue-600 hover:underline"
          >
            View your report <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </a>
        </>
      ) : report.state === 'requested' ? (
        <p className="text-sm text-gray-600">
          Report requested — our team is pulling your public presence together.
          It will appear here when it&apos;s ready.
        </p>
      ) : (
        <>
          <p className="text-sm text-gray-600 mb-3">
            See how your business shows up across public directories, search,
            and AI answers — free.
          </p>
          <button
            type="button"
            onClick={requestReport}
            disabled={requesting}
            className="inline-flex items-center text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
          >
            {requesting && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
            {requesting ? 'Requesting…' : 'Request my free report'}
            {!requesting && <ArrowRight className="w-3.5 h-3.5 ml-1" />}
          </button>
        </>
      )}
    </div>
  );
}
