'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import {
  Link2,
  Search,
  Plus,
  AlertTriangle,
  CheckCircle,
  X,
  Network,
  Send,
  EyeOff,
  Unlink,
} from 'lucide-react';

type Candidate = {
  seedId: string;
  businessName: string;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  ownerEmail: string | null;
  status: string;
  claimed: boolean;
  label: 'chain_candidate' | 'same_entity';
  alreadyGrouped: boolean;
  match: { nameTokens: string[]; email: boolean; phone: boolean; address: boolean; domain: boolean };
  confidence: 'chain_confirmed' | 'chain_probable' | null;
};

type GroupMember = {
  seedId: string;
  businessName: string;
  city: string | null;
  state: string | null;
  claimed: boolean;
  status: string;
};

type SeedGroup = {
  chainGroupId: string;
  displayName: string | null;
  status: string;
  memberSeedIds: string[];
  members?: GroupMember[];
};

interface Props {
  seedId: string;
  canEdit: boolean;
  seedBusinessName?: string;
}

export default function ChainAssociationsPanel({ seedId, canEdit, seedBusinessName }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [group, setGroup] = useState<SeedGroup | null>(null);

  const [showCandidates, setShowCandidates] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [linkingSeedId, setLinkingSeedId] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  // Spawn-sibling modal
  const [showSpawn, setShowSpawn] = useState(false);
  const [spawnForm, setSpawnForm] = useState({ address: '', city: '', state: '', zipCode: '', phone: '', businessName: '' });
  const [spawning, setSpawning] = useState(false);

  const fetchMembership = useCallback(async () => {
    try {
      setLoading(true);
      const data = await directoryPresenceAdminService.getChainCandidates(seedId);
      setGroup(data.seed?.group ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chain associations');
    } finally {
      setLoading(false);
    }
  }, [seedId]);

  useEffect(() => {
    fetchMembership();
  }, [fetchMembership]);

  const fetchCandidates = useCallback(async () => {
    try {
      setCandidatesLoading(true);
      const data = await directoryPresenceAdminService.getChainCandidates(seedId);
      setCandidates(data.candidates);
      setGroup(data.seed?.group ?? null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to search for siblings');
    } finally {
      setCandidatesLoading(false);
    }
  }, [seedId]);

  const openCandidates = () => {
    setShowCandidates(true);
    setActionError(null);
    setActionSuccess(null);
    fetchCandidates();
  };

  const handleLinkChain = async (candidate: Candidate) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setLinkingSeedId(candidate.seedId);
      const result = await directoryPresenceAdminService.recordDedupVerdict({
        seedIds: [seedId, candidate.seedId],
        matchKey: 'name_city',
        verdict: 'distinct_chain',
        rationale: `Chain association from seed detail panel: ${seedBusinessName || seedId} ↔ ${candidate.businessName}`,
      });
      if (result.chainError) {
        setActionError(`Verdict recorded but chain link failed: ${result.chainError}. Retry from the cleanup feed.`);
      } else {
        setActionSuccess(`Linked "${candidate.businessName}" — ${result.chainGroup?.memberCount ?? 2} locations in the group.`);
      }
      fetchCandidates();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to link chain');
    } finally {
      setLinkingSeedId(null);
    }
  };

  const handleFileDuplicate = async (candidate: Candidate) => {
    if (!confirm(`File "${candidate.businessName}" as the same entity (duplicate) of this seed? This records a same_entity verdict — use the cleanup page to merge.`)) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setLinkingSeedId(candidate.seedId);
      await directoryPresenceAdminService.recordDedupVerdict({
        seedIds: [seedId, candidate.seedId],
        matchKey: 'name_city',
        verdict: 'same_entity',
        mergeInto: seedId,
        rationale: 'same_entity verdict from Chain Associations panel — same-NAP hit.',
      });
      setActionSuccess(`Filed "${candidate.businessName}" as a duplicate (same_entity). Resolve the merge on the cleanup page.`);
      fetchCandidates();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to file duplicate verdict');
    } finally {
      setLinkingSeedId(null);
    }
  };

  const handleSpawn = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setSpawning(true);
      const result = await directoryPresenceAdminService.spawnChainSeed(seedId, {
        address: spawnForm.address.trim(),
        city: spawnForm.city.trim(),
        state: spawnForm.state.trim(),
        zipCode: spawnForm.zipCode.trim() || undefined,
        phone: spawnForm.phone.trim() || undefined,
        businessName: spawnForm.businessName.trim() || undefined,
      });
      setActionSuccess(
        `Spawned "${result.seed?.businessName}" — ${result.chainGroup?.memberCount ?? 2} locations in the group (${result.chainGroup?.confidence ?? 'linked'}).`,
      );
      setShowSpawn(false);
      setSpawnForm({ address: '', city: '', state: '', zipCode: '', phone: '', businessName: '' });
      fetchMembership();
    } catch (err: any) {
      const code = err?.response?.data?.error || err?.message;
      if (code === 'same_entity_collision') {
        setActionError('A seed already exists at that address — this is a duplicate, not a sibling. Resolve it on the cleanup page.');
      } else {
        setActionError(err instanceof Error ? err.message : 'Failed to spawn chain location');
      }
    } finally {
      setSpawning(false);
    }
  };

  const handleGroupInvite = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      setInviting(true);
      const result = await directoryPresenceAdminService.inviteSeed(seedId);
      setActionSuccess(
        result.grouped
          ? `Group claim invite sent to ${result.emailedTo} covering ${result.minted?.length ?? group?.memberSeedIds.length} location(s).`
          : 'Claim invite sent for this seed.',
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setInviting(false);
    }
  };

  const handleSuppressMember = async (member: GroupMember) => {
    if (
      !confirm(
        `Suppress "${member.businessName}" as a duplicate of "${seedBusinessName || 'this seed'}"?\n\n` +
          `This records a same_entity verdict (keeper: ${seedBusinessName || seedId}), revokes its live claim tokens, ` +
          `and retires the listing. If it's a distinct location that was linked by mistake, use Remove instead.`,
      )
    ) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setLinkingSeedId(member.seedId);
      const result = await directoryPresenceAdminService.resolveDuplicateGroup({
        keepSeedId: seedId,
        suppressSeedIds: [member.seedId],
        matchKey: 'name_city',
        rationale: `Chain member suppressed as duplicate from the seed detail panel (keeper: ${seedId}).`,
      });
      setActionSuccess(
        `Suppressed "${member.businessName}" — ${result.tokensRevoked ?? 0} claim token(s) revoked, listing retired, chain membership detached.`,
      );
      fetchMembership();
    } catch (err: any) {
      setActionError(err instanceof Error ? err.message : 'Failed to suppress member');
    } finally {
      setLinkingSeedId(null);
    }
  };

  const handleRemoveMember = async (member: GroupMember) => {
    if (
      !confirm(
        `Remove "${member.businessName}" from the chain group?\n\n` +
          `This only detaches the membership — the seed stays live. ` +
          `Use this when it was linked by mistake but is a real distinct location.`,
      )
    ) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      setLinkingSeedId(member.seedId);
      await directoryPresenceAdminService.removeChainMember(seedId, member.seedId);
      setActionSuccess(`Removed "${member.businessName}" from the group.`);
      fetchMembership();
    } catch (err: any) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove member');
    } finally {
      setLinkingSeedId(null);
    }
  };

  if (loading) {
    return (
      <section className="bg-white border border-gray-200 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-2">Chain Associations</h2>
        <p className="text-sm text-gray-500">Loading...</p>
      </section>
    );
  }

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Chain Associations</h2>
          <p className="text-xs text-gray-500 mt-1">
            One business, several storefronts. Siblings share identity but must differ on
            address+phone — a same-NAP hit is a duplicate, not a chain location.
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setShowSpawn(true); setActionError(null); setActionSuccess(null); }}
              className="inline-flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700"
              title="Create a sibling seed at a new address and link it in one gesture"
            >
              <Plus className="w-4 h-4" /> Add chain location
            </button>
            <button
              onClick={openCandidates}
              className="inline-flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
            >
              <Search className="w-4 h-4" /> Find siblings
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>
      )}
      {actionError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{actionError}</div>
      )}
      {actionSuccess && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-3 py-2 rounded-lg text-sm">{actionSuccess}</div>
      )}

      {/* Membership chip */}
      {group ? (
        <div className="border border-indigo-200 bg-indigo-50/40 rounded-lg p-4 space-y-2">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <Network className="w-4 h-4 text-indigo-600" />
              <span className="text-sm font-semibold text-indigo-900">
                {group.displayName || 'Chain group'} — {group.memberSeedIds.length} location{group.memberSeedIds.length === 1 ? '' : 's'}
              </span>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                group.status === 'org_linked' ? 'bg-green-50 text-green-700 border-green-200'
                : group.status === 'confirmed' ? 'bg-blue-50 text-blue-700 border-blue-200'
                : group.status === 'claimed' ? 'bg-purple-50 text-purple-700 border-purple-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}>
                {group.status}
              </span>
            </div>
            {canEdit && (
              <button
                onClick={handleGroupInvite}
                disabled={inviting}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 px-2 py-1 rounded border border-indigo-200 hover:bg-indigo-50 disabled:opacity-50"
                title="Mint/refresh claim tokens for all unclaimed members and send one grouped invite to the shared owner email"
              >
                <Send className="w-3 h-3" /> {inviting ? 'Sending…' : `Send group claim invite (${group.memberSeedIds.length} locations)`}
              </button>
            )}
          </div>
          <p className="text-xs text-indigo-700">
            {group.status === 'org_linked'
              ? 'Locations are claimed under one organization — org standing applies across the group.'
              : 'Claimed members roll into one organization on first claim; unclaimed members share the grouped invite.'}
          </p>
          {group.members && group.members.length > 0 && (
            <ul className="divide-y divide-indigo-100 border-t border-indigo-100">
              {group.members.map((m) => (
                <li key={m.seedId} className="flex items-center justify-between gap-3 py-1.5">
                  <div className="min-w-0 flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/settings/admin/directory/presence-seeds/${m.seedId}`}
                      className="text-xs font-medium text-indigo-800 hover:underline truncate"
                    >
                      {m.businessName}
                    </Link>
                    <span className="text-xs text-indigo-500">
                      {[m.city, m.state].filter(Boolean).join(', ') || '—'}
                    </span>
                    {m.seedId === seedId && (
                      <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-100 text-indigo-700">
                        this seed
                      </span>
                    )}
                    <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                      m.claimed
                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                        : m.status === 'invited'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : m.status === 'published'
                            ? 'bg-green-50 text-green-700 border-green-200'
                            : 'bg-gray-50 text-gray-600 border-gray-200'
                    }`}>
                      {m.claimed ? 'claimed' : m.status}
                    </span>
                  </div>
                  {canEdit && m.seedId !== seedId && !m.claimed && (
                    <div className="shrink-0 flex items-center gap-1.5">
                      <button
                        onClick={() => handleSuppressMember(m)}
                        disabled={linkingSeedId === m.seedId}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 hover:text-amber-900 px-1.5 py-0.5 rounded border border-amber-300 hover:bg-amber-50 disabled:opacity-50"
                        title="File as a same-entity duplicate of this seed — retires the member's listing, revokes its tokens, detaches it"
                      >
                        <EyeOff className="w-3 h-3" /> {linkingSeedId === m.seedId ? '...' : 'Suppress'}
                      </button>
                      <button
                        onClick={() => handleRemoveMember(m)}
                        disabled={linkingSeedId === m.seedId}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-600 hover:text-gray-800 px-1.5 py-0.5 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
                        title="Detach from the chain group only — the seed stays live (wrong-link repair)"
                      >
                        <Unlink className="w-3 h-3" /> {linkingSeedId === m.seedId ? '...' : 'Remove'}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-500">
          No chain group yet. Use <strong>Find siblings</strong> to link an existing seed, or{' '}
          <strong>Add chain location</strong> to create one.
        </p>
      )}

      {/* Candidates list */}
      {showCandidates && (
        <div className="border border-gray-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
              Sibling candidates — matched by name, owner contact, phone, or profile domain
            </p>
            <button onClick={() => setShowCandidates(false)} className="text-gray-400 hover:text-gray-600">
              <X className="w-4 h-4" />
            </button>
          </div>
          {candidatesLoading ? (
            <p className="text-sm text-gray-500">Searching…</p>
          ) : candidates.length === 0 ? (
            <p className="text-sm text-gray-500">No candidates found for this seed.</p>
          ) : (
            candidates.map((c) => (
              <div
                key={c.seedId}
                className={`border rounded-lg p-3 flex items-start justify-between gap-3 ${
                  c.label === 'same_entity' ? 'border-amber-300 bg-amber-50/40' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/settings/admin/directory/presence-seeds/${c.seedId}`}
                      className="text-sm font-medium text-blue-600 hover:underline truncate"
                    >
                      {c.businessName}
                    </Link>
                    {c.label === 'same_entity' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-amber-50 text-amber-700 border-amber-200">
                        <AlertTriangle className="w-3 h-3" /> same entity?
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-green-50 text-green-700 border-green-200">
                        <CheckCircle className="w-3 h-3" /> chain candidate
                      </span>
                    )}
                    {c.confidence && (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium border bg-gray-50 text-gray-600 border-gray-200">
                        {c.confidence.replace('chain_', '')}
                      </span>
                    )}
                    {c.alreadyGrouped && (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium border bg-indigo-50 text-indigo-700 border-indigo-200">
                        already in group
                      </span>
                    )}
                    {c.claimed && (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium border bg-purple-50 text-purple-700 border-purple-200">
                        claimed
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    {c.address}{c.city ? `, ${c.city}` : ''}{c.state ? `, ${c.state}` : ''}
                    {c.phone ? ` · ${c.phone}` : ''}
                    {c.ownerEmail ? ` · ${c.ownerEmail}` : ''}
                  </p>
                  <p className="text-xs text-gray-400">
                    match:{' '}
                    {[
                      c.match.nameTokens.length ? `name (${c.match.nameTokens.join(', ')})` : null,
                      c.match.email ? 'owner email' : null,
                      c.match.phone ? 'phone' : null,
                      c.match.domain ? 'profile domain' : null,
                      c.match.address ? 'same address' : null,
                    ].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
                {canEdit && (
                  <div className="shrink-0">
                    {c.label === 'same_entity' ? (
                      <button
                        onClick={() => handleFileDuplicate(c)}
                        disabled={linkingSeedId === c.seedId}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-900 px-2 py-1 rounded border border-amber-300 hover:bg-amber-50 disabled:opacity-50"
                        title="Same NAP — route to the duplicate path"
                      >
                        {linkingSeedId === c.seedId ? '...' : 'File as duplicate'}
                      </button>
                    ) : (
                      <button
                        onClick={() => handleLinkChain(c)}
                        disabled={linkingSeedId === c.seedId || c.alreadyGrouped}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 px-2 py-1 rounded border border-blue-200 hover:bg-blue-50 disabled:opacity-50"
                        title="Record distinct_chain verdict + link into the group"
                      >
                        <Link2 className="w-3 h-3" />
                        {linkingSeedId === c.seedId ? '...' : c.alreadyGrouped ? 'In group' : 'Link as chain'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Spawn-sibling modal */}
      {showSpawn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Add chain location</h3>
                <p className="text-xs text-gray-500 mt-1">
                  Identity (name, owner contact, categories) carries over from{' '}
                  <strong>{seedBusinessName || 'this seed'}</strong> — enter only what differs at the new
                  storefront. A same-address collision routes to dedup, not a sibling.
                </p>
              </div>
              <button onClick={() => setShowSpawn(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Business name (leave blank to inherit)</label>
                <input
                  type="text"
                  value={spawnForm.businessName}
                  onChange={(e) => setSpawnForm((f) => ({ ...f, businessName: e.target.value }))}
                  placeholder={seedBusinessName}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Street address *</label>
                <input
                  type="text"
                  value={spawnForm.address}
                  onChange={(e) => setSpawnForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="block text-xs font-medium text-gray-700 mb-1">City *</label>
                  <input
                    type="text"
                    value={spawnForm.city}
                    onChange={(e) => setSpawnForm((f) => ({ ...f, city: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">State *</label>
                  <input
                    type="text"
                    value={spawnForm.state}
                    onChange={(e) => setSpawnForm((f) => ({ ...f, state: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">ZIP</label>
                  <input
                    type="text"
                    value={spawnForm.zipCode}
                    onChange={(e) => setSpawnForm((f) => ({ ...f, zipCode: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Phone (blank = this store has no phone yet)</label>
                <input
                  type="text"
                  value={spawnForm.phone}
                  onChange={(e) => setSpawnForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSpawn(false)}
                className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handleSpawn}
                disabled={spawning || !spawnForm.address.trim() || !spawnForm.city.trim() || !spawnForm.state.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {spawning ? 'Spawning…' : 'Create & link'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
