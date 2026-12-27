'use client';

/**
 * DirectoryHero — gradient band with title, subtitle, search bar, and stat chips.
 *
 * Props: { totalStores, totalCategories, openNowCount }
 * Embeds DirectorySearchBar (Task 2).
 * appearance prop changes density/typography for variant skins.
 */

import { Store, Tag, Clock } from 'lucide-react';
import Link from 'next/link';
import DirectorySearchBar from './DirectorySearchBar';
import type { DirectoryLayoutKey } from './types';

interface DirectoryHeroProps {
  totalStores: number;
  totalCategories: number;
  openNowCount?: number;
  appearance?: DirectoryLayoutKey;
}

export default function DirectoryHero({
  totalStores,
  totalCategories,
  openNowCount,
  appearance = 'discovery',
}: DirectoryHeroProps) {
  const isEditorial = appearance === 'editorial';

  return (
    <section
      className={`relative overflow-hidden ${
        isEditorial ? 'min-h-[420px]' : 'min-h-[280px]'
      } bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 text-white`}
      aria-label="Directory hero"
    >
      {/* Decorative gradient orbs */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-400/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-indigo-400/20 rounded-full blur-3xl" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="max-w-3xl mx-auto text-center">
          <h1
            className={`font-bold tracking-tight mb-3 ${
              isEditorial ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
            }`}
          >
            Find nearby stores and services
          </h1>
          <p className="text-lg text-white/80 mb-5">
            Search local businesses, see what they offer, and choose the right place before you go.
          </p>

          {/* Primary surface switcher — stores browse vs. the live product
              projection shelf (/directory/products). */}
          <nav
            aria-label="Directory view"
            className="vs-directory-switcher inline-flex items-center rounded-xl border border-white/25 bg-white/10 p-1 mb-8 backdrop-blur-sm"
          >
            <span
              aria-current="page"
              className="px-4 py-1.5 rounded-lg bg-white text-blue-700 text-sm font-semibold shadow-xs"
            >
              Stores
            </span>
            <Link
              href="/directory/products"
              className="px-4 py-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/10 text-sm font-medium transition-colors"
            >
              Products on the Map
            </Link>
          </nav>

          {/* Unified search bar */}
          <div className="max-w-2xl mx-auto mb-6">
            <DirectorySearchBar appearance={appearance} />
          </div>

          {/* Stat chips */}
          <div
            className="flex items-center justify-center gap-3 sm:gap-6 flex-wrap min-h-[28px]"
            aria-label="Directory stats"
          >
            <StatChip
              icon={<Store className="w-4 h-4" />}
              value={totalStores.toLocaleString()}
              label="stores"
            />
            <StatChip
              icon={<Tag className="w-4 h-4" />}
              value={totalCategories.toLocaleString()}
              label="categories"
            />
            {openNowCount !== undefined && openNowCount > 0 && (
              <StatChip
                icon={<Clock className="w-4 h-4" />}
                value={openNowCount.toLocaleString()}
                label="open now"
                accent
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function StatChip({
  icon,
  value,
  label,
  accent,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={accent ? 'text-emerald-300' : 'text-white/70'}>
        {icon}
      </span>
      <span className="font-semibold text-white">{value}</span>
      <span className="text-white/70">{label}</span>
    </div>
  );
}
