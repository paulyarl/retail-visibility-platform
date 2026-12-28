'use client';

import { Badge as MantineBadge } from '@mantine/core';
import { resolveStatusVisual } from '@/lib/store-status';

export type { HoursStatus, HoursStatusData, StatusOccasion, StoreStatus } from '@/lib/store-status';

interface HoursStatusBadgeProps {
  status: { status: 'open' | 'closed' | 'opening-soon' | 'closing-soon' | 'unlisted' | null; label?: string; occasion?: { key?: string; label?: string } } | null | undefined;
  showLabel?: boolean;
  animate?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export function HoursStatusBadge({
  status,
  showLabel = true,
  animate = true,
  size = 'xs',
  className = '',
}: HoursStatusBadgeProps) {
  const resolved = resolveStatusVisual(status);
  if (!resolved) return null;

  const { config, label } = resolved;
  const animationClass = animate ? config.animation : '';

  return (
    <MantineBadge
      color={config.color}
      variant={config.variant}
      size={size}
      className={`vs-hours-badge ${animationClass} ${className}`}
      title={status?.label || label}
    >
      {config.emoji} {showLabel ? label : ''}
    </MantineBadge>
  );
}

export default HoursStatusBadge;
