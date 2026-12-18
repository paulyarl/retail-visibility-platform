'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import directoryPresenceUpgradeService, {
  UpgradeOptions,
  UpgradeTierOption,
} from '@/services/DirectoryPresenceUpgradeService';
import customerPaymentMethodsService from '@/services/CustomerPaymentMethodsService';
import tenantPackageTemplateService, {
  ApplyDiff,
} from '@/services/TenantPackageTemplateService';
import { PACKAGE_ADDONS, SOLUTION_SETTINGS_PATH } from '@/lib/package-ladder';
import { publicPackage } from '@/lib/tiers/public-pricing';
import AddonsStrip from '@/components/AddonsStrip';
import { ArrowLeft, Check, Loader2, Sparkles, CreditCard, AlertCircle } from 'lucide-react';
import { merchantErrorMessage } from '@/lib/merchant-errors';

// --- Stripe init (lazy, guarded) ---
function getStripePublishableKey(): string | undefined {
  return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_STRIPE_PUBLIC_KEY;
}
function isStripeConfigured(): boolean {
  const key = getStripePublishableKey();
  return !!(key && key.length > 0 && key.startsWith('pk_'));
}
const stripePromise = isStripeConfigured() ? loadStripe(getStripePublishableKey()!) : null;

// Path B (TENANT_PACKAGE_TEMPLATE_SPEC §3.2): each published rung maps to a
// package template; applying it on a lower tier IS the upgrade motion
// (cardless trial per D8) — "start with the essentials" = trial + config
// + labeled sample shelf in one click.
const TIER_PACKAGE: Record<string, string> = {
  directory_presence: 'get_found',
  discovery: 'get_nearby',
  storefront: 'get_seen',
  omnichannel: 'get_sales',
  professional: 'get_scale',
};

function describeDiff(diff: ApplyDiff): string[] {
  const parts: string[] = [];
  if (diff.capabilities_added.length)
    parts.push(`${diff.capabilities_added.length} feature${diff.capabilities_added.length === 1 ? '' : 's'} configured`);
  if (Object.keys(diff.settings_written).length)
    parts.push(`${Object.keys(diff.settings_written).length} setting${Object.keys(diff.settings_written).length === 1 ? '' : 's'} prepared`);
  if (diff.sample_items_inserted)
    parts.push(`${diff.sample_items_inserted} labeled sample products on your shelf`);
  if (diff.tier_changed) parts.push(`14-day ${diff.tier_changed.to.replace(/^trial_/, '')} trial starts`);
  return parts;
}

// --- Card form (inline, for paid upgrades) ---
function CardForm({
  onSuccess,
  onCancel,
}: {
  onSuccess: (paymentMethodId: string) => void;
  onCancel: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) {
      setError('Stripe not loaded. Please refresh and try again.');
      return;
    }
    const cardElement = elements.getElement(CardElement);
    if (!cardElement) return;

    try {
      setLoading(true);
      setError(null);

      // Create SetupIntent to get clientSecret
      const setupResult = await customerPaymentMethodsService.createSetupIntent('');
      if (!setupResult.success || !setupResult.clientSecret) {
        setError(merchantErrorMessage(setupResult, 'Failed to initialize card setup'));
        return;
      }

      // Confirm card setup
      const { error: confirmError, setupIntent } = await stripe.confirmCardSetup(
        setupResult.clientSecret,
        { payment_method: { card: cardElement } },
      );

      if (confirmError) {
        setError(confirmError.message || 'Failed to confirm card setup');
        return;
      }

      if (setupIntent?.status === 'succeeded' && setupIntent.payment_method) {
        onSuccess(setupIntent.payment_method as string);
      } else if (setupIntent?.status === 'requires_action') {
        setError('Additional authentication is required. Please try again or use a different card.');
      } else {
        setError(`Setup status: ${setupIntent?.status || 'unknown'}. Please try again.`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to process card');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}
      <div className="border border-gray-200 rounded-lg p-4">
        <CardElement
          options={{
            style: {
              base: { fontSize: '16px', color: '#1f2937', '::placeholder': { color: '#9ca3af' } },
              invalid: { color: '#e11d48' },
            },
          }}
        />
      </div>
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={loading || !stripe}
          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Processing...
            </>
          ) : (
            <>
              <CreditCard className="w-4 h-4" /> Confirm & Upgrade
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function TierUpgradePage() {
  const params = useParams();
  const tenantId = (params?.tenantId as string) || '';

  const [options, setOptions] = useState<UpgradeOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState<string | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedTier, setSelectedTier] = useState<UpgradeTierOption | null>(null);
  // Path B "start with the essentials" state — dry-run preview → confirm.
  const [essentialsTier, setEssentialsTier] = useState<string | null>(null);
  const [essentialsPreview, setEssentialsPreview] = useState<ApplyDiff | null>(null);
  const [essentialsLoading, setEssentialsLoading] = useState(false);
  const [essentialsApplying, setEssentialsApplying] = useState(false);
  // Upgrade attribution (claim handoff spec — `src` param carried by the
  // claim success CTA and the claim welcome email's upgrade link). Read via
  // window.location so this client page needs no Suspense boundary.
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get('src');
    if (s && /^[a-z0-9_-]{1,64}$/i.test(s)) setSrc(s);
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    (async () => {
      setLoading(true);
      const opts = await directoryPresenceUpgradeService.getUpgradeOptions(tenantId);
      setOptions(opts);
      if (!opts) setError('Failed to load upgrade options.');
      setLoading(false);
    })();
  }, [tenantId]);

  const handleUpgrade = async (tier: UpgradeTierOption, paymentMethodId?: string) => {
    setUpgrading(tier.tierKey);
    setUpgradeError(null);
    setSuccess(null);
    try {
      const result = await directoryPresenceUpgradeService.upgrade(
        tenantId,
        tier.tierKey,
        billingCycle,
        paymentMethodId,
        src ?? undefined,
      );
      if (result.success) {
        setSuccess(tier.displayName || tier.name);
        setSelectedTier(null);
      } else {
        setUpgradeError(merchantErrorMessage(result, 'The upgrade didn\u2019t go through — try again.'));
      }
    } catch (err: any) {
      setUpgradeError(err?.message || 'upgrade_failed');
    } finally {
      setUpgrading(null);
    }
  };

  // Path B: dry-run the package template against this tenant, then apply.
  const previewEssentials = async (tier: UpgradeTierOption) => {
    const packageKey = TIER_PACKAGE[tier.tierKey];
    if (!packageKey) return;
    setEssentialsTier(tier.tierKey);
    setEssentialsPreview(null);
    setEssentialsLoading(true);
    setUpgradeError(null);
    const result = await tenantPackageTemplateService.applyTemplate(tenantId, packageKey, { dryRun: true });
    setEssentialsLoading(false);
    if ('error' in result) {
      setEssentialsTier(null);
      setUpgradeError(result.error);
    } else {
      setEssentialsPreview(result.diff);
    }
  };

  const applyEssentials = async (tier: UpgradeTierOption) => {
    const packageKey = TIER_PACKAGE[tier.tierKey];
    if (!packageKey) return;
    setEssentialsApplying(true);
    setUpgradeError(null);
    const result = await tenantPackageTemplateService.applyTemplate(tenantId, packageKey, {});
    setEssentialsApplying(false);
    if ('error' in result) {
      setUpgradeError(
        result.error === 'template_would_downgrade'
          ? 'That package is below your current plan — pick a package at or above it.'
          : result.error,
      );
      setEssentialsTier(null);
      setEssentialsPreview(null);
    } else {
      setSuccess(tier.displayName || tier.name);
      setEssentialsTier(null);
      setEssentialsPreview(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-8 max-w-md w-full shadow-sm text-center">
          <h2 className="text-xl font-bold text-rose-600 mb-2">Error</h2>
          <p className="text-gray-600">{error}</p>
          <Link
            href={`/t/${tenantId}/dashboard`}
            className="mt-4 inline-flex items-center gap-2 text-blue-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-8 max-w-md w-full shadow-sm text-center">
          <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
            <Check className="w-6 h-6 text-green-600" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Upgraded!</h2>
          <p className="text-gray-600">
            You&apos;re now on <strong>{success}</strong>. Your dashboard has been upgraded with new
            features.
          </p>
          <Link
            href={`/t/${tenantId}/dashboard`}
            className="mt-4 inline-flex items-center gap-2 text-blue-600 hover:text-blue-700"
          >
            Go to Dashboard <ArrowLeft className="w-4 h-4 rotate-180" />
          </Link>
        </div>
      </div>
    );
  }

  const currentTier = options?.currentTier;
  const upgradeTiers = options?.upgradeOptions ?? [];
  const isGateway = options?.isGatewayUpgrade === true;
  // Org/chain tenants are already past the merchant ladder — Get Franchised
  // (org-scope, sales-assisted) is not offered to them again.
  const isOrgTier = !!currentTier && /^(chain_|organization$|enterprise$)/.test(currentTier.tierKey);
  const franchisedPkg = publicPackage('franchised');
  const establishedPkg = publicPackage('established');

  // Sort gateway options so the primary rung (storefront / Get Seen) is first
  const sortedTiers = isGateway
    ? [...upgradeTiers].sort((a, b) => (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0))
    : upgradeTiers;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Back link */}
        <Link
          href={`/t/${tenantId}/dashboard`}
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 flex items-center gap-2">
            <Sparkles className="w-7 h-7 text-blue-600" />
            {isGateway ? 'Choose your package' : 'Upgrade your package'}
          </h1>
          <p className="text-gray-500 mt-2">
            {isGateway
              ? `You’re on ${currentTier?.displayName || 'the free Get Found plan'}. Pick a package — or get a designed storefront set up once.`
              : 'Upgrade to sell online, manage inventory, and unlock the full platform.'}
          </p>
        </div>

        {/* Current tier card */}
        {currentTier && (
          <div className="mb-8 bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Current Plan</p>
                <h2 className="text-lg font-bold text-gray-900">
                  {currentTier.displayName || currentTier.name}
                </h2>
                {currentTier.description && (
                  <p className="text-sm text-gray-600 mt-1">{currentTier.description}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-gray-900">
                  ${currentTier.priceMonthly.toFixed(2)}
                </p>
                <p className="text-xs text-gray-500">/month</p>
              </div>
            </div>
          </div>
        )}

        {/* Billing cycle toggle */}
        <div className="mb-6 flex items-center gap-3">
          <button
            onClick={() => setBillingCycle('monthly')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              billingCycle === 'monthly'
                ? 'bg-blue-600 text-white'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setBillingCycle('annual')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              billingCycle === 'annual'
                ? 'bg-blue-600 text-white'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
            }`}
          >
            Annual
          </button>
        </div>

        {/* Upgrade options */}
        {sortedTiers.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
            <p className="text-gray-600">
              No upgrade options are currently available for your plan.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {sortedTiers.map((tier) => {
              const price =
                billingCycle === 'annual' ? tier.priceAnnual / 12 : tier.priceMonthly;
              const isUpgrading = upgrading === tier.tierKey;
              const isPaid = tier.priceMonthly > 0;
              const isThisSelected = selectedTier?.tierKey === tier.tierKey;

              return (
                <div
                  key={tier.tierKey}
                  className={`bg-white rounded-xl border p-6 flex flex-col ${
                    tier.isPrimary
                      ? 'border-blue-500 ring-2 ring-blue-500/20'
                      : 'border-gray-200'
                  }`}
                >
                  {/* surface badge (gateway package rungs) */}
                  {isGateway && tier.surface && (
                    <div className="mb-3">
                      <span
                        className={`inline-block text-xs font-semibold px-2 py-1 rounded ${
                          tier.isPrimary
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {tier.surface}
                      </span>
                      {tier.isPrimary && (
                        <span className="ml-2 text-xs font-medium text-blue-600">
                          Recommended
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mb-4">
                    <h3 className="text-lg font-bold text-gray-900">
                      {isGateway && tier.tagline ? tier.tagline : tier.displayName || tier.name}
                    </h3>
                    {isGateway && tier.tagline && (
                      <p className="text-xs text-gray-500 mt-1">{tier.displayName || tier.name}</p>
                    )}
                    {tier.description && (
                      <p className="text-sm text-gray-600 mt-1">{tier.description}</p>
                    )}
                    {isGateway && tier.surface && (
                      <p className="text-xs text-gray-500 mt-1">Surface: {tier.surface}</p>
                    )}
                  </div>

                  <div className="mb-4">
                    <span className="text-3xl font-bold text-gray-900">
                      ${price.toFixed(2)}
                    </span>
                    <span className="text-sm text-gray-500">/month</span>
                    {billingCycle === 'annual' && (
                      <p className="text-xs text-green-600 mt-1">Billed annually</p>
                    )}
                  </div>

                  {tier.newFeatures.length > 0 && (
                    <div className="mb-6 flex-1">
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                        New Features
                      </p>
                      <ul className="space-y-2">
                        {tier.newFeatures.slice(0, 8).map((f) => (
                          <li key={f.featureKey} className="flex items-start gap-2 text-sm">
                            <Check className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                            <span className="text-gray-700">{f.featureName}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* V3.1: paid tiers show inline card form when selected */}
                  {isPaid && isThisSelected ? (
                    <Elements stripe={stripePromise}>
                      <CardForm
                        onSuccess={(pmId) => handleUpgrade(tier, pmId)}
                        onCancel={() => setSelectedTier(null)}
                      />
                    </Elements>
                  ) : (
                    <button
                      onClick={() => {
                        if (isPaid) {
                          setSelectedTier(tier);
                          setUpgradeError(null);
                        } else {
                          handleUpgrade(tier);
                        }
                      }}
                      disabled={isUpgrading}
                      className={`w-full font-medium py-2.5 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${
                        tier.isPrimary
                          ? 'bg-blue-600 hover:bg-blue-700 text-white'
                          : 'bg-gray-900 hover:bg-gray-800 text-white'
                      }`}
                    >
                      {isUpgrading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Upgrading...
                        </>
                      ) : isPaid ? (
                        <>
                          <CreditCard className="w-4 h-4" /> Choose {tier.displayName || tier.name}
                        </>
                      ) : (
                        <>Upgrade to {tier.displayName || tier.name}</>
                      )}
                    </button>
                  )}

                  {/* Path B — "Start with the essentials": cardless trial +
                      configured sample shelf via the package template. */}
                  {TIER_PACKAGE[tier.tierKey] && !isThisSelected && (
                    <div className="mt-3">
                      {essentialsTier === tier.tierKey ? (
                        <div className="border border-blue-100 rounded-lg p-3 bg-blue-50/50">
                          {essentialsLoading ? (
                            <p className="text-sm text-gray-600 flex items-center gap-2">
                              <Loader2 className="w-4 h-4 animate-spin" /> Preparing preview…
                            </p>
                          ) : essentialsPreview ? (
                            <>
                              <p className="text-sm font-medium text-gray-800 mb-2">
                                What you get the moment you start:
                              </p>
                              <ul className="space-y-1 mb-3">
                                {describeDiff(essentialsPreview).map((line) => (
                                  <li key={line} className="flex items-start gap-2 text-sm text-gray-600">
                                    <Check className="w-3.5 h-3.5 text-green-500 flex-shrink-0 mt-0.5" />
                                    {line}
                                  </li>
                                ))}
                                {describeDiff(essentialsPreview).length === 0 && (
                                  <li className="text-sm text-gray-500">
                                    Your store already has everything this package configures.
                                  </li>
                                )}
                              </ul>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => applyEssentials(tier)}
                                  disabled={essentialsApplying}
                                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                  {essentialsApplying ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <>Start — it&apos;s on us for 14 days</>
                                  )}
                                </button>
                                <button
                                  onClick={() => {
                                    setEssentialsTier(null);
                                    setEssentialsPreview(null);
                                  }}
                                  className="px-3 py-2 text-sm text-gray-600 hover:text-gray-800"
                                >
                                  Cancel
                                </button>
                              </div>
                            </>
                          ) : null}
                        </div>
                      ) : (
                        <button
                          onClick={() => previewEssentials(tier)}
                          className="w-full text-center text-xs text-blue-600 hover:text-blue-700 underline underline-offset-2"
                        >
                          Or start with the essentials — no card needed
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Get Established — the one-time design set (D5). The purchase is a
            BSaaS feature, completed in the Feature Store where the grant
            lives; shown only while the catalog row is live and unpurchased. */}
        {isGateway && options?.establishedOffer && (
          <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold text-gray-900">{options.establishedOffer.name}</h3>
                <span className="text-xs font-semibold uppercase tracking-wide px-2 py-1 rounded bg-amber-100 text-amber-700">
                  One-time setup
                </span>
              </div>
              <p className="text-sm text-gray-600 mt-1">{establishedPkg.promise}</p>
              <p className="text-2xl font-bold text-gray-900 mt-2">
                ${(options.establishedOffer.priceCents / 100).toFixed(0)}
                <span className="text-sm font-normal text-gray-500"> once</span>
              </p>
            </div>
            <Link
              href={`/t/${tenantId}/settings/feature-store`}
              className="inline-flex items-center justify-center gap-2 bg-gray-900 hover:bg-gray-800 text-white font-medium py-2.5 px-5 rounded-lg transition-colors"
            >
              {establishedPkg.cta.label}
            </Link>
          </div>
        )}

        {/* Get Franchised — the parallel chain ladder (org-scope, spec §2.4).
            Sales-assisted; never a Stripe checkout. */}
        {!isOrgTier && (
          <div className="mt-6 bg-white rounded-xl border border-dashed border-gray-300 p-6 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold text-gray-900">{franchisedPkg.displayName}</h3>
                <span className="text-xs font-semibold uppercase tracking-wide px-2 py-1 rounded bg-emerald-100 text-emerald-700">
                  Multi-location
                </span>
              </div>
              <p className="text-sm text-gray-600 mt-1">{franchisedPkg.promise}</p>
              <p className="text-sm font-medium text-gray-500 mt-2">{franchisedPkg.priceLabel}</p>
            </div>
            <Link
              href={franchisedPkg.cta.href}
              className="inline-flex items-center justify-center gap-2 border border-gray-300 hover:border-gray-900 text-gray-900 font-medium py-2.5 px-5 rounded-lg transition-colors"
            >
              {franchisedPkg.cta.label}
            </Link>
          </div>
        )}

        {/* Register-level solutions — merchant outcomes, not tier features.
            Live list from the options payload; shared fallback otherwise. */}
        {isGateway && (
          <div className="mt-6 bg-teal-50 border border-teal-200 rounded-xl p-4 text-center">
            <p className="text-sm font-semibold text-teal-900">
              Add-ons that run on what you already have
            </p>
            <AddonsStrip
              items={
                options?.solutions?.length
                  ? [
                      ...options.solutions,
                      ...PACKAGE_ADDONS.filter(
                        (a) => !options.solutions!.some((s) => s.key === a.key),
                      ),
                    ]
                  : PACKAGE_ADDONS
              }
              hrefFor={(key) => `/t/${tenantId}${SOLUTION_SETTINGS_PATH[key] ?? '/settings/integrations'}`}
              className="mt-2"
            />
          </div>
        )}

        {upgradeError && (
          <div className="mt-6 bg-rose-50 border border-rose-200 rounded-lg p-4 text-rose-700 text-sm">
            {upgradeError === 'payment_method_required'
              ? 'A payment method is required to upgrade to a paid tier. Add a payment method in your billing settings first.'
              : upgradeError === 'invalid_gateway_upgrade_target'
                ? 'That package is not available from the free plan — pick one of the packages above.'
                : upgradeError === 'invalid_upgrade_target'
                  ? 'That package is not available for self-serve purchase — talk to us and we will set it up.'
                : upgradeError === 'upgrade_failed'
                  ? 'Upgrade failed. Please try again or contact support.'
                  : upgradeError}
          </div>
        )}
      </div>
    </div>
  );
}
