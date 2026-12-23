import { AdminApiSingleton } from '@/providers/base/AdminApiSingleton';
import { clientLogger } from '@/lib/client-logger';

export type ScanMetricsTimeRange = '1h' | '24h' | '7d' | '30d';

export interface ScanMetricsProviderStats {
  total: number;
  success: number;
  fail: number;
  avgLatency: number;
}

export interface ScanMetricsErrorRow {
  type: string;
  count: number;
  percentage: number;
}

export interface ScanMetricsTopTenant {
  tenantId: string;
  name: string;
  sessions: number;
  scans: number;
  committed: number;
  successRate: number;
}

export interface ScanMetricsRecentSession {
  id: string;
  status: string;
  device_type: string | null;
  scanned_count: number;
  committed_count: number;
  duplicate_count: number;
  started_at: string;
  completed_at: string | null;
  tenants?: { id: string; name: string } | null;
}

export interface ScanMetricsResponse {
  success: boolean;
  timeRange: string;
  stats: {
    sessions: {
      total: number;
      active: number;
      completed: number;
      cancelled: number;
      avgDurationMs: number;
    };
    scanning: {
      totalScanned: number;
      totalCommitted: number;
      totalDuplicates: number;
      scanSuccessRate: number;
      commitSuccessRate: number;
    };
    devices: Record<string, number>;
    enrichment: {
      total: number;
      cacheHitRate: number;
      byProvider: Record<string, ScanMetricsProviderStats>;
      errorBreakdown: ScanMetricsErrorRow[];
    };
    topTenants: ScanMetricsTopTenant[];
  };
  recentActivity: ScanMetricsRecentSession[];
}

class ScanMetricsService extends AdminApiSingleton {
  constructor() {
    super('admin-scan-metrics');
  }

  async getScanMetrics(timeRange: ScanMetricsTimeRange = '24h'): Promise<ScanMetricsResponse | null> {
    try {
      const result = await this.makeDefaultRequest(
        `/api/admin/scan-metrics?timeRange=${timeRange}`,
        {},
        `scan-metrics-${timeRange}`,
        0
      );
      return result.success ? (result.data as ScanMetricsResponse) : null;
    } catch (error) {
      clientLogger.error('[ScanMetricsService] Error fetching scan metrics:', { detail: error });
      return null;
    }
  }
}

export const scanMetricsService = new ScanMetricsService();
