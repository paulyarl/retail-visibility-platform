'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useDirectoryCategories } from '@/hooks/directory/useDirectoryCategories';
import { X, ChevronDown } from 'lucide-react';

interface CategoryScopePickerProps {
  /** Selected entries — lowercase category names, slugs, or legacy custom strings. Empty = universal. */
  value: string[];
  onChange: (entries: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Compact multi-select category picker backed by the platform category
 * vocabulary — the same source as the merchant directory settings category
 * selector. Selected entries render as removable chips; the dropdown filters
 * as you type. Entries that don't match a known platform category (legacy
 * freeform rows) are preserved as-is so no existing scoping is lost.
 */
export default function CategoryScopePicker({
  value,
  onChange,
  disabled = false,
  placeholder = 'Search categories…',
}: CategoryScopePickerProps) {
  const { categories: platformCategories, loading } = useDirectoryCategories();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // The full category vocabulary is platform_categories + registered labels
  // in mkt_service_categories_list (the merchant-facing selector merges both
  // the same way — e.g. "Burmese Grocery Store" is registered-only). The
  // admin service-categories endpoint is authed; fall back to the public
  // vocab read so the picker still works wherever it renders.
  const [vocabLabels, setVocabLabels] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const m = await import('@/services/MarketingOpsService');
        const rows = await m.default.getServiceCategories();
        if (!cancelled) setVocabLabels((rows ?? []).map((r: any) => r.label).filter(Boolean));
        return;
      } catch { /* admin endpoint unreachable — fall through */ }
      try {
        const m = await import('@/services/PlacesBrowsePublicService');
        const rows = await m.default.getCategoryVocab();
        if (!cancelled) setVocabLabels((rows ?? []).map((r) => r.label).filter(Boolean));
      } catch { /* no vocab available */ }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  // Merge both sources, deduped by normalized name — mirrors
  // DirectoryCategorySelectorAdapter.
  const categories = useMemo(() => {
    const merged = platformCategories.map((c) => ({ name: c.name, slug: c.slug }));
    const seen = new Set(merged.map((c) => c.name.trim().toLowerCase()));
    for (const label of vocabLabels) {
      const name = label.trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      merged.push({ name, slug: name });
    }
    return merged.sort((a, b) => a.name.localeCompare(b.name));
  }, [platformCategories, vocabLabels]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const byLowerName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.name.toLowerCase(), c.name);
      if (c.slug) map.set(c.slug.toLowerCase(), c.name);
    }
    return map;
  }, [categories]);

  const displayFor = (entry: string) => byLowerName.get(entry.toLowerCase()) || entry;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const selected = new Set(value.map((v) => v.toLowerCase()));
    return categories
      .filter((c) => !term || c.name.toLowerCase().includes(term))
      .filter((c) => !selected.has(c.name.toLowerCase()) && !selected.has(c.slug.toLowerCase()))
      .slice(0, 12);
  }, [categories, search, value]);

  const add = (categoryName: string) => {
    const entry = categoryName.trim().toLowerCase();
    if (!entry) return;
    if (value.some((v) => v.toLowerCase() === entry)) return;
    onChange([...value, entry]);
    setSearch('');
  };

  const remove = (entry: string) => {
    onChange(value.filter((v) => v !== entry));
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex flex-wrap items-center gap-1 border border-gray-300 dark:border-gray-600 rounded-md px-2 py-1 bg-white dark:bg-gray-700 min-h-[34px] ${
          disabled ? 'opacity-50' : 'cursor-text'
        }`}
        onClick={() => !disabled && setOpen(true)}
      >
        {value.map((entry) => (
          <span
            key={entry}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs"
          >
            {displayFor(entry)}
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  remove(entry);
                }}
                className="text-blue-400 hover:text-blue-700"
              >
                <X size={11} />
              </button>
            )}
          </span>
        ))}
        <input
          type="text"
          value={search}
          disabled={disabled}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={value.length === 0 ? placeholder : ''}
          className="flex-1 min-w-[80px] px-1 py-0.5 text-xs bg-transparent focus:outline-none"
        />
        <ChevronDown size={12} className="text-gray-400 shrink-0" />
      </div>
      {open && !disabled && (
        <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg">
          {loading ? (
            <div className="px-3 py-2 text-xs text-gray-400">Loading categories…</div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-2 text-xs text-gray-400">
              {search.trim() ? 'No matching categories' : 'All categories selected'}
            </div>
          ) : (
            filtered.map((c) => (
              <button
                key={c.slug || c.name}
                type="button"
                onClick={() => add(c.name)}
                className="w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 dark:hover:bg-blue-900/20 text-gray-700 dark:text-gray-200"
              >
                {c.name}
              </button>
            ))
          )}
          {!loading && value.length === 0 && !search.trim() && (
            <div className="px-3 py-1.5 text-[11px] text-gray-400 border-t border-gray-100 dark:border-gray-700">
              Empty scope = applies to all categories
            </div>
          )}
        </div>
      )}
    </div>
  );
}
