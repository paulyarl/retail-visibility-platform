'use client';

import { useState, useEffect, useMemo } from 'react';
import { useDirectoryCategories } from '@/hooks/directory/useDirectoryCategories';

export interface MergedCategory {
  name: string;
  slug: string;
}

/**
 * The full category vocabulary: platform_categories merged with registered
 * labels from mkt_service_categories_list — the same merge
 * DirectoryCategorySelectorAdapter performs (e.g. "Burmese Grocery Store"
 * is registered-only). Tries the admin-authed service-categories endpoint
 * first, falls back to the public vocab read.
 */
export function useMergedCategoryVocab(): { categories: MergedCategory[]; loading: boolean } {
  const { categories: platformCategories, loading } = useDirectoryCategories();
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

  return { categories, loading };
}
