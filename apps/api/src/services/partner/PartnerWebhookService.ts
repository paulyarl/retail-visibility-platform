/**
 * PartnerWebhookService — outbound event delivery for agency orgs (§9.1
 * `POST /api/partner/webhooks`).
 *
 * Two halves:
 *   - Registry: register/list/delete/rotate endpoints (HTTPS only, curated
 *     event vocabulary + '*' wildcard, 10-endpoint cap per org).
 *   - Delivery: `publish` inserts a pending delivery row per matching active
 *     endpoint — it never performs HTTP and never throws, so emit sites stay
 *     fire-and-forget on the consent/link write paths. The
 *     partner-webhook-delivery job POSTs due rows with an HMAC signature
 *     (X-VisibleShelf-Signature: sha256=<hmac of raw body>) and exponential
 *     backoff.
 */

import crypto from 'crypto';
import { prisma } from '../../prisma';
import { logger } from '../../logger';

export const PARTNER_WEBHOOK_EVENTS = [
  'client.linked',              // consent-handshake acceptance (invite path)
  'client.claimed',             // agency-initiated claim completed
  'client.unlinked',            // org link cleared after revocation
  'authorization.accepted',     // canonical consent recorded
  'authorization.revoked',      // merchant or agency revoked consent
  'features.changed',           // §4.2 grant/revoke on a member tenant
] as const;
export type PartnerWebhookEvent = (typeof PARTNER_WEBHOOK_EVENTS)[number];

const MAX_ENDPOINTS_PER_ORG = 10;
const MAX_ATTEMPTS = 5;
/** Backoff per attempt index (1..5): 1m, 5m, 15m, 1h. */
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
const DELIVERY_TIMEOUT_MS = 15_000;

export interface EndpointRow {
  id: string;
  organization_id: string;
  url: string;
  events: string[];
  status: string;
  disabled_reason: string | null;
  created_at: string;
  updated_at: string;
}

function mintSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

function sign(secret: string, body: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

let instance: PartnerWebhookService | null = null;
export function getPartnerWebhookService(): PartnerWebhookService {
  if (!instance) instance = new PartnerWebhookService();
  return instance;
}
/** Test hook. */
export function resetPartnerWebhookService(): void {
  instance = null;
}

export class PartnerWebhookService {
  async registerEndpoint(input: {
    organizationId: string;
    url: string;
    events: string[];
    createdBy?: string;
  }): Promise<{ ok: boolean; error?: string; endpoint?: EndpointRow; signingSecret?: string }> {
    const url = (input.url || '').trim();
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, error: 'invalid_url' };
    }
    if (parsed.protocol !== 'https:') return { ok: false, error: 'https_required' };

    const events = (input.events || []).filter(Boolean);
    if (!events.length) return { ok: false, error: 'events_required' };
    const bad = events.filter((e) => e !== '*' && !(PARTNER_WEBHOOK_EVENTS as readonly string[]).includes(e));
    if (bad.length) return { ok: false, error: `invalid_event:${bad.join(',')}` };

    const countRows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*)::bigint AS n FROM partner_webhook_endpoints
      WHERE organization_id = ${input.organizationId} AND status = 'active'
    `;
    if (Number(countRows[0]?.n ?? 0) >= MAX_ENDPOINTS_PER_ORG) {
      return { ok: false, error: 'endpoint_limit_reached' };
    }

    const secret = mintSecret();
    try {
      const rows = await prisma.$queryRaw<EndpointRow[]>`
        INSERT INTO partner_webhook_endpoints (organization_id, url, signing_secret, events, created_by)
        VALUES (${input.organizationId}, ${url}, ${secret}, ${events}::text[], ${input.createdBy ?? null})
        RETURNING id, organization_id, url, events, status, disabled_reason, created_at, updated_at
      `;
      return { ok: true, endpoint: rows[0], signingSecret: secret };
    } catch (err: any) {
      if (String(err?.code) === '23505' || String(err?.message || '').includes('partner_webhook_endpoints_url_unique')) {
        return { ok: false, error: 'endpoint_exists' };
      }
      throw err;
    }
  }

  async listEndpoints(organizationId: string): Promise<EndpointRow[]> {
    return prisma.$queryRaw<EndpointRow[]>`
      SELECT id, organization_id, url, events, status, disabled_reason, created_at, updated_at
      FROM partner_webhook_endpoints
      WHERE organization_id = ${organizationId}
      ORDER BY created_at DESC
    `;
  }

  async deleteEndpoint(organizationId: string, endpointId: string): Promise<{ ok: boolean; error?: string }> {
    const n = await prisma.$executeRaw`
      DELETE FROM partner_webhook_endpoints
      WHERE id = ${endpointId}::uuid AND organization_id = ${organizationId}
    `;
    return n ? { ok: true } : { ok: false, error: 'endpoint_not_found' };
  }

  async rotateSecret(organizationId: string, endpointId: string): Promise<{ ok: boolean; error?: string; signingSecret?: string }> {
    const secret = mintSecret();
    const n = await prisma.$executeRaw`
      UPDATE partner_webhook_endpoints
      SET signing_secret = ${secret}, updated_at = now()
      WHERE id = ${endpointId}::uuid AND organization_id = ${organizationId}
    `;
    return n ? { ok: true, signingSecret: secret } : { ok: false, error: 'endpoint_not_found' };
  }

  /**
   * Emit an event to an org's matching endpoints. Insert-only — HTTP delivery
   * is the job's job. Never throws: emit sites are on consent/link write
   * paths that must not fail because a webhook row couldn't be written.
   */
  async publish(input: {
    organizationId: string;
    eventType: PartnerWebhookEvent;
    tenantId?: string;
    data?: Record<string, any>;
  }): Promise<number> {
    try {
      const endpoints = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM partner_webhook_endpoints
        WHERE organization_id = ${input.organizationId}
          AND status = 'active'
          AND (${input.eventType} = ANY(events) OR '*' = ANY(events))
      `;
      if (!endpoints.length) return 0;

      const payload = JSON.stringify({
        type: input.eventType,
        organization_id: input.organizationId,
        tenant_id: input.tenantId ?? null,
        occurred_at: new Date().toISOString(),
        data: input.data ?? {},
      });
      for (const ep of endpoints) {
        await prisma.$executeRaw`
          INSERT INTO partner_webhook_deliveries (endpoint_id, organization_id, event_type, payload)
          VALUES (${ep.id}::uuid, ${input.organizationId}, ${input.eventType}, ${payload}::jsonb)
        `;
      }
      return endpoints.length;
    } catch (err) {
      logger.warn('[PartnerWebhook] publish failed', undefined, {
        organizationId: input.organizationId,
        eventType: input.eventType,
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return 0;
    }
  }

  /**
   * The delivery worker — POSTs due pending deliveries with the HMAC
   * signature headers, retries with backoff, terminal 'failed' after
   * MAX_ATTEMPTS.
   */
  async deliverDue(limit = 50): Promise<{ delivered: number; retried: number; failed: number }> {
    const due = await prisma.$queryRaw<{
      id: string; endpoint_id: string; url: string; signing_secret: string;
      payload: any; attempts: number;
    }[]>`
      SELECT d.id, d.endpoint_id, d.attempts, d.payload,
             e.url, e.signing_secret
      FROM partner_webhook_deliveries d
      JOIN partner_webhook_endpoints e ON e.id = d.endpoint_id
      WHERE d.status = 'pending' AND d.next_attempt_at <= now() AND e.status = 'active'
      ORDER BY d.next_attempt_at
      LIMIT ${limit}
    `;

    let delivered = 0;
    let retried = 0;
    let failed = 0;

    for (const d of due) {
      const body = JSON.stringify(d.payload);
      const attempt = d.attempts + 1;
      try {
        const res = await fetch(d.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-VisibleShelf-Signature': `sha256=${sign(d.signing_secret, body)}`,
            'X-VisibleShelf-Delivery': d.id,
          },
          body,
          signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
        });
        if (res.ok) {
          await prisma.$executeRaw`
            UPDATE partner_webhook_deliveries
            SET status = 'delivered', attempts = ${attempt}, response_status = ${res.status},
                delivered_at = now(), last_error = NULL
            WHERE id = ${d.id}::uuid
          `;
          delivered++;
        } else {
          await this.markAttempt(d.id, attempt, res.status, `http_${res.status}`);
          attempt >= MAX_ATTEMPTS ? failed++ : retried++;
        }
      } catch (err: any) {
        await this.markAttempt(d.id, attempt, null, err?.message || String(err));
        attempt >= MAX_ATTEMPTS ? failed++ : retried++;
      }
    }

    return { delivered, retried, failed };
  }

  private async markAttempt(deliveryId: string, attempt: number, status: number | null, error: string): Promise<void> {
    const terminal = attempt >= MAX_ATTEMPTS;
    const nextAt = terminal ? null : new Date(Date.now() + (RETRY_DELAYS_MS[attempt - 1] ?? 60 * 60_000));
    await prisma.$executeRaw`
      UPDATE partner_webhook_deliveries
      SET status = ${terminal ? 'failed' : 'pending'},
          attempts = ${attempt},
          response_status = ${status},
          last_error = ${error.slice(0, 500)},
          next_attempt_at = ${nextAt}
      WHERE id = ${deliveryId}::uuid
    `;
  }

  /** Endpoint's recent deliveries — the portal's delivery log. */
  async listDeliveries(organizationId: string, endpointId: string, limit = 50): Promise<any[]> {
    return prisma.$queryRaw<any[]>`
      SELECT d.id, d.event_type, d.status, d.attempts, d.response_status,
             d.last_error, d.next_attempt_at, d.created_at, d.delivered_at
      FROM partner_webhook_deliveries d
      JOIN partner_webhook_endpoints e ON e.id = d.endpoint_id
      WHERE d.endpoint_id = ${endpointId}::uuid AND e.organization_id = ${organizationId}
      ORDER BY d.created_at DESC
      LIMIT ${limit}
    `;
  }
}
