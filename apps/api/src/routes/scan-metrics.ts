import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import { prisma } from '../prisma';
import { user_role } from '@prisma/client';
import { canViewAllTenants } from '../utils/platform-admin';
import { logger } from '../logger';

const router = Router();

// GET / - Get scan activity metrics
router.get('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    if (!canViewAllTenants(req.user as any)) {
      return res.status(403).json({ success: false, error: 'platform_access_required' });
    }

    const { timeRange = '24h' } = req.query;
    
    // Calculate time window
    const now = new Date();
    let startDate = new Date();
    
    switch (timeRange) {
      case '1h':
        startDate = new Date(now.getTime() - 60 * 60 * 1000);
        break;
      case '24h':
        startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        break;
      case '7d':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      default:
        startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }

    // Get session stats
    const sessions = await prisma.scan_sessions_list.findMany({
      where: {
        started_at: { gte: startDate },
      },
      select: {
        id: true,
        tenant_id: true,
        status: true,
        device_type: true,
        scanned_count: true,
        committed_count: true,
        duplicate_count: true,
        started_at: true,
        completed_at: true,
        tenants: {
          select: {
            name: true,
          },
        },
      },
    });

    const totalSessions = sessions.length;
    const activeSessions = sessions.filter(s => s.status === 'active').length;
    const completedSessions = sessions.filter(s => s.status === 'completed').length;
    const cancelledSessions = sessions.filter(s => s.status === 'cancelled').length;
    
    const totalScanned = sessions.reduce((sum, s) => sum + s.scanned_count, 0);
    const totalCommitted = sessions.reduce((sum, s) => sum + s.committed_count, 0);
    const totalDuplicates = sessions.reduce((sum, s) => sum + s.duplicate_count, 0);

    // Calculate average session duration for completed sessions
    const completedWithDuration = sessions.filter(s => s.completed_at && s.started_at);
    const avgDurationMs = completedWithDuration.length > 0
      ? completedWithDuration.reduce((sum, s) => {
          const duration = s.completed_at!.getTime() - s.started_at.getTime();
          return sum + duration;
        }, 0) / completedWithDuration.length
      : 0;

    // Device type breakdown
    const deviceBreakdown = sessions.reduce((acc, s) => {
      const device = s.device_type || 'unknown';
      acc[device] = (acc[device] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Get enrichment stats
    const enrichmentLogs = await prisma.barcode_lookup_log.findMany({
      where: {
        created_at: { gte: startDate },
      },
      select: {
        provider: true,
        status: true,
        latency_ms: true,
        error: true,
      },
    });

    const enrichmentTotal = enrichmentLogs.length;
    const enrichmentByProvider = enrichmentLogs.reduce((acc: Record<string, any>, log: any) => {
      const provider = log.provider || 'unknown';
      if (!acc[provider]) {
        acc[provider] = { total: 0, success: 0, fail: 0, avgLatency: 0 };
      }
      acc[provider].total++;
      if (log.status === 'success') {
        acc[provider].success++;
      } else {
        acc[provider].fail++;
      }
      return acc;
    }, {} as Record<string, { total: number; success: number; fail: number; avgLatency: number }>);

    // Calculate average latency per provider
    Object.keys(enrichmentByProvider).forEach(provider => {
      const logs = enrichmentLogs.filter((l: any) => l.provider === provider && l.latency_ms);
      if (logs.length > 0) {
        enrichmentByProvider[provider].avgLatency = 
          logs.reduce((sum: number, l: any) => sum + (l.latency_ms || 0), 0) / logs.length;
      }
    });

    // Calculate rates
    const scanSuccessRate = totalScanned > 0 
      ? ((totalScanned - totalDuplicates) / totalScanned * 100).toFixed(1)
      : '0';
    
    const commitSuccessRate = totalSessions > 0
      ? (completedSessions / totalSessions * 100).toFixed(1)
      : '0';

    // Cache providers are logged as memory_cache / database_cache (and a legacy 'cache')
    const cacheProviders = ['memory_cache', 'database_cache', 'cache'];
    const cacheHits = cacheProviders.reduce((sum, p) => sum + (enrichmentByProvider[p]?.success || 0), 0);
    const cacheHitRate = enrichmentTotal > 0
      ? (cacheHits / enrichmentTotal * 100).toFixed(1)
      : '0';

    // Enrichment error breakdown (non-success lookups grouped by error message / status)
    const errorAgg = new Map<string, number>();
    for (const log of enrichmentLogs) {
      if (log.status === 'success') continue;
      const label = (log.error || log.status || 'unknown').trim();
      const key = label.length > 80 ? `${label.slice(0, 80)}…` : label;
      errorAgg.set(key, (errorAgg.get(key) || 0) + 1);
    }
    const errorBreakdown = [...errorAgg.entries()]
      .map(([type, count]) => ({
        type,
        count,
        percentage: enrichmentTotal > 0 ? Math.round((count / enrichmentTotal) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    // Top tenants by scanning activity in the window
    const tenantAgg = new Map<string, { tenantId: string; name: string; sessions: number; scans: number; committed: number }>();
    for (const s of sessions) {
      const key = s.tenant_id;
      let t = tenantAgg.get(key);
      if (!t) {
        t = { tenantId: key, name: (s as any).tenants?.name || 'Unknown tenant', sessions: 0, scans: 0, committed: 0 };
        tenantAgg.set(key, t);
      }
      t.sessions++;
      t.scans += s.scanned_count;
      t.committed += s.committed_count;
    }
    const topTenants = [...tenantAgg.values()]
      .map(t => ({
        ...t,
        successRate: t.scans > 0 ? Math.round((t.committed / t.scans) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.scans - a.scans)
      .slice(0, 5);

    // Recent activity (last 10 sessions)
    const recentSessions = await prisma.scan_sessions_list.findMany({
      where: {
        started_at: { gte: startDate },
      },
      orderBy: { started_at: 'desc' },
      take: 10,
      select: {
        id: true,
        status: true,
        device_type: true,
        scanned_count: true,
        committed_count: true,
        duplicate_count: true,
        started_at: true,
        completed_at: true,
        tenants: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    return res.json({
      success: true,
      timeRange,
      stats: {
        sessions: {
          total: totalSessions,
          active: activeSessions,
          completed: completedSessions,
          cancelled: cancelledSessions,
          avgDurationMs: Math.round(avgDurationMs),
        },
        scanning: {
          totalScanned,
          totalCommitted,
          totalDuplicates,
          scanSuccessRate: parseFloat(scanSuccessRate),
          commitSuccessRate: parseFloat(commitSuccessRate),
        },
        devices: deviceBreakdown,
        enrichment: {
          total: enrichmentTotal,
          cacheHitRate: parseFloat(cacheHitRate),
          byProvider: enrichmentByProvider,
          errorBreakdown,
        },
        topTenants,
      },
      recentActivity: recentSessions,
    });
  } catch (error: any) {
    logger.error('[scan-metrics] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ success: false, error: 'internal_error', message: error.message });
  }
});

// GET /api/admin/scan-metrics/timeseries - Get time-series data for charts
router.get('/api/admin/scan-metrics/timeseries', authenticateToken, async (req: Request, res: Response) => {
  try {
    if (!canViewAllTenants(req.user as any)) {
      return res.status(403).json({ success: false, error: 'platform_access_required' });
    }

    const { timeRange = '24h', interval = '1h' } = req.query;
    
    // Calculate time window
    const now = new Date();
    let startDate = new Date();
    let bucketSize = 60 * 60 * 1000; // 1 hour in ms
    
    switch (timeRange) {
      case '24h':
        startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        bucketSize = 60 * 60 * 1000; // 1 hour
        break;
      case '7d':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        bucketSize = 6 * 60 * 60 * 1000; // 6 hours
        break;
      case '30d':
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        bucketSize = 24 * 60 * 60 * 1000; // 1 day
        break;
    }

    // Get all sessions in range
    const sessions = await prisma.scan_sessions_list.findMany({
      where: {
        started_at: { gte: startDate },
      },
      select: {
        started_at: true,
        completed_at: true,
        status: true,
        scanned_count: true,
        committed_count: true,
      },
    });

    // Create time buckets
    const buckets: Record<string, any> = {};
    const startTime = startDate.getTime();
    const endTime = now.getTime();
    
    for (let time = startTime; time <= endTime; time += bucketSize) {
      const bucketKey = new Date(time).toISOString();
      buckets[bucketKey] = {
        timestamp: bucketKey,
        sessionsStarted: 0,
        sessionsCompleted: 0,
        itemsScanned: 0,
        itemsCommitted: 0,
      };
    }

    // Fill buckets with data
    sessions.forEach((session: any) => {
      const bucketTime = Math.floor(session.started_at.getTime() / bucketSize) * bucketSize;
      const bucketKey = new Date(bucketTime).toISOString();
      
      if (buckets[bucketKey]) {
        buckets[bucketKey].sessionsStarted++;
        buckets[bucketKey].itemsScanned += session.scanned_count;
        
        if (session.status === 'completed') {
          buckets[bucketKey].sessionsCompleted++;
          buckets[bucketKey].itemsCommitted += session.committed_count;
        }
      }
    });

    const timeseries = Object.values(buckets);

    return res.json({
      success: true,
      timeRange,
      interval,
      data: timeseries,
    });
  } catch (error: any) {
    logger.error('[scan-metrics/timeseries] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ success: false, error: 'internal_error', message: error.message });
  }
});

export default router;
