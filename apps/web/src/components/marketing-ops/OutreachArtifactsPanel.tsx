'use client';

/**
 * OutreachArtifactsPanel — inline home for the three analyst-touch artifact
 * prompts (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC) on the Outreach Prep tab.
 *
 * Mirrors the ArchetypeBriefingPanel convention so the operator doesn't have
 * to detour through the Prompts tab: each lane can run in-platform
 * (POST /prompts/executions) or render → external LLM → import
 * (POST /prompts/executions/external). Either path lands a validated
 * mkt_audits_list row (platform = lane) — the same rows the compose drawer
 * prefers over the deterministic floors, and the row the announce send
 * modal draws its subject/body from.
 *
 * Lanes:
 *   - Call Script    (call_script)    — F2 dual frame (both lanes)
 *   - Outreach Hooks (outreach_hooks) — F2 dual frame (both lanes)
 *   - Announce Draft (announce_draft) — F3 business-facing, bronze lane only
 *     (no competitive-weakness framing reaches the prompt or the copy)
 *   - Website Pitch  (website_pitch_draft) — F3 bronze only; website-gap
 *     campaigns only (PB-08 / A7, isWebsiteGapCampaign)
 *
 * Artifact state reads straight off campaign.audits (latest row per lane
 * platform); executions are loaded once for the campaign so a failed run
 * surfaces its error without a per-lane fetch.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ClipboardPaste,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  Phone,
  Play,
  ScrollText,
  Sparkles,
} from 'lucide-react';
import marketingOpsService, {
  Audit,
  Campaign,
  CampaignDetail,
  PromptExecution,
} from '@/services/MarketingOpsService';
import CollapsiblePanel from './CollapsiblePanel';
import GroundTruthKnob, { type GroundTruthLevel } from './GroundTruthKnob';
import { isWebsiteGapCampaign } from './repairCampaignGate';

interface LaneDef {
  platform: 'call_script' | 'outreach_hooks' | 'announce_draft' | 'website_pitch_draft';
  templateId: string;
  schemaName: string;
  title: string;
  frame: string;
  icon: React.ReactNode;
  floorCopy: string;
}

const LANES: LaneDef[] = [
  {
    platform: 'call_script',
    templateId: 'mpt-seed-callscript-001',
    schemaName: 'call_script',
    title: 'Call Script',
    frame: 'F2 · dual lane',
    icon: <Phone className="w-4 h-4 text-indigo-500" />,
    floorCopy:
      'No analyst script — the composer and call views fall back to the deterministic CallScriptService stages.',
  },
  {
    platform: 'outreach_hooks',
    templateId: 'mpt-seed-hooks-001',
    schemaName: 'outreach_hooks',
    title: 'Outreach Hooks',
    frame: 'F2 · dual lane',
    icon: <Sparkles className="w-4 h-4 text-indigo-500" />,
    floorCopy:
      'No analyst hooks — the compose rail falls back to the deterministic HookSuggestionService suggestions.',
  },
  {
    platform: 'announce_draft',
    templateId: 'mpt-seed-announce-001',
    schemaName: 'announce_draft',
    title: 'Announce Draft',
    frame: 'F3 · bronze only',
    icon: <Mail className="w-4 h-4 text-indigo-500" />,
    floorCopy:
      'No analyst draft — the send modal and composer use the deterministic announce draft.',
  },
  {
    platform: 'website_pitch_draft',
    templateId: 'mpt-seed-websitepitch-001',
    schemaName: 'website_pitch_draft',
    title: 'Website Pitch',
    frame: 'F3 · bronze only',
    icon: <Mail className="w-4 h-4 text-emerald-500" />,
    floorCopy:
      'No analyst draft — the pitch panel and send modal use the deterministic spec copy.',
  },
];

interface Props {
  campaign: Campaign | CampaignDetail;
  onRefresh?: () => void;
}

export default function OutreachArtifactsPanel({ campaign, onRefresh }: Props) {
  const [executions, setExecutions] = useState<PromptExecution[]>([]);

  const audits = (campaign as CampaignDetail).audits ?? [];
  const latestArtifact = (platform: LaneDef['platform']): Audit | undefined =>
    audits
      .filter((a) => a.platform === platform)
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];

  const loadExecutions = useCallback(async () => {
    try {
      const execs = await marketingOpsService.listExecutions({ campaignId: campaign.id });
      setExecutions(Array.isArray(execs) ? execs : []);
    } catch {
      setExecutions([]);
    }
  }, [campaign.id]);

  useEffect(() => {
    void loadExecutions();
  }, [loadExecutions]);

  const latestExec = (templateId: string): PromptExecution | undefined =>
    executions
      .filter((e) => e.template_id === templateId)
      .sort((a, b) => (b.executed_at || '').localeCompare(a.executed_at || ''))[0];

  const handleDone = async () => {
    await loadExecutions();
    onRefresh?.();
  };

  return (
    <CollapsiblePanel
      icon={<ScrollText className="w-5 h-5 text-indigo-500" />}
      title="Outreach Artifacts"
      subtitle="Analyst-touch copy for the outreach lanes — call script, hook suggestions, and the announce email draft. Runs and imports land as artifacts the composer and send modal prefer over the deterministic floors."
    >
      <div className="space-y-3">
        {LANES.filter(
          // Website pitch is a PB-08 / A7 lane — hide it on campaigns whose
          // playbook isn't the website-gap motion.
          (lane) => lane.platform !== 'website_pitch_draft' || isWebsiteGapCampaign(campaign),
        ).map((lane) => (
          <LaneCard
            key={lane.platform}
            lane={lane}
            campaign={campaign}
            artifact={latestArtifact(lane.platform)}
            execution={latestExec(lane.templateId)}
            onDone={handleDone}
          />
        ))}
      </div>
    </CollapsiblePanel>
  );
}

function LaneCard({
  lane,
  campaign,
  artifact,
  execution,
  onDone,
}: {
  lane: LaneDef;
  campaign: Campaign | CampaignDetail;
  artifact?: Audit;
  execution?: PromptExecution;
  onDone: () => Promise<void>;
}) {
  const [runMode, setRunMode] = useState<'ai' | 'external'>('ai');
  const [renderedPrompt, setRenderedPrompt] = useState('');
  const [pastedOutput, setPastedOutput] = useState('');
  const [busy, setBusy] = useState<'run' | 'render' | 'import' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groundTruthOn, setGroundTruthOn] = useState(false);
  const [groundTruthLevel, setGroundTruthLevel] = useState<GroundTruthLevel>('latest');

  // Surface a failed run even when no artifact landed — the artifact list
  // alone can't say "the last attempt failed validation".
  const failedExec =
    execution && execution.status === 'failed' &&
    (!artifact || (execution.executed_at || '') >= (artifact.created_at || ''))
      ? execution
      : null;

  const handleRun = async () => {
    setBusy('run');
    setError(null);
    try {
      await marketingOpsService.createExecution({
        campaign_id: campaign.id,
        template_id: lane.templateId,
        variables_used: groundTruthOn ? { google_maps_ground_truth: groundTruthLevel } : undefined,
      });
      await onDone();
    } catch (err: any) {
      setError(err.message || `Failed to run ${lane.title}`);
    } finally {
      setBusy(null);
    }
  };

  const handleRenderPrompt = async () => {
    setBusy('render');
    setError(null);
    try {
      const text = await marketingOpsService.renderPrompt(
        lane.templateId,
        campaign.id,
        groundTruthOn ? { google_maps_ground_truth: groundTruthLevel } : undefined,
      );
      setRenderedPrompt(text);
    } catch (err: any) {
      setError(err.message || 'Failed to render prompt');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyPrompt = async () => {
    if (!renderedPrompt) return;
    try {
      await navigator.clipboard.writeText(renderedPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // textarea is selectable as fallback
    }
  };

  const handleImport = async () => {
    if (!pastedOutput.trim()) {
      setError('Paste the external LLM output before importing');
      return;
    }
    setBusy('import');
    setError(null);
    try {
      await marketingOpsService.createExternalExecution({
        campaign_id: campaign.id,
        template_id: lane.templateId,
        raw_output: pastedOutput,
        source: 'external',
      });
      setPastedOutput('');
      setRenderedPrompt('');
      await onDone();
    } catch (err: any) {
      setError(err.message || 'validation error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-gray-200 dark:border-neutral-700 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {lane.icon}
          <span className="text-sm font-medium text-gray-900 dark:text-white">{lane.title}</span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300">
            {lane.frame}
          </span>
          {artifact ? (
            <span className="text-[10px] text-gray-500 dark:text-gray-400">
              artifact · {new Date(artifact.created_at).toLocaleDateString()}
            </span>
          ) : (
            <span className="text-[10px] text-gray-400 dark:text-gray-500">deterministic floor</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/settings/admin/marketing-ops/prompts/${lane.templateId}?campaignId=${campaign.id}`}
            className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <ExternalLink className="w-3 h-3" />
            Workspace
          </Link>
          <div className="flex items-center gap-1 rounded-lg border border-gray-200 dark:border-neutral-700 p-0.5">
            <button
              onClick={() => setRunMode('ai')}
              className={`px-2 py-0.5 text-[10px] font-medium rounded-md ${
                runMode === 'ai' ? 'bg-indigo-600 text-white' : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              AI Run
            </button>
            <button
              onClick={() => setRunMode('external')}
              className={`px-2 py-0.5 text-[10px] font-medium rounded-md ${
                runMode === 'external' ? 'bg-indigo-600 text-white' : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              External
            </button>
          </div>
        </div>
      </div>

      {artifact ? (
        <ArtifactPreview lane={lane} auditData={artifact.audit_data} />
      ) : (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{lane.floorCopy}</p>
      )}

      {(lane.platform === 'announce_draft' || lane.platform === 'website_pitch_draft') && (
        <p className="text-[10px] text-gray-400 dark:text-gray-500">
          Business-facing copy — the prompt sees the bronze lane only, so no competitive-weakness
          framing reaches the email the owner reads.
        </p>
      )}

      <GroundTruthKnob
        campaignId={campaign.id}
        enabled={groundTruthOn}
        level={groundTruthLevel}
        onChange={({ enabled, level }) => { setGroundTruthOn(enabled); setGroundTruthLevel(level); }}
        tone="indigo"
      />

      {runMode === 'ai' ? (
        <button
          onClick={handleRun}
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-sm"
        >
          {busy === 'run' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          {artifact ? `Re-run ${lane.title.toLowerCase()}` : `Run ${lane.title.toLowerCase()}`}
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              onClick={handleRenderPrompt}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-white dark:bg-neutral-800 border border-indigo-300 dark:border-indigo-800/60 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-md disabled:opacity-50"
            >
              {busy === 'render' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScrollText className="w-3.5 h-3.5" />}
              Render Prompt
            </button>
            {renderedPrompt && (
              <button
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/30 rounded-md"
              >
                <Copy className="w-3 h-3" />
                {copied ? 'Copied!' : 'Copy prompt'}
              </button>
            )}
          </div>
          {renderedPrompt && (
            <textarea
              readOnly
              value={renderedPrompt}
              rows={6}
              className="w-full rounded-lg border border-gray-200 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900 p-3 text-[11px] font-mono text-gray-700 dark:text-gray-300"
            />
          )}
          <textarea
            value={pastedOutput}
            onChange={(e) => setPastedOutput(e.target.value)}
            placeholder={`Paste the external LLM JSON output here (must contain a "${lane.schemaName}" object)...`}
            rows={4}
            className="w-full rounded-lg border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3 text-[11px] font-mono text-gray-700 dark:text-gray-300"
          />
          <button
            onClick={handleImport}
            disabled={busy !== null || !pastedOutput.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-sm"
          >
            {busy === 'import' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ClipboardPaste className="w-3.5 h-3.5" />}
            Import result
          </button>
        </div>
      )}

      {failedExec?.error_message && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Last run failed: {failedExec.error_message}
        </p>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

/** Compact artifact preview — the same audit_data the composer reads. */
function ArtifactPreview({ lane, auditData }: { lane: LaneDef; auditData: any }) {
  const d = auditData ?? {};

  if (lane.platform === 'call_script') {
    const stages = (d.stages ?? {}) as Record<string, { line?: string; basis?: string } | null>;
    const entries = Object.entries(stages).filter(([, v]) => v && typeof v === 'object' && v.line);
    if (entries.length === 0) return <p className="text-[11px] text-gray-500">Artifact landed without stages.</p>;
    return (
      <details className="text-[11px] text-gray-600 dark:text-gray-300">
        <summary className="cursor-pointer text-indigo-600 dark:text-indigo-400">
          {d.script_kind === 'seed' ? 'Seed' : 'Campaign'} script — {entries.length} stages
        </summary>
        <ul className="mt-1 space-y-1 pl-3 border-l border-gray-200 dark:border-neutral-700">
          {entries.map(([key, stage]) => (
            <li key={key}>
              <span className="font-medium text-gray-800 dark:text-gray-200">{key.replace(/_/g, ' ')}:</span>{' '}
              {stage!.line}
            </li>
          ))}
        </ul>
      </details>
    );
  }

  if (lane.platform === 'outreach_hooks') {
    const suggestions = Array.isArray(d.suggestions) ? d.suggestions : [];
    if (suggestions.length === 0) return <p className="text-[11px] text-gray-500">Artifact landed without suggestions.</p>;
    return (
      <ul className="space-y-1">
        {suggestions.slice(0, 4).map((s: any, i: number) => (
          <li key={i} className="text-[11px] text-gray-600 dark:text-gray-300">
            <span className="inline-block px-1 py-0.5 mr-1 rounded bg-gray-100 dark:bg-neutral-700 text-[9px] font-medium text-gray-600 dark:text-gray-300">
              {s.angle ?? 'hook'}
            </span>
            <span className="font-medium text-gray-800 dark:text-gray-200">{s.label}:</span>{' '}
            {typeof s.body === 'string' && s.body.length > 140 ? `${s.body.slice(0, 140)}…` : s.body}
          </li>
        ))}
        {suggestions.length > 4 && (
          <li className="text-[10px] text-gray-400">+{suggestions.length - 4} more</li>
        )}
      </ul>
    );
  }

  // announce_draft / website_pitch_draft — same {subject, body,
  // provenance_refs[]} shape.
  const body = typeof d.body === 'string' ? d.body : '';
  return (
    <div className="text-[11px] text-gray-600 dark:text-gray-300 space-y-0.5">
      <p>
        <span className="font-medium text-gray-800 dark:text-gray-200">Subject:</span> {d.subject}
      </p>
      <p className="line-clamp-3 whitespace-pre-wrap">{body}</p>
      {Array.isArray(d.provenance_refs) && d.provenance_refs.length > 0 && (
        <p className="text-[10px] text-gray-400">
          {d.provenance_refs.length} provenance ref{d.provenance_refs.length === 1 ? '' : 's'} (bronze lane)
        </p>
      )}
    </div>
  );
}
