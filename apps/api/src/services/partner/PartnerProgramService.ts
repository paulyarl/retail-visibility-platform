/**
 * PartnerProgramService — the Growth/Strategic program surfaces
 * (AGENCY_ENGAGEMENT_SPEC §2.1/§3/§6).
 *
 * Two concerns share one gate:
 *  - `org_tab_white_label` (Strategic) — white-label brand settings, stored in
 *    `organizations_list.metadata.whiteLabel` (no new columns — §3.2 says the
 *    serving path adds no tables; metadata is the org's config bag).
 *  - `org_tab_co_marketing` (Growth+) — the co-marketing intake queue
 *    (`partner_comarketing_requests`, migration 413).
 *
 * The tab gate checks for an active `tenant_feature_purchases` row with the
 * org_tab_* key on any member tenant — grants are written to the hero tenant
 * by the `get_agency` template / rung changes (§4.5). `org_flexible`
 * deliberately does NOT imply these (OrgOptionsResolver mirrors this).
 */
import { prisma } from '../../prisma';
import { logger } from '../../logger';

const HTTPS_URL = /^https:\/\/[\w.-]+(?::\d{1,5})?(?:\/\S*)?$/i;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COMARKETING_TYPES = new Set(['webinar', 'case_study', 'joint_campaign', 'event', 'other']);
const QUARTER = /^\d{4}-Q[1-4]$/;

export interface WhiteLabelSettings {
  brandName?: string;
  logoUrl?: string;
  primaryColor?: string;
  supportEmail?: string;
  supportUrl?: string;
  storefrontDomain?: string;
}

export class PartnerProgramService {
  /** Active org_tab_* grant on any member tenant (the hero-tenant tfp write). */
  async hasOrgTab(organizationId: string, tabKey: 'org_tab_co_marketing' | 'org_tab_white_label' | 'org_tab_certification'): Promise<boolean> {
    const rows = await prisma.$queryRaw<{ hit: number }[]>`
      SELECT 1 AS hit
      FROM tenant_feature_purchases tfp
      JOIN tenants t ON t.id = tfp.tenant_id
      WHERE t.organization_id = ${organizationId}
        AND tfp.feature_key = ${tabKey}
        AND tfp.status = 'active'
      LIMIT 1
    `;
    return rows.length > 0;
  }

  // --------------------
  // White-label settings
  // --------------------

  async getWhiteLabel(organizationId: string): Promise<WhiteLabelSettings | null> {
    const rows = await prisma.$queryRaw<{ metadata: any }[]>`
      SELECT metadata FROM organizations_list WHERE id = ${organizationId} LIMIT 1
    `;
    const wl = rows[0]?.metadata?.whiteLabel;
    return wl && typeof wl === 'object' ? wl : {};
  }

  async updateWhiteLabel(
    organizationId: string,
    input: WhiteLabelSettings,
  ): Promise<{ ok: true; settings: WhiteLabelSettings } | { ok: false; error: string }> {
    const cleaned: WhiteLabelSettings = {};
    if (input.brandName !== undefined) {
      const v = input.brandName.trim();
      if (v.length > 100) return { ok: false, error: 'brand_name_too_long' };
      if (v) cleaned.brandName = v;
    }
    if (input.logoUrl !== undefined) {
      const v = input.logoUrl.trim();
      if (v && !HTTPS_URL.test(v)) return { ok: false, error: 'logo_url_must_be_https' };
      if (v) cleaned.logoUrl = v;
    }
    if (input.primaryColor !== undefined) {
      const v = input.primaryColor.trim();
      if (v && !HEX_COLOR.test(v)) return { ok: false, error: 'invalid_color' };
      if (v) cleaned.primaryColor = v;
    }
    if (input.supportEmail !== undefined) {
      const v = input.supportEmail.trim();
      if (v && !EMAIL.test(v)) return { ok: false, error: 'invalid_support_email' };
      if (v) cleaned.supportEmail = v;
    }
    if (input.supportUrl !== undefined) {
      const v = input.supportUrl.trim();
      if (v && !HTTPS_URL.test(v)) return { ok: false, error: 'support_url_must_be_https' };
      if (v) cleaned.supportUrl = v;
    }
    if (input.storefrontDomain !== undefined) {
      const v = input.storefrontDomain.trim().toLowerCase();
      if (v && !/^(?:[\w-]+\.)+[a-z]{2,}$/.test(v)) return { ok: false, error: 'invalid_domain' };
      if (v) cleaned.storefrontDomain = v;
    }

    await prisma.$executeRaw`
      UPDATE organizations_list
      SET metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({ whiteLabel: cleaned })}::jsonb,
          updated_at = now()
      WHERE id = ${organizationId}
    `;
    return { ok: true, settings: cleaned };
  }

  // --------------------
  // Co-marketing intake
  // --------------------

  async listCoMarketing(organizationId: string) {
    return prisma.$queryRaw<any[]>`
      SELECT id, type, title, description, quarter, status, created_at, updated_at
      FROM partner_comarketing_requests
      WHERE organization_id = ${organizationId}
      ORDER BY created_at DESC
      LIMIT 100
    `;
  }

  async createCoMarketingRequest(input: {
    organizationId: string;
    type: string;
    title: string;
    description?: string;
    quarter?: string;
    createdBy?: string;
  }): Promise<{ ok: true; request: any } | { ok: false; error: string }> {
    if (!COMARKETING_TYPES.has(input.type)) return { ok: false, error: 'invalid_type' };
    const title = input.title?.trim();
    if (!title || title.length > 200) return { ok: false, error: 'invalid_title' };
    const description = input.description?.trim() || null;
    if (description && description.length > 4000) return { ok: false, error: 'description_too_long' };
    const quarter = input.quarter?.trim() || null;
    if (quarter && !QUARTER.test(quarter)) return { ok: false, error: 'invalid_quarter' };

    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO partner_comarketing_requests
        (organization_id, type, title, description, quarter, created_by)
      VALUES (${input.organizationId}, ${input.type}, ${title}, ${description}, ${quarter}, ${input.createdBy ?? null})
      RETURNING id, type, title, description, quarter, status, created_at
    `;
    logger.info('[PartnerProgram] co-marketing request submitted', undefined, {
      orgId: input.organizationId,
      type: input.type,
      requestId: rows[0]?.id,
    });
    return { ok: true, request: rows[0] };
  }
}

let instance: PartnerProgramService | null = null;
export function getPartnerProgramService(): PartnerProgramService {
  if (!instance) instance = new PartnerProgramService();
  return instance;
}
export function resetPartnerProgramService(): void {
  instance = null;
}
