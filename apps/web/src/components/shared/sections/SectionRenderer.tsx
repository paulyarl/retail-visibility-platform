/**
 * SectionRenderer — dumb iterator over a merged page config.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.6
 * Server component: client sections are leaves inside renderers.
 */

import { resolveSectionRenderer } from '@/lib/page-sections/registry';
import type { SectionDataBag, SectionInstance, SurfaceKey } from '@/lib/page-sections/types';

interface SectionRendererProps {
  surface: SurfaceKey;
  layout: string;
  sections: SectionInstance[];
  data: SectionDataBag;
}

export function SectionRenderer({ surface, layout, sections, data }: SectionRendererProps) {
  return (
    <>
      {sections.map((instance, i) => {
        if (instance.enabled === false) return null;
        const Renderer = resolveSectionRenderer(surface, instance.key, layout);
        if (!Renderer) return null; // unknown key — never crash a public page
        return <Renderer key={`${instance.key}-${i}`} data={data} props={instance.props || {}} />;
      })}
    </>
  );
}
