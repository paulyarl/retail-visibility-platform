import FulfillmentOptionsPane from '@/components/storefront/FulfillmentOptionsPane';
import type { SectionDataBag } from '@/lib/page-sections/types';

export function FulfillmentSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const tenantId = data.entity?.id || data.entity?.tenant_id;
  if (!tenantId) return null;

  return (
    <section>
      <FulfillmentOptionsPane tenantId={tenantId} isPublic />
    </section>
  );
}
