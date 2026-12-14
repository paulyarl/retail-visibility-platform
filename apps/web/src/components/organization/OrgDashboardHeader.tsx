"use client";

import Link from "next/link";
import { Building2, RefreshCw, ChevronLeft } from "lucide-react";
import { Button } from "@mantine/core";
import { Badge } from "@/components/ui/Badge";

interface OrgDashboardHeaderProps {
  orgName: string;
  organizationId: string;
  tier?: string;
  /** True when this org is an agency partner (metadata.type === 'agency'). */
  isAgency?: boolean;
  /** Agency rung (certified | growth | strategic) from org metadata. */
  agencyTier?: string | null;
  onRefresh?: () => void;
  refreshing?: boolean;
}

export default function OrgDashboardHeader({
  orgName,
  organizationId,
  tier,
  isAgency,
  agencyTier,
  onRefresh,
  refreshing,
}: OrgDashboardHeaderProps) {
  return (
    <header className="bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/settings"
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <ChevronLeft className="w-5 h-5 text-gray-500" />
            </Link>
            <div className="w-9 h-9 rounded-lg border border-gray-300 dark:border-gray-700 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-gray-600 dark:text-gray-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-gray-900 dark:text-white">
                {orgName}
              </h1>
              <div className="flex items-center gap-2">
                {tier && (
                  <Badge variant="default" className="text-xs">
                    {tier.replace(/_/g, " ")}
                  </Badge>
                )}
                {isAgency && (
                  <Badge variant="info" className="text-xs">
                    {agencyTier
                      ? `${agencyTier.charAt(0).toUpperCase() + agencyTier.slice(1)} partner`
                      : "Certified partner"}
                  </Badge>
                )}
                <span className="text-xs text-gray-400 font-mono">{organizationId}</span>
              </div>
            </div>
          </div>

          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              className="vs-org-icon-btn"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
