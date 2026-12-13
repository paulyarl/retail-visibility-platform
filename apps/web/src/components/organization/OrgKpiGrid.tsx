"use client";

import { Package, MapPin, CreditCard, Activity } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { BillingCounters, OrganizationData } from "./types";

interface OrgKpiGridProps {
  billingCounters: BillingCounters | null;
  orgData: OrganizationData;
}

const STATUS_TEXT: Record<string, { label: string; variant: "success" | "warning" | "error" }> = {
  ok: { label: "Healthy", variant: "success" },
  warning: { label: "Attention needed", variant: "warning" },
  at_limit: { label: "At limit", variant: "error" },
};

export default function OrgKpiGrid({ billingCounters, orgData }: OrgKpiGridProps) {
  const data = billingCounters || orgData;
  const tierName = (billingCounters?.subscriptionTier || orgData.subscriptionTier || "No plan")
    .replace(/_/g, " ");
  // fallback reads honestly when no subscription tier resolves
  const health = STATUS_TEXT[orgData.status.overall] ?? { label: orgData.status.overall, variant: "default" as const };

  return (
    <div className="vs-org-strip">
      <div className="vs-org-strip__cell">
        <span className="vs-org-strip__label">
          <MapPin className="w-3.5 h-3.5" /> Locations
        </span>
        <span className="vs-org-strip__value">
          <span className="vs-org-fig">{data.current.totalLocations}</span>
          <span className="vs-org-strip__sub">/ {data.limits.maxLocations}</span>
        </span>
      </div>

      <div className="vs-org-strip__cell">
        <span className="vs-org-strip__label">
          <Package className="w-3.5 h-3.5" /> Total SKUs
        </span>
        <span className="vs-org-strip__value">
          <span className="vs-org-fig">{data.current.totalSKUs.toLocaleString()}</span>
          <span className="vs-org-strip__sub">/ {data.limits.maxTotalSKUs.toLocaleString()}</span>
        </span>
      </div>

      <div className="vs-org-strip__cell">
        <span className="vs-org-strip__label">
          <CreditCard className="w-3.5 h-3.5" /> Subscription
        </span>
        <span className="vs-org-strip__value">{tierName}</span>
      </div>

      <div className="vs-org-strip__cell vs-org-strip__cell--grow">
        <span className="vs-org-strip__label">
          <Activity className="w-3.5 h-3.5" /> Chain Health
        </span>
        <span className="vs-org-strip__value">
          <Badge variant={health.variant}>{health.label}</Badge>
        </span>
      </div>
    </div>
  );
}
