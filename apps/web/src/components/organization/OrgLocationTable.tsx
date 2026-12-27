"use client";

import Link from "next/link";
import { Crown, ChevronLeft, ChevronRight, Package, Download, Layers, Wrench, MapPin, LayoutDashboard, Handshake } from "lucide-react";
import { Button } from "@mantine/core";
import type { OrganizationData } from "./types";
import { orgLocationLabels } from "./types";
import type { OrgProductMix } from "@/services/OrgCapabilityService";

interface OrgLocationTableProps {
  locations: OrganizationData["locationBreakdown"];
  heroLocation?: OrganizationData["locationBreakdown"][0];
  maxTotalSKUs: number;
  currentPage: number;
  locationsPerPage: number;
  onPageChange: (page: number) => void;
  productMix?: OrgProductMix | undefined;
  organizationId?: string | null;
  /** Partner Voice Guide — on an agency org the tenant list is the client
   *  roster, so the table reads "Client"/"clients" instead of locations. */
  isAgency?: boolean;
}

const MIX_ICONS: Record<string, typeof Package> = {
  digital: Download,
  hybrid: Layers,
  service: Wrench,
  physical: Package,
};

export default function OrgLocationTable({
  locations,
  heroLocation,
  maxTotalSKUs,
  currentPage,
  locationsPerPage,
  onPageChange,
  productMix,
  organizationId,
  isAgency,
}: OrgLocationTableProps) {
  const sorted = [...locations].sort((a, b) => b.skuCount - a.skuCount);
  const labels = orgLocationLabels(locations);
  const totalPages = Math.ceil(sorted.length / locationsPerPage);
  const paginated = sorted.slice((currentPage - 1) * locationsPerPage, currentPage * locationsPerPage);

  return (
    <div className="vs-org-panel p-0">
      <div className="vs-org-panel__head px-5">
        <span className="vs-org-panel__title">{isAgency ? "Client Roster" : "Location Breakdown"}</span>
        <span className="text-sm text-gray-400 ml-auto">
          {sorted.length} {isAgency ? "client" : "location"}{sorted.length !== 1 ? "s" : ""}
        </span>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-12 px-5">
          <p className="text-gray-500 dark:text-gray-400">
            {isAgency
              ? "No clients on this roster yet — invite merchants from the partner portal."
              : "No locations in this organization"}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="vs-org-table">
              <thead>
                <tr>
                  <th>{isAgency ? "Client" : "Location"}</th>
                  <th>SKUs</th>
                  <th>Pool share</th>
                  <th>Mix</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((location) => {
                  const isHero = location.tenantId === heroLocation?.tenantId;
                  const pct = maxTotalSKUs > 0 ? (location.skuCount / maxTotalSKUs) * 100 : 0;
                  const mix = productMix?.perLocation
                    ?.find((pl) => pl.tenantId === location.tenantId)
                    ?.mix.filter((m) => m.count > 0);

                  return (
                    <tr key={location.tenantId}>
                      <td>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="font-semibold text-gray-900 dark:text-white"
                            title={labels.get(location.tenantId)
                              ? `${location.tenantName} — ${labels.get(location.tenantId)}`
                              : undefined}
                          >
                            {location.tenantName}
                            {labels.get(location.tenantId) && (
                              <span className="font-normal text-gray-400 dark:text-gray-500">
                                {" "}— {labels.get(location.tenantId)}
                              </span>
                            )}
                          </span>
                          {isHero && (
                            <span className="vs-org-chip vs-org-chip--amber">
                              <Crown className="w-3 h-3" />
                              Hero
                            </span>
                          )}
                          {location.metadata?.managedByAgency && (
                            <span
                              className="vs-org-chip vs-org-chip--blue"
                              title={isAgency
                                ? "Your agency manages this client"
                                : `Managed by agency ${location.metadata.agencyOrgId ?? ""}`.trim()}
                            >
                              <Handshake className="w-3 h-3" />
                              {isAgency ? "Managed" : "Agency"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="vs-org-fig">{location.skuCount.toLocaleString()}</span>
                      </td>
                      <td>
                        <span className="vs-org-meter" title={`${pct.toFixed(1)}% of total pool`}>
                          <span style={{ width: `${Math.min(pct, 100)}%` }} />
                        </span>
                        <span className="vs-org-fig text-xs text-gray-500 ml-2">
                          {pct.toFixed(1)}%
                        </span>
                      </td>
                      <td>
                        {mix && mix.length > 0 && (
                          <span className="inline-flex items-center gap-2">
                            {mix.map((m) => {
                              const Icon = MIX_ICONS[m.productType] ?? Package;
                              return (
                                <span
                                  key={m.productType}
                                  className="inline-flex items-center gap-1 text-xs text-gray-500"
                                  title={`${m.productType}: ${m.count}`}
                                >
                                  <Icon className="w-3 h-3" />
                                  <span className="vs-org-fig">{m.count}</span> {m.productType}
                                </span>
                              );
                            })}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-2 justify-end">
                          <Link href={`/t/${location.tenantId}/dashboard`}>
                            <Button variant="light" size="xs" leftSection={<LayoutDashboard className="w-3.5 h-3.5" />}>
                              Dashboard
                            </Button>
                          </Link>
                          {organizationId && (
                            <Link href={`/t/${location.tenantId}/settings/organization/locations?organizationId=${organizationId}`}>
                              <Button variant="light" size="xs" leftSection={<MapPin className="w-3.5 h-3.5" />}>
                                Manage
                              </Button>
                            </Link>
                          )}
                          <Link href={`/t/${location.tenantId}/items`}>
                            <Button variant="light" size="xs">
                              View Items
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-4 flex items-center justify-between border-t border-gray-200 dark:border-gray-800">
              <div className="text-sm text-gray-500 dark:text-gray-400">
                Showing {((currentPage - 1) * locationsPerPage) + 1} to{" "}
                {Math.min(currentPage * locationsPerPage, sorted.length)} of {sorted.length}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  leftSection={<ChevronLeft className="w-4 h-4" />}
                >
                  Prev
                </Button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                    <button
                      key={page}
                      onClick={() => onPageChange(page)}
                      aria-current={currentPage === page ? "page" : undefined}
                      className="vs-org-page"
                    >
                      {page}
                    </button>
                  ))}
                </div>
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage === totalPages}
                  rightSection={<ChevronRight className="w-4 h-4" />}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
