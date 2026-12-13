'use client';

import { useEffect, useState } from 'react';
import { IconCheck, IconLink } from '@tabler/icons-react';
import directoryClaimPublicService from '@/services/DirectoryClaimPublicService';
import { clientLogger } from '@/lib/client-logger';

interface ClaimSlugPattern {
  pattern: string;
  slug: string;
  isAvailable: boolean;
  isOwnSlug: boolean;
  description: string;
  unavailableReason?: string;
}

/**
 * Address-aware public-URL picker for the claim flow. The prospect chooses
 * the slug their listing (and storefront) resolves under — saved
 * immediately on select via the token-gated listing PUT, the same write the
 * corrections editor uses. A free-text entry (any personal, cultural, or
 * invented name — it does not have to contain the business name) goes
 * through the same token-gated availability check as the generated
 * patterns; selection there is confirmed explicitly since select = save.
 * Owns the slug field during claim; the corrections editor intentionally no
 * longer carries it.
 *
 * Restyled to the claim UtilityInput composition (claim redesign spec §5.4):
 * ruled option rows, mono slug chips, status text-tags.
 */
export default function ClaimSlugPicker({
  token,
  currentSlug,
  onSaved,
}: {
  token: string;
  currentSlug?: string | null;
  onSaved?: () => void;
}) {
  const [patterns, setPatterns] = useState<ClaimSlugPattern[]>([]);
  const [selected, setSelected] = useState(currentSlug ?? '');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Free-text entry — checked through the token-gated slug-check endpoint
  // with the same ruleset as the generated patterns.
  const [customInput, setCustomInput] = useState('');
  const [customStatus, setCustomStatus] = useState<{
    state: 'idle' | 'checking' | 'available' | 'unavailable';
    reason?: string;
    own?: boolean;
  }>({ state: 'idle' });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const result = await directoryClaimPublicService.getSlugPatterns(token);
      if (!cancelled) setPatterns(result);
      setLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    if (currentSlug) setSelected((prev) => prev || currentSlug);
  }, [currentSlug]);

  // Same normalization the write path applies (ensureUniqueSlug) — the value
  // checked is the value that gets written.
  const customSlug = customInput
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  // Debounced availability check for the free-text entry.
  useEffect(() => {
    if (!customSlug) {
      setCustomStatus({ state: 'idle' });
      return;
    }
    setCustomStatus({ state: 'checking' });
    const timeoutId = setTimeout(async () => {
      const result = await directoryClaimPublicService.checkSlugAvailability(token, customSlug);
      if (!result) {
        setCustomStatus({ state: 'idle' });
        return;
      }
      setCustomStatus(
        result.available
          ? { state: 'available', own: result.own }
          : { state: 'unavailable', reason: result.code }
      );
    }, 600);
    return () => clearTimeout(timeoutId);
  }, [customSlug, token]);

  const handleSelect = async (slug: string) => {
    if (saving || slug === selected) return;
    const previous = selected;
    setSelected(slug);
    setSaving(true);
    setError(null);
    const result = await directoryClaimPublicService.updateListing(token, { slug });
    setSaving(false);
    if (!result.success) {
      setSelected(previous);
      setError(
        result.error === 'slug_taken'
          ? 'That address was just taken — pick another option.'
          : 'Could not save your web address. Please try again.',
      );
      clientLogger.error('Claim slug save failed', { detail: result.error });
      return;
    }
    onSaved?.();
  };

  if (loading) {
    return <p className="vs-claim-sub">Loading your web address options…</p>;
  }

  const isCustomSelected = !!customSlug && selected === customSlug;

  return (
    <section className="vs-claim-spec" aria-label="Choose your public web address">
      <header className="vs-claim-spec-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem' }}>
        <h2 className="vs-claim-h vs-claim-h--sm">Choose your public web address</h2>
        <p className="vs-claim-sub vs-claim-sub--xs">
          This is the link customers use to find your listing — and it carries
          over to your storefront.
        </p>
      </header>

      <div className="vs-claim-spec-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 0 }}>
        {patterns.map((p) => {
          const isSelected = selected === p.slug;
          const disabled = (!p.isAvailable && !p.isOwnSlug) || saving;
          return (
            <label
              key={p.slug}
              className="vs-claim-slug-option"
              data-selected={isSelected || undefined}
              data-disabled={disabled || undefined}
            >
              <input
                type="radio"
                name="claim-slug"
                value={p.slug}
                checked={isSelected}
                disabled={disabled}
                onChange={() => handleSelect(p.slug)}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <code className="vs-claim-slugcode">/directory/{p.slug}</code>
                  {p.isOwnSlug && (
                    <span className="vs-claim-status vs-claim-status--current">
                      <IconCheck size={11} /> Current
                    </span>
                  )}
                  {!p.isAvailable && !p.isOwnSlug && (
                    <span className="vs-claim-status vs-claim-status--taken">
                      {p.unavailableReason === 'reserved_place_slug' ? 'Reserved' : 'Taken'}
                    </span>
                  )}
                </div>
                <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.25rem' }}>{p.description}</p>
              </div>
            </label>
          );
        })}

        {/* Free-text entry — any personal, cultural, or invented name; same
            availability ruleset as the suggestions. Selection is an explicit
            button because selecting saves immediately. */}
        <div
          className="vs-claim-slug-option vs-claim-slug-option--custom"
          data-selected={isCustomSelected || undefined}
        >
          <input
            type="radio"
            name="claim-slug"
            checked={isCustomSelected}
            readOnly
          />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <code className="vs-claim-slugcode">/directory/{customSlug || 'your-address'}</code>
              {customStatus.state === 'checking' && (
                <span className="vs-claim-sub vs-claim-sub--xs">Checking…</span>
              )}
              {customStatus.state === 'available' && (
                customStatus.own ? (
                  <span className="vs-claim-status vs-claim-status--current">
                    <IconCheck size={11} /> Current
                  </span>
                ) : (
                  <span className="vs-claim-status vs-claim-status--known">
                    <IconCheck size={11} /> Available
                  </span>
                )
              )}
              {customStatus.state === 'unavailable' && (
                <span className="vs-claim-status vs-claim-status--taken">
                  {customStatus.reason === 'reserved_place_slug' ? 'Reserved' : 'Taken'}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.375rem' }}>
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="Or type your own…"
                disabled={saving}
                className="vs-claim-input"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                disabled={customStatus.state !== 'available' || saving}
                onClick={() => handleSelect(customSlug)}
                className="vs-claim-btn vs-claim-btn--primary vs-claim-btn--xs"
              >
                Use this address
              </button>
            </div>
            <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.375rem' }}>
              Lowercase letters, numbers, and hyphens — any name you like, checked for availability as you type.
            </p>
          </div>
        </div>
      </div>

      {saving && (
        <p className="vs-claim-sub vs-claim-sub--xs">Saving your web address…</p>
      )}
      {error && (
        <div className="vs-claim-note vs-claim-note--err" role="alert">
          <span>{error}</span>
        </div>
      )}
      {selected && !saving && !error && (
        <p className="vs-claim-sub vs-claim-sub--xs" style={{ color: 'var(--vs-success-700)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
          <IconLink size={12} />
          Saved — your listing will be at /directory/{selected}
        </p>
      )}
    </section>
  );
}
