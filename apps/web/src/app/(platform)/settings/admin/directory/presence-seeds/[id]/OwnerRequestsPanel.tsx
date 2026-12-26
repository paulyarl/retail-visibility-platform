'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, CheckCircle, XCircle, Flag, Eye, Loader2, Lightbulb, Mail, MailCheck } from 'lucide-react';

import directoryPresenceAdminService, {
  type SeedOwnerRequest,
  type SeedOwnerRequestTriageAction,
  type SeedOwnerSuggestion,
  type SeedPublicSuggestion,
} from '@/services/DirectoryPresenceAdminService';

interface OwnerRequestsPanelProps {
  seedId: string;
}

const INTENT_STYLES: Record<string, string> = {
  remove: 'bg-red-100 text-red-700',
  claim: 'bg-blue-100 text-blue-700',
  question: 'bg-gray-100 text-gray-600',
};

const INTENT_LABELS: Record<string, string> = {
  remove: 'Takedown',
  claim: 'Claim',
  question: 'Question',
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  actioned: 'Actioned',
  dismissed_spam: 'Dismissed — spam',
  dismissed_not_credible: 'Dismissed — not credible',
};

function formatHours(ms: number): string {
  const h = Math.floor(Math.abs(ms) / 3600_000);
  const m = Math.floor((Math.abs(ms) % 3600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

/** SLA chip — only rendered for unresolved requests carrying sla_due_at. */
function SlaBadge({ dueAt, now }: { dueAt: string; now: number }) {
  const remaining = new Date(dueAt).getTime() - now;
  if (remaining >= 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-semibold">
        <ShieldAlert className="w-3 h-3" />
        SLA active — {formatHours(remaining)} left
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-800 px-2 py-0.5 text-[10px] font-semibold">
      <ShieldAlert className="w-3 h-3" />
      SLA expired — {formatHours(remaining)} over
    </span>
  );
}

/**
 * OwnerRequestsPanel — triageable record of anonymous claim/takedown
 * requests resolved to this seed (migration 322). Each row shows the
 * asserted intent/role plus the server-computed credibility summary; a
 * takedown request carries a 48h SLA chip (active/expired). Terminal
 * verdicts resolve the linked CRM inquiry and log an outreach touch.
 */
export default function OwnerRequestsPanel({ seedId }: OwnerRequestsPanelProps) {
  const [requests, setRequests] = useState<SeedOwnerRequest[]>([]);
  const [suggestions, setSuggestions] = useState<SeedOwnerSuggestion[]>([]);
  const [publicSuggestions, setPublicSuggestions] = useState<SeedPublicSuggestion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const { requests: list, suggestions: asks, publicSuggestions: pubs } = await directoryPresenceAdminService.listOwnerRequests(seedId);
    setRequests(list);
    setSuggestions(asks);
    setPublicSuggestions(pubs);
    setLoaded(true);
  }, [seedId]);

  useEffect(() => { load(); }, [load]);

  const anyActiveSla = requests.some(
    (r) => r.sla_due_at && (r.status === 'open' || r.status === 'acknowledged'),
  );
  useEffect(() => {
    if (!anyActiveSla) return;
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, [anyActiveSla]);

  async function triage(requestId: string, action: SeedOwnerRequestTriageAction) {
    setError(null);
    setBusy(`${requestId}:${action}`);
    try {
      const ok = await directoryPresenceAdminService.triageOwnerRequest(
        seedId,
        requestId,
        action,
        notes[requestId]?.trim() || undefined,
      );
      if (!ok) setError('Triage failed — the request may already be resolved.');
      await load();
    } finally {
      setBusy(null);
    }
  }

  const unresolved = (r: SeedOwnerRequest) => r.status === 'open' || r.status === 'acknowledged';

  async function linkSuggestion(suggestionId: string) {
    setError(null);
    setBusy(`sug:${suggestionId}`);
    try {
      const ok = await directoryPresenceAdminService.linkSuggestionToSeed(suggestionId, seedId);
      if (!ok) setError('Link failed — the suggestion may already be resolved.');
      await load();
    } finally {
      setBusy(null);
    }
  }

  const [replied, setReplied] = useState<Record<string, string>>({});

  async function replyToSuggestion(suggestionId: string) {
    setError(null);
    setBusy(`sugreply:${suggestionId}`);
    try {
      const res = await directoryPresenceAdminService.respondToSuggestion(suggestionId, seedId);
      if (!res.success) {
        setError(
          res.error === 'no_consenting_email'
            ? 'No consenting email on file for this submitter.'
            : res.error === 'seed_claimed'
              ? 'This seed is already claimed.'
              : res.error === 'send_failed'
                ? 'The email send failed.'
                : res.error || 'Reply failed.',
        );
        return;
      }
      setReplied((m) => ({ ...m, [suggestionId]: res.emailedTo || 'the submitter' }));
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Owner Requests</h2>
        <p className="text-xs text-gray-500 mt-1">
          Anonymous claim / takedown requests from the listing and preview
          storefront. Credibility is a triage signal, not verification —
          action nothing automatically.
        </p>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {/* Owner-aware asks — the seed often already knows the owner, so
          the panel suggests what to proactively request; the actions live
          in the Outreach & Enrichment card. */}
      {suggestions.length > 0 && (
        <div className="rounded-lg border border-blue-100 bg-blue-50/40 p-3 space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700 flex items-center gap-1">
            <Lightbulb className="w-3 h-3" />
            Suggested owner asks
          </p>
          {suggestions.map((s) => (
            <div key={s.key} className="text-xs">
              <p className="font-medium text-gray-800">{s.title}</p>
              {s.detail && <p className="text-[11px] text-gray-500">{s.detail}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Public suggestions tied to this seed — the directory's "suggest a
          business" intake is a second inbound channel: an owner who can't
          find their listing submits it publicly. Possible matches carry
          the link gesture. */}
      {publicSuggestions.length > 0 && (
        <div className="rounded-lg border border-violet-100 bg-violet-50/40 p-3 space-y-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-700 flex items-center gap-1">
            <Flag className="w-3 h-3" />
            Public suggestions
          </p>
          {publicSuggestions.map((s) => (
            <div key={s.id} className="text-xs space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-gray-800">
                  {s.business_name}
                  {s.city ? ` — ${s.city}, ${s.state ?? ''}` : ''}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    s.link_kind === 'possible'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-violet-100 text-violet-700'
                  }`}
                >
                  {s.link_kind === 'minted'
                    ? 'Minted this listing'
                    : s.link_kind === 'linked'
                      ? 'Linked'
                      : 'Possible match'}
                </span>
                <span className="ml-auto text-[10px] text-gray-400">
                  {s.status} · {formatTime(s.created_at)}
                </span>
              </div>
              <p className="text-[11px] text-gray-500">
                {s.submitter_email || 'Anonymous submitter'}
                {s.from_owner_contact && (
                  <span className="text-violet-700 font-medium"> — the owner contact on file</span>
                )}
              </p>
              {s.submitter_comment && (
                <p className="text-[11px] text-gray-600 italic">&ldquo;{s.submitter_comment}&rdquo;</p>
              )}
              {s.submitter_email && (
                <div className="flex items-center gap-2 pt-0.5">
                  {replied[s.id] ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-green-700">
                      <MailCheck className="w-3 h-3" />
                      Reply sent to {replied[s.id]}
                    </span>
                  ) : (
                    <button
                      onClick={() => replyToSuggestion(s.id)}
                      disabled={busy !== null}
                      title="Email the submitter — acknowledges their suggestion is listed and sends the claim link"
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-200 px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                    >
                      {busy === `sugreply:${s.id}` ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Mail className="w-3 h-3" />
                      )}
                      Reply — send claim link
                    </button>
                  )}
                </div>
              )}
              {s.link_kind === 'possible' && (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    onClick={() => linkSuggestion(s.id)}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                  >
                    {busy === `sug:${s.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                    Link to this seed
                  </button>
                  <a
                    href="/settings/admin/directory/suggestions"
                    className="text-[11px] text-violet-700 hover:underline"
                  >
                    Review in Suggestions queue
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {loaded && requests.length === 0 && (
        <p className="text-xs text-gray-400">No owner requests yet.</p>
      )}

      <div className="space-y-3">
        {requests.map((r) => (
          <div key={r.id} className="rounded-lg border border-gray-200 p-3 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${INTENT_STYLES[r.intent] || INTENT_STYLES.question}`}>
                {INTENT_LABELS[r.intent] || r.intent}
              </span>
              {r.requester_role && (
                <span className="text-[10px] text-gray-500">says {r.requester_role}</span>
              )}
              {r.sla_due_at && unresolved(r) && <SlaBadge dueAt={r.sla_due_at} now={now} />}
              <span className={`ml-auto text-[10px] font-medium ${unresolved(r) ? 'text-amber-700' : 'text-gray-500'}`}>
                {STATUS_LABELS[r.status] || r.status}
              </span>
              <span className="text-[10px] text-gray-400">{formatTime(r.created_at)}</span>
            </div>

            {r.subject && <p className="text-xs font-medium text-gray-800">&ldquo;{r.subject}&rdquo;</p>}

            <p className="text-[11px] text-gray-500">
              {r.sender_name || 'Anonymous'}
              {r.sender_email ? ` · ${r.sender_email}` : ''}
              {r.sender_phone ? ` · ${r.sender_phone}` : ''}
              {r.sender_social ? ` · social ${r.sender_social}` : ''}
            </p>

            {r.credibility && (
              <p className="text-[11px] text-gray-600 italic">Credibility: {r.credibility}</p>
            )}

            {unresolved(r) ? (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={notes[r.id] || ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                  placeholder="Triage note (optional — recorded with the verdict)"
                  className="w-full rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  {r.status === 'open' && (
                    <button
                      onClick={() => triage(r.id, 'acknowledge')}
                      disabled={busy !== null}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <Eye className="w-3 h-3" /> Acknowledge
                    </button>
                  )}
                  <button
                    onClick={() => triage(r.id, 'actioned')}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                  >
                    {busy === `${r.id}:actioned` ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
                    Mark actioned
                  </button>
                  <button
                    onClick={() => triage(r.id, 'dismiss_spam')}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Flag className="w-3 h-3" /> Dismiss — spam
                  </button>
                  <button
                    onClick={() => triage(r.id, 'dismiss_not_credible')}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1 rounded-lg border border-orange-200 px-2.5 py-1.5 text-xs font-medium text-orange-700 hover:bg-orange-50 disabled:opacity-50"
                  >
                    <XCircle className="w-3 h-3" /> Dismiss — not credible
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-gray-500">
                Triaged {formatTime(r.triaged_at)}{r.triaged_by ? ` by ${r.triaged_by}` : ''}
                {r.triage_note ? ` — ${r.triage_note}` : ''}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
