"use client";

/**
 * useSeedMatch — debounced unclaimed-seed lookup for the signup wizard.
 *
 * Queries the public places search (`GET /api/public/directory/places/search`)
 * while the owner types their business name, and ranks the results client-side
 * so only a confident match renders the "already listed" claim card.
 *
 * The endpoint is unauthenticated and returns published/invited/claimed seeds;
 * `seedStatus === 'claimed'` rows are dropped here — you can't claim what's
 * already claimed.
 */
import { useEffect, useRef, useState } from 'react';

export interface SeedMatch {
  /** directory_listings_list.id — stored on phase1.seedRef */
  id: string;
  /** directory_presence_seeds.id — the seed-report/request-full-audit key. */
  seedId?: string;
  slug: string;
  businessName: string;
  address: string;
  city: string;
  state: string;
  /** Listing evidence carried from places/search (decided: frontend-only
   *  preview — no endpoint extension; business_hours/secondary_categories
   *  are not returned). */
  logoUrl?: string | null;
  description?: string | null;
  snapEbtReported?: boolean;
  category?: string | null;
  phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

interface PlacesSearchRow {
  id: string;
  slug: string;
  businessName: string;
  address: string;
  city: string;
  state: string;
  seedStatus?: string;
  logoUrl?: string | null;
  description?: string | null;
  snapEbtReported?: boolean;
  category?: string | null;
  phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

const DEBOUNCE_MS = 400;
const MIN_CHARS = 3;

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normWords(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
}

/** Word-overlap score in [0,1] — fraction of query words present in the candidate name. */
function wordOverlap(query: string, name: string): number {
  const q = new Set(normWords(query));
  const n = new Set(normWords(name));
  if (!q.size) return 0;
  let hits = 0;
  q.forEach(w => { if (n.has(w)) hits += 1; });
  return hits / q.size;
}

function sameCity(a: string, b: string): boolean {
  return !!a && !!b && normalize(a) === normalize(b);
}

/**
 * Rank candidates; returns the best row when it clears the confidence bar,
 * else null. Bar: exact normalized-name equality, or ≥75% word overlap with
 * a city match (or no city provided).
 */
function pickMatch(
  rows: PlacesSearchRow[],
  query: string,
  city: string,
): SeedMatch | null {
  const qNorm = normalize(query);
  let best: PlacesSearchRow | null = null;
  let bestScore = 0;

  for (const row of rows) {
    if (row.seedStatus === 'claimed') continue;
    const nameNorm = normalize(row.businessName || '');
    if (!nameNorm) continue;

    let score = 0;
    if (nameNorm === qNorm) {
      score = 1;
    } else {
      const overlap = wordOverlap(query, row.businessName || '');
      const cityOk = !city || sameCity(city, row.city || '');
      if (overlap >= 0.75 && cityOk) score = overlap;
      else if (overlap === 1 && !cityOk) score = 0.6; // name exact-ish, wrong city — not confident
    }

    if (score > bestScore) {
      bestScore = score;
      best = row;
    }
  }

  if (!best || bestScore < 0.75) return null;
  return {
    id: best.id,
    seedId: (best as any).seedId ?? undefined,
    slug: best.slug,
    businessName: best.businessName,
    address: best.address,
    city: best.city,
    state: best.state,
    logoUrl: best.logoUrl ?? null,
    description: best.description ?? null,
    snapEbtReported: best.snapEbtReported === true,
    category: best.category ?? null,
    phone: best.phone ?? null,
    latitude: best.latitude ?? null,
    longitude: best.longitude ?? null,
  };
}

export interface UseSeedMatchResult {
  /** Confident match, or null. */
  match: SeedMatch | null;
  /** Lookup in flight. */
  searching: boolean;
  /** User dismissed the current match — stays dismissed until the query changes. */
  dismissed: boolean;
  dismiss: () => void;
}

export function useSeedMatch(businessName: string, city: string): UseSeedMatchResult {
  const [match, setMatch] = useState<SeedMatch | null>(null);
  const [searching, setSearching] = useState(false);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const query = businessName.trim();
  const cityTrim = city.trim();
  const dismissKey = `${normalize(query)}|${normalize(cityTrim)}`;

  useEffect(() => {
    if (query.length < MIN_CHARS) {
      setMatch(null);
      setSearching(false);
      return;
    }

    setSearching(true);
    const seq = ++requestSeq.current;
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q: query, perPage: '5' });
        if (cityTrim) qs.set('city', cityTrim);
        const res = await fetch(`/api/public/directory/places/search?${qs.toString()}`);
        if (!res.ok) throw new Error(`search ${res.status}`);
        const data = await res.json();
        if (seq !== requestSeq.current) return; // stale response
        const rows: PlacesSearchRow[] = data?.data?.places ?? data?.places ?? [];
        setMatch(pickMatch(rows, query, cityTrim));
      } catch {
        if (seq === requestSeq.current) setMatch(null); // lookup failure → no card, never blocks signup
      } finally {
        if (seq === requestSeq.current) setSearching(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, cityTrim]);

  return {
    match: dismissedKey === dismissKey ? null : match,
    searching,
    dismissed: dismissedKey === dismissKey,
    dismiss: () => setDismissedKey(dismissKey),
  };
}
