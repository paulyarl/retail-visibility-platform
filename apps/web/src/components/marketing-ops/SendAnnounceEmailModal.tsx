'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Mail, Loader2, Send } from 'lucide-react';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import ProspectChannelTargets from './ProspectChannelTargets';
import { resolveProspectChannels } from '@/lib/prospect-channels';

/**
 * Minimal seed reference for the announce-email modal — every field except
 * `seedId` is optional display prefill. The draft fetch
 * (`announce-email-draft`) supplies the recipient, subject, body, links,
 * contact channels, and the delivered marker, so surfaces that aren't the
 * announce queue (seed page, campaign page, cascade page) can open the same
 * modal with just an id. A `DirectoryAnnounceQueueRow` satisfies this shape.
 */
export interface AnnounceEmailTarget {
  seedId: string;
  businessName?: string | null;
  category?: string | null;
  city?: string | null;
  state?: string | null;
  ownerEmail?: string | null;
  ownerPhone?: string | null;
  listingEmail?: string | null;
  listingPhone?: string | null;
  listingWhatsapp?: string | null;
  claimUrl?: string | null;
  placeUrl?: string | null;
  announceDeliveredAt?: string | null;
}

interface SendAnnounceEmailModalProps {
  row: AnnounceEmailTarget;
  onClose: () => void;
  onSent: (to: string) => void | Promise<void>;
}

export default function SendAnnounceEmailModal({
  row,
  onClose,
  onSent,
}: SendAnnounceEmailModalProps) {
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testSentMessage, setTestSentMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<'live' | 'test'>('live');
  const [liveTo, setLiveTo] = useState(row.ownerEmail || row.listingEmail || '');
  const [testTo, setTestTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [fragments, setFragments] = useState<Array<{ key: string; label: string; text: string }>>([]);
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
  const [claimUrl, setClaimUrl] = useState<string | null>(row.claimUrl ?? null);
  const [placeUrl, setPlaceUrl] = useState<string | null>(row.placeUrl ?? null);
  // Delivered marker + header copy — prefilled from the target, corrected by
  // the draft (which reads the touch ledger) so non-queue surfaces get real
  // announce/follow-up semantics without a queue row.
  const [deliveredAt, setDeliveredAt] = useState<string | null>(row.announceDeliveredAt ?? null);
  // True when the draft's copy came from the campaign's analyst announce_draft
  // artifact rather than the deterministic template (badge under the title).
  const [analystCopy, setAnalystCopy] = useState(false);
  const [display, setDisplay] = useState({
    businessName: row.businessName ?? null,
    category: row.category ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
  });
  const [chain, setChain] = useState<
    NonNullable<Awaited<ReturnType<typeof directoryPresenceAdminService.getAnnounceEmailDraft>>['chain']> | null
  >(null);
  const [channelsSource, setChannelsSource] = useState(() =>
    resolveProspectChannels({
      listing_whatsapp_number: row.listingWhatsapp ?? null,
      business_snapshot: {
        verified_nap: {
          phone: row.ownerPhone || row.listingPhone,
          email: row.ownerEmail || row.listingEmail,
          whatsapp: row.listingWhatsapp,
        },
      },
    }),
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    directoryPresenceAdminService
      .getAnnounceEmailDraft(row.seedId)
      .then((draft) => {
        if (!active) return;
        setLiveTo(draft.to || '');
        setSubject(draft.subject || '');
        setBody(draft.body || '');
        setFragments(Array.isArray(draft.fragments) ? draft.fragments : []);
        setClaimUrl(draft.claimUrl ?? null);
        setPlaceUrl(draft.placeUrl ?? null);
        setAnalystCopy(!!draft.analystCopy);
        setDeliveredAt(draft.announceDeliveredAt ?? row.announceDeliveredAt ?? null);
        setDisplay({
          businessName: draft.businessName || row.businessName || null,
          category: draft.category ?? row.category ?? null,
          city: draft.city ?? row.city ?? null,
          state: draft.state ?? row.state ?? null,
        });
        setChain(draft.chain ?? null);
        // The draft's `contacts` are resolved server-side with listing-first
        // precedence — keep them authoritative over the raw snapshot scrape
        // (a snapshot's `website` can be a stale crawl URL while the listing
        // carries the curated one). Snapshot still supplies socials/rungs.
        const resolved = resolveProspectChannels({
          listing_whatsapp_number: draft.contacts.whatsapp ?? null,
          business_snapshot: draft.contacts.business_snapshot ?? {
            verified_nap: {
              phone: draft.contacts.phone,
              email: draft.contacts.email,
              website: draft.contacts.website,
              whatsapp: draft.contacts.whatsapp,
            },
          },
        });
        setChannelsSource({
          ...resolved,
          phone: draft.contacts.phone ?? resolved.phone,
          email: draft.contacts.email ?? resolved.email,
          website: draft.contacts.website ?? resolved.website,
          whatsapp: draft.contacts.whatsapp ?? resolved.whatsapp,
          source:
            resolved.source === 'none' &&
            (draft.contacts.phone ||
              draft.contacts.email ||
              draft.contacts.website ||
              draft.contacts.whatsapp)
              ? 'snapshot'
              : resolved.source,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load email draft');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [row.seedId]);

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
      const isFollowUp = Boolean(deliveredAt);
      await directoryPresenceAdminService.sendAnnounceEmail(row.seedId, {
        to: activeTo.trim(),
        subject: subject.trim(),
        body: body.trim(),
        test: isTest,
        followUp: !isTest && isFollowUp,
      });
      if (isTest) {
        setTestSentMessage(
          `Test email sent to ${activeTo.trim()}. Seed remains queued until you send live.`,
        );
      } else {
        await onSent(activeTo.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send announce email');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-4xl rounded-xl border border-gray-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                {deliveredAt ? 'Send follow-up email' : 'Send announce email'} —{' '}
                {display.businessName || 'Untitled seed'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {[display.category, [display.city, display.state].filter(Boolean).join(', ')]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {analystCopy && (
                <p className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                  Analyst draft — subject &amp; body from the campaign's announce_draft artifact
                </p>
              )}
              {chain && (
                <p className="text-[10px] font-medium text-purple-600 dark:text-purple-400">
                  Chain — {chain.groupName} · {chain.memberCount} locations
                  {chain.sharedEmail ? ` · shared owner ${chain.sharedEmail}` : ''}
                </p>
              )}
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
          <ProspectChannelTargets channels={channelsSource} />

          {(claimUrl || placeUrl) && (
            <div className="flex flex-wrap gap-3 rounded-lg bg-gray-50 px-3 py-2 text-xs dark:bg-neutral-800">
              {placeUrl && (
                <a
                  href={placeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  Listing: {placeUrl}
                </a>
              )}
              {claimUrl && (
                <a
                  href={claimUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  Claim: {claimUrl}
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
              Pulling contact channels and drafting email…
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
                    : deliveredAt
                      ? 'Sends follow-up & logs outreach touch'
                      : 'Sends to merchant & marks announced'}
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
                  placeholder={mode === 'test' ? 'you@visibleshelf.com' : 'owner@store.com'}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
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
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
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
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </div>

            {/* Fragments rail — the Composer's Collect pattern: draft-supplied
                copy blocks (links, benefits, staged shelves, audit facts,
                sign-off) that insert into the message at the cursor. */}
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
                      className="w-full rounded-md border border-gray-200 px-2.5 py-2 text-left transition-colors hover:border-blue-400 hover:bg-blue-50/60 dark:border-neutral-700 dark:hover:border-blue-600 dark:hover:bg-blue-950/30"
                    >
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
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
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sending
                ? 'Sending…'
                : mode === 'test'
                  ? 'Send test email'
                  : deliveredAt
                    ? 'Send follow-up email'
                    : 'Send email & mark announced'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
