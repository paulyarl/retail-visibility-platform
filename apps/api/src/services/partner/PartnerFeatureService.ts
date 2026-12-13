/**
 * PartnerFeatureService — §4.2 per-client feature grants.
 *
 * Agency controls each client's capabilities by writing
 * `tenant_feature_purchases` rows on the member tenant (never the hero):
 *   source='agency_grant', metadata={ grantedBy, organizationId, reason }.
 * Revocation cancels the row (status='cancelled' — there is no 'voided').
 * The (tenant_id, feature_key) unique key means a re-grant must reactivate
 * the existing row, not insert a second one.
 *
 * Callers gate on `PartnerConsentService.hasScope(org, tenant, 'billing')` —
 * grants move the wholesale ledger, so they ride the billing consent scope.
 * EffectiveCapabilityResolver already merges tier bag + purchases — no
 * resolver changes needed.
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { getPartnerWebhookService } from './PartnerWebhookService';

export interface SetFeaturesInput {
  organizationId: string;
  tenantId: string;
  grants?: string[];
  revocations?: string[];
  grantedBy?: string;
  reason?: string;
}

export interface SetFeaturesResult {
  granted: string[];
  reactivated: string[];
  alreadyExists: string[];
  revoked: string[];
  invalid: string[];
}

let instance: PartnerFeatureService | null = null;
export function getPartnerFeatureService(): PartnerFeatureService {
  if (!instance) instance = new PartnerFeatureService();
  return instance;
}
/** Test hook. */
export function resetPartnerFeatureService(): void {
  instance = null;
}

export class PartnerFeatureService {
  /** Which of the requested keys exist in features_list (active only)? */
  async validKeys(keys: string[]): Promise<Set<string>> {
    if (!keys.length) return new Set();
    const rows = await prisma.features_list.findMany({
      where: { key: { in: keys }, is_active: true },
      select: { key: true },
    });
    return new Set(rows.map((r) => r.key));
  }

  async setFeatures(input: SetFeaturesInput): Promise<SetFeaturesResult> {
    const grants = [...new Set(input.grants ?? [])];
    const revocations = [...new Set(input.revocations ?? [])];
    const result: SetFeaturesResult = {
      granted: [], reactivated: [], alreadyExists: [], revoked: [], invalid: [],
    };

    const requested = [...new Set([...grants, ...revocations])];
    const valid = await this.validKeys(requested);
    result.invalid = requested.filter((k) => !valid.has(k));

    const grantSet = grants.filter((k) => valid.has(k));
    const revokeSet = revocations.filter((k) => valid.has(k));

    const existing = await prisma.tenant_feature_purchases.findMany({
      where: { tenant_id: input.tenantId, feature_key: { in: [...grantSet, ...revokeSet] } },
      select: { feature_key: true, status: true },
    });
    const byKey = new Map(existing.map((r) => [r.feature_key, r.status]));

    for (const key of grantSet) {
      const status = byKey.get(key);
      if (status === 'active') {
        result.alreadyExists.push(key);
      } else if (status) {
        // Re-grant reactivates the existing row (unique tenant+key).
        await prisma.tenant_feature_purchases.updateMany({
          where: { tenant_id: input.tenantId, feature_key: key },
          data: {
            status: 'active',
            expires_at: null,
            metadata: {
              grantedBy: input.grantedBy,
              organizationId: input.organizationId,
              reason: input.reason,
              reactivatedAt: new Date().toISOString(),
            },
          },
        });
        result.reactivated.push(key);
      } else {
        await prisma.tenant_feature_purchases.create({
          data: {
            tenant_id: input.tenantId,
            feature_key: key,
            source: 'agency_grant',
            status: 'active',
            metadata: {
              grantedBy: input.grantedBy,
              organizationId: input.organizationId,
              reason: input.reason,
            },
          },
        });
        result.granted.push(key);
      }
    }

    for (const key of revokeSet) {
      const status = byKey.get(key);
      if (status && status !== 'cancelled') {
        await prisma.tenant_feature_purchases.updateMany({
          where: { tenant_id: input.tenantId, feature_key: key, status: { not: 'cancelled' } },
          data: {
            status: 'cancelled',
            metadata: {
              revokedBy: input.grantedBy,
              revokedReason: input.reason,
              revokedAt: new Date().toISOString(),
            },
          },
        });
        result.revoked.push(key);
      }
    }

    if (result.granted.length || result.reactivated.length || result.revoked.length) {
      logger.info('[PartnerFeature] setFeatures', undefined, {
        tenantId: input.tenantId,
        organizationId: input.organizationId,
        granted: result.granted,
        reactivated: result.reactivated,
        revoked: result.revoked,
      });
      void getPartnerWebhookService().publish({
        organizationId: input.organizationId,
        eventType: 'features.changed',
        tenantId: input.tenantId,
        data: { granted: result.granted, reactivated: result.reactivated, revoked: result.revoked },
      });
    }
    return result;
  }
}
