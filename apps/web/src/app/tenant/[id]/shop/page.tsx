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

interface ShopPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: ShopPageProps): Promise<Metadata> {
  const { id } = await params;
  const data = await getStorefrontPageData(id);
  if (!data) return { title: 'Shop' };
  const businessName = data.tenant?.metadata?.businessName || data.tenant?.name || 'Store';
  return {
    title: `${businessName} - Shop`,
    description: `Shop ${businessName} — browse our products and ordering options.`,
  };
}

export default async function TenantShopPage({ params }: ShopPageProps) {
  const { id } = await params;
  const data = await getStorefrontPageData(id);
  if (!data) notFound();

  const { tenant, resolvedTenantId } = data;
  const { bag, sp, storefrontOrigin, tenantSlug, businessName, nav, storedSections, layout } =
    await buildStorefrontBag({ id, data });

  const pageConfig = resolveStorefrontPage('shop', storedSections);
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
          currentUrl={`${storefrontOrigin}${sp('/shop')}`}
          nav={nav}
        />

        <StorefrontShell layout={layout} businessName={businessName} homeHref={sp('/')}>
          <SectionRenderer surface="storefront" layout={layout} sections={heroInstances} data={bag} />
          <div className="py-10 space-y-8">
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
