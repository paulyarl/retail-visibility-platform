/**
 * resolveIntegrationState — surface-policy veto parity tests
 * (REGULATED_SURFACE_POLICY_GATING_SPEC §2.4 + §4 web-parity row).
 *
 * Mirrors the API IntegrationOptionsResolver: the injected veto keys are
 * prefix-shaped to spare GBP — regulated retailers keep their profile.
 */

import { describe, it, expect } from 'vitest';
import { resolveIntegrationState } from './CapabilityResolutionService';

describe('resolveIntegrationState — surface-policy vetoes', () => {
  it('integration_google_disabled empties commerce google types but spares gbp', () => {
    const result = resolveIntegrationState({
      integration_enabled: true,
      integration_gbp: true,
      integration_google_enabled: true,
      integration_google_merchant_center: true,
      integration_google_shopping: true,
      integration_google_disabled: true,
    });
    expect(result.allowedGoogleTypes).toEqual(['gbp']);
    expect(result.effectiveGoogleTypes).toEqual(['gbp']);
    expect(result.policyVetoedGoogle).toBe(true);
    expect(result.policyVetoedGmc).toBe(true);
    expect(result.regulatedCatalog).toBe(true);
  });

  it('the veto beats a google group switch and flexible expansion, sparing gbp', () => {
    const result = resolveIntegrationState({
      integration_enabled: true,
      integration_flexible: true,
      integration_gbp: true,
      integration_google_disabled: true,
    });
    expect(result.allowedGoogleTypes).toEqual(['gbp']);
    expect(result.policyVetoedGoogle).toBe(true);
  });

  it('a group-on bag under veto still flows per-type gbp', () => {
    const result = resolveIntegrationState({
      integration_enabled: true,
      integration_google_on: true,
      integration_gbp: true,
      integration_google_disabled: true,
    });
    expect(result.allowedGoogleTypes).toEqual(['gbp']);
  });

  it('integration_gmc_disabled gates gmc_sync alone', () => {
    const result = resolveIntegrationState({
      integration_enabled: true,
      integration_gbp: true,
      integration_gmc_sync: true,
      integration_google_shopping: true,
      integration_gmc_disabled: true,
    });
    expect(result.allowedGoogleTypes).toEqual(['google_shopping', 'gbp']);
    expect(result.policyVetoedGoogle).toBe(false);
    expect(result.policyVetoedGmc).toBe(true);
    expect(result.regulatedCatalog).toBe(true);
  });

  it('an operator group-off still yields nothing, veto or not', () => {
    const result = resolveIntegrationState({
      integration_enabled: true,
      integration_gbp: true,
      integration_google_on: true,
      integration_google_off: true,
      integration_google_disabled: true,
    });
    expect(result.allowedGoogleTypes).toEqual([]);
  });

  it('no veto keys means no policy gate', () => {
    const result = resolveIntegrationState({
      integration_enabled: true,
      integration_google_on: true,
    });
    expect(result.policyVetoedGoogle).toBe(false);
    expect(result.policyVetoedGmc).toBe(false);
    expect(result.regulatedCatalog).toBe(false);
    expect(result.allowedGoogleTypes).toEqual(['google_shopping', 'google_merchant_center', 'gbp', 'gmc_sync']);
  });
});
