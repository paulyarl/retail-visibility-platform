import type { SectionDataBag } from '@/lib/page-sections/types';

export function SocialSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  if (data.socialLinks.length === 0) return null;
  const heading = (props.heading as string) || `Follow ${data.displayName}`;

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{heading}</h2>
      <div className="flex flex-wrap gap-3">
        {data.socialLinks.map((link) => (
          <a
            key={link.platform}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 transition-colors"
          >
            {link.platform}
          </a>
        ))}
      </div>
    </section>
  );
}
