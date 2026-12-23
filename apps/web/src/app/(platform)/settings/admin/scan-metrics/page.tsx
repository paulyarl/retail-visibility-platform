'use client';

import { useState, useEffect, useCallback } from 'react';
import PageHeader, { Icons } from '@/components/PageHeader';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui';
import { BarChart3, TrendingUp, Clock, CheckCircle, AlertCircle, Activity } from 'lucide-react';
import { scanMetricsService, ScanMetricsResponse, ScanMetricsTimeRange } from '@/services/ScanMetricsService';

const TIME_RANGES: Array<{ key: ScanMetricsTimeRange; label: string; days: number }> = [
  { key: '1h', label: '1h', days: 1 },
  { key: '24h', label: '24h', days: 1 },
  { key: '7d', label: '7d', days: 7 },
  { key: '30d', label: '30d', days: 30 },
];

const formatDuration = (ms: number) => {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.round((ms % 60000) / 1000);
  return `${m}m ${s}s`;
};

export default function ScanMetricsPage() {
  const [metrics, setMetrics] = useState<ScanMetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<ScanMetricsTimeRange>('24h');

  const load = useCallback(async (range: ScanMetricsTimeRange) => {
    setLoading(true);
    setError(null);
    const data = await scanMetricsService.getScanMetrics(range);
    if (data) {
      setMetrics(data);
    } else {
      setMetrics(null);
      setError('Unable to load scan metrics. Platform admin access is required.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load(timeRange);
  }, [timeRange, load]);

  const daysInRange = TIME_RANGES.find(r => r.key === timeRange)?.days ?? 1;
  const stats = metrics?.stats;
  const topTenants = stats?.topTenants ?? [];
  const errorBreakdown = stats?.enrichment.errorBreakdown ?? [];
  const maxTenantScans = topTenants.length > 0 ? Math.max(...topTenants.map(t => t.scans), 1) : 1;
  const maxErrorPct = errorBreakdown.length > 0 ? Math.max(...errorBreakdown.map(e => e.percentage), 1) : 1;

  const rangeSelector = (
    <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
      {TIME_RANGES.map(r => (
        <button
          key={r.key}
          onClick={() => setTimeRange(r.key)}
          className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
            timeRange === r.key
              ? 'bg-gray-900 text-white'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Scan Metrics"
          description="View scanning activity, success rates, and API performance"
          icon={Icons.Admin}
          actions={rangeSelector}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-6">
                <div className="h-4 bg-gray-200 rounded mb-2"></div>
                <div className="h-8 bg-gray-200 rounded"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Scan Metrics"
          description="View scanning activity, success rates, and API performance"
          icon={Icons.Admin}
          actions={rangeSelector}
        />
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-3 text-gray-700">
              <AlertCircle className="h-5 w-5 text-red-600" />
              <p>{error || 'No scan metrics available.'}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan Metrics"
        description="View scanning activity, success rates, and API performance"
        icon={Icons.Admin}
        actions={rangeSelector}
      />

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <BarChart3 className="h-8 w-8 text-blue-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Total Scans</p>
                <p className="text-2xl font-bold text-gray-900">{stats.scanning.totalScanned.toLocaleString()}</p>
                <p className="text-xs text-gray-500">{stats.sessions.total} sessions · {stats.scanning.totalDuplicates} duplicates</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <CheckCircle className="h-8 w-8 text-green-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Success Rate</p>
                <p className="text-2xl font-bold text-gray-900">{stats.scanning.commitSuccessRate}%</p>
                <p className="text-xs text-gray-500">{stats.sessions.completed} of {stats.sessions.total} sessions completed</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <Clock className="h-8 w-8 text-purple-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Avg Processing Time</p>
                <p className="text-2xl font-bold text-gray-900">{formatDuration(stats.sessions.avgDurationMs)}</p>
                <p className="text-xs text-gray-500">per scan session</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <Activity className="h-8 w-8 text-orange-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Daily Average</p>
                <p className="text-2xl font-bold text-gray-900">
                  {Math.round(stats.scanning.totalScanned / daysInRange).toLocaleString()}
                </p>
                <p className="text-xs text-gray-500">{stats.sessions.active} sessions currently active</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Error Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-600" />
              Error Breakdown
            </CardTitle>
            <CardDescription>Barcode enrichment lookup errors and frequencies</CardDescription>
          </CardHeader>
          <CardContent>
            {errorBreakdown.length === 0 ? (
              <p className="text-sm text-gray-500">No lookup errors recorded in this period.</p>
            ) : (
              <div className="space-y-4">
                {errorBreakdown.map((err, index) => (
                  <div key={index} className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-gray-900 truncate pr-4" title={err.type}>{err.type}</span>
                        <span className="text-sm text-gray-500 whitespace-nowrap">{err.count} ({err.percentage}%)</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div
                          className="bg-red-600 h-2 rounded-full"
                          style={{ width: `${(err.percentage / maxErrorPct) * 100}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-green-600" />
              Top Tenants
            </CardTitle>
            <CardDescription>Highest scanning activity by tenant</CardDescription>
          </CardHeader>
          <CardContent>
            {topTenants.length === 0 ? (
              <p className="text-sm text-gray-500">No scan activity recorded in this period.</p>
            ) : (
              <div className="space-y-4">
                {topTenants.map((tenant) => (
                  <div key={tenant.tenantId} className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-gray-900">{tenant.name}</span>
                        <span className="text-sm text-gray-500">
                          {tenant.scans.toLocaleString()} ({tenant.successRate}% success)
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div
                          className="bg-green-600 h-2 rounded-full"
                          style={{ width: `${(tenant.scans / maxTenantScans) * 100}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
