'use client';

/**
 * WebsitePitchEmailPanel — draft/preview/send for the PB-08 / A7
 * simplified-pitch email (WEBSITE_PITCH_EMAIL_SPEC.md).
 *
 * "The layouts are already built — all that's left is setup; just say yes."
 * One shared body with a per-state hook line resolved server-side from the
 * campaign's website evidence (no website / social page / hijacked / broken /
 * parked / builder subdomain), plus the line that we point the places the
 * business is already listed (Google profile, Facebook, Instagram, TikTok,
 * X) at the new site once it's live.
 *
 * Analyst-aware (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC §5.4 pattern): a
 * `website_pitch_draft` artifact audit supersedes the deterministic spec
 * copy — the panel badges which source the draft came from.
 *
 * Rendered on the Outreach Prep tab for website-gap campaigns only
 * (isWebsiteGapCampaign — PB-08 / A7); the API enforces the same gate.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Loader2, Mail, RefreshCw, Send, X } from 'lucide-react';
import marketingOpsService, {
  type Campaign,
  type CampaignDetail,
  type WebsitePitchEmailDraft,
} from '@/services/MarketingOpsService';
import CollapsiblePanel from './CollapsiblePanel';

const STATE_LABELS: Record<string, string> = {
  no_website: 'No website',
  social_page: 'Social page as website',
  hijacked: 'Hijacked domain',
  broken: 'Broken link',
  parked: 'Parked / placeholder',
  builder_subdomain: 'Builder subdomain',
  no_audit: 'No website audit',
};

interface Props {
  campaign: Campaign | CampaignDetail;
  onSent?: () => void;
}

export default function WebsitePitchEmailPanel({ campaign, onSent }: Props) {
  const [draft, setDraft] = useState<WebsitePitchEmailDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDraft(await marketingOpsService.getWebsitePitchEmailDraft(campaign.id));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to build the pitch draft');
    } finally {
      setLoading(false);
    }
  }, [campaign.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = async () => {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(`Subject: ${draft.subject}\n\n${draft.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable — the preview text is selectable
    }
  };

  return (
    <CollapsiblePanel
      icon={<Mail className="w-5 h-5 text-emerald-500" />}
      title="Website Pitch Email"
      subtitle="The simplified website offer — layouts already built, setup only, just say yes. Hook line adapts to the prospect's website state; an analyst draft artifact supersedes the spec copy."
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Building the pitch draft…
        </div>
      ) : error ? (
        <div className="space-y-2">
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      ) : draft ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
              {STATE_LABELS[draft.state] ?? draft.state}
            </span>
            <span
              className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                draft.source === 'analyst'
                  ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300'
                  : 'bg-gray-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300'
              }`}
            >
              {draft.source === 'analyst' ? 'Analyst draft' : 'Spec copy'}
            </span>
            {draft.suggestedTo && (
              <span className="text-[10px] text-gray-500 dark:text-gray-400">
                → {draft.suggestedTo}
              </span>
            )}
            {!draft.suggestedTo && (
              <span className="text-[10px] text-amber-600 dark:text-amber-400">
                no recipient on file — enter one at send
              </span>
            )}
          </div>

          <div className="rounded-lg border border-gray-200 dark:border-neutral-700 bg-gray-50 dark:bg-neutral-900 p-3 space-y-1">
            <p className="text-xs">
              <span className="font-medium text-gray-800 dark:text-gray-200">Subject:</span>{' '}
              <span className="text-gray-700 dark:text-gray-300">{draft.subject}</span>
            </p>
            <p className="text-[10px] text-gray-500 dark:text-gray-400">
              Preview text: {draft.previewText}
            </p>
            <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-gray-700 dark:text-gray-300 pt-1">
              {draft.body}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSendOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              Preview &amp; send
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-white dark:bg-neutral-800 border border-emerald-300 dark:border-emerald-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-lg"
            >
              <Copy className="w-3 h-3" />
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </div>
      ) : null}

      {sendOpen && draft && (
        <SendWebsitePitchEmailModal
          campaignId={campaign.id}
          businessName={campaign.business_name ?? null}
          draft={draft}
          onClose={() => setSendOpen(false)}
          onSent={async () => {
            setSendOpen(false);
            await onSent?.();
          }}
        />
      )}
    </CollapsiblePanel>
  );
}

// ─── Send modal ──────────────────────────────────────────────────────────

function SendWebsitePitchEmailModal({
  campaignId,
  businessName,
  draft,
  onClose,
  onSent,
}: {
  campaignId: string;
  businessName: string | null;
  draft: WebsitePitchEmailDraft;
  onClose: () => void;
  onSent: () => void | Promise<void>;
}) {
  const [mode, setMode] = useState<'live' | 'test'>('live');
  const [liveTo, setLiveTo] = useState(draft.suggestedTo ?? '');
  const [testTo, setTestTo] = useState('');
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testSentMessage, setTestSentMessage] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const activeTo = mode === 'test' ? testTo : liveTo;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTo.trim() || !subject.trim() || !body.trim()) {
      setError('Recipient email, subject, and message body are required.');
      return;
    }
    setSending(true);
    setError(null);
    setTestSentMessage(null);
    try {
      await marketingOpsService.sendWebsitePitchEmail(campaignId, {
        to: activeTo.trim(),
        subject: subject.trim(),
        body: body.trim(),
        test: mode === 'test',
      });
      if (mode === 'test') {
        setTestSentMessage(`Test email sent to ${activeTo.trim()}.`);
      } else {
        await onSent();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send the website pitch email');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-gray-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-emerald-600" />
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                Send website pitch email — {businessName || 'prospect'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {STATE_LABELS[draft.state] ?? draft.state}
                {draft.source === 'analyst' && ' · analyst draft'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-neutral-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSend} className="space-y-4 p-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          {testSentMessage && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              {testSentMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800">
            <div className="inline-flex rounded-lg bg-gray-200 p-0.5 text-xs font-medium dark:bg-neutral-700">
              <button
                type="button"
                onClick={() => { setMode('live'); setError(null); }}
                className={`rounded-md px-3 py-1 transition-colors ${
                  mode === 'live'
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'
                }`}
              >
                Live send
              </button>
              <button
                type="button"
                onClick={() => { setMode('test'); setError(null); }}
                className={`rounded-md px-3 py-1 transition-colors ${
                  mode === 'test'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'
                }`}
              >
                Test send
              </button>
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {mode === 'test'
                ? 'Sends [TEST] copy without logging outreach'
                : 'Sends to merchant & logs the contact'}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
              {mode === 'test' ? 'Test recipient email' : 'To'}
            </label>
            <input
              type="email"
              value={activeTo}
              onChange={(e) => (mode === 'test' ? setTestTo(e.target.value) : setLiveTo(e.target.value))}
              placeholder={mode === 'test' ? 'you@example.com' : 'owner@store.com'}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
              Subject
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
              Message
            </label>
            <textarea
              ref={bodyRef}
              rows={12}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-emerald-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-gray-200 pt-4 dark:border-neutral-700">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                mode === 'test'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sending ? 'Sending…' : mode === 'test' ? 'Send test email' : 'Send email & log contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
