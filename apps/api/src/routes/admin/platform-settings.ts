import { Router, Request, Response } from 'express';
import { basePrisma } from '../../prisma';
import { z } from 'zod';
import { logger } from '../../logger';

const router = Router();

// Auth: authenticateToken + requireAdmin applied at mount level in admin.routes.ts

function userId(req: Request): string {
  return (req as any).user?.userId || (req as any).user?.id || 'unknown';
}

// Schema for rate limiting configuration
const rateLimitConfigSchema = z.object({
  route_type: z.string(),
  max_requests: z.number().min(1).max(10000),
  window_minutes: z.number().min(1).max(60),
  enabled: z.boolean(),
});

const platformSettingsSchema = z.object({
  rateLimitingEnabled: z.boolean().optional(),
  rateLimitConfigurations: z.array(rateLimitConfigSchema).optional(),
  templateFourEyesRequired: z.boolean().optional(),
  reportSellerTenantId: z.string().nullable().optional(),
});

// Schema for payment settings
const paymentSettingsSchema = z.object({
  minimumPaymentAmount: z.object({
    amount: z.number().min(0),
    currency: z.string(),
    displayAmount: z.string(),
  }),
  platformFeePercentage: z.number().min(0).max(100).optional(),
});

// GET / - Get admin platform settings (router mounted at /api/admin/platform-settings)
router.get('/', async (req: Request, res: Response) => {
  try {
    // Get rate limiting configurations
    const rateLimitConfigs = await basePrisma.rate_limit_configurations.findMany({
      orderBy: { route_type: 'asc' }
    });

    // Get platform settings for rate limiting enabled flag
    const platformSettings = (await basePrisma.$queryRaw`
      SELECT 
        rate_limiting_enabled,
        updated_at as "updatedAt"
      FROM platform_settings_list
      WHERE id = 1
    `) as Array<{
      rate_limiting_enabled: boolean;
      updatedAt: string;
    }>;

    // Migration-402/403 columns — read defensively so pre-migration envs still serve.
    let templateFourEyesRequired = true;
    let updatedBy: string | null = null;
    try {
      const fe = (await basePrisma.$queryRaw`
        SELECT template_four_eyes_required AS req, updated_by AS "updatedBy"
        FROM platform_settings_list
        WHERE id = 1
      `) as Array<{ req: boolean; updatedBy: string | null }>;
      templateFourEyesRequired = fe[0]?.req ?? true;
      updatedBy = fe[0]?.updatedBy ?? null;
    } catch { /* columns absent pre-402/403 — default strict */ }

    // Migration-437 column — the admin-picked seller of record for platform
    // report purchases; read defensively so pre-migration envs still serve.
    let reportSellerTenantId: string | null = null;
    let reportSellerTenantName: string | null = null;
    try {
      const rows = (await basePrisma.$queryRaw`
        SELECT s.report_seller_tenant_id AS "tenantId", t.name AS "tenantName"
        FROM platform_settings_list s
        LEFT JOIN tenants t ON t.id = s.report_seller_tenant_id
        WHERE s.id = 1
      `) as Array<{ tenantId: string | null; tenantName: string | null }>;
      reportSellerTenantId = rows[0]?.tenantId ?? null;
      reportSellerTenantName = rows[0]?.tenantName ?? null;
    } catch { /* column absent pre-437 */ }

    // Default settings if no configurations exist
    const defaultConfigs = [
      { route_type: 'auth', max_requests: 20, window_minutes: 1, enabled: true },
      { route_type: 'admin', max_requests: 20, window_minutes: 1, enabled: true },
      { route_type: 'strict', max_requests: 20, window_minutes: 1, enabled: true },
      { route_type: 'standard', max_requests: 100, window_minutes: 1, enabled: true },
      { route_type: 'exempt', max_requests: 1000, window_minutes: 1, enabled: false },
    ];

    const configs = rateLimitConfigs.length > 0 ? rateLimitConfigs : defaultConfigs;

    const settings = {
      rateLimitingEnabled: platformSettings[0]?.rate_limiting_enabled ?? true,
      templateFourEyesRequired,
      reportSellerTenantId,
      reportSellerTenantName,
      updatedAt: platformSettings[0]?.updatedAt || new Date().toISOString(),
      updatedBy: updatedBy ?? 'system',
      rateLimitConfigurations: configs,
    };

    res.json(settings);
  } catch (error) {
    logger.error('[GET /api/admin/platform-settings] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'Failed to fetch platform settings' });
  }
});

// PUT / - Update admin platform settings (router mounted at /api/admin/platform-settings)
router.put('/', async (req: Request, res: Response) => {
  try {
    // Parse the nested body field
    const requestBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const payload = requestBody.body ? JSON.parse(requestBody.body) : requestBody;
    
    const parsed = platformSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      return res.status(400).json({ 
        error: 'invalid_payload', 
        details: parsed.error.flatten() 
      });
    }

    const { rateLimitingEnabled, rateLimitConfigurations, templateFourEyesRequired, reportSellerTenantId } = parsed.data;

    // Update rate limiting configurations if provided
    if (rateLimitConfigurations && rateLimitConfigurations.length > 0) {
      // Update rate limiting configurations
      for (const config of rateLimitConfigurations) {
        await basePrisma.rate_limit_configurations.upsert({
          where: { 
            route_type: config.route_type
          },
          update: {
            max_requests: config.max_requests,
            window_minutes: config.window_minutes,
            enabled: config.enabled,
          },
          create: {
            route_type: config.route_type,
            max_requests: config.max_requests,
            window_minutes: config.window_minutes,
            enabled: config.enabled,
          },
        });
      }
    }

    // Update rate limiting enabled flag in platform settings
    if (rateLimitingEnabled !== undefined) {
      await basePrisma.$executeRaw`
        UPDATE platform_settings_list 
        SET rate_limiting_enabled = ${rateLimitingEnabled}
        WHERE id = 1
      `;
    }

    // Update the template-registry four-eyes control (migration 402)
    if (templateFourEyesRequired !== undefined) {
      await basePrisma.$executeRaw`
        UPDATE platform_settings_list
        SET template_four_eyes_required = ${templateFourEyesRequired}
        WHERE id = 1
      `;
    }

    // Update the report seller-of-record tenant (migration 437); null clears.
    if (reportSellerTenantId !== undefined) {
      if (reportSellerTenantId !== null) {
        const tenant = await basePrisma.tenants.findUnique({
          where: { id: reportSellerTenantId },
          select: { id: true },
        });
        if (!tenant) {
          return res.status(400).json({ error: 'unknown_tenant', message: 'reportSellerTenantId does not match a tenant' });
        }
      }
      await basePrisma.$executeRaw`
        UPDATE platform_settings_list
        SET report_seller_tenant_id = ${reportSellerTenantId}
        WHERE id = 1
      `;
    }

    // Stamp provenance for the change (migration 403)
    await basePrisma.$executeRaw`
      UPDATE platform_settings_list
      SET updated_by = ${userId(req)}, updated_at = NOW()
      WHERE id = 1
    `;

    // Get updated settings to return
    const platformSettings = (await basePrisma.$queryRaw`
      SELECT 
        rate_limiting_enabled,
        updated_at as "updatedAt"
      FROM platform_settings_list
      WHERE id = 1
    `) as Array<{
      rate_limiting_enabled: boolean;
      updatedAt: string;
    }>;

    const updatedSettings = {
      rateLimitingEnabled: platformSettings[0]?.rate_limiting_enabled ?? true,
      templateFourEyesRequired,
      reportSellerTenantId,
      updatedAt: platformSettings[0]?.updatedAt || new Date().toISOString(),
      updatedBy: userId(req),
      rateLimitConfigurations: rateLimitConfigurations || [],
    };

    res.json(updatedSettings);
  } catch (error) {
    logger.error('[PUT /api/admin/platform-settings] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'Failed to update platform settings' });
  }
});

// GET /payment - Get payment settings
router.get('/payment', async (req: Request, res: Response) => {
  try {
    // Get payment settings from platform_settings table
    const paymentSettings = await basePrisma.$queryRaw`
      SELECT 
        minimum_payment_amount,
        minimum_payment_currency,
        minimum_payment_display
      FROM platform_settings_list
      WHERE id = 1
    ` as Array<{
      minimum_payment_amount: number;
      minimum_payment_currency: string;
      minimum_payment_display: string;
    }>;

    const settings = paymentSettings[0];

    // Get platform fee percentage from platform_payment_config
    const platformConfig = await basePrisma.platform_payment_config.findUnique({
      where: { id: 'platform_main' },
      select: { default_platform_fee_percent: true },
    });

    if (!settings || !settings.minimum_payment_amount) {
      // Return default settings if none exist
      return res.json({
        minimumPaymentAmount: {
          amount: 200, // $2.00 in cents
          currency: 'USD',
          displayAmount: '$2.00',
        },
        platformFeePercentage: platformConfig?.default_platform_fee_percent ?? 3.0,
      });
    }

    res.json({
      minimumPaymentAmount: {
        amount: settings.minimum_payment_amount,
        currency: settings.minimum_payment_currency,
        displayAmount: settings.minimum_payment_display,
      },
      platformFeePercentage: platformConfig?.default_platform_fee_percent ?? 3.0,
    });
  } catch (error) {
    logger.error('[GET /api/admin/platform-settings/payment] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'Failed to fetch payment settings' });
  }
});

// PUT /payment - Update payment settings
router.put('/payment', async (req: Request, res: Response) => {
  try {
    const parsed = paymentSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ 
        error: 'invalid_payload', 
        details: parsed.error.flatten() 
      });
    }

    const { minimumPaymentAmount, platformFeePercentage } = parsed.data;

    // Update payment settings in platform_settings table
    await basePrisma.$executeRaw`
      UPDATE platform_settings_list 
      SET 
        minimum_payment_amount = ${minimumPaymentAmount.amount},
        minimum_payment_currency = ${minimumPaymentAmount.currency},
        minimum_payment_display = ${minimumPaymentAmount.displayAmount},
        updated_by = ${userId(req)},
        updated_at = NOW()
      WHERE id = 1
    `;

    // Update platform fee percentage in platform_payment_config
    if (platformFeePercentage !== undefined) {
      await basePrisma.platform_payment_config.upsert({
        where: { id: 'platform_main' },
        update: { default_platform_fee_percent: platformFeePercentage },
        create: {
          id: 'platform_main',
          default_platform_fee_percent: platformFeePercentage,
          is_active: false,
        },
      });
    }

    // Return updated settings
    res.json({
      minimumPaymentAmount,
      platformFeePercentage,
      updatedAt: new Date().toISOString(),
      updatedBy: userId(req),
    });
  } catch (error) {
    logger.error('[PUT /api/admin/platform-settings/payment] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'Failed to update payment settings' });
  }
});

export default router;
