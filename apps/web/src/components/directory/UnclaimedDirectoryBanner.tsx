'use client';

import { IconShieldCheck } from '@tabler/icons-react';
import { Alert, Text } from '@mantine/core';

/**
 * UnclaimedDirectoryBanner — compact provenance disclosure strip for
 * directory presence seeds. It answers the shopper's trust question in one
 * line and carries the page's contextual claim link; the detailed owner
 * benefits stay in the consolidated owner block lower on the page.
 */
export interface UnclaimedDirectoryBannerProps {
  businessName: string;
  claimHref?: string | null;
  onClaimClick?: () => void;
}

export default function UnclaimedDirectoryBanner({
  businessName,
  claimHref,
  onClaimClick,
}: UnclaimedDirectoryBannerProps) {
  return (
    <Alert
      color="blue"
      variant="light"
      icon={<IconShieldCheck size={20} />}
      radius="md"
      className="vs-unclaimed-banner mb-4"
      py="sm"
    >
      <Text size="sm" c="blue.9">
        <strong>{businessName}</strong> is assembled from public information and hasn&apos;t
        been claimed yet.{' '}
        {claimHref ? (
          <>
            Is this your business?{' '}
            <a href={claimHref} onClick={onClaimClick} className="font-semibold underline underline-offset-2">
              Claim your free listing
            </a>
          </>
        ) : null}
      </Text>
    </Alert>
  );
}
