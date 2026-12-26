/**
 * CTA Funnel Analytics Component
 * Platform-home CTA clicks joined to completed signups by utm_content —
 * which entry point (hero signup, claim band, start-free card, post-demo,
 * seed-report pages, external campaigns) actually converts.
 */

'use client';

import { useState, useEffect } from 'react';
import { MousePointerClick, UserPlus, TrendingUp, Activity } from 'lucide-react';
import { platformAnalyticsService, CtaFunnelData } from '@/services/analytics/PlatformAnalyticsService';
import { clientLogger } from '@/lib/client-logger';

interface CtaFunnelAnalyticsProps {
  filters: {
    period?: string;
    startDate?: string;
    endDate?: string;
    pageType?: string;
    entityType?: string;
    region?: string;
  };
}

export default function CtaFunnelAnalytics({ filters }: CtaFunnelAnalyticsProps) {
  const [data, setData] = useState<CtaFunnelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchFunnel = async () => {
      try {
        setLoading(true);
        const result = await platformAnalyticsService.getCtaFunnel(filters);
        setData(result);
        setError(null);
      } catch (err) {
        clientLogger.error('Error fetching CTA funnel analytics:', { detail: err });
        setError('Failed to load CTA funnel data');
      } finally {
        setLoading(false);
      }
    };

    fetchFunnel();
  }, [filters]);

  if (loading) {
    return (
      <div className="bg-white rounded-lg shadow-sm p-6 animate-pulse">
        <div className="h-4 bg-gray-200 rounded w-1/3 mb-4"></div>
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-3 bg-gray-200 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6">
        <div className="flex items-center">
          <Activity className="w-5 h-5 text-red-500 mr-2" />
          <span className="text-red-700">{error || 'No funnel data'}</span>
        </div>
      </div>
    );
  }

  // Daily trend — clicks and signups merged per day, most recent first.
  const dailyMap = new Map<string, { clicks: number; signups: number }>();
  for (const row of data.clickDaily) {
    const entry = dailyMap.get(row.day) || { clicks: 0, signups: 0 };
    entry.clicks += row.clicks;
    dailyMap.set(row.day, entry);
  }
  for (const row of data.signupDaily) {
    const entry = dailyMap.get(row.day) || { clicks: 0, signups: 0 };
    entry.signups += row.signups;
    dailyMap.set(row.day, entry);
  }
  const dailyRows = [...dailyMap.entries()]
    .map(([day, v]) => ({ day, ...v }))
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 14);
  const maxDaily = Math.max(1, ...dailyRows.map(r => r.clicks));

  const totalSignups = data.signupSources.reduce((s, r) => s + r.signups, 0)
    + data.ctas.reduce((s, r) => s + (r.signups || 0), 0);

  return (
    <div className="space-y-6">
      {/* Per-CTA funnel */}
      <div className="bg-white rounded-lg shadow-sm p-6">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-semibold text-gray-900">Home-page CTA Funnel</h3>
          <MousePointerClick className="w-5 h-5 text-gray-500" />
        </div>

        {data.ctas.length === 0 ? (
          <p className="text-sm text-gray-500">No home-page CTA clicks recorded in this window.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="pb-2 font-medium">CTA</th>
                  <th className="pb-2 font-medium text-right">Clicks</th>
                  <th className="pb-2 font-medium text-right">Sessions</th>
                  <th className="pb-2 font-medium">utm_content</th>
                  <th className="pb-2 font-medium text-right">Signups</th>
                  <th className="pb-2 font-medium text-right">Conv.</th>
                </tr>
              </thead>
              <tbody>
                {data.ctas.map(row => (
                  <tr key={row.cta} className="border-b border-gray-100 last:border-0">
                    <td className="py-2.5">
                      <div className="font-medium text-gray-900">{row.label}</div>
                      <div className="text-xs text-gray-400 font-mono">{row.cta}</div>
                    </td>
                    <td className="py-2.5 text-right">{row.clicks.toLocaleString()}</td>
                    <td className="py-2.5 text-right text-gray-500">{row.sessions.toLocaleString()}</td>
                    <td className="py-2.5">
                      {row.utmParam ? (
                        <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded">{row.utmParam}</code>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {row.signups !== null ? row.signups.toLocaleString() : <span className="text-gray-400">—</span>}
                    </td>
                    <td className={`py-2.5 text-right font-medium ${
                      row.conversionPct === null ? 'text-gray-400' :
                      row.conversionPct >= 10 ? 'text-green-600' :
                      row.conversionPct >= 3 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {row.conversionPct !== null ? `${row.conversionPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-gray-400">
          Signups are attributed by the utm_content the visitor carried into the wizard — a click is
          counted as converted when a signup completed with the matching param in the same window.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Signup sources with no matching on-page CTA (external campaigns, seed reports) */}
        <div className="bg-white rounded-lg shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Other Signup Sources</h3>
            <UserPlus className="w-5 h-5 text-gray-500" />
          </div>
          {data.signupSources.length === 0 ? (
            <p className="text-sm text-gray-500">Every attributed signup in this window came from a tracked CTA.</p>
          ) : (
            <div className="space-y-2">
              {data.signupSources.map(row => (
                <div key={row.param} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <code className="text-sm text-gray-800">{row.param}</code>
                  <span className="text-sm font-medium text-gray-900">{row.signups.toLocaleString()} signups</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-gray-400">
            utm_content values carried in from seed reports, campaigns, and shared links.{' '}
            {totalSignups.toLocaleString()} completed signups in window.
          </p>
        </div>

        {/* Daily click → signup trend */}
        <div className="bg-white rounded-lg shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Daily Trend</h3>
            <TrendingUp className="w-5 h-5 text-gray-500" />
          </div>
          {dailyRows.length === 0 ? (
            <p className="text-sm text-gray-500">No activity in this window.</p>
          ) : (
            <div className="space-y-1.5">
              {dailyRows.map(row => (
                <div key={row.day} className="flex items-center gap-3 text-sm">
                  <span className="w-24 text-xs text-gray-500 font-mono">{row.day}</span>
                  <div className="flex-1 h-4 bg-gray-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-blue-500"
                      style={{ width: `${Math.max(2, (row.clicks / maxDaily) * 100)}%` }}
                    />
                  </div>
                  <span className="w-14 text-right text-gray-600">{row.clicks} clk</span>
                  <span className="w-14 text-right font-medium text-green-600">
                    {row.signups > 0 ? `${row.signups} su` : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-gray-400">
            CTA clicks (bar) vs completed signups per day — last {dailyRows.length} days with activity.
          </p>
        </div>
      </div>
    </div>
  );
}
