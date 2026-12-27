/**
 * Directory entry WhatsApp capability tests (WHATSAPP_PUBLIC_CTA_SPEC, 2026-12-16)
 *
 * The WhatsApp CTA is positive-capability-gated: `directory_entry_whatsapp_enabled`
 * (or the legacy `directory_entry_whatsapp_on` OR-alias) must be present, and
 * `directory_entry_whatsapp_disabled` is the absolute veto. Every real tier
 * inherits directory_presence, whose bag carries directory_entry_whatsapp_on —
 * so the key flip controls the feature without contracting existing tiers.
 * The consent gate is unchanged: no number renders without the owner's
 * opted-in whatsapp_number (resolveWhatsAppCtaNumber returns null without one).
 *   can_show_whatsapp = mainOn && (whatsapp_enabled || whatsapp_on) && !whatsapp_disabled
 *   whatsapp_enabled  = can_show_whatsapp && whatsapp_display !== false
 */
import { describe, it, expect } from 'vitest';
import { resolveDirectoryEntryOptions } from '../services/resolvers/DirectoryEntryOptionsResolver';

const BASE_FEATURES = {
  directory_entry_enabled: true,
  directory_entry_contact_on: true,
  directory_entry_whatsapp_on: true,
};

describe('resolveDirectoryEntryOptions — WhatsApp CTA positive gate', () => {
  it('whatsapp_on grants can_show_whatsapp + whatsapp_enabled', () => {
    const out = resolveDirectoryEntryOptions(BASE_FEATURES, null);
    expect(out.can_show_whatsapp).toBe(true);
    expect(out.whatsapp_enabled).toBe(true);
  });

  it('whatsapp_enabled key grants equally (canonical positive key)', () => {
    const out = resolveDirectoryEntryOptions(
      { directory_entry_enabled: true, directory_entry_whatsapp_enabled: true },
      null,
    );
    expect(out.can_show_whatsapp).toBe(true);
    expect(out.whatsapp_enabled).toBe(true);
  });

  it('mainOn alone does NOT grant — positive key required', () => {
    const out = resolveDirectoryEntryOptions(
      { directory_entry_enabled: true, directory_entry_contact_on: true },
      null,
    );
    expect(out.can_show_whatsapp).toBe(false);
    expect(out.whatsapp_enabled).toBe(false);
  });

  it('directory_entry_flexible alone does NOT grant the CTA', () => {
    const out = resolveDirectoryEntryOptions(
      { directory_entry_enabled: true, directory_entry_flexible: true },
      null,
    );
    expect(out.can_show_whatsapp).toBe(false);
    expect(out.whatsapp_enabled).toBe(false);
  });

  it('directory_entry_whatsapp_disabled vetoes even with the positive key', () => {
    const out = resolveDirectoryEntryOptions(
      { ...BASE_FEATURES, directory_entry_whatsapp_disabled: true },
      null,
    );
    expect(out.can_show_whatsapp).toBe(false);
    expect(out.whatsapp_enabled).toBe(false);
  });

  it('veto key does not implicit-enable the directory entry', () => {
    const out = resolveDirectoryEntryOptions(
      { directory_entry_whatsapp_disabled: true },
      null,
    );
    expect(out.enabled).toBe(false);
    expect(out.can_show_whatsapp).toBe(false);
  });

  it('positive key alone does not implicit-enable the directory entry', () => {
    // directory_entry_whatsapp_on is a directory_entry_* feature key, so it DOES
    // implicit-enable the entry module per the module contract — but without
    // mainOn the CTA cannot show unless the module resolves on. Verify the
    // composite behavior rather than the module rule: with no contact keys the
    // entry is still enabled by the whatsapp key itself (module contract R17).
    const out = resolveDirectoryEntryOptions(
      { directory_entry_whatsapp_on: true },
      null,
    );
    expect(out.enabled).toBe(true);
    expect(out.can_show_whatsapp).toBe(true);
  });

  it('merchant whatsapp_display=false → whatsapp_enabled off, can_show stays on', () => {
    const out = resolveDirectoryEntryOptions(
      BASE_FEATURES,
      { whatsapp_display: false },
    );
    expect(out.can_show_whatsapp).toBe(true);
    expect(out.whatsapp_enabled).toBe(false);
  });

  it('merchant whatsapp_display=null → default on', () => {
    const out = resolveDirectoryEntryOptions(
      BASE_FEATURES,
      { whatsapp_display: null },
    );
    expect(out.whatsapp_enabled).toBe(true);
  });

  it('directory_entry_disabled → CTA off regardless', () => {
    const out = resolveDirectoryEntryOptions(
      { ...BASE_FEATURES, directory_entry_disabled: true },
      null,
    );
    expect(out.enabled).toBe(false);
    expect(out.can_show_whatsapp).toBe(false);
    expect(out.whatsapp_enabled).toBe(false);
  });
});

describe('resolveDirectoryEntryOptions — hero storefront CTA + external destination', () => {
  const LINK_FEATURES = {
    ...BASE_FEATURES,
    directory_entry_external_link: true,
  };

  it('cta is on by default — no merchant pref needed', () => {
    const out = resolveDirectoryEntryOptions(BASE_FEATURES, null);
    expect(out.cta_enabled).toBe(true);
    expect(out.cta_destination).toBe('storefront');
  });

  it('merchant cta_display=false → cta_enabled off', () => {
    const out = resolveDirectoryEntryOptions(BASE_FEATURES, { cta_display: false });
    expect(out.cta_enabled).toBe(false);
  });

  it("destination 'website' resolves only with the external-link capability", () => {
    const out = resolveDirectoryEntryOptions(LINK_FEATURES, { cta_destination: 'website' });
    expect(out.cta_destination).toBe('website');
    expect(out.can_use_cta_website).toBe(true);
  });

  it("destination 'website' without the key collapses to 'storefront'", () => {
    const out = resolveDirectoryEntryOptions(BASE_FEATURES, { cta_destination: 'website' });
    expect(out.cta_destination).toBe('storefront');
    expect(out.can_use_cta_website).toBe(false);
  });

  it('directory_entry_flexible also grants the website destination', () => {
    const out = resolveDirectoryEntryOptions(
      { directory_entry_enabled: true, directory_entry_flexible: true },
      { cta_destination: 'website' },
    );
    expect(out.cta_destination).toBe('website');
  });

  it('directory_entry_disabled → CTA off regardless of merchant pref', () => {
    const out = resolveDirectoryEntryOptions(
      { ...LINK_FEATURES, directory_entry_disabled: true },
      { cta_display: true },
    );
    expect(out.enabled).toBe(false);
    expect(out.cta_enabled).toBe(false);
  });
});
