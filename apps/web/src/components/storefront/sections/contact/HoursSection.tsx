import { Clock } from 'lucide-react';
import BusinessHoursCollapsible from '@/components/storefront/BusinessHoursCollapsible';
import type { SectionDataBag } from '@/lib/page-sections/types';

export function HoursSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  if (!data.hours) return null;
  const heading = (props.heading as string) || 'Our Store Hours';

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4 flex items-center gap-2">
        <Clock className="h-5 w-5 text-primary-600" />
        {heading}
      </h2>
      <BusinessHoursCollapsible businessHours={data.hours} tenantId={data.tenantId} />
    </section>
  );
}
