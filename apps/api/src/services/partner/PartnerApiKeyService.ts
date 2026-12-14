/**
 * PartnerApiKeyService — credentials for Agency API v1 (`/api/v1/agency/*`,
 * AGENCY_ENGAGEMENT_SPEC §9.1).
 *
 * Keys are minted from the session-auth partner portal (`POST
 * /api/partner/api-keys`), shown once in plaintext, and stored as sha256
 * hashes — same convention as webhook signing secrets. `resolve` is the
 * machine-facing half: hash lookup → org id, with `last_used_at` touch and
 * the agency-org check (a revoked key or non-agency org never resolves).
 */
import crypto from 'crypto';
import { prisma } from '../../prisma';

const MAX_ACTIVE_KEYS = 10;
const KEY_PREFIX = 'vsa_';

export class PartnerApiKeyService {
  /** Mint a key. Returns the plaintext once — it is never stored or listed. */
  async mint(input: { organizationId: string; label?: string; createdBy: string }): Promise<
    { ok: true; key: string; record: any } | { ok: false; error: string }
  > {
    const counts = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM partner_api_keys
      WHERE organization_id = ${input.organizationId} AND status = 'active'
    `;
    if ((counts[0]?.n ?? 0) >= MAX_ACTIVE_KEYS) return { ok: false, error: 'key_limit_reached' };

    const key = KEY_PREFIX + crypto.randomBytes(24).toString('hex'); // vsa_ + 48 hex
    const prefix = key.slice(0, KEY_PREFIX.length + 8);
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    const label = input.label?.trim().slice(0, 100) || null;

    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO partner_api_keys (organization_id, prefix, key_hash, label, created_by)
      VALUES (${input.organizationId}, ${prefix}, ${hash}, ${label}, ${input.createdBy})
      RETURNING id, prefix, label, status, created_at
    `;
    return { ok: true, key, record: rows[0] };
  }

  async list(organizationId: string) {
    return prisma.$queryRaw<any[]>`
      SELECT id, prefix, label, status, last_used_at, created_at, revoked_at
      FROM partner_api_keys
      WHERE organization_id = ${organizationId}
      ORDER BY created_at DESC
    `;
  }

  async revoke(organizationId: string, keyId: string): Promise<boolean> {
    const n = await prisma.$executeRaw`
      UPDATE partner_api_keys
      SET status = 'revoked', revoked_at = now()
      WHERE id = ${keyId}::uuid AND organization_id = ${organizationId} AND status = 'active'
    `;
    return Number(n) > 0;
  }

  /** Bearer credential → owning agency org. Returns null for unknown,
   *  revoked, or non-agency-org keys. Touches last_used_at (non-fatal). */
  async resolve(key: string): Promise<{ organizationId: string; keyId: string } | null> {
    if (!key.startsWith(KEY_PREFIX) || key.length < 20) return null;
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    const rows = await prisma.$queryRaw<{ id: string; organization_id: string }[]>`
      SELECT k.id, k.organization_id
      FROM partner_api_keys k
      JOIN organizations_list o ON o.id = k.organization_id
      WHERE k.key_hash = ${hash}
        AND k.status = 'active'
        AND COALESCE(o.partner_type, o.metadata->>'type') = 'agency'
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    prisma.$executeRaw`
      UPDATE partner_api_keys SET last_used_at = now() WHERE id = ${row.id}::uuid
    `.catch(() => undefined);
    return { organizationId: row.organization_id, keyId: row.id };
  }
}

let instance: PartnerApiKeyService | null = null;
export function getPartnerApiKeyService(): PartnerApiKeyService {
  if (!instance) instance = new PartnerApiKeyService();
  return instance;
}
export function resetPartnerApiKeyService(): void {
  instance = null;
}
