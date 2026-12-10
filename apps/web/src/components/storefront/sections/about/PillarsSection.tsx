import { Heart, Star, Leaf, Package, Award, Users } from 'lucide-react';
import type { SectionDataBag } from '@/lib/page-sections/types';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  heart: Heart,
  star: Star,
  leaf: Leaf,
  package: Package,
  award: Award,
  users: Users,
};

interface PillarItem {
  icon?: string;
  title: string;
  text: string;
}

export function PillarsSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const items = (Array.isArray(props.items) ? props.items : []).filter(
    (i): i is PillarItem => !!i && typeof i === 'object' && typeof (i as PillarItem).title === 'string',
  ).slice(0, 4);
  if (items.length === 0) return null;

  const eyebrow = (props.eyebrow as string) || 'Our Mission';
  const heading = (props.heading as string) || 'What We Stand For';

  return (
    <section className="rounded-xl bg-primary-700 dark:bg-primary-900 p-6 sm:p-8">
      <p className="text-center text-xs font-semibold tracking-widest uppercase text-primary-200 mb-1">{eyebrow}</p>
      <h2 className="text-xl font-bold text-white text-center mb-6">{heading}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item, i) => {
          const Icon = ICONS[item.icon || 'star'] || Star;
          return (
            <div key={i} className="rounded-lg bg-primary-600/50 dark:bg-primary-800/50 border border-primary-500/40 p-5">
              <Icon className="h-6 w-6 text-amber-300 mb-3" />
              <p className="font-semibold text-white mb-1">{item.title}</p>
              <p className="text-sm text-primary-100 leading-relaxed">{item.text}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
