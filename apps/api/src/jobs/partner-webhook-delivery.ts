/**
 * Partner Webhook Delivery Job (AGENCY_ENGAGEMENT_SPEC §9.1)
 *
 * POSTs due `partner_webhook_deliveries` rows to their registered endpoints
 * (HMAC-signed body, exponential backoff, 5 attempts). Runs every 60s — the
 * emit path is insert-only, so this job is the only HTTP actor.
 */

import { getPartnerWebhookService } from '../services/partner/PartnerWebhookService';
import { scheduleJob } from './registry';
import { logger } from '../logger';

const JOB_NAME = 'partner-webhook-delivery';
const TICK_MS = 60_000;

export async function deliverPartnerWebhooks(): Promise<{ delivered: number; retried: number; failed: number }> {
  const result = await getPartnerWebhookService().deliverDue(50);
  if (result.delivered || result.retried || result.failed) {
    logger.info(`[PartnerWebhookDelivery] delivered=${result.delivered} retried=${result.retried} failed=${result.failed}`);
  }
  return result;
}

export function startPartnerWebhookDeliveryJob(): void {
  scheduleJob({
    name: JOB_NAME,
    description: 'Delivers pending partner webhook events with HMAC signature + backoff',
    scheduleLabel: 'every 60 seconds',
    envDisableVar: 'DISABLE_PARTNER_WEBHOOK_DELIVERY_JOB',
    computeNextDelay: () => TICK_MS,
    handler: async () => { await deliverPartnerWebhooks(); },
  });
}
