"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Loader2 } from "lucide-react";
import {
  visibilityStateService,
  type VisibilityBadge,
  type VisibilityStateData,
} from "@/services/VisibilityStateSingletonService";

interface VisibilityStateStripProps {
  tenantId: string;
}

const STATUS_DOT: Record<VisibilityBadge["status"], string> = {
  ok: "bg-emerald-500",
  warning: "bg-amber-500",
  inactive: "bg-gray-300",
  blocked: "bg-rose-500",
};

const STATUS_TEXT: Record<VisibilityBadge["status"], string> = {
  ok: "text-gray-700 dark:text-gray-300",
  warning: "text-gray-700 dark:text-gray-300",
  inactive: "text-gray-400",
  blocked: "text-gray-700 dark:text-gray-300",
};

function Badge({ badge }: { badge: VisibilityBadge }) {
  const inner = (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${STATUS_DOT[badge.status]}`} aria-hidden />
      <span className={`text-xs font-medium ${STATUS_TEXT[badge.status]}`}>{badge.label}</span>
      {badge.detail && (
        <span className="text-xs text-gray-400 truncate max-w-[16rem]">{badge.detail}</span>
      )}
    </span>
  );

  if (badge.link) {
    return (
      <Link
        href={badge.link}
        className="inline-flex items-center rounded px-1 py-0.5 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors"
      >
        {inner}
      </Link>
    );
  }
  return inner;
}

/**
 * Visibility-state strip — live operational truth adjacent to the
 * plan-summary (entitlement) layer. Spec §15.4: badges are evidence-backed,
 * deep-linkable, and never ahead of operational truth.
 */
export default function VisibilityStateStrip({ tenantId }: VisibilityStateStripProps) {
  const [data, setData] = useState<VisibilityStateData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenantId) return;
    let mounted = true;
    setLoading(true);

    visibilityStateService.getVisibilityState(tenantId).then((result) => {
      if (mounted) {
        setData(result);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
    };
  }, [tenantId]);

  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-gray-500">Visibility</CardTitle>
        </CardHeader>
        <CardContent>
          <Loader2 className="w-4 h-4 text-gray-300 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  if (!data || data.badges.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-gray-500">Visibility</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {data.badges.map((badge) => (
            <Badge key={badge.key} badge={badge} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
