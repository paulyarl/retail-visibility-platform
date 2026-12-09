'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { Button } from '@mantine/core';
import { Badge } from '@/components/ui';
import FeaturesShowcase from '@/components/FeaturesShowcase';
import PublicFooter from '@/components/PublicFooter';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import { useUTM } from '@/hooks/useUTM';
import Image from 'next/image';
import ChainPropagationCallout from '@/components/ChainPropagationCallout';
import { TIER_PRICING } from '@/lib/tiers/tier-features';
import CapabilityComparisonMatrix from '@/components/subscription/CapabilityComparisonMatrix';

function CheckMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

function CrossMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}

function StarMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="currentColor">
      <path d="m10 2.4 2.3 4.7 5.2.8-3.8 3.7.9 5.2L10 14.2l-4.6 2.6.9-5.2-3.8-3.7 5.2-.8L10 2.4Z" />
    </svg>
  );
}


// Feature categories aligned with Connected Layer Stack
const featureCategories = [
  {
    name: 'Clover & Inventory',
    icon: '',
    description: 'Single source of truth for all your products',
    color: 'from-blue-500 to-purple-600'
  },
  {
    name: 'Google Visibility',
    icon: '',
    description: 'Put your products on the map — Search, Shopping & Maps (SWIS)',
    color: 'from-green-500 to-emerald-600'
  },
  {
    name: 'Platform Presence',
    icon: '',
    description: 'Your store inside the VisibleShelf marketplace',
    color: 'from-purple-500 to-indigo-600'
  },
  {
    name: 'Commerce & Conversion',
    icon: '',
    description: 'From browsing to buying and fulfillment',
    color: 'from-amber-500 to-red-600'
  },
  {
    name: 'Management & Growth',
    icon: '',
    description: 'Analytics, multi-location & advanced features',
    color: 'from-cyan-500 to-blue-600'
  }
];

// Reorganized features by category
const features = [
  // CLOVER & INVENTORY
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
    title: 'Clover POS Integration & Real-Time Sync',
    description: 'Automatic inventory synchronization with Clover POS. Single source of truth across all channels.',
    benefits: [
      'Real-time inventory updates',
      'Automatic product sync',
      'Less manual data entry',
      'Single source of truth'
    ],
    color: 'bg-blue-600 text-white',
    badge: 'CORE',
    category: 'Clover & Inventory'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
    title: 'Real-Time Inventory Management',
    description: 'Centralized inventory tracking with live updates and stock availability indicators.',
    benefits: ['Multi-location support', 'Real-time sync', 'Low stock alerts', 'Stock availability indicators'],
    color: 'bg-blue-100 text-blue-600',
    category: 'Clover & Inventory'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
      </svg>
    ),
    title: 'SKU Scanning + Inventory Intelligence',
    description: 'Scan barcodes to capture nutrition facts, allergens, and specifications — with real-time inventory analytics.',
    benefits: [
      'Complete nutrition facts & Nutri-Score',
      'Allergen warnings & dietary info',
      'Real-time inventory analytics dashboard',
      'Data quality tracking & insights',
      'Product preview tool (check before scan)',
      'Cost savings visibility & ROI tracking'
    ],
    color: 'bg-gradient-to-br from-green-500 to-emerald-600 text-white',
    badge: 'NEW',
    category: 'Clover & Inventory'
  },

  // GOOGLE VISIBILITY
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
      </svg>
    ),
    title: 'Full Google Business Profile Integration',
    description: 'Complete Google Business Profile sync: categories, business hours, photos, and products with SWIS integration.',
    benefits: [
      'Full GMB category sync',
      'Business hours automation',
      'Product feed auto-generation',
      'SWIS integration',
      'Local inventory ads',
      'Out-of-sync detection'
    ],
    color: 'bg-gradient-to-br from-green-500 to-emerald-600 text-white',
    badge: 'COMPLETE',
    category: 'Google Visibility'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
    title: 'Google Search & Shopping Optimization',
    description: 'SEO-optimized product pages that automatically appear in Google Search and Shopping results.',
    benefits: [
      'SEO-optimised product pages',
      'Google Search indexing',
      'Google Shopping visibility',
      'Mobile-optimised pages',
      'Automatic schema markup'
    ],
    color: 'bg-green-100 text-green-600',
    category: 'Google Visibility'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
      </svg>
    ),
    title: 'Google Maps & SWIS (See What\'s In Store)',
    description: 'Put your products on the map. Live inventory synced from your POS to Google Maps mobile so shoppers see availability in real time.',
    benefits: [
      'Live inventory on Google Maps',
      'SWIS integration',
      'Mobile-optimized display',
      'Real-time stock status',
      'In-store pickup indicators'
    ],
    color: 'bg-emerald-100 text-emerald-600',
    category: 'Google Visibility'
  },

  // PLATFORM PRESENCE
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    title: 'Branded Public Storefront',
    description: 'Complete branded store presence hosted on the platform with custom branding and identity.',
    benefits: [
      'Custom branding & logo',
      'Store profile & details',
      'Product catalog display',
      'Mobile-optimised design',
      'SEO-friendly URLs'
    ],
    color: 'bg-blue-600 text-white',
    badge: 'STOREFRONT',
    category: 'Platform Presence'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
    title: 'Smart Product Categories',
    description: 'Organize products with Google Product Taxonomy (5,595 categories) and auto-categorization.',
    benefits: [
      'Google taxonomy (5,595 categories)',
      'Auto-categorization',
      'Platform-level category management',
      'Customer-friendly navigation',
      'Search optimization'
    ],
    color: 'bg-indigo-100 text-indigo-600',
    badge: 'ORGANIZED',
    category: 'Platform Presence'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    title: 'Smart Business Hours',
    description: 'Complex scheduling with multiple periods, split shifts, and real-time status beyond Google\'s limitations.',
    benefits: [
      'Real-time open/closed status',
      'Multiple periods per day',
      'Split shift support',
      'Emergency schedule updates',
      'Custom customer notes'
    ],
    color: 'bg-cyan-100 text-cyan-600',
    category: 'Platform Presence'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
    title: 'Platform Directory & Discovery',
    description: 'Get discovered by shoppers browsing the VisibleShelf marketplace with enhanced directory listings.',
    benefits: [
      'Platform directory listing',
      'Enhanced store discovery',
      'Category browsing',
      'Location-based search',
      'Shopper inquiry system'
    ],
    color: 'bg-purple-100 text-purple-600',
    category: 'Platform Presence'
  },

  // COMMERCE & CONVERSION
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
    title: 'Add to Cart & Checkout Flow',
    description: 'Complete shopping experience with cart management and streamlined checkout process.',
    benefits: [
      'Add to cart functionality',
      'Shopping cart management',
      'Guest checkout support',
      'Mobile-optimised checkout',
      'Order confirmation'
    ],
    color: 'bg-gradient-to-br from-amber-500 to-red-600 text-white',
    badge: 'COMMERCE',
    category: 'Commerce & Conversion'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
      </svg>
    ),
    title: 'Commitment Commerce - Holding Deposits',
    description: 'Capture shopper intent with 10–15% holding deposits — a committed visit without requiring full payment upfront.',
    benefits: [
      '10–15% holding fee collected',
      'Inventory reserved on deposit',
      'Shopper commitment verification',
      'Forfeiture protection for retailers',
      'Reduced no-shows significantly'
    ],
    color: 'bg-red-100 text-red-600',
    badge: 'COMMITMENT',
    category: 'Commerce & Conversion'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    title: 'Click & Collect / BOPIS',
    description: 'Buy online, pick up in store with real-time inventory availability and pickup scheduling.',
    benefits: [
      'Buy online, pick up in store',
      'Real-time inventory check',
      'Pickup scheduling',
      'Store fulfillment workflow',
      'Customer notifications'
    ],
    color: 'bg-orange-100 text-orange-600',
    category: 'Commerce & Conversion'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 4.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    title: 'Full Online Payment Collection',
    description: 'Complete e-commerce payments with multiple payment methods and automatic order processing.',
    benefits: [
      'Full online payment processing',
      'Multiple payment methods',
      'Automatic order processing',
      'Payment security & compliance',
      'Refund management'
    ],
    color: 'bg-amber-100 text-amber-600',
    category: 'Commerce & Conversion'
  },

  // MANAGEMENT & GROWTH
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    title: 'Analytics & Conversion Reporting',
    description: 'Track reservations, pickups, abandonment, and revenue with comprehensive analytics dashboard.',
    benefits: [
      'Conversion analytics',
      'Inventory reports',
      'Performance metrics',
      'Abandonment tracking',
      'Export reports'
    ],
    color: 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white',
    badge: 'ANALYTICS',
    category: 'Management & Growth'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
    ),
    title: 'Multi-Location Management',
    description: 'Manage all locations from one dashboard with propagation and testing capabilities.',
    benefits: [
      'Products & user roles propagation',
      'Hours, profile, categories sync',
      'Test on single location first',
      'One-click multi-location distribution',
      'Advanced features for enterprise control'
    ],
    color: 'bg-blue-600 text-white',
    badge: 'STARTER+',
    category: 'Management & Growth'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    ),
    title: 'API Access & Custom Integrations',
    description: 'Advanced API access for custom integrations and enterprise workflow automation.',
    benefits: [
      'RESTful API access',
      'Webhook support',
      'Custom integration tools',
      'Developer documentation',
      'Technical support'
    ],
    color: 'bg-blue-100 text-blue-600',
    category: 'Management & Growth'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    ),
    title: 'Enterprise Security & Compliance',
    description: 'Bank-level security with role-based access control, audit logs, and data encryption.',
    benefits: [
      'Role-based access control',
      'Audit logging',
      'Data encryption',
      'Dedicated support'
    ],
    color: 'bg-red-100 text-red-600',
    badge: 'ENTERPRISE',
    category: 'Management & Growth'
  },

  // ADDITIONAL FEATURES
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
    title: 'Photo Management & Cloud Storage',
    description: 'Professional product photography tools with cloud storage and automatic optimization.',
    benefits: ['Cloud storage', 'Auto-optimization', 'Bulk upload', 'Image gallery'],
    color: 'bg-purple-100 text-purple-600',
    category: 'Management & Growth'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
    title: 'QR Code Marketing & Sharing',
    description: 'QR codes on every page for easy sharing. Storefront and Discovery tiers get basic QR codes, while Commitment+ tiers get branded QR codes with store logo.',
    benefits: [
      'Product page QR codes (share individual products)',
      'Storefront page QR codes (share complete store)',
      'Directory listing QR codes (share directory presence)',
      'Basic QR codes for Discovery & Storefront tiers',
      'Branded QR codes with store logo for Commitment+ tiers',
      'High-resolution print-ready quality',
      'Mobile-optimized sharing experience'
    ],
    color: 'bg-pink-100 text-pink-600',
    badge: 'SHARING',
    category: 'Platform Presence'
  },
  {
    icon: (
      <svg aria-hidden="true" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
    title: 'Quick Start Wizard',
    description: 'Generate a starter catalog of 50–100 realistic products in minutes — with less manual data entry and fewer spreadsheets.',
    benefits: [
      'Dramatically faster than manual entry',
      'No scanning equipment needed',
      'No CSV cleanup required',
      '4 ready-to-go business scenarios',
      'Auto-categorized with real prices'
    ],
    color: 'bg-blue-600 text-white',
    badge: 'QUICK START',
    category: 'Clover & Inventory'
  }
];

// Contract-derived. Names follow TIER_DISPLAY_NAMES and prices follow
// TIER_PRICING (apps/web/src/lib/tiers/tier-features.ts) — never hand-type a
// price here; the fixture is the source of truth and the contract suites fail
// on drift. The ladder reads: claim connect be found sell.
const money = (key: string) => {
  const value = TIER_PRICING[key] ?? 0;
  return value === 0 ? 'Free' : `$${value}`;
};

const tiers = [
  // ── Entry Presence — where you're visible ──────────────────────────────
  {
    name: 'Directory Presence',
    layer: 'presence',
    price: money('directory_presence'),
    period: '',
    tagline: 'A page that looks like a business',
    description: 'A verified, claimable listing built from public business information — hours, address, phone, reviews and a web address to share. Claim it free, then connect your inventory when you are ready.',
    trial: 'Free',
    features: [
      'Listed in the VisibleShelf directory',
      'Verified name, address, phone & store hours',
      'Claim your listing and correct your details',
      '5 free product slots for signature items',
      'Directory QR code',
      'SNAP/EBT visibility badge when sourced'
    ],
    excluded: ['Owner branding & layouts', 'Google visibility', 'Platform storefront', 'Any checkout'],
    commerceMode: 'Payments: none',
    cta: 'Claim your free listing',
    popular: false,
    badge: 'START FREE',
    color: 'from-emerald-500 to-teal-600'
  },
  {
    name: 'Storefront',
    layer: 'presence',
    price: money('presence'),
    period: '/month',
    tagline: 'Sell from your page — deposit checkout',
    description: 'Your own storefront with deposit checkout, so an online browse can become a committed store visit.',
    trial: '14-day free trial',
    features: [
      'Everything in Directory Presence',
      'Owner-controlled page: logo, about, gallery, social',
      'Editorial & immersive layouts',
      'Deposit checkout on your own page',
      'Connect inventory from your POS or by hand'
    ],
    excluded: ['Full online payment', 'Delivery / shipping'],
    commerceMode: 'Payments: deposit only',
    cta: 'Start free trial',
    popular: false,
    badge: 'STOREFRONT',
    color: 'from-blue-500 to-indigo-600'
  },
  {
    name: 'Nearby',
    layer: 'presence',
    price: money('discovery'),
    period: '/month',
    tagline: 'Your products on Google',
    description: "Item-level Google visibility — connect your inventory once and your shelves appear in Search, Shopping and Maps / See What's In Store.",
    trial: '14-day free trial',
    features: [
      'Everything in Directory Presence',
      'Google Search indexing for products',
      'Google Shopping visibility',
      "Google Maps / See What's In Store",
      'Up to 75 products indexed',
      'Directory QR codes'
    ],
    excluded: ['Platform storefront', 'Any checkout'],
    commerceMode: 'Payments: none',
    cta: 'Start free trial',
    popular: true,
    badge: 'GOOGLE',
    color: 'from-green-500 to-emerald-600'
  },
  {
    name: 'Storefront+',
    layer: 'presence',
    price: money('storefront'),
    period: '/month',
    tagline: 'Your full catalog, browsable',
    description: 'The branded storefront at full scale — shoppers browse your aisles, check prices, and contact you.',
    trial: '14-day free trial',
    features: [
      'Everything in Nearby',
      'Branded mobile web storefront (PWA)',
      'Platform search & full aisle browse',
      'Up to 200 products indexed',
      'Store profile, hours & directions',
      'Shopper inquiry / contact seller'
    ],
    excluded: ['Any checkout'],
    commerceMode: 'Payments: none',
    cta: 'Start free trial',
    popular: false,
    badge: 'STOREFRONT',
    color: 'from-purple-500 to-indigo-600'
  },
  // ── Commerce — how customers pay ───────────────────────────────────────
  {
    name: 'Commitment',
    layer: 'commerce',
    price: money('commitment'),
    period: '/month',
    tagline: 'Take deposits for store pickup',
    description: 'Deposit-based commerce for physical retailers — turn online item searches into committed store visits.',
    trial: '14-day free trial',
    features: [
      'Everything in the presence tiers',
      'Add to cart & checkout',
      'Holding deposits (10–15%)',
      'Reserve / hold in store',
      'Click & collect / BOPIS',
      'Shopper notifications',
      'Conversion analytics'
    ],
    excluded: ['Full online payment', 'Delivery / shipping'],
    commerceMode: 'Payments: deposit only',
    cta: 'Start free trial',
    popular: false,
    badge: 'DEPOSIT',
    color: 'from-green-500 to-emerald-600'
  },
  {
    name: 'E-commerce',
    layer: 'commerce',
    price: money('ecommerce'),
    period: '/month',
    tagline: 'In-store pickup & direct online checkout',
    description: 'Complete online checkout for counter pickup and local orders without marketplace commissions.',
    trial: '14-day free trial',
    features: [
      'Everything in the presence tiers',
      'Fast online payment collection',
      'In-store & curbside counter pickup',
      'No marketplace commission on orders',
      'Local fulfillment & shipping options',
      'Order management dashboard'
    ],
    excluded: ['Deposit payment options'],
    commerceMode: 'Payments: full payment only',
    cta: 'Start free trial',
    popular: false,
    badge: 'CHECKOUT',
    color: 'from-cyan-500 to-blue-600'
  },
  {
    name: 'Omnichannel',
    layer: 'commerce',
    price: money('omnichannel'),
    period: '/month',
    tagline: 'Every channel, unified at your counter',
    description: 'Deposit reservations or full payment, counter pickup, and real-time POS sync.',
    trial: '14-day free trial',
    features: [
      'Everything in the presence tiers',
      'Flexible payment (deposit OR full payment)',
      'In-store pickup & local fulfillment',
      'Advanced analytics',
      'API access & custom integrations',
      'Priority directory placement'
    ],
    excluded: [],
    commerceMode: 'Payments: deposit or full payment',
    cta: 'Start free trial',
    popular: false,
    badge: 'OMNICHANNEL',
    color: 'from-indigo-500 to-purple-600'
  }
];

export default function FeaturesPage() {
  const { settings } = usePlatformSettings();
  const { withUTM } = useUTM();

  return (
    <div className="vs-features-page min-h-screen bg-white flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            {settings?.logoUrl ? (
              <Link href="/">
                <Image
                  src={settings.logoUrl}
                  alt={settings.platformName || 'Platform Logo'}
                  width={150}
                  height={40}
                  className="h-10 w-auto object-contain cursor-pointer"
                />
              </Link>
            ) : (
              <Link href="/">
                <div className="text-2xl font-bold text-neutral-900 cursor-pointer hover:text-primary-600 transition-colors">
                  {settings?.platformName || 'VisibleShelf'}
                </div>
              </Link>
            )}
            <div className="flex items-center gap-3">
              <a href="/auth/login">
                <Button variant="ghost" size="sm">Sign In</Button>
              </a>
              <a href={withUTM('/auth/signup')}>
                <Button size="sm">Get Started</Button>
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-20 bg-gradient-to-br from-primary-50 via-white to-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <Badge className="mb-4">Built for Independent Physical Retailers</Badge>
            <h1 className="text-5xl md:text-6xl font-bold text-neutral-900 mb-6">
              Everything your store needs to be found.<br />
              <span className="text-primary-600">From first listing to full local commerce.</span>
            </h1>
            <p className="text-xl text-neutral-600 mb-8 max-w-3xl mx-auto">
              When nearby shoppers search for what you carry, they should find your store — not just a supermarket. Start with a free listing, connect your Clover POS or catalog to Google SWIS, and put your products on the map before pickup at your counter.
            </p>
            <div className="flex items-center justify-center gap-4">
              <a href={withUTM('/directory/add-business')}>
                <Button size="lg">Claim your free listing</Button>
              </a>
              <Link href="#pricing">
                <Button variant="secondary" size="lg">View pricing</Button>
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* The Problem/Solution Story */}
      <section className="py-16 bg-white border-b border-neutral-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-12"
          >
            <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-4">
              The Invisible Shelf Problem
            </h2>
            <p className="text-lg text-neutral-600 max-w-3xl mx-auto leading-relaxed">
              When local customers search for specialty items on their phones, search engines send them to Amazon or big-box chains because your inventory isn&apos;t indexed. Meanwhile, delivery apps take 25%–30% of your margins for gig drivers. Your physical store already has a built-in advantage: your store is already the fulfillment center.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
            <motion.div
              className="bg-red-50 border-2 border-red-200 rounded-xl p-8"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
            >
              <h3 className="text-2xl font-bold text-red-900 mb-6 flex items-center gap-2">
                <span></span> The Old Way
              </h3>
              <ul className="space-y-3 text-neutral-700">
                <li className="flex items-start gap-2">
                  <span className="text-red-600 mt-1">•</span>
                  <span>Static map pin with zero shelf inventory</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-600 mt-1">•</span>
                  <span>Nearby customers diverted to Amazon or chains</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-600 mt-1">•</span>
                  <span>25%–30% marketplace cut taken by delivery apps</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-600 mt-1">•</span>
                  <span>Hire an expensive developer ($5,000–$20,000)</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-600 mt-1">•</span>
                  <span>Manual spreadsheets and double-entry errors</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-600 mt-1">•</span>
                  <span>No customer relationship ownership</span>
                </li>
              </ul>
            </motion.div>

            <motion.div
              className="bg-green-50 border-2 border-green-200 rounded-xl p-8"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
            >
              <h3 className="text-2xl font-bold text-green-900 mb-6 flex items-center gap-2">
                <span></span> The VisibleShelf Way
              </h3>
              <ul className="space-y-3 text-neutral-700">
                <li className="flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span><strong>Put your products on the map — Clover POS to Google SWIS &amp; Maps</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span><strong>Turn online item search into walk-in foot traffic</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span><strong>Your store is the fulfillment hub, with no driver fees to manage</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span><strong>No marketplace commission on in-store sales</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span><strong>Real-time POS inventory synchronization</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-green-600 mt-1">•</span>
                  <span><strong>Start free with a claimed directory listing &amp; 5 slots</strong></span>
                </li>
              </ul>
            </motion.div>
          </div>

          <motion.div
            className="text-center bg-gradient-to-br from-primary-50 to-primary-100 rounded-xl p-8 md:p-12 border-2 border-primary-200"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.4 }}
          >
            <h3 className="text-2xl md:text-3xl font-bold text-neutral-900 mb-4">
              Built by Retailers, for Retailers
            </h3>
            <p className="text-lg text-neutral-600 max-w-2xl mx-auto leading-relaxed mb-6">
              We&apos;re retailers who built the bridge between physical shelves and local search. We know you don&apos;t need an expensive e-commerce agency to ship boxes across the country — you need nearby customers to walk through your front door to buy what is already in stock.
            </p>
            <div className="flex flex-wrap justify-center gap-4 text-sm text-neutral-700">
              <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-xs">
                <span className="text-xl"></span>
                <span className="font-medium">Physical Store Fulfillment</span>
              </div>
              <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-xs">
                <span className="text-xl"></span>
                <span className="font-medium">No Marketplace Commission</span>
              </div>
              <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-xs">
                <span className="text-xl"></span>
                <span className="font-medium">Real-Time Shelf Visibility</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features Showcase - WOW Factor */}
      <section className="py-8 bg-white">
        <FeaturesShowcase mode="hybrid" />
      </section>

      {/* Quick Start + Scanning Integration Callout */}
      <section className="py-16 bg-blue-700">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-12"
          >
            <div className="inline-block bg-yellow-400 text-yellow-900 px-4 py-2 rounded-full font-bold text-sm mb-4">
                WORK TOGETHER
            </div>
            <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Quick Start Wizard + Product Scanning
            </h2>
            <p className="text-xl text-blue-100 max-w-3xl mx-auto">
              These features work best together as a <strong className="text-yellow-300">single workflow</strong>: generate a starter catalog, then scan to enrich it with real product data.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            {/* Step 1: Quick Start */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="bg-white rounded-xl p-6 shadow-2xl"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl font-bold text-blue-600">1</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    Quick Start Wizard
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Generate in 5 minutes</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Generate <strong>a starter catalog quickly</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Basic info (name, category, price)</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-yellow-600 mt-0.5"></span>
                  <span>Missing: Images, descriptions, specs</span>
                </li>
              </ul>
            </motion.div>

            {/* Step 2: Product Scanning */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              className="bg-white rounded-xl p-6 shadow-2xl border-4 border-yellow-400"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl font-bold text-purple-600">2</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    Product Scanning
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Enrich in 50 minutes</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span><strong>Detects matching products</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Adds professional images (3+)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Adds descriptions & specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Enriches existing products (no duplicates!)</span>
                </li>
              </ul>
            </motion.div>

            {/* Step 3: Result */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.4 }}
              className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 shadow-2xl"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl"></span>
                </div>
                <h3 className="text-xl font-bold text-white mb-2">
                  Complete Products
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Ready in 55 minutes</p>
              </div>
              <ul className="space-y-2 text-sm text-white">
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span><strong>100 fully enriched products</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Professional images & descriptions</span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Complete specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Ready for Google Shopping</span>
                </li>
              </ul>
            </motion.div>
          </div>

          {/* Time Savings Comparison */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.5 }}
            className="bg-white rounded-xl p-8 shadow-2xl"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Old Way */}
              <div>
                <h4 className="text-lg font-bold text-red-600 mb-4 flex items-center gap-2">
                  <span className="text-2xl"></span>
                  The Old Way (Manual Entry)
                </h4>
                <div className="space-y-3 text-neutral-700">
                  <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <span>Enter 100 products manually</span>
                    <span className="font-bold text-red-600">16.7 hours</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <span>Labor cost (@$25/hour)</span>
                    <span className="font-bold text-red-600">$417.50</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <span>Data quality</span>
                    <span className="font-bold text-red-600">Inconsistent</span>
                  </div>
                </div>
              </div>

              {/* New Way */}
              <div>
                <h4 className="text-lg font-bold text-green-600 mb-4 flex items-center gap-2">
                  <span className="text-2xl"></span>
                  The connected path (Quick Start + scan)
                </h4>
                <div className="space-y-3 text-neutral-700">
                  <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <span>Quick Start + Scan enrichment</span>
                    <span className="font-bold text-green-600">55 minutes</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <span>Labor cost (@$25/hour)</span>
                    <span className="font-bold text-green-600">$22.92</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <span>Data quality</span>
                    <span className="font-bold text-green-600">Professional</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Savings Summary */}
            <div className="mt-8 pt-8 border-t-2 border-neutral-200">
              <div className="text-center">
                <p className="text-2xl font-bold text-neutral-900 mb-2">
                    Hours of data entry become a starter catalog in minutes
                </p>
                <p className="text-neutral-600">
                  Generate the products, then scan barcodes to enrich them with real data.
                </p>
              </div>
            </div>
          </motion.div>

          {/* Key Insight */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            className="mt-8 bg-yellow-400 rounded-xl p-6 text-center"
          >
            <p className="text-xl font-bold text-yellow-900 mb-2">
                The Key: They Work TOGETHER, Not Against Each Other
            </p>
            <p className="text-neutral-800 max-w-3xl mx-auto">
              Quick Start Wizard creates the foundation quickly. Product Scanning enriches it with professional product data.
              The result is a more complete catalog with far less manual work.
            </p>
          </motion.div>
        </div>
      </section>

      {/* What You Get Overview */}
      <section className="py-16 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-neutral-900 mb-4 text-center">Complete Online Presence Solution</h2>
          <p className="text-lg text-neutral-600 mb-8 text-center max-w-3xl mx-auto">
            Everything you need to show up where shoppers look — and turn that discovery into visits and sales
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Storefront */}
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 border-2 border-blue-200 rounded-lg p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Complete Storefront</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• Product catalog with search</li>
                <li>• Mobile-responsive design</li>
                <li>• Interactive store maps</li>
                <li>• Automatic SEO optimization</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-blue-300">
                <span className="text-xs font-semibold text-blue-800">No website developer needed!</span>
              </div>
            </div>

            {/* Google Integration */}
            <div className="bg-gradient-to-br from-green-50 to-green-100 border-2 border-green-200 rounded-lg p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Google Integration Suite</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• Google Shopping feeds</li>
                <li>• Business Profile sync</li>
                <li>• Google Maps integration</li>
                <li>• Local SEO optimization</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-green-300">
                <span className="text-xs font-semibold text-green-800">Show up where shoppers search</span>
              </div>
            </div>

            {/* QR Marketing */}
            <div id="qr" className="bg-gradient-to-br from-purple-50 to-purple-100 border-2 border-purple-200 rounded-lg p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">QR Code Marketing</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• High-res QR codes</li>
                <li>• Print-ready formats</li>
                <li>• Product-specific codes</li>
                <li>• Trackable campaigns</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-purple-300">
                <span className="text-xs font-semibold text-purple-800">Bridge print to digital!</span>
              </div>
            </div>

            {/* Analytics */}
            <div className="bg-gradient-to-br from-amber-50 to-amber-100 border-2 border-amber-200 rounded-lg p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Performance Analytics</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• Impression tracking</li>
                <li>• Click analytics</li>
                <li>• Product performance</li>
                <li>• ROI measurement</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-amber-300">
                <span className="text-xs font-semibold text-amber-800">Data-driven decisions!</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Start Comparison */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">Ways to get your inventory in — compared<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-16 bg-blue-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              A faster way to build your first catalog
            </h2>
            <p className="text-xl text-neutral-600">
              Choose the path that fits how your inventory already exists.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Barcode Scanning */}
            <div className="bg-white rounded-xl p-6 border-2 border-red-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">Barcode Scanning</h3>
                <div className="text-red-600 font-semibold text-sm mt-1">Old Way </div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Scan each product manually</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Need expensive equipment</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>3+ hours for 50 products</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Tedious and error-prone</span>
                </li>
              </ul>
            </div>

            {/* CSV Import */}
            <div className="bg-white rounded-xl p-6 border-2 border-orange-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">CSV Import</h3>
                <div className="text-orange-600 font-semibold text-sm mt-1">Better, But... </div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Requires data cleanup</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Need spreadsheet skills</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Format must be perfect</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Still takes 1-2 hours</span>
                </li>
              </ul>
            </div>

            {/* Quick Start */}
            <div className="bg-blue-600 rounded-xl p-6 border-2 border-blue-400 shadow-xl scale-105">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-white">Quick Start Wizard</h3>
                <div className="text-amber-500 font-semibold text-sm mt-1">A quicker way to a full catalog</div>
              </div>
              <ul className="space-y-2 text-sm text-white">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">A 50-product starter catalog in minutes</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">No special equipment needed</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">No spreadsheets required</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Dramatically faster than manual entry</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="inline-block bg-white rounded-lg px-6 py-4 shadow-lg border-2 border-green-200">
              <p className="text-lg font-bold text-neutral-900 mb-1">
                  Getting to a first catalog
              </p>
              <div className="flex items-center justify-center gap-6 text-sm">
                <div>
                  <span className="text-red-600 font-semibold">Scanning or CSV:</span> hours of prep
                </div>
                <div>
                  <span className="text-green-600 font-bold">Quick Start:</span> a starter catalog in minutes
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      </details>

      {/* SKU Scanning Comparison - Product Intelligence */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">How scanning compares — product intelligence in detail<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-16 bg-gradient-to-br from-green-50 via-emerald-50 to-teal-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <div className="inline-block bg-yellow-400 text-green-900 text-sm px-4 py-1 rounded-full font-bold mb-4">
                PRODUCT INTELLIGENCE
            </div>
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Rich product data, without a data team
            </h2>
            <p className="text-xl text-neutral-600">
              Give shoppers the nutrition facts, allergen warnings, and specs they expect from big-chain sites — automatically, from a barcode scan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Shopify/WooCommerce */}
            <div className="bg-white rounded-xl p-6 border-2 border-red-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">Typical store builders</h3>
                <div className="text-red-600 font-semibold text-sm mt-1">Manual by default</div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Product details entered by hand</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Nutrition & allergen data not built in</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Rich product data needs plugins or apps</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Basic product pages out of the box</span>
                </li>
              </ul>
            </div>

            {/* Major Retailers */}
            <div className="bg-white rounded-xl p-6 border-2 border-orange-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">Major chains</h3>
                <div className="text-orange-600 font-semibold text-sm mt-1">Rich data — for a price</div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-500" />
                  <span>Complete nutrition facts</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-500" />
                  <span>Allergen warnings</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-500" />
                  <span>Environmental data</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Requires enterprise data teams</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Out of reach for independents</span>
                </li>
              </ul>
            </div>

            {/* Our Platform */}
            <div className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 border-2 border-green-400 shadow-xl scale-105">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-white">VisibleShelf</h3>
                <div className="text-amber-500 font-semibold text-sm mt-1">Big-chain data, small-retailer simple</div>
              </div>
              <ul className="space-y-2 text-sm text-white">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Complete nutrition facts</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Allergen warnings & dietary info</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Environmental impact data</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Product specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Built for local retailers</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Rich Storefront Examples */}
          <div className="mt-12 bg-white rounded-xl p-8 border-2 border-green-200 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              What Your Customers See on Your Storefront
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Without Our Platform */}
              <div>
                <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4 mb-3">
                  <h4 className="font-bold text-red-900 mb-2"> Without Our Platform</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-red-200">
                      <p className="font-semibold">Coca-Cola 12oz</p>
                      <p className="text-xs text-neutral-500">$1.99</p>
                      <p className="text-xs mt-2 text-neutral-600">That's it. Just name and price.</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-neutral-600 italic">
                  A typical online listing: name and price — and not much else to build a shopper's confidence.
                </p>
              </div>

              {/* With Our Platform */}
              <div>
                <div className="bg-green-50 border-2 border-green-400 rounded-lg p-4 mb-3">
                  <h4 className="font-bold text-green-900 mb-2"> With Our Platform</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-green-400 shadow-sm">
                      <p className="font-semibold">Coca-Cola Classic 12oz</p>
                      <p className="text-xs text-neutral-500 mb-2">$1.99 • By Coca-Cola</p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Nutrition Facts</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Allergen Info</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Ingredients</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Eco-Score</span>
                        </div>
                      </div>
                      <p className="text-xs mt-2 text-green-700 font-medium">+ Product images, specs, and more!</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-green-700 font-medium">
                  Professional product pages that build customer trust and drive sales!
                </p>
              </div>
            </div>
          </div>

          {/* Analytics Dashboard Highlight */}
          <div className="mt-8 bg-blue-600 rounded-xl p-6 text-white">
            <div className="text-center">
              <h3 className="text-2xl font-bold mb-3">PLUS: Real-Time Inventory Intelligence</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Analytics Dashboard</p>
                  <p className="text-xs mt-1 opacity-90">Track your scanning activity</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Data Quality</p>
                  <p className="text-xs mt-1 opacity-90">See completeness metrics</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Preview Tool</p>
                  <p className="text-xs mt-1 opacity-90">Check before you scan</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Cost Savings</p>
                  <p className="text-xs mt-1 opacity-90">See your ROI</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="inline-block bg-white rounded-lg px-6 py-4 shadow-lg border-2 border-green-400">
              <p className="text-lg font-bold text-neutral-900 mb-1">
                Why it matters
              </p>
              <p className="text-sm text-neutral-700">
                Small retailers can now match major chains on product information quality.
                <br />
                <span className="text-green-600 font-semibold">What used to take a data team now happens automatically.</span>
              </p>
            </div>
          </div>
        </div>
      </section>
      </details>

      {/* Chain Management - 8 Propagation Types */}
      <ChainPropagationCallout />

      {/* Features Grid */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Everything your store needs to be found and chosen
            </h2>
            <p className="text-xl text-neutral-600 max-w-2xl mx-auto">
              Inventory, visibility, pickup, and growth tools that work around your counter — not against it.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                className="bg-white border border-neutral-200 rounded-xl p-6 hover:shadow-lg transition-shadow relative"
              >
                {feature.badge && (
                  <div className="absolute -top-2 -right-2 bg-blue-600 text-white text-xs px-3 py-1 rounded-full font-bold shadow-lg">
                    {feature.badge}
                  </div>
                )}
                <div className={`inline-flex items-center justify-center w-16 h-16 rounded-lg ${feature.color} mb-4`}>
                  {feature.icon}
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">{feature.title}</h3>
                <p className="text-neutral-600 mb-4">{feature.description}</p>
                <ul className="space-y-2">
                  {feature.benefits.map((benefit) => (
                    <li key={benefit} className="flex items-center text-sm text-neutral-700">
                      <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      {benefit}
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 14-Day Trial Section */}
      <section className="py-16 bg-gradient-to-r from-green-50 to-emerald-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white border-2 border-green-200 rounded-xl p-8 shadow-lg">
            <div className="flex items-start gap-6">
              <div className="shrink-0 border border-green-300 bg-green-50 px-3 py-2 text-sm font-bold text-green-700">Free trial</div>
              <div className="flex-1">
                <h2 className="text-3xl font-bold text-neutral-900 mb-3">14-Day Free Trial</h2>
                <p className="text-lg text-neutral-700 mb-6">
                  Try any tier with full access to its features. No credit card required.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-3">What's Included:</h3>
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Trial any paid tier before you commit</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Full access to all tier features</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Clover POS integration & real-time sync</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Google Search, Shopping & Maps visibility</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Platform directory & storefront (Storefront+)</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Use your real inventory and storefront data</span>
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-3">What to know:</h3>
                    <ul className="space-y-2 text-sm text-neutral-700">
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>14 days from account creation</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>No credit card required to start</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Choose your tier at signup</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Add payment before trial ends to continue</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Cancel during the trial with no charges</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>If you don't upgrade, your account moves into read-only visibility mode: your storefront, directory, and Google listings stay online, but you can't add or update products or sync new changes until you choose a paid plan.</span>
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="bg-green-50 border border-green-300 rounded-lg p-4">
                  <p className="text-sm text-neutral-800">
                    <strong>Tip:</strong> Use the trial to connect Clover, preview your product visibility, and decide which paid surface fits your store before you pay.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-20 bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Simple, Transparent Pricing
            </h2>
            <p className="text-xl text-neutral-600 max-w-2xl mx-auto mb-6">
              Choose the plan that's right for your business. Individual locations or multi-location chains.
            </p>

            {/* Trial Benefits */}
            <div className="inline-flex items-center gap-6 bg-white border border-primary-200 rounded-lg px-6 py-4 shadow-sm">
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-neutral-900">14-Day Free Trial</span>
              </div>
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-neutral-900">No Credit Card Required</span>
              </div>
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-neutral-900">Cancel Anytime</span>
              </div>
            </div>
          </div>

          {/* Plan Type Tabs */}
          <div className="flex justify-center mb-8">
            <div className="inline-flex bg-white border border-neutral-200 rounded-lg p-1">
              <button className="px-6 py-2 rounded-md bg-primary-600 text-white font-medium text-sm">
                Individual Location
              </button>
              <button className="px-6 py-2 rounded-md text-neutral-600 hover:text-neutral-900 font-medium text-sm">
                Multi-Location Chain
              </button>
            </div>
          </div>

          <div className="space-y-14">
            {([
              { layer: 'presence', title: 'Entry Presence — choose your visibility surface', blurb: 'Pick where you want to be found. Start free, then upgrade the surface you need.' },
              { layer: 'commerce', title: 'Commerce — choose how customers pay', blurb: "Add selling when you're ready: deposits, full online payment, or both." },
            ] as const).map(({ layer, title, blurb }) => (
              <div key={layer}>
                <div className="text-center mb-6">
                  <h3 className="text-2xl font-bold text-neutral-900 mb-2">{title}</h3>
                  <p className="text-neutral-600 max-w-2xl mx-auto">{blurb}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {tiers.filter((t) => t.layer === layer).map((tier, index) => (
                    <motion.div
                      key={tier.name}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: index * 0.1 }}
                      className={`bg-white rounded-xl p-8 ${
                        tier.popular ? 'ring-2 ring-primary-600 shadow-xl scale-105' : 'border border-neutral-200'
                      }`}
                    >
                      {tier.popular && (
                        <Badge variant="outline" className="mb-4 border-2 border-neutral-900 text-neutral-900 font-bold tracking-wide uppercase">Most Popular</Badge>
                      )}
                      <h3 className="text-2xl font-bold text-neutral-900 mb-2">{tier.name}</h3>
                      <p className="text-neutral-600 mb-4">{tier.description}</p>
                      <div className="mb-6">
                        <span className="text-5xl font-bold text-neutral-900">{tier.price}</span>
                        <span className="text-neutral-600">{tier.period}</span>
                      </div>

                      {tier.commerceMode && (
                        <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                          <div className="text-sm text-blue-700">{tier.commerceMode}</div>
                        </div>
                      )}

                      <a href={tier.price === 'Free' ? '/directory/add-business' : withUTM('/auth/signup')} className="block mb-6">
                        <Button className="w-full" variant={tier.popular ? 'primary' : 'secondary'}>
                          {tier.cta}
                        </Button>
                      </a>
                      <ul className="space-y-3">
                        {tier.features.map((feature: any, idx: number) => (
                          <li key={idx} className="flex items-start text-sm text-neutral-700">
                            <svg aria-hidden="true" className="w-5 h-5 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            {typeof feature === 'object' ? feature.featureName || feature.featureKey : feature}
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Chain Pricing Section */}
          <div className="mt-16">
            <div className="text-center mb-8">
              <Badge className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white mb-4">
                  ENTERPRISE CHAIN MANAGEMENT
              </Badge>
              <h3 className="text-3xl font-bold text-neutral-900 mb-3">
                Multi-Location Chain Pricing
              </h3>
              <p className="text-lg text-neutral-600 max-w-2xl mx-auto mb-4">
                Pricing for chains and franchises, with centralized management across locations.
              </p>
              <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-lg p-6 max-w-4xl mx-auto">
                <h4 className="text-xl font-bold text-emerald-900 mb-3">Chain management features</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                  <div className="flex items-start gap-2">
                    <svg aria-hidden="true" className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    <div>
                      <p className="font-semibold text-emerald-900">Chain sync</p>
                      <p className="text-sm text-emerald-700">Distribute hundreds of products to all locations quickly</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <svg aria-hidden="true" className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <div>
                      <p className="font-semibold text-emerald-900">Chain-Wide Updates</p>
                      <p className="text-sm text-emerald-700">Update photos, descriptions, pricing everywhere at once</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <svg aria-hidden="true" className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                    </svg>
                    <div>
                      <p className="font-semibold text-emerald-900">Hero Location</p>
                      <p className="text-sm text-emerald-700">Designate HQ as master catalog source</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <svg aria-hidden="true" className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <div>
                      <p className="font-semibold text-emerald-900">Enter once, publish everywhere</p>
                      <p className="text-sm text-emerald-700">Update products at HQ instead of every location</p>
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-4 border-t border-emerald-200">
                  <p className="text-sm text-emerald-800 text-center">
                    One catalog update at headquarters propagates to every location — no per-store re-entry.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Chain Starter */}
              <div className="bg-white border-2 border-neutral-200 rounded-xl p-6">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xl font-bold text-neutral-900">Chain Starter</h4>
                  <Badge className="bg-blue-100 text-blue-800">${TIER_PRICING.chain_starter}/mo</Badge>
                </div>
                <p className="text-sm text-neutral-600 mb-4">Up to 5 locations • shared SKU pool</p>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>All Starter features per location</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-emerald-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    <span className="font-semibold text-emerald-900">Chain product sync</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Centralized management</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Shared SKU pool</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Organization-wide analytics</span>
                  </li>
                </ul>
                <div className="mt-4 pt-4 border-t border-neutral-200">
                  <p className="text-xs text-green-700 font-semibold">One plan for every location</p>
                </div>
              </div>

              {/* Chain Professional */}
              <div className="bg-white border-2 border-primary-500 rounded-xl p-6 shadow-lg relative">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge className="border-2 border-neutral-900 bg-white text-neutral-900 font-bold tracking-wide">BEST VALUE</Badge>
                </div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xl font-bold text-neutral-900">Chain Professional</h4>
                  <Badge className="bg-purple-100 text-purple-800">$1,999/mo</Badge>
                </div>
                <p className="text-sm text-neutral-600 mb-4">Up to 25 locations • shared SKU pool</p>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>All Professional features per location</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Google Business Profile for all</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Interactive maps for each location</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Consistent branding across all stores</span>
                  </li>
                </ul>
                <div className="mt-4 pt-4 border-t border-neutral-200">
                  <p className="text-xs text-green-700 font-semibold">Google visibility + maps for all locations</p>
                </div>
              </div>

              {/* Chain Enterprise */}
              <div className="bg-white border-2 border-neutral-200 rounded-xl p-6">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xl font-bold text-neutral-900">Chain Enterprise</h4>
                  <Badge className="bg-amber-100 text-amber-800">$4,999/mo</Badge>
                </div>
                <p className="text-sm text-neutral-600 mb-4">Unlimited locations • Unlimited SKUs</p>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>All Enterprise features per location</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>White-label for all locations</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Custom domains for each store</span>
                  </li>
                  <li className="flex items-start">
                    <svg aria-hidden="true" className="w-4 h-4 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Dedicated account manager</span>
                  </li>
                </ul>
                <div className="mt-4 pt-4 border-t border-neutral-200">
                  <p className="text-xs text-neutral-600 font-semibold">Perfect for large chains</p>
                </div>
              </div>
            </div>

            <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-lg text-center">
              <p className="text-sm text-green-900">
                <strong>One subscription, every location:</strong> chain plans cover your whole footprint — no per-store billing to manage.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Commitment Commerce Model Section */}
      <section className="py-20 bg-gradient-to-br from-green-50 to-emerald-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Commitment Commerce: a fairer way to sell
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Our Commitment Commerce model protects retailers while giving shoppers the flexibility they want. A small deposit turns a maybe into a committed visit.
            </p>
          </div>

          {/* Commerce Model Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-16">
            {/* Traditional E-commerce */}
            <div className="bg-white border-2 border-red-200 rounded-xl p-6 shadow-lg">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-red-600">Traditional E-commerce</h3>
                <p className="text-sm text-neutral-600 mt-1">High Risk, High Abandonment</p>
              </div>
              <ul className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>70%+ cart abandonment rate</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>No upfront commitment from shoppers</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>Inventory held without guarantee</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>Full payment required upfront</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>High customer acquisition cost</span>
                </li>
              </ul>
              <div className="mt-4 p-3 bg-red-50 rounded-lg text-center">
                <p className="text-xs text-red-700 font-semibold">Retailer bears all the risk</p>
              </div>
            </div>

            {/* Commitment Commerce */}
            <div className="bg-white border-2 border-green-500 rounded-xl p-6 shadow-lg relative">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="bg-green-500 text-white px-4 py-1 rounded-full text-sm font-bold">
                  VISIBLESHELF
                </span>
              </div>
              <div className="text-center mb-4 mt-2">
                <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-green-600">Commitment Commerce</h3>
                <p className="text-sm text-neutral-600 mt-1">Smart Risk Management</p>
              </div>
              <ul className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>10-15% holding deposit secures commitment</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Shopper financial stake in transaction</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Inventory never held without protection</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Remaining balance paid in store</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Deposit-backed commitment & pickup</span>
                </li>
              </ul>
              <div className="mt-4 p-3 bg-green-50 rounded-lg text-center">
                <p className="text-xs text-green-700 font-semibold">Shared risk, shared success</p>
              </div>
            </div>

            {/* Professional E-commerce */}
            <div className="bg-white border-2 border-amber-200 rounded-xl p-6 shadow-lg">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-amber-600">Professional E-commerce</h3>
                <p className="text-sm text-neutral-600 mt-1">Maximum Flexibility</p>
              </div>
              <ul className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-600" />
                  <span>Shopper chooses payment path</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-600" />
                  <span>Deposit OR full payment option</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-600" />
                  <span>Delivery and fulfillment services</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-600" />
                  <span>Complete online transactions</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-600" />
                  <span>Advanced analytics & insights</span>
                </li>
              </ul>
              <div className="mt-4 p-3 bg-amber-50 rounded-lg text-center">
                <p className="text-xs text-amber-700 font-semibold">Customer choice, retailer control</p>
              </div>
            </div>
          </div>

          {/* Holding Fee Breakdown */}
          <div className="bg-white border-2 border-green-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              How the Holding Fee Model Works
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {/* Step 1 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="text-green-600 font-bold text-xl">1</span>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Shopper Commits</h4>
                <p className="text-sm text-neutral-600">
                  Shopper pays 10-15% holding deposit at checkout. This secures their commitment and reserves the inventory.
                </p>
                <div className="mt-3 p-2 bg-green-50 rounded text-xs text-green-700">
                  Example: $100 item $10-15 deposit
                </div>
              </div>

              {/* Step 2 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="text-blue-600 font-bold text-xl">2</span>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Retailer Protected</h4>
                <p className="text-sm text-neutral-600">
                  Inventory is reserved with financial commitment. No more holding products for shoppers who never show up.
                </p>
                <div className="mt-3 p-2 bg-blue-50 rounded text-xs text-blue-700">
                  Deposit-backed visits
                </div>
              </div>

              {/* Step 3 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="text-purple-600 font-bold text-xl">3</span>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Transaction Completes</h4>
                <p className="text-sm text-neutral-600">
                  Shopper picks up and pays remaining balance in store, or forfeits deposit if they don't show up.
                </p>
                <div className="mt-3 p-2 bg-purple-50 rounded text-xs text-purple-700">
                  Win-win outcome
                </div>
              </div>
            </div>
          </div>

          {/* Abandoned Fee Distribution */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Fair & Transparent Fee Distribution
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Successful Transaction */}
              <div className="p-6 bg-green-50 rounded-lg">
                <h4 className="font-semibold text-green-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Order Fulfilled
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Holding deposit:</span>
                    <span className="font-semibold">Credited to purchase</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform fee:</span>
                    <span className="font-semibold">Small processing fee</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Retailer gets:</span>
                    <span className="font-semibold text-green-600">Full sale revenue</span>
                  </div>
                </div>
              </div>

              {/* Abandoned Transaction */}
              <div className="p-6 bg-amber-50 rounded-lg">
                <h4 className="font-semibold text-amber-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Order Abandoned
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Holding deposit:</span>
                    <span className="font-semibold">Forfeited by shopper</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform fee:</span>
                    <span className="font-semibold">20-25% of deposit</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Retailer gets:</span>
                    <span className="font-semibold text-amber-600">75-80% of deposit</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 p-4 bg-blue-50 rounded-lg text-center">
              <p className="text-sm text-blue-900 font-semibold">
                  The retailer is never the loser. The platform never takes more than it earns.
                The shopper bears the consequence of their own behavior.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Location & Organization Model Section */}
      <section className="py-20 bg-blue-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Built for Multi-Location Success
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Our organization model scales from single locations to enterprise chains. Set your baseline tier and let individual locations upgrade as they grow.
            </p>
          </div>

          {/* Organization vs Individual Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-16">
            {/* Individual Location */}
            <div className="bg-white border-2 border-blue-200 rounded-xl p-6 shadow-lg">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-blue-600">Individual Location</h3>
                <p className="text-sm text-neutral-600 mt-1">Perfect for independent retailers</p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Direct tier selection (Discovery Enterprise)</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Full control over features and capabilities</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Independent billing and management</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Simple setup and administration</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Standalone analytics and reporting</span>
                </div>
              </div>

              <div className="mt-4 p-3 bg-blue-50 rounded-lg text-center">
                <p className="text-xs text-blue-700 font-semibold">Start here, scale later</p>
              </div>
            </div>

            {/* Organization Account */}
            <div className="bg-white border-2 border-purple-500 rounded-xl p-6 shadow-lg relative">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="border-2 border-neutral-900 bg-white text-neutral-900 px-4 py-1 rounded-full text-sm font-bold tracking-wide">
                  ENTERPRISE
                </span>
              </div>
              <div className="text-center mb-4 mt-2">
                <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-purple-600">Organization Account</h3>
                <p className="text-sm text-neutral-600 mt-1">Designed for chains and franchises</p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Set baseline tier for all locations</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Individual locations can upgrade above baseline</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Unified billing and management</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Consolidated analytics across all locations</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Centralized brand control with local flexibility</span>
                </div>
              </div>

              <div className="mt-4 p-3 bg-purple-50 rounded-lg text-center">
                <p className="text-xs text-purple-700 font-semibold">Scale with confidence</p>
              </div>
            </div>
          </div>

          {/* Inheritance & Upgrade Model */}
          <div className="bg-white border-2 border-purple-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              The Inheritance & Upgrade Model
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
              {/* Downward Inheritance */}
              <div className="p-6 bg-purple-50 rounded-lg">
                <h4 className="font-semibold text-purple-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                  Downward Inheritance
                </h4>
                <p className="text-sm text-purple-800 mb-4">
                  All locations automatically receive the organization's baseline tier features.
                </p>
                <div className="bg-white rounded-lg p-4">
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between">
                      <span>Org sets baseline:</span>
                      <span className="font-semibold">Storefront</span>
                    </div>
                    <div className="flex justify-between">
                      <span>All locations get:</span>
                      <span className="font-semibold text-green-600">Storefront features</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Individual upgrades:</span>
                      <span className="font-semibold">Allowed above baseline</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Upward Flexibility */}
              <div className="p-6 bg-indigo-50 rounded-lg">
                <h4 className="font-semibold text-indigo-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                  </svg>
                  Upward Flexibility
                </h4>
                <p className="text-sm text-indigo-800 mb-4">
                  Individual locations can upgrade above the organizational baseline.
                </p>
                <div className="bg-white rounded-lg p-4">
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between">
                      <span>Org baseline:</span>
                      <span className="font-semibold">Storefront</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Flagship upgrades to:</span>
                      <span className="font-semibold text-amber-600">Professional</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Other locations stay at:</span>
                      <span className="font-semibold">Storefront</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Visual Flow */}
            <div className="bg-blue-50 rounded-lg p-6">
              <div className="text-center mb-4">
                <h4 className="font-semibold text-purple-900">Organizational Structure Example</h4>
              </div>
              <div className="flex flex-col lg:flex-row items-center justify-center gap-4">
                <div className="text-center">
                  <div className="w-20 h-20 bg-neutral-100 border border-neutral-200 rounded-lg flex items-center justify-center text-neutral-700 font-bold mb-2">
                    ORG
                  </div>
                  <p className="text-xs font-semibold">Storefront Tier</p>
                  <p className="text-xs text-neutral-600">Baseline</p>
                </div>
                <div className="hidden lg:block text-2xl text-purple-600">↓</div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      A
                    </div>
                    <p className="text-xs font-semibold">Storefront</p>
                    <p className="text-xs text-neutral-600">Baseline</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      B
                    </div>
                    <p className="text-xs font-semibold">Storefront</p>
                    <p className="text-xs text-neutral-600">Baseline</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-amber-500 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      C
                    </div>
                    <p className="text-xs font-semibold">Professional</p>
                    <p className="text-xs text-amber-600">Upgraded</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      D
                    </div>
                    <p className="text-xs font-semibold">Storefront</p>
                    <p className="text-xs text-neutral-600">Baseline</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Location Pricing Tiers */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Multi-Location Pricing Plans
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Small Chains */}
              <div className="border-2 border-blue-200 rounded-lg p-6">
                <div className="text-center mb-4">
                  <h4 className="text-lg font-bold text-blue-600">Small Chains</h4>
                  <p className="text-2xl font-bold text-neutral-900 mb-2">$299<span className="text-sm text-neutral-600">/mo</span></p>
                  <p className="text-sm text-neutral-600">2-5 locations</p>
                </div>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-blue-600" />
                    <span>Baseline tier for all locations</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-blue-600" />
                    <span>$49 per additional location</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-blue-600" />
                    <span>Unified dashboard</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-blue-600" />
                    <span>Consolidated billing</span>
                  </li>
                </ul>
              </div>

              {/* Regional Chains */}
              <div className="border-2 border-purple-200 rounded-lg p-6">
                <div className="text-center mb-4">
                  <h4 className="text-lg font-bold text-purple-600">Regional Chains</h4>
                  <p className="text-2xl font-bold text-neutral-900 mb-2">Custom<span className="text-sm text-neutral-600">/mo</span></p>
                  <p className="text-sm text-neutral-600">6-19 locations</p>
                </div>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-purple-600" />
                    <span>Custom pricing based on volume</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-purple-600" />
                    <span>Dedicated account management</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-purple-600" />
                    <span>Advanced analytics suite</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-purple-600" />
                    <span>Priority support</span>
                  </li>
                </ul>
              </div>

              {/* National Chains */}
              <div className="border-2 border-red-200 rounded-lg p-6">
                <div className="text-center mb-4">
                  <h4 className="text-lg font-bold text-red-600">National Chains</h4>
                  <p className="text-2xl font-bold text-neutral-900 mb-2">Enterprise<span className="text-sm text-neutral-600">/mo</span></p>
                  <p className="text-sm text-neutral-600">20+ locations</p>
                </div>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-red-600" />
                    <span>Enterprise-grade features</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-red-600" />
                    <span>White-label options</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-red-600" />
                    <span>Custom integrations</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckMark className="text-red-600" />
                    <span>Dedicated success team</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Multi-Location Shopper Experience */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Seamless Multi-Location Shopping Experience
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              {/* Discovery */}
              <div className="text-center">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Product Discovery</h4>
                <p className="text-sm text-neutral-600">
                  Shopper searches for products across all nearby locations
                </p>
              </div>

              {/* Location Selection */}
              <div className="text-center">
                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Choose Location</h4>
                <p className="text-sm text-neutral-600">
                  View availability across multiple nearby stores
                </p>
              </div>

              {/* Purchase */}
              <div className="text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Complete Purchase</h4>
                <p className="text-sm text-neutral-600">
                  Checkout at chosen location with preferred payment method
                </p>
              </div>
            </div>

            <div className="bg-blue-50 rounded-lg p-6 text-center">
              <p className="text-sm text-neutral-800 font-semibold mb-2">
                  <strong>Platform Advantage:</strong> Even large retailers struggle with multi-location inventory visibility.
                VisibleShelf delivers it natively through a single Clover integration.
              </p>
              <p className="text-xs text-neutral-600">
                Shoppers see availability across all your locations and choose their preferred store - driving traffic to your entire network.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Competitive Positioning & Market Moat Section */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">Why this position is hard to copy — the market analysis<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-20 bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Why local stores choose VisibleShelf
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              VisibleShelf is built around the realities of independent retail: physical inventory, counter pickup, small teams, and no time for enterprise software projects.
            </p>
          </div>

          {/* Market Problem Analysis */}
          <div className="bg-white border-2 border-red-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              The four barriers local stores face
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Complexity */}
              <div className="text-center">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                </div>
                <h4 className="font-bold text-red-600 mb-2">COMPLEXITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Real-time inventory systems require sophisticated technical architecture
                </p>
                <div className="text-xs text-red-700 bg-red-50 rounded p-2">
                  Small retailers can't build or maintain this infrastructure
                </div>
              </div>

              {/* Connectivity */}
              <div className="text-center">
                <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-orange-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h4 className="font-bold text-orange-600 mb-2">CONNECTIVITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Linking POS inventory to Google requires deep platform integrations
                </p>
                <div className="text-xs text-orange-700 bg-orange-50 rounded p-2">
                  Multiple platforms, APIs, and technical requirements
                </div>
              </div>

              {/* Availability */}
              <div className="text-center">
                <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h4 className="font-bold text-amber-600 mb-2">AVAILABILITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  No existing solution built specifically for small retailers
                </p>
                <div className="text-xs text-amber-700 bg-amber-50 rounded p-2">
                  Big-box built internally, small retailers have no path
                </div>
              </div>

              {/* Affordability */}
              <div className="text-center">
                <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
                  </svg>
                </div>
                <h4 className="font-bold text-yellow-600 mb-2">AFFORDABILITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Small retailers can't sustain enterprise-level technology costs
                </p>
                <div className="text-xs text-yellow-700 bg-yellow-50 rounded p-2">
                  No IT teams, no enterprise budgets, no dedicated resources
                </div>
              </div>
            </div>
          </div>

          {/* Barriers to Entry */}
          <div className="bg-white border-2 border-purple-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Why this is hard to build alone
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Engineering Complexity */}
              <div className="p-6 bg-purple-50 rounded-lg">
                <h4 className="font-semibold text-purple-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                  </svg>
                  Engineering Complexity
                </h4>
                <p className="text-sm text-purple-800 mb-4">
                  The technical barrier is substantial - most underestimate the challenge and walk away.
                </p>
                <ul className="space-y-2 text-sm text-purple-700">
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Clover integration + SEO infrastructure + Google SWIS</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Real-time sync across multiple platforms</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Commerce layer with commitment model</span>
                  </li>
                </ul>
              </div>

              {/* Time to Market */}
              <div className="p-6 bg-indigo-50 rounded-lg">
                <h4 className="font-semibold text-indigo-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Time to Market Advantage
                </h4>
                <p className="text-sm text-indigo-800 mb-4">
                  We're years ahead - starting today means beginning months or years behind.
                </p>
                <ul className="space-y-2 text-sm text-indigo-700">
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Head start compounds with every new retailer</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Network effects grow stronger over time</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Customer acquisition costs increase for followers</span>
                  </li>
                </ul>
              </div>

              {/* Google SWIS Access */}
              <div className="p-6 bg-blue-50 rounded-lg">
                <h4 className="font-semibold text-blue-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                  Google SWIS Integration
                </h4>
                <p className="text-sm text-blue-800 mb-4">
                  Google SWIS is underutilized - we've built the bridge others haven't.
                </p>
                <ul className="space-y-2 text-sm text-blue-700">
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span>See What's In Store integration is complex</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span>Requires deep Google Maps knowledge</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span>Unglamorous work that doesn't attract venture attention</span>
                  </li>
                </ul>
              </div>

              {/* Clover Ecosystem */}
              <div className="p-6 bg-green-50 rounded-lg">
                <h4 className="font-semibold text-green-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  Clover Ecosystem Access
                </h4>
                <p className="text-sm text-green-800 mb-4">
                  Meet retailers where they already work — inside the POS they use every day.
                </p>
                <ul className="space-y-2 text-sm text-green-700">
                  <li className="flex items-start gap-2">
                    <span className="text-green-600 mt-0.5">•</span>
                    <span>Native integration with your existing Clover setup</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-600 mt-0.5">•</span>
                    <span>Your catalog syncs from the system you already run</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-600 mt-0.5">•</span>
                    <span>No new hardware or workflow to learn</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Network Effects */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              How the local network improves
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
              {/* More Retailers */}
              <div className="text-center">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">More Retailers</h4>
                <p className="text-sm text-neutral-600">
                  Each new retailer expands product variety and geographic coverage
                </p>
              </div>

              {/* More Shoppers */}
              <div className="text-center">
                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">More Shoppers</h4>
                <p className="text-sm text-neutral-600">
                  Better selection attracts more shoppers to the platform
                </p>
              </div>

              {/* More Data */}
              <div className="text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Better Data</h4>
                <p className="text-sm text-neutral-600">
                  More activity improves search, recommendations, and insights
                </p>
              </div>
            </div>

            <div className="bg-blue-50 rounded-lg p-6 text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>The network effect:</strong> each new retailer adds more choice for shoppers. More shopper activity improves search and insights, which makes the platform more useful for the next retailer.
              </p>
            </div>
          </div>

          {/* Market Positioning */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Built for the gap in local retail
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Middle Market Neglect */}
              <div className="p-6 bg-red-50 rounded-lg">
                <h4 className="font-semibold text-red-900 mb-4">The gap local retailers are left with</h4>
                <p className="text-sm text-red-800 mb-4">
                  Local retail is too small for enterprise vendors, too complex for website builders, too fragmented for large e-commerce platforms.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Enterprise vendors ignore small retailers</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Website builders lack inventory integration</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">E-commerce platforms target online-only businesses</span>
                  </div>
                </div>
              </div>

              {/* Our Solution */}
              <div className="p-6 bg-green-50 rounded-lg">
                <h4 className="font-semibold text-green-900 mb-4">VisibleShelf is built for that gap</h4>
                <p className="text-sm text-green-800 mb-4">
                  VisibleShelf is built specifically for independent retailers with physical stores — with the exact tools to make their shelves visible.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">Your store is the fulfillment hub, with no delivery fleet to manage</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">Native POS integration with real-time inventory</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">No marketplace commission on in-store sales (protect your margins)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 p-4 bg-neutral-50 rounded-lg text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>In plain terms:</strong> VisibleShelf connects physical shelves to local online discovery, counter pickup, and deposit-backed visits — without asking a small team to become an IT department.
              </p>
            </div>
          </div>
        </div>
      </section>
      </details>

      {/* Platform North Star Section */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">The platform north star<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-20 bg-gradient-to-br from-neutral-900 to-neutral-800 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-bold mb-6">
            What guides the platform
          </h2>
          <div className="text-xl mb-8 space-y-4">
            <p className="text-neutral-700">
              <strong>VisibleShelf meets retailers where they are — and shows them where they could be.</strong>
            </p>
            <p className="text-neutral-600">
              Every tier is powered by the same Clover integration and the same platform infrastructure.
              Retailers move up as their ambition grows — without ever changing systems.
            </p>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-xl p-8 mb-8">
            <h3 className="text-2xl font-bold mb-4">One mission across every tier</h3>
            <p className="text-lg text-neutral-700 mb-6">
              Product visibility that helps neighbors choose your store — without an IT team.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="bg-white/5 rounded-lg p-4">
                <div className="w-12 h-12 bg-blue-500 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">1</span>
                </div>
                <h4 className="font-semibold mb-2">Single Integration</h4>
                <p className="text-neutral-600">
                  One Clover connection powers everything from Google visibility to e-commerce
                </p>
              </div>
              <div className="bg-white/5 rounded-lg p-4">
                <div className="w-12 h-12 bg-purple-500 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">2</span>
                </div>
                <h4 className="font-semibold mb-2">Progressive Growth</h4>
                <p className="text-neutral-600">
                  Start with visibility, grow to full e-commerce at your own pace
                </p>
              </div>
              <div className="bg-white/5 rounded-lg p-4">
                <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">3</span>
                </div>
                <h4 className="font-semibold mb-2">Built to Deliver</h4>
                <p className="text-neutral-600">
                  From Google indexing to deposit-backed visits, every tier delivers value
                </p>
              </div>
            </div>
          </div>

          <div className="text-center">
            <p className="text-lg text-neutral-600 mb-6">
              Start with a free listing. Connect your inventory. Turn on commerce when it pays.
            </p>
            <a href={withUTM('/directory/add-business')}>
              <Button size="lg" className="bg-white text-neutral-900 hover:bg-neutral-100">
                Claim your free listing
              </Button>
            </a>
          </div>
        </div>
      </section>
      </details>

      {/* Comprehensive Capability Matrix */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Capabilities, not just features
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Your plan unlocks capabilities — commerce types, fulfillment, storefront options, coupons, funnels, and more. "Flexible" means every option in that capability is unlocked.
            </p>
          </div>

          {/* Capability Matrix Table - capability-aware, powered by shared component */}
          <CapabilityComparisonMatrix />

          {/* Tier Progression Visual — the V3 layer journey */}
          <div className="mt-16 text-center">
            <h3 className="text-2xl font-bold text-neutral-900 mb-8">Your growth journey</h3>
            <div className="flex flex-col lg:flex-row items-center justify-between gap-4 max-w-5xl mx-auto">
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  1
                </div>
                <h4 className="font-semibold text-emerald-600 mb-1">Free</h4>
                <p className="text-sm text-neutral-600">You're on the map</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  2
                </div>
                <h4 className="font-semibold text-blue-600 mb-1">Starter</h4>
                <p className="text-sm text-neutral-600">Own your listing</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-green-500 to-emerald-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  3
                </div>
                <h4 className="font-semibold text-green-600 mb-1">Discovery</h4>
                <p className="text-sm text-neutral-600">Get found on Google</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  4
                </div>
                <h4 className="font-semibold text-purple-600 mb-1">Storefront</h4>
                <p className="text-sm text-neutral-600">Open your store</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-amber-500 to-orange-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  5
                </div>
                <h4 className="font-semibold text-amber-600 mb-1">Commerce</h4>
                <p className="text-sm text-neutral-600">Start selling</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Payment Path Choice Section */}
      <section className="py-20 bg-gradient-to-br from-amber-50 to-orange-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Shopper Choice, Retailer Control
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Our commerce plans give shoppers the freedom to choose their payment path while retailers maintain complete control over their business.
            </p>
          </div>

          {/* Payment Path Options */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12">
            {/* Commitment Path */}
            <div className="bg-white border-2 border-green-200 rounded-xl p-6 shadow-lg">
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                  <svg aria-hidden="true" className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-green-600">Commitment Path</h3>
                  <p className="text-sm text-neutral-600">Commitment tier &amp; above</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="p-4 bg-green-50 rounded-lg">
                  <h4 className="font-semibold text-green-900 mb-2">How it Works</h4>
                  <ul className="space-y-2 text-sm text-green-800">
                    <li className="flex items-start gap-2">
                      <span className="text-green-600 mt-0.5">•</span>
                      <span>Shopper pays 10-15% holding deposit</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-green-600 mt-0.5">•</span>
                      <span>Inventory reserved immediately</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-green-600 mt-0.5">•</span>
                      <span>Remaining balance paid at pickup</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-green-600 mt-0.5">•</span>
                      <span>Deposit-backed store visits</span>
                    </li>
                  </ul>
                </div>

                <div className="p-4 bg-blue-50 rounded-lg">
                  <h4 className="font-semibold text-blue-900 mb-2">Best For</h4>
                  <ul className="space-y-1 text-sm text-blue-800">
                    <li>• Shoppers who want to see/try products</li>
                    <li>• High-value items requiring inspection</li>
                    <li>• Building customer relationships</li>
                    <li>• Driving additional in-store purchases</li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Full Payment Path */}
            <div className="bg-white border-2 border-amber-200 rounded-xl p-6 shadow-lg">
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center">
                  <svg aria-hidden="true" className="w-6 h-6 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-amber-600">Full Payment Path</h3>
                  <p className="text-sm text-neutral-600">E-commerce & Omnichannel tiers</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="p-4 bg-amber-50 rounded-lg">
                  <h4 className="font-semibold text-amber-900 mb-2">How it Works</h4>
                  <ul className="space-y-2 text-sm text-amber-800">
                    <li className="flex items-start gap-2">
                      <span className="text-amber-600 mt-0.5">•</span>
                      <span>Shopper pays full amount online</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-amber-600 mt-0.5">•</span>
                      <span>Transaction completed immediately</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-amber-600 mt-0.5">•</span>
                      <span>Choose pickup or delivery</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-amber-600 mt-0.5">•</span>
                      <span>Convenience-focused experience</span>
                    </li>
                  </ul>
                </div>

                <div className="p-4 bg-purple-50 rounded-lg">
                  <h4 className="font-semibold text-purple-900 mb-2">Best For</h4>
                  <ul className="space-y-1 text-sm text-purple-800">
                    <li>• Repeat customers who know products</li>
                    <li>• Time-sensitive purchases</li>
                    <li>• Delivery and fulfillment services</li>
                    <li>• Maximum convenience shoppers</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Shopper Experience Flow */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              The Shopper's Decision Journey
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {/* Step 1 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Discover Product</h4>
                <p className="text-sm text-neutral-600">
                  Found on Google, platform, or directory
                </p>
              </div>

              {/* Step 2 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">View Details</h4>
                <p className="text-sm text-neutral-600">
                  Check availability, specs, pricing
                </p>
              </div>

              {/* Step 3 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Choose Path</h4>
                <p className="text-sm text-neutral-600">
                  Select deposit or full payment
                </p>
              </div>

              {/* Step 4 */}
              <div className="text-center">
                <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Complete Purchase</h4>
                <p className="text-sm text-neutral-600">
                  Pay deposit/full amount & checkout
                </p>
              </div>
            </div>

            <div className="mt-8 p-4 bg-gradient-to-r from-green-50 to-amber-50 rounded-lg text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>Result:</strong> Retailer gets a deposit-backed commitment or full payment.
                Shopper gets the flexibility they want. Everyone wins.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-primary-600">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-bold text-white mb-4">
            Ready to bring your physical shelves online?
          </h2>
          <p className="text-xl text-primary-100 mb-8 max-w-2xl mx-auto">
            Your store may already be listed in our directory. Claim it free in a few minutes, connect your inventory—from Clover POS to Google SWIS—and put your products on the map for nearby shoppers.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <a href={withUTM('/directory/add-business')}>
              <Button size="lg" variant="secondary">
                Claim your free listing
              </Button>
            </a>
            <Link href="/settings/contact">
              <Button size="lg" variant="ghost" className="bg-transparent text-white border border-white hover:bg-white hover:text-primary-600">
                Contact Sales
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
