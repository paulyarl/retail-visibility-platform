/**
 * OrgPropagationPolicyService — per-channel propagation policy modes.
 *
 * Spec: docs/ORG_PACKAGE_REALIGNMENT_SPEC.md §3a ("Policy modes").
 * Config lives in organizations_list.metadata.propagation_policy:
 *   { "<channel>": { "mode": "lock" | "default" | "suggest", "updated_at": ISO } }
 *
 * Semantics:
 *   lock    — org mandates; member edits of the channel are rejected (403) and
 *             propagate apply overwrites member rows. `organization` tier only.
 *   default — org seeds; member may customize between pushes (propagate still
 *             overwrites on next push). Implicit mode for all chain_* tiers.
 *   suggest — org proposes; propagate apply fills only rows the member lacks —
 *             member-customized rows are skipped, not overwritten.
 *
 * Channels are the propagation_* tier_features vocabulary (hours, products,
 * categories, brand, flags, profile, roles) — unknown channels get 'default'.
 */

import { prisma } from '../prisma';

export type PropagationPolicyMode = 'lock' | 'default' | 'suggest';
export type PropagationApplyMode = 'overwrite' | 'fill';

const VALID_MODES: readonly PropagationPolicyMode[] = ['lock', 'default', 'suggest'];

/** Channels a policy may be set on. Mirrors tier_features propagation_* keys. */
export const PROPAGATION_CHANNELS = [
  'hours',
  'products',
  'categories',
  'brand',
  'flags',
  'profile',
  'roles',
] as const;
export type PropagationChannel = (typeof PROPAGATION_CHANNELS)[number];

interface PolicyEntry {
  mode?: string;
  updated_at?: string;
}

type PolicyMap = Record<string, PolicyEntry>;

export function readPolicyMap(metadata: unknown): PolicyMap {
  const policy = (metadata as any)?.propagation_policy;
  return policy && typeof policy === 'object' ? (policy as PolicyMap) : {};
}

export function modeForChannel(metadata: unknown, channel: string): PropagationPolicyMode {
  const mode = readPolicyMap(metadata)[channel]?.mode;
  return (VALID_MODES as readonly string[]).includes(mode ?? '') ? (mode as PropagationPolicyMode) : 'default';
}

/**
 * Resolve the policy mode for a tenant's channel. 'default' when the tenant
 * isn't in an org, the org is missing, or no policy is configured.
 */
export async function getTenantChannelMode(
  tenantId: string,
  channel: string,
): Promise<{ mode: PropagationPolicyMode; organizationId: string | null }> {
  const tenant = await prisma.tenants.findUnique({
    where: { id: tenantId },
    select: { organization_id: true },
  });
  if (!tenant?.organization_id) return { mode: 'default', organizationId: null };

  const org = await prisma.organizations_list.findUnique({
    where: { id: tenant.organization_id },
    select: { metadata: true },
  });
  return { mode: modeForChannel(org?.metadata, channel), organizationId: tenant.organization_id };
}

/** lock|default overwrite on apply; suggest fills only absent rows. */
export function applyModeFor(mode: PropagationPolicyMode): PropagationApplyMode {
  return mode === 'suggest' ? 'fill' : 'overwrite';
}

/**
 * Only the `organization` tier may set lock/suggest — chains get implicit
 * `default` (owner trusts locations). Returns an error string or null.
 */
export function policyWriteError(
  orgTier: string | null | undefined,
  channel: string,
  mode: PropagationPolicyMode,
): string | null {
  if (!VALID_MODES.includes(mode)) return `invalid mode "${mode}"`;
  if (!(PROPAGATION_CHANNELS as readonly string[]).includes(channel)) return `unknown channel "${channel}"`;
  if (mode !== 'default' && orgTier !== 'organization') {
    return `mode "${mode}" requires the organization tier (chains run implicit "default")`;
  }
  return null;
}
