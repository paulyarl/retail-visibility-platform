/**
 * Tier contract — Phase 3.1–3.5: the merged-map semantics.
 *
 * `EffectiveCapabilityResolver.fetchRawCapabilities` used to embed the merge
 * inside prisma-bound code that no test could reach. It is now pure —
 * `mergeCapabilitySources` — and these are the money rules it must obey
 * (D4/D7):
 *
 *   3.1  `_disabled` vetoes SURVIVE the merge alongside purchases — the veto
 *        key is delivered to the resolvers; a purchase must not erase it
 *        (veto application is resolver-side, pinned by CapabilityResolversOnOff)
 *   3.2  `_disabled` never counts as engagement — a module carrying ONLY a
 *        `_disabled` key contributes no ordinary feature grants
 *   3.3  `*_flexible` expands to EVERY linked feature in the capability type —
 *        and emits no negative keys (the 090/332 phantom-veto history)
 *   3.4  a single non-gate feature key lands in its capability bucket
 *        (implicit engagement); uncategorized keys land in
 *        `uncategorizedFeatures`
 *   3.5  `granted=false` overrides are IGNORED — not a deny
 *
 * See: docs/LocalBiz/TIER_CAPABILITY_CONTRACT_SPRINT_PLAN.md, Phase 3.
 */
import { describe, it, expect } from 'vitest';
import {
  mergeCapabilitySources,
  capabilitySaleAllowed,
  injectSurfacePolicyVetoes,
  SURFACE_POLICY_VETO_KEYS,
} from '../effectiveCapabilityMerge';
import { resolveStorefrontOptions } from '../resolvers/StorefrontOptionsResolver';
import { resolveStorefrontQr } from '../resolvers/StorefrontQrResolver';
import { resolveStorefrontMaps } from '../resolvers/StorefrontMapsResolver';
import { resolveStorefrontLayouts } from '../resolvers/StorefrontLayoutResolver';
import { resolveStorefrontGallery } from '../resolvers/StorefrontGalleryResolver';
import { resolveStorefrontHours } from '../resolvers/StorefrontHoursResolver';

const cap = (key: string) => ({ key, name: key, category: 'test' });
const tf = (
  feature_key: string,
  capKey = 'storefront',
  extra: Partial<{ is_enabled: boolean; is_highlighted: boolean }> = {},
) => ({
  feature_key,
  is_enabled: true,
  is_highlighted: false,
  capability_type_list: cap(capKey),
  ...extra,
});
const base = () => ({
  tierFeatures: [] as ReturnType<typeof tf>[],
  purchases: [] as Array<{ feature_key: string }>,
  purchaseCapTypeByFeature: new Map<string, any>(),
  purchaseFlexibleExpansion: new Map<string, string[]>(),
  overrides: [] as Array<{ feature: string; granted: boolean }>,
  overrideCapTypeByFeature: new Map<string, any>(),
  overrideFlexibleExpansion: new Map<string, string[]>(),
});

describe('merge contract — 3.1/3.2: _disabled veto rows survive and never grant', () => {
  it('a tier _disabled row is carried to the resolvers even when a feature is purchased', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [tf('storefront_disabled')],
      purchases: [{ feature_key: 'storefront_retail' }],
      purchaseCapTypeByFeature: new Map([['storefront_retail', cap('storefront')]]),
    });
    // The veto key arrives enabled=true — "the veto key is present" is what the
    // resolver reads; purchase adds its feature WITHOUT touching the veto row.
    expect(out.mergedFeatures.get('storefront_disabled')?.is_enabled).toBe(true);
    expect(out.mergedFeatures.get('storefront_retail')?.is_enabled).toBe(true);
    expect(out.capabilities.storefront.features).toEqual({
      storefront_disabled: true,
      storefront_retail: true,
    });
  });

  it('a module whose only row is _disabled contributes no ordinary feature grant', () => {
    const out = mergeCapabilitySources({ ...base(), tierFeatures: [tf('storefront_disabled')] });
    // Only the veto key exists — the resolver's "any other active key implies
    // engagement" rule sees no ordinary key. The merge must not fabricate one.
    expect(Object.keys(out.capabilities.storefront.features)).toEqual(['storefront_disabled']);
  });
});

describe('merge contract — 3.3: _flexible expands to the whole module', () => {
  const flexibleInput = (source: 'purchase' | 'override') => ({
    ...base(),
    purchases: source === 'purchase' ? [{ feature_key: 'storefront_flexible' }] : [],
    overrides: source === 'override' ? [{ feature: 'storefront_flexible', granted: true }] : [],
    purchaseCapTypeByFeature:
      source === 'purchase' ? new Map([['storefront_flexible', cap('storefront')]]) : new Map(),
    overrideCapTypeByFeature:
      source === 'override' ? new Map([['storefront_flexible', cap('storefront')]]) : new Map(),
    purchaseFlexibleExpansion: new Map([
      // Deliberately includes the negative keys the DB link table returns —
      // the merge must drop them (the MV does it in SQL; 332 BUG-2).
      ['storefront', ['storefront_retail', 'storefront_gallery', 'storefront_hours', 'storefront_disabled', 'storefront_gallery_off']],
    ]),
    overrideFlexibleExpansion: new Map([
      ['storefront', ['storefront_retail', 'storefront_gallery', 'storefront_hours', 'storefront_disabled', 'storefront_gallery_off']],
    ]),
  });

  it.each(['purchase', 'override'] as const)('%s _flexible grants every linked feature', (source) => {
    const out = mergeCapabilitySources(flexibleInput(source));
    for (const key of ['storefront_retail', 'storefront_gallery', 'storefront_hours']) {
      expect(out.mergedFeatures.get(key)?.is_enabled, key).toBe(true);
    }
  });

  it('flexible expansion emits NO negative keys (the 090/332 phantom-veto rule)', () => {
    for (const out of [mergeCapabilitySources(flexibleInput('purchase')), mergeCapabilitySources(flexibleInput('override'))]) {
      for (const key of out.mergedFeatures.keys()) {
        expect(key.endsWith('_disabled') || key.endsWith('_off'), `expansion emitted veto key ${key}`).toBe(false);
      }
    }
  });
});

describe('merge contract — 3.4: implicit engagement and grouping', () => {
  it('a lone feature key lands in its capability bucket', () => {
    const out = mergeCapabilitySources({ ...base(), tierFeatures: [tf('storefront_retail')] });
    expect(out.capabilities.storefront.features).toEqual({ storefront_retail: true });
  });

  it('a feature with no capability type lands in uncategorized_features', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [{ feature_key: 'loose_feature', is_enabled: true, is_highlighted: false, capability_type_list: null }],
    });
    expect(out.uncategorizedFeatures).toEqual(['loose_feature']);
    expect(Object.keys(out.capabilities)).toEqual([]);
  });
});

describe('merge contract — 3.5: granted=false is ignored, not a deny', () => {
  it('a granted=false override contributes nothing', () => {
    const out = mergeCapabilitySources({
      ...base(),
      overrides: [{ feature: 'storefront_retail', granted: false }],
      overrideCapTypeByFeature: new Map([['storefront_retail', cap('storefront')]]),
    });
    expect(out.mergedFeatures.has('storefront_retail')).toBe(false);
    expect(Object.keys(out.capabilities)).toEqual([]);
  });

  it('a granted=false override does NOT veto a tier-granted feature', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [tf('storefront_retail')],
      overrides: [{ feature: 'storefront_retail', granted: false }],
    });
    expect(out.mergedFeatures.get('storefront_retail')?.is_enabled).toBe(true);
  });

  it('a granted=true override force-enables an absent feature', () => {
    const out = mergeCapabilitySources({
      ...base(),
      overrides: [{ feature: 'storefront_retail', granted: true }],
      overrideCapTypeByFeature: new Map([['storefront_retail', cap('storefront')]]),
    });
    expect(out.mergedFeatures.get('storefront_retail')?.is_enabled).toBe(true);
  });
});

describe('merge contract — 3.1 consequence: store sale eligibility (D7)', () => {
  it('a tier-vetoed capability is unsellable even alongside positive keys', () => {
    // The veto is absolute — a purchase can't revive the module, so the
    // store must refuse the sale. Regression pin: the old check only refused
    // when EVERY enabled key was `*_disabled`.
    expect(capabilitySaleAllowed('storefront', ['storefront_disabled', 'storefront_retail'])).toBe(false);
  });

  it('a capability whose only keys are *_disabled is unsellable (no positive engagement)', () => {
    expect(capabilitySaleAllowed('storefront', ['storefront_disabled', 'storefront_gallery_off'])).toBe(false);
  });

  it('an engaged capability is sellable', () => {
    expect(capabilitySaleAllowed('storefront', ['storefront_retail'])).toBe(true);
    expect(capabilitySaleAllowed('storefront', ['storefront_enabled'])).toBe(true);
  });
});

describe('merge contract — ancestor provenance: closure rows contribute grants only', () => {
  // Rows marked is_ancestor come from getTierClosure parents, not the leaf
  // (org/tenant resolved) bag. Their `*_disabled`/`_off` keys express "the
  // ancestor bag lacks this module" — under most-permissive-wins an inherited
  // veto is irrevocable, so it must be dropped before merging.
  const anc = (feature_key: string, capKey = 'storefront_options') => ({
    feature_key,
    is_enabled: true,
    is_highlighted: false,
    capability_type_list: cap(capKey),
    is_ancestor: true,
  });

  it('an ancestor _disabled row is dropped — it cannot veto the leaf bag', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [tf('storefront_opt_flexible', 'storefront_options'), anc('storefront_opt_disabled')],
    });
    expect(out.mergedFeatures.has('storefront_opt_disabled')).toBe(false);
    expect(out.capabilities.storefront_options.features).toEqual({ storefront_opt_flexible: true });
  });

  it('an ancestor _off group gate is dropped', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [tf('storefront_opt_flexible', 'storefront_options'), anc('storefront_opt_qr_styled_off')],
    });
    expect(out.mergedFeatures.has('storefront_opt_qr_styled_off')).toBe(false);
  });

  it('an ancestor coupon_percent_off GRANT survives — the suffix is a discount type, not a gate', () => {
    // `endsWith('_off')` collides with the discount type "percent_off". The
    // expansion path keeps the blunt predicate for MV parity, but ancestor
    // filtering must not eat a real grant — commitment grants it and every
    // descendant above it needs it delivered.
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [anc('coupon_percent_off', 'coupon_options')],
    });
    expect(out.capabilities.coupon_options.features).toEqual({ coupon_percent_off: true });
  });

  it('a leaf _disabled row still vetoes (provenance is what exempts, not the key)', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [
        tf('storefront_opt_flexible', 'storefront_options'),
        { ...anc('storefront_opt_disabled'), is_ancestor: false },
      ],
    });
    expect(out.mergedFeatures.get('storefront_opt_disabled')?.is_enabled).toBe(true);
  });

  it('ancestor rows still supply positive grants to an incomplete leaf bag', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [anc('storefront_opt_recommend_store')],
    });
    expect(out.capabilities.storefront_options.features).toEqual({ storefront_opt_recommend_store: true });
  });

  it('an explicit leaf _disabled=false row is unaffected by an ancestor veto row', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [
        { ...tf('storefront_opt_disabled', 'storefront_options'), is_enabled: false },
        anc('storefront_opt_disabled'),
      ],
    });
    expect(out.mergedFeatures.get('storefront_opt_disabled')?.is_enabled).toBe(false);
  });

  it('2026-12-10 incident shape: directory_presence veto does not reach a professional leaf', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [
        tf('storefront_opt_flexible', 'storefront_options'),
        tf('storefront_qr_flexible', 'storefront_qr'),
        tf('storefront_maps_flexible', 'storefront_maps'),
        tf('storefront_layouts_flexible', 'storefront_layouts'),
        tf('storefront_gallery_flexible', 'storefront_gallery'),
        tf('storefront_hours_flexible', 'storefront_hours'),
        anc('storefront_opt_disabled'),
      ],
    });
    const optFeatures = out.capabilities.storefront_options?.features ?? {};
    expect(resolveStorefrontOptions(optFeatures, null).enabled).toBe(true);
    expect(resolveStorefrontQr(out.capabilities.storefront_qr?.features ?? {}, null, optFeatures).enabled).toBe(true);
    expect(resolveStorefrontMaps(out.capabilities.storefront_maps?.features ?? {}, null, optFeatures).enabled).toBe(true);
    expect(resolveStorefrontLayouts(out.capabilities.storefront_layouts?.features ?? {}, null, optFeatures).enabled).toBe(true);
    expect(resolveStorefrontGallery(out.capabilities.storefront_gallery?.features ?? {}, null, optFeatures).enabled).toBe(true);
    expect(resolveStorefrontHours(out.capabilities.storefront_hours?.features ?? {}, null, optFeatures).enabled).toBe(true);
  });

  it('control: the same veto carried by the LEAF bag disables all six modules', () => {
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [
        tf('storefront_opt_flexible', 'storefront_options'),
        tf('storefront_qr_flexible', 'storefront_qr'),
        tf('storefront_maps_flexible', 'storefront_maps'),
        tf('storefront_layouts_flexible', 'storefront_layouts'),
        tf('storefront_gallery_flexible', 'storefront_gallery'),
        tf('storefront_hours_flexible', 'storefront_hours'),
        tf('storefront_opt_disabled', 'storefront_options'),
      ],
    });
    const optFeatures = out.capabilities.storefront_options?.features ?? {};
    expect(resolveStorefrontOptions(optFeatures, null).enabled).toBe(false);
    expect(resolveStorefrontQr(out.capabilities.storefront_qr?.features ?? {}, null, optFeatures).enabled).toBe(false);
    expect(resolveStorefrontMaps(out.capabilities.storefront_maps?.features ?? {}, null, optFeatures).enabled).toBe(false);
    expect(resolveStorefrontLayouts(out.capabilities.storefront_layouts?.features ?? {}, null, optFeatures).enabled).toBe(false);
    expect(resolveStorefrontGallery(out.capabilities.storefront_gallery?.features ?? {}, null, optFeatures).enabled).toBe(false);
    expect(resolveStorefrontHours(out.capabilities.storefront_hours?.features ?? {}, null, optFeatures).enabled).toBe(false);
  });
});

describe('merge contract — §2.4 surface-policy veto injection (REGULATED_SURFACE_POLICY_GATING_SPEC)', () => {
  // fetchRawCapabilities injects the veto keys post-merge when
  // tenants.surface_policy.regulated — mirrors the MV's policy_veto_features
  // arm (migration 439). The veto must ride alongside grants, not replace
  // them: "entitled but policy-blocked" is the state the gate distinguishes.
  const mergedBag = () =>
    mergeCapabilitySources({
      ...base(),
      tierFeatures: [
        tf('integration_gbp', 'integration_options'),
        tf('integration_google_shopping', 'integration_options'),
        tf('integration_gmc_sync', 'integration_options'),
      ],
    });

  it('regulated=true lands both veto keys enabled in mergedFeatures and the capability bucket', () => {
    const out = mergedBag();
    injectSurfacePolicyVetoes(out, true);
    for (const key of SURFACE_POLICY_VETO_KEYS) {
      expect(out.mergedFeatures.get(key)?.is_enabled).toBe(true);
      expect(out.mergedFeatures.get(key)?.capability_type_list?.key).toBe('integration_options');
      expect(out.capabilities.integration_options.features[key]).toBe(true);
    }
    // Grants ride alongside the vetoes — entitlement is preserved, not erased.
    expect(out.capabilities.integration_options.features.integration_gbp).toBe(true);
    expect(out.capabilities.integration_options.features.integration_google_shopping).toBe(true);
  });

  it('the veto makes the gated integration surfaces unsellable (capabilitySaleAllowed)', () => {
    // capabilitySaleAllowed prefixes the capability key with _disabled — the
    // veto keys gate `integration_google` and `integration_gmc` modules.
    const out = mergedBag();
    injectSurfacePolicyVetoes(out, true);
    const keys = [...out.mergedFeatures.values()].filter((f) => f.is_enabled).map((f) => f.feature_key);
    expect(capabilitySaleAllowed('integration_google', keys)).toBe(false);
    expect(capabilitySaleAllowed('integration_gmc', keys)).toBe(false);
    // The parent module stays sellable on its own keys — GBP survives.
    expect(capabilitySaleAllowed('integration_options', keys)).toBe(true);
  });

  it('regulated=false is a no-op', () => {
    const out = mergedBag();
    injectSurfacePolicyVetoes(out, false);
    expect(out.mergedFeatures.has('integration_google_disabled')).toBe(false);
    expect(out.capabilities.integration_options.features).not.toHaveProperty('integration_gmc_disabled');
  });

  it('injection creates the integration_options bucket when the tier bag lacks it', () => {
    const out = mergeCapabilitySources({ ...base(), tierFeatures: [tf('storefront_retail', 'storefront')] });
    injectSurfacePolicyVetoes(out, true);
    expect(out.capabilities.integration_options.features).toEqual({
      integration_google_disabled: true,
      integration_gmc_disabled: true,
    });
  });

  it('a purchase or override can never un-inject the veto — the keys overwrite, they do not merge', () => {
    // Even if a granted row for the same key arrived first as is_enabled=false,
    // the injected veto lands enabled=true — most-permissive cannot disarm it.
    const out = mergeCapabilitySources({
      ...base(),
      tierFeatures: [{ ...tf('integration_google_disabled', 'integration_options'), is_enabled: false }],
    });
    injectSurfacePolicyVetoes(out, true);
    expect(out.mergedFeatures.get('integration_google_disabled')?.is_enabled).toBe(true);
    expect(out.capabilities.integration_options.features.integration_google_disabled).toBe(true);
  });
});
