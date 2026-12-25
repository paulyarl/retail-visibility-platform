'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card } from '@mantine/core';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CHAIN_TIERS, getChainTierForLocationCount, CHAIN_BENEFITS } from '@/lib/tiers/chain-pricing';

interface ChainPricingSectionProps {
  compact?: boolean;
}

export function ChainPricingSection({ compact = false }: ChainPricingSectionProps) {
  const [locationCount, setLocationCount] = useState(3);

  const recommendedTier = getChainTierForLocationCount(locationCount);

  return (
    <div className={`space-y-8 ${compact ? 'max-w-6xl' : 'max-w-full'} mx-auto`}>
      {/* Header */}
      <div className="text-center">
        <Badge className="border-2 border-neutral-900 bg-white text-neutral-900 font-bold tracking-wide mb-4">
          🚀 MULTI-LOCATION
        </Badge>
        <h2 className={`font-bold ${compact ? 'text-3xl' : 'text-4xl'} text-neutral-900 mb-3`}>
          Get Chain — three rungs
        </h2>
        <p className={`${compact ? 'text-lg' : 'text-xl'} text-neutral-600 mb-4`}>
          Set it once — every store inherits it. Scoped per location.
        </p>
      </div>

      {/* Location Count Selector */}
      <Card className="p-6 bg-gradient-to-r from-blue-50 to-purple-50">
        <div className="text-center space-y-4">
          <h3 className="text-lg font-semibold text-neutral-900">How many locations?</h3>
          <div className="flex items-center justify-center gap-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLocationCount(Math.max(2, locationCount - 1))}
              disabled={locationCount <= 2}
            >
              -
            </Button>
            <div className="text-3xl font-bold text-blue-600 min-w-[80px] text-center">
              {locationCount}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLocationCount(locationCount + 1)}
            >
              +
            </Button>
          </div>
          <p className="text-sm text-neutral-600">
            {recommendedTier
              ? `${recommendedTier.name} fits — covers up to ${recommendedTier.maxLocations} locations`
              : 'Past Get Chain Gold — the Get Franchised umbrella fits bigger systems'}
          </p>
        </div>
      </Card>

      {/* Chain Tiers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {CHAIN_TIERS.map((tier) => {
          const fits = locationCount <= tier.maxLocations;
          const isRecommended = recommendedTier?.tierKey === tier.tierKey;

          return (
            <Card
              key={tier.tierKey}
              className={`border-2 transition-all ${
                isRecommended
                  ? 'border-green-500 shadow-lg bg-green-50'
                  : fits
                    ? 'border-green-300 bg-white hover:border-green-400'
                    : 'border-neutral-200 bg-neutral-50 opacity-50'
              }`}
              withBorder={fits}
              padding="lg"
              radius="md"
            >
              <div className="space-y-4">
                <div className="text-center">
                  <h3 className={`font-bold ${compact ? 'text-base' : 'text-lg'} text-neutral-900`}>
                    {tier.name}
                  </h3>
                  <div className="space-y-1">
                    <Badge
                      variant={tier.popular ? "success" : "default"}
                      className={tier.popular ? "bg-white border-2 border-neutral-900 text-neutral-900" : "bg-neutral-100 text-neutral-700"}
                    >
                      {tier.badge}
                    </Badge>
                    <div className={`font-bold ${compact ? 'text-lg' : 'text-xl'} text-neutral-900`}>
                      {tier.priceLabel}
                    </div>
                    <div className="text-sm text-neutral-600">
                      Up to {tier.maxLocations} locations
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium text-neutral-900">{tier.tagline}</p>
                  <p className="text-xs text-neutral-600">{tier.description}</p>
                </div>

                <ul className="space-y-1">
                  {tier.features.map((feature, index) => (
                    <li key={index} className="flex items-start gap-2 text-xs text-neutral-700">
                      <span className="text-green-500 mt-0.5">✓</span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link href={tier.cta.href} className="block">
                  <Button
                    variant={isRecommended ? "default" : "outline"}
                    size="sm"
                    className={`w-full ${isRecommended ? 'bg-green-600 hover:bg-green-700' : ''}`}
                  >
                    {tier.cta.label}
                  </Button>
                </Link>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Franchise callout — same metal levers, plus the franchisor layer */}
      <Card className="p-6 bg-gradient-to-r from-purple-50 to-indigo-50 border-2 border-purple-200">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-purple-900">Franchise system?</h3>
            <p className="text-sm text-purple-700">
              Get Franchised scopes on the same metal levers — plus the white-label portal,
              brand-book policy modes (lock / default / suggest) and co-marketing.
            </p>
          </div>
          <Link href="/contact?topic=sales">
            <Button className="bg-purple-600 hover:bg-purple-700 whitespace-nowrap">Talk to us</Button>
          </Link>
        </div>
      </Card>

      {/* Chain Benefits */}
      <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg p-6">
        <h3 className="text-xl font-bold text-neutral-900 mb-6 text-center">Why one org account beats per-store subscriptions</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CHAIN_BENEFITS.map((benefit, index) => (
            <div key={index} className="flex items-start gap-3">
              <div className="text-2xl">{benefit.icon}</div>
              <div>
                <h4 className="font-semibold text-neutral-900">{benefit.title}</h4>
                <p className="text-sm text-neutral-600">{benefit.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
