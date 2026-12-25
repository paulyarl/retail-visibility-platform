/**
 * TemplateRegistryService — the platform-native lifecycle engine
 * (TENANT_PACKAGE_TEMPLATE_PLATFORM_REGISTRY_SPEC). The DB registry is
 * authoritative for serving; version rows are immutable once approved;
 * 'current' is a per-env pointer row, never a version flag.
 *
 * State machine: draft → in_review → approved → (serving pointer)
 *                draft ⇄ rejected→draft; approved → superseded | retired
 * SOP controls: four-eyes approve (creator ≠ approver — controlled by the
 * platform_settings_list.template_four_eyes_required switch in the admin UI;
 * TEMPLATE_FOUR_EYES env is the pre-migration fallback, default strict.
 * Relaxed approvals stamp four_eyes_waived into the approved content),
 * validation gates at submit + approve, every transition audited by the
 * route layer.
 *
 * Tables are raw-SQL (not in schema.prisma — ledger convention).
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { customAlphabet } from 'nanoid';
import { prisma } from '../prisma';
import { TenantPackageTemplateService, resolveExpectedTierForPackage, type PackageTemplate } from './TenantPackageTemplateService';
import { TemplateValidationService, canonicalHash, canonicalJson, vetoedByBag } from './TemplateValidationService';

const nanoid = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12);

// Contract tier vocabulary for catalog binding (catalog spec §4 — a tier
// outside tier_order would fail every draft's S1; refuse at the edge).
const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'shared', 'tier-contract.json'), 'utf-8'),
) as { tier_order?: string[]; tier_classes?: { active?: string[]; inactive_legacy?: string[] } };

export interface CaptureReconcile {
  kept: string[];
  droppedInBag: string[];
  droppedVetoed: string[];
  droppedMarketed: string[];
  /** Sentinel keys — _disabled always; _flexible only where the bound
   *  tier's bag doesn't carry it (premier flexibility isn't grantable
   *  below the tier that sells it; tier-null packages are premier
   *  contexts — allowed). */
  droppedSentinels: string[];
  /** Sample items trimmed to the target tier's S3 limit. */
  trimmedSamples: number;
  /** module_config picks dropped by the same filters. */
  droppedPicks: string[];
}

export interface RegistryRow {
  id: string;
  package_key: string;
  category: string;
  version: number;
  status: string;
  sha256: string;
  created_by: string | null;
  source: string;
  source_tenant: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_note: string | null;
  created_at: string;
  is_current: boolean;
}

function versionId(packageKey: string, category: string, version: number): string {
  return `tptv_${packageKey}${category ? `_${category}` : ''}_v${version}`;
}

export class TemplateRegistryService {
  // ── reads ───────────────────────────────────────────────────────────
  static async listRegistry(): Promise<RegistryRow[]> {
    return prisma.$queryRawUnsafe<RegistryRow[]>(
      `SELECT v.id, v.package_key, v.category, v.version, v.status, v.sha256,
              v.created_by, v.source, v.source_tenant, v.submitted_by,
              v.submitted_at, v.approved_by, v.approved_at, v.rejection_note,
              v.created_at,
              (c.version_id = v.id) AS is_current
         FROM tenant_package_template_versions v
         LEFT JOIN tenant_package_template_current c
           ON c.package_key = v.package_key AND c.category = v.category
        ORDER BY v.package_key, v.category, v.version DESC`,
    );
  }

  static async getVersion(id: string): Promise<(RegistryRow & { content: unknown }) | null> {
    const rows = await prisma.$queryRawUnsafe<(RegistryRow & { content: unknown })[]>(
      `SELECT v.*, (c.version_id = v.id) AS is_current
         FROM tenant_package_template_versions v
         LEFT JOIN tenant_package_template_current c
           ON c.package_key = v.package_key AND c.category = v.category
        WHERE v.id = $1 LIMIT 1`,
      id,
    );
    return rows[0] ?? null;
  }

  /** Structured diff between two version contents (review + rollback preview). */
  static diffContents(a: unknown, b: unknown): Record<string, unknown> {
    const A = (a ?? {}) as Record<string, any>;
    const B = (b ?? {}) as Record<string, any>;
    const diff: Record<string, unknown> = {};
    for (const section of ['tier', 'capabilities', 'settings', 'sample_catalog']) {
      const sa = JSON.stringify(A[section] ?? null);
      const sb = JSON.stringify(B[section] ?? null);
      if (sa !== sb) {
        diff[section] = { from: A[section] ?? null, to: B[section] ?? null };
      }
    }
    return diff;
  }

  /**
   * DB serving state vs bundled manifest pins — the drift card (§10).
   * Covers every pointer row (including a superseded pointer served by the
   * dual-read) AND every approved version without a pointer (the latest-
   * approved fallback serves those; a missing pointer must not hide drift).
   */
  static async driftReport(): Promise<Record<string, unknown>[]> {
    const rows = await prisma.$queryRawUnsafe<
      { package_key: string; category: string; version: number; sha256: string; is_pointer: boolean }[]
    >(
      `SELECT v.package_key, v.category, v.version, v.sha256,
              (c.version_id = v.id) AS is_pointer
         FROM tenant_package_template_versions v
         LEFT JOIN tenant_package_template_current c
           ON c.package_key = v.package_key AND c.category = v.category
        WHERE v.status = 'approved' OR c.version_id = v.id
        ORDER BY v.package_key, v.category, v.version DESC`,
    );
    const manifest = TenantPackageTemplateService.manifestPins();
    return rows.map((r) => {
      const key = r.category ? `${r.package_key}.${r.category}` : r.package_key;
      const slotPins = manifest[key];
      const repo = slotPins?.[String(r.version)] ?? null;
      // A lineage that exists only in the DB (captured/variant templates
      // created in-env) is authoritative-by-design, not drift. Drift means a
      // repo-pinned lineage whose DB hash differs, or a repo lineage whose
      // DB version is not in the manifest.
      const dbOnly = !slotPins;
      return {
        package_key: r.package_key,
        category: r.category,
        version: r.version,
        is_pointer: r.is_pointer,
        db_sha256: r.sha256,
        repo_pin: repo,
        db_only: dbOnly,
        in_sync: dbOnly || repo === r.sha256,
      };
    });
  }

  // ── package catalog (TENANT_PACKAGE_CATALOG_SPEC — 431) ─────────────
  /** Every catalog row + its serving state, for the cockpit strip. */
  static async listPackageCatalog(): Promise<Record<string, unknown>[]> {
    return prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT t.package_key, t.display_name, t.expected_tier_key, t.scope,
              t.public_key, t.auto_apply, t.notes, t.created_by, t.created_at, t.updated_at,
              (SELECT max(v.version) FROM tenant_package_template_versions v
                WHERE v.package_key = t.package_key AND v.category = '') AS latest_version,
              (SELECT v.status FROM tenant_package_template_versions v
                WHERE v.package_key = t.package_key AND v.category = ''
                ORDER BY v.version DESC LIMIT 1) AS latest_status,
              (SELECT v.version FROM tenant_package_template_current c
                JOIN tenant_package_template_versions v ON v.id = c.version_id
                WHERE c.package_key = t.package_key AND c.category = '') AS serving_version
         FROM tenant_package_templates t
        ORDER BY t.package_key`,
    ).catch(() => []);
  }

  /** Tier options for the package-binding select: DB rows + contract class. */
  static async listPackageTiers(): Promise<Record<string, unknown>[]> {
    const rows = await prisma.$queryRawUnsafe<{ tier_key: string; display_name: string | null; price_monthly: string | null; is_active: boolean }[]>(
      `SELECT tier_key, display_name, price_monthly::text, is_active
         FROM subscription_tiers_list ORDER BY sort_order, tier_key`,
    ).catch(() => []);
    const contractOrder = new Set(FIXTURE.tier_order ?? []);
    const active = new Set(FIXTURE.tier_classes?.active ?? []);
    const legacy = new Set(FIXTURE.tier_classes?.inactive_legacy ?? []);
    const tierClass = (k: string) =>
      active.has(k) ? 'active' : legacy.has(k) ? 'inactive_legacy' : contractOrder.has(k) ? 'contract' : 'unknown';
    const seen = new Set(rows.map((r) => r.tier_key));
    const out = rows.map((r) => ({
      tier_key: r.tier_key,
      display_name: r.display_name,
      price_monthly: r.price_monthly != null ? Number(r.price_monthly) : null,
      db_active: r.is_active,
      tier_class: tierClass(r.tier_key),
      in_contract: contractOrder.has(r.tier_key),
    }));
    // Contract keys with no DB row yet (a not-yet-migrated tier) still show —
    // binding to one fails S1 at submit, which the flag makes visible.
    for (const k of FIXTURE.tier_order ?? []) {
      if (!seen.has(k)) out.push({ tier_key: k, display_name: null, price_monthly: null, db_active: false, tier_class: tierClass(k), in_contract: true });
    }
    return out;
  }

  private static async assertBindableTier(tierKey: string): Promise<void> {
    if (!(FIXTURE.tier_order ?? []).includes(tierKey)) {
      throw new Error(`tier "${tierKey}" is not a contract tier — add it fixture-first before binding a package`);
    }
    const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM subscription_tiers_list WHERE tier_key = $1`,
      tierKey,
    ).catch(() => [{ n: 0 }]);
    if (!rows[0]?.n) {
      throw new Error(`tier "${tierKey}" has no subscription_tiers_list row — run the tier migration first`);
    }
  }

  /**
   * Org-scope packages bind the ORGANIZATION's tier (organizations_list
   * .subscription_tier), so the bound tier must be an organization-typed tier.
   */
  private static async assertOrgBindableTier(tierKey: string): Promise<void> {
    await this.assertBindableTier(tierKey);
    const rows = await prisma.$queryRawUnsafe<{ tier_type: string }[]>(
      `SELECT tier_type FROM subscription_tiers_list WHERE tier_key = $1`,
      tierKey,
    ).catch(() => []);
    if (rows[0]?.tier_type !== 'organization') {
      throw new Error(`tier "${tierKey}" is tier_type "${rows[0]?.tier_type ?? 'unknown'}" — organization-scoped packages bind organization-typed tiers (organization | chain_*)`);
    }
  }

  /** 'Get Commerce' → 'get_commerce'; already-shaped keys pass through. */
  private static packageKeyFromName(name: string): string {
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return slug.startsWith('get_') || slug === 'talk_to_us' ? slug : `get_${slug}`;
  }

  static async createPackage(input: {
    displayName: string;
    packageKey?: string;
    expectedTierKey?: string | null;
    scope?: string;
    publicKey?: string | null;
    autoApply?: boolean;
    notes?: string | null;
    actor: string;
  }): Promise<Record<string, unknown>> {
    const packageKey = (input.packageKey ?? this.packageKeyFromName(input.displayName)).trim();
    if (!/^get_[a-z0-9_]+$|^talk_to_us$/.test(packageKey)) {
      throw new Error(`package_key "${packageKey}" is not a package key shape (get_* | talk_to_us)`);
    }
    const expectedTierKey = input.expectedTierKey ?? null;
    if (expectedTierKey != null) await this.assertBindableTier(expectedTierKey);
    const scope = input.scope ?? 'tenant';
    if (scope !== 'tenant' && scope !== 'organization') {
      throw new Error(`scope "${scope}" not in the scope enum (tenant|organization)`);
    }
    if (scope === 'organization' && expectedTierKey != null) {
      await this.assertOrgBindableTier(expectedTierKey);
    }
    const publicKey = input.publicKey?.trim() || null;
    if (publicKey != null && !/^[a-z][a-z0-9_]*$/.test(publicKey)) {
      throw new Error(`public_key "${publicKey}" is not a slug`);
    }
    if (publicKey) {
      const clash = await prisma.$queryRawUnsafe<{ package_key: string }[]>(
        `SELECT package_key FROM tenant_package_templates WHERE public_key = $1`, publicKey,
      ).catch(() => []);
      if (clash[0]) throw new Error(`public_key "${publicKey}" is already bound to ${clash[0].package_key}`);
    }
    await prisma.$executeRawUnsafe(
      `INSERT INTO tenant_package_templates
         (id, package_key, display_name, expected_tier_key, scope, public_key, auto_apply, notes, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
      `tpt_${packageKey}`, packageKey, input.displayName.trim(), expectedTierKey,
      scope, publicKey, input.autoApply ?? false, input.notes ?? null, input.actor,
    );
    return (await this.listPackageCatalog()).find((r) => r.package_key === packageKey)!;
  }

  static async updatePackage(
    packageKey: string,
    input: {
      displayName?: string;
      expectedTierKey?: string | null;
      scope?: string;
      publicKey?: string | null;
      autoApply?: boolean;
      notes?: string | null;
      actor: string;
    },
  ): Promise<Record<string, unknown>> {
    const existing = await prisma.$queryRawUnsafe<{ package_key: string; scope: string; expected_tier_key: string | null }[]>(
      `SELECT package_key, scope, expected_tier_key FROM tenant_package_templates WHERE package_key = $1`, packageKey,
    );
    if (!existing[0]) throw new Error('package_not_found');
    if (input.expectedTierKey != null) await this.assertBindableTier(input.expectedTierKey);
    if (input.scope !== undefined && input.scope !== 'tenant' && input.scope !== 'organization') {
      throw new Error(`scope "${input.scope}" not in the scope enum (tenant|organization)`);
    }
    const nextScope = input.scope ?? existing[0].scope;
    const nextTier = input.expectedTierKey !== undefined ? input.expectedTierKey : existing[0].expected_tier_key;
    if (nextScope === 'organization' && nextTier != null) {
      await this.assertOrgBindableTier(nextTier);
    }
    if (input.publicKey) {
      const clash = await prisma.$queryRawUnsafe<{ package_key: string }[]>(
        `SELECT package_key FROM tenant_package_templates WHERE public_key = $1 AND package_key <> $2`,
        input.publicKey, packageKey,
      ).catch(() => []);
      if (clash[0]) throw new Error(`public_key "${input.publicKey}" is already bound to ${clash[0].package_key}`);
    }
    const sets: string[] = ['updated_by = $2'];
    const params: unknown[] = [packageKey, input.actor];
    const set = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };
    if (input.displayName !== undefined) set('display_name', input.displayName);
    if (input.expectedTierKey !== undefined) set('expected_tier_key', input.expectedTierKey);
    if (input.scope !== undefined) set('scope', input.scope);
    if (input.publicKey !== undefined) set('public_key', input.publicKey);
    if (input.autoApply !== undefined) set('auto_apply', input.autoApply);
    if (input.notes !== undefined) set('notes', input.notes);
    await prisma.$executeRawUnsafe(
      `UPDATE tenant_package_templates SET ${sets.join(', ')} WHERE package_key = $1`,
      ...params,
    );
    return (await this.listPackageCatalog()).find((r) => r.package_key === packageKey)!;
  }

  // ── draft lifecycle ─────────────────────────────────────────────────
  /** Next free version for a slot: max(DB versions, manifest versions) + 1. */
  static async nextVersion(packageKey: string, category = ''): Promise<number> {
    const rows = await prisma.$queryRawUnsafe<{ v: number }[]>(
      `SELECT max(version)::int AS v FROM tenant_package_template_versions
        WHERE package_key = $1 AND category = $2`,
      packageKey, category,
    );
    const dbMax = rows[0]?.v ?? 0;
    const manifestMax = TenantPackageTemplateService.describeDraftSlot(packageKey, category || null).version - 1;
    return Math.max(dbMax, manifestMax) + 1;
  }

  static async createDraft(input: {
    packageKey: string;
    category?: string;
    content: unknown;
    actor: string;
    source?: 'authored' | 'captured' | 'copied';
    sourceTenant?: string;
  }): Promise<RegistryRow> {
    const category = input.category ?? '';
    const version = await this.nextVersion(input.packageKey, category);
    const content = JSON.parse(JSON.stringify(input.content));
    content.meta = {
      ...(content.meta ?? {}),
      package_key: input.packageKey,
      version,
      status: 'draft',
      approved_at: null,
      approved_by: null,
      sha256: null,
      ...(category ? { category } : {}),
    };
    const id = versionId(input.packageKey, category, version);
    // Unique-slot collision guard — (pkg, cat, version) is unique-indexed;
    // a collision means a version was authored outside the registry.
    await prisma.$executeRawUnsafe(
      `INSERT INTO tenant_package_templates (id, package_key) VALUES ($1, $2)
        ON CONFLICT (package_key) DO NOTHING`,
      `tpt_${input.packageKey}`, input.packageKey,
    );
    await prisma.$executeRawUnsafe(
      `INSERT INTO tenant_package_template_versions
         (id, template_id, package_key, category, version, status, content, sha256,
          created_by, source, source_tenant)
       VALUES ($1, $2, $3, $4, $5, 'draft', $6::jsonb, 'pending', $7, $8, $9)`,
      id, `tpt_${input.packageKey}`, input.packageKey, category, version,
      JSON.stringify(content), input.actor, input.source ?? 'authored', input.sourceTenant ?? null,
    );
    return (await this.getVersion(id))!;
  }

  static async updateDraft(id: string, content: unknown, actor: string): Promise<RegistryRow> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'draft') throw new Error('not_editable — only drafts may be edited');
    const next = JSON.parse(JSON.stringify(content));
    next.meta = { ...(next.meta ?? {}), package_key: row.package_key, version: row.version, status: 'draft' };
    if (row.category) next.meta.category = row.category;
    await prisma.$executeRawUnsafe(
      `UPDATE tenant_package_template_versions SET content = $2::jsonb WHERE id = $1`,
      id, JSON.stringify(next),
    );
    return (await this.getVersion(id))!;
  }

  static async submit(id: string, actor: string): Promise<RegistryRow> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'draft') throw new Error(`cannot submit from status '${row.status}'`);
    const result = await TemplateValidationService.validate(row.content, { category: row.category || null });
    if (result.errors.length) {
      const err = new Error('validation_failed') as Error & { validation: unknown };
      err.validation = result;
      throw err;
    }
    await prisma.$executeRawUnsafe(
      `UPDATE tenant_package_template_versions
          SET status = 'in_review', submitted_by = $2, submitted_at = now(), rejection_note = NULL
        WHERE id = $1`,
      id, actor,
    );
    return (await this.getVersion(id))!;
  }

  /** Re-validate without transition — the "check this draft" button. */
  static async validateDraft(id: string) {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    return TemplateValidationService.validate(row.content, { category: row.category || null });
  }

  /**
   * Four-eyes control source: platform_settings_list.template_four_eyes_required
   * (the /settings/admin/platform switch — authoritative once migration 402 is
   * applied). Falls back to the TEMPLATE_FOUR_EYES env flag, default strict,
   * when the column isn't available yet or the read fails.
   */
  /** Test seam — verify-template-lifecycle.ts pins strict mode without
   *  touching the shared platform_settings_list row. */
  static fourEyesRequiredOverride: boolean | null = null;

  private static async fourEyesRequired(): Promise<boolean> {
    if (this.fourEyesRequiredOverride !== null) return this.fourEyesRequiredOverride;
    try {
      const rows = (await prisma.$queryRawUnsafe(
        `SELECT template_four_eyes_required AS req FROM platform_settings_list WHERE id = 1`,
      )) as Array<{ req: boolean | null }>;
      if (rows.length > 0 && rows[0].req !== null) return rows[0].req;
    } catch { /* column absent pre-migration-402 — fall through to env */ }
    return !['off', 'false', '0'].includes(
      (process.env.TEMPLATE_FOUR_EYES ?? 'on').toLowerCase(),
    );
  }

  static async approve(id: string, actor: string): Promise<RegistryRow> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'in_review') throw new Error(`cannot approve from status '${row.status}'`);
    // Four-eyes (§3): the author cannot approve their own draft while the
    // platform switch is on; relaxed approvals are stamped four_eyes_waived
    // in the hashed content.
    const selfApprove = !!row.created_by && row.created_by === actor;
    if (selfApprove && (await this.fourEyesRequired())) {
      throw new Error('four_eyes — approver must differ from author');
    }
    const result = await TemplateValidationService.validate(row.content, { category: row.category || null });
    if (result.errors.length) {
      const err = new Error('validation_failed') as Error & { validation: unknown };
      err.validation = result;
      throw err;
    }
    const content = JSON.parse(JSON.stringify(row.content));
    content.meta = {
      ...(content.meta ?? {}),
      status: 'approved',
      approved_at: new Date().toISOString(),
      approved_by: actor,
      sha256: null, // stamped below after hashing the canonical content
      ...(selfApprove ? { four_eyes_waived: true } : {}),
    };
    const hash = canonicalHash(content);
    content.meta.sha256 = hash;
    await prisma.$transaction(async (tx) => {
      // Exactly one approved per (pkg, cat) — supersede the incumbent.
      await tx.$executeRawUnsafe(
        `UPDATE tenant_package_template_versions SET status = 'superseded'
          WHERE package_key = $1 AND category = $2 AND status = 'approved' AND id <> $3`,
        row.package_key, row.category, id,
      );
      await tx.$executeRawUnsafe(
        `UPDATE tenant_package_template_versions
            SET status = 'approved', content = $2::jsonb, sha256 = $3, approved_at = now(), approved_by = $4
          WHERE id = $1`,
        id, JSON.stringify(content), hash, actor,
      );
    });
    return (await this.getVersion(id))!;
  }

  static async reject(id: string, actor: string, note: string): Promise<RegistryRow> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'in_review') throw new Error(`cannot reject from status '${row.status}'`);
    if (!note?.trim()) throw new Error('rejection_note required');
    await prisma.$executeRawUnsafe(
      `UPDATE tenant_package_template_versions
          SET status = 'draft', rejection_note = $2 WHERE id = $1`,
      id, note.trim(),
    );
    return (await this.getVersion(id))!;
  }

  static async discardDraft(id: string): Promise<void> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'draft') throw new Error('only drafts may be discarded');
    await prisma.$executeRawUnsafe(`DELETE FROM tenant_package_template_versions WHERE id = $1`, id);
  }

  // ── serving pointer ─────────────────────────────────────────────────
  private static async setPointerIn(
    tx: { $executeRawUnsafe: (q: string, ...p: unknown[]) => Promise<unknown> },
    packageKey: string, category: string, vid: string, actor: string, action: string, reason: string | null,
  ) {
    await tx.$executeRawUnsafe(
      `INSERT INTO tenant_package_template_current (package_key, category, version_id, set_by, reason)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (package_key, category)
       DO UPDATE SET version_id = $3, set_by = $4, set_at = now(), reason = $5`,
      packageKey, category, vid, actor, reason,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO tenant_package_template_current_history
         (id, package_key, category, version_id, set_by, reason, action)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      `tptrh-${nanoid()}`, packageKey, category, vid, actor, reason, action,
    );
  }

  private static async setPointer(
    packageKey: string, category: string, vid: string, actor: string, action: string, reason: string | null,
  ) {
    await prisma.$transaction(async (tx) => {
      await this.setPointerIn(tx, packageKey, category, vid, actor, action, reason);
    });
  }

  static async publish(id: string, actor: string): Promise<RegistryRow> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'approved') throw new Error('only approved versions publish');
    await this.setPointer(row.package_key, row.category, id, actor, 'publish', 'publish');
    return (await this.getVersion(id))!;
  }

  static async rollback(
    packageKey: string, category: string, actor: string, reason: string, toVersionId?: string,
  ): Promise<RegistryRow> {
    if (!reason?.trim()) throw new Error('rollback reason required');
    let targetId = toVersionId;
    if (!targetId) {
      // Pointer history's previous entry for this slot — the previously
      // served version is 'superseded' by then (approve() demotes it), so
      // eligible targets are approved|superseded, newest first.
      const prev = await prisma.$queryRawUnsafe<{ version_id: string }[]>(
        `SELECT h.version_id FROM tenant_package_template_current_history h
          JOIN tenant_package_template_versions v ON v.id = h.version_id
         WHERE h.package_key = $1 AND h.category = $2 AND v.status IN ('approved','superseded')
           AND h.version_id <> (SELECT c.version_id FROM tenant_package_template_current c
                                  WHERE c.package_key = $1 AND c.category = $2)
         ORDER BY h.set_at DESC LIMIT 1`,
        packageKey, category,
      );
      targetId = prev[0]?.version_id;
      if (!targetId) {
        // Fallback: latest non-current superseded version in the slot.
        const alt = await prisma.$queryRawUnsafe<{ id: string }[]>(
          `SELECT v.id FROM tenant_package_template_versions v
             LEFT JOIN tenant_package_template_current c
               ON c.package_key = v.package_key AND c.category = v.category
            WHERE v.package_key = $1 AND v.category = $2 AND v.status = 'superseded'
              AND (c.version_id IS NULL OR c.version_id <> v.id)
            ORDER BY v.version DESC LIMIT 1`,
          packageKey, category,
        );
        targetId = alt[0]?.id;
      }
    }
    if (!targetId) throw new Error('no_prior_version — nothing to roll back to');
    const target = await this.getVersion(targetId);
    if (!target || !['approved', 'superseded'].includes(target.status)) {
      throw new Error('rollback target must be an approved or superseded version');
    }
    // Atomic: demote the incumbent approved (one-approved index), restore
    // the target to approved, then move the pointer — the invariant holds
    // at every point inside the transaction.
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `UPDATE tenant_package_template_versions SET status = 'superseded'
          WHERE package_key = $1 AND category = $2 AND status = 'approved' AND id <> $3`,
        packageKey, category, targetId,
      );
      if (target.status !== 'approved') {
        await tx.$executeRawUnsafe(
          `UPDATE tenant_package_template_versions SET status = 'approved' WHERE id = $1`,
          targetId,
        );
      }
      await this.setPointerIn(tx, packageKey, category, targetId, actor, 'rollback', `rollback:${reason.trim()}`);
    });
    return (await this.getVersion(targetId))!;
  }

  static async retire(id: string, actor: string): Promise<RegistryRow> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (!['approved', 'superseded'].includes(row.status)) {
      throw new Error(`cannot retire from status '${row.status}'`);
    }
    if (row.is_current) throw new Error('cannot retire the serving version — publish or roll back first');
    await prisma.$executeRawUnsafe(
      `UPDATE tenant_package_template_versions SET status = 'retired' WHERE id = $1`, id,
    );
    return (await this.getVersion(id))!;
  }

  // ── capture → draft row ─────────────────────────────────────────────
  /** Capture reconcile — the donor's grant set is its billing state, not
   *  package intent. A captured grant survives only if the bound package
   *  could legitimately confer it: keys the target tier already provides
   *  (in_bag), keys whose module the tier vetoes (vetoed — the
   *  get_scale-donor-into-get_seen leak), and keys the public matrix
   *  markets as addon/no (marketed — S9 would fail submit anyway) are
   *  dropped and reported. Tier-null packages have no bag to diff —
   *  only the marketed filter applies. */
  static async reconcileCaptureGrants(
    packageKey: string,
    content: PackageTemplate,
  ): Promise<CaptureReconcile> {
    const grants = content.capabilities?.grants ?? [];
    const expectedTier = (await resolveExpectedTierForPackage(packageKey)) ?? null;
    const [marketed, sampleLimit] = await Promise.all([
      TemplateValidationService.marketedExcludedKeys(packageKey),
      TemplateValidationService.sampleLimit(expectedTier),
    ]);
    const bag = expectedTier ? await TemplateValidationService.tierBag(expectedTier) : new Set<string>();
    const classify = (g: string): 'sentinel' | 'vetoed' | 'in_bag' | 'marketed' | 'keep' =>
      /_disabled$/.test(g)
        ? 'sentinel'
        : bag.has(g)
          ? 'in_bag'
          : expectedTier && /_flexible$/.test(g)
            ? 'sentinel' // premier chooser the bound tier doesn't carry
            : expectedTier && vetoedByBag(g, bag)
              ? 'vetoed'
              : marketed?.has(g)
                ? 'marketed'
                : 'keep';
    const kept: string[] = [];
    const droppedInBag: string[] = [];
    const droppedVetoed: string[] = [];
    const droppedMarketed: string[] = [];
    const droppedSentinels: string[] = [];
    for (const g of grants) {
      const c = classify(g);
      if (c === 'sentinel') droppedSentinels.push(g);
      else if (c === 'vetoed') droppedVetoed.push(g);
      else if (c === 'in_bag') droppedInBag.push(g);
      else if (c === 'marketed') droppedMarketed.push(g);
      else kept.push(g);
    }
    if (content.capabilities) content.capabilities.grants = kept;

    // Module picks are grants wearing module provenance — same filters.
    const droppedPicks: string[] = [];
    const moduleConfig = content.capabilities?.module_config ?? {};
    for (const [mod, picksRaw] of Object.entries(moduleConfig)) {
      const picks = [picksRaw].flat() as string[];
      const keptPicks = picks.filter((p) => {
        const c = classify(p);
        if (c === 'keep') return true;
        droppedPicks.push(p);
        return false;
      });
      if (keptPicks.length === 0) delete moduleConfig[mod];
      else moduleConfig[mod] = keptPicks;
    }

    // Samples cap at the target tier's S3 limit — a package→package copy
    // can't carry more than the new tier would validate.
    const items = content.sample_catalog?.items ?? [];
    const trimmedSamples = Math.max(0, items.length - sampleLimit);
    if (trimmedSamples > 0 && content.sample_catalog) {
      content.sample_catalog.items = items.slice(0, sampleLimit);
    }

    const dropped = droppedInBag.length + droppedVetoed.length + droppedMarketed.length + droppedSentinels.length;
    if (dropped > 0 || droppedPicks.length > 0 || trimmedSamples > 0) {
      const parts = [
        droppedSentinels.length ? `${droppedSentinels.length} sentinel` : null,
        droppedInBag.length ? `${droppedInBag.length} in-tier` : null,
        droppedVetoed.length ? `${droppedVetoed.length} vetoed` : null,
        droppedMarketed.length ? `${droppedMarketed.length} marketed-addon` : null,
        droppedPicks.length ? `${droppedPicks.length} module picks` : null,
        trimmedSamples ? `${trimmedSamples} samples over limit` : null,
      ].filter(Boolean).join(', ');
      content.meta.notes = `${content.meta.notes ?? ''} — capture reconcile: kept ${kept.length}/${grants.length} grants (dropped ${parts})`;
    }
    return { kept, droppedInBag, droppedVetoed, droppedMarketed, droppedSentinels, trimmedSamples, droppedPicks };
  }

  static async captureToDraft(input: {
    tenantId: string; packageKey: string; variant?: string; includeSamples?: boolean; sampleCount?: number; includeModulePicks?: boolean; includeAllSettings?: boolean; actor: string;
  }): Promise<{ draft: RegistryRow; reconcile: CaptureReconcile }> {
    const draft = await TenantPackageTemplateService.captureAsDraft(input.tenantId, input.packageKey, {
      includeSampleCatalog: input.includeSamples ?? true,
      sampleCount: input.sampleCount,
      includeModulePicks: input.includeModulePicks,
      includeAllSettings: input.includeAllSettings,
    });
    const reconcile = await this.reconcileCaptureGrants(input.packageKey, draft);
    return {
      draft: await this.createDraft({
        packageKey: input.packageKey,
        category: input.variant,
        content: draft,
        actor: input.actor,
        source: 'captured',
        sourceTenant: input.tenantId,
      }),
      reconcile,
    };
  }

  /** Package→package capture: clone an existing package's artifact as the
   *  base for another package's draft. The source's grants, module picks,
   *  settings and samples carry over, then the same capture reconcile
   *  filters them against the TARGET's bound tier — a get_scale source
   *  copied into get_seen drops its vetoed/marketed/in-tier keys by
   *  construction. sourceVersion unset → the serving row, else latest
   *  approved in the slot. */
  static async capturePackageToDraft(input: {
    sourcePackageKey: string;
    sourceCategory?: string;
    sourceVersion?: number;
    packageKey: string;
    variant?: string;
    actor: string;
  }): Promise<{ draft: RegistryRow; reconcile: CaptureReconcile }> {
    const sourceCategory = input.sourceCategory ?? '';
    const rows = input.sourceVersion
      ? await prisma.$queryRawUnsafe<(RegistryRow & { content: unknown })[]>(
          `SELECT v.*, (c.version_id = v.id) AS is_current
             FROM tenant_package_template_versions v
             LEFT JOIN tenant_package_template_current c
               ON c.package_key = v.package_key AND c.category = v.category
            WHERE v.package_key = $1 AND v.category = $2 AND v.version = $3
            LIMIT 1`,
          input.sourcePackageKey, sourceCategory, input.sourceVersion,
        )
      : await prisma.$queryRawUnsafe<(RegistryRow & { content: unknown })[]>(
          `SELECT v.*, (c.version_id = v.id) AS is_current
             FROM tenant_package_template_versions v
             LEFT JOIN tenant_package_template_current c
               ON c.package_key = v.package_key AND c.category = v.category
            WHERE v.package_key = $1 AND v.category = $2
              AND v.status IN ('approved', 'superseded')
            ORDER BY (c.version_id = v.id) DESC, (v.status = 'approved') DESC, v.version DESC
            LIMIT 1`,
          input.sourcePackageKey, sourceCategory,
        );
    const src = rows[0];
    if (!src) {
      throw new Error(
        `No servable version of ${input.sourcePackageKey}${sourceCategory ? `/${sourceCategory}` : ''}` +
          (input.sourceVersion ? ` v${input.sourceVersion}` : ' — nothing approved yet'),
      );
    }
    const expectedTier = (await resolveExpectedTierForPackage(input.packageKey)) ?? null;
    const content = JSON.parse(JSON.stringify(src.content)) as PackageTemplate;
    const sourceRef = `${src.package_key}${src.category ? `/${src.category}` : ''}/v${src.version}`;
    content.meta = {
      ...(content.meta ?? {}),
      package_key: input.packageKey,
      version: 0,
      status: 'draft',
      approved_at: null,
      approved_by: null,
      sha256: null,
      notes: `Copied from ${sourceRef}`,
    };
    delete (content.meta as Record<string, unknown>).category;
    content.tier = expectedTier
      ? { tier_key: expectedTier, trial: true }
      : { tier_key: null, trial: false };
    const reconcile = await this.reconcileCaptureGrants(input.packageKey, content);
    return {
      draft: await this.createDraft({
        packageKey: input.packageKey,
        category: input.variant,
        content,
        actor: input.actor,
        source: 'copied',
        sourceTenant: `pkg:${sourceRef}`,
      }),
      reconcile,
    };
  }

  /** Display-name category → slot-safe key, mirroring the web-side slug. */
  private static categorySlotSlug(c: string): string {
    return c.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  /** Fan-out capture: one draft per live category shelf (primary + every
   *  secondary the tenant already serves). The tenant's config is
   *  snapshotted once — only the slot key differs per draft. A tenant
   *  with no categories falls back to a single base-slot draft. */
  static async captureFanOut(input: {
    tenantId: string; packageKey: string; includeSamples?: boolean; sampleCount?: number; includeModulePicks?: boolean; includeAllSettings?: boolean; actor: string;
  }): Promise<{ drafts: RegistryRow[]; categories: string[]; reconcile: CaptureReconcile }> {
    const { primary, secondaries } = await TenantPackageTemplateService.tenantCategories(input.tenantId);
    const categories = [...new Set([primary, ...secondaries]
      .filter((c): c is string => !!c)
      .map((c) => this.categorySlotSlug(c))
      .filter((s) => /^[a-z][a-z0-9_]*$/.test(s)))];
    const content = await TenantPackageTemplateService.captureAsDraft(input.tenantId, input.packageKey, {
      includeSampleCatalog: input.includeSamples ?? true,
      sampleCount: input.sampleCount,
      includeModulePicks: input.includeModulePicks,
      includeAllSettings: input.includeAllSettings,
    });
    const reconcile = await this.reconcileCaptureGrants(input.packageKey, content);
    const drafts: RegistryRow[] = [];
    if (categories.length === 0) {
      drafts.push(await this.createDraft({
        packageKey: input.packageKey, content, actor: input.actor,
        source: 'captured', sourceTenant: input.tenantId,
      }));
      return { drafts, categories, reconcile };
    }
    for (const category of categories) {
      drafts.push(await this.createDraft({
        packageKey: input.packageKey, category, content, actor: input.actor,
        source: 'captured', sourceTenant: input.tenantId,
      }));
    }
    return { drafts, categories, reconcile };
  }

  // ── cross-env bundle (§8) ───────────────────────────────────────────
  private static bundleSecret(): string {
    const secret = process.env.TEMPLATE_BUNDLE_SECRET;
    if (!secret) throw new Error('TEMPLATE_BUNDLE_SECRET not configured');
    return secret;
  }

  static async exportBundle(id: string): Promise<Record<string, unknown>> {
    const row = await this.getVersion(id);
    if (!row) throw new Error('version_not_found');
    if (row.status !== 'approved') throw new Error('only approved versions export');
    const payload = {
      package_key: row.package_key,
      category: row.category,
      version: row.version,
      content: row.content,
      sha256: row.sha256,
      exported_from: process.env.APP_ENV ?? 'unknown',
      exported_at: new Date().toISOString(),
    };
    const signature = crypto.createHmac('sha256', this.bundleSecret()).update(canonicalJson(payload)).digest('hex');
    return { ...payload, signature };
  }

  static async importBundle(bundle: Record<string, unknown>, actor: string): Promise<RegistryRow> {
    const { signature, ...payload } = bundle as { signature?: string } & Record<string, unknown>;
    if (!signature) throw new Error('bundle_signature_missing');
    const expected = crypto.createHmac('sha256', this.bundleSecret()).update(canonicalJson(payload)).digest('hex');
    if (signature !== expected) throw new Error('bundle_signature_invalid');
    if (canonicalHash(payload.content) !== payload.sha256) {
      throw new Error('bundle_hash_mismatch — content does not match its pinned sha256');
    }
    const packageKey = payload.package_key as string;
    const category = (payload.category as string) ?? '';
    const version = payload.version as number;

    // Idempotent: same (pkg, cat, version) with same hash → already imported.
    const existing = await prisma.$queryRawUnsafe<{ id: string; sha256: string }[]>(
      `SELECT id, sha256 FROM tenant_package_template_versions
        WHERE package_key = $1 AND category = $2 AND version = $3`,
      packageKey, category, version,
    );
    if (existing.length) {
      if (existing[0].sha256 !== payload.sha256) {
        throw new Error('version_conflict — slot already holds a different version');
      }
      return (await this.getVersion(existing[0].id))!;
    }

    const id = versionId(packageKey, category, version);
    await prisma.$executeRawUnsafe(
      `INSERT INTO tenant_package_templates (id, package_key) VALUES ($1, $2)
        ON CONFLICT (package_key) DO NOTHING`,
      `tpt_${packageKey}`, packageKey,
    );
    // Imported bundles land approved with the pin preserved — the target env
    // never re-hashes or re-approves (§8).
    const content = payload.content;
    await prisma.$executeRawUnsafe(
      `INSERT INTO tenant_package_template_versions
         (id, template_id, package_key, category, version, status, content, sha256,
          created_by, source, approved_at, approved_by)
       VALUES ($1, $2, $3, $4, $5, 'approved', $6::jsonb, $7, $8, 'imported', now(), $9)`,
      id, `tpt_${packageKey}`, packageKey, category, version,
      JSON.stringify(content), payload.sha256, actor, 'bundle-import',
    );
    const row = (await this.getVersion(id))!;
    return row;
  }
}
