import { Router } from 'express';
import { prisma } from '../prisma';
import { 
  getAuthorizationUrl, 
  decodeState, 
  exchangeCodeForTokens, 
  getUserInfo
} from '../lib/google/oauth';
import { listMerchantAccounts } from '../lib/google/gmc';
import { upsertGoogleToken, deleteGoogleToken, resolveGoogleTokenState } from '../lib/google/token-store';
import { generateQuickStart } from '../lib/id-generator';
import { evaluateGMCSyncGate, gmcSyncGateError } from '../lib/google/capability-gate';
import { unifiedConfig } from '../config/unifiedConfig';
import { logger } from '../logger';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';

const router = Router();

const WEB_URL = unifiedConfig.webUrl;

/**
 * Get Google Merchant Center connection status
 * GET /google/oauth/status
 */
router.get('/google/oauth/status', authenticateToken, checkTenantAccess, async (req, res) => {
  const startTime = Date.now();
  console.log(`[Google Merchant OAuth] Status check started for tenant: ${req.query.tenantId}`);

  try {
    const { tenantId } = req.query;

    if (!tenantId || typeof tenantId !== 'string') {
      console.log(`[Google Merchant OAuth] Status check failed - missing tenantId (${Date.now() - startTime}ms)`);
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId query parameter is required'
      });
    }

    console.log(`[Google Merchant OAuth] Checking OAuth account for tenant: ${tenantId}`);
    const dbQueryStart = Date.now();

    // Check for OAuth account linked to this tenant
    const accountRecord = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      include: {
        google_oauth_tokens_list: {
          where: { provider: 'gmc' },
          take: 1,
          select: {
            id: true,
            expires_at: true,
            scopes: true,
          }
        }
      }
    });

    const dbQueryTime = Date.now() - dbQueryStart;
    console.log(`[Google Merchant OAuth] Database query completed in ${dbQueryTime}ms`);

    const processingStart = Date.now();

    const tokenRecord = accountRecord?.google_oauth_tokens_list[0] ?? null;
    const isConnected = !!tokenRecord;
    const isExpired = tokenRecord?.expires_at 
      ? new Date(tokenRecord.expires_at) < new Date() 
      : false;

    const processingTime = Date.now() - processingStart;
    console.log(`[Google Merchant OAuth] Data processing completed in ${processingTime}ms`);

    const totalTime = Date.now() - startTime;
    console.log(`[Google Merchant OAuth] Status check completed in ${totalTime}ms - DB: ${dbQueryTime}ms, Processing: ${processingTime}ms`);

    res.json({
      success: true,
      data: {
        isConnected,
        isExpired,
        hasTokens: !!tokenRecord,
        email: accountRecord?.email || null,
        displayName: accountRecord?.display_name || null,
        scopes: tokenRecord?.scopes || null,
        tokenExpiry: tokenRecord?.expires_at || null,
        message: isConnected 
          ? (isExpired ? 'Connected but token expired - will auto-refresh' : 'Connected to Google Merchant Center')
          : 'Not connected to Google Merchant Center'
      }
    });
  } catch (error) {
    const errorTime = Date.now() - startTime;
    logger.error(`[Google Merchant OAuth] Error checking status after ${errorTime}ms:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'status_check_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Initiate Google Merchant Center OAuth flow
 * GET /google/oauth/authorize
 */
router.get('/google/oauth/authorize', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.query;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId query parameter is required'
      });
    }

    // Verify tenant exists
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId }
    });

    if (!tenant) {
      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Store not found'
      });
    }

    // Generate authorization URL
    const authUrl = getAuthorizationUrl(tenantId);
    
    console.log(`[Google Merchant OAuth] Returning OAuth URL for tenant ${tenantId}`);
    
    // Return URL as JSON — frontend navigates browser to it
    return res.json({
      success: true,
      data: { url: authUrl }
    });
  } catch (error) {
    logger.error('[Google Merchant OAuth] Error initiating OAuth:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'oauth_init_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * OAuth callback handler
 * GET /google/oauth/callback
 */
router.get('/google/oauth/callback', async (req, res) => {
  try {
    const { code, state, error: oauthError } = req.query;

    // Handle OAuth errors
    if (oauthError) {
      logger.error('[Google Merchant OAuth] OAuth error:', undefined, { error: { name: (oauthError as any)?.name || 'Error', message: (oauthError as any)?.message || String(oauthError), stack: (oauthError as any)?.stack } });
      return res.redirect(`${WEB_URL}/settings/integrations/google?error=${oauthError}`);
    }

    if (!code || typeof code !== 'string') {
      return res.redirect(`${WEB_URL}/settings/integrations/google?error=missing_code`);
    }

    if (!state || typeof state !== 'string') {
      return res.redirect(`${WEB_URL}/settings/integrations/google?error=missing_state`);
    }

    // Decode and validate state
    const decodedState = decodeState(state);
    if (!decodedState) {
      return res.redirect(`${WEB_URL}/settings/integrations/google?error=invalid_state`);
    }

    const { tenantId } = decodedState;

    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code);
    if (!tokens) {
      return res.redirect(`${WEB_URL}/t/${tenantId}/settings/integrations/google?error=token_exchange_failed`);
    }

    // Get user info to get Google account ID and email
    const userInfo = await getUserInfo(tokens.access_token);
    if (!userInfo) {
      return res.redirect(`${WEB_URL}/t/${tenantId}/settings/integrations/google?error=userinfo_failed`);
    }

    // Tokens are encrypted inside the token store
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
    const scopes = tokens.scope.split(' ');
    const now = new Date();

    // Attach to the tenant's existing OAuth account row when one exists — the
    // GBP callback creates a placeholder row (google_account_id='gbp_oauth'), and
    // upserting on (tenant_id, google_account_id) would create a sibling row that
    // orphans the 'gmc' token from every findFirst({ tenant_id }) lookup
    // (setup-status, /merchants, sync paths all read the first row).
    const existingAccount = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
    });

    const accountId = generateQuickStart('goa'); // google_oauth_account

    console.log(`[Google Merchant OAuth] ${existingAccount ? 'Reusing' : 'Creating'} Google OAuth account for tenant ${tenantId}: ${existingAccount ? existingAccount.id : accountId}`);

    const account = existingAccount
      ? await prisma.google_oauth_accounts_list.update({
          where: { id: existingAccount.id },
          data: {
            google_account_id: userInfo.id,
            email: userInfo.email,
            display_name: userInfo.name || null,
            profile_picture_url: userInfo.picture || null,
            scopes,
            updated_at: now,
          }
        })
      : await prisma.google_oauth_accounts_list.create({
          data: {
            id: accountId,
            tenant_id: tenantId,
            google_account_id: userInfo.id,
            email: userInfo.email,
            display_name: userInfo.name || null,
            profile_picture_url: userInfo.picture || null,
            scopes,
            updated_at: now,
          }
        });

    // Create or update token record — Merchant Center client, its own row
    await upsertGoogleToken(account.id, 'gmc', {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: expiresAt,
      scopes,
    });

    console.log(`[Google Merchant OAuth] Successfully stored 'gmc' token on account ${account.id} for tenant ${tenantId}, email: ${userInfo.email}`);

    // Redirect back to integrations page with success
    res.redirect(`${WEB_URL}/t/${tenantId}/settings/integrations/google?success=connected`);
  } catch (error) {
    logger.error('[Google Merchant OAuth] Callback error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.redirect(`${WEB_URL}/settings/integrations/google?error=callback_failed`);
  }
});

/**
 * Disconnect Google Merchant Center
 * POST /google/oauth/disconnect
 */
router.post('/google/oauth/disconnect', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    // Remove the Merchant Center authorization only — the Business Profile
    // authorization lives in its own token row and stays connected.
    const account = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      select: { id: true },
    });

    if (account) {
      await prisma.google_merchant_links_list.deleteMany({ where: { account_id: account.id } });
    }

    await deleteGoogleToken(tenantId, 'gmc');

    console.log(`[Google Merchant OAuth] Disconnected tenant ${tenantId}`);

    res.json({
      success: true,
      message: 'Successfully disconnected from Google Merchant Center'
    });
  } catch (error) {
    logger.error('[Google Merchant OAuth] Disconnect error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'disconnect_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * List available Merchant Center accounts
 * GET /google/oauth/merchants
 */
router.get('/google/oauth/merchants', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.query;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId query parameter is required'
      });
    }

    // Get OAuth account for this tenant
    const account = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      select: { id: true, email: true }
    });

    if (!account) {
      return res.status(404).json({
        success: false,
        error: 'no_oauth_account',
        message: 'No Google account connected. Please connect your Google account first.'
      });
    }

    // A usable Merchant Center token is a precondition for listing accounts.
    // Without this the dead-token case surfaced as a 500 with an opaque message,
    // and the picker fell back to "no accounts found" — wrong guidance.
    const tokenState = await resolveGoogleTokenState('gmc', { accountId: account.id });
    if (!tokenState.token) {
      const reconnectRequired = tokenState.failure === 'refresh_failed';
      return res.status(409).json({
        success: false,
        error: reconnectRequired ? 'gmc_reconnect_required' : 'gmc_not_connected',
        message: reconnectRequired
          ? 'Your Google authorization has expired. Reconnect your Google account, then try again.'
          : 'Connect your Google account before linking a Merchant Center account.'
      });
    }

    // List merchant accounts using the GMC API
    const merchants = await listMerchantAccounts(account.id);

    console.log(`[Google Merchant OAuth] Found ${merchants.length} merchant accounts for tenant ${tenantId}`);

    res.json({
      success: true,
      data: {
        merchants: merchants.map((m: any) => ({
          id: String(m.accountId || m.merchantId || '').replace('accounts/', ''),
          name: m.accountName || m.name || 'Unnamed Account',
          displayName: m.accountName || m.name || 'Unnamed Account',
        })),
        email: account.email
      }
    });
  } catch (error) {
    logger.error('[Google Merchant OAuth] Error listing merchants:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'list_merchants_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Link a Merchant Center account to this tenant
 * POST /google/oauth/link-merchant
 */
router.post('/google/oauth/link-merchant', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, merchantId, merchantName } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    if (!merchantId || typeof merchantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_merchantId',
        message: 'merchantId is required'
      });
    }

    // Get OAuth account for this tenant
    const account = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      select: { id: true }
    });

    if (!account) {
      return res.status(404).json({
        success: false,
        error: 'no_oauth_account',
        message: 'No Google account connected'
      });
    }

    // Check if link already exists
    const existingLink = await prisma.google_merchant_links_list.findFirst({
      where: {
        account_id: account.id,
        merchant_id: merchantId
      }
    });

    const now = new Date();

    // Ensure only one active merchant link per tenant
    await prisma.google_merchant_links_list.updateMany({
      where: {
        is_active: true,
        google_oauth_accounts_list: { tenant_id: tenantId },
      },
      data: {
        is_active: false,
        updated_at: now,
      },
    });

    if (existingLink) {
      // Update existing link
      await prisma.google_merchant_links_list.update({
        where: { id: existingLink.id },
        data: {
          merchant_name: merchantName || 'Merchant Account',
          is_active: true,
          updated_at: now,
        }
      });
    } else {
      // Create new link
      const linkId = generateQuickStart('gml'); // google_merchant_link
      await prisma.google_merchant_links_list.create({
        data: {
          id: linkId,
          account_id: account.id,
          merchant_id: merchantId,
          merchant_name: merchantName || 'Merchant Account',
          is_active: true,
          updated_at: now,
        }
      });
    }

    console.log(`[Google Merchant OAuth] Linked merchant ${merchantId} to tenant ${tenantId}`);

    res.json({
      success: true,
      message: 'Merchant Center account linked successfully',
      data: {
        merchantId,
        merchantName: merchantName || 'Merchant Account'
      }
    });
  } catch (error) {
    logger.error('[Google Merchant OAuth] Error linking merchant:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'link_merchant_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// ============================================================================
// PRODUCT SYNC ENDPOINTS
// ============================================================================

/**
 * Get GMC product sync status
 * GET /google/merchant/sync-status
 */
router.get('/google/merchant/sync-status', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.query;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId query parameter is required'
      });
    }

    const { getGMCSyncStatus } = await import('../services/GMCProductSync');
    const status = await getGMCSyncStatus(tenantId);

    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    logger.error('[GMC Sync Status] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'get_status_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Update GMC sync settings (pickup-only intent, etc.)
 * PATCH /google/merchant/settings
 */
router.patch('/google/merchant/settings', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, pickupOnly, pickupMethod, pickupSla, fulfillmentMode } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    const allowedFulfillmentModes = new Set(['standard', 'shipping_and_pickup', 'pickup_only']);
    if (fulfillmentMode && typeof fulfillmentMode === 'string' && !allowedFulfillmentModes.has(fulfillmentMode)) {
      return res.status(400).json({
        success: false,
        error: 'invalid_fulfillment_mode',
        message: 'fulfillmentMode must be one of: standard, shipping_and_pickup, pickup_only'
      });
    }

    // Validate pickup values if provided
    const allowedPickupMethods = new Set(['buy', 'reserve', 'ship to store', 'not supported']);
    const allowedPickupSlas = new Set(['same day', 'next day', '2-day', '3-day', '4-day', '5-day', '6-day', '7-day', 'multi-week']);

    if (pickupMethod && typeof pickupMethod === 'string' && !allowedPickupMethods.has(pickupMethod)) {
      return res.status(400).json({
        success: false,
        error: 'invalid_pickup_method',
        message: 'pickupMethod must be one of: buy, reserve, ship to store, not supported'
      });
    }

    if (pickupSla && typeof pickupSla === 'string' && !allowedPickupSlas.has(pickupSla)) {
      return res.status(400).json({
        success: false,
        error: 'invalid_pickup_sla',
        message: 'pickupSla must be one of: same day, next day, 2-day, 3-day, 4-day, 5-day, 6-day, 7-day, multi-week'
      });
    }

    // Determine next mode (support legacy pickupOnly)
    let nextMode: string | undefined;
    if (typeof fulfillmentMode === 'string') {
      nextMode = fulfillmentMode;
    } else if (typeof pickupOnly === 'boolean') {
      nextMode = pickupOnly ? 'pickup_only' : 'standard';
    }

    // Keep legacy pickup_only boolean aligned with the pickup_only mode only
    const nextPickupOnly = nextMode ? (nextMode === 'pickup_only') : (typeof pickupOnly === 'boolean' ? pickupOnly : undefined);

    // Find the tenant's OAuth account + active merchant link
    const account = await prisma.google_oauth_accounts_list.findFirst({
      where: { tenant_id: tenantId },
      select: {
        id: true,
        google_merchant_links_list: {
          where: { is_active: true },
          take: 1,
          select: { id: true }
        }
      }
    });

    const linkId = account?.google_merchant_links_list?.[0]?.id;
    if (!linkId) {
      return res.status(404).json({
        success: false,
        error: 'no_merchant_link',
        message: 'No active Merchant Center link found for this store'
      });
    }

    await prisma.google_merchant_links_list.update({
      where: { id: linkId },
      data: {
        fulfillment_mode: nextMode,
        pickup_only: typeof nextPickupOnly === 'boolean' ? nextPickupOnly : undefined,
        pickup_method: typeof pickupMethod === 'string' ? pickupMethod : undefined,
        pickup_sla: typeof pickupSla === 'string' ? pickupSla : undefined,
        updated_at: new Date(),
      }
    });

    const { getGMCSyncStatus } = await import('../services/GMCProductSync');
    const status = await getGMCSyncStatus(tenantId);

    return res.json({
      success: true,
      message: 'GMC settings updated',
      data: status,
    });
  } catch (error) {
    logger.error('[GMC Settings] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({
      success: false,
      error: 'update_settings_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Sync all products to Google Merchant Center
 * POST /google/merchant/sync
 */
router.post('/google/merchant/sync', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, itemIds } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    const { getGMCSyncStatus } = await import('../services/GMCProductSync');
    const { batchSyncToMerchant: batchSyncProducts } = await import('../services/MerchantProductSync');

    // Check if tenant's tier allows GMC sync
    const gate = await evaluateGMCSyncGate(tenantId);
    if (!gate.allowed) {
      const { status, ...body } = gmcSyncGateError(gate.reason, tenantId);
      return res.status(status).json({ success: false, ...body });
    }

    // Check if tenant can sync
    const status = await getGMCSyncStatus(tenantId);
    if (!status.hasGMCConnection) {
      return res.status(400).json({
        success: false,
        error: 'not_connected',
        message: 'Google Merchant Center not connected. Please connect first.'
      });
    }

    if (!status.hasMerchantLink) {
      return res.status(400).json({
        success: false,
        error: 'no_merchant_link',
        message: 'No Merchant Center account linked. Please link an account first.'
      });
    }

    // Perform batch sync
    const result = await batchSyncProducts(tenantId, itemIds);

    console.log(`[GMC Sync] Sync completed for tenant ${tenantId}:`, {
      total: result.total,
      synced: result.synced,
      failed: result.failed,
    });

    res.json({
      success: result.success,
      message: result.success 
        ? `Successfully synced ${result.synced} products to Google Merchant Center`
        : `Sync completed with ${result.failed} failures`,
      data: result
    });
  } catch (error) {
    logger.error('[GMC Sync] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'sync_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Sync a single product to Google Merchant Center
 * POST /google/merchant/sync/:itemId
 */
router.post('/google/merchant/sync/:itemId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { itemId } = req.params;
    const { tenantId } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    // Check if tenant's tier allows GMC sync
    const gate = await evaluateGMCSyncGate(tenantId);
    if (!gate.allowed) {
      const { status, ...body } = gmcSyncGateError(gate.reason, tenantId);
      return res.status(status).json({ success: false, ...body });
    }

    const { syncProductToMerchant: syncProduct } = await import('../services/MerchantProductSync');
    const result = await syncProduct(tenantId, itemId);

    res.json({
      success: result.success,
      message: result.success 
        ? `Successfully synced product to Google Merchant Center`
        : `Failed to sync product: ${result.error}`,
      data: result
    });
  } catch (error) {
    logger.error('[GMC Sync Product] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'sync_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Update inventory/stock for a product
 * PATCH /google/merchant/inventory/:itemId
 */
router.patch('/google/merchant/inventory/:itemId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { itemId } = req.params;
    const { tenantId, quantity } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    if (typeof quantity !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'missing_quantity',
        message: 'quantity is required and must be a number'
      });
    }

    const { syncProductToMerchant: updateInventory } = await import('../services/MerchantProductSync');
    const result = await updateInventory(tenantId, itemId);

    res.json({
      success: result.success,
      message: result.success 
        ? `Successfully updated inventory on Google Merchant Center`
        : `Failed to update inventory: ${result.error}`,
      data: result
    });
  } catch (error) {
    logger.error('[GMC Update Inventory] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'update_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Update price for a product
 * PATCH /google/merchant/price/:itemId
 */
router.patch('/google/merchant/price/:itemId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { itemId } = req.params;
    const { tenantId, priceCents, currency } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    if (typeof priceCents !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'missing_price',
        message: 'priceCents is required and must be a number'
      });
    }

    const { syncProductToMerchant: updatePrice } = await import('../services/MerchantProductSync');
    const result = await updatePrice(tenantId, itemId);

    res.json({
      success: result.success,
      message: result.success 
        ? `Successfully updated price on Google Merchant Center`
        : `Failed to update price: ${result.error}`,
      data: result
    });
  } catch (error) {
    logger.error('[GMC Update Price] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'update_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Delete a product from Google Merchant Center
 * DELETE /google/merchant/product/:itemId
 */
router.delete('/google/merchant/product/:itemId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { itemId } = req.params;
    const { tenantId } = req.body;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    const { deleteFromMerchant: deleteProduct } = await import('../services/MerchantProductSync');
    const result = await deleteProduct(tenantId, itemId);

    res.json({
      success: result.success,
      message: result.success 
        ? `Successfully deleted product from Google Merchant Center`
        : `Failed to delete product: ${result.error}`,
      data: result
    });
  } catch (error) {
    logger.error('[GMC Delete Product] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'delete_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get GMC validation report for all products
 * GET /google/merchant/validation-report
 */
router.get('/google/merchant/validation-report', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.query;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId is required'
      });
    }

    const { validateProductsForGMC } = await import('../services/GMCValidationService');

    // Fetch all syncable inventory items for the tenant — *_DEMO items
    // (any POS provider's test-drive data) are never GMC-eligible.
    const items = await prisma.inventory_items.findMany({
      where: {
        tenant_id: tenantId,
        item_status: { not: 'trashed' },
        product_type: { in: ['physical', 'hybrid'] },
        visibility: 'public',
        source: { notIn: ['CLOVER_DEMO'] },
      },
      take: 1000,
    });

    // Resolve Google category IDs from platform_categories
    const platformCats = await prisma.platform_categories.findMany({
      where: { is_active: true },
      select: { name: true, google_category_id: true },
    });
    const googleCatByPlatformName = new Map<string, string>();
    for (const pc of platformCats) {
      if (pc.google_category_id) {
        googleCatByPlatformName.set(pc.name.toLowerCase(), pc.google_category_id);
      }
    }
    for (const item of items) {
      const catPath = (item as any).category_path as string[] | undefined;
      if (catPath && catPath.length > 0) {
        for (let i = catPath.length - 1; i >= 0; i--) {
          const gcid = googleCatByPlatformName.get(catPath[i].toLowerCase());
          if (gcid) {
            (item as any).google_product_category_id = gcid;
            break;
          }
        }
      }
    }

    const report = validateProductsForGMC(items);
    report.tenantId = tenantId;

    res.json({
      success: true,
      data: report,
    });
  } catch (error) {
    logger.error('[GMC Validation Report] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'validation_report_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get per-product GMC sync status
 * GET /google/merchant/product-sync-status
 */
router.get('/google/merchant/product-sync-status', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.query;
    const statusFilter = (req.query.status as string) || 'all';
    const search = (req.query.search as string) || '';
    const limit = Math.min(parseInt(req.query.limit as string) || 100, 200);
    const offset = parseInt(req.query.offset as string) || 0;

    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'missing_tenantId',
        message: 'tenantId query parameter is required'
      });
    }

    const { prisma } = await import('../prisma');

    const where: any = { tenant_id: tenantId };

    if (statusFilter !== 'all' && ['pending', 'success', 'error'].includes(statusFilter)) {
      where.sync_status = statusFilter;
    }

    // Eligibility filter (spec §6.5): selectable = unified feed filter.
    // *_DEMO items (any POS provider) never reach Google — a test drive, not
    // a feed.
    if (req.query.selectable === 'true') {
      where.item_status = 'active';
      where.visibility = 'public';
      where.product_type = { in: ['physical', 'hybrid'] };
      where.google_online_excluded = { not: true };
      where.source = { notIn: ['CLOVER_DEMO'] };
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.inventory_items.findMany({
        where,
        select: {
          id: true,
          title: true,
          sku: true,
          sync_status: true,
          synced_at: true,
          visibility: true,
          price: true,
          product_type: true,
          metadata: true,
          item_status: true,
          swis_listed: true,
          google_online_excluded: true,
        },
        orderBy: { title: 'asc' },
        skip: offset,
        take: limit,
      }),
      prisma.inventory_items.count({ where }),
    ]);

    // Per-destination state rows (spec §6.5) for these items
    const stateRows = items.length
      ? await prisma.gmc_item_sync_state.findMany({
          where: { inventory_item_id: { in: items.map(i => i.id) } },
          select: { inventory_item_id: true, destination: true, status: true, last_error: true },
        })
      : [];
    const stateByItem = new Map<string, Record<string, { status: string; last_error: string | null }>>();
    for (const row of stateRows) {
      const entry = stateByItem.get(row.inventory_item_id) || {};
      entry[row.destination] = { status: row.status, last_error: row.last_error };
      stateByItem.set(row.inventory_item_id, entry);
    }

    const products = items.map((item) => {
      const meta = item.metadata as any;
      const feedEligible =
        item.item_status === 'active' &&
        item.visibility === 'public' &&
        ['physical', 'hybrid'].includes(item.product_type) &&
        !item.google_online_excluded;
      const dest = stateByItem.get(item.id) || {};
      return {
        id: item.id,
        title: item.title,
        sku: item.sku || null,
        syncStatus: item.sync_status || 'pending',
        syncedAt: item.synced_at?.toISOString() || null,
        visibility: item.visibility || 'public',
        price: item.price ? Number(item.price) : null,
        productType: item.product_type || null,
        syncError: meta?.gmc_sync_error || null,
        gmcItemId: meta?.gmc_item_id || null,
        itemStatus: item.item_status,
        swisListed: item.swis_listed,
        googleOnlineExcluded: item.google_online_excluded,
        feedEligible,
        destinations: {
          online: dest.online?.status || null,
          onlineError: dest.online?.last_error || null,
          local: dest.local?.status || null,
          localError: dest.local?.last_error || null,
        },
      };
    });

    res.json({
      success: true,
      data: {
        products,
        total,
        limit,
        offset,
      },
    });
  } catch (error) {
    logger.error('[GMC Product Sync Status] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'product_sync_status_failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * SWIS readiness — ordered prerequisite chain for the local surface (spec §6.2)
 * GET /google/merchant/swis-readiness?tenantId=
 */
router.get('/google/merchant/swis-readiness', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const tenantId = (req.query.tenantId || req.query.tenant_id) as string;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'missing_tenantId', message: 'tenantId is required' });
    }
    const { evaluateSwisReadiness } = await import('../lib/google/swis-readiness');
    const readiness = await evaluateSwisReadiness(tenantId);
    res.json({ success: true, data: readiness });
  } catch (error) {
    logger.error('[SWIS Readiness] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'readiness_failed' });
  }
});

/**
 * Surface-policy readout (spec §3.1) — tenant-facing per-surface eligibility
 * state for the GMC connect screen and product-surfaces UI.
 * GET /google/merchant/surface-policy-readout?tenantId=
 */
router.get('/google/merchant/surface-policy-readout', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const tenantId = (req.query.tenantId || req.query.tenant_id) as string;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'missing_tenantId', message: 'tenantId is required' });
    }
    const { surfacePolicyService } = await import('../services/SurfacePolicyService');
    const readout = await surfacePolicyService.resolveReadout(tenantId);
    res.json({ success: true, data: readout });
  } catch (error) {
    logger.error('[SurfacePolicyReadout] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'readout_failed' });
  }
});

/**
 * Checklist confirmations — the console-only steps a merchant reports back
 * (spec §7.1). All fields optional; only provided keys are written.
 * PATCH /google/merchant/swis-setup { tenantId, gbpAccountUrl?, freeListingsEnabled?, storeCode?, swisEnabled? }
 */
router.patch('/google/merchant/swis-setup', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, gbpAccountUrl, freeListingsEnabled, storeCode, swisEnabled } = req.body || {};
    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({ success: false, error: 'missing_tenantId', message: 'tenantId is required' });
    }

    const link = await prisma.google_merchant_links_list.findFirst({
      where: { is_active: true, google_oauth_accounts_list: { tenant_id: tenantId } },
      select: { id: true },
    });
    if (!link) {
      return res.status(404).json({ success: false, error: 'no_merchant_link', message: 'No active merchant link' });
    }

    const data: Record<string, unknown> = { updated_at: new Date() };
    if (gbpAccountUrl !== undefined) data.gbp_account_url = gbpAccountUrl;
    if (freeListingsEnabled !== undefined) data.free_listings_enabled = !!freeListingsEnabled;
    if (storeCode !== undefined) data.store_code = storeCode || null;
    if (swisEnabled !== undefined) data.swis_enabled = !!swisEnabled;

    await prisma.google_merchant_links_list.update({ where: { id: link.id }, data });

    const { evaluateSwisReadiness } = await import('../lib/google/swis-readiness');
    res.json({ success: true, data: await evaluateSwisReadiness(tenantId) });
  } catch (error) {
    logger.error('[SWIS Setup] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'swis_setup_failed' });
  }
});

/**
 * Per-product state management (spec §7.3): surface flags + item status flip.
 * Writes the flag, then runs the matching sync/delete path:
 *   - swis_listed true            → local inventory upsert (if ready)
 *   - swis_listed false           → localInventories delete
 *   - google_online_excluded true → deleteFromMerchant (eligibility-loss path)
 *   - item_status→non-active      → deleteFromMerchant (same path)
 * First swis_listed selection auto-flips link.swis_enabled (spec §7.3).
 * PATCH /google/merchant/product-surfaces/:itemId { tenantId, swisListed?, googleOnlineExcluded?, itemStatus? }
 */
router.patch('/google/merchant/product-surfaces/:itemId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { itemId } = req.params;
    const { tenantId, swisListed, googleOnlineExcluded, itemStatus } = req.body || {};
    if (!tenantId || typeof tenantId !== 'string') {
      return res.status(400).json({ success: false, error: 'missing_tenantId', message: 'tenantId is required' });
    }

    const item = await prisma.inventory_items.findFirst({
      where: { id: itemId, tenant_id: tenantId },
      select: { id: true, item_status: true },
    });
    if (!item) {
      return res.status(404).json({ success: false, error: 'item_not_found', message: 'Item not found for this store' });
    }

    // §2.1/§2.4 surface-policy gates — SWIS is a Google commerce surface.
    // Tenant-level veto outranks the per-item flag; both reject the select
    // before any sync traffic can be scheduled. (policy_flags /
    // surface_policy are raw-migration columns — not in schema.prisma.)
    if (swisListed === true) {
      const policyCheck = await prisma.$queryRaw<{
        item_flagged: boolean; tenant_regulated: boolean;
      }[]>`
        SELECT
          EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(COALESCE(i.policy_flags, '[]'::jsonb)) f
            JOIN surface_policies sp ON sp.id = f.value
            WHERE sp.enforcement = 'enforce' AND sp.active AND 'google' = ANY(sp.channels)
          ) AS item_flagged,
          COALESCE((t.surface_policy->>'regulated')::boolean, false) AS tenant_regulated
        FROM inventory_items i
        JOIN tenants t ON t.id = i.tenant_id
        WHERE i.id = ${itemId}
      `;
      const check = policyCheck[0];
      if (check?.tenant_regulated) {
        return res.status(409).json({
          success: false,
          error: 'policy_regulated_catalog',
          message:
            'Your catalog category is restricted on Google commerce surfaces. ' +
            'Your Business Profile stays live — products can still be reserved for in-store pickup.',
        });
      }
      if (check?.item_flagged) {
        return res.status(422).json({
          success: false,
          error: 'policy_regulated_item',
          message: 'This item is restricted on Google commerce surfaces by surface policy and cannot be listed.',
        });
      }
    }

    const updates: Record<string, unknown> = { updated_at: new Date() };
    if (swisListed !== undefined) updates.swis_listed = !!swisListed;
    if (googleOnlineExcluded !== undefined) updates.google_online_excluded = !!googleOnlineExcluded;
    if (itemStatus !== undefined && ['active', 'inactive'].includes(itemStatus)) updates.item_status = itemStatus;
    if (Object.keys(updates).length > 1) {
      await prisma.inventory_items.update({ where: { id: itemId }, data: updates });
    }

    // First selection auto-enables SWIS on the link (deny-by-default still
    // holds per product — this only unlocks the account-level gate).
    if (swisListed === true) {
      await prisma.google_merchant_links_list.updateMany({
        where: { swis_enabled: false, is_active: true, google_oauth_accounts_list: { tenant_id: tenantId } },
        data: { swis_enabled: true, updated_at: new Date() },
      });
    }

    const results: Record<string, unknown> = {};

    if (swisListed === true) {
      const { evaluateSwisReadiness } = await import('../lib/google/swis-readiness');
      const readiness = await evaluateSwisReadiness(tenantId);
      if (readiness.state === 'ready' && readiness.storeCode) {
        const { upsertLocalInventoryForItem } = await import('../services/MerchantProductSync');
        results.local = await upsertLocalInventoryForItem(tenantId, itemId, readiness.storeCode);
      } else {
        results.local = { success: false, error: `not_ready:${readiness.state}` };
      }
    } else if (swisListed === false) {
      const link = await prisma.google_merchant_links_list.findFirst({
        where: { is_active: true, google_oauth_accounts_list: { tenant_id: tenantId } },
        select: { store_code: true },
      });
      if (link?.store_code) {
        const { deleteLocalInventoryForItem } = await import('../services/MerchantProductSync');
        results.localRemoved = await deleteLocalInventoryForItem(tenantId, itemId, link.store_code);
      }
    }

    // Eligibility-loss removals — online delete (parent + variants + local)
    if (googleOnlineExcluded === true || (itemStatus !== undefined && itemStatus !== 'active')) {
      const { deleteFromMerchant } = await import('../services/MerchantProductSync');
      results.onlineRemoved = await deleteFromMerchant(tenantId, itemId);
      if (googleOnlineExcluded !== true && updates.item_status) {
        // inactive flip also drops local inventory
        const link = await prisma.google_merchant_links_list.findFirst({
          where: { is_active: true, google_oauth_accounts_list: { tenant_id: tenantId } },
          select: { store_code: true },
        });
        if (link?.store_code) {
          const { deleteLocalInventoryForItem } = await import('../services/MerchantProductSync');
          results.localRemoved = await deleteLocalInventoryForItem(tenantId, itemId, link.store_code);
        }
      }
    }

    // Re-inclusion / reactivation re-feeds via the normal path
    if (googleOnlineExcluded === false || itemStatus === 'active') {
      const { syncProductToMerchant } = await import('../services/MerchantProductSync');
      results.online = await syncProductToMerchant(tenantId, itemId);
    }

    res.json({ success: true, data: results });
  } catch (error) {
    logger.error('[Product Surfaces] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'product_surfaces_failed' });
  }
});

export default router;
