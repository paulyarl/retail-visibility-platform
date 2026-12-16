/**
 * Platform Settings Singleton Service
 * 
 * Extends PublicApiSingleton to provide cached platform settings operations
 * Uses public requests since platform settings should be accessible to all users
 */

import { PublicApiSingleton } from '@/providers/base/PublicApiSingleton';
import { AppContext, CacheIsolation } from '@/utils/contextCacheManager';
import { clientLogger } from '@/lib/client-logger';

export interface PlatformSettings {
  platformName: string;
  platformDescription: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  bannerUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  theme?: {
    mode: 'light' | 'dark';
    customColors?: Record<string, string>;
  };
  // New theme settings fields
  themePreset?: string;
  themeColors?: {
    primary: string;
    secondary: string;
    accent: string;
    neutral: string;
  };
  themeFontFamily?: string;
  themeBorderRadius?: string;
  themeButtonSize?: string;
  themeSpacing?: number;
  branding?: {
    companyName?: string;
    tagline?: string;
    description?: string;
  };
  // Contact information
  contactEmail?: string;
  contactPhone?: string;
  contactAddress?: string;
  contactWebsite?: string;
  // Social media
  socialFacebook?: string;
  socialTwitter?: string;
  socialInstagram?: string;
  socialLinkedIn?: string;
  socialYoutube?: string;
  socialTiktok?: string;
  socialSnapchat?: string;
  socialThreads?: string;
  socialPinterest?: string;
  features?: Record<string, any>;
}

class PlatformSettingsSingletonService extends PublicApiSingleton {
  private static instance: PlatformSettingsSingletonService;
  private inflightSettings: Promise<PlatformSettings> | null = null;

  private constructor() {
    super('platform-settings-service');
    // Override default TTL for platform settings (changes rarely)
    this.cacheTTL = 15 * 60 * 1000; // 15 minutes
  }

  public static getInstance(): PlatformSettingsSingletonService {
    if (!PlatformSettingsSingletonService.instance) {
      PlatformSettingsSingletonService.instance = new PlatformSettingsSingletonService();
    }
    return PlatformSettingsSingletonService.instance;
  }

  /**
   * Get platform settings with caching
   * Uses the /api/platform-settings endpoint
   */
  async getPlatformSettings(): Promise<PlatformSettings> {
    if (this.inflightSettings) {
      return this.inflightSettings;
    }

    this.inflightSettings = (async (): Promise<PlatformSettings> => {
    try {
      const result = await this.makeDefaultRequest<PlatformSettings>(
        '/api/platform-settings',
        {},
        'platform-settings',
        this.cacheTTL,
        {
          context: AppContext.TENANT,
          isolation: CacheIsolation.TENANT
        }
      );
      
      // The /api/platform-settings endpoint returns data directly, not wrapped in ApiResponse
      // Check if result itself is the data, not result.data
      const settings = result?.data || result;
      
      if (settings && 'platformName' in settings) {
        return settings as PlatformSettings;
      }
      
      // Return default settings if no data
      return {
        platformName: 'VisibleShelf',
        platformDescription: '',
        logoUrl: null,
        faviconUrl: null,
        bannerUrl: null,
        primaryColor: '#3b82f6',
        secondaryColor: '#8b5cf6',
        themePreset: 'default',
        themeColors: {
          primary: '#0066ff',
          secondary: '#6fd58a',
          accent: '#ffdd07',
          neutral: '#64748b'
        },
        themeFontFamily: 'Poppins,Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        themeBorderRadius: 'md',
        themeButtonSize: 'sm',
        themeSpacing: 16,
        contactEmail: 'billing@visibleshelf.com',
        contactPhone: '',
        contactAddress: '',
        contactWebsite: 'https://visibleshelf.com',
        socialFacebook: '',
        socialTwitter: '',
        socialInstagram: '',
        socialLinkedIn: '',
        socialYoutube: '',
        socialTiktok: '',
        socialPinterest: '',
        socialSnapchat: '',
      };
    } catch (error) {
      clientLogger.error('[PlatformSettingsSingleton] Failed to get platform settings:', { detail: error });
      
      // Return default settings on error
      return {
        platformName: 'VisibleShelf',
        platformDescription: '',
        logoUrl: null,
        faviconUrl: null,
        bannerUrl: null,
        primaryColor: '#3b82f6',
        secondaryColor: '#8b5cf6',
        themePreset: 'default',
        themeColors: {
          primary: '#0066ff',
          secondary: '#6fd58a',
          accent: '#ffdd07',
          neutral: '#64748b'
        },
        themeFontFamily: 'Poppins,Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        themeBorderRadius: 'md',
        themeButtonSize: 'sm',
        themeSpacing: 16,
        contactEmail: 'billing@visibleshelf.com',
        contactPhone: '',
        contactAddress: '',
        contactWebsite: 'https://visibleshelf.com',
        socialFacebook: '',
        socialTwitter: '',
        socialInstagram: '',
        socialLinkedIn: '',
        socialYoutube: '',
        socialTiktok: '',
        socialPinterest: '',
        socialSnapchat: '',
      };
    }
    })().finally(() => {
      this.inflightSettings = null;
    });

    return this.inflightSettings;
  }

  /**
   * Update platform settings
   * Uses the /platform-settings endpoint with POST method
   * Note: This would require admin permissions and appropriate backend endpoints
   */
  async updatePlatformSettings(settings: Partial<PlatformSettings>): Promise<PlatformSettings | null> {
    try {
      const result = await this.makeDefaultRequest<PlatformSettings>(
        '/api/platform-settings',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(settings)
        },
        'platform-settings-update'
      );
      
      // The /api/platform-settings endpoint returns data directly, not wrapped in ApiResponse
      // Check if result itself is the data, not result.data
      const updatedSettings = (result as any)?.data || result;
      
      if (updatedSettings) {
        // Clear cache to ensure fresh data on next request
        await this.clearCache();
        return updatedSettings;
      }
      
      return null;
    } catch (error) {
      clientLogger.error('[PlatformSettingsSingleton] Failed to update platform settings:', { detail: error });
      return null;
    }
  }

  /**
   * Public read of a platform feature flag (/api/platform-flags/:flag).
   * Missing flag rows read as disabled — flags are opt-in. Powers public
   * display toggles like the directory "Unclaimed" card badge.
   */
  async getPlatformFlag(flag: string): Promise<{ flag: string; enabled: boolean } | null> {
    try {
      const result = await this.makeDefaultRequest<{ flag: string; enabled: boolean }>(
        `/api/platform-flags/${flag}`,
        {},
        `platform-flag-${flag}`,
        this.cacheTTL
      );
      const data = result?.data || result;
      if (data && typeof data.enabled === 'boolean') {
        return data as { flag: string; enabled: boolean };
      }
      return { flag, enabled: false };
    } catch (error) {
      clientLogger.error('[PlatformSettingsSingleton] Failed to fetch platform flag:', { detail: error });
      return null;
    }
  }

}

// Export singleton instance
export const platformSettingsService = PlatformSettingsSingletonService.getInstance();
