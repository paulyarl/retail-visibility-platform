'use client';

/**
 * Package Templates cockpit — TENANT_PACKAGE_TEMPLATE_SPEC §7.
 *
 * Read-mostly operator surface over tenant_template_applications. The only
 * writes are dry-run (no-op) and apply-with-confirmation, both via the
 * backend service — template content itself is repo-managed (§7.6).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PageHeader, { Icons } from '@/components/PageHeader';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui';
import { Badge } from '@/components/ui';
import { Modal, ModalFooter } from '@/components/ui';
import { Select } from '@/components/ui';
import { Button, TextInput, Checkbox } from '@mantine/core';
import { Package, RefreshCw, Eye, Play, ExternalLink, Link2, LayoutDashboard, Megaphone, Sprout, Camera } from 'lucide-react';
import { notifications } from '@mantine/notifications';
import { clientLogger } from '@/lib/client-logger';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import {
  packageTemplatesAdminService,
  type LedgerRow,
  type CoverageRow,
  type DistributionRow,
  type ApplyResult,
  type AnalyticsResponse,
  type CaptureResponse,
} from '@/services/PackageTemplatesAdminService';

type Tab = 'ledger' | 'coverage' | 'distribution' | 'analytics';

const SOURCE_LABELS: Record<string, string> = {
  signup: 'Signup',
  claim: 'Claim',
  operator: 'Operator',
  subscription_activation: 'Auto: activation',
  rung_selection: 'Auto: rung pick',
};

const PACKAGE_TIER_MAP: Record<string, string> = {
  get_found: 'directory_presence',
  get_nearby: 'discovery',
  get_seen: 'storefront',
  get_sales: 'omnichannel',
  get_scale: 'professional',
};

/** subscription_tier → suggested package for the coverage dry-run (mirrors
 *  the API's TIER_TO_PACKAGE + baseTier normalization; enterprise → the
 *  billing-coupled design package; expired → the free re-entry rung). */
function suggestedPackage(tier: string | null | undefined): string | null {
  const base = (tier ?? '').replace(/^trial_/, '');
  const map: Record<string, string> = {
    directory_presence: 'get_found',
    discovery: 'get_nearby',
    storefront: 'get_seen',
    omnichannel: 'get_sales',
    professional: 'get_scale',
    enterprise: 'get_established',
    organization: 'get_established',
    expired: 'get_found',
    expired_trial: 'get_found',
  };
  return map[base] ?? null;
}

function diffSummary(row: LedgerRow): string {
  const d = row.diff;
  if (!d) return '—';
  const grants = d.capabilities_added?.length ?? 0;
  const settings = Object.keys(d.settings_written ?? {}).length;
  const items = d.sample_items_inserted ?? 0;
  const skipped =
    (d.capabilities_skipped?.length ?? 0) +
    (d.settings_skipped?.length ?? 0) +
    (d.sample_items_skipped?.length ?? 0);
  const parts = [`+${grants} grants`, `+${settings} settings`, `+${items} items`];
  if (skipped) parts.push(`${skipped} skipped`);
  if (d.tier_changed) parts.push(`${d.tier_changed.from} → ${d.tier_changed.to}`);
  return parts.join(' · ');
}

function DiffView({ result }: { result: ApplyResult }) {
  const d = result.diff;
  return (
    <div className="space-y-3 text-sm">
      {result.warnings.length > 0 && (
        <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          {result.warnings.map((w, i) => <div key={i}>{w}</div>)}
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
        <dt className="text-neutral-500">Grants added</dt>
        <dd className="font-mono">{d.capabilities_added.length}</dd>
        <dt className="text-neutral-500">Grants skipped</dt>
        <dd className="font-mono">{d.capabilities_skipped.length}</dd>
        <dt className="text-neutral-500">Settings written</dt>
        <dd className="font-mono">{Object.keys(d.settings_written).length}</dd>
        <dt className="text-neutral-500">Settings kept</dt>
        <dd className="font-mono">{d.settings_skipped.length}</dd>
        <dt className="text-neutral-500">Sample items</dt>
        <dd className="font-mono">
          {d.sample_items_inserted} inserted / {d.sample_items_skipped.length} skipped
        </dd>
        <dt className="text-neutral-500">Tier change</dt>
        <dd className="font-mono">
          {d.tier_changed ? `${d.tier_changed.from} → ${d.tier_changed.to}` : 'none'}
        </dd>
      </dl>
      {d.capabilities_added.length > 0 && (
        <div>
          <div className="text-neutral-500 mb-1">Capability keys to grant</div>
          <div className="flex flex-wrap gap-1">
            {d.capabilities_added.map((k) => (
              <Badge key={k} variant="outline">{k}</Badge>
            ))}
          </div>
        </div>
      )}
      {result.ledgerId && (
        <div className="text-neutral-500">Ledger row: <span className="font-mono">{result.ledgerId}</span></div>
      )}
    </div>
  );
}

export default function PackageTemplatesPage() {
  const [tab, setTab] = useState<Tab>('ledger');
  const [loading, setLoading] = useState(true);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [packages, setPackages] = useState<{ packageKey: string; current: number; status: string }[]>([]);
  const [coverage, setCoverage] = useState<CoverageRow[]>([]);
  const [coverageTotal, setCoverageTotal] = useState(0);
  const [coverageByTier, setCoverageByTier] = useState<{ subscription_tier: string; count: number }[]>([]);
  const [coverageTier, setCoverageTier] = useState('');
  const [distribution, setDistribution] = useState<DistributionRow[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [filterPackage, setFilterPackage] = useState('');
  const [filterSource, setFilterSource] = useState('');

  // dry-run / apply modal
  const [modal, setModal] = useState<{
    tenantId: string;
    tenantName: string;
    packageKey: string;
    dryRun: ApplyResult | null;
    running: boolean;
    applying: boolean;
    applied: boolean;
  } | null>(null);

  // coverage row actions modal (seeds get seed/campaign/claim actions;
  // real tenants get the tenant dashboard)
  const [actionsRow, setActionsRow] = useState<CoverageRow | null>(null);
  const [mintingClaim, setMintingClaim] = useState(false);

  // golden-tenant capture (§2.3) — produces the draft artifact JSON; the
  // repo write stays operator-side (committed files, §7.6)
  const [capture, setCapture] = useState<{
    tenantId: string;
    packageKey: string;
    variant: string;
    includeSamples: boolean;
    busy: boolean;
    result: CaptureResponse | null;
  } | null>(null);

  const openCapture = (tenantId = '') =>
    setCapture({ tenantId, packageKey: 'get_nearby', variant: '', includeSamples: true, busy: false, result: null });

  const runCapture = async () => {
    if (!capture?.tenantId || !capture.packageKey) return;
    setCapture({ ...capture, busy: true, result: null });
    const result = await packageTemplatesAdminService.capture({
      tenant_id: capture.tenantId,
      package_key: capture.packageKey,
      variant: capture.variant || undefined,
      include_samples: capture.includeSamples,
    });
    if (!result) {
      notifications.show({ color: 'red', message: 'Capture failed — tenant not found or server error' });
      setCapture({ ...capture, busy: false });
      return;
    }
    setCapture({ ...capture, busy: false, result });
  };

  const copyClaimLink = async (row: CoverageRow) => {
    try {
      let token = row.live_claim_token;
      if (!token && row.seed_id) {
        setMintingClaim(true);
        const invite = await directoryPresenceAdminService.inviteSeed(row.seed_id);
        token = invite?.token ?? null;
        setActionsRow((r) => (r ? { ...r, live_claim_token: token } : r));
      }
      if (!token) {
        notifications.show({ color: 'red', message: 'No claim token available for this tenant' });
        return;
      }
      const url = `${window.location.origin}/place/claim/${token}`;
      await navigator.clipboard.writeText(url);
      notifications.show({ color: 'green', message: 'Claim link copied to clipboard' });
    } catch (err) {
      clientLogger.error('Failed to mint/copy claim link:', { detail: err });
      notifications.show({ color: 'red', message: 'Failed to get claim link' });
    } finally {
      setMintingClaim(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ledgerRes, coverageRes, distRes, analyticsRes] = await Promise.all([
        packageTemplatesAdminService.getLedger({
          package: filterPackage || undefined,
          source: filterSource || undefined,
        }),
        packageTemplatesAdminService.getCoverage(coverageTier || undefined),
        packageTemplatesAdminService.getDistribution(),
        packageTemplatesAdminService.getAnalytics(),
      ]);
      if (ledgerRes) {
        setLedger(ledgerRes.ledger);
        setLedgerTotal(ledgerRes.total);
        setPackages(ledgerRes.packages);
      }
      if (coverageRes) {
        setCoverage(coverageRes.rows);
        setCoverageTotal(coverageRes.total);
        setCoverageByTier(coverageRes.byTier);
      }
      if (distRes) setDistribution(distRes.distribution);
      if (analyticsRes) setAnalytics(analyticsRes);
    } catch (err) {
      clientLogger.error('Failed to load package templates cockpit:', { detail: err });
      notifications.show({ color: 'red', message: 'Failed to load package templates data' });
    } finally {
      setLoading(false);
    }
  }, [filterPackage, filterSource, coverageTier]);

  useEffect(() => { void load(); }, [load]);

  const openDryRun = async (tenantId: string, tenantName: string, packageKey: string) => {
    setModal({ tenantId, tenantName, packageKey, dryRun: null, running: true, applying: false, applied: false });
    const result = await packageTemplatesAdminService.dryRun(tenantId, packageKey);
    setModal((m) => (m ? { ...m, dryRun: result, running: false } : m));
  };

  const confirmApply = async () => {
    if (!modal) return;
    setModal({ ...modal, applying: true });
    const result = await packageTemplatesAdminService.apply(modal.tenantId, modal.packageKey);
    if (result) {
      notifications.show({ color: 'green', message: `Applied ${modal.packageKey} to ${modal.tenantName}` });
      setModal({ ...modal, applying: false, applied: true, dryRun: result });
      void load();
    } else {
      notifications.show({ color: 'red', message: 'Apply failed — see API error log' });
      setModal({ ...modal, applying: false });
    }
  };

  const packageOptions = [
    { value: '', label: 'All packages' },
    ...packages.map((p) => ({ value: p.packageKey, label: `${p.packageKey} (v${p.current}, ${p.status})` })),
  ];
  const sourceOptions = [
    { value: '', label: 'All sources' },
    ...Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label })),
  ];
  const tierOptions = [
    { value: '', label: 'All tiers' },
    ...coverageByTier.map((t) => ({
      value: t.subscription_tier ?? 'unknown',
      label: `${t.subscription_tier ?? 'unknown'} (${t.count})`,
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Package Templates"
        description="Fleet template ledger, coverage, and version distribution (spec §7). Apply is per-tenant, always through dry-run first."
        icon={Icons.Settings}
        actions={
          <div className="flex gap-2">
            <Button variant="light" leftSection={<Camera size={14} />} onClick={() => openCapture()}>
              Capture draft
            </Button>
            <Button variant="light" leftSection={<RefreshCw size={14} />} onClick={() => void load()} loading={loading}>
              Refresh
            </Button>
          </div>
        }
      />

      <div className="flex gap-2 border-b border-neutral-200">
        {(['ledger', 'coverage', 'distribution', 'analytics'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              tab === t ? 'border-blue-600 text-blue-700' : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            {t === 'ledger' ? 'Fleet ledger' : t === 'coverage' ? 'Coverage (untemplated)' : t === 'distribution' ? 'Version distribution' : 'Analytics'}
          </button>
        ))}
      </div>

      {tab === 'ledger' && (
        <Card>
          <CardHeader>
            <CardTitle>Application ledger</CardTitle>
            <CardDescription>
              {ledgerTotal} application{ledgerTotal === 1 ? '' : 's'} — the diff stored per row is the truth of what was written
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3 mb-4">
              <Select value={filterPackage} onChange={(e) => setFilterPackage(e.target.value)} className="w-72">
                {packageOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <Select value={filterSource} onChange={(e) => setFilterSource(e.target.value)} className="w-56">
                {sourceOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-500 border-b">
                    <th className="py-2 pr-4">Tenant</th>
                    <th className="py-2 pr-4">Package</th>
                    <th className="py-2 pr-4">Source</th>
                    <th className="py-2 pr-4">Applied</th>
                    <th className="py-2 pr-4">By</th>
                    <th className="py-2 pr-4">Diff</th>
                    <th className="py-2 pr-4">Samples left</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((row) => (
                    <tr key={row.id} className="border-b border-neutral-100 align-top">
                      <td className="py-2 pr-4">
                        <Link href={`/t/${row.tenant_id}/dashboard`} className="text-blue-700 hover:underline">
                          {row.tenant_name ?? row.tenant_id}
                        </Link>
                        <div className="text-xs text-neutral-400 font-mono">{row.subscription_tier}</div>
                      </td>
                      <td className="py-2 pr-4 font-mono">{row.package_key} v{row.version}</td>
                      <td className="py-2 pr-4">
                        <Badge variant="outline">{SOURCE_LABELS[row.source] ?? row.source}</Badge>
                      </td>
                      <td className="py-2 pr-4 whitespace-nowrap">{new Date(row.applied_at).toLocaleString()}</td>
                      <td className="py-2 pr-4">{row.applied_by ?? '—'}</td>
                      <td className="py-2 pr-4 text-xs text-neutral-600">{diffSummary(row)}</td>
                      <td className="py-2 pr-4 font-mono">{row.demo_items_remaining}</td>
                    </tr>
                  ))}
                  {ledger.length === 0 && !loading && (
                    <tr><td colSpan={7} className="py-6 text-center text-neutral-400">No applications recorded yet</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'coverage' && (
        <Card>
          <CardHeader>
            <CardTitle>Never-templated tenants</CardTitle>
            <CardDescription>
              {coverageTotal} active location{coverageTotal === 1 ? '' : 's'} with no template application (includes expired/canceled subscriptions — the listing is still live) — the acceleration target list
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3 mb-4">
              <Select value={coverageTier} onChange={(e) => setCoverageTier(e.target.value)} className="w-64">
                {tierOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-500 border-b">
                    <th className="py-2 pr-4">Tenant</th>
                    <th className="py-2 pr-4">Tier</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Created</th>
                    <th className="py-2 pr-4">Dry-run</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.map((row) => {
                    const pkg = suggestedPackage(row.subscription_tier);
                    return (
                      <tr key={row.id} className="border-b border-neutral-100">
                        <td className="py-2 pr-4">
                          <button
                            onClick={() => setActionsRow(row)}
                            className="text-blue-700 hover:underline text-left"
                          >
                            {row.name}
                          </button>
                          <div className="text-xs text-neutral-400 font-mono">{row.slug}</div>
                        </td>
                        <td className="py-2 pr-4 font-mono">{row.subscription_tier}</td>
                        <td className="py-2 pr-4">{row.subscription_status}</td>
                        <td className="py-2 pr-4 whitespace-nowrap">{new Date(row.created_at).toLocaleDateString()}</td>
                        <td className="py-2 pr-4">
                          {pkg ? (
                            <Button
                              size="xs"
                              variant="light"
                              leftSection={<Eye size={12} />}
                              onClick={() => void openDryRun(row.id, row.name, pkg)}
                            >
                              Dry-run {pkg}
                            </Button>
                          ) : (
                            <span className="text-xs text-neutral-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {coverage.length === 0 && !loading && (
                    <tr><td colSpan={5} className="py-6 text-center text-neutral-400">Every active tenant has a template application</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'distribution' && (
        <Card>
          <CardHeader>
            <CardTitle>Version distribution</CardTitle>
            <CardDescription>Applications per package version — superseded populations need re-apply consideration (copy-not-reference)</CardDescription>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-neutral-500 border-b">
                  <th className="py-2 pr-4">Package</th>
                  <th className="py-2 pr-4">Version</th>
                  <th className="py-2 pr-4">Tenants</th>
                  <th className="py-2 pr-4">Latest applied</th>
                  <th className="py-2 pr-4">Current?</th>
                </tr>
              </thead>
              <tbody>
                {distribution.map((row) => {
                  const current = packages.find((p) => p.packageKey === row.package_key)?.current;
                  const isCurrent = current === row.version;
                  return (
                    <tr key={`${row.package_key}-${row.version}`} className="border-b border-neutral-100">
                      <td className="py-2 pr-4 font-mono">{row.package_key}</td>
                      <td className="py-2 pr-4 font-mono">v{row.version}</td>
                      <td className="py-2 pr-4 font-mono">{row.tenants}</td>
                      <td className="py-2 pr-4">{new Date(row.latest_applied_at).toLocaleString()}</td>
                      <td className="py-2 pr-4">
                        {isCurrent
                          ? <Badge variant="outline">current</Badge>
                          : <Badge>superseded</Badge>}
                      </td>
                    </tr>
                  );
                })}
                {distribution.length === 0 && !loading && (
                  <tr><td colSpan={5} className="py-6 text-center text-neutral-400">No applications recorded</td></tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === 'analytics' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Applied-template cohorts</CardTitle>
              <CardDescription>
                Time-to-first-real-product per package × source — the acceleration metric (§7.3).
                Hours measured from application to the tenant&apos;s first non-demo item.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-500 border-b">
                    <th className="py-2 pr-4">Package</th>
                    <th className="py-2 pr-4">Source</th>
                    <th className="py-2 pr-4">Tenants</th>
                    <th className="py-2 pr-4">First real item (median h)</th>
                    <th className="py-2 pr-4">First real item (avg h)</th>
                    <th className="py-2 pr-4">Activated</th>
                    <th className="py-2 pr-4">Samples replaced</th>
                  </tr>
                </thead>
                <tbody>
                  {(analytics?.cohorts ?? []).map((row) => {
                    const replaced = row.samples_inserted - row.samples_remaining;
                    const rate = row.samples_inserted > 0
                      ? Math.round((replaced / row.samples_inserted) * 100)
                      : null;
                    return (
                      <tr key={`${row.package_key}-${row.source}`} className="border-b border-neutral-100">
                        <td className="py-2 pr-4 font-mono">{row.package_key}</td>
                        <td className="py-2 pr-4">{SOURCE_LABELS[row.source] ?? row.source}</td>
                        <td className="py-2 pr-4 font-mono">{row.applications}</td>
                        <td className="py-2 pr-4 font-mono">{row.median_hours_to_first_real ?? '—'}</td>
                        <td className="py-2 pr-4 font-mono">{row.avg_hours_to_first_real ?? '—'}</td>
                        <td className="py-2 pr-4 font-mono">{row.tenants_with_real_item}/{row.applications}</td>
                        <td className="py-2 pr-4 font-mono">
                          {rate === null ? '—' : `${replaced}/${row.samples_inserted} (${rate}%)`}
                        </td>
                      </tr>
                    );
                  })}
                  {(analytics?.cohorts ?? []).length === 0 && !loading && (
                    <tr><td colSpan={7} className="py-6 text-center text-neutral-400">No applications recorded yet</td></tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {analytics?.baseline && (
            <Card>
              <CardHeader>
                <CardTitle>Baseline — never-templated tenants</CardTitle>
                <CardDescription>
                  The comparison population (§7.2): hours from tenant creation to first real item.
                  Templated cohorts accelerating past this line is the metric working.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <div className="text-neutral-500">Tenants</div>
                    <div className="font-mono text-lg">{analytics.baseline.tenants}</div>
                  </div>
                  <div>
                    <div className="text-neutral-500">Median hours</div>
                    <div className="font-mono text-lg">{analytics.baseline.median_hours_to_first_item ?? '—'}</div>
                  </div>
                  <div>
                    <div className="text-neutral-500">Avg hours</div>
                    <div className="font-mono text-lg">{analytics.baseline.avg_hours_to_first_item ?? '—'}</div>
                  </div>
                  <div>
                    <div className="text-neutral-500">With a real item</div>
                    <div className="font-mono text-lg">
                      {analytics.baseline.tenants_with_real_item}/{analytics.baseline.tenants}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Coverage row actions — seeds get claim-pipeline surfaces, real
          tenants get the tenant dashboard. */}
      <Modal
        isOpen={actionsRow !== null}
        onClose={() => setActionsRow(null)}
        title={actionsRow?.name ?? ''}
        size="md"
      >
        {actionsRow && (
          <div className="space-y-4">
            <div className="text-sm text-neutral-500 font-mono">
              {actionsRow.subscription_tier} · {actionsRow.subscription_status}
              {actionsRow.seed_status ? ` · seed ${actionsRow.seed_status}` : ''}
            </div>
            {actionsRow.seed_batch && (
              <div className="text-xs text-neutral-400 font-mono">batch {actionsRow.seed_batch}</div>
            )}

            <div className="flex flex-col gap-2">
              {suggestedPackage(actionsRow.subscription_tier) && (
                <Button
                  variant="light"
                  leftSection={<Eye size={14} />}
                  onClick={() => {
                    const row = actionsRow;
                    setActionsRow(null);
                    void openDryRun(row.id, row.name, suggestedPackage(row.subscription_tier)!);
                  }}
                >
                  Dry-run {suggestedPackage(actionsRow.subscription_tier)}
                </Button>
              )}

              {actionsRow.seed_id && (
                <Link href={`/settings/admin/directory/presence-seeds/${actionsRow.seed_id}`}>
                  <Button variant="subtle" fullWidth leftSection={<Sprout size={14} />}>
                    Open seed detail
                  </Button>
                </Link>
              )}

              {actionsRow.campaign_id && (
                <Link href={`/settings/admin/marketing-ops/campaigns/${actionsRow.campaign_id}`}>
                  <Button variant="subtle" fullWidth leftSection={<Megaphone size={14} />}>
                    Open campaign
                  </Button>
                </Link>
              )}

              {actionsRow.listing_slug && actionsRow.listing_published && (
                <a href={`/place/${actionsRow.listing_slug}`} target="_blank" rel="noreferrer">
                  <Button variant="subtle" fullWidth leftSection={<ExternalLink size={14} />}>
                    View live listing
                  </Button>
                </a>
              )}

              {actionsRow.seed_id && (
                <Button
                  variant="subtle"
                  leftSection={<Link2 size={14} />}
                  loading={mintingClaim}
                  onClick={() => void copyClaimLink(actionsRow)}
                >
                  {actionsRow.live_claim_token ? 'Copy claim link' : 'Mint + copy claim link'}
                </Button>
              )}

              {!actionsRow.seed_id && (
                <Link href={`/t/${actionsRow.id}/dashboard`}>
                  <Button variant="subtle" fullWidth leftSection={<LayoutDashboard size={14} />}>
                    Open tenant dashboard
                  </Button>
                </Link>
              )}

              <Button
                variant="subtle"
                leftSection={<Camera size={14} />}
                onClick={() => { setActionsRow(null); openCapture(actionsRow.id); }}
              >
                Capture as draft…
              </Button>
            </div>

            <ModalFooter>
              <Button variant="subtle" onClick={() => setActionsRow(null)}>Close</Button>
            </ModalFooter>
          </div>
        )}
      </Modal>

      {/* Golden-tenant capture (§2.3) — emits the draft artifact; the repo
          write + promote/publish gate stay operator-side. */}
      <Modal
        isOpen={capture !== null}
        onClose={() => setCapture(null)}
        title={capture?.result ? `Draft → ${capture.result.file}` : 'Capture reference tenant as draft'}
        size="lg"
      >
        {capture && (
          <div className="space-y-4">
            {!capture.result ? (
              <>
                <TextInput
                  label="Tenant ID"
                  description="The reference tenant whose current config becomes the template"
                  value={capture.tenantId}
                  onChange={(e) => setCapture({ ...capture, tenantId: e.currentTarget.value.trim() })}
                  placeholder="tid-…"
                />
                <div className="grid grid-cols-2 gap-3">
                  <Select
                    value={capture.packageKey}
                    onChange={(e) => setCapture({ ...capture, packageKey: e.target.value })}
                  >
                    {packages.map((p) => <option key={p.packageKey} value={p.packageKey}>{p.packageKey}</option>)}
                  </Select>
                  <TextInput
                    label="Variant (optional)"
                    description="§7.3 category — e.g. services, restaurant"
                    value={capture.variant}
                    onChange={(e) => setCapture({ ...capture, variant: e.currentTarget.value.trim() })}
                  />
                </div>
                <Checkbox
                  label="Include sample catalog (active items → sanitized TEMPLATE_DEMO samples)"
                  checked={capture.includeSamples}
                  onChange={(e) => setCapture({ ...capture, includeSamples: e.currentTarget.checked })}
                />
                <ModalFooter>
                  <Button variant="subtle" onClick={() => setCapture(null)}>Cancel</Button>
                  <Button
                    leftSection={<Camera size={14} />}
                    loading={capture.busy}
                    disabled={!capture.tenantId || !capture.packageKey}
                    onClick={() => void runCapture()}
                  >
                    Capture
                  </Button>
                </ModalFooter>
              </>
            ) : (
              <>
                <div className="text-sm text-neutral-600 space-y-1">
                  <p>Save the JSON below as <code className="font-mono text-xs">{capture.result.file}</code>, then
                  register it in <code className="font-mono text-xs">manifest.json</code> at this slot:</p>
                  <pre className="text-xs bg-neutral-50 border rounded p-2 overflow-x-auto">{JSON.stringify(capture.result.manifest_patch, null, 2)}</pre>
                  <p className="text-xs text-neutral-500">Then review → <code className="font-mono">node scripts/promote-package-templates.cjs</code> → publish.
                  (Or run <code className="font-mono">scripts/capture-template-draft.ts</code> to do file+manifest in one step.)</p>
                </div>
                <div className="relative">
                  <Button
                    size="xs"
                    variant="light"
                    className="absolute top-2 right-2 z-10"
                    onClick={() => {
                      void navigator.clipboard.writeText(JSON.stringify(capture.result!.template, null, 2));
                      notifications.show({ color: 'green', message: 'Draft JSON copied' });
                    }}
                  >
                    Copy JSON
                  </Button>
                  <pre className="text-xs bg-neutral-50 border rounded p-3 max-h-96 overflow-auto">
                    {JSON.stringify(capture.result.template, null, 2)}
                  </pre>
                </div>
                <ModalFooter>
                  <Button variant="subtle" onClick={() => setCapture(null)}>Close</Button>
                </ModalFooter>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={modal !== null}
        onClose={() => setModal(null)}
        title={modal ? `${modal.packageKey} → ${modal.tenantName}` : ''}
        size="lg"
      >
        {modal && (
          <div className="space-y-4">
            {modal.running && <div className="text-sm text-neutral-500">Computing dry-run diff…</div>}
            {modal.dryRun && <DiffView result={modal.dryRun} />}
            <ModalFooter>
              <Button variant="subtle" onClick={() => setModal(null)}>Close</Button>
              {!modal.applied && (
                <Button
                  leftSection={<Play size={14} />}
                  loading={modal.applying}
                  disabled={modal.running || !modal.dryRun}
                  onClick={() => void confirmApply()}
                >
                  Apply template
                </Button>
              )}
            </ModalFooter>
          </div>
        )}
      </Modal>
    </div>
  );
}
