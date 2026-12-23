/**
 * Agency API v1 (AGENCY_ENGAGEMENT_SPEC §9.1) — the machine-facing partner
 * surface. Bearer-credential auth via `partner_api_keys` (migration 414):
 * `Authorization: Bearer vsa_…` or `X-Api-Key: vsa_…`.
 *
 * Read + webhook-manage scope only — merchant provisioning and feature
 * writes stay on the session-auth `/api/partner/*` surface (consent requires
 * an authenticated human on both sides).
 *
 *   GET  /roster                       — linked client tenants + consent scopes
 *   GET  /analytics?period=YYYY-MM     — ledger/funnel aggregates (§9.4)
 *   GET  /webhooks                     — registered endpoints
 *   POST /webhooks                     — register an endpoint (secret once)
 *   DELETE /webhooks/:id               — remove an endpoint
 *   GET  /webhooks/:id/deliveries      — delivery log
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { getPartnerApiKeyService } from '../services/partner/PartnerApiKeyService';
import { andVisibleLocationTenants } from '../utils/seed-tenant-visibility';
import { getPartnerAnalyticsService } from '../services/partner/PartnerAnalyticsService';
import { getPartnerWebhookService, PARTNER_WEBHOOK_EVENTS } from '../services/partner/PartnerWebhookService';
import { logger } from '../logger';

const router = Router();

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'period must be YYYY-MM');

const registerWebhookSchema = z.object({
  url: z.string().url().max(2048),
  events: z.array(z.string().max(64)).min(1).max(16),
});

/** Bearer credential → agency org. Attaches req.agencyOrgId or 401s. */
async function requireAgencyKey(req: Request, res: Response, next: NextFunction) {
  const header = (req.headers.authorization || '').replace(/^bearer\s+/i, '').trim();
  const key = header || (req.headers['x-api-key'] as string | undefined)?.trim() || '';
  const resolved = key ? await getPartnerApiKeyService().resolve(key) : null;
  if (!resolved) {
    return res.status(401).json({ success: false, error: 'invalid_api_key' });
  }
  (req as any).agencyOrgId = resolved.organizationId;
  next();
}

router.use(requireAgencyKey);

router.get('/roster', async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).agencyOrgId;
    const tenants = await prisma.tenants.findMany({
      // Unclaimed seeds aren't clients yet — their home is the seeds cockpit.
      where: andVisibleLocationTenants({ organization_id: orgId }),
      select: { id: true, name: true, slug: true, metadata: true, subscription_status: true, subscription_tier: true, trial_ends_at: true, is_demo: true },
      orderBy: { created_at: 'asc' },
    });
    const authorizations = await prisma.$queryRaw<{ tenant_id: string; scope: string[] }[]>`
      SELECT tenant_id, scope FROM agency_client_authorizations
      WHERE organization_id = ${orgId} AND revoked_at IS NULL
    `;
    const scopeByTenant = new Map(authorizations.map((a) => [a.tenant_id, a.scope]));
    res.json({ success: true, merchants: tenants.map((t) => ({ ...t, consentScopes: scopeByTenant.get(t.id) ?? [] })) });
  } catch (error) {
    logger.error('[AgencyApi] roster failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).agencyOrgId;
    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    if (period !== undefined) {
      const parsed = periodSchema.safeParse(period);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: 'invalid_period' });
      }
    }
    res.json({ success: true, analytics: await getPartnerAnalyticsService().resolve(orgId, period) });
  } catch (error) {
    logger.error('[AgencyApi] analytics failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

router.get('/webhooks', async (req: Request, res: Response) => {
  try {
    const endpoints = await getPartnerWebhookService().listEndpoints((req as any).agencyOrgId);
    res.json({ success: true, endpoints, events: PARTNER_WEBHOOK_EVENTS });
  } catch (error) {
    logger.error('[AgencyApi] list webhooks failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

router.post('/webhooks', async (req: Request, res: Response) => {
  try {
    const parsed = registerWebhookSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const result = await getPartnerWebhookService().registerEndpoint({
      organizationId: (req as any).agencyOrgId,
      url: parsed.data.url,
      events: parsed.data.events,
      createdBy: 'agency_api',
    });
    if (!result.ok) {
      const status = result.error === 'endpoint_exists' ? 409 : result.error === 'endpoint_limit_reached' ? 429 : 400;
      return res.status(status).json({ success: false, error: result.error });
    }
    res.status(201).json({ success: true, endpoint: result.endpoint, signingSecret: result.signingSecret });
  } catch (error) {
    logger.error('[AgencyApi] register webhook failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

router.delete('/webhooks/:endpointId', async (req: Request, res: Response) => {
  try {
    const result = await getPartnerWebhookService().deleteEndpoint((req as any).agencyOrgId, req.params.endpointId);
    if (!result.ok) return res.status(404).json({ success: false, error: result.error });
    res.json({ success: true });
  } catch (error) {
    logger.error('[AgencyApi] delete webhook failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

router.get('/webhooks/:endpointId/deliveries', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const deliveries = await getPartnerWebhookService().listDeliveries((req as any).agencyOrgId, req.params.endpointId, limit);
    res.json({ success: true, deliveries });
  } catch (error) {
    logger.error('[AgencyApi] deliveries failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

export default router;
