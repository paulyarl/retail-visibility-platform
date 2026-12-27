"use client";

import { Crown, Package, ArrowRight } from "lucide-react";
import { Button } from "@mantine/core";
import type { OrganizationData } from "./types";
import { tenantLocationLabel } from "../tenants/types";

interface OrgHeroLocationBannerProps {
  heroLocation?: OrganizationData["locationBreakdown"][0];
  onChangeHero: () => void;
}

export default function OrgHeroLocationBanner({
  heroLocation,
  onChangeHero,
}: OrgHeroLocationBannerProps) {
  if (!heroLocation) {
    return (
      <div className="vs-org-panel">
        <div className="vs-org-panel__head">
          <span className="vs-org-panel__title">Hero location</span>
        </div>
        <div className="vs-org-panel__body">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            No hero location set. Set one to enable catalog propagation.
          </p>
          <Button variant="light" size="xs" onClick={onChangeHero} className="mt-3">
            Set Hero Location
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="vs-org-strip" data-accent="amber">
      <div className="vs-org-strip__cell vs-org-strip__cell--main">
        <span className="vs-org-strip__label">
          <Crown className="w-3.5 h-3.5 text-amber-500" /> Hero location
        </span>
        <span className="vs-org-strip__value">
          {heroLocation.tenantName}
          {tenantLocationLabel(heroLocation) && (
            <span className="font-normal text-gray-400 dark:text-gray-500">
              {" "}— {tenantLocationLabel(heroLocation)}
            </span>
          )}
        </span>
      </div>

      <div className="vs-org-strip__cell">
        <span className="vs-org-strip__label">
          <Package className="w-3.5 h-3.5" /> SKUs
        </span>
        <span className="vs-org-strip__value vs-org-fig">
          {heroLocation.skuCount.toLocaleString()}
        </span>
      </div>

      <div className="vs-org-strip__cell vs-org-strip__cell--grow">
        <span className="vs-org-strip__label">Master Catalog</span>
        <span className="vs-org-strip__value text-sm font-normal text-gray-500">
          Propagation source for all locations
        </span>
      </div>

      <div className="vs-org-strip__actions">
        <Button
          variant="light"
          size="xs"
          onClick={onChangeHero}
          rightSection={<ArrowRight className="w-3.5 h-3.5" />}
        >
          Change hero
        </Button>
      </div>
    </div>
  );
}
