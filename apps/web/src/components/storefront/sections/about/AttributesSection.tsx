import ListingAttributeSections from '@/components/directory/ListingAttributeSections';
import type { SectionDataBag } from '@/lib/page-sections/types';

/**
 * Attributes section — owner-confirmed + reported listing attributes on the
 * merchant's own storefront. Reuses the directory partition component so the
 * carried/features/reported split and provenance labels stay identical
 * across surfaces. No claimUrl — this is the merchant's owned surface.
 *
 * The rendered chips double as machine-readable signal for audit scans:
 * what the storefront displays is what the next business_analysis reads.
 * One renderer per layout family — tones map 1:1.
 */

export function AttributesSection({ data }: { data: SectionDataBag; props: Record<string, unknown> }) {
  return <ListingAttributeSections attributes={data.attributes} tone="classic" />;
}

export function AttributesEditorialSection({ data }: { data: SectionDataBag; props: Record<string, unknown> }) {
  return <ListingAttributeSections attributes={data.attributes} tone="editorial" />;
}

export function AttributesImmersiveSection({ data }: { data: SectionDataBag; props: Record<string, unknown> }) {
  return <ListingAttributeSections attributes={data.attributes} tone="immersive" />;
}
