'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useMergedCategoryVocab } from '@/hooks/directory/useMergedCategoryVocab';
import { ChevronDown, X } from 'lucide-react';

interface CategorySearchSelectProps {
  /** Selected category display name, or '' for none. */
  value: string;
  onChange: (categoryName: string) => void;
  disabled?: boolean;
  placeholder?: string;
  /** When true, typing a name that isn't in the vocab offers a "Use '<term>'"
      row so operators can introduce a new market category. */
  allowCreateNew?: boolean;
  /** Extra entries merged into the dropdown ahead of the vocab (e.g. categories
      that already have intelligence profiles but aren't in either vocab source). */
  extraOptions?: string[];
  id?: string;
}

/**
 * Single-select searchable category dropdown backed by the full merged
 * category vocabulary (platform_categories + registered labels) — the same
 * universe the merchant directory settings category selector uses.
 */
export default function CategorySearchSelect({
  value,
  onChange,
  disabled = false,
  placeholder = 'Search categories…',
  allowCreateNew = false,
  extraOptions = [],
  id,
}: CategorySearchSelectProps) {
  const { categories, loading } = useMergedCategoryVocab();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const allNames = useMemo(() => {
    const names = categories.map((c) => c.name);
    const seen = new Set(names.map((n) => n.toLowerCase()));
    const extras = extraOptions.filter((n) => n && !seen.has(n.toLowerCase()));
    return { extras, vocab: names };
  }, [categories, extraOptions]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const match = (n: string) => !term || n.toLowerCase().includes(term);
    return {
      extras: allNames.extras.filter(match),
      vocab: allNames.vocab.filter(match).slice(0, 15),
    };
  }, [allNames, search]);

  const exactMatch = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return false;
    return allNames.vocab.some((n) => n.toLowerCase() === term)
      || allNames.extras.some((n) => n.toLowerCase() === term);
  }, [allNames, search]);

  const select = (name: string) => {
    onChange(name);
    setSearch('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative" id={id}>
      {value ? (
        <div className="flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-sm">
          <span className="flex-1 font-medium text-blue-900 dark:text-blue-100">{value}</span>
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="text-blue-500 hover:text-blue-800"
            >
              <X size={14} />
            </button>
          )}
        </div>
      ) : (
        <div
          className={`flex items-center gap-1 px-3 py-2 border border-gray-300 rounded-lg bg-white dark:bg-gray-700 ${
            disabled ? 'opacity-50' : 'cursor-text'
          }`}
          onClick={() => !disabled && setOpen(true)}
        >
          <input
            type="text"
            value={search}
            disabled={disabled}
            onChange={(e) => {
              setSearch(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={placeholder}
            className="flex-1 text-sm bg-transparent focus:outline-none"
          />
          <ChevronDown size={14} className="text-gray-400 shrink-0" />
        </div>
      )}
      {open && !value && !disabled && (
        <div className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg">
          {loading ? (
            <div className="px-3 py-2 text-xs text-gray-400">Loading categories…</div>
          ) : (
            <>
              {filtered.extras.map((n) => (
                <button
                  key={`x-${n}`}
                  type="button"
                  onClick={() => select(n)}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/20 text-gray-700 dark:text-gray-200"
                >
                  {n}
                </button>
              ))}
              {filtered.vocab.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => select(n)}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/20 text-gray-700 dark:text-gray-200"
                >
                  {n}
                </button>
              ))}
              {filtered.extras.length === 0 && filtered.vocab.length === 0 && !allowCreateNew && (
                <div className="px-3 py-2 text-xs text-gray-400">No matching categories</div>
              )}
              {allowCreateNew && search.trim() && !exactMatch && (
                <button
                  type="button"
                  onClick={() => select(search.trim())}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-emerald-50 dark:hover:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border-t border-gray-100 dark:border-gray-700"
                >
                  Use &quot;{search.trim()}&quot; — new market category
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
