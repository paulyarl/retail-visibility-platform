/**
 * Visibility State Service
 *
 * Platform-native visibility-state strip (parent spec §15.4 / Slice 6.8):
 * live operational truth — what is claimed, connected, live, stale, missing,
 * or blocked right now. Sibling to SystemStatusService (which answers
 * entitlement/flavored health); this answers "where are my products visible".
 *
 * Every badge is evidence-backed: it cites the row(s) it read and deep-links
 * to the surface that can change the state. Badges never assert state ahead
 * of operational truth — unknown reads as 'inactive', never 'ok'.
 */

import { prisma } from '../prisma';
import { resolveEffectiveCapabilities } from './EffectiveCapabilityResolver';
import { getSkuCapacity } from '../utils/sku-capacity';
import { logger } from '../logger';
import type { EffectiveCapabilities } from './resolvers/types';

// ====================
// TYPES
// ====================

export type VisibilityStatus = 'ok' | 'warning' | 'inactive' | 'blocked';

export interface VisibilityBadge {
  key: string;
  label: string;
  status: VisibilityStatus;
  /** Short human detail, e.g. "Clover · synced 3h ago". */
  detail?: string;
  /** Deep link to the settings surface that owns this state. */
  link?: string;
  /** ISO timestamp of the freshest evidence read, when applicable. */
  as_of?: string;
}

export interface VisibilityStateResponse {
  tenant_id: string;
  generated_at: string;
  badges: VisibilityBadge[];
}

interface BusinessState {
  tenant: {
    id: string;
    slug: string | null;
    subdomain: string | null;
    subscription_tier: string | null;
  } | null;
  directory: {
    listing_origin: string | null;
    is_published: boolean | null;
    slug: string | null;
    created_at: Date | null;
  } | null;
  claimed_at: Date | null;
  sku: { current: number; limit: number; remaining: number } | null;
  clover: Array<{ status: string; mode: string; last_sync_at: Date | null; last_sync_status: string | null }>;
  square: Array<{ enabled: boolean; last_sync_at: Date | null; last_error: string | null }>;
  domain: { status: string; domain: string } | null;
  gbp: { is_published: boolean | null; verification_state: string | null; last_fetched_at: Date | null } | null;
  payments: { activeCount: number; gatewayEnabled: boolean | null };
}

// ====================
// CORE
// ====================

const SYNC_STALE_MS = 48 * 60 * 60 * 1000;

export async function resolveVisibilityState(
  tenantIdOrSlug: string,
): Promise<VisibilityStateResponse | null> {
  try {
    const tenantId = await resolveTenantId(tenantIdOrSlug);
    if (!tenantId) {
      logger.warn('[VisibilityStateService] Tenant not found', undefined, { identifier: tenantIdOrSlug });
      return null;
    }

    const [caps, state] = await Promise.all([
      resolveEffectiveCapabilities(tenantId).catch(() => null),
      fetchBusinessState(tenantId),
    ]);

    return {
      tenant_id: tenantId,
      generated_at: new Date().toISOString(),
      badges: buildBadges(caps, state, tenantId),
    };
  } catch (error) {
    logger.error(
      '[VisibilityStateService] Failed to resolve visibility state: ' +
        (error instanceof Error ? error.message : 'Unknown error'),
      undefined,
      { tenantIdOrSlug, error },
    );
    return null;
  }
}

// ====================
// BADGE BUILDERS
// ====================

function buildBadges(
  caps: EffectiveCapabilities | null,
  state: BusinessState,
  tenantId: string,
): VisibilityBadge[] {
  const badges: VisibilityBadge[] = [];
  const t = `/t/${tenantId}`;

  // 1. Presence — directory listing claim + publish state
  badges.push(buildPresenceBadge(state, t));

  // 2. Catalog — product count vs tier SKU ceiling
  badges.push(buildCatalogBadge(state, t));

  // 3. POS sync — freshest Clover/Square connection evidence
  badges.push(buildPosBadge(state, t));

  // 4. Storefront — entitlement + live surface (subdomain or verified domain)
  badges.push(buildStorefrontBadge(caps, state, t));

  // 5. Google — GBP location verification/publish state
  badges.push(buildGoogleBadge(state, t));

  // 6. Payments — active gateway rows under the payment_gateway capability
  badges.push(buildPaymentsBadge(caps, state, t));

  return badges;
}

function buildPresenceBadge(state: BusinessState, t: string): VisibilityBadge {
  const d = state.directory;
  if (!d) {
    return {
      key: 'presence',
      label: 'Directory listing',
      status: 'inactive',
      detail: 'No listing yet',
      link: `${t}/settings/directory`,
    };
  }
  const claimed = d.listing_origin === 'claimed';
  const since = state.claimed_at ?? d.created_at;
  const sinceLabel = since ? ` · since ${shortDate(since)}` : '';
  if (claimed && d.is_published !== false) {
    return {
      key: 'presence',
      label: 'Directory listing',
      status: 'ok',
      detail: `Owner claimed${sinceLabel} · live`,
      link: `${t}/settings/directory`,
      as_of: d.created_at?.toISOString(),
    };
  }
  if (claimed) {
    return {
      key: 'presence',
      label: 'Directory listing',
      status: 'warning',
      detail: `Claimed${sinceLabel} · unpublished`,
      link: `${t}/settings/directory`,
    };
  }
  return {
    key: 'presence',
    label: 'Directory listing',
    status: 'inactive',
    detail: 'Seed listing · claim pending',
    link: `${t}/settings/directory`,
  };
}

function buildCatalogBadge(state: BusinessState, t: string): VisibilityBadge {
  const sku = state.sku;
  if (!sku) {
    return { key: 'catalog', label: 'Catalog', status: 'inactive', link: `${t}/items` };
  }
  if (sku.current === 0) {
    return {
      key: 'catalog',
      label: 'Catalog',
      status: 'warning',
      detail: 'No products yet',
      link: `${t}/items/create`,
    };
  }
  const pct = sku.limit > 0 ? sku.current / sku.limit : 0;
  const detail = `${sku.current} product${sku.current === 1 ? '' : 's'} · ${sku.remaining} slot${sku.remaining === 1 ? '' : 's'} left`;
  if (sku.remaining <= 0 || pct >= 0.9) {
    return { key: 'catalog', label: 'Catalog', status: 'warning', detail, link: `${t}/items` };
  }
  return { key: 'catalog', label: 'Catalog', status: 'ok', detail, link: `${t}/items` };
}

function buildPosBadge(state: BusinessState, t: string): VisibilityBadge {
  const now = Date.now();
  const candidates: Array<{ provider: string; at: Date | null; stale?: boolean; error?: boolean }> = [];

  for (const c of state.clover) {
    if (c.status !== 'active') continue;
    candidates.push({
      provider: 'Clover',
      at: c.last_sync_at,
      stale: !!c.last_sync_at && now - c.last_sync_at.getTime() > SYNC_STALE_MS,
    });
  }
  for (const s of state.square) {
    if (!s.enabled) continue;
    candidates.push({
      provider: 'Square',
      at: s.last_sync_at,
      stale: !!s.last_sync_at && now - s.last_sync_at.getTime() > SYNC_STALE_MS,
      error: !!s.last_error,
    });
  }

  if (candidates.length === 0) {
    return {
      key: 'pos',
      label: 'POS sync',
      status: 'inactive',
      detail: 'No POS connected',
      link: `${t}/settings/integrations`,
    };
  }

  // Freshest sync wins the badge; un-synced connections surface as warning.
  candidates.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
  const best = candidates[0];
  const link = `${t}/settings/integrations`;

  if (!best.at) {
    return { key: 'pos', label: 'POS sync', status: 'warning', detail: `${best.provider} connected · never synced`, link };
  }
  const rel = relTime(best.at, now);
  if (best.stale || best.error) {
    return {
      key: 'pos',
      label: 'POS sync',
      status: 'warning',
      detail: `${best.provider} · sync stale · last ${rel}`,
      link,
      as_of: best.at.toISOString(),
    };
  }
  return {
    key: 'pos',
    label: 'POS sync',
    status: 'ok',
    detail: `${best.provider} · synced ${rel}`,
    link,
    as_of: best.at.toISOString(),
  };
}

function buildStorefrontBadge(
  caps: EffectiveCapabilities | null,
  state: BusinessState,
  t: string,
): VisibilityBadge {
  const enabled = caps?.effective?.storefront?.enabled ?? false;
  const link = `${t}/settings/storefront-options`;
  if (!enabled) {
    return {
      key: 'storefront',
      label: 'Storefront',
      status: 'inactive',
      detail: 'Not on your plan',
      link: `${t}/settings/subscription`,
    };
  }
  const domain = state.domain?.status === 'active' ? state.domain.domain : null;
  const host = domain ?? state.tenant?.subdomain ?? null;
  if (!host) {
    return {
      key: 'storefront',
      label: 'Storefront',
      status: 'warning',
      detail: 'Enabled · no address set',
      link: `${t}/settings/subdomain`,
    };
  }
  return {
    key: 'storefront',
    label: 'Storefront',
    status: 'ok',
    detail: domain ? `Live · ${domain}` : 'Live · platform subdomain',
    link,
  };
}

function buildGoogleBadge(state: BusinessState, t: string): VisibilityBadge {
  const g = state.gbp;
  const link = `${t}/settings/integration-options`;
  if (!g) {
    return { key: 'google', label: 'Google', status: 'inactive', detail: 'No Business Profile linked', link };
  }
  const live = g.is_published === true || g.verification_state === 'VERIFIED';
  if (live) {
    return {
      key: 'google',
      label: 'Google',
      status: 'ok',
      detail: `Business Profile live${g.last_fetched_at ? ` · checked ${relTime(g.last_fetched_at, Date.now())}` : ''}`,
      link,
      as_of: g.last_fetched_at?.toISOString(),
    };
  }
  return {
    key: 'google',
    label: 'Google',
    status: 'warning',
    detail: `Profile linked · ${g.verification_state === 'VERIFIED' ? 'not published' : 'verification pending'}`,
    link,
  };
}

function buildPaymentsBadge(
  caps: EffectiveCapabilities | null,
  state: BusinessState,
  t: string,
): VisibilityBadge {
  const link = `${t}/settings/payment-gateways`;
  const entitled = caps?.effective?.payment_gateway?.enabled ?? false;
  if (!entitled) {
    return { key: 'payments', label: 'Payments', status: 'inactive', detail: 'Not on your plan', link };
  }
  if (state.payments.activeCount > 0) {
    return {
      key: 'payments',
      label: 'Payments',
      status: 'ok',
      detail: `${state.payments.activeCount} gateway${state.payments.activeCount === 1 ? '' : 's'} active`,
      link,
    };
  }
  if (state.payments.gatewayEnabled === false) {
    return { key: 'payments', label: 'Payments', status: 'inactive', detail: 'Gateways disabled', link };
  }
  return { key: 'payments', label: 'Payments', status: 'warning', detail: 'No gateway connected', link };
}

// ====================
// DATA ACCESS
// ====================

async function resolveTenantId(identifier: string): Promise<string | null> {
  const byId = await prisma.tenants.findUnique({
    where: { id: identifier },
    select: { id: true },
  });
  if (byId) return byId.id;
  const bySlug = await prisma.tenants.findFirst({
    where: { slug: identifier },
    select: { id: true },
  });
  return bySlug?.id ?? null;
}

async function fetchBusinessState(tenantId: string): Promise<BusinessState> {
  const tenant = await prisma.tenants.findUnique({
    where: { id: tenantId },
    select: { id: true, slug: true, subdomain: true, subscription_tier: true },
  }).catch(() => null);

  const [
    directory,
    seed,
    sku,
    clover,
    square,
    domain,
    gbp,
    gatewayRows,
    gatewaySettings,
  ] = await Promise.all([
    prisma.directory_listings_list.findFirst({
      where: { tenant_id: tenantId },
      select: { listing_origin: true, is_published: true, slug: true, created_at: true },
    }).catch(() => null),

    prisma.directory_presence_seeds.findUnique({
      where: { tenant_id: tenantId },
      select: { claimed_at: true },
    }).catch(() => null),

    getSkuCapacity(tenantId).catch(() => null),

    prisma.clover_integrations_list.findMany({
      where: { tenant_id: tenantId },
      select: { status: true, mode: true, last_sync_at: true, last_sync_status: true },
    }).catch(() => []),

    prisma.square_integrations_list.findMany({
      where: { tenant_id: tenantId },
      select: { enabled: true, last_sync_at: true, last_error: true },
    }).catch(() => []),

    prisma.custom_domains.findFirst({
      where: { tenant_id: tenantId, status: 'active' },
      select: { status: true, domain: true },
      orderBy: { is_primary: 'desc' },
    }).catch(() => null),

    prisma.gbp_locations_list.findFirst({
      where: { tenant_id: tenantId },
      select: { is_published: true, verification_state: true, last_fetched_at: true },
      orderBy: { updated_at: 'desc' },
    }).catch(() => null),

    prisma.tenant_payment_gateways.findMany({
      where: { tenant_id: tenantId, is_active: true },
      select: { id: true },
    }).catch(() => []),

    prisma.tenant_payment_gateway_settings.findUnique({
      where: { tenant_id: tenantId },
      select: { gateway_enabled: true },
    }).catch(() => null),
  ]);

  return {
    tenant,
    directory,
    claimed_at: seed?.claimed_at ?? null,
    sku: sku ? { current: sku.current, limit: sku.limit, remaining: sku.remaining } : null,
    clover,
    square,
    domain,
    gbp,
    payments: {
      activeCount: gatewayRows.length,
      gatewayEnabled: gatewaySettings?.gateway_enabled ?? null,
    },
  };
}

// ====================
// FORMAT HELPERS
// ====================

function shortDate(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function relTime(d: Date, now: number): string {
  const diff = now - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return shortDate(d);
}
