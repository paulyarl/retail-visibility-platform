import { DEFAULT_TIER } from '@/lib/tiers/tier-defaults';
import type { TenantCreationData } from './CreateTenantModal';

// ─── Layout Variants ───────────────────────────────────────────────

export type TenantsLayoutKey = 'gallery' | 'table' | 'split';

export interface TenantsLayoutMeta {
  label: string;
  description: string;
  icon: string;
}

export const TENANTS_LAYOUT_META: Record<TenantsLayoutKey, TenantsLayoutMeta> = {
  gallery: {
    label: 'Gallery',
    description:
      'Card grid with logos, status dots, and hover actions. Best for visual browsing.',
    icon: '🖼️',
  },
  table: {
    label: 'Table',
    description:
      'Dense sortable rows with inline actions. Best for managing many locations.',
    icon: '📋',
  },
  split: {
    label: 'Split',
    description:
      'Master-detail view with list on left and preview panel on right. Best for quick inspection.',
    icon: '↔️',
  },
};

// ─── View Modes ────────────────────────────────────────────────────

export type TenantsViewMode = 'grid' | 'list';

// ─── Tenant Item ───────────────────────────────────────────────────

export type LocationStatus =
  | 'pending'
  | 'active'
  | 'inactive'
  | 'closed'
  | 'archived';

export type StatusFilterValue =
  | 'all'
  | 'pending'
  | 'active'
  | 'inactive'
  | 'closed'
  | 'archived'
  | 'trial';

export type ChainFilterValue = 'all' | 'chain' | 'standalone';

export type TierFilterValue = 'all' | (string & {});

export type SortByValue = 'name' | 'createdAt' | 'items' | 'users';
export type SortDirValue = 'asc' | 'desc';

export interface TenantItem {
  id: string;
  name: string;
  createdAt?: string;
  status?: string;
  subscriptionStatus?: string;
  subscriptionTier?: string;
  tenantLogo?: string;
  locationStatus?: LocationStatus;
  /** 'directory_seed' = unclaimed seed; claim flips it to 'independent'. */
  orgStandingMode?: string | null;
  /** Seed lifecycle status when the tenant backs a directory seed. */
  seedStatus?: string | null;
  isHeroLocation?: boolean;
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
  organization?: {
    id: string;
    name: string;
    partnerType?: string | null;
  } | null;
  _count?: {
    items?: number;
    users?: number;
  };
}

// ─── Tier Badge Colors (active tiers from subscription_tiers_list) ──

export const TIER_BADGE_CLASSES: Record<string, string> = {
  discovery: 'bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300',
  storefront: 'bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-300',
  commitment:
    'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300',
  ecommerce: 'bg-cyan-50 dark:bg-cyan-900/20 text-cyan-700 dark:text-cyan-300',
  deposits: 'bg-cyan-50 dark:bg-cyan-900/20 text-cyan-700 dark:text-cyan-300',
  omnichannel:
    'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300',
  professional:
    'bg-violet-50 dark:bg-violet-900/20 text-violet-700 dark:text-violet-300',
  chain_directory_presence:
    'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400',
  chain_starter:
    'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300',
  chain_professional:
    'bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-300',
  organization:
    'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300',
  enterprise:
    'bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300',
  default:
    'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400',
};

// Exported for the tier-contract guard (sprint plan 4.4): subset of the
// canonical TIER_DISPLAY_NAMES — where a key is present its value MUST agree
// with the fixture's display_names. Keep this ordered by the customer-facing
// tier ladder; the tenant filter uses the same order.
export const TENANT_TIER_DISPLAY_NAMES: Record<string, string> = {
  directory_presence: 'Get Found',
  google_only: 'Google-Only',
  presence: 'Storefront',
  starter: 'Starter',
  discovery: 'Get Nearby',
  storefront: 'Get Seen',
  commitment: 'Commitment',
  ecommerce: 'E-commerce',
  deposits: 'Get Deposits',
  omnichannel: 'Get Sales',
  professional: 'Get Scale',
  organization: 'Organization',
  enterprise: 'Enterprise',
  chain_directory_presence: 'Get Found Chain',
  chain_starter: 'Chain Starter',
  chain_professional: 'Chain Professional',
  chain_enterprise: 'Chain Enterprise',
};

export function getTenantTierKey(tierKey?: string): string {
  return tierKey || DEFAULT_TIER;
}

export function getTierBadgeClass(tierKey?: string): string {
  if (!tierKey) return TIER_BADGE_CLASSES.default;
  return TIER_BADGE_CLASSES[tierKey] ?? TIER_BADGE_CLASSES.default;
}

export function formatTierDisplay(tierKey?: string): string {
  if (!tierKey) return '';
  return (
    TENANT_TIER_DISPLAY_NAMES[tierKey] ??
    tierKey.charAt(0).toUpperCase() + tierKey.slice(1)
  );
}

// ─── Location-aware labels ─────────────────────────────────────────
// Chain siblings often share one store name ("Kloudz Smoke Shop" ×2).
// Labels mirror the organization naming pattern — "City, ST" — and add
// the street address when name + city still collide (two stores in one
// city). Returns null when the business profile carries no geography.
// LocationGeo is structural so org locationBreakdown rows
// ({tenantId, tenantName, city, …}) satisfy it too.

export interface LocationGeo {
  addressLine1?: string | null;
  city?: string | null;
  state?: string | null;
}

export function tenantCityState(geo: LocationGeo): string | null {
  const city = geo.city?.trim();
  const state = geo.state?.trim();
  if (city) return state ? `${city}, ${state}` : city;
  return state || null;
}

export function tenantLocationLabel(geo: LocationGeo): string | null {
  return tenantCityState(geo) || geo.addressLine1?.trim() || null;
}

export function locationLabels(
  locations: Array<{ id: string; name: string } & LocationGeo>,
): Map<string, string> {
  const labels = new Map<string, string>();
  const base = new Map(
    locations.map((l) => [l.id, tenantLocationLabel(l)] as const),
  );
  for (const location of locations) {
    let label = base.get(location.id) ?? null;
    if (label) {
      const stillAmbiguous = locations.some(
        (other) =>
          other.id !== location.id &&
          other.name === location.name &&
          base.get(other.id) === label,
      );
      const street = location.addressLine1?.trim();
      if (stillAmbiguous && street) label = `${street} · ${label}`;
    }
    if (label) labels.set(location.id, label);
  }
  return labels;
}

// ─── Status Dot Colors ─────────────────────────────────────────────

export const STATUS_DOT_CLASSES: Record<string, string> = {
  active: 'bg-green-500',
  trial: 'bg-blue-500',
  pending: 'bg-amber-500',
  inactive: 'bg-orange-500',
  closed: 'bg-red-500',
  archived: 'bg-neutral-400',
  default: 'bg-neutral-400',
};

export function getStatusDotClass(status?: string): string {
  if (!status) return STATUS_DOT_CLASSES.active;
  return STATUS_DOT_CLASSES[status] ?? STATUS_DOT_CLASSES.default;
}

// ─── Data Hook Interface ───────────────────────────────────────────

export interface TenantsData {
  tenants: TenantItem[];
  loading: boolean;
  error: string | null;

  // URL-derived
  specificTenantId: string | null;
  isViewingSpecificTenant: boolean;
  hasOnboardingData: boolean;
  onboardingName: string | null;
  onboardingPhone: string | null;
  onboardingBusinessType: string | null;

  // Filter state
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  chainFilter: ChainFilterValue;
  setChainFilter: (f: ChainFilterValue) => void;
  statusFilter: StatusFilterValue;
  setStatusFilter: (f: StatusFilterValue) => void;
  tierFilter: TierFilterValue;
  setTierFilter: (f: TierFilterValue) => void;
  /** Opt-in: unclaimed seeds are hidden by default. */
  includeUnclaimedSeeds: boolean;
  setIncludeUnclaimedSeeds: (v: boolean) => void;
  sortBy: SortByValue;
  setSortBy: (s: SortByValue) => void;
  sortDir: SortDirValue;
  setSortDir: (d: SortDirValue) => void;

  // Pagination
  currentPage: number;
  setCurrentPage: (p: number) => void;
  pageSize: number;
  setPageSize: (s: number) => void;

  // View mode
  viewMode: TenantsViewMode;
  setViewMode: (m: TenantsViewMode) => void;

  // Derived
  availableTiers: string[];
  filteredTenants: TenantItem[];
  paginatedTenants: TenantItem[];
  totalCount: number;
  filteredCount: number;
  chainCount: number;
  standaloneCount: number;
  activeCount: number;

  // Actions
  refetch: () => Promise<void>;
  onCreate: (data: TenantCreationData) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  clearAllFilters: () => void;
  clearOnboardingParams: () => void;

  // Permissions
  getPermissions: (tenantId: string) => {
    canEdit: boolean;
    canDelete: boolean;
    canRename: boolean;
  };
}
