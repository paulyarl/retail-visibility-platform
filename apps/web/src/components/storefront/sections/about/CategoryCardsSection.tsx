import { Package, ArrowRight } from 'lucide-react';
import type { SectionDataBag } from '@/lib/page-sections/types';

export function CategoryCardsSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const heading = (props.heading as string) || 'What We Carry';
  const maxCards = Math.min((props.maxCards as number) || 4, 8);
  const categories = (data.categories || []).slice(0, maxCards);
  if (categories.length === 0) return null;

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{heading}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {categories.map((cat) => (
          <a
            key={cat.id}
            href={data.pathFor(`/?category=${encodeURIComponent(cat.slug)}`)}
            className="group rounded-lg border border-neutral-200 dark:border-neutral-700 p-4 hover:border-primary-400 dark:hover:border-primary-600 hover:shadow-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 active:bg-neutral-50 dark:active:bg-neutral-700/50"
          >
            <Package className="h-5 w-5 text-primary-600 mb-2" />
            <p className="font-semibold text-neutral-900 dark:text-white group-hover:text-primary-600 dark:group-hover:text-primary-400">
              {cat.name}
            </p>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">{cat.productCount} items</p>
          </a>
        ))}
      </div>
      <div className="mt-6 text-center">
        <a
          href={data.pathFor('/')}
          className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 active:bg-primary-800"
        >
          Browse All Products
          <ArrowRight className="h-4 w-4" />
        </a>
      </div>
    </section>
  );
}
