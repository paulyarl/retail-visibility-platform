/**
 * PartnerConsentService — agency → merchant consent-of-record
 * (AGENCY_ENGAGEMENT_SPEC §9.5.0–§9.5.2, D6)
 *
 * `agency_client_authorizations` (migration 409) is the canonical store:
 * merchant-authorized scopes an agency may exercise on a client tenant —
 * `claim` (claim the listing), `pos`, `billing`, `gbp`. Every self-serve
 * mutating partner endpoint must check an active row covering its scope via
 * `hasScope` — during pilot (D6), records are written by admins with
 * `consent_proof.kind='signed_form'` (the paper authorization inside the
 * agency agreement).
 *
 * `directory_presence_seeds.claim_activity` is a *mirror*, not the store —
 * a tenant created via signup/POS import/admin may have no seed row, so the
 * authorization never depends on one. When a seed exists, `accepted`/`revoked`
 * events are appended so the operator seed-detail view shows them for free.
 *
 * One live authorization per (org, tenant) pair (partial unique index) —
 * scope changes = revoke + re-record.
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { getPartnerWebhookService } from './PartnerWebhookService';

export const AGENCY_CONSENT_SCOPES = ['claim', 'pos', 'billing', 'gbp'] as const;
export type AgencyConsentScope = (typeof AGENCY_CONSENT_SCOPES)[number];

export type ConsentProofKind = 'claim_activity' | 'intake_verification' | 'signed_form' | 'portal_acceptance';

export interface ConsentProof {
  kind: ConsentProofKind;
  /** e.g. document id, intake verification id, claim_activity ref, portal session id */
  ref?: string;
  [key: string]: any;
}

export interface AuthorizationRow {
  id: string;
  organization_id: string;
  tenant_id: string;
  scope: string[];
  consented_at: string;
  consented_by: string | null;
  consent_proof: any;
  legal_versions: any;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation: any;
}

export interface RecordAuthorizationInput {
  organizationId: string;
  tenantId: string;
  scope: AgencyConsentScope[];
  consentedBy?: string | null;
  consentProof: ConsentProof;
  legalVersions?: Record<string, string> | null;
}

export interface RevokeAuthorizationInput {
  organizationId: string;
  tenantId: string;
  revokedBy?: string | null;
  reason?: string;
  /** 'cleared' | 'retained_read_only' — merchant's choice on org-link disposition (§9.5.2 step 5). */
  linkDisposition?: string;
}

let instance: PartnerConsentService | null = null;

export function getPartnerConsentService(): PartnerConsentService {
  if (!instance) instance = new PartnerConsentService();
  return instance;
}

/** Test hook. */
export function resetPartnerConsentService(): void {
  instance = null;
}

function assertScopes(scope: string[]): asserts scope is AgencyConsentScope[] {
  if (!Array.isArray(scope) || scope.length === 0) {
    throw new Error('scope must be a non-empty array');
  }
  const bad = scope.filter((s) => !(AGENCY_CONSENT_SCOPES as readonly string[]).includes(s));
  if (bad.length) {
    throw new Error(`invalid scope values: ${bad.join(', ')} (allowed: ${AGENCY_CONSENT_SCOPES.join(', ')})`);
  }
}

async function mirrorToClaimActivity(tenantId: string, event: string, details: Record<string, any>): Promise<void> {
  try {
    const seeds = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM directory_presence_seeds WHERE tenant_id = ${tenantId} LIMIT 1
    `;
    const seedId = seeds[0]?.id;
    if (!seedId) return;
    const entry = {
      at: new Date().toISOString(),
      event,
      actor: details.actor ?? null,
      actorType: 'system' as const,
      details,
    };
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET claim_activity = COALESCE(claim_activity, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb,
          updated_at = now()
      WHERE id = ${seedId}
    `;
  } catch (error) {
    // Mirror is display-only — never let it fail the consent write (§9.5.0).
    logger.warn('[PartnerConsent] claim_activity mirror failed', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
      tenantId,
    });
  }
}

export class PartnerConsentService {
  /** The single active authorization for an org↔tenant pair, if any. */
  async activeAuthorization(organizationId: string, tenantId: string): Promise<AuthorizationRow | null> {
    const rows = await prisma.$queryRaw<AuthorizationRow[]>`
      SELECT * FROM agency_client_authorizations
      WHERE organization_id = ${organizationId} AND tenant_id = ${tenantId} AND revoked_at IS NULL
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  /**
   * The mutating-endpoint gate: does the agency hold an active authorization
   * covering `scope` for this tenant? Any scope element may be checked — pass
   * one scope per action ('claim', 'pos', 'billing', 'gbp').
   */
  async hasScope(organizationId: string, tenantId: string, scope: AgencyConsentScope): Promise<boolean> {
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT 1 AS n FROM agency_client_authorizations
      WHERE organization_id = ${organizationId}
        AND tenant_id = ${tenantId}
        AND revoked_at IS NULL
        AND ${scope} = ANY(scope)
      LIMIT 1
    `;
    return rows.length > 0;
  }

  /**
   * Record merchant consent (§9.5.2 step 3). Fails if a live authorization
   * already exists for the pair — revoke first for scope changes.
   */
  async recordAuthorization(input: RecordAuthorizationInput): Promise<AuthorizationRow> {
    assertScopes(input.scope);
    const proof = JSON.stringify(input.consentProof ?? { kind: 'signed_form' });
    const legal = input.legalVersions ? JSON.stringify(input.legalVersions) : null;

    const rows = await prisma.$queryRaw<AuthorizationRow[]>`
      INSERT INTO agency_client_authorizations
        (organization_id, tenant_id, scope, consented_by, consent_proof, legal_versions)
      VALUES
        (${input.organizationId}, ${input.tenantId}, ${input.scope}::text[],
         ${input.consentedBy ?? null}, ${proof}::jsonb, ${legal}::jsonb)
      RETURNING *
    `;
    const row = rows[0];

    // §9.5.1 display cache — merchant-facing surfaces (badge, support path)
    // read this instead of joining the authorization table.
    await prisma.$executeRaw`
      UPDATE tenants
      SET metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({
        managedByAgency: true,
        agencyOrgId: input.organizationId,
      })}::jsonb,
          updated_at = now()
      WHERE id = ${input.tenantId}
    `;

    await mirrorToClaimActivity(input.tenantId, 'agency_authorization.accepted', {
      actor: input.consentedBy,
      agencyOrgId: input.organizationId,
      scope: input.scope,
      proof: input.consentProof?.kind,
    });

    void getPartnerWebhookService().publish({
      organizationId: input.organizationId,
      eventType: 'authorization.accepted',
      tenantId: input.tenantId,
      data: { scope: input.scope, proof: input.consentProof?.kind },
    });

    return row;
  }

  /** Merchant-initiated revocation (§9.5.2 step 5). */
  async revokeAuthorization(input: RevokeAuthorizationInput): Promise<number> {
    const revocation = JSON.stringify({
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.linkDisposition ? { link_disposition: input.linkDisposition } : {}),
    });
    const n = await prisma.$executeRaw`
      UPDATE agency_client_authorizations
      SET revoked_at = now(),
          revoked_by = ${input.revokedBy ?? null},
          revocation = ${revocation}::jsonb,
          updated_at = now()
      WHERE organization_id = ${input.organizationId}
        AND tenant_id = ${input.tenantId}
        AND revoked_at IS NULL
    `;
    if (n > 0) {
      // 'cleared' disposition ends the display cache; 'retained_read_only'
      // keeps the agency relationship visible (§9.5.2 step 5).
      if (input.linkDisposition === 'cleared') {
        await prisma.$executeRaw`
          UPDATE tenants
          SET metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({
            managedByAgency: false,
          })}::jsonb,
              updated_at = now()
          WHERE id = ${input.tenantId}
        `;
      }
      await mirrorToClaimActivity(input.tenantId, 'agency_authorization.revoked', {
        actor: input.revokedBy,
        agencyOrgId: input.organizationId,
        linkDisposition: input.linkDisposition,
      });
      void getPartnerWebhookService().publish({
        organizationId: input.organizationId,
        eventType: 'authorization.revoked',
        tenantId: input.tenantId,
        data: { linkDisposition: input.linkDisposition ?? null },
      });
    }
    return n;
  }

  /** All authorizations for an org (portal roster + admin view). */
  async listForOrg(organizationId: string): Promise<AuthorizationRow[]> {
    return prisma.$queryRaw<AuthorizationRow[]>`
      SELECT * FROM agency_client_authorizations
      WHERE organization_id = ${organizationId}
      ORDER BY revoked_at IS NULL DESC, consented_at DESC
    `;
  }

  /** All authorizations naming a tenant (merchant-facing "managed by" surfaces, §9.5.4). */
  async listForTenant(tenantId: string): Promise<AuthorizationRow[]> {
    return prisma.$queryRaw<AuthorizationRow[]>`
      SELECT * FROM agency_client_authorizations
      WHERE tenant_id = ${tenantId}
      ORDER BY revoked_at IS NULL DESC, consented_at DESC
    `;
  }

  /**
   * Merchant-initiated revoke of EVERY active authorization on the tenant,
   * across all agency orgs (§9.5.4 direct-transfer path — the merchant acts,
   * not the agency).
   */
  async revokeForTenant(tenantId: string, revokedBy: string | null = null,
                        reason: string | null = null, linkDisposition: string | null = null): Promise<number> {
    const affectedOrgs = await prisma.$queryRaw<{ organization_id: string }[]>`
      SELECT DISTINCT organization_id FROM agency_client_authorizations
      WHERE tenant_id = ${tenantId} AND revoked_at IS NULL
    `;
    const revocation = JSON.stringify({
      ...(reason ? { reason } : {}),
      ...(linkDisposition ? { link_disposition: linkDisposition } : {}),
    });
    const n = await prisma.$executeRaw`
      UPDATE agency_client_authorizations
      SET revoked_at = now(),
          revoked_by = ${revokedBy},
          revocation = ${revocation}::jsonb,
          updated_at = now()
      WHERE tenant_id = ${tenantId} AND revoked_at IS NULL
    `;
    if (n > 0) {
      await prisma.$executeRaw`
        UPDATE tenants
        SET metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({ managedByAgency: false })}::jsonb,
            updated_at = now()
        WHERE id = ${tenantId}
      `;
      await mirrorToClaimActivity(tenantId, 'agency_authorization.revoked', {
        actor: revokedBy,
        linkDisposition,
      });
      for (const o of affectedOrgs) {
        void getPartnerWebhookService().publish({
          organizationId: o.organization_id,
          eventType: 'authorization.revoked',
          tenantId,
          data: { linkDisposition: linkDisposition ?? null, initiatedBy: 'merchant' },
        });
      }
    }
    return n;
  }
}
