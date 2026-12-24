'use client';

/**
 * EngagementBriefPanel — the Pass-2 spine's inline home on the Overview tab.
 *
 * The engagement brief (mpt-seed-brief-001) is "the play" — hook panel,
 * ranked pains, assets, capability fits, verification gates — composed with
 * the shared prospect_origin frame (F2 dual lane: how we found them + what
 * the market looks like). Same dual-execution convention as
 * ArchetypeBriefingPanel: in-platform AI run (POST /prompts/executions) or
 * render → external LLM → import (POST /prompts/executions/external,
 * validated against the engagement_brief output schema).
 *
 * Either path lands a platform='engagement_brief' audit row — the row the
 * Audits tab renders and Prospect Communications reads verification_gates
 * from — so the latest artifact renders through EngagementBriefAuditCard
 * unchanged (same card as the Audits tab, per the WebsitePositioning
 * precedent). Self-silences on non-business scopes.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ClipboardPaste,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  Play,
  ScrollText,
} from 'lucide-react';
import marketingOpsService, {
  CampaignDetail,
  PromptExecution,
} from '@/services/MarketingOpsService';
import CollapsiblePanel from './CollapsiblePanel';
import GroundTruthKnob, { type GroundTruthLevel } from './GroundTruthKnob';
import EngagementBriefAuditCard from './EngagementBriefAuditCard';

const TEMPLATE_ID = 'mpt-seed-brief-001';
const PLATFORM = 'engagement_brief';

interface Props {
  campaign: CampaignDetail;
  onRefresh?: () => void;
}

export default function EngagementBriefPanel({ campaign, onRefresh }: Props) {
  const [runMode, setRunMode] = useState<'ai' | 'external'>('ai');
  const [execution, setExecution] = useState<PromptExecution | null>(null);
  const [renderedPrompt, setRenderedPrompt] = useState('');
  const [pastedOutput, setPastedOutput] = useState('');
  const [busy, setBusy] = useState<'run' | 'render' | 'import' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const [groundTruthOn, setGroundTruthOn] = useState(false);
  const [groundTruthLevel, setGroundTruthLevel] = useState<GroundTruthLevel>('latest');

  const artifact = (campaign.audits ?? [])
    .filter((a) => a.platform === PLATFORM && a.audit_data)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];

  const loadLatest = useCallback(async () => {
    try {
      const execs = await marketingOpsService.listExecutions({ campaignId: campaign.id });
      const latest = execs
        .filter((e) => e.template_id === TEMPLATE_ID)
        .sort((a, b) => (b.executed_at || '').localeCompare(a.executed_at || ''))[0];
      setExecution(latest ?? null);
    } catch {
      setExecution(null);
    }
  }, [campaign.id]);

  useEffect(() => {
    setExecution(null);
    void loadLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadLatest, campaign.stage]);

  if (campaign.scope !== 'business') return null;

  // Surface a failed run even when no artifact landed.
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
        template_id: TEMPLATE_ID,
        variables_used: groundTruthOn ? { google_maps_ground_truth: groundTruthLevel } : undefined,
      });
      await loadLatest();
      onRefresh?.();
    } catch (err: any) {
      setError(err.message || 'Failed to run engagement brief');
    } finally {
      setBusy(null);
    }
  };

  const handleRenderPrompt = async () => {
    setBusy('render');
    setError(null);
    try {
      const text = await marketingOpsService.renderPrompt(
        TEMPLATE_ID,
        campaign.id,
        groundTruthOn ? { google_maps_ground_truth: groundTruthLevel } : undefined,
      );
      setRenderedPrompt(text);
    } catch (err: any) {
      setError(err.message || 'Failed to render brief prompt');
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
    setImportErrors(null);
    try {
      await marketingOpsService.createExternalExecution({
        campaign_id: campaign.id,
        template_id: TEMPLATE_ID,
        raw_output: pastedOutput,
        source: 'external',
      });
      setPastedOutput('');
      setRenderedPrompt('');
      await loadLatest();
      onRefresh?.();
    } catch (err: any) {
      setImportErrors([err.message || 'validation error']);
    } finally {
      setBusy(null);
    }
  };

  return (
    <CollapsiblePanel
      icon={<Compass className="w-5 h-5 text-indigo-500" />}
      title="Engagement Brief"
      titleExtra={
        <Link
          href={`/settings/admin/marketing-ops/prompts/${TEMPLATE_ID}?campaignId=${campaign.id}`}
          className="inline-flex items-center gap-1 text-[11px] font-normal text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          <ExternalLink className="w-3 h-3" />
          Workspace
        </Link>
      }
      subtitle="The play for this prospect — hook, ranked pains, assets, capability fits, verification gates. Composed with the shared prospect-origin frame."
      headerRight={
        <div className="flex items-center gap-1 rounded-lg border border-gray-200 dark:border-neutral-700 p-0.5">
          <button
            onClick={() => setRunMode('ai')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
              runMode === 'ai'
                ? 'bg-indigo-600 text-white'
                : 'text-gray-600 dark:text-gray-300'
            }`}
          >
            AI Run
          </button>
          <button
            onClick={() => setRunMode('external')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
              runMode === 'external'
                ? 'bg-indigo-600 text-white'
                : 'text-gray-600 dark:text-gray-300'
            }`}
          >
            External
          </button>
        </div>
      }
    >
      <div className="space-y-3">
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
            {artifact ? 'Re-run brief' : 'Run brief'}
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
                rows={8}
                className="w-full rounded-lg border border-gray-200 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900 p-3 text-[11px] font-mono text-gray-700 dark:text-gray-300"
              />
            )}
            <textarea
              value={pastedOutput}
              onChange={(e) => setPastedOutput(e.target.value)}
              placeholder='Paste the external LLM JSON output here (must contain an "engagement_brief" object)...'
              rows={5}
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
            {importErrors && (
              <p className="text-xs text-red-600 dark:text-red-400">{importErrors.join('; ')}</p>
            )}
          </div>
        )}

        {failedExec?.error_message && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Last run failed: {failedExec.error_message}
          </p>
        )}
        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        {artifact ? (
          <EngagementBriefAuditCard audit={artifact} campaignId={campaign.id} />
        ) : (
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            No brief yet — run it here or import an external result; it lands as the engagement_brief
            audit the Audits tab and Prospect Communications gates read.
          </p>
        )}
      </div>
    </CollapsiblePanel>
  );
}
