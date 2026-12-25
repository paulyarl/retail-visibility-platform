/**
 * SurfacePolicyAdminService — admin read of the surface-policy registry.
 *
 * Wraps:
 *   - GET /api/admin/surface-policy/regulated-categories  (badge membership list)
 *   - GET /api/admin/surface-policy/readout/:tenantId     (§3.1 cockpit cards)
 *   - GET /api/admin/surface-policy/category-readout      (pre-tenant notice)
 */
import { AdminApiSingleton } from '@/providers/base/AdminApiSingleton';
import type {
  SurfacePolicyCategoryReadout,
  SurfacePolicyReadout,
} from '@/lib/policy-copy';

export interface RegulatedCategory {
  id: string;
  slug: string;
  display_name: string | null;
  google_category_id: string | null;
  gcid: string | null;
  policy_tags: string[];
}

export class SurfacePolicyAdminService extends AdminApiSingleton {
  private static instance: SurfacePolicyAdminService;

  private constructor() {
    super('surface-policy-admin');
  }

  public static getInstance(): SurfacePolicyAdminService {
    if (!SurfacePolicyAdminService.instance) {
      SurfacePolicyAdminService.instance = new SurfacePolicyAdminService();
    }
    return SurfacePolicyAdminService.instance;
  }

  /** GET /api/admin/surface-policy/regulated-categories */
  async listRegulatedCategories(): Promise<RegulatedCategory[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/surface-policy/regulated-categories`,
      { method: 'GET' },
      'regulated-categories',
      5 * 60 * 1000,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  /** GET /api/admin/surface-policy/readout/:tenantId */
  async getTenantReadout(tenantId: string): Promise<SurfacePolicyReadout | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/surface-policy/readout/${encodeURIComponent(tenantId)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) as SurfacePolicyReadout;
  }

  /** GET /api/admin/surface-policy/category-readout?category= */
  async getCategoryReadout(category: string): Promise<SurfacePolicyCategoryReadout | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/surface-policy/category-readout?category=${encodeURIComponent(category)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) as SurfacePolicyCategoryReadout;
  }
}

const normalize = (c: string) => c.toLowerCase().replace(/[\s_]+/g, '-');

/**
 * §3.2 membership test — same candidate keys as the API resolver
 * (raw, slug-normalized, `gcid:`-prefixed) against slug /
 * google_category_id / gcid / display-name forms.
 */
export function isCategoryRegulated(
  category: string | null | undefined,
  regulated: RegulatedCategory[],
): boolean {
  if (!category) return false;
  const slug = normalize(category.replace(/^gcid:/, ''));
  const candidates = new Set([category, slug, `gcid:${slug}`]);
  return regulated.some((r) =>
    [r.slug, r.google_category_id, r.gcid, r.display_name && normalize(r.display_name)]
      .filter((k): k is string => !!k)
      .some((k) => candidates.has(k)),
  );
}

export const surfacePolicyAdminService = SurfacePolicyAdminService.getInstance();
export default surfacePolicyAdminService;
