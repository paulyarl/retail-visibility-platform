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
import { customDomainService } from '../CustomDomainService';
import { normalizeDomainInput, isNonDnsHost, isValidDomainFormat, isPlatformDomain } from '../../lib/custom-domain';
import { logger } from '../../logger';

/** Public package key → org-scope template. Only partner packages route here. */
export const ORG_SCOPE_PACKAGE_TEMPLATES: Record<string, string> = {
  partner_certified: 'get_agency',
};

// §2.1a — program rungs. Ceilings are columns, not tier output — written
// explicitly at provisioning (and at every rung change); nothing derives them.
export type AgencyRung = 'certified' | 'growth' | 'strategic';

const AGENCY_RUNG_CEILINGS: Record<AgencyRung, { max_locations: number; max_total_skus: number }> = {
  certified: { max_locations: 10, max_total_skus: 5000 },
  growth: { max_locations: 25, max_total_skus: 15000 },
  strategic: { max_locations: 100, max_total_skus: 50000 },
};

// Rung-gated org tabs — deliberately excluded from the get_agency template
// (§4.5: written per-org on rung change, never granted to every agency org).
const AGENCY_RUNG_TABS: Record<AgencyRung, string[]> = {
  certified: [],
  growth: ['org_tab_co_marketing'],
  strategic: ['org_tab_co_marketing', 'org_tab_white_label'],
};

export const AGENCY_RUNGS = Object.keys(AGENCY_RUNG_CEILINGS) as AgencyRung[];

// Partner kinds — the organizations_list.partner_type column (migration 419).
// 'agency' manages client merchants under consent; 'white_label' resells the
// platform under its own brand. Separate goals, both external.
export type PartnerType = 'agency' | 'white_label';

export const PARTNER_TYPES: PartnerType[] = ['agency', 'white_label'];

// White-label runs at strategic-scale ceilings — highest-touch external
// partner; the agency rung ladder does not apply to it.
const WHITE_LABEL_CEILINGS = { max_locations: 100, max_total_skus: 50000 };

// White-label grants: its own config tab plus the branding/domain keys that
// make "their brand" real. Written directly (not only via the template) so a
// template-apply failure can't leave a white-label org without its domain
// capability — the required custom domain depends on it.
const WHITE_LABEL_TABS = ['org_tab_white_label', 'org_branding_control', 'storefront_domains_flexible'];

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

    // 1–3. Organization + hero + owner memberships — §2.1a contract
    const { organization, heroTenant } = await this.createPartnerOrg({
      ownerId: userId,
      creatorUserId: userId,
      businessName,
      provisionedVia: 'partner_signup',
      partnerType: 'agency',
      rung: 'certified',
    });
    await this.grantOwnerMemberships(userId, organization.id, heroTenant.id);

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

  /**
   * Admin/operator path (BD-assisted recruitment) — the partner shell without
   * requiring the owner to exist first: same org+hero contract as the
   * self-serve path, `provisionedVia: 'admin_console'`, memberships granted to
   * `ownerUserId` when supplied (otherwise the admin holds owner_id until
   * `assignPartnerOwner` hands it off).
   */
  async provisionShell(input: {
    creatorUserId: string;
    businessName: string;
    packageKey?: string;
    ownerUserId?: string | null;
    partnerType?: PartnerType;
    rung?: AgencyRung;
    /** Required for white_label — the partner's domain serves its public
     *  surfaces (storefront, directory). Registered on the hero tenant. */
    customDomain?: string | null;
  }): Promise<PartnerProvisionResult & { ownerAssigned: boolean; partnerType: PartnerType; rung: AgencyRung | null; domain: { domain: string; status: string } | null; domainError?: string }> {
    const { creatorUserId, businessName, ownerUserId } = input;
    const partnerType = input.partnerType || 'agency';
    // The agency rung ladder doesn't apply to white-label partners.
    const rung = partnerType === 'agency' ? (input.rung || 'certified') : null;

    let customDomain: string | null = null;
    if (partnerType === 'white_label') {
      const candidate = normalizeDomainInput(input.customDomain);
      if (!candidate || isNonDnsHost(candidate) || !isValidDomainFormat(candidate) || isPlatformDomain(candidate)) {
        throw Object.assign(new Error('invalid_domain'), { code: 'invalid_domain' });
      }
      customDomain = candidate;
    }

    const templateKey = PartnerProvisioningService.templateKeyForPackage(input.packageKey || 'partner_certified');
    if (!templateKey) {
      throw new Error(`'${input.packageKey}' is not a partner org-scope package`);
    }

    const ownerId = ownerUserId || creatorUserId;
    const { organization, heroTenant } = await this.createPartnerOrg({
      ownerId,
      creatorUserId,
      businessName,
      provisionedVia: 'admin_console',
      ownerPending: !ownerUserId,
      partnerType,
      rung: rung || 'certified',
      customDomain,
    });
    await this.grantOwnerMemberships(ownerId, organization.id, heroTenant.id);
    await this.grantRungTabs(heroTenant.id, organization.id, partnerType, rung, creatorUserId);

    let templateApplied = false;
    let templateError: string | undefined;
    try {
      await TenantPackageTemplateService.apply(heroTenant.id, templateKey, {
        source: 'operator',
        appliedBy: creatorUserId,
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

    // White-label: register the required custom domain on the hero tenant —
    // it serves the partner's public surfaces. Best-effort attach (pending
    // verification); a Vercel failure lands in domainError for the operator.
    let domain: { domain: string; status: string } | null = null;
    let domainError: string | undefined;
    if (customDomain) {
      const added = await customDomainService.addDomain(heroTenant.id, customDomain);
      if (added.ok) {
        domain = { domain: customDomain, status: 'pending_verification' };
      } else {
        domainError = added.message || added.code;
        logger.error('[PartnerProvisioning] white-label domain attach failed — org created, domain pending', undefined, {
          organizationId: organization.id,
          tenantId: heroTenant.id,
          domain: customDomain,
          error: { name: 'DomainError', message: domainError },
        });
      }
    }

    await audit({
      tenantId: heroTenant.id,
      actor: creatorUserId,
      action: 'organization.created',
      payload: {
        entityType: 'organization',
        entityId: organization.id,
        name: businessName,
        source: 'admin_console',
        templateKey,
        templateApplied,
        ownerAssigned: !!ownerUserId,
        partnerType,
        rung,
        ...(customDomain ? { domain: customDomain, domainAttached: !!domain } : {}),
      },
    }).catch(() => {});

    return {
      organization: { id: organization.id, name: organization.name },
      tenant: { id: heroTenant.id, name: heroTenant.name },
      alreadyProvisioned: false,
      templateApplied,
      ownerAssigned: !!ownerUserId,
      partnerType,
      rung,
      domain,
      ...(templateError ? { templateError } : {}),
      ...(domainError ? { domainError } : {}),
    };
  }

  /**
   * Hand a partner org to a user — grants ORG_OWNER + hero-tenant OWNER and
   * moves `owner_id`. Used by the admin path both for first assignment
   * (shell created ownerless) and reassignment (BD contacts change).
   */
  async assignPartnerOwner(orgId: string, ownerUserId: string, actorId: string): Promise<{ previousOwnerId: string | null }> {
    const org = await prisma.organizations_list.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, partner_type: true, metadata: true, owner_id: true },
    });
    if (!org) throw Object.assign(new Error('partner_not_found'), { code: 'partner_not_found' });
    const meta = org.metadata as Record<string, any> | null;
    if (!org.partner_type && !meta?.type) throw Object.assign(new Error('not_a_partner_org'), { code: 'not_a_partner_org' });

    const tenants = await prisma.tenants.findMany({
      where: { organization_id: orgId },
      select: { id: true, metadata: true },
      orderBy: { created_at: 'asc' },
    });
    const hero = tenants.find((t) => (t.metadata as Record<string, any> | null)?.isHeroLocation === true) ?? tenants[0];

    await this.grantOwnerMemberships(ownerUserId, orgId, hero?.id);
    const previousOwnerId = org.owner_id;
    const newMeta = { ...(meta ?? {}), ownerPending: false };
    await prisma.organizations_list.update({
      where: { id: orgId },
      data: { owner_id: ownerUserId, metadata: newMeta, updated_at: new Date() },
    });

    await audit({
      tenantId: hero?.id ?? 'system',
      actor: actorId,
      action: 'partner.owner.assigned',
      payload: {
        entityType: 'organization',
        entityId: orgId,
        name: org.name,
        ownerUserId,
        previousOwnerId,
      },
    }).catch(() => {});

    return { previousOwnerId };
  }

  /** The §2.1a contract — agency org + hero tenant. Shared by the
   *  self-serve signup path and the admin console path. */
  private async createPartnerOrg(input: {
    ownerId: string;
    creatorUserId: string;
    businessName: string;
    provisionedVia: 'partner_signup' | 'admin_console';
    ownerPending?: boolean;
    partnerType: PartnerType;
    rung: AgencyRung;
    customDomain?: string | null;
  }): Promise<{ organization: { id: string; name: string }; heroTenant: { id: string; name: string } }> {
    const ceilings = input.partnerType === 'white_label' ? WHITE_LABEL_CEILINGS : AGENCY_RUNG_CEILINGS[input.rung];
    const organization = await prisma.organizations_list.create({
      data: {
        id: generateOrganizationId(input.ownerId),
        name: input.businessName,
        owner_id: input.ownerId,
        subscription_tier: 'organization',
        subscription_status: 'agency_comped',
        max_locations: ceilings.max_locations,
        max_total_skus: ceilings.max_total_skus,
        partner_type: input.partnerType,
        metadata: {
          type: input.partnerType,
          ...(input.partnerType === 'agency' ? { agencyTier: input.rung } : {}),
          ...(input.customDomain ? { whiteLabel: { storefrontDomain: input.customDomain } } : {}),
          provisionedVia: input.provisionedVia,
          ...(input.ownerPending ? { ownerPending: true } : {}),
        },
        updated_at: new Date(),
      },
    });

    const heroTenantId = generateTenantId();
    const heroSlug = await slugSingletonService.generateSlug(input.businessName, {}, heroTenantId);
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_CONFIG.durationDays);
    const heroTenant = await prisma.tenants.create({
      data: {
        id: heroTenantId,
        name: input.businessName,
        slug: heroSlug,
        created_by: input.creatorUserId,
        organization_id: organization.id,
        subscription_tier: 'trial_organization',
        subscription_status: 'trial',
        trial_ends_at: trialEndsAt,
        location_status: 'active',
        metadata: { isHeroLocation: true, partnerSignup: input.provisionedVia === 'partner_signup' },
      },
    });

    return {
      organization: { id: organization.id, name: organization.name },
      heroTenant: { id: heroTenant.id, name: heroTenant.name },
    };
  }

  /** Kind/rung-gated org tabs on the hero tenant (§4.5 — per-org tfp writes;
   *  get_agency deliberately excludes these). Agencies get their rung's tabs;
   *  white-label gets the white-label config tab. */
  private async grantRungTabs(heroTenantId: string, organizationId: string, partnerType: PartnerType, rung: AgencyRung | null, actorId: string): Promise<void> {
    const tabs = partnerType === 'white_label' ? WHITE_LABEL_TABS : (rung ? AGENCY_RUNG_TABS[rung] : []);
    if (!tabs.length) return;
    await prisma.tenant_feature_purchases.createMany({
      data: tabs.map((feature_key) => ({
        tenant_id: heroTenantId,
        feature_key,
        source: 'admin_grant',
        status: 'active',
        metadata: { grantedBy: actorId, organizationId, reason: `partner_${partnerType}${rung ? `:${rung}` : ''}` },
      })),
      skipDuplicates: true,
    });
  }

  /** ORG_OWNER on the org + OWNER on the hero tenant. Idempotent — re-grants
   *  or upgrades an existing membership rather than duplicating rows. */
  private async grantOwnerMemberships(userId: string, organizationId: string, heroTenantId?: string): Promise<void> {
    const orgMembership = await prisma.user_organizations.findFirst({
      where: { user_id: userId, organization_id: organizationId },
      select: { id: true, role: true },
    });
    if (orgMembership) {
      if (orgMembership.role !== 'ORG_OWNER') {
        await prisma.user_organizations.update({
          where: { id: orgMembership.id },
          data: { role: 'ORG_OWNER' },
        });
      }
    } else {
      await prisma.user_organizations.create({
        data: {
          id: generateUserOrgId(organizationId),
          user_id: userId,
          organization_id: organizationId,
          role: 'ORG_OWNER',
        },
      });
    }

    if (heroTenantId) {
      const tenantMembership = await prisma.user_tenants.findFirst({
        where: { user_id: userId, tenant_id: heroTenantId },
        select: { id: true, role: true },
      });
      if (tenantMembership) {
        if (tenantMembership.role !== 'OWNER') {
          await prisma.user_tenants.update({
            where: { id: tenantMembership.id },
            data: { role: 'OWNER', updated_at: new Date() },
          });
        }
      } else {
        await prisma.user_tenants.create({
          data: {
            id: generateUserTenantId(userId, heroTenantId),
            user_id: userId,
            tenant_id: heroTenantId,
            role: 'OWNER',
            created_at: new Date(),
            updated_at: new Date(),
          },
        });
      }
    }
  }
}

let instance: PartnerProvisioningService | null = null;
export function getPartnerProvisioningService(): PartnerProvisioningService {
  if (!instance) instance = new PartnerProvisioningService();
  return instance;
}
