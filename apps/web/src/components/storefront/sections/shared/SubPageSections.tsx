/**
 * Sub-page section renderers — SectionDataBag-shaped wrappers around the home
 * section components so they can be placed on about/contact/pickup-delivery/shop.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md P4
 */

import Link from 'next/link';
import CouponSpotlight from '@/components/storefront/CouponSpotlight';
import { ReviewsSection } from '@/components/storefront/sections/ReviewsSection';
import { FAQSection } from '@/components/storefront/sections/FAQSection';
import { InquirySection } from '@/components/storefront/sections/InquirySection';
import { CuratedPublicReviewsSection } from '@/components/reviews/CuratedPublicReviewsSection';
import type { SectionDataBag } from '@/lib/page-sections/types';

function BagSection({
  data,
  children,
}: { data: SectionDataBag; children: React.ReactNode }) {
  return (
    <section className="bg-white dark:bg-neutral-900">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">{children}</div>
    </section>
  );
}

export function CouponsSubPageSection({ data }: { data: SectionDataBag }) {
  const tenantId = data.tenantId;
  if (!tenantId) return null;
  return (
    <BagSection data={data}>
      <CouponSpotlight tenantId={tenantId} variant="card" />
    </BagSection>
  );
}

export function ReviewsSubPageSection({ data }: { data: SectionDataBag }) {
  const tenantId = data.tenantId;
  if (!tenantId) return null;
  if (data.optionFlags?.showReviews === false) return null;
  return (
    <ReviewsSection
      tenantId={tenantId}
      layoutVariant={data.layout === 'immersive' ? 'classic' : (data.layout as any) || 'classic'}
    />
  );
}

export function CuratedReviewsSubPageSection({ data }: { data: SectionDataBag }) {
  if (data.optionFlags?.showReviews === false) return null;
  return (
    <BagSection data={data}>
      <CuratedPublicReviewsSection
        slug={data.tenantId || data.slug}
        surface="storefront"
        businessName={data.entity?.name}
      />
    </BagSection>
  );
}

export function FaqSubPageSection({ data }: { data: SectionDataBag }) {
  const tenantId = data.tenantId;
  if (!tenantId || !data.faqFlags?.enabled) return null;
  return (
    <FAQSection
      tenantId={tenantId}
      faqEnabled
      faqFeedbackEnabled={!!data.faqFlags.feedbackEnabled}
      layoutVariant="classic"
    />
  );
}

export function InquirySubPageSection({ data }: { data: SectionDataBag }) {
  const tenantId = data.tenantId;
  if (!tenantId || !data.crmFlags?.inquiryStorefrontEnabled) return null;
  return (
    <InquirySection
      tenantId={tenantId}
      businessName={data.entity?.name}
      layoutVariant={data.layout === 'immersive' ? 'classic' : (data.layout as any) || 'classic'}
    />
  );
}

function formatPrice(price: unknown, currency?: string): string {
  const n = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(n)) return '';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
}

export function ProductsSubPageSection({ data }: { data: SectionDataBag }) {
  const products = (data.products || []).filter(
    (p: any) => p && !p.isArchived && !p.isDeleted && !p.isDraft && !p.isHidden,
  );
  if (products.length === 0) return null;
  return (
    <section className="bg-white dark:bg-neutral-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-5">Shop</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {products.map((p: any) => (
            <Link
              key={p.id}
              href={data.pathFor(`/products/${p.id}`)}
              className="group rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 overflow-hidden hover:shadow-md transition-shadow"
            >
              <div className="aspect-square bg-gray-100 dark:bg-neutral-700 overflow-hidden">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.imageUrl}
                    alt={p.name || p.title || 'Product'}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">
                    No image
                  </div>
                )}
              </div>
              <div className="p-3">
                <p className="text-sm font-medium text-gray-900 dark:text-white line-clamp-2">
                  {p.name || p.title}
                </p>
                {formatPrice(p.price, p.currency) && (
                  <p className="mt-1 text-sm font-semibold text-gray-700 dark:text-gray-300">
                    {formatPrice(p.price, p.currency)}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
