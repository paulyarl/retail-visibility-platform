import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { audit } from '../audit';
import { optionalAuth } from '../middleware/auth';
import { USER_ROLES } from '../config/role-groups';
import { TRIAL_CONFIG } from '../config/tenant-limits';
import { generateTenantId, generateUserTenantId } from '../lib/id-generator';
import slugSingletonService from '../services/SlugSingletonService';
import { TenantPackageTemplateService, resolveTemplatePackageKey } from '../services/TenantPackageTemplateService';
import { PartnerProvisioningService, getPartnerProvisioningService } from '../services/partner/PartnerProvisioningService';
import { logger } from '../logger';

const router = Router();

/**
 * Resolve the onboarding caller to a users.id: JWT (req.user) →
 * x-auth0-id header → x-auth0-email header / auth0_email cookie.
 * Shared by Path A (merchant) and the partner org-creation path (§9.5.3).
 */
async function resolveOnboardingUserId(req: Request): Promise<string | undefined> {
  let userId = req.user?.id;
  if (userId) return userId;

  const auth0Id = req.headers['x-auth0-id'] as string;
  if (auth0Id) {
    const user = await prisma.users.findUnique({
      where: { auth0_id: auth0Id },
      select: { id: true }
    });
    if (user?.id) return user.id;
  }

  const auth0Email = req.headers['x-auth0-email'] as string || req.cookies?.auth0_email as string;
  if (auth0Email) {
    const user = await prisma.users.findUnique({
      where: { email: auth0Email.toLowerCase() },
      select: { id: true }
    });
    userId = user?.id;
  }
  return userId;
}

/**
 * POST /api/auth/onboarding
 * Complete user onboarding and update profile
 * Uses optionalAuth to support Auth0 session cookies
 */
router.post('/', optionalAuth, async (req: Request, res: Response) => {
  try {
    const { firstName, lastName, businessName, businessType, phone, referral, utm_source, utm_medium, utm_campaign, utm_content, utm_term, packageKey } = req.body;

    const userId = await resolveOnboardingUserId(req);
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    // The signup wizard sends the public package vocabulary (?package=nearby);
    // the template registry is keyed get_nearby. Normalize both vocabularies.
    const templatePackageKey = packageKey
      ? await resolveTemplatePackageKey(String(packageKey))
      : undefined;

    // talk_to_us is the sales-assisted organization/enterprise package —
    // never a self-serve signup lane.
    if (templatePackageKey === 'talk_to_us') {
      return res.status(409).json({
        success: false,
        error: 'talk_to_us_package',
        message: `'talk_to_us' is a sales-assisted package — contact sales to set up organization or enterprise onboarding`,
      });
    }

    // Path-A org-scope guard (§9.5.3): partner-program packages provision an
    // organization + hero tenant, not a bare merchant tenant — refuse loudly
    // rather than swallowing into a merchant signup. Get Franchised is
    // org-scope too, but its signup degrades to the free gateway (§2.4) —
    // it stays on Path A and the apply fails non-blocking.
    if (packageKey && PartnerProvisioningService.templateKeyForPackage(packageKey)) {
      return res.status(409).json({
        success: false,
        error: 'org_scope_package',
        message: `'${packageKey}' is a partner-program package — use the partner signup flow (POST /api/auth/onboarding/partner)`,
      });
    }
    if (templatePackageKey && templatePackageKey !== 'get_franchised') {
      try {
        const { template } = await TenantPackageTemplateService.resolveCurrent(templatePackageKey);
        if (template.meta?.scope === 'organization') {
          return res.status(409).json({
            success: false,
            error: 'org_scope_package',
            message: `'${packageKey}' is a partner-program package — use the partner signup flow (POST /api/auth/onboarding/partner)`,
          });
        }
      } catch {
        // Unknown packageKey → default onboarding tier (unchanged Path-A behavior)
      }
    }

    // Update user with onboarding data
    const user = await prisma.users.update({
      where: { id: userId },
      data: {
        first_name: firstName,
        last_name: lastName,
        business_name: businessName,
        business_type: businessType,
        phone: phone,
        role: USER_ROLES.OWNER,
        onboarding_completed: true,
        onboarding_step: 'complete',
        onboarding_data: {
          businessName,
          businessType,
          phone,
          referral,
          utm_source,
          utm_medium,
          utm_campaign,
          utm_content,
          utm_term,
          completedAt: new Date().toISOString(),
        },
        updated_at: new Date(),
      },
    });

    // Log the onboarding completion
    await audit({
      tenantId: 'system',
      actor: userId,
      action: 'user.onboarding.completed',
      payload: {
        entityType: 'user',
        entityId: userId,
        businessName,
        businessType,
      },
    });

    // Create a default tenant for the user if they don't have one
    const existingTenant = await prisma.user_tenants.findFirst({
      where: { user_id: userId },
    });

    let tenant = null;
    if (!existingTenant && businessName) {
      // Check trial tenant limit for non-platform-admin users
      const onboardingUser = await prisma.users.findUnique({
        where: { id: userId },
        select: { id: true, role: true }
      });
      const isPlatformAdmin = onboardingUser?.role === USER_ROLES.PLATFORM_ADMIN || onboardingUser?.role === USER_ROLES.ADMIN;
      if (!isPlatformAdmin) {
        const now = new Date();
        const activeTrialCount = await prisma.tenants.count({
          where: {
            user_tenants: {
              some: { user_id: userId }
            },
            subscription_status: 'trial',
            OR: [
              { trial_ends_at: { gt: now } },
              { trial_ends_at: null }
            ]
          }
        });
        if (activeTrialCount >= 1) {
          return res.status(409).json({
            success: false,
            error: 'trial_limit_reached',
            message: 'You already have an active trial store. Upgrade that one, or wait for its trial to expire, before starting a new one.'
          });
        }
      }
      // Calculate trial end date
      const trial_ends_at = new Date();
      trial_ends_at.setDate(trial_ends_at.getDate() + TRIAL_CONFIG.durationDays);

      // Create tenant with the business name.
      // Path A (TENANT_PACKAGE_TEMPLATE_SPEC §3.1): when the signup wizard
      // carries a packageKey, the tenant starts on that package's trial
      // (trial_<base> per D8) and the template applies post-create.
      let initialTier = 'discovery';
      if (templatePackageKey) {
        try {
          const { template } = await TenantPackageTemplateService.resolveCurrent(templatePackageKey);
          if (template.tier?.tier_key) {
            initialTier = template.tier.trial ? `trial_${template.tier.tier_key}` : template.tier.tier_key;
          } else {
            // Non-tier packages (Get Established, Get Franchised degrade)
            // start on the free gateway baseline (§2.4).
            initialTier = 'directory_presence';
          }
        } catch {
          // Unknown packageKey → default onboarding tier; template apply is skipped below too.
        }
      }
      const isFreeBaseline = initialTier === 'directory_presence';
      const tenantId = generateTenantId();
      const tenantSlug = await slugSingletonService.generateSlug(businessName, {}, tenantId);
      tenant = await prisma.tenants.create({
        data: {
          id: tenantId,
          name: businessName,
          slug: tenantSlug,
          created_by: userId,
          subscription_tier: initialTier,
          subscription_status: isFreeBaseline ? 'active' : 'trial',
          trial_ends_at: isFreeBaseline ? null : trial_ends_at,
          location_status: 'active',
        },
      });

      // Path A: apply the package template (fill-in semantics). Failure is
      // non-blocking — bare onboarding is the degradation target (§3.4).
      if (templatePackageKey) {
        try {
          await TenantPackageTemplateService.apply(tenantId, templatePackageKey, {
            source: 'signup',
            appliedBy: userId,
          });
        } catch (tplErr) {
          logger.error('[Onboarding] package template apply failed', undefined, {
            tenantId, packageKey: templatePackageKey, error: tplErr instanceof Error ? tplErr.message : String(tplErr),
          });
        }
      }

      // Link user to tenant
      // const userTenantId = generateUserTenantId(userId, tenantId);

      await prisma.user_tenants.create({
        data: {
          id: generateUserTenantId(userId, tenantId),
          user_id: userId,
          tenant_id: tenantId,
          role: 'OWNER',
          created_at: new Date(),
          updated_at: new Date(),
        },
      });

      await audit({
        tenantId: tenantId,
        actor: userId,
        action: 'tenant.created',
        payload: {
          entityType: 'tenant',
          entityId: tenantId,
          name: businessName,
          source: 'onboarding',
        },
      });
    }

    // Existing-tenant case (e.g. a directory-claim owner completing platform
    // onboarding): return the tenant they already hold so the caller routes
    // to it rather than falling through to an add-new-location surface.
    if (!tenant && existingTenant) {
      tenant = await prisma.tenants.findUnique({
        where: { id: existingTenant.tenant_id },
        select: { id: true, name: true },
      });
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        businessName: user.business_name,
        businessType: user.business_type,
        phone: user.phone,
        onboardingCompleted: user.onboarding_completed,
      },
      tenant: tenant ? {
        id: tenant.id,
        name: tenant.name,
      } : null,
    });
  } catch (error) {
    logger.error('Onboarding error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ 
      success: false, 
      error: 'Failed to complete onboarding'
    });
  }
});

/**
 * POST /api/auth/onboarding/partner
 * Partner org-creation path (AGENCY_ENGAGEMENT_SPEC §9.5.3) — the first
 * self-serve org provisioning. `?package=partner_certified` lands here:
 * organizations_list + hero tenant + Certified ceilings + get_agency apply
 * + partner_referrals attribution.
 */
router.post('/partner', optionalAuth, async (req: Request, res: Response) => {
  try {
    const { firstName, lastName, businessName, businessType, phone, referral, utm_source, utm_medium, utm_campaign, utm_content, utm_term, packageKey } = req.body;

    const userId = await resolveOnboardingUserId(req);
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    if (!businessName || typeof businessName !== 'string') {
      return res.status(400).json({ success: false, error: 'businessName_required' });
    }

    const templateKey = packageKey
      ? PartnerProvisioningService.templateKeyForPackage(packageKey)
      : null;
    if (packageKey && !templateKey) {
      return res.status(400).json({
        success: false,
        error: 'not_a_partner_package',
        message: `'${packageKey}' is not a partner package`,
      });
    }

    // Update the user profile identically to Path A
    const user = await prisma.users.update({
      where: { id: userId },
      data: {
        first_name: firstName,
        last_name: lastName,
        business_name: businessName,
        business_type: businessType,
        phone: phone,
        role: USER_ROLES.OWNER,
        onboarding_completed: true,
        onboarding_step: 'complete',
        onboarding_data: {
          businessName,
          businessType,
          phone,
          referral,
          utm_source,
          utm_medium,
          utm_campaign,
          utm_content,
          utm_term,
          packageKey,
          partnerSignup: true,
          completedAt: new Date().toISOString(),
        },
        updated_at: new Date(),
      },
    });

    const result = await getPartnerProvisioningService().provision({
      userId,
      businessName,
      packageKey: packageKey || 'partner_certified',
      referral,
      utm: { utm_source, utm_medium, utm_campaign, utm_content, utm_term },
    });

    await audit({
      tenantId: 'system',
      actor: userId,
      action: 'user.onboarding.completed',
      payload: {
        entityType: 'user',
        entityId: userId,
        businessName,
        businessType,
        partnerSignup: true,
        organizationId: result.organization.id,
      },
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        businessName: user.business_name,
        businessType: user.business_type,
        phone: user.phone,
        onboardingCompleted: user.onboarding_completed,
      },
      organization: result.organization,
      tenant: result.tenant.id ? result.tenant : null,
      templateApplied: result.templateApplied,
      alreadyProvisioned: result.alreadyProvisioned,
    });
  } catch (error) {
    logger.error('Partner onboarding error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'Failed to complete partner onboarding'
    });
  }
});

/**
 * GET /api/auth/onboarding
 * Check onboarding status for current user
 * Uses optionalAuth to support Auth0 session cookies
 */
router.get('/', optionalAuth, async (req: Request, res: Response) => {
  try {
    let userId = req.user?.id;
    
    // If no user from JWT, try to get from Auth0 session via auth0_id, email header, or cookie
    if (!userId) {
      // First try by auth0_id (most reliable)
      const auth0Id = req.headers['x-auth0-id'] as string;
      if (auth0Id) {
        const user = await prisma.users.findUnique({
          where: { auth0_id: auth0Id },
          select: { id: true }
        });
        userId = user?.id;
      }
      
      // Then try by email
      if (!userId) {
        const auth0Email = req.headers['x-auth0-email'] as string || req.cookies?.auth0_email as string;
        if (auth0Email) {
          const user = await prisma.users.findUnique({
            where: { email: auth0Email.toLowerCase() },
            select: { id: true }
          });
          userId = user?.id;
        }
      }
    }
    
    if (!userId) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required' 
      });
    }

    const user = await prisma.users.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
        onboarding_completed: true,
        onboarding_step: true,
        onboarding_data: true,
      },
    });

    if (!user) {
      return res.status(404).json({ 
        success: false, 
        error: 'User not found' 
      });
    }

    res.json({
      success: true,
      onboarding: {
        completed: user.onboarding_completed,
        step: user.onboarding_step,
        data: user.onboarding_data,
      },
      user: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
      },
    });
  } catch (error) {
    logger.error('Get onboarding status error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ 
      success: false, 
      error: 'Failed to get onboarding status' 
    });
  }
});

export default router;
