"use client";

import { useState, useEffect } from 'react';
import TenantSettingsSingleton from '@/lib/singletons/TenantSettingsSingleton';
import TenantSKUPrefix from './TenantSKUPrefix';
import { Button, Badge } from '@/components/ui';
import { useTenantTier } from '@/hooks/dashboard/useTenantTier';
import { googleIntegrationService } from '@/services/GoogleIntegrationService';
import { clientLogger } from '@/lib/client-logger';

interface StoreInventoryHeaderProps {
  stats: {
    total: number;
    active: number;
    inactive: number;
    syncing: number;
    public: number;
    private: number;
    lowStock: number;
  };
  onCreateClick: () => void;
  onBulkUploadClick: () => void;
  tenantId: string;
  isProductEnabled?: boolean;
}

interface TenantInfo {
  name: string;
  logo?: string;
  subdomain?: string;
}

/**
 * Enhanced header component for items page with store branding
 * Displays store name, logo, and inventory stats
 */
export default function StoreInventoryHeader({
  stats,
  onCreateClick,
  onBulkUploadClick,
  tenantId,
  isProductEnabled = true,
}: StoreInventoryHeaderProps) {
  const [tenantInfo, setTenantInfo] = useState<TenantInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Check tier AND role access for features
  const { canAccess, getFeatureBadgeWithPermission } = useTenantTier(tenantId);
  const hasStorefront = canAccess('storefront', 'canView');
  const storefrontBadge = getFeatureBadgeWithPermission('storefront', 'canView', 'view storefront');

  // Fetch tenant information for branding using TenantSettingsSingleton (15-min cache)
  useEffect(() => {
    const fetchTenantInfo = async () => {
      try {
        const singleton = TenantSettingsSingleton.getInstance(tenantId);

        // Fetch both info and profile via singleton (cached)
        const { info, profile } = await singleton.fetchAllSettings();

        if (info) {
          setTenantInfo({
            name: info.name,
            logo: profile?.logo_url || undefined,
            subdomain: info.slug,
          });
        }
      } catch (error) {
        // Handle 403 Forbidden and 404 Not Found errors gracefully (permission/endpoint issues)
        if (error instanceof Error && (error.message.includes('403') || error.message.includes('404'))) {
          clientLogger.warn('[StoreInventoryHeader] Access denied or endpoint not found, using fallback');
          // Set minimal tenant info from tenantId
          setTenantInfo({
            name: `Store ${tenantId}`,
            subdomain: tenantId,
          });
        } else {
          clientLogger.error('Failed to fetch tenant info:', { detail: error });
        }
      } finally {
        setLoading(false);
      }
    };

    if (tenantId) {
      fetchTenantInfo();
    }
  }, [tenantId]);

  // GMC sync state
  const [gmcStatus, setGmcStatus] = useState<{ isReady: boolean; syncing: boolean; lastResult?: string } | null>(null);
  const [syncingToGoogle, setSyncingToGoogle] = useState(false);

  // Check GMC connection status on mount
  useEffect(() => {
    if (!tenantId) return;
    const checkGmcStatus = async () => {
      try {
        const status = await googleIntegrationService.getStatus(tenantId);
        setGmcStatus({
          isReady: status.isConnected,
          syncing: false,
        });
      } catch (err) {
        clientLogger.error('[StoreInventoryHeader] Failed to check GMC status:', { detail: err });
      }
    };
    checkGmcStatus();
  }, [tenantId]);

  const handleGoogleSync = async () => {
    if (!tenantId || syncingToGoogle) return;

    setSyncingToGoogle(true);
    try {
      await googleIntegrationService.syncBusinessProfile(tenantId);
      setGmcStatus(prev => prev ? ({
        ...prev,
        syncing: false,
        lastResult: `✓ Business profile synced`
      }) : null);
    } finally {
      setSyncingToGoogle(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="animate-pulse">
          <div className="h-8 bg-neutral-200 rounded w-1/3 mb-2"></div>
          <div className="h-4 bg-neutral-200 rounded w-1/2 mb-6"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {/* Store Branding Header */}
      <div className="flex items-center gap-4 mb-6">
        {tenantInfo?.logo ? (
          <img
            src={tenantInfo.logo}
            alt={tenantInfo.name}
            className="h-16 w-16 rounded-lg object-cover border-2 border-neutral-200"
          />
        ) : (
          <div className="h-16 w-16 rounded-lg bg-gradient-to-br from-primary-500 to-primary-600 flex items-center justify-center">
            <span className="text-white text-2xl font-bold">
              {tenantInfo?.name?.charAt(0)?.toUpperCase() || 'S'}
            </span>
          </div>
        )}

        <div className="flex-1">
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-white flex items-center gap-3">
            {tenantInfo?.name || 'Store'} Inventory
            {hasStorefront && storefrontBadge && (
              <Badge variant="default" className="text-xs">
                {typeof storefrontBadge === 'string' ? storefrontBadge : 'Storefront'}
              </Badge>
            )}
          </h1>
          <p className="text-lg text-neutral-600 dark:text-neutral-400 mt-1">
            Manage what's on your shelf and make it visible online
          </p>
          {tenantInfo?.subdomain && (
            <p className="text-sm text-neutral-500 dark:text-neutral-500 mt-1">
              Storefront: {tenantInfo.subdomain}.visibleshelf.com
            </p>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-3 mb-8">
        <Button
          onClick={onCreateClick}
          disabled={!isProductEnabled}
          className="bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Add Product
        </Button>
        <Button
          onClick={() => isProductEnabled && window.open(`/t/${tenantId}/items/create`, '_self')}
          disabled={!isProductEnabled}
          className="bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Product Wizard
        </Button>

        <Button
          onClick={onBulkUploadClick}
          variant="outline"
          className="border-neutral-300 dark:border-neutral-600"
        >
          Bulk Upload
        </Button>

        {hasStorefront && (
          <Button
            onClick={() => window.open(`/tenant/${tenantId}`, '_blank')}
            variant="outline"
            className="border-success-300 text-success-700 hover:bg-success-50"
          >
            View Storefront
          </Button>
        )}

        {gmcStatus?.isReady && (
          <Button
            onClick={handleGoogleSync}
            disabled={syncingToGoogle || gmcStatus.syncing}
            variant="outline"
            className="border-blue-300 text-blue-700 hover:bg-blue-50"
          >
            {syncingToGoogle || gmcStatus.syncing ? 'Syncing...' : 'Sync to Google'}
          </Button>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {/* Total Products */}
        <div className="bg-white dark:bg-neutral-100 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">Total Products</p>
              <p className="text-2xl font-bold text-neutral-900">{stats.total}</p>
            </div>
            <div className="h-12 w-12 bg-primary-100 rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="h-6 w-6 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
          </div>
        </div>

        {/* Active */}
        <div className="bg-white dark:bg-neutral-100 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">Active</p>
              <p className="text-2xl font-bold text-neutral-900">{stats.active}</p>
            </div>
            <div className="h-12 w-12 bg-success rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
        </div>

        {/* Inactive */}
        <div className={`p-4 rounded-lg border ${stats.inactive > 0 ? 'bg-neutral-50 border-neutral-300' : 'bg-white dark:bg-neutral-100 border-neutral-200 dark:border-neutral-700'}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">Inactive</p>
              <p className={`text-2xl font-bold ${stats.inactive > 0 ? 'text-neutral-700' : 'text-neutral-900'}`}>
                {stats.inactive}
              </p>
            </div>
            <div className={`h-12 w-12 rounded-lg flex items-center justify-center ${stats.inactive > 0 ? 'bg-neutral-400' : 'bg-neutral-200'}`}>
              <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
        </div>

        {/* Public */}
        <div className="bg-white dark:bg-neutral-100 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">Public</p>
              <p className="text-2xl font-bold text-neutral-900">{stats.public}</p>
            </div>
            <div className="h-12 w-12 bg-info rounded-lg flex items-center justify-center">
              <svg aria-hidden="true" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Tenant SKU Prefix */}
      <TenantSKUPrefix />
    </div>
  );
}
