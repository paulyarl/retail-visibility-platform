"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Users, Mail, ChevronRight, UserPlus, type LucideIcon } from "lucide-react";
import { Button } from "@mantine/core";
import { Badge } from "@/components/ui/Badge";
import { tenantInfoService } from "@/services/TenantInfoService";
import type { OrganizationData } from "./types";
import { orgLocationLabels } from "./types";
import { clientLogger } from '@/lib/client-logger';

interface OrgTeamOverviewProps {
  locations: OrganizationData["locationBreakdown"];
  tenantId?: string | null;
}

interface TeamData {
  tenantId: string;
  tenantName: string;
  users: any[];
  pendingInvitations: any[];
}

export default function OrgTeamOverview({ locations, tenantId }: OrgTeamOverviewProps) {
  const heroLocation = locations.find((loc) => loc.metadata?.isHeroLocation);
  const orgTenantId = heroLocation?.tenantId || locations[0]?.tenantId || tenantId;
  const [teamData, setTeamData] = useState<TeamData[]>([]);
  const labels = orgLocationLabels(locations);
  const [orgUsers, setOrgUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTeamData = async () => {
      setLoading(true);
      try {
        const results = await Promise.all(
          locations.map(async (loc) => {
            try {
              const [users, invitations] = await Promise.all([
                tenantInfoService.getUsers(loc.tenantId),
                tenantInfoService.getPendingInvitations(loc.tenantId).catch(() => [] as any[]),
              ]);
              return {
                tenantId: loc.tenantId,
                tenantName: loc.tenantName,
                users: Array.isArray(users) ? users : (users as any)?.data || [],
                pendingInvitations: Array.isArray(invitations) ? invitations : (invitations as any)?.data || [],
              };
            } catch {
              return {
                tenantId: loc.tenantId,
                tenantName: loc.tenantName,
                users: [],
                pendingInvitations: [],
              };
            }
          })
        );
        setTeamData(results);

        if (orgTenantId) {
          try {
            const { useOrgBehaviorAccess } = await import("@/hooks/tenant-access/useOrgBehaviorAccess");
            void useOrgBehaviorAccess;
            const { organizationUsersService } = await import("@/services/OrganizationUsersService");
            const tenant = await tenantInfoService.getTenantInfo(orgTenantId);
            const orgId = tenant?.metadata?.organizationId;
            if (orgId) {
              const orgUsersData = await organizationUsersService.getUsers(orgId);
              setOrgUsers(orgUsersData);
            }
          } catch {
            setOrgUsers([]);
          }
        }
      } catch (error) {
        clientLogger.error("Failed to fetch team data:", { detail: error });
      } finally {
        setLoading(false);
      }
    };
    if (locations.length > 0) {
      fetchTeamData();
    }
  }, [locations, orgTenantId]);

  const totalEmployees = teamData.reduce((sum, td) => sum + td.users.length, 0);
  const locationsWithTeams = teamData.filter((td) => td.users.length > 0).length;
  const totalPending = teamData.reduce((sum, td) => sum + td.pendingInvitations.length, 0);
  const totalOrgMembers = orgUsers.length;

  const roleColors: Record<string, string> = {
    OWNER: "bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400",
    ADMIN: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    SUPPORT: "bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400",
    MEMBER: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400",
    VIEWER: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-500",
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-5 shadow-sm">
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-gray-100 dark:bg-gray-800 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {totalOrgMembers > 0 && (
          <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Users className="w-4 h-4 text-amber-600" />
              <span className="text-xs text-gray-500 dark:text-gray-400">Org Members</span>
            </div>
            <span className="text-2xl font-bold text-gray-900 dark:text-white">{totalOrgMembers}</span>
          </div>
        )}
        {[
          { label: "Total Employees", value: totalEmployees, icon: Users, color: "text-blue-600" },
          { label: "Locations with Teams", value: locationsWithTeams, icon: Users, color: "text-emerald-600" },
          { label: "Pending Invitations", value: totalPending, icon: Mail, color: "text-amber-600" },
          { label: "Total Locations", value: locations.length, icon: Users, color: "text-gray-500" },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-4 shadow-sm">
              <div className="flex items-center gap-2 mb-2">
                <Icon className={`w-4 h-4 ${kpi.color}`} />
                <span className="text-xs text-gray-500 dark:text-gray-400">{kpi.label}</span>
              </div>
              <span className="text-2xl font-bold text-gray-900 dark:text-white">{kpi.value}</span>
            </div>
          );
        })}
      </div>

      {/* Org Users Section */}
      {totalOrgMembers > 0 && orgTenantId && (
        <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900 dark:text-white">Organization Members</h3>
            <Link href={`/t/${orgTenantId}/settings/organization/users`}>
              <Button variant="light" size="sm" rightSection={<ChevronRight className="w-4 h-4" />}>
                Manage Org Users
              </Button>
            </Link>
          </div>
          <div className="space-y-2">
            {orgUsers.slice(0, 5).map((u: any, i: number) => (
              <div
                key={u.id || i}
                className="flex items-center justify-between p-3 border border-gray-200 dark:border-gray-800 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0 h-8 w-8 bg-gray-800 dark:bg-gray-700 rounded-full flex items-center justify-center">
                    <span className="text-white text-xs font-semibold">
                      {(u.firstName?.[0] || u.email?.[0] || "?").toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-medium text-gray-900 dark:text-white">
                      {[u.firstName, u.lastName].filter(Boolean).join(" ") || u.email}
                    </div>
                    <div className="text-xs text-gray-400">{u.email}</div>
                  </div>
                </div>
                <Badge
                  variant="default"
                  className={`text-xs ${
                    u.role === "ORG_OWNER"
                      ? "bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400"
                      : u.role === "ORG_ADMIN"
                      ? "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400"
                      : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400"
                  }`}
                >
                  {(u.role || "ORG_MEMBER").replace("ORG_", "")}
                </Badge>
              </div>
            ))}
            {orgUsers.length > 5 && (
              <div className="text-center pt-2">
                <Link href={`/t/${orgTenantId}/settings/organization/users`}>
                  <span className="text-xs text-blue-600 hover:text-blue-800 dark:text-blue-400">
                    View all {orgUsers.length} members
                  </span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Per-Location Team Table */}
      <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-5 shadow-sm">
        <h3 className="font-semibold text-gray-900 dark:text-white mb-4">Team by Location</h3>
        <div className="space-y-2">
          {teamData.map((td, index) => {
            const roleBreakdown: Record<string, number> = {};
            td.users.forEach((u: any) => {
              const role = (u.role || "MEMBER").toUpperCase();
              roleBreakdown[role] = (roleBreakdown[role] || 0) + 1;
            });

            return (
              <div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-semibold text-gray-900 dark:text-white">
                    {td.tenantName}
                    {labels.get(td.tenantId) && (
                      <span className="font-normal text-gray-400 dark:text-gray-500">
                        {" "}— {labels.get(td.tenantId)}
                      </span>
                    )}
                  </h4>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="text-xs text-gray-400">{td.users.length} member{td.users.length !== 1 ? "s" : ""}</span>
                    {Object.entries(roleBreakdown).map(([role, count]) => (
                      <Badge key={role} variant="default" className={`text-xs ${roleColors[role] || roleColors.MEMBER}`}>
                        {count} {role}
                      </Badge>
                    ))}
                    {td.pendingInvitations.length > 0 && (
                      <Badge variant="warning" className="text-xs">
                        {td.pendingInvitations.length} pending
                      </Badge>
                    )}
                  </div>
                </div>
                <Link href={`/t/${td.tenantId}/settings/users`}>
                  <Button variant="light" size="sm" rightSection={<ChevronRight className="w-4 h-4" />}>
                    Manage
                  </Button>
                </Link>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pending Invitations */}
      {totalPending > 0 && (
        <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Mail className="w-5 h-5 text-amber-500" />
            <h3 className="font-semibold text-gray-900 dark:text-white">Pending Invitations</h3>
            <Badge variant="warning" className="text-xs">{totalPending}</Badge>
          </div>
          <div className="space-y-2">
            {teamData
              .filter((td) => td.pendingInvitations.length > 0)
              .flatMap((td) =>
                td.pendingInvitations.map((inv: any, i: number) => (
                  <div
                    key={`${td.tenantId}-${i}`}
                    className="flex items-center justify-between p-3 border border-gray-200 dark:border-gray-800 rounded-lg"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-1.5 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
                        <UserPlus className="w-4 h-4 text-amber-600" />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-gray-900 dark:text-white">
                          {inv.email}
                        </div>
                        <div className="text-xs text-gray-400">
                          {td.tenantName}
                          {labels.get(td.tenantId) &&
                            ` — ${labels.get(td.tenantId)}`}{" "}
                          • {inv.role || "Member"}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
          </div>
        </div>
      )}
    </div>
  );
}
