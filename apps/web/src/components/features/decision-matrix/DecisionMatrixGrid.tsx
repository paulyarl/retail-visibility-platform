'use client';

/**
 * DecisionMatrixGrid — interactive surface × buying-mode selector (Slice 6.6).
 *
 * Receives the published/contract-fallback matrix snapshot from the server
 * wrapper. Clicking a surface or mode highlights compatible combinations and
 * dims the rest; compatible cells link their CTA. Unsupported cells render an
 * honest gap — the grid never invents offers (spec §806-810).
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { trackPublicEvent } from '@/lib/analytics';

export interface PublicMatrixOffer {
  kind: 'tier' | 'feature' | 'package';
  ref: string;
  name: string;
  price_cents: number | null;
  billing: string | null;
}

export interface PublicMatrixCell {
  surface_key: string;
  mode_key: string;
  compatibility: 'compatible' | 'unsupported' | 'hidden';
  offer: PublicMatrixOffer | null;
  cta_label: string | null;
  cta_href: string | null;
}

export interface PublicMatrix {
  version: number;
  published_at: string | null;
  source: 'published' | 'contract_fallback';
  surfaces: Array<{ key: string; label: string; description: string | null; sort_order: number }>;
  modes: Array<{ key: string; label: string; description: string | null; is_operational: boolean; sort_order: number }>;
  cells: PublicMatrixCell[];
}

function formatPrice(cents: number | null, billing: string | null): string {
  if (cents == null) return '';
  if (cents === 0) return 'Free';
  const dollars = `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
  if (billing === 'one_time') return `${dollars} once`;
  return `${dollars}/mo`;
}

export default function DecisionMatrixGrid({ matrix }: { matrix: PublicMatrix }) {
  const [selSurface, setSelSurface] = useState<string | null>(null);
  const [selMode, setSelMode] = useState<string | null>(null);

  const cellsFor = useMemo(() => {
    const map = new Map<string, PublicMatrixCell[]>();
    for (const c of matrix.cells) {
      const key = `${c.surface_key}×${c.mode_key}`;
      const group = map.get(key) ?? [];
      group.push(c);
      map.set(key, group);
    }
    return map;
  }, [matrix.cells]);

  const isHighlighted = (surfaceKey: string, modeKey: string) => {
    if (!selSurface && !selMode) return true;
    if (selSurface && selMode) return selSurface === surfaceKey && selMode === modeKey;
    if (selSurface) return selSurface === surfaceKey;
    return selMode === modeKey;
  };

  return (
    <div>
      <p className="mb-4 text-sm text-neutral-500">
        Pick a surface to see how you can get it — or a buying mode to see what it covers.
        {matrix.source === 'contract_fallback' && ' Showing the standard package matrix.'}
      </p>
      <div className="overflow-x-auto">
        <table className="min-w-full border-2 border-neutral-900 text-sm">
          <thead>
            <tr className="border-b-2 border-neutral-900 bg-neutral-50">
              <th className="px-3 py-2 text-left font-semibold text-neutral-700">Surface</th>
              {matrix.modes.map((m) => (
                <th key={m.key} className="px-3 py-2 text-left font-semibold text-neutral-700">
                  <button
                    onClick={() => setSelMode(selMode === m.key ? null : m.key)}
                    className={`rounded px-1 py-0.5 ${selMode === m.key ? 'bg-neutral-900 text-white' : 'hover:bg-neutral-200'}`}
                  >
                    {m.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.surfaces.map((s) => (
              <tr key={s.key} className="border-b border-neutral-200 align-top">
                <td className="px-3 py-2">
                  <button
                    onClick={() => setSelSurface(selSurface === s.key ? null : s.key)}
                    className={`text-left font-semibold ${selSurface === s.key ? 'text-blue-700 underline' : 'text-neutral-900 hover:text-blue-700'}`}
                  >
                    {s.label}
                  </button>
                  {s.description && <div className="mt-0.5 text-xs font-normal text-neutral-500">{s.description}</div>}
                </td>
                {matrix.modes.map((m) => {
                  const group = (cellsFor.get(`${s.key}×${m.key}`) ?? []).filter((c) => c.compatibility !== 'hidden');
                  const lit = isHighlighted(s.key, m.key);
                  if (group.length === 0) {
                    return <td key={m.key} className={`px-3 py-2 ${lit ? '' : 'opacity-40'}`}><span className="text-neutral-300">—</span></td>;
                  }
                  return (
                    <td key={m.key} className={`px-3 py-2 ${lit ? '' : 'opacity-40'}`}>
                      <div className="flex flex-col gap-1.5">
                        {group.map((cell, i) => {
                          if (cell.compatibility === 'unsupported') {
                            return <span key={i} className="text-xs text-neutral-400">Not offered</span>;
                          }
                          const offer = cell.offer;
                          return cell.cta_href ? (
                            <Link
                              key={i}
                              href={cell.cta_href}
                              onClick={() => trackPublicEvent('cta_click', { page: '/features', label: cell.cta_label ?? 'matrix_cell', destination: cell.cta_href ?? '', surface: s.key, mode: m.key })}
                              className="block rounded border border-neutral-300 bg-white px-2 py-1.5 hover:border-neutral-900"
                            >
                              <div className="font-semibold text-neutral-900">{offer?.name ?? cell.cta_label}</div>
                              {offer && <div className="text-xs text-neutral-500">{formatPrice(offer.price_cents, offer.billing)}</div>}
                              {cell.cta_label && <div className="mt-0.5 text-xs font-medium text-blue-700">{cell.cta_label} →</div>}
                            </Link>
                          ) : (
                            <div key={i} className="rounded border border-neutral-300 bg-white px-2 py-1.5">
                              <div className="font-semibold text-neutral-900">{offer?.name ?? '—'}</div>
                              {offer && <div className="text-xs text-neutral-500">{formatPrice(offer.price_cents, offer.billing)}</div>}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
