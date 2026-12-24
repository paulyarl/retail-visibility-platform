'use client';

/**
 * OutreachArtifactAuditCard — Audits-tab render for the three analyst-touch
 * artifact platforms (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC):
 *
 *   - call_script    — staged phone script (campaign or seed kind), each
 *                      stage { line, basis }
 *   - outreach_hooks — hook suggestions { angle, label, body, subject?,
 *                      signal_refs }
 *   - announce_draft — business-facing email { subject, body,
 *                      provenance_refs } (bronze lane only)
 *
 * These rows are what the compose drawer fragments and the announce send
 * modal prefer over the deterministic floors, so the card renders the copy
 * verbatim — the operator is checking what will actually reach the owner.
 */

import type { Audit } from '@/services/MarketingOpsService';
import AuditImportMetadataBadge from './AuditImportMetadataBadge';

interface Props {
  audit: Audit;
}

const TITLES: Record<string, string> = {
  call_script: 'Call Script',
  outreach_hooks: 'Outreach Hooks',
  announce_draft: 'Announce Draft',
};

export default function OutreachArtifactAuditCard({ audit }: Props) {
  const d = audit.audit_data ?? {};
  const title = TITLES[audit.platform] ?? audit.platform;

  return (
    <div className="border border-indigo-200 dark:border-indigo-800/60 rounded-lg p-4 bg-indigo-50/40 dark:bg-indigo-900/10">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="font-medium text-indigo-900 dark:text-indigo-200">{title}</span>
          {audit.platform === 'call_script' && d.script_kind && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
              {d.script_kind} script
            </span>
          )}
          {audit.platform === 'announce_draft' && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
              business-facing · bronze lane
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <AuditImportMetadataBadge audit={audit} />
          <span className="text-xs text-gray-500">{new Date(audit.created_at).toLocaleDateString()}</span>
        </div>
      </div>

      {audit.platform === 'call_script' && <CallScriptBody d={d} />}
      {audit.platform === 'outreach_hooks' && <HooksBody d={d} />}
      {audit.platform === 'announce_draft' && <AnnounceBody d={d} />}
    </div>
  );
}

function CallScriptBody({ d }: { d: any }) {
  const stages = (d.stages ?? {}) as Record<string, { line?: string; basis?: string } | null>;
  const entries = Object.entries(stages).filter(([, v]) => v && typeof v === 'object' && v.line);
  if (entries.length === 0) {
    return <p className="text-xs text-gray-500">No stages on this artifact.</p>;
  }
  return (
    <ul className="space-y-2">
      {entries.map(([key, stage]) => (
        <li key={key} className="text-xs text-gray-700 dark:text-gray-300">
          <span className="block font-semibold uppercase tracking-wide text-[10px] text-indigo-600 dark:text-indigo-400">
            {key.replace(/_/g, ' ')}
          </span>
          <p className="whitespace-pre-wrap">{stage!.line}</p>
          {stage!.basis && (
            <p className="text-[10px] text-gray-400 dark:text-gray-500">basis: {stage!.basis}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function HooksBody({ d }: { d: any }) {
  const suggestions = Array.isArray(d.suggestions) ? d.suggestions : [];
  if (suggestions.length === 0) {
    return <p className="text-xs text-gray-500">No suggestions on this artifact.</p>;
  }
  return (
    <ul className="space-y-2">
      {suggestions.map((s: any, i: number) => (
        <li key={i} className="text-xs text-gray-700 dark:text-gray-300">
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="inline-block px-1 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-[9px] font-medium text-indigo-700 dark:text-indigo-300">
              {s.angle ?? 'hook'}
            </span>
            <span className="font-medium text-gray-800 dark:text-gray-200">{s.label}</span>
            {s.subject && <span className="text-gray-400">· {s.subject}</span>}
          </div>
          <p className="whitespace-pre-wrap">{s.body}</p>
          {Array.isArray(s.signal_refs) && s.signal_refs.length > 0 && (
            <p className="text-[10px] text-gray-400 dark:text-gray-500">
              refs: {s.signal_refs.join(', ')}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function AnnounceBody({ d }: { d: any }) {
  return (
    <div className="space-y-2 text-xs text-gray-700 dark:text-gray-300">
      {d.subject && (
        <p>
          <span className="font-semibold text-gray-800 dark:text-gray-200">Subject:</span> {d.subject}
        </p>
      )}
      {d.body && <p className="whitespace-pre-wrap">{d.body}</p>}
      {Array.isArray(d.provenance_refs) && d.provenance_refs.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1">
          {d.provenance_refs.map((r: string) => (
            <span
              key={r}
              className="inline-block px-1.5 py-0.5 rounded bg-gray-100 dark:bg-neutral-700 text-[9px] font-medium text-gray-500 dark:text-gray-400"
              title="Bronze catalog reason_key the copy leaned on"
            >
              {r.replace(/_/g, ' ')}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
