import { Clock } from 'lucide-react';
import BusinessHoursCollapsible from '@/components/storefront/BusinessHoursCollapsible';
import type { SectionDataBag } from '@/lib/page-sections/types';

export function HoursSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  if (!data.hours) return null;
  const heading = (props.heading as string) || 'Store Status';

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <h2 className="vs-section-plaque text-sm mb-4 gap-2">
        <Clock className="h-4 w-4 text-primary-600" />
        {heading}
      </h2>
      <BusinessHoursCollapsible businessHours={data.hours} tenantId={data.tenantId} />
    </section>
  );
}
