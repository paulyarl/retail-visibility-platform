/**
 * Presence Toggle Service
 *
 * Proxy/orchestration service for the tenant "presence" toggle — the
 * single-action counterpart of the seed `silenced` pattern. One call flips
 * both legs of public presence:
 *
 *   1. directory publication state  (via DirectoryPublicationService)
 *   2. tenant location status       (active <-> inactive)
 *
 * Semantics:
 * - pause():  location_status -> 'inactive', directory unpublished. The
 *   pre-pause publication state is remembered in tenants.metadata
 *   (.presence_pause) so resume() restores exactly what pause() removed —
 *   a tenant that was never published is never auto-published.
 * - resume(): location_status -> 'active', directory re-published only when
 *   it was published at pause time. Publication validation failures (e.g.
 *   incomplete profile) never block reactivation; they are reported on the
 *   result instead.
 *
 * Both actions write location_status_logs entries (same table the status
 * history page reads) and invalidate tenant caches.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { DirectoryPublicationService } from './DirectoryPublicationService';
import { invalidateAllTenantCaches } from '../utils/tenant-cache-invalidation';

const PRESENCE_PAUSE_KEY = 'presence_pause';

export interface PresenceState {
  locationStatus: string;
  directoryPublished: boolean;
  paused: boolean;
  pausedAt?: string | null;
}

export interface PresenceToggleResult {
  success: boolean;
  error?: string;
  state?: PresenceState;
  /** Present on resume when re-publication was attempted but blocked. */
  publishWarning?: string;
}

interface PresencePauseMemory {
  paused_at: string;
  was_published: boolean;
  previous_status: string;
}

function readPauseMemory(metadata: any): PresencePauseMemory | null {
  const mem = metadata?.[PRESENCE_PAUSE_KEY];
  if (!mem || typeof mem !== 'object') return null;
  return {
    paused_at: typeof mem.paused_at === 'string' ? mem.paused_at : new Date().toISOString(),
    was_published: mem.was_published === true,
    previous_status: typeof mem.previous_status === 'string' ? mem.previous_status : 'active',
  };
}

export class PresenceToggleService {
  static async getState(tenantId: string): Promise<PresenceState | null> {
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { location_status: true, metadata: true },
    });
    if (!tenant) return null;
    const memory = readPauseMemory(tenant.metadata);
    const directoryPublished = await DirectoryPublicationService.isPublished(tenantId);
    return {
      locationStatus: tenant.location_status,
      directoryPublished,
      paused: memory !== null,
      pausedAt: memory?.paused_at ?? null,
    };
  }

  /**
   * Pause public presence: unpublish the directory listing and move the
   * location to 'inactive' in one action, remembering the prior state.
   */
  static async pause(tenantId: string, changedBy?: string, reason?: string): Promise<PresenceToggleResult> {
    try {
      const tenant = await prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { location_status: true, metadata: true },
      });
      if (!tenant) {
        return { success: false, error: 'tenant_not_found' };
      }

      const wasPublished = await DirectoryPublicationService.isPublished(tenantId);
      const alreadyPaused = tenant.location_status === 'inactive' && !wasPublished;

      if (!alreadyPaused) {
        // Remember exactly what pause removes so resume can restore it.
        const metadata = { ...(tenant.metadata as Record<string, any> | null ?? {}) };
        const memory: PresencePauseMemory = {
          paused_at: new Date().toISOString(),
          was_published: wasPublished,
          previous_status: tenant.location_status,
        };
        metadata[PRESENCE_PAUSE_KEY] = memory;

        const oldStatus = tenant.location_status;
        await prisma.tenants.update({
          where: { id: tenantId },
          data: {
            location_status: 'inactive',
            status_changed_at: new Date(),
            metadata,
          },
        });

        await prisma.location_status_logs.create({
          data: {
            tenant_id: tenantId,
            old_status: oldStatus as any,
            new_status: 'inactive',
            changed_by: changedBy ?? null,
            reason: reason ?? 'Presence paused — directory unpublished and location set inactive',
          },
        });

        await DirectoryPublicationService.unpublish(tenantId);
        await invalidateAllTenantCaches(tenantId);
      }

      const state = await PresenceToggleService.getState(tenantId);
      return { success: true, state: state ?? undefined };
    } catch (error: any) {
      logger.error('[PresenceToggleService.pause] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, error: 'pause_failed' };
    }
  }

  /**
   * Resume public presence: reactivate the location and re-publish the
   * directory listing only when it was published at pause time.
   */
  static async resume(tenantId: string, changedBy?: string): Promise<PresenceToggleResult> {
    try {
      const tenant = await prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { location_status: true, metadata: true },
      });
      if (!tenant) {
        return { success: false, error: 'tenant_not_found' };
      }

      const memory = readPauseMemory(tenant.metadata);
      const metadata = { ...(tenant.metadata as Record<string, any> | null ?? {}) };
      delete metadata[PRESENCE_PAUSE_KEY];

      if (tenant.location_status !== 'active') {
        const oldStatus = tenant.location_status;
        await prisma.tenants.update({
          where: { id: tenantId },
          data: {
            location_status: 'active',
            status_changed_at: new Date(),
            metadata,
          },
        });

        await prisma.location_status_logs.create({
          data: {
            tenant_id: tenantId,
            old_status: oldStatus as any,
            new_status: 'active',
            changed_by: changedBy ?? null,
            reason: 'Presence resumed — location reactivated',
          },
        });
      } else {
        // Already active — still clear the pause memory.
        await prisma.tenants.update({
          where: { id: tenantId },
          data: { metadata },
        });
      }

      // Re-publish only when the listing was live at pause time. Publication
      // is best-effort: validation failures never block reactivation.
      let publishWarning: string | undefined;
      if (memory?.was_published) {
        const publishResult = await DirectoryPublicationService.publish(tenantId);
        if (!publishResult.success) {
          publishWarning = publishResult.error === 'incomplete_profile'
            ? `Directory listing was not re-published: missing ${(publishResult.missingFields || []).join(', ')}.`
            : 'Directory listing was not re-published.';
          logger.warn(`[PresenceToggleService.resume] Re-publish failed for tenant ${tenantId}: ${publishResult.error}`);
        }
      }

      await invalidateAllTenantCaches(tenantId);

      const state = await PresenceToggleService.getState(tenantId);
      return { success: true, state: state ?? undefined, publishWarning };
    } catch (error: any) {
      logger.error('[PresenceToggleService.resume] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      return { success: false, error: 'resume_failed' };
    }
  }
}

export default PresenceToggleService;
