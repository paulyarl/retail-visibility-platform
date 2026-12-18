'use client';

/**
 * ProspectComposerDrawer — Collect → Combine → Channel → Dispatch
 * (docs/LocalBiz/PROSPECT_COMMUNICATIONS_HUB_SPEC.md §3.3).
 *
 * Right-side drawer opened from the prospect header, a draft's Edit action,
 * or ?compose=1. Fragments are references to existing artifacts — the
 * composer copies text into an editable block list and never re-runs a
 * prompt. Campaign-scoped prospects save a pending draft on the primary
 * campaign; seed-only prospects are copy-only in P1.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Check, Copy, Download, GripVertical, Loader2, Plus, X, ArrowUp, ArrowDown, Trash2, Send, Save,
} from 'lucide-react';
import marketingOpsService, {
  type CommsFragment,
  type CommsFragmentKind,
  type ComposeBlock,
  type ComposerChannel,
  type ProspectChannels,
  type ProspectCommunicationEvent,
} from '@/services/MarketingOpsService';

const KIND_LABELS: Record<CommsFragmentKind, string> = {
  opener: 'Openers & follow-ups',
  pitch: 'Pitches',
  pitch_part: 'Pitch parts',
  call_script_stage: 'Call script stages',
  manual_script: 'Manual plays',
  anchor: 'Anchors',
  problem_pair: 'Problem pairs',
  benefit: 'Benefits',
  hook: 'Hooks',
  announce_draft: 'Announce draft',
  cascade_step: 'Cascade steps',
  link: 'Links',
  qr_artifact: 'QR kits',
};

// Picker flow, message → supplementary: the copy the recipient reads first
// (lead line, full message, scripts, follow-ups), then supporting evidence and
// alternate angles, then the attachable artifacts (links, QR kits).
const KIND_ORDER: CommsFragmentKind[] = [
  'opener', 'pitch', 'pitch_part', 'announce_draft', 'call_script_stage',
  'manual_script', 'cascade_step', 'hook',
  'problem_pair', 'benefit', 'anchor',
  'link', 'qr_artifact',
];

// Lazy per-kind loading (§3.3) — the call-script assemblers, hook ranking
// and announce draft are the expensive reads; they load on demand.
const CHEAP_KINDS: CommsFragmentKind[] = [
  'opener', 'pitch', 'pitch_part', 'manual_script', 'anchor',
  'problem_pair', 'benefit', 'link', 'qr_artifact', 'cascade_step',
];
const EXPENSIVE_KINDS: CommsFragmentKind[] = ['call_script_stage', 'hook', 'announce_draft'];

interface ChannelOption {
  value: ComposerChannel;
  label: string;
  available: boolean;
  reason?: string;
}

function channelOptions(channels: ProspectChannels | null): ChannelOption[] {
  return [
    // Email stays selectable even without an email on file — the announce
    // modal's Test send pattern works with any test recipient, and live send
    // surfaces the missing destination.
    { value: 'email', label: 'Email', available: true },
    { value: 'phone', label: 'Phone call', available: !!channels?.phone, reason: 'No phone on file' },
    { value: 'sms', label: 'SMS / text', available: !!channels?.phone, reason: 'No phone on file' },
    { value: 'whatsapp', label: 'WhatsApp', available: !!channels?.whatsapp, reason: 'No WhatsApp number' },
    { value: 'website', label: 'Website form', available: !!channels?.website, reason: 'No website on file' },
    { value: 'social', label: 'Social DM', available: (channels?.socials?.length ?? 0) > 0, reason: 'No social profile' },
    { value: 'in_person', label: 'In person', available: true },
    { value: 'mail', label: 'Mail', available: true },
    { value: 'other', label: 'Other', available: true },
  ];
}

function parseDraftBody(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const b = parsed.body ?? parsed.responseDraft ?? '';
      return typeof b === 'string' ? b : '';
    }
  } catch {
    // plaintext
  }
  return raw;
}

interface Props {
  prospectId: string;
  campaignId: string | null;
  /** Every campaign folded into the prospect timeline — drives the
   *  sibling-aware fragment filter (§3.3/P4). */
  campaigns?: Array<{ id: string; title: string | null; stage: string | null }>;
  draft?: ProspectCommunicationEvent | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const BLOCK_KIND_LABELS: Record<string, string> = {
  ...KIND_LABELS,
  multi_issue_summary: 'Issue summary',
};

export default function ProspectComposerDrawer({
  prospectId,
  campaignId,
  campaigns = [],
  draft,
  onClose,
  onSaved,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fragments, setFragments] = useState<CommsFragment[]>([]);
  const [channels, setChannels] = useState<ProspectChannels | null>(null);
  const [blocks, setBlocks] = useState<ComposeBlock[]>([]);
  const [channel, setChannel] = useState<ComposerChannel>('email');
  const [subject, setSubject] = useState('');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendMode, setSendMode] = useState<'live' | 'test'>('live');
  const [testTo, setTestTo] = useState('');
  const [testSentMessage, setTestSentMessage] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(draft?.id ?? null);
  const [campaignFilter, setCampaignFilter] = useState<string>('all');
  const [expensiveLoaded, setExpensiveLoaded] = useState(false);
  const [loadingExpensive, setLoadingExpensive] = useState(false);

  const campaignTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of campaigns) map.set(c.id, c.title || c.id);
    return map;
  }, [campaigns]);

  const visibleFragments = useMemo(() => {
    if (campaignFilter === 'all') return fragments;
    return fragments.filter((f) => f.campaign_id === campaignFilter || f.campaign_id == null);
  }, [fragments, campaignFilter]);

  const loadFragments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await marketingOpsService.getProspectFragments(prospectId, CHEAP_KINDS);
      setFragments(res.fragments);
      setChannels(res.channels);
    } catch (err: any) {
      setError(err.message || 'Failed to load fragments');
    } finally {
      setLoading(false);
    }
  }, [prospectId]);

  const loadExpensiveFragments = useCallback(async () => {
    setLoadingExpensive(true);
    setError(null);
    try {
      const res = await marketingOpsService.getProspectFragments(prospectId, EXPENSIVE_KINDS);
      setFragments((prev) => {
        const seen = new Set(prev.map((f) => `${f.kind}:${f.ref}`));
        const merged = [...prev];
        for (const f of res.fragments) {
          const key = `${f.kind}:${f.ref}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(f);
          }
        }
        return merged;
      });
      setExpensiveLoaded(true);
    } catch (err: any) {
      setError(err.message || 'Failed to load extra fragments');
    } finally {
      setLoadingExpensive(false);
    }
  }, [prospectId]);

  useEffect(() => {
    loadFragments();
  }, [loadFragments]);

  useEffect(() => {
    if (draft) {
      setDraftId(draft.id);
      setBlocks([{ kind: 'free_text', text: parseDraftBody(draft.message) }]);
      setSubject(draft.subject ?? '');
      setChannel((draft.channel as ComposerChannel) || 'email');
    } else {
      setDraftId(null);
    }
  }, [draft]);

  const grouped = useMemo(() => {
    const map = new Map<CommsFragmentKind, CommsFragment[]>();
    for (const f of visibleFragments) {
      const list = map.get(f.kind) ?? [];
      list.push(f);
      map.set(f.kind, list);
    }
    return KIND_ORDER
      .map((kind) => ({ kind, items: map.get(kind) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [visibleFragments]);

  // P4 "Summarize issues" (§7.1 template realization) — one bullet per
  // sibling's top-ranked problem pair (first entry per campaign, primary
  // campaign first; falls back to the sibling's anchor thesis).
  const summarizeIssues = () => {
    const order: string[] = [];
    if (campaignId) order.push(campaignId);
    for (const c of campaigns) if (!order.includes(c.id)) order.push(c.id);
    const seen = new Set<string>();
    const bullets: string[] = [];
    const pick = (f: CommsFragment): string => {
      const problem = typeof f.meta?.problem === 'string' ? f.meta.problem : '';
      return problem || f.title.replace(/^Problem pair · /, '');
    };
    for (const cid of order) {
      const frag = fragments.find((f) => f.kind === 'problem_pair' && f.campaign_id === cid)
        ?? fragments.find((f) => f.kind === 'anchor' && f.campaign_id === cid);
      if (!frag) continue;
      seen.add(cid);
      bullets.push(frag.kind === 'problem_pair' ? pick(frag) : frag.text);
    }
    for (const f of fragments) {
      if (f.kind !== 'problem_pair' && f.kind !== 'anchor') continue;
      const key = f.campaign_id ?? '__seed__';
      if (seen.has(key)) continue;
      seen.add(key);
      bullets.push(f.kind === 'problem_pair' ? pick(f) : f.text);
    }
    if (!bullets.length) {
      setError('No problem pairs or anchors available to summarize.');
      return;
    }
    const text = bullets.map((b) => `• ${b}`).join('\n');
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.kind === 'multi_issue_summary');
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], text };
        return next;
      }
      return [...prev, { kind: 'multi_issue_summary', text }];
    });
  };

  // Dedupe hint (not enforcement) — flags blocks that repeat the same text or
  // a problem pair's problem statement.
  const duplicateHints = useMemo(() => {
    const hints: string[] = [];
    const normalized = blocks.map((b) => b.text.trim().toLowerCase());
    for (let i = 0; i < normalized.length; i++) {
      for (let j = i + 1; j < normalized.length; j++) {
        const a = normalized[i];
        const b = normalized[j];
        if (a.length < 20 || b.length < 20) continue;
        if (a.includes(b) || b.includes(a)) {
          hints.push(`Blocks ${i + 1} and ${j + 1} repeat the same text.`);
        }
      }
    }
    for (const b of blocks) {
      if (b.kind !== 'problem_pair' && b.kind !== 'anchor') continue;
      const frag = fragments.find((f) => f.ref === b.ref);
      const problem = typeof frag?.meta?.problem === 'string' ? frag.meta.problem.trim().toLowerCase() : '';
      if (problem.length < 12) continue;
      for (const other of blocks) {
        if (other === b) continue;
        if (['opener', 'pitch', 'hook'].includes(other.kind) && other.text.toLowerCase().includes(problem)) {
          hints.push(`The ${other.kind} block appears to cite the same fact as the problem pair.`);
        }
      }
    }
    return [...new Set(hints)];
  }, [blocks, fragments]);

  const options = useMemo(() => channelOptions(channels), [channels]);

  const insertBlock = (kind: string, ref: string | undefined, text: string) => {
    if (!text.trim()) return;
    setBlocks((prev) => [...prev, { kind, ref, text }]);
  };

  const updateBlock = (idx: number, text: string) => {
    setBlocks((prev) => prev.map((b, i) => (i === idx ? { ...b, text } : b)));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    setBlocks((prev) => {
      const next = [...prev];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };

  const removeBlock = (idx: number) => {
    setBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const copyText = async (ref: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRef(ref);
      setTimeout(() => setCopiedRef((r) => (r === ref ? null : r)), 1500);
    } catch {
      // clipboard unavailable — no-op
    }
  };

  const cleanBlocks = () =>
    blocks
      .map((b) => ({ ...b, text: b.text.trim() }))
      .filter((b) => b.text.length > 0);

  const saveDraft = async (): Promise<string | null> => {
    const clean = cleanBlocks();
    if (!clean.length) {
      setError('Add at least one block before saving.');
      return null;
    }
    if (draftId) {
      await marketingOpsService.updateComposedMessage(prospectId, draftId, {
        blocks: clean,
        channel,
        subject: channel === 'email' ? subject : null,
      });
      return draftId;
    }
    const created = await marketingOpsService.composeProspectMessage(prospectId, {
      blocks: clean,
      channel,
      subject: channel === 'email' ? subject : undefined,
    });
    setDraftId(created.id);
    return created.id;
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveDraft();
      onSaved('Draft saved.');
    } catch (err: any) {
      setError(err.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndSend = async () => {
    setSending(true);
    setError(null);
    try {
      const id = await saveDraft();
      if (!id) return;
      const result = await marketingOpsService.sendComposedMessage(prospectId, id);
      if (!result.success) {
        setError(result.error || 'Send failed');
        return;
      }
      onSaved('Message marked sent.');
    } catch (err: any) {
      setError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleTestSend = async () => {
    const clean = cleanBlocks();
    if (!clean.length) {
      setError('Add at least one block before sending a test.');
      return;
    }
    if (!testTo.trim()) {
      setError('Test recipient email is required.');
      return;
    }
    setSending(true);
    setError(null);
    setTestSentMessage(null);
    try {
      const res = await marketingOpsService.testProspectMessage(prospectId, {
        blocks: clean,
        subject: subject.trim() || undefined,
        to: testTo.trim(),
      });
      if (!res.sent) {
        setError(res.error || 'Test send failed');
        return;
      }
      setTestSentMessage(
        `Test email sent to ${testTo.trim()}. Nothing was logged — send live when ready.`,
      );
    } catch (err: any) {
      setError(err.message || 'Failed to send test email');
    } finally {
      setSending(false);
    }
  };

  const handleSeedSendNow = async () => {
    const clean = cleanBlocks();
    if (!clean.length) {
      setError('Add at least one block before sending.');
      return;
    }
    if (channel !== 'email') {
      setError('Seed-only prospects can send email; other channels are copy-only.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await marketingOpsService.sendProspectMessageNow(prospectId, {
        blocks: clean,
        channel,
        subject: channel === 'email' ? subject : undefined,
      });
      onSaved('Email sent.');
    } catch (err: any) {
      setError(err.message || 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  const canDraft = !!campaignId;
  const seedEmailReady = !canDraft && channel === 'email' && !!channels?.email;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white shadow-xl dark:bg-neutral-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3 dark:border-neutral-700">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              {draftId ? 'Edit draft' : 'Compose message'}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Collect fragments → combine → pick a channel → save or send.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <span className="flex-1">{error}</span>
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center py-8 text-gray-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          )}

          {/* Combined blocks */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Composed message
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={summarizeIssues}
                  className="inline-flex items-center gap-1 rounded-md border border-violet-300 px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:text-violet-300 dark:hover:bg-violet-900/20"
                  title="Insert one bullet per sibling's top-ranked problem pair"
                >
                  Summarize issues
                </button>
                <button
                  type="button"
                  onClick={() => setBlocks((prev) => [...prev, { kind: 'free_text', text: '' }])}
                  className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-800"
                >
                  <Plus className="h-3 w-3" /> Free-text block
                </button>
              </div>
            </div>
            {duplicateHints.length > 0 && (
              <div className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                {duplicateHints.map((h, i) => (
                  <div key={i}>Same fact? {h}</div>
                ))}
              </div>
            )}
            {blocks.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-300 px-3 py-4 text-center text-xs text-gray-500 dark:border-neutral-700 dark:text-gray-400">
                Insert fragments from below, or add a free-text block.
              </p>
            ) : (
              <div className="space-y-2">
                {blocks.map((b, i) => (
                  <div key={i} className="rounded-lg border border-gray-200 dark:border-neutral-700">
                    <div className="flex items-center justify-between border-b border-gray-100 px-2 py-1 text-[10px] text-gray-500 dark:border-neutral-800 dark:text-gray-400">
                      <span className="inline-flex items-center gap-1">
                        <GripVertical className="h-3 w-3" />
                        {BLOCK_KIND_LABELS[b.kind] ?? KIND_LABELS[b.kind as CommsFragmentKind] ?? b.kind}
                        {b.ref && <span className="ml-1 font-mono text-[9px] opacity-60">{b.ref}</span>}
                      </span>
                      <span className="flex items-center gap-1">
                        <button type="button" onClick={() => moveBlock(i, -1)} disabled={i === 0} className="rounded p-0.5 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-neutral-800" title="Move up">
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button type="button" onClick={() => moveBlock(i, 1)} disabled={i === blocks.length - 1} className="rounded p-0.5 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-neutral-800" title="Move down">
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button type="button" onClick={() => removeBlock(i)} className="rounded p-0.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20" title="Remove">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    </div>
                    <textarea
                      value={b.text}
                      onChange={(e) => updateBlock(i, e.target.value)}
                      rows={Math.min(10, Math.max(2, Math.ceil(b.text.length / 90)))}
                      className="w-full resize-y rounded-b-lg bg-transparent px-3 py-2 text-xs text-gray-800 focus:outline-none dark:text-gray-200"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Fragment picker */}
          {!loading && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Fragments
                </h3>
                {campaigns.length > 1 && (
                  <select
                    value={campaignFilter}
                    onChange={(e) => setCampaignFilter(e.target.value)}
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] text-gray-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-200"
                    title="Filter fragments by sibling campaign"
                  >
                    <option value="all">All campaigns ({campaigns.length})</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title || c.id}{c.id === campaignId ? ' (primary)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {grouped.length === 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400">No fragments available for this prospect.</p>
              )}
              {grouped.map(({ kind, items }) => (
                <div key={kind}>
                  <div className="mb-1 text-[11px] font-semibold text-gray-600 dark:text-gray-300">
                    {KIND_LABELS[kind]} <span className="font-normal text-gray-400">({items.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {items.map((f) => (
                      <div key={f.ref} className="rounded-lg border border-gray-200 p-2 dark:border-neutral-700">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-gray-800 dark:text-gray-200">
                              {f.title}
                              {campaigns.length > 1 && f.campaign_id && (
                                <span className="ml-1.5 rounded bg-gray-100 px-1 py-0.5 text-[9px] font-normal text-gray-500 dark:bg-neutral-700 dark:text-gray-400">
                                  {campaignTitleById.get(f.campaign_id) ?? f.campaign_id}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-[11px] text-gray-500 dark:text-gray-400">{f.text}</div>
                          </div>
                          <div className="flex flex-shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => copyText(f.ref, f.text)}
                              className="rounded border border-gray-300 p-1 text-gray-500 hover:bg-gray-50 dark:border-neutral-600 dark:hover:bg-neutral-800"
                              title="Copy"
                            >
                              {copiedRef === f.ref ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => insertBlock(f.kind, f.ref, f.text)}
                              className="rounded bg-violet-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-violet-700"
                            >
                              Insert
                            </button>
                          </div>
                        </div>
                        {f.options && f.options.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {f.options.map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => insertBlock(f.kind, f.ref, opt.text)}
                                className="rounded border border-gray-300 px-2 py-0.5 text-[10px] text-gray-600 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-800"
                                title={opt.text}
                              >
                                + {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                        {f.variants && f.variants.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {f.variants.map((v) => (
                              <span key={`${v.channel}-${v.url ?? ''}`} className="inline-flex items-center gap-1 rounded border border-gray-300 px-1.5 py-0.5 text-[10px] dark:border-neutral-600">
                                <button
                                  type="button"
                                  onClick={() => insertBlock(f.kind, f.ref, v.url ?? '')}
                                  className="text-gray-600 hover:text-violet-700 dark:text-gray-300"
                                  title={v.url}
                                >
                                  {v.channel}
                                </button>
                                {v.download_url && (
                                  <a
                                    href={v.download_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-gray-400 hover:text-violet-700"
                                    title="Download artifact"
                                  >
                                    <Download className="h-3 w-3" />
                                  </a>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {!expensiveLoaded && (
                <button
                  type="button"
                  onClick={loadExpensiveFragments}
                  disabled={loadingExpensive}
                  className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-800"
                >
                  {loadingExpensive ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  Load call-script stages, hooks &amp; announce draft
                </button>
              )}
            </section>
          )}
        </div>

        {/* Footer — channel + subject + actions */}
        <div className="space-y-3 border-t border-gray-200 px-5 py-3 dark:border-neutral-700">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-300" htmlFor="composer-channel">
              Channel
            </label>
            <select
              id="composer-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as ComposerChannel)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            >
              {options.map((o) => (
                <option key={o.value} value={o.value} disabled={!o.available}>
                  {o.label}{o.available ? '' : ` — ${o.reason}`}
                </option>
              ))}
            </select>
            {channels?.source === 'snapshot' && (
              <span className="text-[10px] text-gray-400">targets from prospect snapshot</span>
            )}
          </div>
          {channel === 'email' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800">
              <div className="inline-flex rounded-lg bg-gray-200 p-0.5 text-xs font-medium dark:bg-neutral-700">
                <button
                  type="button"
                  onClick={() => {
                    setSendMode('live');
                    setError(null);
                  }}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    sendMode === 'live'
                      ? 'bg-white text-gray-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                      : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'
                  }`}
                >
                  Live send
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSendMode('test');
                    setError(null);
                    setTestSentMessage(null);
                  }}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    sendMode === 'test'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'
                  }`}
                >
                  Test send
                </button>
              </div>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                {sendMode === 'test'
                  ? 'Sends [TEST] copy without logging delivery'
                  : !channels?.email
                    ? 'No email on file — live send needs a destination; use Test send to verify copy'
                    : canDraft
                      ? 'Saves a pending draft; Send marks it sent on the primary campaign'
                      : 'Sends the email and logs the seed touch'}
              </span>
            </div>
          )}
          {channel === 'email' && sendMode === 'test' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                Test recipient email
              </label>
              <input
                type="email"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder="you@visibleshelf.com"
                className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>
          )}
          {channel === 'email' && (
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          )}
          {testSentMessage && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              {testSentMessage}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] text-gray-500 dark:text-gray-400">
              {channel === 'email' && sendMode === 'test'
                ? 'Test send writes nothing — no draft, no touch, no rollups.'
                : !canDraft
                  ? (seedEmailReady
                    ? 'Seed-only prospect — email sends now and logs the seed touch; other channels are copy-only.'
                    : 'Seed-only prospect — copy the composed message into your channel (saving a draft needs a campaign; email send needs an email on file).')
                  : 'Sending marks the draft sent on the primary campaign (email via emailService; other channels operator-confirmed).'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-neutral-800"
              >
                Close
              </button>
              {channel === 'email' && sendMode === 'test' ? (
                <button
                  type="button"
                  onClick={handleTestSend}
                  disabled={sending}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  Send test email
                </button>
              ) : canDraft ? (
                <>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || sending}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-800"
                  >
                    {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                    Save draft
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndSend}
                    disabled={saving || sending}
                    className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                    title="Save and send"
                  >
                    {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                    Save &amp; send
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleSeedSendNow}
                  disabled={sending || !seedEmailReady}
                  className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                  title={seedEmailReady ? 'Send email now' : 'Email channel + email on file required'}
                >
                  {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  Send email
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
