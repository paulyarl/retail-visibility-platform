import type { SectionDataBag } from '@/lib/page-sections/types';

export function GallerySection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  // Gated by the storefront-gallery capability (canUseGallery merges tier gates +
  // merchant prefs); display mode + limit come from the merchant's gallery settings.
  if (data.galleryState?.canUseGallery === false || !data.photos?.length) return null;

  const heading = (props.heading as string) || 'See What We Carry';
  const limit = data.galleryState?.defaultGalleryLimit || 5;
  const shown = data.photos.slice(0, limit);
  const magazine = data.galleryState?.galleryDisplayMode === 'magazine' && data.galleryState?.canUseMagazineGallery !== false;

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{heading}</h2>
      {magazine ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {shown.map((p: any, i: number) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={p.id || i}
              src={p.public_url || p.url}
              alt={p.alt || `${data.displayName} photo ${i + 1}`}
              loading="lazy"
              className="w-full h-40 sm:h-48 object-cover rounded-lg"
            />
          ))}
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto snap-x pb-2">
          {shown.map((p: any, i: number) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={p.id || i}
              src={p.public_url || p.url}
              alt={p.alt || `${data.displayName} photo ${i + 1}`}
              loading="lazy"
              className="snap-start flex-shrink-0 w-64 h-48 object-cover rounded-lg"
            />
          ))}
        </div>
      )}
    </section>
  );
}
