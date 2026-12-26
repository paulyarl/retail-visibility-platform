'use client';

import Link from 'next/link';
import { useUTM } from '@/hooks/useUTM';
import { trackPublicEvent } from '@/lib/analytics';
import { trackBehaviorClient } from '@/utils/behaviorTracking';

export default function CommerceCta({ variant = 'dark' }: { variant?: 'dark' | 'light' }) {
  const { withUTM } = useUTM();
  const primaryClasses = variant === 'dark'
    ? 'border-neutral-900 bg-white text-neutral-900 hover:bg-neutral-100'
    : 'border-neutral-900 bg-blue-700 text-white hover:bg-blue-800';
  const secondaryClasses = variant === 'dark'
    ? 'border-white text-white hover:bg-white hover:text-blue-700'
    : 'border-neutral-900 bg-white text-neutral-900 hover:bg-neutral-100';

  return (
    <div className="flex items-center justify-center gap-4 flex-wrap lg:justify-end">
      <a
        href={withUTM('/directory')}
        onClick={() => trackPublicEvent('cta_click', { page: '/features/commerce', label: 'claim_free_listing', destination: '/directory' })}
        className={`inline-flex min-h-11 items-center border-2 px-5 py-2 text-sm font-semibold vs-feature-hard-shadow-sm transition-colors active:translate-y-px vs-feature-focus-visible ${primaryClasses}`}
      >
        Claim your free listing
      </a>
      <Link
        href="/features#pricing"
        onClick={() => trackPublicEvent('cta_click', { page: '/features/commerce', label: 'see_get_sales_pricing', destination: '/features#pricing' })}
        className={`inline-flex min-h-11 items-center border-2 px-5 py-2 text-sm font-semibold transition-colors active:translate-y-px vs-feature-focus-visible ${secondaryClasses}`}
      >
        See Get Sales pricing
      </Link>
      <a
        href={withUTM('/auth/signup?utm_content=features_commerce')}
        onClick={() => {
          trackPublicEvent('cta_click', { page: '/features/commerce', label: 'signup_directly', destination: '/auth/signup' });
          trackBehaviorClient({ entityType: 'platform', entityId: 'features_commerce_signup', entityName: 'Sign up directly (features/commerce)', pageType: 'feature_page' });
        }}
        className={`inline-flex min-h-11 items-center text-sm font-semibold underline-offset-4 hover:underline ${variant === 'dark' ? 'text-white/80' : 'text-teal-700'}`}
      >
        Or sign up directly →
      </a>
    </div>
  );
}
