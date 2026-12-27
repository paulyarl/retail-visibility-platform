'use client';

import { IconShieldCheck } from '@tabler/icons-react';
import { Alert, Text } from '@mantine/core';

/**
 * UnclaimedDirectoryBanner — provenance disclosure strip for
 * directory presence seeds. Pure disclosure: it explains that the
 * listing is unclaimed and what claiming unlocks, but carries no
 * action — the hero and About-section buttons are the page's claim
 * CTAs.
 *
 * Category shelves are not claim-gated: defensible secondary shelves may
 * already be public before claim. The claim benefit is owner verification
 * and control — confirming, correcting, or removing weak shelves — not
 * unlocking category placement.
 */
export interface UnclaimedDirectoryBannerProps {
  businessName: string;
}

export default function UnclaimedDirectoryBanner({
  businessName,
}: UnclaimedDirectoryBannerProps) {
  return (
    <Alert
      color="blue"
      variant="light"
      icon={<IconShieldCheck size={20} />}
      radius="md"
      className="vs-unclaimed-banner mb-4"
    >
      <Text size="sm" c="blue.9">
        <strong>{businessName}</strong> is listed from public information and has not been claimed yet.
        If this is your business, you can claim it free to verify the details, keep the
        listing current, pick your own web address, and put up to 5 products on the
        map where shoppers browse.
      </Text>
    </Alert>
  );
}
