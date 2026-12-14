/**
 * Tenant Profile API Routes
 * Integrates TenantProfileService with Express API
 */

import { Router } from 'express';
import TenantProfileService from '../services/TenantProfileService';
import { prisma } from '../prisma';
import { logger } from '../logger';

const router = Router();

// Get singleton instance
const tenantService = TenantProfileService.getInstance();

/**
 * Get tenant profile
 * GET /api/tenant/:tenantId/profile
 */
router.get('/:tenantId/profile', async (req, res) => {
  try {
    const { tenantId } = req.params;

    // Check if user has permission to access this tenant
    if (req.user?.tenantIds && !req.user.tenantIds.includes(tenantId)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: insufficient permissions for this store'
      });
    }

    const profile = await tenantService.getTenantProfile(tenantId);

    // Check directory publication and featured products status
    const [directoryResult, featuredProductsResult] = await Promise.all([
      prisma.$queryRaw`
        SELECT is_published FROM "directory_settings_list" WHERE tenant_id = ${tenantId}
      `,
      prisma.$queryRaw`
        SELECT 1 FROM featured_products
        WHERE tenant_id = ${tenantId} AND is_active = true
        LIMIT 1
      `
    ]);

    const hasPublishedDirectory = directoryResult && (directoryResult as any[])?.[0]?.is_published === true;
    const hasFeaturedProducts = (featuredProductsResult as any[])?.length > 0;

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: 'Store profile not found'
      });
    }

    res.json({
      success: true,
      data: {
        profile,
        hasPublishedDirectory,
        hasFeaturedProducts,
        timestamp: new Date().toISOString()
      },
      message: 'Store profile retrieved successfully'
    });
  } catch (error) {
    logger.error('Tenant profile retrieval failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve store profile',
      error: (error as Error).message
    });
  }
});

/**
 * Get tenant analytics
 * GET /api/tenant/:tenantId/analytics
 */
router.get('/:tenantId/analytics', async (req, res) => {
  try {
    const { tenantId } = req.params;
    
    // Check if user has permission to access this tenant
    if (req.user?.tenantIds && !req.user.tenantIds.includes(tenantId)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: insufficient permissions for this store'
      });
    }
    
    const analytics = await tenantService.getTenantAnalytics(tenantId);
    
    res.json({
      success: true,
      data: {
        analytics,
        timestamp: new Date().toISOString()
      },
      message: 'Store analytics retrieved successfully'
    });
  } catch (error) {
    logger.error('Tenant analytics retrieval failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve store analytics',
      error: (error as Error).message
    });
  }
});

/**
 * Record tenant activity
 * POST /api/tenant/:tenantId/activity
 */
router.post('/:tenantId/activity', async (req, res) => {
  try {
    const { tenantId } = req.params;
    const { type, description, metadata } = req.body;
    
    // Check if user has permission to access this tenant
    if (req.user?.tenantIds && !req.user.tenantIds.includes(tenantId)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: insufficient permissions for this store'
      });
    }
    
    const activity = await tenantService.recordTenantActivity(tenantId, {
      type,
      description,
      metadata: {
        ...metadata,
        userId: req.user?.id,
        timestamp: new Date().toISOString()
      }
    });
    
    res.status(201).json({
      success: true,
      data: {
        activity,
        timestamp: new Date().toISOString()
      },
      message: 'Store activity recorded successfully'
    });
  } catch (error) {
    logger.error('Tenant activity recording failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      message: 'Failed to record store activity',
      error: (error as Error).message
    });
  }
});

/**
 * Get tenant statistics
 * GET /api/tenant/:tenantId/stats
 */
router.get('/:tenantId/stats', async (req, res) => {
  try {
    const { tenantId } = req.params;
    
    // Check if user has permission to access this tenant
    if (req.user?.tenantIds && !req.user.tenantIds.includes(tenantId)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: insufficient permissions for this store'
      });
    }
    
    const stats = await tenantService.getTenantProfileStats(tenantId);
    
    res.json({
      success: true,
      data: {
        stats,
        timestamp: new Date().toISOString()
      },
      message: 'Store statistics retrieved successfully'
    });
  } catch (error) {
    logger.error('Tenant statistics retrieval failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve store statistics',
      error: (error as Error).message
    });
  }
});

/**
 * Update tenant profile
 * PUT /api/tenant/:tenantId/profile
 */
router.put('/:tenantId/profile', async (req, res) => {
  try {
    const { tenantId } = req.params;
    const updates = req.body;
    
    // Check if user has permission to access this tenant
    if (req.user?.tenantIds && !req.user.tenantIds.includes(tenantId)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: insufficient permissions for this store'
      });
    }
    
    const updatedProfile = await tenantService.updateTenantProfile(tenantId, updates);
    
    res.json({
      success: true,
      data: {
        profile: updatedProfile,
        timestamp: new Date().toISOString()
      },
      message: 'Store profile updated successfully'
    });
  } catch (error) {
    logger.error('Tenant profile update failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      message: 'Failed to update store profile',
      error: (error as Error).message
    });
  }
});

/**
 * Get tenant profile statistics
 * GET /api/tenant/:tenantId/stats
 */
router.get('/:tenantId/stats', async (req, res) => {
  try {
    const { tenantId } = req.params;
    
    // Check if user has permission to access this tenant
    if (req.user?.tenantIds && !req.user.tenantIds.includes(tenantId)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: insufficient permissions for this store'
      });
    }
    
    const stats = await tenantService.getTenantProfileStats(tenantId);
    
    res.json({
      success: true,
      data: {
        stats,
        timestamp: new Date().toISOString()
      },
      message: 'Store profile statistics retrieved successfully'
    });
  } catch (error) {
    logger.error('Tenant profile statistics retrieval failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve store profile statistics',
      error: (error as Error).message
    });
  }
});

export default router;
