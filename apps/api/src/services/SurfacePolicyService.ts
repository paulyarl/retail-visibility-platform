/**
 * SurfacePolicyService (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md)
 *
 * Phase 1 scope: category-derived item flags — resolve an item's category
 * references to `platform_categories.policy_tags` and write
 * `policy_flags` + `policy_flag_evidence` on `inventory_items`. Read-only
 * signal — nothing gates until Phase 2 flips policy `enforcement`.
 *
 * Resolution paths (§2.1):
 *   item.directory_category_id → directory_category.googleCategoryId
 *     → platform_categories.google_category_id/gcid → policy_tags
 *   item.category_path slugs → platform_categories.slug → policy_tags
 *   parent_id walk: a tagged category flags every descendant (§1.2).
 *
 * `policy_flags_overridden=true` items are never auto-rewritten — the
 * operator's call survives re-derivation.
 */
import { prisma } from '../prisma';
import { logger } from '../logger';
import UniversalSingleton from '../lib/UniversalSingleton';

export interface ItemFlagEvidence {
  policy: string;
  source: 'category' | 'lexicon' | 'operator' | 'sweep';
  term?: string;
  category?: string;
  lexicon_version?: number;
  at: string;
}

export interface DerivedItemFlags {
  policyFlags: string[];
  evidence: ItemFlagEvidence[];
}

export interface ItemLike {
  id?: string;
  directory_category_id?: string | null;
  category_path?: string[] | null;
  name?: string | null;
  title?: string | null;
}

/** §3.1 — per-surface state vocabulary for the UI. */
export type SurfaceState = 'ineligible_tenant' | 'items_gated' | 'eligible';
export type CheckoutSurfaceState = 'reserve_only' | 'partial_reserve' | 'eligible';

export interface SurfacePolicyReadout {
  tenantRegulated: boolean;
  matchedCategory: string | null;
  flaggedItemCount: number;
  eligibleItemCount: number;
  surfaces: {
    gmc_products: SurfaceState;
    swis_local: SurfaceState;
    meta_feed: SurfaceState;
    tiktok_feed: SurfaceState;
    checkout: CheckoutSurfaceState;
  };
}

/** §3.1 category-level overload for pre-tenant surfaces (seed form, claim page). */
export interface SurfacePolicyCategoryReadout {
  policies: { id: string; name: string | null; channels: string[]; enforcement: string }[];
  ageTags: string[];
}

interface LexiconTerm {
  policy: string;
  term: string;
  kind: string; // 'positive' | 'negative'
  regex: RegExp;
}

class SurfacePolicyService extends UniversalSingleton {
  private static instance: SurfacePolicyService;
  private tagMap: Map<string, string[]> | null = null; // gcidOrSlug -> tags
  private lexicon: LexiconTerm[] | null = null;
  private tagMapLoadedAt = 0;
  private static TAG_TTL_MS = 5 * 60 * 1000;

  private constructor() {
    super('surface-policy-service');
  }

  public static getInstance(): SurfacePolicyService {
    if (!SurfacePolicyService.instance) {
      SurfacePolicyService.instance = new SurfacePolicyService();
    }
    return SurfacePolicyService.instance;
  }

  private async loadTagMaps(): Promise<void> {
    if (this.tagMap && Date.now() - this.tagMapLoadedAt < SurfacePolicyService.TAG_TTL_MS) return;
    const rows = await prisma.$queryRaw<
      { id: string; slug: string; google_category_id: string | null; gcid: string | null; parent_id: string | null; policy_tags: string[] }[]
    >`
      SELECT id, slug, google_category_id, gcid, parent_id, policy_tags
      FROM platform_categories
      WHERE is_active IS DISTINCT FROM false
    `;
    const tags = new Map<string, string[]>();
    const parents = new Map<string, string | null>();
    const byId = new Map<string, string[]>();
    for (const r of rows) {
      byId.set(r.id, r.policy_tags ?? []);
      parents.set(r.id, r.parent_id);
      if (r.google_category_id) tags.set(r.google_category_id, r.policy_tags ?? []);
      if (r.gcid) tags.set(r.gcid, r.policy_tags ?? []);
      tags.set(r.slug, r.policy_tags ?? []);
    }
    // Resolve effective tags with parent walk (additive by inheritance)
    const effective = new Map<string, string[]>();
    const resolveTags = (id: string): string[] => {
      if (effective.has(id)) return effective.get(id)!;
      const chain: string[] = [];
      let cur: string | null | undefined = id;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        chain.unshift(...(byId.get(cur) ?? []));
        cur = parents.get(cur) ?? null;
      }
      const union = [...new Set(chain)];
      effective.set(id, union);
      return union;
    };
    for (const r of rows) {
      const union = resolveTags(r.id);
      if (r.google_category_id) effective.set(r.google_category_id, union);
      if (r.gcid) effective.set(r.gcid, union);
      effective.set(r.slug, union);
    }
    this.tagMap = effective;

    // Lexicon (§2.1 path 3): word-boundary term matching on item text.
    // Longest terms first so evidence reports the most specific match.
    const terms = await prisma.$queryRaw<{ policy_id: string; term: string; kind: string }[]>`
      SELECT policy_id, term, kind FROM surface_policy_terms
    `;
    const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.lexicon = terms
      .map((t) => ({
        policy: t.policy_id,
        term: t.term.toLowerCase(),
        kind: t.kind,
        regex: new RegExp(`\\b${escapeRe(t.term.toLowerCase()).replace(/\ /g, '\\s+')}\\b`, 'i'),
      }))
      .sort((a, b) => b.term.length - a.term.length);

    this.tagMapLoadedAt = Date.now();
  }

  /** Force the tag/lexicon maps to reload on next use (retag, term edits). */
  invalidateCache(): void {
    this.tagMapLoadedAt = 0;
  }

  /**
   * Derive policy flags for an item from its category references.
   * Returns policy-ID array + provenance evidence entries.
   */
  async deriveItemFlags(item: ItemLike): Promise<DerivedItemFlags> {
    await this.loadTagMaps();
    const tags = this.tagMap!;
    const flags = new Set<string>();
    const evidence: ItemFlagEvidence[] = [];
    const now = new Date().toISOString();

    const addTags = (key: string, via: string) => {
      const found = tags.get(key);
      if (!found?.length) return;
      for (const policy of found) {
        if (flags.has(policy)) continue;
        flags.add(policy);
        evidence.push({ policy, source: 'category', category: via, at: now });
      }
    };

    // Path 1: directory_category_id → googleCategoryId → tag map.
    // Fallback: the id may itself be a gcid/slug key (direct category refs).
    if (item.directory_category_id) {
      const dc = await prisma.$queryRaw<{ googleCategoryId: string | null; slug: string }[]>`
        SELECT "googleCategoryId", slug FROM directory_category WHERE id = ${item.directory_category_id} LIMIT 1
      `;
      if (dc[0]?.googleCategoryId) addTags(dc[0].googleCategoryId, `dc:${dc[0].slug}`);
      else addTags(item.directory_category_id, `dc:${item.directory_category_id}`);
    }

    // Path 2: category_path slugs → tag map
    for (const slug of item.category_path ?? []) {
      if (typeof slug === 'string' && slug) addTags(slug, `path:${slug}`);
    }

    // Path 3: lexicon — positive terms flag, negative terms suppress the
    // same policy for this item (e.g. "incense" inside a smoke shop is
    // not tobacco paraphernalia)
    const text = [item.name, item.title].filter((s): s is string => !!s).join(' ').toLowerCase();
    if (text && this.lexicon?.length) {
      const suppressed = new Set<string>();
      for (const t of this.lexicon) {
        if (t.kind !== 'negative' || suppressed.has(t.policy)) continue;
        if (t.regex.test(text)) suppressed.add(t.policy);
      }
      for (const t of this.lexicon) {
        if (t.kind !== 'positive' || flags.has(t.policy) || suppressed.has(t.policy)) continue;
        if (t.regex.test(text)) {
          flags.add(t.policy);
          evidence.push({ policy: t.policy, source: 'lexicon', term: t.term, at: now });
        }
      }
    }

    return { policyFlags: [...flags], evidence };
  }

  /**
   * Derive + persist flags for one item. Skips operator-overridden items.
   */
  async applyFlagsToItem(item: ItemLike & { id: string }): Promise<DerivedItemFlags> {
    const derived = await this.deriveItemFlags(item);
    await prisma.$executeRaw`
      UPDATE inventory_items
      SET policy_flags = ${JSON.stringify(derived.policyFlags)}::jsonb,
          policy_flag_evidence = ${JSON.stringify(derived.evidence)}::jsonb,
          policy_flags_evaluated_at = now(),
          updated_at = now()
      WHERE id = ${item.id} AND policy_flags_overridden = false
    `;
    return derived;
  }

  /**
   * Tenant-level derivation (§2.2): resolve the tenant's primary category
   * (directory listing → GBP category name) to `platform_categories`
   * policy_tags and write `tenants.surface_policy`. Derived flags clear
   * automatically when the resolved category leaves the regulated set;
   * operator-set flags (`set_by='operator'`) are sticky and never
   * re-derived.
   */
  async deriveTenantSurfacePolicy(tenantId: string): Promise<{ regulated: boolean; matchedCategory: string | null }> {
    await this.loadTagMaps();
    const tags = this.tagMap!;

    // Don't touch operator-set flags
    const existing = await prisma.$queryRaw<{ surface_policy: any }[]>`
      SELECT surface_policy FROM tenants WHERE id = ${tenantId} LIMIT 1
    `;
    if (existing[0]?.surface_policy?.set_by === 'operator') {
      return {
        regulated: !!existing[0].surface_policy.regulated,
        matchedCategory: existing[0].surface_policy.matched_category ?? null,
      };
    }

    // Resolution order: listing primary_category → gbp category name
    const listing = await prisma.$queryRaw<{ primary_category: string | null }[]>`
      SELECT primary_category FROM directory_listings_list
      WHERE tenant_id = ${tenantId} AND is_published = true
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 1
    `;
    const tenant = await prisma.$queryRaw<{ gbp_primary_category_name: string | null }[]>`
      SELECT gbp_primary_category_name FROM tenants WHERE id = ${tenantId} LIMIT 1
    `;
    const candidates = [listing[0]?.primary_category, tenant[0]?.gbp_primary_category_name].filter(
      (c): c is string => !!c,
    );

    let matched: string | null = null;
    for (const c of candidates) {
      // accept gcid, google_category_id, slug, or display-name forms
      const slug = c.startsWith('gcid:') ? c : c.toLowerCase().replace(/[\s_]+/g, '-');
      const hit =
        tags.get(c) ??
        tags.get(slug) ??
        tags.get(`gcid:${slug}`) ??
        null;
      if (hit?.length) {
        matched = c;
        break;
      }
    }

    const surfacePolicy = matched
      ? {
          regulated: true,
          matched_category: matched,
          set_by: 'derived',
          set_at: new Date().toISOString(),
          note: null,
        }
      : {
          regulated: false,
          matched_category: null,
          set_by: 'derived',
          set_at: new Date().toISOString(),
          note: null,
        };

    await prisma.$executeRaw`
      UPDATE tenants
      SET surface_policy = ${JSON.stringify(surfacePolicy)}::jsonb, updated_at = now()
      WHERE id = ${tenantId}
        AND (surface_policy->>'set_by' IS NULL OR surface_policy->>'set_by' = 'derived')
    `;
    return { regulated: surfacePolicy.regulated, matchedCategory: matched };
  }

  /**
   * Does an enforced policy for `channel` intersect this flag set?
   * Enforcement is read live — report-mode policies never gate.
   */
  async flagsGateChannel(policyFlags: string[], channel: string): Promise<boolean> {
    if (!policyFlags.length) return false;
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM surface_policies
      WHERE id = ANY(${policyFlags}::text[])
        AND ${channel} = ANY(channels)
        AND enforcement = 'enforce'
        AND active
    `;
    return rows.length > 0;
  }

  /**
   * tenants.surface_policy.regulated — the tenant-level veto (§2.2).
   * Raw column (migration 437), not in schema.prisma.
   */
  async isTenantRegulated(tenantId: string): Promise<boolean> {
    const rows = await prisma.$queryRaw<{ regulated: boolean }[]>`
      SELECT COALESCE((surface_policy->>'regulated')::boolean, false) AS regulated
      FROM tenants WHERE id = ${tenantId}
    `;
    return !!rows[0]?.regulated;
  }

  /**
   * Item ids in this tenant whose policy_flags intersect an ENFORCED
   * policy carrying `channel` (§4 sync/feed filters). Operator-overridden
   * items are excluded — an override clears the flag set at derivation.
   * Report-mode policies never gate (enforcement read live).
   */
  async flaggedItemIdsForChannel(tenantId: string, channel: string): Promise<Set<string>> {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM inventory_items i
      WHERE i.tenant_id = ${tenantId}
        AND i.item_status = 'active'
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(COALESCE(i.policy_flags, '[]'::jsonb)) f
          JOIN surface_policies sp ON sp.id = f.value
          WHERE sp.enforcement = 'enforce' AND sp.active
            AND ${channel} = ANY(sp.channels)
        )
    `;
    return new Set(rows.map((r) => r.id));
  }

  /**
   * §3.1 — the policy readout. One shape consumed by admin cockpit, tenant
   * surfaces (GMC connect, product-surfaces UI), and the upgrade-options
   * payload. Channel gates read enforcement live (report-mode policies
   * never gate), matching the Phase-2 filters.
   */
  async resolveReadout(tenantId: string): Promise<SurfacePolicyReadout> {
    const tenantRows = await prisma.$queryRaw<{ surface_policy: any }[]>`
      SELECT surface_policy FROM tenants WHERE id = ${tenantId} LIMIT 1
    `;
    const sp = tenantRows[0]?.surface_policy ?? null;
    const tenantRegulated = !!sp?.regulated;
    const matchedCategory = sp?.matched_category ?? null;

    const [totalRows, googleFlagged, metaFlagged, tiktokFlagged] = await Promise.all([
      prisma.$queryRaw<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM inventory_items
        WHERE tenant_id = ${tenantId} AND item_status = 'active'
      `,
      this.flaggedItemIdsForChannel(tenantId, 'google'),
      this.flaggedItemIdsForChannel(tenantId, 'meta'),
      this.flaggedItemIdsForChannel(tenantId, 'tiktok'),
    ]);
    const totalActive = Number(totalRows[0]?.n ?? 0);
    const flaggedItemCount = googleFlagged.size;

    const channel = (flagged: number): SurfaceState =>
      tenantRegulated ? 'ineligible_tenant' : flagged > 0 ? 'items_gated' : 'eligible';

    return {
      tenantRegulated,
      matchedCategory,
      flaggedItemCount,
      eligibleItemCount: totalActive - flaggedItemCount,
      surfaces: {
        // Tenant-level veto covers Google commerce surfaces only (§2.4);
        // meta/tiktok gating is item-level.
        gmc_products: channel(googleFlagged.size),
        swis_local: channel(googleFlagged.size),
        meta_feed: tenantRegulated ? 'eligible' : metaFlagged.size > 0 ? 'items_gated' : 'eligible',
        tiktok_feed: tenantRegulated ? 'eligible' : tiktokFlagged.size > 0 ? 'items_gated' : 'eligible',
        checkout: tenantRegulated ? 'reserve_only' : flaggedItemCount > 0 ? 'partial_reserve' : 'eligible',
      },
    };
  }

  /**
   * §3.1 category-level readout — pre-tenant surfaces (suggestion detail,
   * seed form, claim page). Accepts gcid, slug, or display-name forms (same
   * normalization as tenant derivation).
   */
  async resolveReadoutForCategory(category: string | null): Promise<SurfacePolicyCategoryReadout> {
    const empty: SurfacePolicyCategoryReadout = { policies: [], ageTags: [] };
    if (!category) return empty;
    await this.loadTagMaps();
    const slug = category.startsWith('gcid:') ? category : category.toLowerCase().replace(/[\s_]+/g, '-');
    const tags = this.tagMap!.get(category) ?? this.tagMap!.get(slug) ?? this.tagMap!.get(`gcid:${slug}`) ?? [];
    if (!tags.length) return empty;

    const rows = await prisma.$queryRaw<
      { id: string; display_name: string | null; channels: string[]; enforcement: string }[]
    >`
      SELECT id, display_name, channels, enforcement FROM surface_policies
      WHERE id = ANY(${tags}::text[]) AND active
    `;
    return {
      policies: rows.map((r) => ({
        id: r.id,
        name: r.display_name,
        channels: r.channels ?? [],
        enforcement: r.enforcement,
      })),
      ageTags: tags.filter((t) => t.startsWith('age.')),
    };
  }
}

export default SurfacePolicyService;
export const surfacePolicyService = SurfacePolicyService.getInstance();
