import TenantMapSection from '@/components/tenant/TenantMapSection';
import GoogleMapEmbed from '@/components/shared/GoogleMapEmbed';
import type { SectionDataBag } from '@/lib/page-sections/types';

export function MapSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  if (!data.mapLocation && !data.contact.address) return null;
  const heading = (props.heading as string) || 'Find Us on the Map';

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
      <div className="p-6 sm:p-8 pb-0 sm:pb-0">
        <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{heading}</h2>
      </div>
      {data.mapLocation ? (
        <TenantMapSection location={data.mapLocation} />
      ) : (
        <GoogleMapEmbed address={data.contact.address!} businessName={data.displayName ?? undefined} height="h-80" showDirections={true} />
      )}
    </section>
  );
}
