'use client';

/**
 * Partner eligibility hooks — the async gates nav/sidebar can't express with
 * the sync RBAC fields (user_organizations membership isn't on the session
 * user object).
 *
 *   usePartnerEligibility  — is the caller a member of an agency org?
 *                            (GET /api/partner/me; 404 no_agency_org → false)
 *   useManagedByAgency     — is this tenant agency-managed?
 *                            (GET /api/partner/managed-badge/:tenantId)
 *
 * Both return `null` while resolving so callers can hide the surface rather
 * than flash it. Results are module-cached per session — the memberships are
 * stable enough for nav purposes.
 */

import { useEffect, useState } from 'react';
import { clientLogger } from '@/lib/client-logger';

// ─── shared module cache ────────────────────────────────────────────────────

let _partnerCache: boolean | null = null;
let _partnerPromise: Promise<boolean> | null = null;
const _managedCache = new Map<string, boolean>();
const _managedPromises = new Map<string, Promise<boolean>>();

async function fetchJson(path: string): Promise<any> {
  const res = await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(body?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return body;
}

function checkPartnerEligibility(): Promise<boolean> {
  if (_partnerCache !== null) return Promise.resolve(_partnerCache);
  if (_partnerPromise) return _partnerPromise;
  _partnerPromise = fetchJson('/api/partner/me')
    .then(body => {
      _partnerCache = !!body?.organization;
      _partnerPromise = null;
      return _partnerCache;
    })
    .catch(() => {
      _partnerCache = false;
      _partnerPromise = null;
      return false;
    });
  return _partnerPromise;
}

function checkManagedByAgency(tenantId: string): Promise<boolean> {
  if (_managedCache.has(tenantId)) return Promise.resolve(_managedCache.get(tenantId)!);
  if (_managedPromises.has(tenantId)) return _managedPromises.get(tenantId)!;
  const promise = fetchJson(`/api/partner/managed-badge/${tenantId}`)
    .then(body => {
      const managed = !!body?.managed;
      _managedCache.set(tenantId, managed);
      _managedPromises.delete(tenantId);
      return managed;
    })
    .catch(() => {
      _managedCache.set(tenantId, false);
      _managedPromises.delete(tenantId);
      return false;
    });
  _managedPromises.set(tenantId, promise);
  return promise;
}

// ─── hooks ──────────────────────────────────────────────────────────────────

/**
 * `enabled` lets callers skip the fetch when the gate isn't used (e.g. the
 * option isn't set on a given card). Returns null while resolving.
 */
export function usePartnerEligibility(enabled = true): boolean | null {
  const [eligible, setEligible] = useState<boolean | null>(() =>
    _partnerCache !== null ? _partnerCache : null
  );

  useEffect(() => {
    if (!enabled || eligible !== null) return;
    let cancelled = false;
    checkPartnerEligibility()
      .then(result => { if (!cancelled) setEligible(result); })
      .catch(err => {
        clientLogger.warn('[usePartnerEligibility] check failed', { detail: err });
        if (!cancelled) setEligible(false);
      });
    return () => { cancelled = true; };
  }, [enabled, eligible]);

  return eligible;
}

/** Tenant-scoped variant: is this tenant managed by an agency? */
export function useManagedByAgency(tenantId: string | null | undefined): boolean | null {
  const [managed, setManaged] = useState<boolean | null>(() =>
    tenantId && _managedCache.has(tenantId) ? _managedCache.get(tenantId)! : null
  );

  useEffect(() => {
    if (!tenantId || managed !== null) return;
    let cancelled = false;
    checkManagedByAgency(tenantId)
      .then(result => { if (!cancelled) setManaged(result); })
      .catch(err => {
        clientLogger.warn('[useManagedByAgency] check failed', { detail: err });
        if (!cancelled) setManaged(false);
      });
    return () => { cancelled = true; };
  }, [tenantId, managed]);

  return managed;
}
