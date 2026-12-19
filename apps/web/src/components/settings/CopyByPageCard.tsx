'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui';
import { STOREFRONT_SECTION_META, STOREFRONT_EDITABLE_PAGES } from '@/lib/page-sections/meta';
import type { SectionsConfig, PageKey } from '@/lib/page-sections/types';
import type { BusinessProfile } from '@/lib/validation/businessProfile';
import { tenantInfoService } from '@/services/TenantInfoService';

/**
 * Copy-by-page map — mirrors the Pages & Sections tabs on Storefront
 * Layouts settings and answers "what will this page say, and where do I
 * edit it". Profile-owned copy is edited in the profile card above; the
 * rest deep-links to the surface that owns it.
 */

type ProfileField =
  | 'logo' | 'banner' | 'description' | 'address' | 'phone' | 'email' | 'website' | 'social_links';

type CopySource =
  | { kind: 'profile'; fields: ProfileField[] }
  | { kind: 'editor' }
  | { kind: 'auto' }
  | { kind: 'surface'; label: string; path: string };

const PROFILE_FIELDS: Record<ProfileField, { label: string; filled: (p: BusinessProfile) => boolean }> = {
  logo: { label: 'Logo', filled: (p) => !!p.logo_url },
  banner: { label: 'Banner image', filled: (p) => !!p.banner_url },
  description: { label: 'Story / description', filled: (p) => !!p.business_description?.trim() },
  address: { label: 'Address', filled: (p) => !!p.address_line1 },
  phone: { label: 'Phone', filled: (p) => !!p.phone_number },
  email: { label: 'Email', filled: (p) => !!p.email },
  website: { label: 'Website', filled: (p) => !!p.website },
  social_links: { label: 'Social links', filled: (p) => !!p.social_links && Object.values(p.social_links).some(Boolean) },
};

// section key → where its copy comes from. Surfaces are deep-linked under
// /t/{tenantId}; profile fields are edited via the profile card above.
const SECTION_COPY: Record<string, CopySource[]> = {
  'about-strip': [{ kind: 'profile', fields: ['logo', 'description'] }],
  hero: [{ kind: 'profile', fields: ['logo', 'banner'] }, { kind: 'editor' }],
  story: [{ kind: 'profile', fields: ['description'] }],
  'category-cards': [{ kind: 'surface', label: 'Categories', path: '/categories' }],
  gallery: [{ kind: 'surface', label: 'Gallery photos', path: '/settings/storefront-gallery' }],
  pillars: [{ kind: 'editor' }],
  fulfillment: [{ kind: 'surface', label: 'Fulfillment settings', path: '/settings/fulfillment' }],
  attributes: [{ kind: 'surface', label: 'Store attributes', path: '/settings/directory' }],
  'find-us': [{ kind: 'profile', fields: ['address', 'phone', 'email', 'website'] }],
  social: [{ kind: 'profile', fields: ['social_links'] }],
  hours: [{ kind: 'surface', label: 'Business hours', path: '/settings/hours' }],
  map: [{ kind: 'profile', fields: ['address'] }],
  coupons: [{ kind: 'surface', label: 'Coupons', path: '/settings/coupons' }],
  products: [{ kind: 'surface', label: 'Product catalog', path: '/settings/products' }],
  services: [{ kind: 'surface', label: 'Service items', path: '/settings/products' }],
  digital: [{ kind: 'surface', label: 'Digital items', path: '/settings/products' }],
  hybrid: [{ kind: 'surface', label: 'Hybrid items', path: '/settings/products' }],
  'social-proof': [{ kind: 'surface', label: 'Social proof', path: '/settings/social-proof' }],
  'store-info': [
    { kind: 'profile', fields: ['address', 'phone', 'email'] },
    { kind: 'surface', label: 'Business hours', path: '/settings/hours' },
  ],
  'catalog-sidebar': [{ kind: 'surface', label: 'Categories', path: '/categories' }],
  faq: [{ kind: 'surface', label: 'FAQ entries', path: '/settings/faq-control-panel' }],
  inquiry: [{ kind: 'surface', label: 'CRM options', path: '/settings/crm-options' }],
  reviews: [{ kind: 'auto' }],
  'curated-reviews': [{ kind: 'auto' }],
  recommendations: [{ kind: 'auto' }],
  'last-viewed': [{ kind: 'auto' }],
  flyer: [{ kind: 'surface', label: 'Flyers', path: '/settings/flyers' }],
  'featured-buckets': [{ kind: 'surface', label: 'Featured products', path: '/settings/featured-products' }],
};

interface CopyByPageCardProps {
  profile: BusinessProfile | null;
  tenantId: string;
}

export default function CopyByPageCard({ profile, tenantId }: CopyByPageCardProps) {
  const [pageKey, setPageKey] = useState<PageKey>('home');
  const [sections, setSections] = useState<SectionsConfig | null>(null);

  useEffect(() => {
    tenantInfoService
      .getStorefrontLayoutsSettings(tenantId)
      .then((r) => setSections(((r as { sections?: SectionsConfig } | null)?.sections) ?? null))
      .catch(() => setSections(null));
  }, [tenantId]);

  const pageSections = useMemo(
    () => Object.values(STOREFRONT_SECTION_META).filter((m) => m.pages.includes(pageKey)),
    [pageKey],
  );

  // Sections explicitly disabled in the tenant's saved config for this page.
  const disabledKeys = useMemo(() => {
    const page = sections?.[pageKey];
    const instances = Array.isArray(page) ? page : page?.sections ?? [];
    return new Set(instances.filter((s) => s.enabled === false).map((s) => s.key));
  }, [sections, pageKey]);

  const hasProfileSource = pageSections.some((m) => SECTION_COPY[m.key]?.some((s) => s.kind === 'profile'));

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Copy by page</CardTitle>
        <CardDescription>
          What each storefront page will say — profile fields are edited above; the rest link to the surface that owns them
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Page tabs — mirrors the Pages & Sections editor */}
        <div className="flex flex-wrap gap-1 border-b border-neutral-200 mb-4">
          {STOREFRONT_EDITABLE_PAGES.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPageKey(p.key)}
              className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                pageKey === p.key
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <ul className="divide-y divide-neutral-100">
          {pageSections.map((meta) => {
            const sources = SECTION_COPY[meta.key] ?? [];
            const off = disabledKeys.has(meta.key);
            return (
              <li key={meta.key} className={`py-3 first:pt-0 last:pb-0 ${off ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-neutral-900">{meta.label}</p>
                  {off && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500 bg-neutral-100 rounded px-1.5 py-0.5">
                      Off
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-500 mt-0.5">{meta.description}</p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {sources.map((src, i) => {
                    if (src.kind === 'profile') {
                      return src.fields.map((f) => {
                        const def = PROFILE_FIELDS[f];
                        const filled = profile ? def.filled(profile) : false;
                        return (
                          <span
                            key={`${i}-${f}`}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
                              filled
                                ? 'bg-success-50 text-success-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {filled ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <Circle className="h-3 w-3" />
                            )}
                            {def.label}
                          </span>
                        );
                      });
                    }
                    if (src.kind === 'editor') {
                      return (
                        <Link
                          key={i}
                          href={`/t/${tenantId}/settings/storefront-layouts`}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs bg-primary-50 text-primary-700 hover:bg-primary-100"
                        >
                          Pages &amp; Sections editor
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      );
                    }
                    if (src.kind === 'surface') {
                      return (
                        <Link
                          key={i}
                          href={`/t/${tenantId}${src.path}`}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                        >
                          {src.label}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      );
                    }
                    return (
                      <span
                        key={i}
                        className="inline-flex items-center rounded-full px-2 py-0.5 text-xs bg-neutral-50 text-neutral-400"
                      >
                        Populated automatically
                      </span>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>

        {hasProfileSource && (
          <p className="text-xs text-neutral-500 mt-4 pt-3 border-t border-neutral-100">
            Amber chips are profile fields still empty — fill them via <span className="font-medium">Edit Business Profile</span> above.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
