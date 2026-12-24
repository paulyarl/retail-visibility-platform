'use client';

/**
 * AuditRunPanel — the collapsible audit home on the Audits tab.
 *
 * Same dual-execution convention as the briefing panels (AI Run via
 * POST /prompts/executions, or render → external LLM → import via
 * POST /prompts/executions/external) wrapped around the platform's existing
 * audit card, so run/read/re-run/import is one surface — the operator never
 * detours through the Prompts tab for the diagnostic foundation prompts
 * (business audit, category identification).
 *
 * `showRunControls` keeps the controls on exactly one row per platform
 * (the caller passes it for the latest audit); older audits collapse to
 * their card alone. When no audit exists yet, `children` is absent and the
 * body is just the controls + `emptyCopy` — the missing foundation is
 * visible instead of discovered via the Prompts tab.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ClipboardPaste,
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

interface Props {
  campaign: CampaignDetail;
  /** Seeded template the controls run/import (e.g. mpt-seed-seek-001). */
  templateId: string;
  /** The schema object the external output must contain — used in the
   *  paste placeholder so the operator knows what the validator wants. */
  schemaName: string;
  icon: React.ReactNode;
  title: React.ReactNode;
  titleExtra?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Render the dual-execution block (latest audit or empty-state row). */
  showRunControls: boolean;
  defaultExpanded?: boolean;
  /** created_at of the audit the card renders — a failed execution only
   *  surfaces when it's newer than the artifact it failed to produce. */
  latestArtifactAt?: string;
  /** The platform's existing audit card; absent on the empty-state row. */
  children?: React.ReactNode;
  emptyCopy?: string;
  onRefresh?: () => void;
}

export default function AuditRunPanel({
  campaign,
  templateId,
  schemaName,
  icon,
  title,
  titleExtra,
  subtitle,
  showRunControls,
  defaultExpanded = false,
  latestArtifactAt,
  children,
  emptyCopy,
  onRefresh,
}: Props) {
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
  const [expanded, setExpanded] = useState(defaultExpanded);

  const loadLatest = useCallback(async () => {
    if (!showRunControls) return;
    try {
      const execs = await marketingOpsService.listExecutions({ campaignId: campaign.id });
      const latest = execs
        .filter((e) => e.template_id === templateId)
        .sort((a, b) => (b.executed_at || '').localeCompare(a.executed_at || ''))[0];
      setExecution(latest ?? null);
    } catch {
      setExecution(null);
    }
  }, [campaign.id, templateId, showRunControls]);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  // Opening the external lane must reveal the render/paste form.
  const switchMode = (mode: 'ai' | 'external') => {
    setRunMode(mode);
    if (mode === 'external') setExpanded(true);
  };

  const handleRun = async () => {
    setBusy('run');
    setError(null);
    try {
      await marketingOpsService.createExecution({
        campaign_id: campaign.id,
        template_id: templateId,
        variables_used: groundTruthOn ? { google_maps_ground_truth: groundTruthLevel } : undefined,
      });
      await loadLatest();
      onRefresh?.();
    } catch (err: any) {
      setError(err.message || 'Failed to run prompt');
    } finally {
      setBusy(null);
    }
  };

  const handleRenderPrompt = async () => {
    setBusy('render');
    setError(null);
    try {
      const text = await marketingOpsService.renderPrompt(
        templateId,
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
    setImportErrors(null);
    try {
      await marketingOpsService.createExternalExecution({
        campaign_id: campaign.id,
        template_id: templateId,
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

  // A failed run surfaces only when newer than the artifact it failed to
  // produce — otherwise a stale failure would complain forever after a
  // successful rerun landed its audit.
  const failedExec =
    execution && execution.status === 'failed' &&
    (!latestArtifactAt || (execution.executed_at || '') >= latestArtifactAt)
      ? execution
      : null;

  return (
    <CollapsiblePanel
      icon={icon}
      title={title}
      titleExtra={titleExtra}
      subtitle={subtitle}
      expanded={expanded}
      onExpandedChange={setExpanded}
      headerRight={
        showRunControls ? (
          <div className="flex items-center gap-2">
            <Link
              href={`/settings/admin/marketing-ops/prompts/${templateId}?campaignId=${campaign.id}`}
              className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              Workspace
            </Link>
            <div className="flex items-center gap-1 rounded-lg border border-gray-200 dark:border-neutral-700 p-0.5">
              <button
                onClick={() => switchMode('ai')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                  runMode === 'ai' ? 'bg-indigo-600 text-white' : 'text-gray-600 dark:text-gray-300'
                }`}
              >
                AI Run
              </button>
              <button
                onClick={() => switchMode('external')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                  runMode === 'external' ? 'bg-indigo-600 text-white' : 'text-gray-600 dark:text-gray-300'
                }`}
              >
                External
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {showRunControls && (
          <>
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
                {children ? 'Re-run audit' : 'Run audit'}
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
                  placeholder={`Paste the external LLM JSON output here (must contain a "${schemaName}" object)...`}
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
          </>
        )}

        {children ?? (
          <p className="text-[11px] text-gray-500 dark:text-gray-400">{emptyCopy}</p>
        )}
      </div>
    </CollapsiblePanel>
  );
}
