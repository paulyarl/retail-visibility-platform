/**
 * Directory entry WhatsApp capability tests (§15 / decision D5, revised 2026-12-08)
 *
 * The WhatsApp CTA is consent-gated, not tier-gated — allowed wherever the
 * directory entry itself is on (mainOn). The real gate is the owner's opted-in
 * whatsapp_number (resolveWhatsAppCtaNumber returns null without one, so no
 * number ever renders). `directory_entry_whatsapp_disabled` is the dormant veto
 * lever: grant it to a tier to suppress the CTA without a code deploy.
 *   can_show_whatsapp = mainOn && !whatsapp_disabled
 *   whatsapp_enabled  = can_show_whatsapp && whatsapp_display !== false
 */
import { describe, it, expect } from 'vitest';
import { resolveDirectoryEntryOptions } from '../services/resolvers/DirectoryEntryOptionsResolver';

const BASE_FEATURES = {
  directory_entry_enabled: true,
  directory_entry_contact_on: true,
};

describe('resolveDirectoryEntryOptions — WhatsApp CTA gating (D5 revised)', () => {
  it('mainOn alone grants can_show_whatsapp + whatsapp_enabled (consent-gated)', () => {
    const out = resolveDirectoryEntryOptions(BASE_FEATURES, null);
    expect(out.can_show_whatsapp).toBe(true);
    expect(out.whatsapp_enabled).toBe(true);
  });

  it('directory_entry_flexible also grants (no longer explicit-key-only)', () => {
    const out = resolveDirectoryEntryOptions(
      { directory_entry_enabled: true, directory_entry_flexible: true },
      null,
    );
    expect(out.can_show_contact).toBe(true);
    expect(out.can_show_whatsapp).toBe(true);
    expect(out.whatsapp_enabled).toBe(true);
  });

  it('legacy whatsapp_on / _enabled grants remain harmless (still allowed)', () => {
    for (const key of ['directory_entry_whatsapp_on', 'directory_entry_whatsapp_enabled'] as const) {
      const out = resolveDirectoryEntryOptions({ ...BASE_FEATURES, [key]: true }, null);
      expect(out.can_show_whatsapp).toBe(true);
      expect(out.whatsapp_enabled).toBe(true);
    }
  });

  it('directory_entry_whatsapp_disabled vetoes the CTA', () => {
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
