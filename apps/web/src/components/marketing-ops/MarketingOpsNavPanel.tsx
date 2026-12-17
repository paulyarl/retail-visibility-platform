'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Paper, NavLink, Group, Text, Divider, Badge, Box } from '@mantine/core';
import marketingOpsService from '@/services/MarketingOpsService';
import {
  IconLayoutDashboard,
  IconTarget,
  IconMessage,
  IconMessages,
  IconFiles,
  IconPalette,
  IconFilter,
  IconChartBar,
  IconMail,
  IconFlask,
  IconFlask2,
  IconShield,
  IconBook,
  IconListCheck,
  IconBrain,
  IconBuildingStore,
  IconMap2,
  IconMedal,
  IconChartFunnel,
  IconTrendingUp,
  IconSeedling,
  IconPackages,
  IconSearch,
  IconAntenna,
  IconInbox,
} from '@tabler/icons-react';

/**
 * Single source of truth for the module's destinations. The dashboard's
 * Quick Actions grid reuses this list, so adding a page here also surfaces
 * it on the landing page.
 */
export const NAV_ITEMS = [
  { href: '/settings/admin/marketing-ops', label: 'Dashboard', icon: IconLayoutDashboard, emoji: '📊' },
  { href: '/settings/admin/marketing-ops/gtm', label: 'GTM Prospects', icon: IconInbox, emoji: '🎯' },
  { href: '/settings/admin/marketing-ops/coverage', label: 'Coverage', icon: IconMap2, emoji: '🗺️' },
  { href: '/settings/admin/marketing-ops/queue', label: 'Queue', icon: IconListCheck, emoji: '📥' },
  { href: '/settings/admin/marketing-ops/search-demand', label: 'Search Demand', icon: IconSearch, emoji: '🔎' },
  { href: '/settings/admin/marketing-ops/communications', label: 'Communications', icon: IconMessages, emoji: '📞' },
  { href: '/settings/admin/marketing-ops/proving-grounds', label: 'Proving Grounds', icon: IconFlask2, emoji: '⚗️' },
  { href: '/settings/admin/marketing-ops/campaigns', label: 'Campaigns', icon: IconTarget, emoji: '🎯' },
  { href: '/settings/admin/marketing-ops/recovery', label: 'Recovery', icon: IconShield, emoji: '🛡️' },
  { href: '/settings/admin/marketing-ops/playbooks', label: 'Playbooks', icon: IconBook, emoji: '📚' },
  { href: '/settings/admin/marketing-ops/signals', label: 'Signal Inventory', icon: IconAntenna, emoji: '📡' },
  { href: '/settings/admin/marketing-ops/prompts', label: 'Prompts', icon: IconMessage, emoji: '💬' },
  { href: '/settings/admin/marketing-ops/intelligence-profiles', label: 'Intelligence Profiles', icon: IconBrain, emoji: '🧠' },
  { href: '/settings/admin/marketing-ops/bronze-catalog', label: 'Bronze Catalog', icon: IconMedal, emoji: '🥉' },
  { href: '/settings/admin/marketing-ops/openers', label: 'Openers', icon: IconMail, emoji: '✉️' },
  { href: '/settings/admin/marketing-ops/follow-ups', label: 'Follow-Ups', icon: IconMail, emoji: '📨' },
  { href: '/settings/admin/marketing-ops/split-tests', label: 'Split Tests', icon: IconFlask, emoji: '🧪' },
  { href: '/settings/admin/marketing-ops/deliverable-templates', label: 'Deliverable Templates', icon: IconFiles, emoji: '📄' },
  { href: '/settings/admin/marketing-ops/branding', label: 'Branding', icon: IconPalette, emoji: '🎨' },
  { href: '/settings/admin/marketing-ops/filter-review', label: 'Filter Review', icon: IconFilter, emoji: '🔍' },
  { href: '/settings/admin/marketing-ops/scorecards', label: 'Scorecards', icon: IconChartBar, emoji: '🏆' },
  { href: '/settings/admin/marketing-ops/gbp', label: 'GBP Monitor', icon: IconBuildingStore, emoji: '🏪' },
  // Seed ops surfaces and GTM analytics live under the Directory panel but
  // belong to this motion (PG → seeds → claim funnel); surface them here so
  // they aren't orphaned from Marketing Ops.
  { href: '/settings/admin/directory/presence-seeds', label: 'Presence Seeds', icon: IconSeedling, emoji: '🌱' },
  { href: '/settings/admin/directory/batches', label: 'Batches', icon: IconPackages, emoji: '📦' },
  { href: '/settings/admin/directory/funnel', label: 'Seed Funnel', icon: IconChartFunnel, emoji: '🫗' },
  { href: '/settings/admin/growth-engine', label: 'Growth Engine', icon: IconTrendingUp, emoji: '📈' },
] as const;

interface MarketingOpsNavPanelProps {
  counts?: {
    campaigns?: number;
    prompts?: number;
    deliverableTemplates?: number;
  };
}

export default function MarketingOpsNavPanel({ counts }: MarketingOpsNavPanelProps) {
  const pathname = usePathname();
  const [awaitingCount, setAwaitingCount] = useState<number | null>(null);

  // Lightweight fetch of the awaiting-action counts for the Queue nav badge.
  // The response always carries global queuedCount + intakeCount regardless of
  // the status filter — limit=1 minimizes payload. Intake rows (unvetted
  // public suggestions / owner submissions) count toward the badge so they
  // never sit unnoticed.
  useEffect(() => {
    let cancelled = false;
    marketingOpsService.listProspectQueue({ status: 'queued', limit: 1 })
      .then((r) => { if (!cancelled) setAwaitingCount((r.queuedCount ?? 0) + (r.intakeCount ?? 0)); })
      .catch(() => { /* silent — badge just won't show */ });
    return () => { cancelled = true; };
  }, []);

  function isActive(href: string) {
    if (href === '/settings/admin/marketing-ops') return pathname === '/settings/admin/marketing-ops';
    return pathname.startsWith(href);
  }

  return (
    <Paper
      shadow="xs"
      radius="md"
      withBorder
      p="sm"
      style={{ background: 'var(--mantine-color-body)' }}
    >
      <Group px="sm" py="xs" gap="xs">
        <Text size="lg" fw={700} c="var(--mantine-color-violet-filled)">
          Marketing Ops
        </Text>
        <Badge size="xs" variant="light" color="violet">
          Admin
        </Badge>
      </Group>

      <Divider my={4} />

      <Box>
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.href);
          const countKey = (
            item.label === 'Campaigns' ? 'campaigns' :
            item.label === 'Prompts' ? 'prompts' :
            item.label === 'Deliverable Templates' ? 'deliverableTemplates' :
            undefined
          ) as keyof NonNullable<typeof counts> | undefined;
          const count = countKey ? counts?.[countKey] : (item.label === 'Queue' ? awaitingCount ?? undefined : undefined);

          return (
            <NavLink
              key={item.href}
              component={Link}
              href={item.href}
              label={
                <Group gap="xs" wrap="nowrap">
                  <Text size="sm" fw={active ? 600 : 400}>
                    {item.label}
                  </Text>
                  {count !== undefined && count > 0 && (
                    <Badge size="sm" variant="filled" color="violet" circle>
                      {count > 99 ? '99+' : count}
                    </Badge>
                  )}
                </Group>
              }
              leftSection={
                <Text size="md" style={{ lineHeight: 1 }}>
                  {item.emoji}
                </Text>
              }
              active={active}
              variant="light"
              color="violet"
              style={{ borderRadius: 6, marginBottom: 2 }}
            />
          );
        })}
      </Box>
    </Paper>
  );
}
