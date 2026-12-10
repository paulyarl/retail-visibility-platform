import type { SectionDataBag } from '@/lib/page-sections/types';

function firstSentence(text: string | null): string | null {
  if (!text) return null;
  const m = text.match(/^[^.!?\n]{10,160}[.!?]?/);
  return m ? m[0].trim() : null;
}

export function HeroSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const eyebrow = (props.eyebrow as string) || 'Our Story';
  const heading = (props.heading as string) || `Welcome to ${data.displayName}`;
  const tagline =
    (props.tagline as string) ||
    data.profile?.seo_title ||
    firstSentence(data.description);

  return (
    <div className="bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col items-center text-center">
        {data.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.logoUrl} alt={data.displayName} className="h-20 w-auto object-contain mb-4" />
        ) : (
          <div className="w-20 h-20 rounded-full bg-primary-600 flex items-center justify-center mb-4">
            <span className="text-white font-bold text-3xl">{data.displayName.charAt(0).toUpperCase()}</span>
          </div>
        )}
        <span className="inline-flex items-center rounded-full bg-primary-50 dark:bg-primary-900/30 border border-primary-200 dark:border-primary-800 px-3 py-1 text-xs font-semibold text-primary-700 dark:text-primary-300 mb-3">
          {eyebrow}
        </span>
        <h1 className="text-3xl font-bold text-neutral-900 dark:text-white">{heading}</h1>
        {tagline && (
          <p className="mt-3 text-neutral-600 dark:text-neutral-300 max-w-2xl">{tagline}</p>
        )}
        {data.category && (
          <span className="mt-3 inline-flex items-center rounded-full bg-primary-50 dark:bg-primary-900/30 border border-primary-200 dark:border-primary-800 px-3 py-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
            {data.category}
          </span>
        )}
      </div>
      {data.bannerUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.bannerUrl} alt="" className="w-full max-h-64 object-cover" />
      )}
    </div>
  );
}
