"use client";

import { useEffect } from 'react';
import { trackBehaviorClient } from '@/utils/behaviorTracking';
import { recordBoostClick } from '@/lib/shelf-boost';

interface ProductViewTrackerProps {
  productId: string;
  tenantId: string;
  productName?: string;
  categoryId?: string | null;
}

export function ProductViewTracker({ productId, tenantId, productName, categoryId }: ProductViewTrackerProps) {
  useEffect(() => {
    // Track product view for recommendations
    trackBehaviorClient({
      entityType: 'product',
      entityId: productId,
      entityName: productName,
      context: {
        tenant_id: tenantId,
        category_id: categoryId
      },
      pageType: 'product_page'
    });

    // Shelf Boost attribution — a boosted card carries ?ref=boost on its link.
    if (new URLSearchParams(window.location.search).get('ref') === 'boost') {
      recordBoostClick(productId);
    }
  }, [productId, tenantId, productName, categoryId]);

  return null; // This component doesn't render anything
}
