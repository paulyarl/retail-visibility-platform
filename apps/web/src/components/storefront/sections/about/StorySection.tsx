import { MapPin } from 'lucide-react';
import type { SectionDataBag } from '@/lib/page-sections/types';

export function StorySection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const heading = (props.heading as string) || 'Our Story';
  const image = data.photos?.[0]?.public_url || data.photos?.[0]?.url || data.bannerUrl || data.logoUrl;

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        <div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{heading}</h2>
          {data.description ? (
            <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">{data.description}</p>
          ) : (
            <p className="text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {data.displayName} hasn&apos;t shared its story yet — check back soon, or browse the store in the meantime.
            </p>
          )}
          {data.contact.address && (
            <p className="mt-4 flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
              <MapPin className="h-4 w-4 text-primary-600" />
              {data.contact.address}
            </p>
          )}
        </div>
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={data.displayName}
            loading="lazy"
            className="w-full h-64 object-cover rounded-lg bg-neutral-100 dark:bg-neutral-700"
          />
        )}
      </div>
    </section>
  );
}
