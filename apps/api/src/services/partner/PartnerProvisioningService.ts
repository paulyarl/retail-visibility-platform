/**
 * Partner Provisioning Service (AGENCY_ENGAGEMENT_SPEC §2.1a/§9.5.3)
 *
 * Self-serve agency org creation for `?package=partner_certified` — the first
 * org-creation path that is not platform-admin-only (franchised is
 * "Talk to us"; no self-serve org creation existed before this).
 *
 * Provisions, in one call:
 *   1. `organizations_list` — subscription_tier='organization' (the capability
 *      bag — §2.1a; chain_* is an analogy, never the target), status
 *      'agency_comped' (zero-rated — nothing bills orgs), Certified ceilings
 *      max_locations=10 / max_total_skus=5000 written explicitly (columns,
 *      not tier output), metadata { type:'agency', agencyTier:'certified' }.
 *   2. Hero tenant — subscription_tier='trial_organization' (the wrapper for
 *      this bag), metadata.isHeroLocation=true, organization_id=org.
 *   3. Membership — user_tenants OWNER + user_organizations ORG_OWNER.
 *   4. `get_agency` org-scope template apply on the hero (grants the portal
 *      surface — org tabs, branding, domains). Best-effort: a draft pin in
 *      prd throws (env gate) — logged + audited, signup still succeeds; the
 *      apply can be re-run from the cockpit (Path C).
 *   5. `partner_referrals` row when a ref/utm arrived (durable attribution —
 *      `?ref=` alone is analytics, §9.4/§9.5.1).
 *
 * Idempotent: a user already holding an agency-org membership gets their
 * existing org + hero back instead of a second org.
 */

import { prisma } from '../../prisma';
import { audit } from '../../audit';
import { TRIAL_CONFIG } from '../../config/tenant-limits';
import {
  generateOrganizationId,
  generateTenantId,
  generateUserTenantId,
  generateUserOrgId,
} from '../../lib/id-generator';
import slugSingletonService from '../SlugSingletonService';
import { TenantPackageTemplateService } from '../TenantPackageTemplateService';
import { logger } from '../../logger';

/** Public package key → org-scope template. Only partner packages route here. */
export const ORG_SCOPE_PACKAGE_TEMPLATES: Record<string, string> = {
  partner_certified: 'get_agency',
};

// §2.1a — Certified ceilings (written explicitly; nothing derives them)
const CERTIFIED_CEILINGS = { max_locations: 10, max_total_skus: 5000 };

export interface PartnerProvisionInput {
  userId: string;
  businessName: string;
  packageKey: string;
  referral?: string | null;
  utm?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_content?: string;
    utm_term?: string;
  };
}

export interface PartnerProvisionResult {
  organization: { id: string; name: string };
  tenant: { id: string; name: string };
  alreadyProvisioned: boolean;
  templateApplied: boolean;
  templateError?: string;
}

export class PartnerProvisioningService {
  /**
   * Resolve a partner public package key to its org-scope template key.
   * Returns null for merchant packages (they take Path A) and unknown keys.
   */
  static templateKeyForPackage(packageKey: string): string | null {
    return ORG_SCOPE_PACKAGE_TEMPLATES[packageKey] ?? null;
  }

  async provision(input: PartnerProvisionInput): Promise<PartnerProvisionResult> {
    const { userId, businessName, packageKey } = input;
    const templateKey = PartnerProvisioningService.templateKeyForPackage(packageKey);
    if (!templateKey) {
      throw new Error(`'${packageKey}' is not a partner org-scope package`);
    }

    // Idempotent: existing agency-org membership → return it, don't re-provision.
    const existingMembership = await prisma.user_organizations.findFirst({
      where: { user_id: userId },
      select: { organization_id: true, organizations_list: { select: { id: true, name: true, metadata: true } } },
    });
    if (existingMembership?.organizations_list) {
      const orgMeta = existingMembership.organizations_list.metadata as Record<string, unknown> | null;
      if (orgMeta?.type === 'agency') {
        const hero = await prisma.tenants.findFirst({
          where: { organization_id: existingMembership.organization_id },
          select: { id: true, name: true, metadata: true },
        });
        const heroTenant = hero && (hero.metadata as Record<string, unknown> | null)?.isHeroLocation
          ? hero
          : await prisma.tenants.findFirst({
              where: { organization_id: existingMembership.organization_id },
              orderBy: { created_at: 'asc' },
              select: { id: true, name: true },
            });
        return {
          organization: { id: existingMembership.organizations_list.id, name: existingMembership.organizations_list.name },
          tenant: heroTenant ? { id: heroTenant.id, name: heroTenant.name } : { id: '', name: '' },
          alreadyProvisioned: true,
          templateApplied: false,
        };
      }
    }

    // 1. Organization — §2.1a contract
    const organization = await prisma.organizations_list.create({
      data: {
        id: generateOrganizationId(userId),
        name: businessName,
        owner_id: userId,
        subscription_tier: 'organization',
        subscription_status: 'agency_comped',
        max_locations: CERTIFIED_CEILINGS.max_locations,
        max_total_skus: CERTIFIED_CEILINGS.max_total_skus,
        metadata: { type: 'agency', agencyTier: 'certified', provisionedVia: 'partner_signup' },
        updated_at: new Date(),
      },
    });

    // 2. Hero tenant — the org's own location (portal host + template target)
    const heroTenantId = generateTenantId();
    const heroSlug = await slugSingletonService.generateSlug(businessName, {}, heroTenantId);
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_CONFIG.durationDays);
    const heroTenant = await prisma.tenants.create({
      data: {
        id: heroTenantId,
        name: businessName,
        slug: heroSlug,
        created_by: userId,
        organization_id: organization.id,
        subscription_tier: 'trial_organization',
        subscription_status: 'trial',
        trial_ends_at: trialEndsAt,
        location_status: 'active',
        metadata: { isHeroLocation: true, partnerSignup: true },
      },
    });

    // 3. Membership links
    await prisma.user_organizations.create({
      data: {
        id: generateUserOrgId(organization.id),
        user_id: userId,
        organization_id: organization.id,
        role: 'ORG_OWNER',
      },
    });
    await prisma.user_tenants.create({
      data: {
        id: generateUserTenantId(userId, heroTenant.id),
        user_id: userId,
        tenant_id: heroTenant.id,
        role: 'OWNER',
        created_at: new Date(),
        updated_at: new Date(),
      },
    });

    // 4. get_agency apply — org-scope resolves org → hero. Best-effort: a
    //    draft pin refuses in prd; the org+hero must still exist so the
    //    cockpit apply path (Path C) can finish the job.
    let templateApplied = false;
    let templateError: string | undefined;
    try {
      await TenantPackageTemplateService.apply(heroTenant.id, templateKey, {
        source: 'signup',
        appliedBy: userId,
      });
      templateApplied = true;
    } catch (tplErr) {
      templateError = tplErr instanceof Error ? tplErr.message : String(tplErr);
      logger.error('[PartnerProvisioning] get_agency apply failed — org created, portal surface pending', undefined, {
        organizationId: organization.id,
        tenantId: heroTenant.id,
        templateKey,
        error: { name: (tplErr as any)?.name || 'Error', message: templateError },
      });
    }

    // 5. Durable referral attribution (§9.4 partner_referrals — ?ref= is
    //    analytics-only, never the truth)
    if (input.referral || Object.values(input.utm || {}).some(Boolean)) {
      await prisma.$executeRaw`
        INSERT INTO partner_referrals (organization_id, tenant_id, ref_code, source, metadata)
        VALUES (${organization.id}, ${heroTenant.id}, ${input.referral || null}, 'signup',
                ${JSON.stringify({ package_key: packageKey, ...input.utm })}::jsonb)
        ON CONFLICT (organization_id, tenant_id) DO NOTHING
      `;
    }

    await audit({
      tenantId: heroTenant.id,
      actor: userId,
      action: 'organization.created',
      payload: {
        entityType: 'organization',
        entityId: organization.id,
        name: businessName,
        source: 'partner_signup',
        packageKey,
        templateKey,
        templateApplied,
      },
    }).catch((e) =>
      logger.warn('[PartnerProvisioning] audit write failed', undefined, {
        error: { name: (e as any)?.name || 'Error', message: String(e) },
      }),
    );

    return {
      organization: { id: organization.id, name: organization.name },
      tenant: { id: heroTenant.id, name: heroTenant.name },
      alreadyProvisioned: false,
      templateApplied,
      ...(templateError ? { templateError } : {}),
    };
  }
}

let instance: PartnerProvisioningService | null = null;
export function getPartnerProvisioningService(): PartnerProvisioningService {
  if (!instance) instance = new PartnerProvisioningService();
  return instance;
}
