"use client";

import Link from "next/link";
import { Handshake, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

interface OrgAgencyCardProps {
  agencyTier?: string | null;
}

const AGENCY_TIER_LABELS: Record<string, string> = {
  certified: "Certified",
  growth: "Growth",
  strategic: "Strategic",
};

/**
 * Shown on the org dashboard overview when the organization is an agency
 * (organizations_list.metadata.type === 'agency'). Points staff into the
 * partner portal where the agency program actually runs.
 */
export default function OrgAgencyCard({ agencyTier }: OrgAgencyCardProps) {
  const tierLabel = agencyTier ? (AGENCY_TIER_LABELS[agencyTier] ?? agencyTier) : "Certified";

  return (
    <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-5 shadow-sm flex items-center justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg border border-gray-300 dark:border-gray-700 flex items-center justify-center">
          <Handshake className="w-5 h-5 text-gray-600 dark:text-gray-300" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-900 dark:text-white">Agency Partner</span>
            <Badge variant="info" className="text-xs">{tierLabel}</Badge>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This organization is enrolled in the agency partner program. Client roster, consent, billing and integrations live in the partner portal.
          </p>
        </div>
      </div>
      <Link
        href="/partner/app"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-md px-2 py-1"
      >
        Open Partner Portal
        <ExternalLink className="w-4 h-4" />
      </Link>
    </div>
  );
}
