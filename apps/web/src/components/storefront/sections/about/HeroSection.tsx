import type { SectionDataBag } from '@/lib/page-sections/types';

function firstSentence(text: string | null): string | null {
  if (!text) return null;
  const m = text.match(/^[^.!?\n]{10,160}[.!?]?/);
  return m ? m[0].trim() : null;
}

function heroContent(data: SectionDataBag, props: Record<string, unknown>) {
  return {
    eyebrow: (props.eyebrow as string) || 'Our Story',
    heading: (props.heading as string) || `Welcome to ${data.displayName}`,
    tagline:
      (props.tagline as string) ||
      data.profile?.seo_title ||
      firstSentence(data.description),
  };
}

function LogoMark({ data, sizeClass, textClass }: { data: SectionDataBag; sizeClass: string; textClass: string }) {
  return data.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={data.logoUrl} alt={data.displayName} className={`${sizeClass} w-auto object-contain`} />
  ) : (
    <div className={`${sizeClass} aspect-square rounded-full bg-primary-600 flex items-center justify-center`}>
      <span className={`text-white font-bold ${textClass}`}>{data.displayName.charAt(0).toUpperCase()}</span>
    </div>
  );
}

export function HeroSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const { eyebrow, heading, tagline } = heroContent(data, props);

  return (
    <div className="bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col items-center text-center">
        <div className="mb-4">
          <LogoMark data={data} sizeClass="h-20" textClass="text-3xl" />
        </div>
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

/** Editorial hero — left-aligned, oversized serif headline, banner side-panel. */
export function HeroEditorialSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const { eyebrow, heading, tagline } = heroContent(data, props);

  return (
    <div className="border-b border-neutral-200 dark:border-neutral-800">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 grid gap-10 sm:grid-cols-[1fr_auto] sm:items-center">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-600 dark:text-primary-400">
            {eyebrow}
          </span>
          <h1 className="mt-4 font-serif text-4xl sm:text-5xl leading-tight text-neutral-900 dark:text-white">
            {heading}
          </h1>
          {tagline && (
            <p className="mt-5 text-lg text-neutral-600 dark:text-neutral-400 max-w-xl leading-relaxed">{tagline}</p>
          )}
          {data.category && (
            <span className="mt-6 inline-flex items-center border-b-2 border-primary-500 pb-0.5 text-sm font-medium text-neutral-700 dark:text-neutral-300">
              {data.category}
            </span>
          )}
        </div>
        {data.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.logoUrl} alt={data.displayName} className="hidden sm:block h-28 w-auto object-contain" />
        )}
      </div>
      {data.bannerUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.bannerUrl} alt="" className="w-full h-56 sm:h-72 object-cover" />
      )}
    </div>
  );
}

/** Immersive hero — full-bleed dark band, banner as backdrop. */
export function HeroImmersiveSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const { eyebrow, heading, tagline } = heroContent(data, props);

  return (
    <div className="relative overflow-hidden bg-neutral-950 border-b border-neutral-800">
      {data.bannerUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={data.bannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/70 to-transparent" />
        </>
      )}
      <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 flex flex-col items-center text-center">
        <div className="mb-6">
          <LogoMark data={data} sizeClass="h-24" textClass="text-4xl" />
        </div>
        <span className="text-xs font-semibold uppercase tracking-[0.25em] text-primary-400">
          {eyebrow}
        </span>
        <h1 className="mt-4 text-4xl sm:text-5xl font-bold text-white tracking-tight">{heading}</h1>
        {tagline && (
          <p className="mt-5 text-lg text-neutral-300 max-w-2xl leading-relaxed">{tagline}</p>
        )}
        {data.category && (
          <span className="mt-6 inline-flex items-center rounded-full border border-neutral-700 bg-neutral-900/60 px-4 py-1.5 text-xs font-semibold text-neutral-300">
            {data.category}
          </span>
        )}
      </div>
    </div>
  );
}
