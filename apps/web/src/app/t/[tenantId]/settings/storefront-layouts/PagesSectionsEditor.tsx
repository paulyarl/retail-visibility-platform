'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Textarea } from '@/components/ui/Textarea';
import { Switch } from '@/components/ui/Switch';
import { ChevronUp, ChevronDown, ChevronRight, Trash2, Plus, ExternalLink, FileStack, Lock } from 'lucide-react';
import type { SectionMeta } from '@/lib/page-sections/meta';
import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import type { EditableFieldDef, PageConfig, PageKey, SectionInstance, SectionsConfig, SurfaceKey } from '@/lib/page-sections/types';

export interface EditablePageDef {
  key: PageKey;
  label: string;
  anchor?: boolean;
}

interface PagesSectionsEditorProps {
  /** Surface whose page configs + section metadata drive the editor. */
  surface: SurfaceKey;
  sectionMeta: Record<string, SectionMeta>;
  editablePages: EditablePageDef[];
  /** href for the page-preview link (anchor pages have no suffix). */
  previewHref: (pageKey: string, isAnchor: boolean) => string;
  /**
   * Per-section render gates — `locked` greys the row and disables the toggle
   * (tier/capability gate the merchant cannot fix here); `pinned` forces the
   * row ON and blocks removal (tier-gated-off in reverse — e.g. a rail the
   * platform keeps on free plans); a bare `reason` shows a muted hint
   * (e.g. merchant display toggle off in another section).
   */
  sectionGates?: Record<string, { locked?: boolean; pinned?: boolean; reason: string }>;
  value: SectionsConfig | null;
  onChange: (next: SectionsConfig) => void;
}

export default function PagesSectionsEditor({ surface, sectionMeta, editablePages, previewHref, sectionGates, value, onChange }: PagesSectionsEditorProps) {
  const [activePage, setActivePage] = useState(editablePages[0].key);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const page = mergeWithDefaults(surface, activePage, value?.[activePage]);
  // Pinned sections can't be absent from the config — mirror the render-side
  // pin so a stored config that dropped them still shows the row enabled.
  const sections = [...(page.sections || [])];
  if (sectionGates) {
    for (const [key, gate] of Object.entries(sectionGates)) {
      if (!gate?.pinned || !sectionMeta[key]?.pages.includes(activePage)) continue;
      const idx = sections.findIndex((s) => s.key === key);
      if (idx === -1) {
        const tail = sections.findIndex((s) => s.key === 'last-viewed');
        sections.splice(tail === -1 ? sections.length : tail, 0, { key, enabled: true });
      } else if (sections[idx].enabled === false) {
        sections[idx] = { ...sections[idx], enabled: true };
      }
    }
  }
  const activePageDef = editablePages.find((p) => p.key === activePage);
  const isAnchor = !!activePageDef?.anchor;

  const updatePage = (patch: Partial<PageConfig>) => {
    onChange({ ...(value || {}), [activePage]: { ...page, ...patch } });
  };

  const updateSections = (next: SectionInstance[]) => updatePage({ sections: next });

  const updateSection = (index: number, patch: Partial<SectionInstance>) => {
    const next = sections.map((s, i) => (i === index ? { ...s, ...patch } : s));
    updateSections(next);
  };

  const updateProps = (index: number, patch: Record<string, unknown>) => {
    const s = sections[index];
    updateSection(index, { props: { ...(s.props || {}), ...patch } });
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const next = [...sections];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    updateSections(next);
  };

  const addSection = (key: string) => {
    const meta = sectionMeta[key];
    if (!meta) return;
    updateSections([...sections, { key, props: { ...(meta.defaultProps || {}) } }]);
  };

  const availableToAdd = Object.values(sectionMeta).filter(
    (m) => m.pages.includes(activePage) && !sections.some((s) => s.key === m.key),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileStack className="h-5 w-5 text-violet-600" />
          Pages &amp; Sections
        </CardTitle>
        <p className="text-sm text-neutral-500 mt-1">
          Choose which pages your storefront has and what appears on each. The layout above sets the design; this sets the content.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Page tabs */}
        <div className="flex gap-2 border-b border-neutral-200 dark:border-neutral-700 pb-0">
          {editablePages.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setActivePage(p.key)}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                activePage === p.key
                  ? 'border-violet-600 text-violet-700 dark:text-violet-400'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Page settings */}
        <div className="flex flex-wrap items-end gap-4">
          {!isAnchor && (
            <div className="flex items-center gap-2">
              <Switch
                checked={page.enabled}
                onCheckedChange={(v) => updatePage({ enabled: v })}
              />
              <span className="text-sm text-neutral-700 dark:text-neutral-300">Page enabled</span>
            </div>
          )}
          <div className="w-44">
            <Label htmlFor={`label-${activePage}`} className="text-xs">Nav label</Label>
            <Input
              id={`label-${activePage}`}
              value={page.label || ''}
              maxLength={24}
              onChange={(e) => updatePage({ label: e.target.value })}
            />
          </div>
          <div className="flex-1 min-w-[200px]">
            <Label htmlFor={`title-${activePage}`} className="text-xs">Page title (SEO)</Label>
            <Input
              id={`title-${activePage}`}
              value={page.title || ''}
              maxLength={80}
              placeholder={`${activePageDef?.label}`}
              onChange={(e) => updatePage({ title: e.target.value })}
            />
          </div>
          <a
            href={previewHref(activePage, isAnchor)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm text-violet-600 hover:text-violet-700"
          >
            Preview <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Section list */}
        <div className="space-y-2">
          {sections.map((s, i) => {
            const meta = sectionMeta[s.key];
            if (!meta) return null;
            const rowId = `${activePage}-${s.key}-${i}`;
            const isOpen = !!expanded[rowId];
            const enabled = s.enabled !== false;
            const gate = sectionGates?.[s.key];
            const locked = !!gate?.locked;
            const pinned = !!gate?.pinned;
            return (
              <div key={rowId} className={`rounded-lg border ${enabled && !locked ? 'border-neutral-200 dark:border-neutral-700' : 'border-neutral-200 dark:border-neutral-700 opacity-60'}`}>
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <button type="button" onClick={() => setExpanded((e) => ({ ...e, [rowId]: !e[rowId] }))} className="p-1 text-neutral-400 hover:text-neutral-600">
                    <ChevronRight className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-neutral-900 dark:text-white truncate flex items-center gap-1.5">
                      {meta.label}
                      {(locked || pinned) && <Lock className="h-3 w-3 text-amber-500 flex-shrink-0" />}
                    </p>
                    <p className="text-xs text-neutral-500 truncate">{meta.description}</p>
                    {gate && (
                      <p className={`text-xs mt-0.5 ${locked || pinned ? 'text-amber-600' : 'text-neutral-400'}`}>{gate.reason}</p>
                    )}
                  </div>
                  <div className="flex flex-col">
                    <button type="button" onClick={() => moveSection(i, -1)} disabled={i === 0} className="p-0.5 text-neutral-400 hover:text-neutral-600 disabled:opacity-30" aria-label="Move up">
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => moveSection(i, 1)} disabled={i === sections.length - 1} className="p-0.5 text-neutral-400 hover:text-neutral-600 disabled:opacity-30" aria-label="Move down">
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                  <Switch checked={enabled} onCheckedChange={(v) => updateSection(i, { enabled: v })} disabled={locked || pinned} />
                  {!pinned && (
                    <button
                      type="button"
                      onClick={() => updateSections(sections.filter((_, j) => j !== i))}
                      className="p-1.5 text-neutral-400 hover:text-red-600"
                      aria-label={`Remove ${meta.label}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {isOpen && meta.editableFields && meta.editableFields.length > 0 && (
                  <div className="border-t border-neutral-200 dark:border-neutral-700 px-4 py-3 space-y-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-b-lg">
                    {meta.editableFields.map((f) => (
                      <FieldEditor key={f.key} field={f} value={s.props?.[f.key]} onChange={(v) => updateProps(i, { [f.key]: v })} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Add section */}
        {availableToAdd.length > 0 && (
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-neutral-400" />
            <select
              className="text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 px-3 py-1.5"
              value=""
              onChange={(e) => {
                if (e.target.value) addSection(e.target.value);
              }}
            >
              <option value="">Add a section…</option>
              {availableToAdd.map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FieldEditor({ field, value, onChange }: { field: EditableFieldDef; value: unknown; onChange: (v: unknown) => void }) {
  if (field.type === 'items' && field.itemFields) {
    return <ItemsFieldEditor field={field} value={value} onChange={onChange} />;
  }
  const str = typeof value === 'string' ? value : value == null ? '' : String(value);
  return (
    <div>
      <Label className="text-xs">{field.label}</Label>
      {field.type === 'textarea' ? (
        <Textarea value={str} maxLength={field.max} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} rows={3} />
      ) : field.type === 'number' ? (
        <Input type="number" value={str} max={field.max} min={1} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
      ) : (
        <Input value={str} maxLength={field.max} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function ItemsFieldEditor({ field, value, onChange }: { field: EditableFieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
  const max = field.max || 4;

  const setItem = (i: number, patch: Record<string, unknown>) => {
    onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  };

  return (
    <div>
      <Label className="text-xs">{field.label} ({items.length}/{max})</Label>
      <div className="space-y-2 mt-1">
        {items.map((item, i) => (
          <div key={i} className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 space-y-2 bg-white dark:bg-neutral-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500">Card {i + 1}</span>
              <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-neutral-400 hover:text-red-600" aria-label="Remove card">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            {field.itemFields!.map((f) => {
              const v = typeof item[f.key] === 'string' ? (item[f.key] as string) : '';
              return (
                <div key={f.key}>
                  <Label className="text-[11px] text-neutral-400">{f.label}</Label>
                  {f.type === 'textarea' ? (
                    <Textarea value={v} maxLength={f.max} placeholder={f.placeholder} rows={2} onChange={(e) => setItem(i, { [f.key]: e.target.value })} />
                  ) : (
                    <Input value={v} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => setItem(i, { [f.key]: e.target.value })} />
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {items.length < max && (
          <button
            type="button"
            onClick={() => onChange([...items, {}])}
            className="inline-flex items-center gap-1 text-sm text-violet-600 hover:text-violet-700"
          >
            <Plus className="h-3.5 w-3.5" /> Add card
          </button>
        )}
      </div>
    </div>
  );
}
