/**
 * OutboundAutomationAdminService — wraps the outbound automation control
 * plane routes (spec: docs/LocalBiz/OUTBOUND_AUTOMATION_CONTROL_SPEC.md).
 *
 *   GET  /api/admin/outbound-automation/senders
 *   POST /api/admin/outbound-automation/senders/:key/enabled
 *   POST /api/admin/outbound-automation/senders/:key/review
 *   GET  /api/admin/outbound-automation/senders/:key/preview?seedId=
 *   POST /api/admin/outbound-automation/senders/:key/test
 *   GET  /api/admin/outbound-automation/seed-candidates?q=
 */
import { AdminApiSingleton } from '@/providers/base/AdminApiSingleton';

export type SenderCategory = 'automated' | 'transactional' | 'operator';

export interface OutboundSender {
  key: string;
  label: string;
  description: string;
  channel: 'email';
  category: SenderCategory;
  gated: boolean;
  triggers: string[];
  enabled: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
  reviewNote: string | null;
  suppressedCount: number;
  lastSuppressedAt: string | null;
  capabilities: { draft: boolean; testSend: boolean };
}

export interface SenderDraft {
  subject: string;
  html: string;
  text: string;
  to: string | null;
  claimUrl: string | null;
}

export interface SeedCandidate {
  id: string;
  businessName: string;
  city: string | null;
  state: string | null;
  /** The bound owner contact (dps.owner_email) — null when only a listing email exists. */
  ownerEmail: string | null;
  /** The address the draft resolves to: owner_email ?? listing email. */
  contactEmail: string | null;
  status: string;
}

class OutboundAutomationAdminService extends AdminApiSingleton {
  private static instance: OutboundAutomationAdminService;
  static getInstance(): OutboundAutomationAdminService {
    if (!OutboundAutomationAdminService.instance) {
      OutboundAutomationAdminService.instance = new OutboundAutomationAdminService();
    }
    return OutboundAutomationAdminService.instance;
  }
  constructor() {
    super('outbound-automation-admin');
  }

  async listSenders(): Promise<OutboundSender[]> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/outbound-automation/senders',
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.senders ?? [];
  }

  async setEnabled(key: string, enabled: boolean): Promise<OutboundSender | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/outbound-automation/senders/${encodeURIComponent(key)}/enabled`,
      { method: 'POST', body: JSON.stringify({ enabled }) },
      undefined,
      0,
    );
    if (!result.success) return null;
    return ((result.data?.data ?? result.data) as any)?.sender ?? null;
  }

  async markReviewed(key: string, note?: string): Promise<OutboundSender | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/outbound-automation/senders/${encodeURIComponent(key)}/review`,
      { method: 'POST', body: JSON.stringify({ note }) },
      undefined,
      0,
    );
    if (!result.success) return null;
    return ((result.data?.data ?? result.data) as any)?.sender ?? null;
  }

  async preview(key: string, seedId: string): Promise<{ draft?: SenderDraft; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/outbound-automation/senders/${encodeURIComponent(key)}/preview?seedId=${encodeURIComponent(seedId)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return { error: ((result as any)?.error as string) || 'preview_failed' };
    const data = result.data?.data ?? result.data;
    return { draft: (data as any)?.draft };
  }

  async testSend(key: string, input: { to: string; seedId: string }): Promise<{ sent: boolean; subject?: string; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/outbound-automation/senders/${encodeURIComponent(key)}/test`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const data = result.data?.data ?? result.data;
      return { sent: false, error: (data as any)?.error || ((result as any)?.error as string) || 'send_failed' };
    }
    const data = result.data?.data ?? result.data;
    return { sent: true, subject: (data as any)?.subject };
  }

  async seedCandidates(q?: string): Promise<SeedCandidate[]> {
    const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/outbound-automation/seed-candidates${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.seeds ?? [];
  }
}

export const outboundAutomationAdminService = OutboundAutomationAdminService.getInstance();
