"use client";

import { useState, useEffect } from 'react';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { onboardingStateService } from '@/services/OnboardingStateService';
import { getUTMParamsFromUrl, storeUTMParams } from '@/lib/utm';
import { tenantManagementService } from '@/services/TenantManagementService';
import { api } from '@/lib/api';
import { clientLogger } from '@/lib/client-logger';
import { BUSINESS_TYPES, PARTNER_BUSINESS_TYPES } from '@/lib/onboarding/business-types';
import { ONBOARDING_LANES, parseLaneFromSearch, laneFromPhase1, laneExit, LaneState } from '@/lib/onboarding/lanes';
import { PUBLIC_PACKAGES } from '@/lib/tiers/public-pricing';
import { useSeedMatch } from '@/lib/signup/useSeedMatch';
import SurfacePicker from '@/components/signup/SurfacePicker';
import TierRecap from '@/components/signup/TierRecap';
import SeedMatchCard from '@/components/signup/SeedMatchCard';

/**
 * Auth0-Connected Signup Wizard
 *
 * Two phases on one page:
 *   1. Pick your package — a one-screen picker (Get Found gateway strip →
 *      the four published package rungs → Get Established one-time strip).
 *      Shown only when the entrant arrives without ?tier=/?lane=; param'd
 *      entrants land on the form with a recap.
 *   2. Your details — the data form. A confident directory-seed match swaps
 *      the submit for a claim-first card (the seed's place page resolves the
 *      claim path); the package preview shows what claiming unlocks.
 * Submit → Auth0 hosted signup → /auth/callback → /onboarding.
 */
export default function SignupWizardPage() {
  const [phase, setPhase] = useState<'pick' | 'form'>('pick');
  const [pickerSeen, setPickerSeen] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    businessName: '',
    city: '',
    email: '',
    phone: '',
    businessType: '',
    numberOfLocations: '1',
    preferredTier: '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [wantIntelReport, setWantIntelReport] = useState(false);
  const [checkingExistingUser, setCheckingExistingUser] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [existingUserData, setExistingUserData] = useState<any>(null);
  const [partnerPackage, setPartnerPackage] = useState('');
  const router = useRouter();
  const { settings, loading: settingsLoading } = usePlatformSettings();
  const { isAuthenticated, user, isLoading: authLoading } = useAuth();
  const seed = useSeedMatch(formData.businessName, formData.city);

  // Restore form data from onboarding state service (persists across Auth0 redirect)
  useEffect(() => {
    const existingState = onboardingStateService.getPhase1();

    // Resolve the onboarding lane (entrance channel → tier → exit) plus an
    // explicit tier override — `?tier=` wins over the lane's default.
    let urlTier = '';
    let urlEmail = '';
    let urlPackage = '';
    let urlPartnerPackage = '';
    let urlAddons: string[] = [];
    let lane: LaneState | null = null;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      urlTier = params.get('tier') || '';
      urlEmail = params.get('email') || '';
      // `?package=` is the marketing-vocabulary entry (PUBLIC_PACKAGES keys:
      // found|established|nearby|seen|sales|scale) — mapped to a tier key.
      // `?tier=` still wins when both are present.
      urlPackage = params.get('package') || '';
      urlAddons = (params.get('addon') || '').split(',').map(s => s.trim()).filter(Boolean);
      if (!urlTier && urlPackage) {
        const pkg = PUBLIC_PACKAGES.find(p => p.key === urlPackage);
        if (pkg?.audience === 'partner') {
          // Partner program packages are org-scope (§9.5.3) — NO tier
          // mapping (the directory_presence fallback would silently sign a
          // merchant tenant). The packageKey is carried through phase-1
          // attribution to the /onboarding/partner endpoint.
          urlPartnerPackage = urlPackage;
        } else {
          // established has tierKey:null — it is a directory_presence tenant
          // plus a post-signup BSaaS design grant (D5).
          urlTier = pkg ? (pkg.tierKey ?? 'directory_presence') : '';
        }
      }
      lane = parseLaneFromSearch(window.location.search);
      if (!urlTier && lane && ONBOARDING_LANES[lane.id]?.tier) {
        urlTier = ONBOARDING_LANES[lane.id].tier!;
      }
    }

    // Capture UTM / ref attribution from the URL and store it for signup completion
    const utmParams = getUTMParamsFromUrl();
    storeUTMParams(utmParams);
    const attribution = {
      referral: utmParams.ref,
      utmSource: utmParams.utm_source,
      utmMedium: utmParams.utm_medium,
      utmCampaign: utmParams.utm_campaign,
      utmContent: utmParams.utm_content,
      utmTerm: utmParams.utm_term,
      ...(lane ? { lane } : {}),
      ...(urlPackage ? { packageKey: urlPackage } : {}),
      ...(urlAddons.length ? { requestedAddons: urlAddons } : {}),
    };
    onboardingStateService.savePhase1(attribution);

    const resolvedTier = urlTier || existingState?.preferredTier || '';
    if (existingState?.requestIntelReport) setWantIntelReport(true);
    if (existingState) {
      setFormData(prev => ({
        ...prev,
        firstName: existingState.firstName || prev.firstName,
        lastName: existingState.lastName || prev.lastName,
        businessName: existingState.businessName || prev.businessName,
        city: existingState.city || prev.city,
        businessType: existingState.businessType || prev.businessType,
        phone: existingState.phone || prev.phone,
        email: urlEmail || existingState.email || prev.email,
        preferredTier: resolvedTier,
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        email: urlEmail || prev.email,
        preferredTier: resolvedTier,
      }));
    }

    // A resolved tier (or a partner package) means the choice was already
    // made upstream (CTA param, lane default, or a prior visit) — land on the
    // form. Otherwise Phase A.
    if (resolvedTier || urlPartnerPackage) {
      setPartnerPackage(urlPartnerPackage);
      setPhase('form');
    } else {
      setPickerSeen(true);
    }
    setInitialized(true);
  }, []);

  // Check for existing authenticated user before showing data collection
  useEffect(() => {
    if (!initialized || phase !== 'form') return;
    if (authLoading) return;

    const checkExistingUser = async () => {
      if (isAuthenticated && user) {
        if (partnerPackage) {
          setFormData(prev => ({
            ...prev,
            firstName: prev.firstName || user.firstName || '',
            lastName: prev.lastName || user.lastName || '',
            email: prev.email || user.email || '',
          }));
          return;
        }

        setCheckingExistingUser(true);

        // Check if user has tenants
        const hasTenants = user.tenants && user.tenants.length > 0;
        const tenantId = user.tenants?.[0]?.id;

        try {
          if (hasTenants && tenantId) {
            // User has tenants - fetch their data and show review form
            const tenantData = await tenantManagementService.getTenant(tenantId);
            if (tenantData) {
              setExistingUserData(tenantData);

              // Pre-populate form with existing data
              setFormData(prev => ({
                ...prev,
                firstName: user.firstName || '',
                lastName: user.lastName || '',
                businessName: tenantData.business_name || '',
                email: user.email || '',
                phone: tenantData.phone_number || user.phone || '',
                businessType: tenantData.business_type || '',
                numberOfLocations: String(tenantData.metadata?.numberOfLocations || '1'),
                preferredTier: tenantData.metadata?.tier || prev.preferredTier,
              }));

              setShowReviewForm(true);
            }
          } else if (user.onboardingCompleted) {
            // User completed onboarding but has no tenants - redirect to dashboard
            router.replace('/dashboard');
          } else {
            // User needs onboarding - redirect to onboarding
            router.replace('/onboarding');
          }
        } catch (error) {
          clientLogger.error('Failed to fetch tenant data:', { detail: error });
          // Fallback to dashboard if fetch fails
          if (tenantId) router.replace(`/t/${tenantId}/dashboard`);
        } finally {
          setCheckingExistingUser(false);
        }
      }
    };

    checkExistingUser();
  }, [initialized, phase, isAuthenticated, user, authLoading, router, partnerPackage]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handlePick = (tier: string) => {
    setFormData(prev => ({ ...prev, preferredTier: tier }));
    setPhase('form');
  };

  const persistSeedClaimContext = () => {
    if (!seed.match) return;
    onboardingStateService.savePhase1({
      firstName: formData.firstName,
      lastName: formData.lastName,
      businessName: formData.businessName,
      city: formData.city,
      businessType: formData.businessType,
      phone: formData.phone,
      email: formData.email,
      preferredTier: formData.preferredTier,
      requestIntelReport: wantIntelReport,
      seedRef: {
        slug: seed.match.slug,
        listingId: seed.match.id,
        businessName: seed.match.businessName,
        seedId: seed.match.seedId,
      },
      lane: { id: 'directory_claim', params: { slug: seed.match.slug } },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (showReviewForm && existingUserData) {
        // Update existing user data
        try {
          // Use service to update tenant
          const updatedTenant = await tenantManagementService.updateTenant(existingUserData.id, {
            business_name: formData.businessName,
            business_type: formData.businessType,
            phone_number: formData.phone,
            metadata: {
              tier: formData.preferredTier,
              numberOfLocations: formData.numberOfLocations,
            },
          });

          if (updatedTenant) {
            // Save updated data to onboarding state service
            onboardingStateService.savePhase1({
              firstName: formData.firstName,
              lastName: formData.lastName,
              businessName: formData.businessName,
              city: formData.city,
              businessType: formData.businessType,
              phone: formData.phone,
              email: formData.email,
              preferredTier: formData.preferredTier,
              requestIntelReport: wantIntelReport,
            });

            // The tenant already exists — the report request can fire now
            // (new signups fire post-tenant-creation in /onboarding).
            if (wantIntelReport) {
              api.post(`/api/tenants/${existingUserData.id}/intel-report/request`, undefined, { skipAuthRedirect: true })
                .catch(() => {});
            }

            // Lane arrivals (e.g. Clover App Market) continue to the lane's exit
            const lane = laneFromPhase1(onboardingStateService.getPhase1());
            router.replace(laneExit(lane, existingUserData.id) ?? `/t/${existingUserData.id}/dashboard`);
          } else {
            throw new Error('Failed to update tenant data');
          }
        } catch (error) {
          clientLogger.error('Update error:', { detail: error });
          alert(error instanceof Error ? error.message : 'Update failed. Please try again.');
        }
      } else {
        // New user signup flow
        // Save form data to onboarding state service (localStorage persists across Auth0 redirect)
        onboardingStateService.savePhase1({
          firstName: formData.firstName,
          lastName: formData.lastName,
          businessName: formData.businessName,
          city: formData.city,
          businessType: formData.businessType,
          phone: formData.phone,
          email: formData.email,
          preferredTier: formData.preferredTier,
          requestIntelReport: wantIntelReport,
          ...(seed.match ? {
            seedRef: {
              slug: seed.match.slug,
              listingId: seed.match.id,
              businessName: seed.match.businessName,
              seedId: seed.match.seedId,
            },
          } : {}),
        });

        // Redirect to Auth0 signup
        // Auth0 will handle account creation and authentication
        // After successful auth, user will be redirected back to /auth/callback then to onboarding
        const params = new URLSearchParams({
          screen_hint: 'signup',
          returnTo: '/onboarding',
        });
        if (formData.email) params.set('login_hint', formData.email);
        window.location.href = `/auth/login?${params.toString()}`;
      }
    } catch (error) {
      clientLogger.error('Submit error:', { detail: error });
      alert(error instanceof Error ? error.message : 'Operation failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const renderForm = () => {
    // Show loading state while checking for existing user
    if (checkingExistingUser || authLoading) {
      return (
        <div className="text-center py-12">
          <div className="motion-safe:animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto mb-4"></div>
          <p className="text-neutral-600">Checking your account…</p>
        </div>
      );
    }

    const reviewMode = showReviewForm && existingUserData;
    const matched = !!seed.match;

    return (
      <div>
        {reviewMode ? (
          <>
            <h3 className="text-xl font-semibold text-neutral-900 mb-6">
              Welcome back, {user?.firstName || 'there'}.
            </h3>
            <div className="vs-note">
              <h4 className="font-semibold mb-1">Review Your Information</h4>
              <p className="text-sm">
                We found your existing business information. You can review and update it below, or continue to your dashboard.
              </p>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-2xl font-bold text-neutral-900 mb-2">
              {partnerPackage ? 'Set up your agency' : 'Claim your store & bring your shelves online'}
            </h2>
            <p className="text-neutral-600 mb-6">
              {partnerPackage
                ? 'Tell us about your agency — we\u2019ll create your partner organization and portal. Free certification.'
                : 'Tell us about your physical retail store to activate your presence. Start free with a claimed listing.'}
            </p>
          </>
        )}

        {partnerPackage ? (
          <div className="vs-note vs-note-accent mb-6">
            <h4 className="font-semibold mb-1">Partner Program — Certified track</h4>
            <p className="text-sm">
              You're signing up your agency. We'll set up your organization and partner portal —
              your clients get added inside.
            </p>
          </div>
        ) : formData.preferredTier ? (
          <TierRecap tier={formData.preferredTier} onChange={() => { setPickerSeen(true); setPhase('pick'); }} />
        ) : (
          <button
            type="button"
            onClick={() => { setPickerSeen(true); setPhase('pick'); }}
            className="vs-btn-ghost w-full mb-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
          >
            Pick your package
          </button>
        )}

        <form id="signupForm" onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="firstName" className="block text-sm font-medium text-neutral-700 mb-1">
                First Name *
              </label>
              <input
                id="firstName"
                name="firstName"
                type="text"
                value={formData.firstName}
                onChange={handleInputChange}
                placeholder="Your first name"
                required
              />
            </div>
            <div>
              <label htmlFor="lastName" className="block text-sm font-medium text-neutral-700 mb-1">
                Last Name *
              </label>
              <input
                id="lastName"
                name="lastName"
                type="text"
                value={formData.lastName}
                onChange={handleInputChange}
                placeholder="Your last name"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="businessName" className="block text-sm font-medium text-neutral-700 mb-1">
              {partnerPackage ? 'Agency Name *' : 'Business Name *'}
            </label>
            <input
              id="businessName"
              name="businessName"
              type="text"
              value={formData.businessName}
              onChange={handleInputChange}
              placeholder={partnerPackage ? 'Your agency name' : 'Your business name'}
              required
            />
            {seed.searching && (
              <p className="vs-field-hint">Checking if your store is already listed…</p>
            )}
          </div>

          <div>
            <label htmlFor="city" className="block text-sm font-medium text-neutral-700 mb-1">
              City
            </label>
            <input
              id="city"
              name="city"
              type="text"
              value={formData.city}
              onChange={handleInputChange}
              placeholder={partnerPackage ? 'The city your agency is in' : 'The city your store is in'}
            />
          </div>

          {matched && (
            <SeedMatchCard
              match={seed.match!}
              onClaim={persistSeedClaimContext}
              onDismiss={seed.dismiss}
            />
          )}

          <div>
            <label htmlFor="businessType" className="block text-sm font-medium text-neutral-700 mb-1">
              {partnerPackage ? 'Agency Type *' : 'Business Type *'}
            </label>
            <select
              id="businessType"
              name="businessType"
              value={formData.businessType}
              onChange={handleInputChange}
              required
            >
              <option value="">{partnerPackage ? 'Select agency type' : 'Select business type'}</option>
              {(partnerPackage ? PARTNER_BUSINESS_TYPES : BUSINESS_TYPES).map(type => (
                <option key={type.value} value={type.value}>{type.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="numberOfLocations" className="block text-sm font-medium text-neutral-700 mb-1">
              {partnerPackage ? 'Number of Clients *' : 'Number of Locations *'}
            </label>
            <select
              id="numberOfLocations"
              name="numberOfLocations"
              value={formData.numberOfLocations}
              onChange={handleInputChange}
              required
            >
              {partnerPackage ? (
                <>
                  <option value="1">Just me / 1 client</option>
                  <option value="2-5">2-5 clients</option>
                  <option value="6-20">6-20 clients</option>
                  <option value="21+">21+ clients</option>
                </>
              ) : (
                <>
                  <option value="1">1 location</option>
                  <option value="2-5">2-5 locations</option>
                  <option value="6-20">6-20 locations</option>
                  <option value="21+">21+ locations</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-neutral-700 mb-1">
              Email Address *
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleInputChange}
              placeholder="your@email.com"
              required
            />
          </div>

          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-neutral-700 mb-1">
              Phone Number
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              value={formData.phone}
              onChange={handleInputChange}
              placeholder="(555) 123-4567"
            />
          </div>

          {!partnerPackage && (
            <label htmlFor="wantIntelReport" className="flex items-start gap-3 cursor-pointer">
              <input
                id="wantIntelReport"
                name="wantIntelReport"
                type="checkbox"
                checked={wantIntelReport}
                onChange={(e) => setWantIntelReport(e.target.checked)}
                className="mt-1"
              />
              <span className="text-sm text-neutral-700">
                <span className="font-medium">Send me my free business intel report</span>
                {' '}— how your business shows up across public directories, search and AI answers.
              </span>
            </label>
          )}

          {!reviewMode && !partnerPackage && (
            <div className="vs-note vs-note-accent">
              <h4 className="font-semibold mb-2">Your Store, Your Inventory, Your Customers</h4>
              <p className="text-sm mb-2">
                A claimed directory listing with 5 free shelf slots on the map and your own web address is free. Paid tiers open with a 14-day trial.
              </p>
              <div className="text-xs font-medium space-y-1">
                <p>No delivery fleet to manage.</p>
                <p>No marketplace commission on in-store sales.</p>
                <p>Switch tiers or cancel anytime.</p>
              </div>
            </div>
          )}
        </form>

        {!matched && (
          <div className="mt-6 flex justify-between items-center flex-wrap gap-3">
            {reviewMode ? (
              <button
                type="button"
                onClick={() => router.replace(`/t/${existingUserData.id}/dashboard`)}
                className="vs-btn-ghost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
              >
                Skip to Dashboard
              </button>
            ) : <span />}

            <div className="flex gap-2">
              {pickerSeen && !reviewMode && (
                <button
                  type="button"
                  onClick={() => setPhase('pick')}
                  className="vs-btn-ghost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
                >
                  Back
                </button>
              )}
              <button
                type="submit"
                form="signupForm"
                disabled={isLoading || (!formData.preferredTier && !partnerPackage)}
                className="vs-btn-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
              >
                {isLoading
                  ? (reviewMode ? 'Updating...' : 'Creating Account...')
                  : (reviewMode ? 'Update Information' : 'Create Account')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="vs-signup-wizard min-h-screen flex items-start justify-center">
      <div className="max-w-2xl w-full mx-4">
        {settingsLoading || !initialized ? (
          <div className="text-center pt-16">
            <div className="motion-safe:animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto mb-4"></div>
            <p className="text-neutral-600">Loading…</p>
          </div>
        ) : (
          <>
            <div className="text-center mb-8">
              {settings?.logoUrl ? (
                <Image
                  src={settings.logoUrl}
                  alt={settings.platformName || 'Platform Logo'}
                  width={400}
                  height={100}
                  className="max-h-16 w-auto object-contain mx-auto mb-4"
                />
              ) : (
                <div className="vs-logo-mark">
                  <svg aria-hidden="true" className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
              )}
            </div>

            {pickerSeen && (
              <p className="vs-spec-index">
                <span>1. Pick your package</span>
                <span className="vs-spec-hairline" aria-hidden="true" />
                <span>2. Your details</span>
              </p>
            )}

            <div className="vs-signup-card">
              {phase === 'pick' ? <SurfacePicker onPick={handlePick} /> : renderForm()}
            </div>

            <div className="mt-6 text-center">
              <p className="text-sm text-neutral-600">
                Already have an account?{' '}
                <a href="/auth/login" className="font-medium">
                  Sign in
                </a>
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
