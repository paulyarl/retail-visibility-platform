'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Mail, Loader2, Send } from 'lucide-react';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';

/**
 * SuggestionReplyEmailModal — the compose surface behind the Owner Requests
 * panel's "Reply — send claim link" action. The reply used to fire a
 * server-composed email the moment the button was clicked; the button now
 * opens this modal so the operator reviews the draft (same seed/link
 * resolution as the send), edits subject/body, drops in fragments, and can
 * fire a [TEST] copy to themselves before the live send. Live-send
 * bookkeeping (link stamp, 'duplicate' verdict, invite marker, outreach
 * touch) happens server-side exactly as the one-shot send did.
 */

export interface SuggestionReplyTarget {
  suggestionId: string;
  /** The seed this panel is mounted on — the draft resolves against it. */
  seedId?: string;
  businessName?: string | null;
  city?: string | null;
  state?: string | null;
  submitterEmail?: string | null;
}

interface SuggestionReplyEmailModalProps {
  target: SuggestionReplyTarget;
  onClose: () => void;
  onSent: (to: string) => void | Promise<void>;
}

const REPLY_ERROR_LABELS: Record<string, string> = {
  no_consenting_email: 'No consenting email on file for this submitter.',
  seed_claimed: 'This seed is already claimed.',
  seed_not_live: 'The seed is not live yet — publish it before replying.',
  no_matching_seed: 'No live seed matches this suggestion.',
  suggestion_not_found: 'This suggestion no longer exists.',
  seed_not_found: 'The linked seed no longer exists.',
  send_failed: 'The email send failed.',
};

function replyErrorMessage(code: string | undefined): string {
  return REPLY_ERROR_LABELS[code || ''] || code || 'Reply failed.';
}

export default function SuggestionReplyEmailModal({
  target,
  onClose,
  onSent,
}: SuggestionReplyEmailModalProps) {
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testSentMessage, setTestSentMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<'live' | 'test'>('live');
  const [liveTo, setLiveTo] = useState(target.submitterEmail || '');
  const [testTo, setTestTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [fragments, setFragments] = useState<Array<{ key: string; label: string; text: string }>>([]);
  const [resolvedSeedId, setResolvedSeedId] = useState<string | undefined>(target.seedId);
  const [links, setLinks] = useState<{ claimUrl: string | null; reportUrl: string | null; listingUrl: string | null }>({
    claimUrl: null,
    reportUrl: null,
    listingUrl: null,
  });
  const [display, setDisplay] = useState({
    businessName: target.businessName ?? null,
    city: target.city ?? null,
    state: target.state ?? null,
  });
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  // Insert a fragment at the textarea cursor (Composer "collect" pattern) —
  // newline-separated so a mid-paragraph insert doesn't glue words together.
  const insertFragment = (text: string) => {
    const ta = bodyRef.current;
    const start = ta?.selectionStart ?? body.length;
    const end = ta?.selectionEnd ?? start;
    const before = body.slice(0, start);
    const after = body.slice(end);
    const sep1 = before && !before.endsWith('\n') ? '\n' : '';
    const sep2 = after && !after.startsWith('\n') ? '\n' : '';
    setBody(`${before}${sep1}${text}${sep2}${after}`);
    requestAnimationFrame(() => {
      if (!ta) return;
      const pos = before.length + sep1.length + text.length;
      ta.focus();
      ta.setSelectionRange(pos, pos);
    });
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    directoryPresenceAdminService
      .getSuggestionReplyDraft(target.suggestionId, target.seedId)
      .then((draft) => {
        if (!active) return;
        setLiveTo(draft.to || target.submitterEmail || '');
        setSubject(draft.subject || '');
        setBody(draft.body || '');
        setFragments(Array.isArray(draft.fragments) ? draft.fragments : []);
        setResolvedSeedId(draft.seedId || target.seedId);
        setLinks({
          claimUrl: draft.claimUrl ?? null,
          reportUrl: draft.reportUrl ?? null,
          listingUrl: draft.listingUrl ?? null,
        });
        setDisplay({
          businessName: draft.businessName || target.businessName || null,
          city: draft.city ?? target.city ?? null,
          state: draft.state ?? target.state ?? null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(replyErrorMessage(err instanceof Error ? err.message : undefined));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [target.suggestionId, target.seedId]);

  const activeTo = mode === 'test' ? testTo : liveTo;
  const setActiveTo = (val: string) => {
    if (mode === 'test') {
      setTestTo(val);
    } else {
      setLiveTo(val);
    }
  };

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
      const isTest = mode === 'test';
      const res = await directoryPresenceAdminService.respondToSuggestion(target.suggestionId, {
        seedId: resolvedSeedId,
        to: activeTo.trim(),
        subject: subject.trim(),
        body: body.trim(),
        test: isTest,
      });
      if (!res.success) {
        setError(replyErrorMessage(res.error));
        return;
      }
      if (isTest) {
        setTestSentMessage(
          `Test email sent to ${activeTo.trim()}. The suggestion stays open until you send live.`,
        );
      } else {
        await onSent(res.emailedTo || activeTo.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reply');
    } finally {
      setSending(false);
    }
  };

  const locationLine = [display.city, display.state].filter(Boolean).join(', ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-4xl rounded-xl border border-gray-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-violet-600" />
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                Reply to suggestion — {display.businessName || 'Untitled business'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {locationLine || 'Public suggestion'}
                {target.submitterEmail ? ` · submitted by ${target.submitterEmail}` : ''}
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
          {(links.listingUrl || links.claimUrl || links.reportUrl) && (
            <div className="flex flex-wrap gap-3 rounded-lg bg-gray-50 px-3 py-2 text-xs dark:bg-neutral-800">
              {links.listingUrl && (
                <a
                  href={links.listingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  Listing: {links.listingUrl}
                </a>
              )}
              {links.claimUrl && (
                <a
                  href={links.claimUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  Claim: {links.claimUrl}
                </a>
              )}
              {links.reportUrl && (
                <a
                  href={links.reportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  Report: {links.reportUrl}
                </a>
              )}
            </div>
          )}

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

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Resolving the listing and drafting the reply…
            </div>
          ) : (
            <div className="flex gap-4">
            <div className="min-w-0 flex-1 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800">
                <div className="inline-flex rounded-lg bg-gray-200 p-0.5 text-xs font-medium dark:bg-neutral-700">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('live');
                      setError(null);
                    }}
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
                    onClick={() => {
                      setMode('test');
                      setError(null);
                    }}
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
                    ? 'Sends [TEST] copy without logging delivery'
                    : 'Sends the reply & resolves the suggestion'}
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  {mode === 'test' ? 'Test recipient email' : 'To'}
                </label>
                <input
                  type="email"
                  value={activeTo}
                  onChange={(e) => setActiveTo(e.target.value)}
                  placeholder={mode === 'test' ? 'you@visibleshelf.com' : 'submitter@example.com'}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-violet-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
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
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-violet-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Message
                </label>
                <textarea
                  ref={bodyRef}
                  rows={8}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-violet-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </div>

            {/* Fragments rail — the Composer's Collect pattern: draft-supplied
                copy blocks (listing/claim/report links, sibling
                acknowledgement, regulated covering copy, claim expiry) that
                insert into the message at the cursor. */}
            {fragments.length > 0 && (
              <aside className="w-60 shrink-0 self-start rounded-lg border border-gray-200 dark:border-neutral-700">
                <div className="border-b border-gray-100 px-3 py-2 dark:border-neutral-700">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Fragments
                  </p>
                  <p className="text-[10px] text-gray-400 dark:text-gray-500">
                    Click to insert into the message
                  </p>
                </div>
                <div className="max-h-[46vh] space-y-2 overflow-y-auto p-2">
                  {fragments.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => insertFragment(f.text)}
                      className="w-full rounded-md border border-gray-200 px-2.5 py-2 text-left transition-colors hover:border-violet-400 hover:bg-violet-50/60 dark:border-neutral-700 dark:hover:border-violet-600 dark:hover:bg-violet-950/30"
                    >
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
                        {f.label}
                      </span>
                      <span className="mt-0.5 block whitespace-pre-wrap text-[11px] leading-snug text-gray-600 line-clamp-4 dark:text-gray-300">
                        {f.text}
                      </span>
                    </button>
                  ))}
                </div>
              </aside>
            )}
            </div>
          )}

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
              disabled={loading || sending}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                mode === 'test'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-violet-600 hover:bg-violet-700'
              }`}
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sending
                ? 'Sending…'
                : mode === 'test'
                  ? 'Send test email'
                  : 'Send reply & resolve'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
