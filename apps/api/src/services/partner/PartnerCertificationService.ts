/**
 * PartnerCertificationService — the §9.4 LMS record behind the portal's
 * Certification tab.
 *
 * Curriculum is the spec's five modules (§1.2): four required + one bonus.
 * Partners self-mark module completion; status auto-advances
 * enrolled → in_progress → completed (all required modules done). The
 * assessment is a human step — `certify` (admin route) mints the
 * certificate_id only from `completed`.
 */
import { prisma } from '../../prisma';

export const CERTIFICATION_MODULES = [
  { key: 'platform_fundamentals', label: 'Platform fundamentals', hours: 2, required: true },
  { key: 'client_onboarding', label: 'Client onboarding mastery', hours: 3, required: true },
  { key: 'agency_workflows', label: 'Agency workflows', hours: 2, required: true },
  { key: 'sales_positioning', label: 'Sales and positioning', hours: 2, required: true },
  { key: 'advanced_swis', label: 'Advanced Google SWIS', hours: 2, required: false },
] as const;

const REQUIRED_KEYS = CERTIFICATION_MODULES.filter((m) => m.required).map((m) => m.key);

export class PartnerCertificationService {
  async enroll(organizationId: string, userId: string): Promise<{ ok: true; enrollment: any }> {
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO partner_certifications (organization_id, user_id)
      VALUES (${organizationId}, ${userId})
      ON CONFLICT (organization_id, user_id) DO UPDATE SET updated_at = partner_certifications.updated_at
      RETURNING id, status, progress, enrolled_at, completed_at, certified_at, certificate_id
    `;
    return { ok: true, enrollment: rows[0] };
  }

  async getStatus(organizationId: string, userId: string): Promise<any | null> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, status, progress, enrolled_at, completed_at, certified_at, certificate_id
      FROM partner_certifications
      WHERE organization_id = ${organizationId} AND user_id = ${userId}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    const progress = row.progress && typeof row.progress === 'object' ? row.progress : {};
    const completedRequired = REQUIRED_KEYS.filter((k) => progress[k]?.completed_at);
    const totalRequired = REQUIRED_KEYS.length;
    return {
      ...row,
      modules: CERTIFICATION_MODULES.map((m) => ({
        ...m,
        completed_at: progress[m.key]?.completed_at ?? null,
      })),
      required_completed: completedRequired.length,
      required_total: totalRequired,
      percent: Math.round((completedRequired.length / totalRequired) * 100),
    };
  }

  /** Mark a module complete — idempotent re-complete is a no-op update.
   *  Status: enrolled→in_progress on first module, →completed when every
   *  required module is done (bonus doesn't gate completion). */
  async completeModule(
    organizationId: string,
    userId: string,
    moduleKey: string,
  ): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
    if (!CERTIFICATION_MODULES.some((m) => m.key === moduleKey)) {
      return { ok: false, error: 'unknown_module' };
    }
    const rows = await prisma.$queryRaw<{ progress: any; status: string }[]>`
      SELECT progress, status FROM partner_certifications
      WHERE organization_id = ${organizationId} AND user_id = ${userId}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return { ok: false, error: 'not_enrolled' };
    if (row.status === 'certified' || row.status === 'lapsed') {
      return { ok: false, error: `status_${row.status}` };
    }

    const progress = row.progress && typeof row.progress === 'object' ? row.progress : {};
    progress[moduleKey] = { completed_at: new Date().toISOString() };

    const requiredDone = REQUIRED_KEYS.every((k) => progress[k]?.completed_at);
    const status = requiredDone ? 'completed' : 'in_progress';

    await prisma.$executeRaw`
      UPDATE partner_certifications
      SET progress = ${JSON.stringify(progress)}::jsonb,
          status = ${status},
          completed_at = CASE WHEN ${requiredDone} THEN now() ELSE completed_at END,
          updated_at = now()
      WHERE organization_id = ${organizationId} AND user_id = ${userId}
    `;
    return { ok: true, status };
  }

  async listEnrollments(organizationId: string) {
    return prisma.$queryRaw<any[]>`
      SELECT user_id, status, progress, enrolled_at, completed_at, certified_at, certificate_id
      FROM partner_certifications
      WHERE organization_id = ${organizationId}
      ORDER BY enrolled_at ASC
    `;
  }

  /** Human assessment step — completed → certified with a minted
   *  certificate_id. Fails from any other status. */
  async certify(
    organizationId: string,
    userId: string,
    issuedBy: string,
  ): Promise<{ ok: true; certificate_id: string } | { ok: false; error: string }> {
    const rows = await prisma.$queryRaw<{ status: string }[]>`
      SELECT status FROM partner_certifications
      WHERE organization_id = ${organizationId} AND user_id = ${userId}
      LIMIT 1
    `;
    if (!rows[0]) return { ok: false, error: 'not_enrolled' };
    if (rows[0].status !== 'completed') return { ok: false, error: `status_${rows[0].status}` };

    const certificateId = `VSC-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    await prisma.$executeRaw`
      UPDATE partner_certifications
      SET status = 'certified', certified_at = now(), certificate_id = ${certificateId}, updated_at = now()
      WHERE organization_id = ${organizationId} AND user_id = ${userId} AND status = 'completed'
    `;
    return { ok: true, certificate_id: certificateId };
  }
}

let instance: PartnerCertificationService | null = null;
export function getPartnerCertificationService(): PartnerCertificationService {
  if (!instance) instance = new PartnerCertificationService();
  return instance;
}
export function resetPartnerCertificationService(): void {
  instance = null;
}
