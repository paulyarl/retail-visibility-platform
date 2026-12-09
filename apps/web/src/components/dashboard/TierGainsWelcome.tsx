"use client";
import { useState, useEffect } from 'react';
import { UserProfileData } from "@/hooks/useUserProfile";
import { Card, CardContent } from '@/components/ui';
import Link from 'next/link';
import { tierSystemService } from '@/services/TierSystemService';
import { clientLogger } from '@/lib/client-logger';

interface TierGainsWelcomeProps {
  currentTier: string;
  tierDisplayName: string;
  organizationTier?: string;
  organizationTierDisplayName?: string;
}

/**
 * Welcome pane that celebrates the gains unlocked from the current tier
 * Shows what major pillars/capabilities the user now has access to
 * Now uses database-driven tier information instead of hardcoded data
 */

export default function TierGainsWelcome({ currentTier, tierDisplayName, organizationTier, organizationTierDisplayName }: TierGainsWelcomeProps) {
  // Use database-driven tier gains
  const [tierGains, setTierGains] = useState<any>(null);
  const [orgGains, setOrgGains] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showAllPrimary, setShowAllPrimary] = useState(false);
  const [showAllSecondary, setShowAllSecondary] = useState(false);

  // Color palette based on tier combination
  const getColorPalette = () => {
    // Control-room palette: tier identity is carried by copy, not color confetti.
    return {
      primary: 'neutral',
      secondary: 'neutral',
      border: '',
      bg: '',
      dark: '',
      icon: 'bg-neutral-100 border border-neutral-200',
      primaryIcon: 'text-neutral-500',
      secondaryIcon: 'text-neutral-500',
      primaryButton: 'bg-blue-600 hover:bg-blue-700',
      secondaryButton: 'text-blue-600 hover:text-blue-700'
    };
  };

  const colors = getColorPalette();

  useEffect(() => {
    async function loadTierGains() {
      try {
        // console.log(`[TierGainsWelcome] Loading tier gains for currentTier: "${currentTier}"`);
        // console.log(`[TierGainsWelcome] Loading org gains for organizationTier: "${organizationTier}"`);
        
        // Load individual tier gains
        const gains = await tierSystemService.getTenantTierGains(currentTier);
        // console.log(`[TierGainsWelcome] Received individual gains:`, gains);
        
        // Load organization tier gains if available
        let orgGainsResult = null;
        if (organizationTier) {
          orgGainsResult = await tierSystemService.getTenantTierGains(organizationTier);
          // console.log(`[TierGainsWelcome] Received org gains:`, orgGainsResult);
        }
        
        setTierGains(gains);
        setOrgGains(orgGainsResult);
      } catch (error) {
        clientLogger.error('[TierGainsWelcome] Failed to load tier gains:', { detail: error });
      } finally {
        setLoading(false);
      }
    }

    if (currentTier) {
      loadTierGains();
    } else {
      console.log('[TierGainsWelcome] No currentTier provided');
      setLoading(false);
    }
  }, [currentTier, organizationTier]);

  if (loading) {
    return (
      <Card className={"border border-neutral-200 bg-white"}>
        <CardContent className="pt-6">
          <div className="flex items-center justify-center h-32">
            <div className={"animate-spin rounded-full h-8 w-8 border-b-2 " + colors.primary.replace('text-', 'border-') + "-600"}></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!tierGains && !orgGains) {
    return null;
  }

  // Determine primary message (organization takes priority if available)
  const primaryGains = orgGains || tierGains;
  const secondaryGains = orgGains ? tierGains : null;

  return (
    <Card className={"border border-neutral-200 bg-white"}>
      <CardContent className="pt-6">
        <div className="flex items-start gap-4">
          {/* Celebration Icon */}
          <div className="flex-shrink-0">
            <div className={"w-16 h-16 rounded-full " + colors.icon + " flex items-center justify-center"}>
              <svg className="w-8 h-8 text-neutral-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1">
            <h3 className="text-xl font-bold text-neutral-900  mb-2">
              {primaryGains.title}
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-700 mb-4">
              {primaryGains.subtitle}
            </p>

            {/* Primary Gains */}
            <div className="space-y-3 mb-4">
              <h4 className="font-semibold text-neutral-800 text-sm">
                {orgGains ? '🏢 Organization Capabilities:' : '🎯 Your Features:'}
              </h4>
              {primaryGains.gains.slice(0, showAllPrimary ? primaryGains.gains.length : 5).map((gain: any, index: number) => (
                <div key={"primary-" + index} className={`flex items-start gap-3 ${index < 3 ? 'bg-neutral-50 p-3 rounded-lg border border-neutral-200' : ''}`}>
                  <div className="flex-shrink-0 mt-0.5">
                    {index < 3 ? (
                      <div className="w-5 h-5 rounded-full bg-neutral-800 text-white text-xs flex items-center justify-center font-bold">
                        {index + 1}
                      </div>
                    ) : (
                      <svg className={"w-5 h-5 " + colors.primaryIcon + " fill=\"currentColor\" viewBox=\"0 0 20 20\""}>
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    )}
                  </div>
                  <div className="flex-1">
                    <p className={`font-semibold text-sm ${index < 3 ? 'text-neutral-900' : 'text-neutral-900'}`}>
                      {index < 3 && <span className="mr-2">⭐</span>}
                      {gain.name}
                    </p>
                    <p className={`text-xs ${index < 3 ? 'text-neutral-600' : 'text-neutral-600'} dark:text-neutral-700`}>
                      {gain.description}
                    </p>
                  </div>
                </div>
              ))}
              {primaryGains.gains.length > 5 && (
                <button
                  onClick={() => setShowAllPrimary(!showAllPrimary)}
                  className={"text-xs " + colors.secondaryButton + " font-medium flex items-center gap-1 mt-2"}
                >
                  {showAllPrimary ? (
                    <>
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                      </svg>
                      Show Less
                    </>
                  ) : (
                    <>
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                      Show {primaryGains.gains.length - 5} More
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Secondary Gains (Individual tier when in organization) */}
            {secondaryGains && (
              <div className="space-y-3 mb-4 pt-4 border-t border-neutral-200">
                <h4 className="font-semibold text-neutral-800 text-sm">
                  🏪 Your Individual Tenant Features:
                </h4>
                {secondaryGains.gains.slice(0, showAllSecondary ? secondaryGains.gains.length : 5).map((gain: any, index: number) => (
                  <div key={"secondary-" + index} className={`flex items-start gap-3 ${index < 3 ? 'bg-neutral-50 p-3 rounded-lg border border-neutral-200' : ''}`}>
                    <div className="flex-shrink-0 mt-0.5">
                      {index < 3 ? (
                        <div className="w-5 h-5 rounded-full bg-neutral-800 text-white text-xs flex items-center justify-center font-bold">
                          {index + 1}
                        </div>
                      ) : (
                        <svg className={"w-5 h-5 " + colors.secondaryIcon + " fill=\"currentColor\" viewBox=\"0 0 20 20\""}>
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                      )}
                    </div>
                    <div className="flex-1">
                      <p className={`font-semibold text-sm ${index < 3 ? 'text-neutral-900' : 'text-neutral-900'}`}>
                        {index < 3 && <span className="mr-2">⭐</span>}
                        {gain.name}
                      </p>
                      <p className={`text-xs ${index < 3 ? 'text-neutral-600' : 'text-neutral-600'} dark:text-neutral-700`}>
                        {gain.description}
                      </p>
                    </div>
                  </div>
                ))}
                {secondaryGains.gains.length > 5 && (
                  <button
                    onClick={() => setShowAllSecondary(!showAllSecondary)}
                    className={"text-xs " + colors.secondaryButton + " font-medium flex items-center gap-1 mt-2"}
                  >
                    {showAllSecondary ? (
                      <>
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                        </svg>
                        Show Less
                      </>
                    ) : (
                      <>
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                        Show {secondaryGains.gains.length - 5} More
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* CTA */}
            {primaryGains.cta && (
              <Link
                href={primaryGains.cta.href}
                className={"inline-flex items-center gap-2 px-4 py-2 " + colors.primaryButton + " text-white rounded-lg font-semibold transition-colors text-sm"}
              >
                {primaryGains.cta.text}
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
