'use client';

/**
 * Package Templates cockpit — TENANT_PACKAGE_TEMPLATE_SPEC §7.
 *
 * Read-mostly operator surface over tenant_template_applications. The only
 * writes are dry-run (no-op) and apply-with-confirmation, both via the
 * backend service — template content itself is repo-managed (§7.6).
 */

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PageHeader, { Icons } from '@/components/PageHeader';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui';
import { Badge } from '@/components/ui';
import { Modal, ModalFooter } from '@/components/ui';
import { Select } from '@/components/ui';
import { Button, TextInput, Checkbox, Textarea, Select as SearchableSelect, Autocomplete, CloseButton } from '@mantine/core';
import { Package, RefreshCw, Eye, Play, ExternalLink, Link2, LayoutDashboard, Megaphone, Sprout, Camera, Send, CheckCircle2, XCircle, RotateCcw, Download, Upload, FileDiff, Trash2, Plus, ShieldCheck, Network, ChevronDown, ChevronRight, Pencil } from 'lucide-react';
import { notifications } from '@mantine/notifications';
import { clientLogger } from '@/lib/client-logger';
import { getErrorMessage } from '@/providers/base/FlexibleApiSingleton';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import { platformHomeService } from '@/services/PlatformHomeSingletonService';
import {
  packageTemplatesAdminService,
  type LedgerRow,
  type CoverageRow,
  type DistributionRow,
  type ApplyResult,
  type AnalyticsResponse,
  type CaptureResponse,
  type RegistryVersion,
  type RegistryDriftRow,
  type RegistryDiff,
  type ValidationReport,
  type PackageCatalogRow,
  type PackageTierOption,
  type PackageInfo,
  type ComposerVocabulary,
} from '@/services/PackageTemplatesAdminService';

type Tab = 'ledger' | 'coverage' | 'distribution' | 'analytics' | 'registry';

const SOURCE_LABELS: Record<string, string> = {
  signup: 'Signup',
  claim: 'Claim',
  operator: 'Operator',
  subscription_activation: 'Auto: activation',
  rung_selection: 'Auto: rung pick',
};

/** subscription_tier → suggested package for the coverage dry-run (mirrors
 *  the API's TIER_TO_PACKAGE + baseTier normalization; enterprise → the
 *  billing-coupled design package; expired → the free re-entry rung;
 *  chain_* tiers → the organization-scoped get_franchised package — apply
 *  lands on the org's hero tenant, gated on org membership + hero flag). */
function suggestedPackage(tier: string | null | undefined, catalog: PackageCatalogRow[] = []): string | null {
  const base = (tier ?? '').replace(/^trial_/, '');
  // Catalog-first (431): auto_apply rows are the DB tier→package map.
  const bound = catalog.find((r) => r.expected_tier_key === base && r.auto_apply);
  if (bound) return bound.package_key;
  const map: Record<string, string> = {
    directory_presence: 'get_found',
    discovery: 'get_nearby',
    storefront: 'get_seen',
    omnichannel: 'get_sales',
    professional: 'get_scale',
    enterprise: 'talk_to_us',
    organization: 'get_franchised',
    chain_starter: 'get_chain_bronze',
    chain_professional: 'get_chain_silver',
    chain_enterprise: 'get_chain_gold',
    expired: 'get_found',
    expired_trial: 'get_found',
  };
  return map[base] ?? null;
}

/** The dry-run button only makes sense when the suggested package's
 *  prerequisites hold — org-scope packages need org membership + a hero
 *  location ("no hero, no success for chain"). */
function dryRunBlocker(pkg: string | null, row: Pick<CoverageRow, 'organization_id' | 'org_has_hero'>): string | null {
  if (!pkg) return 'no package';
  if (pkg === 'get_franchised' || pkg.startsWith('get_chain_')) {
    if (!row.organization_id) return 'not an org member';
    if (!row.org_has_hero) return 'org has no hero location';
  }
  return null;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  draft: { label: 'draft', cls: 'border-neutral-300 text-neutral-600' },
  in_review: { label: 'in review', cls: 'border-amber-400 text-amber-700 bg-amber-50' },
  approved: { label: 'approved', cls: 'border-blue-400 text-blue-700 bg-blue-50' },
  superseded: { label: 'superseded', cls: 'border-neutral-300 text-neutral-400' },
  retired: { label: 'retired', cls: 'border-neutral-300 text-neutral-400 line-through' },
};

/** 'approved' is not terminal — publish is a per-env pointer move. Split it:
 *  serving (green) when this env's pointer is on it, 'ready to publish'
 *  (amber) when it's approved but waiting on the pointer. */
function statusBadge(v: Pick<RegistryVersion, 'status' | 'is_current'>): { label: string; cls: string } {
  if (v.status === 'approved') {
    return v.is_current
      ? { label: 'serving', cls: 'border-emerald-400 text-emerald-700 bg-emerald-50' }
      : { label: 'ready to publish', cls: 'border-amber-400 text-amber-700 bg-amber-50' };
  }
  return STATUS_BADGES[v.status] ?? STATUS_BADGES.draft;
}

function registryLabel(v: Pick<RegistryVersion, 'package_key' | 'category' | 'version'>): string {
  return `${v.package_key}${v.category ? `.${v.category}` : ''} v${v.version}`;
}

function errMsg(err: unknown): string {
  return getErrorMessage(err as { status: number; message: string; code: string }) || 'Request failed';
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
  if (d.settings_overridden?.length) parts.push(`${d.settings_overridden.length} overridden`);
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
        {result.resolved && (
          <>
            <dt className="text-neutral-500">Artifact resolved</dt>
            <dd className="font-mono">
              {result.resolved.packageKey}
              {result.resolved.variant ? `.${result.resolved.variant}` : ' (base)'} v{result.resolved.version}
            </dd>
          </>
        )}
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

/** Assisted-composer state — shared by the New-draft modal and the
 *  registry detail modal's draft-content editor (PATCH updateDraft). */
type ComposerState = {
  content: string;
  pickModule: string;
  pickKey: string;
  grantKey: string;
  settingKey: string;
  settingValue: string;
  picks: Record<string, string[]>;
  grants: string[];
  settingPairs: Record<string, unknown>;
};

/** The composer + JSON textarea — pickers merge capture-shaped
 *  capabilities/settings into `state.content` on demand; the textarea
 *  stays the escape hatch. `vocabulary === null` while it lazy-loads. */
function ComposerPanel({ state, setState, vocabulary }: {
  state: ComposerState;
  setState: (s: ComposerState) => void;
  vocabulary: ComposerVocabulary | null;
}) {
  /** Merge the composer's picks/grants/settings into the draft JSON —
   *  emits the exact shape captureAsDraft produces. */
  const composeIntoJson = () => {
    let doc: Record<string, unknown> = {};
    try { doc = JSON.parse(state.content); } catch { doc = {}; }
    const caps = { ...((doc.capabilities as Record<string, unknown>) ?? {}) };
    caps.grants = [...new Set([...((caps.grants as string[]) ?? []), ...state.grants])].sort();
    const mc = { ...((caps.module_config as Record<string, string[]>) ?? {}) };
    for (const [mod, keys] of Object.entries(state.picks)) {
      if (!keys.length) continue;
      mc[mod] = [...new Set([...(mc[mod] ?? []), ...keys])].sort();
    }
    caps.module_config = mc;
    doc.capabilities = caps;
    doc.settings = { ...((doc.settings as Record<string, unknown>) ?? {}), ...state.settingPairs };
    setState({ ...state, content: JSON.stringify(doc, null, 2) });
  };

  return (
    <>
      {vocabulary && (
        <div className="rounded border border-neutral-200 p-3 space-y-3">
          <div className="text-xs font-medium text-neutral-500">
            Composer — build the artifact's capability + settings blocks from the real vocabulary, then merge into the JSON below
          </div>

          {/* module_config picks */}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <Autocomplete
              label="Module"
              value={state.pickModule}
              onChange={(v) => setState({ ...state, pickModule: v, pickKey: '' })}
              data={Object.keys(vocabulary.modules)}
              limit={20}
            />
            <Autocomplete
              label="Pick"
              value={state.pickKey}
              onChange={(v) => setState({ ...state, pickKey: v })}
              data={vocabulary.modules[state.pickModule] ?? []}
              limit={25}
              disabled={!state.pickModule}
            />
            <Button
              size="xs" variant="light"
              disabled={!state.pickModule || !(vocabulary.modules[state.pickModule] ?? []).includes(state.pickKey)}
              onClick={() => setState({
                ...state,
                pickKey: '',
                picks: {
                  ...state.picks,
                  [state.pickModule]: [...new Set([...(state.picks[state.pickModule] ?? []), state.pickKey])],
                },
              })}
            >+ pick</Button>
          </div>
          {Object.entries(state.picks).map(([mod, keys]) => keys.length > 0 && (
            <div key={mod} className="flex flex-wrap items-center gap-1">
              <span className="text-xs font-mono text-neutral-500">{mod}:</span>
              {keys.map((k) => (
                <Badge key={k} variant="outline">
                  {k}
                  <CloseButton size={10} className="ml-1" onClick={() => setState({
                    ...state,
                    picks: { ...state.picks, [mod]: keys.filter((x) => x !== k) },
                  })} />
                </Badge>
              ))}
            </div>
          ))}

          {/* grants */}
          <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
            <Autocomplete
              label="Grant key"
              value={state.grantKey}
              onChange={(v) => setState({ ...state, grantKey: v })}
              data={vocabulary.features}
              limit={25}
            />
            <Button
              size="xs" variant="light"
              disabled={!vocabulary.features.includes(state.grantKey)}
              onClick={() => setState({
                ...state, grantKey: '',
                grants: [...new Set([...state.grants, state.grantKey])],
              })}
            >+ grant</Button>
          </div>
          {state.grants.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {state.grants.map((k) => (
                <Badge key={k} variant="outline">
                  {k}
                  <CloseButton size={10} className="ml-1" onClick={() => setState({ ...state, grants: state.grants.filter((x) => x !== k) })} />
                </Badge>
              ))}
            </div>
          )}

          {/* settings */}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <Autocomplete
              label="Setting column"
              value={state.settingKey}
              onChange={(v) => setState({ ...state, settingKey: v, settingValue: '' })}
              data={vocabulary.settingsColumns}
              limit={25}
            />
            {(() => {
              const t = vocabulary.settingsTypes?.[state.settingKey];
              return t === 'bool' ? (
                <Select label="Value" value={state.settingValue}
                  onChange={(e) => setState({ ...state, settingValue: e.target.value })}>
                  <option value="">—</option>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </Select>
              ) : (
                <TextInput
                  label="Value"
                  description={t ? `column type: ${t}` : undefined}
                  placeholder='"immersive", true, {"key": …}'
                  value={state.settingValue}
                  onChange={(e) => setState({ ...state, settingValue: e.currentTarget.value })}
                />
              );
            })()}
            <Button
              size="xs" variant="light"
              disabled={!vocabulary.settingsColumns.includes(state.settingKey)}
              onClick={() => {
                const t = vocabulary.settingsTypes?.[state.settingKey];
                const raw = state.settingValue;
                let v: unknown;
                if (t === 'bool') {
                  if (raw !== 'true' && raw !== 'false') {
                    notifications.show({ color: 'red', message: `${state.settingKey} is boolean — pick true or false` });
                    return;
                  }
                  v = raw === 'true';
                } else if (['int2', 'int4', 'int8', 'numeric', 'float4', 'float8'].includes(t ?? '')) {
                  const n = Number(raw);
                  if (raw.trim() === '' || !Number.isFinite(n)) {
                    notifications.show({ color: 'red', message: `${state.settingKey} is ${t} — enter a number` });
                    return;
                  }
                  v = n;
                } else if (t === 'json' || t === 'jsonb' || (t ?? '').startsWith('_')) {
                  try { v = JSON.parse(raw); } catch {
                    notifications.show({ color: 'red', message: `${state.settingKey} is ${t} — enter valid JSON` });
                    return;
                  }
                } else {
                  try { v = JSON.parse(raw); } catch { v = raw; }
                }
                setState({
                  ...state, settingKey: '', settingValue: '',
                  settingPairs: { ...state.settingPairs, [state.settingKey]: v },
                });
              }}
            >+ setting</Button>
          </div>
          {Object.keys(state.settingPairs).length > 0 && (
            <div className="space-y-0.5">
              {Object.entries(state.settingPairs).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 text-xs font-mono">
                  <span className="text-neutral-500">{k}</span>
                  <span className="truncate">{JSON.stringify(v)}</span>
                  <CloseButton size={10} onClick={() => {
                    const { [k]: _d, ...rest } = state.settingPairs;
                    setState({ ...state, settingPairs: rest });
                  }} />
                </div>
              ))}
            </div>
          )}

          <Button size="xs" variant="default" onClick={composeIntoJson}
            disabled={!state.grants.length && !Object.values(state.picks).some((k) => k.length) && !Object.keys(state.settingPairs).length}>
            Compose into JSON ↓
          </Button>
        </div>
      )}
      <Textarea
        label="Template content (JSON)"
        description="meta.package_key/version/status are stamped by the service — shape errors surface at submit/validate"
        value={state.content}
        onChange={(e) => setState({ ...state, content: e.currentTarget.value })}
        minRows={14}
        classNames={{ input: 'font-mono text-xs' }}
      />
    </>
  );
}

export default function PackageTemplatesPage() {
  const [tab, setTab] = useState<Tab>('ledger');
  const [loading, setLoading] = useState(true);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [packages, setPackages] = useState<PackageInfo[]>([]);
  const [coverage, setCoverage] = useState<CoverageRow[]>([]);
  const [coverageTotal, setCoverageTotal] = useState(0);
  const [coverageByTier, setCoverageByTier] = useState<{ subscription_tier: string; count: number }[]>([]);
  const [coverageTier, setCoverageTier] = useState('');
  // Unclaimed seeds are hidden by default — claim converts a seed into a
  // platform member, and coverage is the member-acceleration worklist.
  const [coverageIncludeUnclaimed, setCoverageIncludeUnclaimed] = useState(false);
  const [distribution, setDistribution] = useState<DistributionRow[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [filterPackage, setFilterPackage] = useState('');
  const [filterSource, setFilterSource] = useState('');

  // dry-run / apply modal
  const [modal, setModal] = useState<{
    tenantId: string;
    tenantName: string;
    packageKey: string;
    /** §7.3 operator lock — '' = auto from tenant category, '__base' = base. */
    variant: string;
    dryRun: ApplyResult | null;
    running: boolean;
    applying: boolean;
    applied: boolean;
  } | null>(null);

  // coverage row actions modal (seeds get seed/campaign/claim actions;
  // real tenants get the tenant dashboard)
  const [actionsRow, setActionsRow] = useState<CoverageRow | null>(null);
  // Ledger-row re-wrap: transition a minted tenant onto another variant
  // of the same package, or upgrade the lineage to a newer version.
  const [rewrap, setRewrap] = useState<{
    tenantId: string;
    tenantName: string;
    packageKey: string;
    mintedVariant: string;
    mintedVersion: number;
    variant: string;
  } | null>(null);
  const [actionVariant, setActionVariant] = useState('');
  const [mintingClaim, setMintingClaim] = useState(false);
  // coverage org expanders — tenant id → siblings visible
  const [expandedTenants, setExpandedTenants] = useState<Record<string, boolean>>({});

  // golden-tenant capture (§2.3) — writes a status='draft' registry row
  const [capture, setCapture] = useState<{
    tenantId: string;
    tierFilter: string;
    packageKey: string;
    variant: string;
    fanOut: boolean;
    includeSamples: boolean;
    sampleCount: 5 | 10 | 20 | 40;
    includeModulePicks: boolean;
    includeAllSettings: boolean;
    mode: 'tenant' | 'package';
    sourcePackage: string;
    sourceVariant: string;
    sourceVersion: number | '';
    busy: boolean;
    result: CaptureResponse | null;
  } | null>(null);
  const [tenantOptions, setTenantOptions] = useState<{ value: string; label: string }[]>([]);
  const tenantCategories = useRef<Record<string, { primary?: string; secondaries: string[] }>>({});
  const tenantTiers = useRef<Record<string, string>>({});
  // Display-name categories ("African Grocery") → slot-safe variant keys
  const categorySlug = (c: string) => c.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  // All category variant suggestions for a tenant: primary + secondaries,
  // slugified and deduped — primary first.
  const tenantCategoryOptions = (tenantId: string): string[] => {
    const t = tenantCategories.current[tenantId];
    if (!t) return [];
    return [...new Set([t.primary, ...(t.secondaries ?? []).sort((a, b) => a.localeCompare(b))]
      .filter((c): c is string => !!c)
      .map(categorySlug))];
  };
  // The platform's whole category vocabulary — every manifest variant +
  // every category used in the registry + every real tenant shelf
  // (coverage/lookup display names, slugified). Fallback suggestions so
  // the field always offers real options even when the tenant has no
  // categories and the package has no slots yet.
  const allCategoryOptions = (): string[] => [
    ...new Set([
      ...packages.flatMap((p) => p.variants ?? []),
      ...registry.map((r) => r.category).filter((c): c is string => !!c),
      ...Object.values(tenantCategories.current)
        .flatMap((t) => [t.primary, ...(t.secondaries ?? [])])
        .filter((c): c is string => !!c)
        .map(categorySlug),
    ]),
  ];
  const tenantsLoaded = useRef(false);

  // ── Registry tab state ────────────────────────────────────────────
  const [registry, setRegistry] = useState<RegistryVersion[]>([]);
  const [regFilterPackage, setRegFilterPackage] = useState('');
  const [regFilterCategory, setRegFilterCategory] = useState('');
  const [drift, setDrift] = useState<RegistryDriftRow[]>([]);
  const [regDetail, setRegDetail] = useState<RegistryVersion | null>(null);
  const [regBusy, setRegBusy] = useState(false);
  const [regValidation, setRegValidation] = useState<ValidationReport | null>(null);
  const [regDiff, setRegDiff] = useState<{ from: { id: string; label: string }; to: { id: string; label: string }; diff: RegistryDiff } | null>(null);
  const [regMode, setRegMode] = useState<'' | 'reject' | 'rollback'>('');
  const [regNote, setRegNote] = useState('');
  // Draft-content editing — composer state seeded from regDetail.content,
  // saved via PATCH /registry/drafts/:id (drafts only; in_review rejects
  // back to draft first).
  const [regEdit, setRegEdit] = useState<(ComposerState & { busy: boolean }) | null>(null);
  // Inline import result — persists below the toolbar so the outcome is
  // visible even if the toast is missed under modals/stacking.
  const [importNotice, setImportNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [newDraft, setNewDraft] = useState<{
    packageKey: string;
    category: string;
    content: string;
    busy: boolean;
    /** Assisted composer state — composes capture-shaped
     *  capabilities/settings into `content` on demand. */
    pickModule: string;
    pickKey: string;
    grantKey: string;
    settingKey: string;
    settingValue: string;
    picks: Record<string, string[]>;
    grants: string[];
    settingPairs: Record<string, unknown>;
  } | null>(null);
  const [vocabulary, setVocabulary] = useState<ComposerVocabulary | null>(null);
  const vocabularyLoaded = useRef(false);
  const [regSelected, setRegSelected] = useState<Set<string>>(new Set());
  const [regBulkBusy, setRegBulkBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // ── Package catalog (TENANT_PACKAGE_CATALOG_SPEC — 431) ─────────────
  const [catalog, setCatalog] = useState<PackageCatalogRow[]>([]);
  const [pkgTiers, setPkgTiers] = useState<PackageTierOption[]>([]);
  const [pkgModal, setPkgModal] = useState<{
    editing: PackageCatalogRow | null;
    displayName: string;
    packageKey: string;
    expectedTier: string;   // '' = non-tier package
    scope: 'tenant' | 'organization';
    publicKey: string;
    autoApply: boolean;
    notes: string;
    busy: boolean;
  } | null>(null);

  // Bulk pipeline — each Advance applies the next legal transition per
  // selected row (draft→submit, in_review→approve, approved→publish), so
  // a same-source batch moves through the lifecycle together while the
  // state machine + four-eyes stay enforced per row.
  const BULK_SELECTABLE = new Set(['draft', 'in_review', 'approved']);
  const NEXT_TRANSITION: Record<string, 'submit' | 'approve' | 'publish'> = {
    draft: 'submit', in_review: 'approve', approved: 'publish',
  };

  const advanceSelected = async () => {
    const rows = registry.filter((v) => regSelected.has(v.id) && NEXT_TRANSITION[v.status]);
    if (!rows.length) return;
    setRegBulkBusy(true);
    let ok = 0;
    const failures: string[] = [];
    for (const v of rows) {
      try {
        await packageTemplatesAdminService[NEXT_TRANSITION[v.status]](v.id);
        ok++;
      } catch (err) {
        failures.push(`${registryLabel(v)}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    setRegBulkBusy(false);
    setRegSelected(new Set());
    notifications.show({
      color: failures.length ? 'yellow' : 'green',
      message: `Advanced ${ok}/${rows.length} version${rows.length === 1 ? '' : 's'}` +
        (failures.length ? ` — ${failures.length} blocked (${failures[0]}${failures.length > 1 ? ', …' : ''})` : ''),
    });
    void load();
  };

  const discardSelected = async () => {
    const rows = registry.filter((v) => regSelected.has(v.id) && v.status === 'draft');
    if (!rows.length) return;
    setRegBulkBusy(true);
    for (const v of rows) {
      try { await packageTemplatesAdminService.discardDraft(v.id); } catch { /* reported by summary */ }
    }
    setRegBulkBusy(false);
    setRegSelected(new Set());
    notifications.show({ color: 'green', message: `Discarded ${rows.length} draft${rows.length === 1 ? '' : 's'}` });
    void load();
  };

  const openCapture = (tenantId = '', category = '') => {
    setCapture({ tenantId, tierFilter: '', packageKey: 'get_nearby', variant: category ? categorySlug(category) : '', fanOut: false, includeSamples: true, sampleCount: 10, includeModulePicks: true, includeAllSettings: true, mode: 'tenant', sourcePackage: '', sourceVariant: '', sourceVersion: '', busy: false, result: null });
    if (!tenantsLoaded.current) {
      tenantsLoaded.current = true;
      void platformHomeService.getTenants().then((list) => {
        if (list) {
          for (const t of list) {
            // Merge — /api/tenants returns no categories, so don't clobber
            // richer entries already populated from coverage rows.
            const prev = tenantCategories.current[t.id] ?? { secondaries: [] };
            tenantCategories.current[t.id] = {
              primary: t.primaryCategory ?? prev.primary,
              secondaries: t.secondaryCategories ?? prev.secondaries,
            };
            tenantTiers.current[t.id] = t.subscriptionTier ?? '';
          }
          setTenantOptions(
            list.map((t) => ({
              value: t.id,
              label: `${t.name ?? t.id} — ${t.id}${t.subscriptionTier ? ` · ${t.subscriptionTier}` : ''}${t.primaryCategory ? ` · ${t.primaryCategory}` : ''}`,
            })),
          );
        }
      });
    }
  };

  const runCapture = async () => {
    if (!capture?.packageKey) return;
    if (capture.mode === 'tenant' ? !capture.tenantId : !capture.sourcePackage) return;
    setCapture({ ...capture, busy: true, result: null });
    const result = await packageTemplatesAdminService.capture(
      capture.mode === 'package'
        ? {
            package_key: capture.packageKey,
            variant: capture.variant || undefined,
            source_package: capture.sourcePackage,
            source_variant: capture.sourceVariant || undefined,
            source_version: capture.sourceVersion === '' ? undefined : capture.sourceVersion,
          }
        : {
            tenant_id: capture.tenantId,
            package_key: capture.packageKey,
            variant: capture.fanOut ? undefined : capture.variant || undefined,
            include_samples: capture.includeSamples,
            sample_count: capture.includeSamples ? capture.sampleCount : undefined,
            include_module_picks: capture.includeModulePicks,
            include_all_settings: capture.includeAllSettings,
            fan_out: capture.fanOut || undefined,
          },
    );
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
      const [ledgerRes, coverageRes, distRes, analyticsRes, registryRes, driftRes, catalogRes, tierRes] = await Promise.all([
        packageTemplatesAdminService.getLedger({
          package: filterPackage || undefined,
          source: filterSource || undefined,
        }),
        packageTemplatesAdminService.getCoverage(coverageTier || undefined, coverageIncludeUnclaimed),
        packageTemplatesAdminService.getDistribution(),
        packageTemplatesAdminService.getAnalytics(),
        packageTemplatesAdminService.listRegistry().catch(() => []),
        packageTemplatesAdminService.getDrift().catch(() => []),
        packageTemplatesAdminService.listPackageCatalog().catch(() => []),
        packageTemplatesAdminService.listPackageTiers().catch(() => []),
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
        for (const r of coverageRes.rows) {
          // Merge — coverage is the richer source (seed-aware categories);
          // keep a previously populated value when this row lacks it.
          const prev = tenantCategories.current[r.id] ?? { secondaries: [] };
          tenantCategories.current[r.id] = {
            primary: r.primary_category ?? prev.primary,
            secondaries: r.secondary_categories ?? prev.secondaries,
          };
          tenantTiers.current[r.id] = r.subscription_tier ?? '';
        }
      }
      if (distRes) setDistribution(distRes.distribution);
      if (analyticsRes) setAnalytics(analyticsRes);
      setRegistry(registryRes);
      setDrift(driftRes);
      setCatalog(catalogRes);
      setPkgTiers(tierRes);
    } catch (err) {
      clientLogger.error('Failed to load package templates cockpit:', { detail: err });
      notifications.show({ color: 'red', message: 'Failed to load package templates data' });
    } finally {
      setLoading(false);
    }
  }, [filterPackage, filterSource, coverageTier, coverageIncludeUnclaimed]);

  useEffect(() => { void load(); }, [load]);

  const openDryRun = async (tenantId: string, tenantName: string, packageKey: string, variant = '') => {
    setModal({ tenantId, tenantName, packageKey, variant, dryRun: null, running: true, applying: false, applied: false });
    const result = await packageTemplatesAdminService.dryRun(tenantId, packageKey, variant || undefined);
    setModal((m) => (m ? { ...m, dryRun: result, running: false } : m));
  };

  const confirmApply = async () => {
    if (!modal) return;
    setModal({ ...modal, applying: true });
    const result = await packageTemplatesAdminService.apply(modal.tenantId, modal.packageKey, false, modal.variant || undefined);
    if (result) {
      notifications.show({ color: 'green', message: `Applied ${modal.packageKey} to ${modal.tenantName}` });
      setModal({ ...modal, applying: false, applied: true, dryRun: result });
      void load();
    } else {
      notifications.show({ color: 'red', message: 'Apply failed — see API error log' });
      setModal({ ...modal, applying: false });
    }
  };

  // ── Registry actions ───────────────────────────────────────────────
  const openRegDetail = async (v: RegistryVersion) => {
    setRegValidation(null);
    setRegDiff(null);
    setRegMode('');
    setRegNote('');
    setRegEdit(null);
    setRegDetail(v);
    // listRegistry rows lack content — fetch the full version for the viewer
    const full = await packageTemplatesAdminService.getVersion(v.id).catch(() => null);
    if (full) setRegDetail(full);
  };

  const regAction = async (fn: () => Promise<unknown>, okMsg: string) => {
    setRegBusy(true);
    try {
      await fn();
      notifications.show({ color: 'green', message: okMsg });
      setRegDetail(null);
      setRegMode('');
      setRegNote('');
      setRegValidation(null);
      setRegDiff(null);
      setRegEdit(null);
      void load();
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
    } finally {
      setRegBusy(false);
    }
  };

  /** Enter draft-content edit mode — seed the composer from the row's
   *  current content so existing grants/picks/settings show as chips. */
  const startRegEdit = (row = regDetail) => {
    if (!row?.content) return;
    if (!vocabularyLoaded.current) {
      vocabularyLoaded.current = true;
      void packageTemplatesAdminService.getVocabulary().then(setVocabulary);
    }
    const c = row.content as {
      capabilities?: { grants?: string[]; module_config?: Record<string, string[]> };
      settings?: Record<string, unknown>;
    };
    setRegEdit({
      busy: false,
      content: JSON.stringify(row.content, null, 2),
      pickModule: '', pickKey: '', grantKey: '', settingKey: '', settingValue: '',
      picks: { ...(c.capabilities?.module_config ?? {}) },
      grants: [...(c.capabilities?.grants ?? [])],
      settingPairs: { ...(c.settings ?? {}) },
    });
  };

  /** One-step "customize before approval": reject (note required, audited)
   *  returns the row to draft, then drops straight into the composer —
   *  the only legal edit path once a version is in_review. */
  const rejectAndEdit = async () => {
    if (!regDetail || !regNote.trim()) return;
    setRegBusy(true);
    try {
      await packageTemplatesAdminService.reject(regDetail.id, regNote.trim());
      const row = await packageTemplatesAdminService.getVersion(regDetail.id);
      notifications.show({ color: 'green', message: 'Rejected — edit, then resubmit' });
      setRegDetail(row);
      setRegMode('');
      setRegNote('');
      startRegEdit(row);
      void load();
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
    } finally {
      setRegBusy(false);
    }
  };

  const saveRegEdit = async () => {
    if (!regDetail || !regEdit) return;
    let doc: Record<string, unknown>;
    try { doc = JSON.parse(regEdit.content); } catch {
      notifications.show({ color: 'red', message: 'Content is not valid JSON' });
      return;
    }
    setRegEdit({ ...regEdit, busy: true });
    try {
      const row = await packageTemplatesAdminService.updateDraft(regDetail.id, doc);
      notifications.show({ color: 'green', message: `Draft ${registryLabel(row)} saved` });
      setRegDetail(row);
      setRegEdit(null);
      setRegValidation(null);
      void load();
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
      setRegEdit({ ...regEdit, busy: false });
    }
  };

  const runRegValidate = async (id: string) => {
    setRegBusy(true);
    try {
      setRegValidation(await packageTemplatesAdminService.validateVersion(id));
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
    } finally {
      setRegBusy(false);
    }
  };

  const runRegDiff = async (v: RegistryVersion) => {
    const current = registry.find(
      (r) => r.package_key === v.package_key && r.category === v.category && r.is_current,
    );
    if (!current || current.id === v.id) {
      notifications.show({ color: 'yellow', message: 'No serving version to diff against' });
      return;
    }
    setRegBusy(true);
    try {
      setRegDiff(await packageTemplatesAdminService.getRegistryDiff(current.id, v.id));
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
    } finally {
      setRegBusy(false);
    }
  };

  const exportVersion = async (v: RegistryVersion) => {
    try {
      const bundle = await packageTemplatesAdminService.exportBundle(v.id);
      if (!bundle) throw new Error('export failed');
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${v.package_key}${v.category ? `.${v.category}` : ''}-v${v.version}.bundle.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
    }
  };

  const importBundleFile = async (file: File) => {
    setImportNotice({ ok: true, message: `Importing ${file.name}…` });
    try {
      const bundle = JSON.parse(await file.text());
      const row = await packageTemplatesAdminService.importBundle(bundle);
      const msg = `Imported ${registryLabel(row)} — approved with pin preserved`;
      notifications.show({ color: 'green', message: msg });
      setImportNotice({ ok: true, message: msg });
      void load();
    } catch (err) {
      const msg = `Import failed: ${errMsg(err)}`;
      notifications.show({ color: 'red', message: msg });
      setImportNotice({ ok: false, message: msg });
    }
  };

  const createDraft = async () => {
    if (!newDraft?.packageKey) return;
    let content: Record<string, unknown>;
    try {
      content = JSON.parse(newDraft.content);
    } catch {
      notifications.show({ color: 'red', message: 'Content is not valid JSON' });
      return;
    }
    setNewDraft({ ...newDraft, busy: true });
    try {
      const row = await packageTemplatesAdminService.createDraft({
        package_key: newDraft.packageKey,
        category: newDraft.category || undefined,
        content,
      });
      notifications.show({ color: 'green', message: `Draft ${registryLabel(row)} created` });
      setNewDraft(null);
      void load();
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
      setNewDraft({ ...newDraft, busy: false });
    }
  };

  // ── Package catalog actions (TENANT_PACKAGE_CATALOG_SPEC) ─────────
  const openPkgModal = (editing: PackageCatalogRow | null = null) => {
    setPkgModal({
      editing,
      displayName: editing?.display_name ?? '',
      packageKey: editing?.package_key ?? '',
      expectedTier: editing?.expected_tier_key ?? '',
      scope: editing?.scope ?? 'tenant',
      publicKey: editing?.public_key ?? '',
      autoApply: editing?.auto_apply ?? false,
      notes: editing?.notes ?? '',
      busy: false,
    });
  };

  /** Client mirror of the server's name→key slug: 'Get Commerce' → 'get_commerce'. */
  const slugPreview = (name: string) => {
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return slug ? (slug.startsWith('get_') || slug === 'talk_to_us' ? slug : `get_${slug}`) : '';
  };

  const savePackage = async (andDraft: boolean) => {
    if (!pkgModal?.displayName.trim()) return;
    setPkgModal({ ...pkgModal, busy: true });
    try {
      const input = {
        display_name: pkgModal.displayName.trim(),
        ...(pkgModal.editing ? {} : { package_key: pkgModal.packageKey.trim() || undefined }),
        expected_tier_key: pkgModal.expectedTier || null,
        scope: pkgModal.scope,
        public_key: pkgModal.publicKey.trim() || null,
        auto_apply: pkgModal.autoApply,
        notes: pkgModal.notes.trim() || null,
      };
      const row = pkgModal.editing
        ? await packageTemplatesAdminService.updatePackage(pkgModal.editing.package_key, input)
        : await packageTemplatesAdminService.createPackage(input);
      notifications.show({ color: 'green', message: `${pkgModal.editing ? 'Updated' : 'Created'} ${row.package_key}` });
      const tier = pkgModal.expectedTier;
      setPkgModal(null);
      void load();
      if (andDraft) {
        if (!vocabularyLoaded.current) {
          vocabularyLoaded.current = true;
          void packageTemplatesAdminService.getVocabulary().then(setVocabulary);
        }
        setNewDraft({
          packageKey: row.package_key,
          category: '',
          content: JSON.stringify({
            meta: { package_key: row.package_key },
            tier: tier ? { tier_key: tier, trial: true } : { tier_key: null, trial: false },
            capabilities: { grants: [], module_config: {} },
            settings: {},
            sample_catalog: { source_stamp: 'TEMPLATE_DEMO', items: [] },
          }, null, 2),
          busy: false,
          pickModule: '', pickKey: '', grantKey: '', settingKey: '', settingValue: '',
          picks: {}, grants: [], settingPairs: {},
        });
      }
    } catch (err) {
      notifications.show({ color: 'red', message: errMsg(err) });
      setPkgModal({ ...pkgModal, busy: false });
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
        {(['registry', 'ledger', 'coverage', 'distribution', 'analytics'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              tab === t ? 'border-blue-600 text-blue-700' : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            {t === 'registry' ? 'Registry' : t === 'ledger' ? 'Fleet ledger' : t === 'coverage' ? 'Coverage (untemplated)' : t === 'distribution' ? 'Version distribution' : 'Analytics'}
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
                    <th className="py-2 pr-4"></th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((row) => {
                    const servingV = registry.find((r) =>
                      r.package_key === row.package_key &&
                      (r.category ?? '') === (row.diff?.variant ?? '') &&
                      r.is_current,
                    )?.version ?? null;
                    return (
                    <tr key={row.id} className="border-b border-neutral-100 align-top">
                      <td className="py-2 pr-4">
                        <Link href={`/t/${row.tenant_id}/dashboard`} className="text-blue-700 hover:underline">
                          {row.tenant_name ?? row.tenant_id}
                        </Link>
                        <div className="text-xs text-neutral-400 font-mono">{row.subscription_tier}</div>
                        {row.seed_status && row.seed_status !== 'claimed' && (
                          <Badge variant="outline" className="mt-0.5 border-amber-300 text-amber-700">
                            seed {row.seed_status}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 pr-4 font-mono">
                        {row.package_key}{row.diff?.variant ? `.${row.diff.variant}` : ''} v{row.version}
                        {servingV !== null && servingV !== row.version && (
                          <Badge variant="outline" className="ml-1.5 border-amber-300 text-amber-700">
                            v{servingV} serving
                          </Badge>
                        )}
                        {row.diff?.applied_organization_id && (
                          <div className="text-xs text-neutral-400">org: {row.diff.applied_organization_id}</div>
                        )}
                      </td>
                      <td className="py-2 pr-4">
                        <Badge variant="outline">{SOURCE_LABELS[row.source] ?? row.source}</Badge>
                      </td>
                      <td className="py-2 pr-4 whitespace-nowrap">{new Date(row.applied_at).toLocaleString()}</td>
                      <td className="py-2 pr-4">{row.applied_by ?? '—'}</td>
                      <td className="py-2 pr-4 text-xs text-neutral-600">{diffSummary(row)}</td>
                      <td className="py-2 pr-4 font-mono">{row.demo_items_remaining}</td>
                      <td className="py-2 pr-4">
                        <Button
                          size="xs"
                          variant="light"
                          leftSection={<RefreshCw size={12} />}
                          onClick={() => setRewrap({
                            tenantId: row.tenant_id,
                            tenantName: row.tenant_name ?? row.tenant_id,
                            packageKey: row.package_key,
                            mintedVariant: row.diff?.variant ?? '',
                            mintedVersion: row.version,
                            variant: '',
                          })}
                        >
                          Re-wrap…
                        </Button>
                      </td>
                    </tr>
                    );
                  })}
                  {ledger.length === 0 && !loading && (
                    <tr><td colSpan={8} className="py-6 text-center text-neutral-400">No applications recorded yet</td></tr>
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
              {coverageTotal} tenant{coverageTotal === 1 ? '' : 's'} with no template application — includes pending/inactive locations (a template is about the tenant's shape, not location status); archived/closed excluded. Unclaimed seeds are hidden unless requested — claim converts a seed into a platform member first. Golden = non-live, capture-reference candidate
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3 mb-4 items-center">
              <Select value={coverageTier} onChange={(e) => setCoverageTier(e.target.value)} className="w-64">
                {tierOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <Checkbox
                label="Include unclaimed seeds"
                checked={coverageIncludeUnclaimed}
                onChange={(e) => setCoverageIncludeUnclaimed(e.currentTarget.checked)}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-500 border-b">
                    <th className="py-2 pr-4">Tenant</th>
                    <th className="py-2 pr-4">Category</th>
                    <th className="py-2 pr-4">Tier</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Created</th>
                    <th className="py-2 pr-4">Dry-run</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.map((row) => {
                    const pkg = suggestedPackage(row.subscription_tier, catalog);
                    const blocker = dryRunBlocker(pkg, row);
                    const expanded = !!expandedTenants[row.id];
                    const siblings = row.siblings ?? [];
                    return (
                      <Fragment key={row.id}>
                      <tr className="border-b border-neutral-100">
                        <td className="py-2 pr-4">
                          <button
                            onClick={() => { setActionsRow(row); setActionVariant(''); }}
                            className="text-blue-700 hover:underline text-left"
                          >
                            {row.name}
                          </button>
                          {row.location_status && row.location_status !== 'active' && (
                            <Badge
                              variant="warning"
                              className="ml-2 bg-amber-100 text-amber-800"
                            >
                              golden
                            </Badge>
                          )}
                          {row.is_hero && (
                            <Badge variant="outline" className="ml-2">hero</Badge>
                          )}
                          <div className="text-xs text-neutral-400 font-mono">{row.slug}</div>
                          {row.organization_id && (
                            <button
                              onClick={() => setExpandedTenants((m) => ({ ...m, [row.id]: !expanded }))}
                              className="mt-0.5 flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                            >
                              <Network size={11} />
                              {row.organization_name ?? 'organization'} · {siblings.length + 1} location{siblings.length === 0 ? '' : 's'}
                              {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                            </button>
                          )}
                        </td>
                        <td className="py-2 pr-4 text-xs">
                          {row.primary_category ?? <span className="text-neutral-400">—</span>}
                          {row.secondary_categories?.length ? (
                            <span className="text-neutral-400"> + {[...row.secondary_categories].sort((a, b) => a.localeCompare(b)).join(', ')}</span>
                          ) : ''}
                        </td>
                        <td className="py-2 pr-4 font-mono">{row.subscription_tier}</td>
                        <td className="py-2 pr-4">
                          {row.subscription_status}
                          {row.location_status && row.location_status !== 'active' && (
                            <span className="text-neutral-400"> · {row.location_status}</span>
                          )}
                          {row.seed_status && row.seed_status !== 'claimed' && (
                            <span className="text-amber-600"> · seed {row.seed_status}</span>
                          )}
                        </td>
                        <td className="py-2 pr-4 whitespace-nowrap">{new Date(row.created_at).toLocaleDateString()}</td>
                        <td className="py-2 pr-4">
                          {pkg && !blocker ? (
                            <Button
                              size="xs"
                              variant="light"
                              leftSection={<Eye size={12} />}
                              onClick={() => void openDryRun(row.id, row.name, pkg)}
                            >
                              Dry-run {pkg}
                            </Button>
                          ) : (
                            <span className="text-xs text-neutral-400" title={blocker ?? undefined}>
                              —{blocker && blocker !== 'no package' ? ` ${blocker}` : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                      {expanded && siblings.map((s) => {
                        const sPkg = suggestedPackage(s.subscription_tier, catalog);
                        const sBlocker = dryRunBlocker(sPkg, { organization_id: row.organization_id, org_has_hero: row.org_has_hero });
                        return (
                          <tr key={s.id} className="border-b border-neutral-100 bg-indigo-50/40">
                            <td className="py-1.5 pr-4 pl-6" colSpan={2}>
                              <span className="text-xs text-neutral-600">
                                ↳ {s.name}
                                {s.is_hero && <Badge variant="outline" className="ml-1.5">hero</Badge>}
                                <span className="ml-2 font-mono text-neutral-400">{s.slug}</span>
                              </span>
                            </td>
                            <td className="py-1.5 pr-4 font-mono text-xs">{s.subscription_tier}</td>
                            <td className="py-1.5 pr-4" colSpan={2} />
                            <td className="py-1.5 pr-4">
                              {sPkg && !sBlocker ? (
                                <Button
                                  size="xs"
                                  variant="subtle"
                                  leftSection={<Eye size={12} />}
                                  onClick={() => void openDryRun(s.id, s.name, sPkg)}
                                >
                                  Dry-run {sPkg}
                                </Button>
                              ) : (
                                <span className="text-xs text-neutral-400" title={sBlocker ?? undefined}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      </Fragment>
                    );
                  })}
                  {coverage.length === 0 && !loading && (
                    <tr><td colSpan={6} className="py-6 text-center text-neutral-400">Every tenant has a template application</td></tr>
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
                  const pkg = packages.find((p) => p.packageKey === row.package_key);
                  const current = row.variant ? pkg?.variantCurrents?.[row.variant] : pkg?.current;
                  const isCurrent = current === row.version;
                  return (
                    <tr key={`${row.package_key}-${row.variant ?? ''}-${row.version}`} className="border-b border-neutral-100">
                      <td className="py-2 pr-4 font-mono">{row.package_key}{row.variant ? `.${row.variant}` : ''}</td>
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

      {tab === 'registry' && (
        <div className="space-y-6">
          {drift.some((d) => !d.in_sync) && (
            <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <div className="font-medium mb-1">Serving pin drift — DB pointer differs from the bundled manifest pin</div>
              {drift.filter((d) => !d.in_sync).map((d) => (
                <div key={`${d.package_key}.${d.category}`} className="font-mono text-xs">
                  {d.package_key}{d.category ? `.${d.category}` : ''} v{d.version}: db {d.db_sha256.slice(0, 12)}… vs repo {d.repo_pin ? `${d.repo_pin.slice(0, 12)}…` : '(no pin)'}
                </div>
              ))}
            </div>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Template registry</CardTitle>
              <CardDescription>
                Authoritative version registry — draft → in review → approved, with a per-env serving pointer.
                Approve is four-eyes (approver ≠ author); publish moves the pointer, rollback moves it back.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<Plus size={12} />}
                  onClick={() => openPkgModal()}
                >
                  New package
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<Plus size={12} />}
                  onClick={() => {
                    if (!vocabularyLoaded.current) {
                      vocabularyLoaded.current = true;
                      void packageTemplatesAdminService.getVocabulary().then(setVocabulary);
                    }
                    setNewDraft({
                      packageKey: '', category: '', busy: false,
                      content: '{\n  "meta": {\n    "package_key": ""\n  },\n  "tier": null,\n  "capabilities": {\n    "grants": [],\n    "module_config": {}\n  },\n  "settings": {},\n  "sample_catalog": { "source_stamp": "TEMPLATE_DEMO", "items": [] }\n}',
                      pickModule: '', pickKey: '', grantKey: '', settingKey: '', settingValue: '',
                      picks: {}, grants: [], settingPairs: {},
                    });
                  }}
                >
                  New draft
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<Upload size={12} />}
                  onClick={() => importInputRef.current?.click()}
                >
                  Import bundle
                </Button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void importBundleFile(f);
                    e.target.value = '';
                  }}
                />
                <Select
                  value={regFilterPackage}
                  // Category filter is package-dependent — clear it when the
                  // package changes so a stale category can't zero the list.
                  onChange={(e) => { setRegFilterPackage(e.target.value); setRegFilterCategory(''); }}
                  className="w-52"
                >
                  <option value="">All packages</option>
                  {[...new Set(registry.map((v) => v.package_key))].map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </Select>
                <Select value={regFilterCategory} onChange={(e) => setRegFilterCategory(e.target.value)} className="w-48">
                  <option value="">All categories</option>
                  <option value="__base">Base (no variant)</option>
                  {[...new Set(registry
                    .filter((v) => !regFilterPackage || v.package_key === regFilterPackage)
                    .map((v) => v.category).filter((c): c is string => !!c))]
                    .sort((a, b) => a.localeCompare(b)).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </div>
              {importNotice && (
                <div className={`flex items-center justify-between gap-3 mb-3 rounded border px-3 py-2 text-xs ${
                  importNotice.ok
                    ? 'border-green-200 bg-green-50 text-green-800'
                    : 'border-red-200 bg-red-50 text-red-800'
                }`}>
                  <span>{importNotice.message}</span>
                  <button className="text-current opacity-60 hover:opacity-100" onClick={() => setImportNotice(null)}>✕</button>
                </div>
              )}
              {(() => {
                const filtered = registry.filter((v) =>
                  (!regFilterPackage || v.package_key === regFilterPackage) &&
                  (!regFilterCategory || (regFilterCategory === '__base' ? !v.category : v.category === regFilterCategory)));
                const selectable = filtered.filter((v) => BULK_SELECTABLE.has(v.status));
                return (
                  <>
              {regSelected.size > 0 && (
                <div className="flex items-center gap-3 py-2 text-sm border-b">
                  <span className="font-medium">{regSelected.size} selected</span>
                  <Button size="xs" variant="light" loading={regBulkBusy} onClick={() => void advanceSelected()}>
                    Advance — submit drafts, approve reviews, publish approved
                  </Button>
                  {selectable.some((v) => regSelected.has(v.id) && v.status === 'draft') && (
                    <Button size="xs" variant="subtle" color="red" loading={regBulkBusy} onClick={() => void discardSelected()}>
                      Discard drafts
                    </Button>
                  )}
                  <Button size="xs" variant="subtle" onClick={() => setRegSelected(new Set())}>Clear</Button>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-neutral-500 border-b">
                      <th className="py-2 pr-2 w-8">
                        <Checkbox
                          size="xs"
                          checked={selectable.length > 0 && selectable.every((v) => regSelected.has(v.id))}
                          onChange={(e) => setRegSelected(
                            e.currentTarget.checked ? new Set(selectable.map((v) => v.id)) : new Set(),
                          )}
                        />
                      </th>
                      <th className="py-2 pr-4">Package</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Version</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Source</th>
                      <th className="py-2 pr-4">Author</th>
                      <th className="py-2 pr-4">Approver</th>
                      <th className="py-2 pr-4">Serving</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered
                      .map((v) => {
                      const badge = statusBadge(v);
                      return (
                        <tr
                          key={v.id}
                          className="border-b border-neutral-100 cursor-pointer hover:bg-neutral-50"
                          onClick={() => void openRegDetail(v)}
                        >
                          <td className="py-2 pr-2" onClick={(e) => e.stopPropagation()}>
                            {BULK_SELECTABLE.has(v.status) && (
                              <Checkbox
                                size="xs"
                                checked={regSelected.has(v.id)}
                                onChange={(e) => {
                                  const next = new Set(regSelected);
                                  if (e.currentTarget.checked) next.add(v.id); else next.delete(v.id);
                                  setRegSelected(next);
                                }}
                              />
                            )}
                          </td>
                          <td className="py-2 pr-4 font-mono">
                            {v.package_key}{v.category ? <span className="text-neutral-400">.{v.category}</span> : ''}
                          </td>
                          <td className="py-2 pr-4 text-xs">
                            {v.category ? <Badge variant="outline">{v.category}</Badge> : <span className="text-neutral-400">base</span>}
                          </td>
                          <td className="py-2 pr-4 font-mono">v{v.version}</td>
                          <td className="py-2 pr-4">
                            <span className={`inline-block rounded border px-1.5 py-0.5 text-xs ${badge.cls}`}>{badge.label}</span>
                          </td>
                          <td className="py-2 pr-4 text-xs">{v.source}{v.source_tenant ? ` (${v.source_tenant})` : ''}</td>
                          <td className="py-2 pr-4 text-xs">{v.created_by ?? '—'}</td>
                          <td className="py-2 pr-4 text-xs">{v.approved_by ?? '—'}</td>
                          <td className="py-2 pr-4">
                            {v.is_current && <Badge>serving</Badge>}
                          </td>
                        </tr>
                      );
                    })}
                    {registry.length === 0 && !loading && (
                      <tr><td colSpan={9} className="py-6 text-center text-neutral-400">Registry empty — migration 401 not applied on this env</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
                  </>
                );
              })()}
            </CardContent>
          </Card>
          {/* Package catalog — TENANT_PACKAGE_CATALOG_SPEC. The package →
              tier binding + public vocab live here now; creating a package is
              an operator write, not a code change. */}
          <Card>
            <CardHeader>
              <CardTitle>Packages</CardTitle>
              <CardDescription>
                The catalog — what each package binds to. New packages bind an existing tier
                (inactive tiers allowed); new tiers stay fixture-first contract work.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-4">
                <Button size="xs" variant="light" leftSection={<Plus size={12} />} onClick={() => openPkgModal()}>
                  New package
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-neutral-500 border-b">
                      <th className="py-2 pr-4">Package</th>
                      <th className="py-2 pr-4">Key</th>
                      <th className="py-2 pr-4">Bound tier</th>
                      <th className="py-2 pr-4">Scope</th>
                      <th className="py-2 pr-4">Public key</th>
                      <th className="py-2 pr-4">Auto-apply</th>
                      <th className="py-2 pr-4">Serving</th>
                      <th className="py-2 pr-4"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {catalog.map((p) => {
                      const tierOpt = pkgTiers.find((t) => t.tier_key === p.expected_tier_key);
                      return (
                        <tr key={p.package_key} className="border-b border-neutral-100">
                          <td className="py-2 pr-4">{p.display_name ?? '—'}</td>
                          <td className="py-2 pr-4 font-mono text-xs">{p.package_key}</td>
                          <td className="py-2 pr-4 font-mono text-xs">
                            {p.expected_tier_key ?? <span className="text-neutral-400">non-tier</span>}
                            {tierOpt && tierOpt.tier_class !== 'active' && (
                              <Badge variant="outline" className="ml-1 border-amber-300 text-amber-700">{tierOpt.tier_class.replace('_', ' ')}</Badge>
                            )}
                          </td>
                          <td className="py-2 pr-4 text-xs">{p.scope}</td>
                          <td className="py-2 pr-4 font-mono text-xs">{p.public_key ?? <span className="text-neutral-400">unpublished</span>}</td>
                          <td className="py-2 pr-4 text-xs">{p.auto_apply ? 'tier flip' : '—'}</td>
                          <td className="py-2 pr-4 font-mono text-xs">
                            {p.serving_version != null ? `v${p.serving_version}` : <span className="text-neutral-400">—</span>}
                          </td>
                          <td className="py-2 pr-4">
                            <Button size="xs" variant="light" leftSection={<Pencil size={12} />} onClick={() => openPkgModal(p)}>Edit</Button>
                          </td>
                        </tr>
                      );
                    })}
                    {catalog.length === 0 && !loading && (
                      <tr><td colSpan={8} className="py-6 text-center text-neutral-400">Catalog empty — migration 431 not applied on this env</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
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
              {(() => {
                const pkg = suggestedPackage(actionsRow.subscription_tier, catalog);
                if (!pkg || dryRunBlocker(pkg, actionsRow)) return null;
                // Manifest variants + every approved/serving registry category
                // for this package — registry-only slots (captured drafts)
                // must be lockable too.
                const variants = [...new Set([
                  ...(packages.find((p) => p.packageKey === pkg)?.variants ?? []),
                  ...registry
                    .filter((r) => r.package_key === pkg && r.category && (r.status === 'approved' || r.is_current))
                    .map((r) => r.category as string),
                ])];
                return (
                  <>
                    {variants.length > 0 && (
                      <Select
                        value={actionVariant}
                        onChange={(e) => setActionVariant(e.target.value)}
                        aria-label="Template variant"
                      >
                        <option value="">Auto — from tenant category</option>
                        <option value="__base">Base artifact</option>
                        {variants.map((v) => (
                          <option key={v} value={v}>{v} variant</option>
                        ))}
                      </Select>
                    )}
                    <Button
                      variant="light"
                      leftSection={<Eye size={14} />}
                      onClick={() => {
                        const row = actionsRow;
                        const v = actionVariant;
                        setActionsRow(null);
                        void openDryRun(row.id, row.name, pkg, v);
                      }}
                    >
                      Dry-run {pkg}
                    </Button>
                  </>
                );
              })()}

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
                onClick={() => { setActionsRow(null); openCapture(actionsRow.id, actionsRow.primary_category ?? ''); }}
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

      {/* Ledger-row re-wrap — transition a minted tenant to another
          variant of the same package, or pick up a newer version. Same
          variant lock semantics as the coverage actions modal; the
          dry-run/apply modal does the rest. */}
      <Modal
        isOpen={rewrap !== null}
        onClose={() => setRewrap(null)}
        title={rewrap ? `Re-wrap ${rewrap.tenantName}` : ''}
      >
        {rewrap && (
          <div className="space-y-4">
            <div className="text-sm">
              Minted on <span className="font-mono">{rewrap.packageKey}{rewrap.mintedVariant ? `.${rewrap.mintedVariant}` : ''} v{rewrap.mintedVersion}</span>.
              A re-wrap mints a new ledger row — settings the prior mint stamped and the
              tenant never customized transition to the new template's values; anything
              the tenant changed stays theirs.
            </div>
            {(() => {
              const variants = [...new Set([
                ...(packages.find((p) => p.packageKey === rewrap.packageKey)?.variants ?? []),
                ...registry
                  .filter((r) => r.package_key === rewrap.packageKey && r.category && (r.status === 'approved' || r.is_current))
                  .map((r) => r.category as string),
              ])];
              return (
                <>
                  {variants.length > 0 && (
                    <Select
                      label="Target variant"
                      value={rewrap.variant}
                      onChange={(e) => setRewrap({ ...rewrap, variant: e.target.value })}
                    >
                      <option value="">Auto — from tenant category</option>
                      <option value="__base">Base artifact</option>
                      {variants.map((v) => (
                        <option key={v} value={v}>{v}{v === rewrap.mintedVariant ? ' (current)' : ''}</option>
                      ))}
                    </Select>
                  )}
                  <Button
                    variant="light"
                    leftSection={<Eye size={14} />}
                    onClick={() => {
                      const r = rewrap;
                      setRewrap(null);
                      void openDryRun(r.tenantId, r.tenantName, r.packageKey, r.variant);
                    }}
                  >
                    Dry-run {rewrap.packageKey}
                  </Button>
                </>
              );
            })()}
            <ModalFooter>
              <Button variant="subtle" onClick={() => setRewrap(null)}>Close</Button>
            </ModalFooter>
          </div>
        )}
      </Modal>

      {/* Golden-tenant capture (§2.3) — writes a status='draft' registry
          row; it then moves through the normal review pipeline. */}
      <Modal
        isOpen={capture !== null}
        onClose={() => setCapture(null)}
        title={capture?.result ? `Draft captured — ${registryLabel(capture.result.draft)}` : 'Capture as draft'}
        size="lg"
      >
        {capture && (
          <div className="space-y-4">
            {!capture.result ? (
              <>
                <Select
                  label="Capture from"
                  value={capture.mode}
                  onChange={(e) => setCapture({ ...capture, mode: e.target.value as 'tenant' | 'package' })}
                >
                  <option value="tenant">Donor tenant</option>
                  <option value="package">Existing package version</option>
                </Select>
                {capture.mode === 'package' && (
                  <div className="grid grid-cols-3 gap-3">
                    <Select
                      label="Source package"
                      value={capture.sourcePackage}
                      onChange={(e) => setCapture({ ...capture, sourcePackage: e.target.value, sourceVariant: '', sourceVersion: '' })}
                    >
                      <option value="">Select…</option>
                      {[...new Set(registry.filter((r) => r.status === 'approved' || r.is_current).map((r) => r.package_key))]
                        .sort().map((p) => <option key={p} value={p}>{p}</option>)}
                    </Select>
                    <Select
                      label="Source variant"
                      value={capture.sourceVariant}
                      onChange={(e) => setCapture({ ...capture, sourceVariant: e.target.value, sourceVersion: '' })}
                    >
                      <option value="">base</option>
                      {[...new Set(registry
                        .filter((r) => r.package_key === capture.sourcePackage && r.category && (r.status === 'approved' || r.is_current))
                        .map((r) => r.category))]
                        .sort().map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                    <Select
                      label="Source version"
                      value={String(capture.sourceVersion)}
                      onChange={(e) => setCapture({ ...capture, sourceVersion: e.target.value === '' ? '' : Number(e.target.value) })}
                    >
                      <option value="">serving / latest approved</option>
                      {registry
                        .filter((r) => r.package_key === capture.sourcePackage && r.category === capture.sourceVariant && (r.status === 'approved' || r.is_current))
                        .sort((a, b) => b.version - a.version)
                        .map((r) => <option key={r.version} value={r.version}>v{r.version}{r.is_current ? ' (serving)' : ''}</option>)}
                    </Select>
                  </div>
                )}
                {capture.mode === 'tenant' && <>
                <Select
                  label="Tier"
                  value={capture.tierFilter}
                  onChange={(e) => {
                    const tier = e.target.value;
                    setCapture({
                      ...capture,
                      tierFilter: tier,
                      // Prefill the natural package for the tier — tenant
                      // selection may still refine it; both overridable.
                      packageKey: (tier && suggestedPackage(tier, catalog)) || capture.packageKey,
                      // Drop the tenant pick when it's outside the new tier.
                      tenantId: (!tier || tenantTiers.current[capture.tenantId] === tier)
                        ? capture.tenantId : '',
                    });
                  }}
                >
                  <option value="">All tiers</option>
                  {[...new Set(tenantOptions.map((o) => tenantTiers.current[o.value]).filter(Boolean))]
                    .sort().map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
                <SearchableSelect
                  label="Reference tenant"
                  description="The tenant whose current config becomes the template — type to filter by name, ID, or tier"
                  placeholder={tenantOptions.length ? 'Search tenants…' : 'Loading tenants…'}
                  searchable
                  data={capture.tierFilter
                    ? tenantOptions.filter((o) => tenantTiers.current[o.value] === capture.tierFilter)
                    : tenantOptions}
                  value={capture.tenantId || null}
                  onChange={(v) => {
                    setCapture({
                      ...capture,
                      tenantId: v ?? '',
                      // Prefill the natural package for the tenant's tier —
                      // overridable: cross-tier captures are legitimate.
                      packageKey: (v && suggestedPackage(tenantTiers.current[v], catalog)) || capture.packageKey,
                    });
                    // Non-coverage tenants (e.g. already-templated) have no
                    // map entry — resolve their shelves from the API union.
                    if (v && !tenantCategoryOptions(v).length) {
                      void packageTemplatesAdminService.getTenantCategories(v).then((cats) => {
                        if (!cats) return;
                        const prev = tenantCategories.current[v] ?? { secondaries: [] };
                        tenantCategories.current[v] = {
                          primary: cats.primary ?? prev.primary,
                          secondaries: cats.secondaries.length ? cats.secondaries : prev.secondaries,
                        };
                        setCapture((c) => (c ? { ...c } : c));
                      });
                    }
                  }}
                />
                </>}
                <div className="grid grid-cols-2 gap-3">
                  <Select
                    value={capture.packageKey}
                    onChange={(e) => setCapture({ ...capture, packageKey: e.target.value })}
                  >
                    {packages.map((p) => <option key={p.packageKey} value={p.packageKey}>{p.packageKey}</option>)}
                  </Select>
                  <Autocomplete
                    label="Variant (optional)"
                    description={capture.fanOut
                      ? 'Fan-out on — one draft per shelf; this field is ignored'
                      : '§7.3 category — the tenant\'s categories + known slots suggested; a new name creates a new slot'}
                    disabled={capture.fanOut}
                    value={capture.variant}
                    placeholder={tenantCategoryOptions(capture.tenantId)[0] ?? 'category_slot'}
                    onChange={(v) => setCapture({ ...capture, variant: v.trim() })}
                    limit={30}
                    // Autocomplete filters options by the field value — a
                    // prefilled category collapses the list to itself. The
                    // clear button restores the full shelf list in one click.
                    rightSection={capture.variant && !capture.fanOut ? (
                      <CloseButton size="sm" onClick={() => setCapture({ ...capture, variant: '' })} />
                    ) : null}
                    rightSectionPointerEvents="all"
                    data={[...new Set([
                      ...tenantCategoryOptions(capture.tenantId),
                      ...[
                        ...(packages.find((p) => p.packageKey === capture.packageKey)?.variants ?? []),
                        ...registry
                          .filter((r) => r.package_key === capture.packageKey && r.category)
                          .map((r) => r.category as string),
                        ...allCategoryOptions(),
                      ].sort((a, b) => a.localeCompare(b)),
                    ])]}
                  />
                </div>
                {capture.mode === 'tenant' && <>
                  <Checkbox
                    label={`Capture all shelves — one draft per category (${tenantCategoryOptions(capture.tenantId).length || 'no categories → single base draft'})`}
                    description="Fans out across the tenant's live category surfaces: primary + every secondary becomes its own variant draft"
                    checked={capture.fanOut}
                    onChange={(e) => setCapture({ ...capture, fanOut: e.currentTarget.checked })}
                  />
                  <Checkbox
                    label="Include module picks (donor's capability-module selections → module_config — the look-and-feel layer)"
                    description="Layout, QR style, gallery mode, widget config… captured as polite picks: a target that already configured a module keeps its own choices"
                    checked={capture.includeModulePicks}
                    onChange={(e) => setCapture({ ...capture, includeModulePicks: e.currentTarget.checked })}
                  />
                  <Checkbox
                    label="Clone all merchant settings (every tenant_*_settings column, not just artifact-declared keys)"
                    description="Pages &amp; Sections, option toggles, per-module config blobs — the settings half of the look-and-feel clone"
                    checked={capture.includeAllSettings}
                    onChange={(e) => setCapture({ ...capture, includeAllSettings: e.currentTarget.checked })}
                  />
                  <div className="flex items-end justify-between gap-4">
                    <Checkbox
                      label="Include sample catalog (platform items → sanitized TEMPLATE_DEMO samples; POS-synced excluded)"
                      checked={capture.includeSamples}
                      onChange={(e) => setCapture({ ...capture, includeSamples: e.currentTarget.checked })}
                    />
                    <Select
                      value={String(capture.sampleCount)}
                      onChange={(e) => setCapture({ ...capture, sampleCount: Number(e.target.value) as 5 | 10 | 20 | 40 })}
                      disabled={!capture.includeSamples}
                      className="w-24 shrink-0"
                      aria-label="Sample items"
                    >
                      {[5, 10, 20, 40].map((n) => <option key={n} value={n}>{n} items</option>)}
                    </Select>
                  </div>
                </>}
                <ModalFooter>
                  <Button variant="subtle" onClick={() => setCapture(null)}>Cancel</Button>
                  <Button
                    leftSection={<Camera size={14} />}
                    loading={capture.busy}
                    disabled={!capture.packageKey || (capture.mode === 'tenant' ? !capture.tenantId : !capture.sourcePackage)}
                    onClick={() => void runCapture()}
                  >
                    Capture
                  </Button>
                </ModalFooter>
              </>
            ) : (
              <>
                <div className="text-sm text-neutral-600 space-y-1">
                  {capture.result.drafts?.length ? (
                    <p>
                      <b>{capture.result.drafts.length} drafts</b> captured — one per category shelf:{' '}
                      {(capture.result.categories ?? []).map((c) => (
                        <code key={c} className="font-mono text-xs mr-1">{c}</code>
                      ))}
                    </p>
                  ) : (
                    <p>
                      <code className="font-mono text-xs">{registryLabel(capture.result.draft)}</code> captured
                      as a registry <b>draft</b> — it is now in the review queue.
                    </p>
                  )}
                  {capture.result.reconcile && (
                    capture.result.reconcile.droppedInBag.length +
                    capture.result.reconcile.droppedVetoed.length +
                    capture.result.reconcile.droppedMarketed.length +
                    capture.result.reconcile.droppedSentinels.length +
                    capture.result.reconcile.droppedPicks.length +
                    capture.result.reconcile.trimmedSamples
                  ) > 0 && (
                    <p className="text-xs">
                      Capture reconcile — kept {capture.result.reconcile!.kept.length} grants; dropped{' '}
                      {[
                        capture.result.reconcile!.droppedSentinels.length ? `${capture.result.reconcile!.droppedSentinels.length} sentinel (${capture.result.reconcile!.droppedSentinels.join(', ')})` : null,
                        capture.result.reconcile!.droppedInBag.length ? `${capture.result.reconcile!.droppedInBag.length} already-in-tier` : null,
                        capture.result.reconcile!.droppedVetoed.length ? `${capture.result.reconcile!.droppedVetoed.length} tier-vetoed (${capture.result.reconcile!.droppedVetoed.join(', ')})` : null,
                        capture.result.reconcile!.droppedMarketed.length ? `${capture.result.reconcile!.droppedMarketed.length} marketed-addon (${capture.result.reconcile!.droppedMarketed.join(', ')})` : null,
                        capture.result.reconcile!.droppedPicks.length ? `${capture.result.reconcile!.droppedPicks.length} module picks (${capture.result.reconcile!.droppedPicks.join(', ')})` : null,
                        capture.result.reconcile!.trimmedSamples ? `${capture.result.reconcile!.trimmedSamples} samples over limit` : null,
                      ].filter(Boolean).join('; ')}.
                    </p>
                  )}
                  <p className="text-xs text-neutral-500">
                    Next: validate → submit → a different admin approves (four-eyes) → publish. Manage {capture.result.drafts?.length ? 'them' : 'it'} on the Registry tab.
                  </p>
                </div>
                <div className="relative">
                  <Button
                    size="xs"
                    variant="light"
                    className="absolute top-2 right-2 z-10"
                    onClick={() => {
                      const d = capture.result!.drafts?.[0] ?? capture.result!.draft;
                      void navigator.clipboard.writeText(JSON.stringify(d?.content ?? {}, null, 2));
                      notifications.show({ color: 'green', message: 'Draft content copied' });
                    }}
                  >
                    Copy JSON
                  </Button>
                  <pre className="text-xs bg-neutral-50 border rounded p-3 max-h-96 overflow-auto">
                    {JSON.stringify((capture.result.drafts?.[0] ?? capture.result.draft)?.content ?? {}, null, 2)}
                  </pre>
                </div>
                <ModalFooter>
                  <Button variant="subtle" onClick={() => setCapture(null)}>Close</Button>
                  <Button
                    variant="light"
                    onClick={() => {
                      const d = capture.result!.drafts?.[0] ?? capture.result!.draft;
                      setCapture(null);
                      setTab('registry');
                      void openRegDetail(d);
                    }}
                  >
                    Open in Registry
                  </Button>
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

      {/* Registry version detail — provenance, validation, diff, and the
          lifecycle actions for its status. */}
      <Modal
        isOpen={regDetail !== null}
        onClose={() => { setRegDetail(null); setRegEdit(null); }}
        title={regDetail ? registryLabel(regDetail) : ''}
        size="lg"
      >
        {regDetail && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-block rounded border px-1.5 py-0.5 text-xs ${statusBadge(regDetail).cls}`}>
                {statusBadge(regDetail).label}
              </span>
              {regDetail.is_current && <Badge>serving this env</Badge>}
              <Badge variant="outline">{regDetail.source}</Badge>
              <span className="text-xs text-neutral-400 font-mono">{regDetail.id}</span>
            </div>

            <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1 text-xs">
              <dt className="text-neutral-500">Author</dt>
              <dd className="col-span-2 font-mono">{regDetail.created_by ?? '—'}{regDetail.created_at ? ` · ${new Date(regDetail.created_at).toLocaleString()}` : ''}</dd>
              <dt className="text-neutral-500">Submitted</dt>
              <dd className="col-span-2 font-mono">{regDetail.submitted_by ? `${regDetail.submitted_by} · ${new Date(regDetail.submitted_at!).toLocaleString()}` : '—'}</dd>
              <dt className="text-neutral-500">Approved</dt>
              <dd className="col-span-2 font-mono">{regDetail.approved_by ? `${regDetail.approved_by} · ${new Date(regDetail.approved_at!).toLocaleString()}` : '—'}</dd>
              <dt className="text-neutral-500">sha256</dt>
              <dd className="col-span-2 font-mono truncate">{regDetail.sha256}</dd>
            </dl>

            {regDetail.rejection_note && (
              <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 text-xs">
                Rejected: {regDetail.rejection_note}
              </div>
            )}

            {regValidation && (
              <div className={`rounded border px-3 py-2 text-xs ${regValidation.errors.length ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
                {regValidation.errors.length === 0 && <div>Validation clean</div>}
                {regValidation.errors.map((e, i) => <div key={i}>{e}</div>)}
                {regValidation.warnings.map((w, i) => <div key={`w${i}`} className="text-amber-700">{w}</div>)}
              </div>
            )}

            {regDiff && (
              <div className="rounded border px-3 py-2 text-xs space-y-1">
                <div className="font-medium">{regDiff.from.label} → {regDiff.to.label}</div>
                {Object.keys(regDiff.diff).length === 0 && <div className="text-neutral-500">Identical content</div>}
                {Object.entries(regDiff.diff).map(([section]) => (
                  <div key={section} className="font-mono">changed: {section}</div>
                ))}
              </div>
            )}

            {(regMode === 'reject' || regMode === 'rollback') && (
              <Textarea
                label={regMode === 'reject' ? 'Rejection note (required)' : 'Rollback reason (required, audited)'}
                value={regNote}
                onChange={(e) => setRegNote(e.currentTarget.value)}
                minRows={2}
              />
            )}

            <div className="flex flex-wrap gap-2">
              <Button size="xs" variant="light" leftSection={<ShieldCheck size={12} />} loading={regBusy} onClick={() => void runRegValidate(regDetail.id)}>
                Validate
              </Button>
              <Button size="xs" variant="light" leftSection={<FileDiff size={12} />} loading={regBusy} onClick={() => void runRegDiff(regDetail)}>
                Diff vs serving
              </Button>
              {regDetail.status === 'approved' && (
                <Button size="xs" variant="light" leftSection={<Download size={12} />} onClick={() => void exportVersion(regDetail)}>
                  Export bundle
                </Button>
              )}
            </div>

            <ModalFooter>
              <Button variant="subtle" onClick={() => { setRegDetail(null); setRegEdit(null); }}>Close</Button>
              {regEdit && (
                <>
                  <Button size="xs" variant="subtle" onClick={() => setRegEdit(null)}>Cancel edit</Button>
                  <Button size="xs" leftSection={<CheckCircle2 size={12} />} loading={regEdit.busy}
                    onClick={() => void saveRegEdit()}>
                    Save draft content
                  </Button>
                </>
              )}
              {regDetail.status === 'draft' && !regEdit && (
                <>
                  <Button size="xs" variant="subtle" color="red" leftSection={<Trash2 size={12} />} loading={regBusy}
                    onClick={() => void regAction(() => packageTemplatesAdminService.discardDraft(regDetail.id), 'Draft discarded')}>
                    Discard
                  </Button>
                  <Button size="xs" variant="light" onClick={() => startRegEdit()}>
                    Edit content
                  </Button>
                  <Button size="xs" leftSection={<Send size={12} />} loading={regBusy}
                    onClick={() => void regAction(() => packageTemplatesAdminService.submit(regDetail.id), 'Submitted for review')}>
                    Submit for review
                  </Button>
                </>
              )}
              {regDetail.status === 'in_review' && regMode !== 'reject' && (
                <>
                  <Button size="xs" variant="subtle" color="red" onClick={() => setRegMode('reject')}>
                    Reject…
                  </Button>
                  <Button size="xs" leftSection={<CheckCircle2 size={12} />} loading={regBusy}
                    onClick={() => void regAction(() => packageTemplatesAdminService.approve(regDetail.id), 'Approved — pin stamped')}>
                    Approve
                  </Button>
                </>
              )}
              {regDetail.status === 'in_review' && regMode === 'reject' && (
                <>
                  <Button size="xs" color="red" leftSection={<XCircle size={12} />} loading={regBusy} disabled={!regNote.trim()}
                    onClick={() => void regAction(() => packageTemplatesAdminService.reject(regDetail.id, regNote.trim()), 'Rejected — returned to draft')}>
                    Confirm reject
                  </Button>
                  <Button size="xs" variant="light" loading={regBusy} disabled={!regNote.trim()}
                    onClick={() => void rejectAndEdit()}>
                    Reject &amp; edit
                  </Button>
                </>
              )}
              {regDetail.status === 'approved' && regMode !== 'rollback' && (
                <>
                  {!regDetail.is_current && (
                    <>
                      <Button size="xs" variant="subtle" color="red" leftSection={<Trash2 size={12} />} loading={regBusy}
                        onClick={() => void regAction(() => packageTemplatesAdminService.retire(regDetail.id), 'Retired')}>
                        Retire
                      </Button>
                      <Button size="xs" leftSection={<Play size={12} />} loading={regBusy}
                        onClick={() => void regAction(() => packageTemplatesAdminService.publish(regDetail.id), 'Published — serving pointer moved')}>
                        Publish (set serving)
                      </Button>
                    </>
                  )}
                  {regDetail.is_current && (
                    <Button size="xs" variant="subtle" color="orange" leftSection={<RotateCcw size={12} />} onClick={() => setRegMode('rollback')}>
                      Roll back…
                    </Button>
                  )}
                </>
              )}
              {regDetail.status === 'approved' && regDetail.is_current && regMode === 'rollback' && (
                <Button size="xs" color="orange" leftSection={<RotateCcw size={12} />} loading={regBusy} disabled={!regNote.trim()}
                  onClick={() => void regAction(
                    () => packageTemplatesAdminService.rollback(regDetail.package_key, { category: regDetail.category || undefined, reason: regNote.trim() }),
                    'Rolled back — pointer moved to prior approved version',
                  )}>
                  Confirm rollback
                </Button>
              )}
            </ModalFooter>

            {regEdit ? (
              <ComposerPanel state={regEdit} setState={(s) => setRegEdit({ ...regEdit, ...s })} vocabulary={vocabulary} />
            ) : regDetail.content && (
              <details className="text-xs">
                <summary className="cursor-pointer text-neutral-500">Content JSON</summary>
                <pre className="bg-neutral-50 border rounded p-3 mt-1 max-h-80 overflow-auto">
                  {JSON.stringify(regDetail.content, null, 2)}
                </pre>
              </details>
            )}
          </div>
        )}
      </Modal>

      {/* Authored draft — paste artifact JSON into a draft row. */}
      <Modal
        isOpen={newDraft !== null}
        onClose={() => setNewDraft(null)}
        title="New template draft"
        size="lg"
      >
        {newDraft && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Select value={newDraft.packageKey} onChange={(e) => setNewDraft({ ...newDraft, packageKey: e.target.value })}>
                <option value="">— select package —</option>
                {[...new Set([
                  ...packages.map((p) => p.packageKey),
                  ...catalog.map((c) => c.package_key),
                ])].sort().map((k) => <option key={k} value={k}>{k}</option>)}
              </Select>
              <Autocomplete
                label="Variant (optional)"
                description="§7.3 category — the selected package's slots (all platform categories when no package); a new name creates a new slot"
                value={newDraft.category}
                onChange={(v) => setNewDraft({ ...newDraft, category: v.trim() })}
                limit={30}
                rightSection={newDraft.category ? (
                  <CloseButton size="sm" onClick={() => setNewDraft({ ...newDraft, category: '' })} />
                ) : null}
                rightSectionPointerEvents="all"
                // Package-dependent: a chosen package narrows to its slots
                // (manifest variants + registry categories); no package →
                // the full platform vocabulary.
                data={[...(newDraft.packageKey
                  ? new Set([
                      ...(packages.find((p) => p.packageKey === newDraft.packageKey)?.variants ?? []),
                      ...registry
                        .filter((r) => r.package_key === newDraft.packageKey && r.category)
                        .map((r) => r.category as string),
                    ])
                  : new Set(allCategoryOptions()))]
                  .sort((a, b) => a.localeCompare(b))}
              />
            </div>
            <ComposerPanel state={newDraft} setState={(s) => setNewDraft({ ...newDraft, ...s })} vocabulary={vocabulary} />
            <ModalFooter>
              <Button variant="subtle" onClick={() => setNewDraft(null)}>Cancel</Button>
              <Button loading={newDraft.busy} disabled={!newDraft.packageKey} onClick={() => void createDraft()}>
                Create draft
              </Button>
            </ModalFooter>
          </div>
        )}
      </Modal>

      {/* Package catalog — create/edit a package's binding (catalog spec).
          This is the platform-operation path: no code change, no migration. */}
      <Modal
        isOpen={pkgModal !== null}
        onClose={() => setPkgModal(null)}
        title={pkgModal?.editing ? `Edit package — ${pkgModal.editing.package_key}` : 'New package'}
        size="lg"
      >
        {pkgModal && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <TextInput
                label="Display name"
                description="Public-facing name, e.g. Get Commerce"
                value={pkgModal.displayName}
                onChange={(e) => setPkgModal({ ...pkgModal, displayName: e.currentTarget.value })}
                disabled={pkgModal.busy}
              />
              <TextInput
                label="Package key"
                description={pkgModal.editing ? 'Keys are immutable' : `Derived from the name — ${slugPreview(pkgModal.displayName) || 'get_…'} (override only for special shapes)`}
                value={pkgModal.editing ? pkgModal.editing.package_key : pkgModal.packageKey || slugPreview(pkgModal.displayName)}
                onChange={(e) => setPkgModal({ ...pkgModal, packageKey: e.currentTarget.value })}
                disabled={!!pkgModal.editing || pkgModal.busy}
                classNames={{ input: 'font-mono' }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SearchableSelect
                label="Bound tier"
                description={pkgModal.scope === 'organization'
                  ? "The ORGANIZATION's tier this package aligns to (organization | chain_*) — asserted against organizations_list.subscription_tier, not tier.tier_key."
                  : "The tier the template declares (S1). Non-tier packages (established/franchised) leave this empty."}
                value={pkgModal.expectedTier}
                onChange={(v) => setPkgModal({ ...pkgModal, expectedTier: v ?? '' })}
                disabled={pkgModal.busy}
                data={[
                  { value: '', label: '— non-tier package —' },
                  ...pkgTiers.map((t) => ({
                    value: t.tier_key,
                    label: `${t.tier_key}${t.display_name ? ` — ${t.display_name}` : ''}${t.tier_class !== 'active' ? ` (${t.tier_class.replace('_', ' ')})` : ''}`,
                  })),
                ]}
              />
              <SearchableSelect
                label="Scope"
                description="organization packages write on the org hero tenant"
                value={pkgModal.scope}
                onChange={(v) => setPkgModal({ ...pkgModal, scope: (v as 'tenant' | 'organization') ?? 'tenant' })}
                disabled={pkgModal.busy}
                data={[
                  { value: 'tenant', label: 'tenant' },
                  { value: 'organization', label: 'organization' },
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextInput
                label="Public key (optional)"
                description="The ?package= wire vocabulary — empty = unpublished (S9 warns, never blocks)"
                value={pkgModal.publicKey}
                onChange={(e) => setPkgModal({ ...pkgModal, publicKey: e.currentTarget.value })}
                disabled={pkgModal.busy}
                classNames={{ input: 'font-mono' }}
              />
              <TextInput
                label="Notes (optional)"
                value={pkgModal.notes}
                onChange={(e) => setPkgModal({ ...pkgModal, notes: e.currentTarget.value })}
                disabled={pkgModal.busy}
              />
            </div>
            <Checkbox
              label="Auto-apply on tier flip (Path D — subscription activation / rung selection)"
              checked={pkgModal.autoApply}
              onChange={(e) => setPkgModal({ ...pkgModal, autoApply: e.currentTarget.checked })}
              disabled={!pkgModal.expectedTier || pkgModal.busy}
            />
            {pkgModal.expectedTier && pkgTiers.find((t) => t.tier_key === pkgModal.expectedTier)?.tier_class !== 'active' && (
              <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {pkgModal.expectedTier} is inactive legacy — drafts will validate with the
                standard "not in tier_classes.active" warning, not an error.
              </div>
            )}
            <ModalFooter>
              <Button variant="subtle" onClick={() => setPkgModal(null)}>Cancel</Button>
              {!pkgModal.editing && (
                <Button variant="light" loading={pkgModal.busy} disabled={!pkgModal.displayName.trim()} onClick={() => void savePackage(true)}>
                  Create + new draft
                </Button>
              )}
              <Button loading={pkgModal.busy} disabled={!pkgModal.displayName.trim()} onClick={() => void savePackage(false)}>
                {pkgModal.editing ? 'Save' : 'Create package'}
              </Button>
            </ModalFooter>
          </div>
        )}
      </Modal>
    </div>
  );
}
