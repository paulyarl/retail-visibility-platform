import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { TenantPaymentProvider } from '@/contexts/TenantPaymentContext';
import { ProductSingletonProvider } from '@/providers/data/ProductSingleton';
import { StorefrontHeader } from '@/components/storefront/sections/StorefrontHeader';
import { StorefrontShell } from '@/components/storefront/shells/StorefrontShell';
import { SectionRenderer } from '@/components/shared/sections/SectionRenderer';
import PublicBotWidget from '@/components/bot/PublicBotWidget';
import { getStorefrontPageData, buildStorefrontBag, resolveStorefrontPage } from '../lib/getStorefrontPageData';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

interface PickupDeliveryPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PickupDeliveryPageProps): Promise<Metadata> {
  const { id } = await params;
  const data = await getStorefrontPageData(id);
  if (!data) return { title: 'Pickup & Delivery' };
  const businessName = data.tenant?.metadata?.businessName || data.tenant?.name || 'Store';
  return {
    title: `${businessName} - Pickup & Delivery`,
    description: `Pickup, delivery, shipping and payment options at ${businessName}.`,
  };
}

export default async function TenantPickupDeliveryPage({ params }: PickupDeliveryPageProps) {
  const { id } = await params;
  const data = await getStorefrontPageData(id);
  if (!data) notFound();

  const { tenant, resolvedTenantId } = data;
  const { bag, sp, storefrontOrigin, tenantSlug, businessName, nav, storedSections, layout } =
    await buildStorefrontBag({ id, data });

  const pageConfig = resolveStorefrontPage('pickup-delivery', storedSections);
  if (!pageConfig.enabled) notFound();

  const sections = pageConfig.sections || [];
  const heroInstances = sections.filter((s) => s.key === 'hero' && s.enabled !== false);
  const bodySections = sections.filter((s) => s.key !== 'hero');

  return (
    <ProductSingletonProvider>
      <TenantPaymentProvider tenantId={resolvedTenantId}>
        <div className={layout === 'classic' ? 'vs-classic' : undefined}>
        <StorefrontHeader
          tenantId={resolvedTenantId}
          tenant={tenant}
          businessName={businessName}
          logoUrl={bag.logoUrl}
          layoutVariant={layout as 'classic' | 'editorial' | 'immersive'}
          storefrontStatus={{ shouldShowPanel: false }}
          isRetailStore={false}
          directoryPublished={false}
          tenantSlug={tenantSlug}
          primaryGBPCategory={null}
          secondaryGBPCategories={[]}
          hoursStatus={null}
          showsHours={false}
          showsHoursStatus={false}
          showsAnimatedHours={false}
          showsCategoryStore={false}
          showsStorefrontActions={false}
          showsSocialMedia={true}
          cartTotalItems={0}
          currentUrl={`${storefrontOrigin}${sp('/pickup-delivery')}`}
          nav={nav}
        />

        <StorefrontShell layout={layout} businessName={businessName} homeHref={sp('/')}>
          <SectionRenderer surface="storefront" layout={layout} sections={heroInstances} data={bag} />
          <div className={
            layout === 'editorial'
              ? 'max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12'
              : layout === 'immersive'
                ? 'max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10'
                : 'max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8'
          }>
            <SectionRenderer surface="storefront" layout={layout} sections={bodySections} data={bag} />
          </div>
        </StorefrontShell>
        </div>
      </TenantPaymentProvider>
      <PublicBotWidget
        tenantId={resolvedTenantId}
        pageContext="storefront"
        hasActivePaymentGateway={tenant?.metadata?.hasActivePaymentGateway ?? false}
      />
    </ProductSingletonProvider>
  );
}
