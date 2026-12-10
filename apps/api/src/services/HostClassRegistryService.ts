/**
 * HostClassRegistryService — operator-extensible host classification (migration 385)
 *
 * The sync classifiers in triage/website-host-classification.ts never do IO —
 * they read code constants ∪ a module-level cache. This service owns the
 * cache lifecycle:
 *
 *   - warmHostCache() loads active registry rows into the cache. Idempotent,
 *     cheap (one small SELECT), safe to call before every extraction run.
 *   - registerHost / setActive write the registry then re-warm the cache
 *     synchronously, so a newly registered host classifies immediately in
 *     this process.
 *
 * Other instances (Fly primary vs Railway standby) pick up registrations on
 * their next warm — captures and triage evaluations warm per-run, so drift
 * is bounded by invocation cadence, not deploys.
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { randomUUID } from 'crypto';
import { mergeHostRegistryCache, hostnameOf } from './triage/website-host-classification';

export const HOST_CLASSES = ['builder_subdomain', 'social_platform'] as const;
export type HostClass = (typeof HOST_CLASSES)[number];

export class HostClassRegistryService extends BaseService {
  private static instance: HostClassRegistryService;

  private constructor() {
    super();
  }

  static getInstance(): HostClassRegistryService {
    if (!HostClassRegistryService.instance) {
      HostClassRegistryService.instance = new HostClassRegistryService();
    }
    return HostClassRegistryService.instance;
  }

  /**
   * Load active registry rows into the classification cache. Best-effort:
   * a DB failure leaves the previous cache (or bare constants) in place —
   * classification degrades to the floor, never breaks.
   */
  async warmHostCache(ctx?: RequestCtx): Promise<number> {
    try {
      const rows = await this.prisma.mkt_host_class_registry.findMany({
        where: { active: true },
        select: { host: true, host_class: true },
      });
      mergeHostRegistryCache(rows);
      return rows.length;
    } catch (err) {
      logger.warn('Host classification cache warm failed — constants floor applies', ctx, {
        error: (err as Error).message,
      });
      return 0;
    }
  }

  async listHosts(ctx?: RequestCtx): Promise<any[]> {
    return this.prisma.mkt_host_class_registry.findMany({
      orderBy: [{ host_class: 'asc' }, { host: 'asc' }],
    });
  }

  /**
   * Register a host. Hosts are normalized to lowercase bare suffix entries
   * (scheme/www/path stripped — 'https://www.ueniweb.com/x' → 'ueniweb.com').
   * Re-registering an existing host updates its class/notes and reactivates.
   */
  async registerHost(input: {
    host: string;
    host_class: HostClass;
    notes?: string | null;
    first_seen_campaign_id?: string | null;
    added_by?: string | null;
  }, ctx?: RequestCtx): Promise<any> {
    // Normalize: accept a full URL or bare host, store the bare suffix entry.
    const normalized = hostnameOf(input.host) ?? input.host.toLowerCase().trim().replace(/^www\./, '');
    if (!normalized || normalized.length < 3 || !normalized.includes('.')) {
      const err: any = new Error(`Invalid host entry: ${input.host}`);
      err.status = 400;
      throw err;
    }
    const row = await this.prisma.mkt_host_class_registry.upsert({
      where: { host: normalized },
      create: {
        id: `hcr_${randomUUID().replace(/-/g, '').slice(0, 20)}`,
        host: normalized,
        host_class: input.host_class,
        notes: input.notes ?? null,
        first_seen_campaign_id: input.first_seen_campaign_id ?? null,
        added_by: input.added_by ?? null,
      },
      update: {
        host_class: input.host_class,
        notes: input.notes ?? undefined,
        active: true,
        updated_at: new Date(),
      },
    });
    await this.warmHostCache(ctx);
    logger.info('Host registered in classification registry', ctx, {
      host: normalized, host_class: input.host_class,
    });
    return row;
  }

  async setActive(id: string, active: boolean, ctx?: RequestCtx): Promise<any> {
    const row = await this.prisma.mkt_host_class_registry.update({
      where: { id },
      data: { active, updated_at: new Date() },
    });
    await this.warmHostCache(ctx);
    logger.info(active ? 'Host registry entry reactivated' : 'Host registry entry deactivated', ctx, { id, host: row.host });
    return row;
  }
}

export default HostClassRegistryService;
