'use client';

/**
 * ClaimVerificationPanel — the claim-time owner verification step
 * (migration 274).
 *
 * Before the claim can be submitted the owner must review and confirm two
 * datapoints about their business:
 *
 *   + categories — primary + secondary. Selections from the platform
 *     directory / registered vocab are minted immediately. Labels the owner
 *     types that aren't in the vocab are held as owner_proposed_categories
 *     for operator acceptance — an abuse gate, never written straight to the
 *     listing.
 *   + attributes — sourced attribute chips are shown as toggles (on by
 *     default); the owner can reject any of them, add suggested chips from
 *     the attribute-definition library, or add custom ones. The owner is
 *     authoritative — the submitted set becomes the listing's attributes.
 *
 * The confirmation checkbox is the contract of consent: the parent gates
 * the Claim button on `onChange` emitting a non-null verification. The
 * backend mints the payload at claim submit (POST /claim/:token/initiate)
 * with provenance source_name='owner_claim'.
 *
 * Restyled to the claim SpecTable composition (claim redesign spec §5.2):
 * hairline spec rows, toggle chips, status text-tags for review state.
 */
import { useEffect, useMemo, useState } from 'react';
import { IconCheck, IconClock, IconPlus, IconTag, IconX } from '@tabler/icons-react';
import DirectoryCategorySelectorAdapter from '@/components/directory/DirectoryCategorySelectorAdapter';
import { useDirectoryCategories } from '@/hooks/directory/useDirectoryCategories';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import directoryClaimPublicService, {
  ClaimListingAttribute,
  DirectoryClaimSummary,
  OwnerClaimVerification,
} from '@/services/DirectoryClaimPublicService';

interface AttrRow {
  key: string;
  label: string;
  on: boolean;
  /** True when the owner added this chip (vs. sourced from an audit). */
  ownerAdded: boolean;
}

export default function ClaimVerificationPanel({
  summary,
  onChange,
}: {
  summary: DirectoryClaimSummary;
  /** Emits the verification payload once the consent box is checked and a
   *  primary category exists; null while the owner hasn't confirmed. */
  onChange: (verification: OwnerClaimVerification | null) => void;
}) {
  const [primary, setPrimary] = useState(summary.primaryCategory || summary.category || '');
  const [secondary, setSecondary] = useState<string[]>(
    Array.isArray(summary.secondaryCategories) ? summary.secondaryCategories : [],
  );
  const [attrs, setAttrs] = useState<AttrRow[]>(() =>
    (Array.isArray(summary.attributes) ? summary.attributes : []).map((a: ClaimListingAttribute) => ({
      key: a.key,
      label: a.label,
      on: true,
      ownerAdded: false,
    })),
  );
  const [suggestions, setSuggestions] = useState<{ attributeKey: string; label: string; groupKey: string }[]>([]);
  const [customAttr, setCustomAttr] = useState('');
  const [consent, setConsent] = useState(false);

  const { categories } = useDirectoryCategories();
  const [vocabLabels, setVocabLabels] = useState<string[]>([]);
  const [vocabLoaded, setVocabLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rows = await placesBrowsePublicService.getCategoryVocab();
      if (!cancelled) {
        setVocabLabels((rows ?? []).map((r) => r.label));
        setVocabLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const category = primary || summary.category;
    (async () => {
      const defs = await directoryClaimPublicService.getAttributeDefinitions(category);
      if (!cancelled) setSuggestions(defs);
    })();
    return () => { cancelled = true; };
    // Suggestions follow the primary category the owner lands on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primary]);

  // Known label set = platform directory categories + registered vocab.
  // Until the vocab fetch resolves we don't classify — a selected label is
  // only "proposed" once we can positively say it's not known.
  const knownSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of categories) if (c.name) s.add(c.name.trim().toLowerCase());
    for (const l of vocabLabels) if (l) s.add(l.trim().toLowerCase());
    return s;
  }, [categories, vocabLabels]);

  const proposedPrimary = vocabLoaded && primary && !knownSet.has(primary.trim().toLowerCase());
  const proposedSecondary = vocabLoaded
    ? secondary.filter((s) => s.trim() && !knownSet.has(s.trim().toLowerCase()))
    : [];
  const pendingFromServer = (summary.ownerProposedCategories || []).filter((p) => p.status === 'pending');

  const unselectedSuggestions = useMemo(
    () => suggestions.filter((d) => !attrs.some((a) => a.key === d.attributeKey)),
    [suggestions, attrs],
  );
  const isProductLineKey = (key: string) => key.startsWith('carries_');
  const productAttrs = useMemo(() => attrs.filter((a) => isProductLineKey(a.key)), [attrs]);
  const generalAttrs = useMemo(() => attrs.filter((a) => !isProductLineKey(a.key)), [attrs]);
  const productSuggestions = useMemo(
    () => unselectedSuggestions.filter((d) => d.groupKey === 'product_lines' || isProductLineKey(d.attributeKey)),
    [unselectedSuggestions],
  );
  const generalSuggestions = useMemo(
    () => unselectedSuggestions.filter((d) => !(d.groupKey === 'product_lines' || isProductLineKey(d.attributeKey))),
    [unselectedSuggestions],
  );

  useEffect(() => {
    if (!consent || !primary.trim()) {
      onChange(null);
      return;
    }
    onChange({
      primaryCategory: primary.trim(),
      secondaryCategories: secondary.map((s) => s.trim()).filter(Boolean),
      attributes: attrs.filter((a) => a.on).map((a) => ({ key: a.key, label: a.label })),
      confirmed: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent, primary, secondary, attrs]);

  const addCustomAttr = () => {
    const label = customAttr.trim();
    if (!label) return;
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!key || attrs.some((a) => a.key === key)) {
      setCustomAttr('');
      return;
    }
    setAttrs((prev) => [...prev, { key, label, on: true, ownerAdded: true }]);
    setCustomAttr('');
  };

  const renderAttrToggle = (a: AttrRow) => (
    <button
      key={a.key}
      type="button"
      className="vs-claim-tag"
      data-on={a.on || undefined}
      onClick={() =>
        setAttrs((prev) => prev.map((p) => (p.key === a.key ? { ...p, on: !p.on } : p)))
      }
    >
      {a.on ? <IconCheck size={12} /> : <IconX size={12} />}
      {a.label}
    </button>
  );

  const renderSuggestion = (d: { attributeKey: string; label: string }) => (
    <button
      key={d.attributeKey}
      type="button"
      className="vs-claim-tag vs-claim-tag--add"
      onClick={() =>
        setAttrs((prev) => [
          ...prev,
          { key: d.attributeKey, label: d.label, on: true, ownerAdded: true },
        ])
      }
    >
      <IconPlus size={12} />
      {d.label}
    </button>
  );

  return (
    <section className="vs-claim-spec" aria-label="Verify your business info">
      <header className="vs-claim-spec-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.375rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <IconTag size={16} color="var(--vs-blue)" />
          <h2 className="vs-claim-h vs-claim-h--sm">Verify your business info</h2>
        </div>
        <p className="vs-claim-sub">
          Before claiming, please review the categories and attributes we have on file.
          Your confirmation becomes the official record for your listing — the business
          owner, not VisibleShelf, attests that this information is accurate.
        </p>
      </header>

      {/* Categories */}
      <div className="vs-claim-spec-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
        <div>
          <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500 }}>Categories</p>
          <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.125rem' }}>
            Confirm the categories your business should be listed under.
          </p>
        </div>
        <DirectoryCategorySelectorAdapter
          primary={primary}
          secondary={secondary}
          onPrimaryChange={setPrimary}
          onSecondaryChange={setSecondary}
        />
        {(proposedPrimary || proposedSecondary.length > 0 || pendingFromServer.length > 0) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
            {proposedPrimary && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="vs-claim-status vs-claim-status--review">
                  <IconClock size={11} /> {primary} (primary)
                </span>
                <span className="vs-claim-sub vs-claim-sub--xs">new category — we&apos;ll review it before it goes live</span>
              </div>
            )}
            {proposedSecondary.map((label) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="vs-claim-status vs-claim-status--review">
                  <IconClock size={11} /> {label}
                </span>
                <span className="vs-claim-sub vs-claim-sub--xs">new category — we&apos;ll review it before it goes live</span>
              </div>
            ))}
            {pendingFromServer.map((p) => (
              <div key={p.label} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="vs-claim-status vs-claim-status--pending">
                  <IconClock size={11} /> {p.label}
                </span>
                <span className="vs-claim-sub vs-claim-sub--xs">pending review</span>
              </div>
            ))}
            <p className="vs-claim-sub vs-claim-sub--xs">
              New categories go live once our team approves them.
            </p>
          </div>
        )}
      </div>

      {/* Product lines — controlled carried-product vocabulary. These are
          attribution chips, not inventory/status claims. */}
      {(productAttrs.length > 0 || productSuggestions.length > 0) && (
        <div className="vs-claim-spec-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
          <div>
            <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500 }}>Products &amp; staples</p>
            <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.125rem' }}>
              Confirm product lines shoppers search for. This is not live inventory or a
              stock-status claim — it tells shoppers what your store is known to carry.
            </p>
          </div>
          {productAttrs.length > 0 && (
            <div className="vs-claim-tags">
              {productAttrs.map(renderAttrToggle)}
            </div>
          )}
          {productSuggestions.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span className="vs-claim-sub vs-claim-sub--xs">Product suggestions — tap to add:</span>
              <div className="vs-claim-tags">
                {productSuggestions.map(renderSuggestion)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attributes */}
      <div className="vs-claim-spec-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
        <div>
          <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500 }}>Attributes</p>
          <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.125rem' }}>
            These details were found on public listings. Keep the ones that are true —
            turn off anything that doesn&apos;t apply, and add anything we missed.
          </p>
        </div>
        {generalAttrs.length === 0 && generalSuggestions.length === 0 ? (
          <p className="vs-claim-sub">No general attributes on file yet — add anything that applies.</p>
        ) : (
          <div className="vs-claim-tags">
            {generalAttrs.map(renderAttrToggle)}
          </div>
        )}
        {generalSuggestions.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span className="vs-claim-sub vs-claim-sub--xs">Suggestions — tap to add:</span>
            <div className="vs-claim-tags">
              {generalSuggestions.map(renderSuggestion)}
            </div>
          </div>
        )}
        <div className="vs-claim-fieldrow" style={{ alignItems: 'flex-end' }}>
          <div className="vs-claim-field" style={{ flex: 1 }}>
            <label htmlFor="claim-custom-attr">Add an attribute</label>
            <input
              id="claim-custom-attr"
              className="vs-claim-input"
              placeholder="e.g. Wheelchair accessible"
              value={customAttr}
              onChange={(e) => setCustomAttr(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomAttr();
                }
              }}
            />
          </div>
          <button type="button" className="vs-claim-btn vs-claim-btn--sm" onClick={addCustomAttr}>
            <IconPlus size={14} /> Add
          </button>
        </div>
      </div>

      <div className="vs-claim-spec-row">
        <label className="vs-claim-check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.currentTarget.checked)}
          />
          <span>
            I confirm that the categories and attributes above accurately describe my business.
          </span>
        </label>
      </div>
    </section>
  );
}
