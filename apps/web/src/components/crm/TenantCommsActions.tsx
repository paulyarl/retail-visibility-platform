'use client';

import { useState } from 'react';
import { Mail, PhoneCall } from 'lucide-react';
import SendTenantEmailModal from './SendTenantEmailModal';
import TenantTouchLogModal from './TenantTouchLogModal';

/**
 * TenantCommsActions — the drop-in counterpart of SeedAnnounceEmailAction for
 * tenant surfaces: a "Send email" (free-form compose, logged on send) and a
 * "Log touch" (channel + outcome + notes) pair that both write the tenant's
 * crm_activities ledger. Needs only a tenantId — the email modal resolves
 * recipients from the tenant detail itself.
 */

interface TenantCommsActionsProps {
  tenantId: string;
  tenantName?: string;
  /** Optional button-class override for surfaces with their own action style. */
  buttonClassName?: string;
  /** Fired after a touch is logged or an email is sent — parent refresh hook. */
  onActivity?: () => void | Promise<void>;
}

const DEFAULT_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950';

export default function TenantCommsActions({ tenantId, tenantName, buttonClassName, onActivity }: TenantCommsActionsProps) {
  const [modal, setModal] = useState<'email' | 'touch' | null>(null);
  const buttonClass = buttonClassName || DEFAULT_BUTTON_CLASS;

  const handleDone = async () => {
    setModal(null);
    await onActivity?.();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setModal('email')}
        className={buttonClass}
        title="Send a free-form email to this tenant (logged to their activity feed)"
      >
        <Mail className="w-3.5 h-3.5" />
        Send email
      </button>
      <button
        type="button"
        onClick={() => setModal('touch')}
        className={buttonClass}
        title="Log a communication touch on this tenant's activity feed"
      >
        <PhoneCall className="w-3.5 h-3.5" />
        Log touch
      </button>

      {modal === 'email' && (
        <SendTenantEmailModal
          tenantId={tenantId}
          tenantName={tenantName}
          onClose={() => setModal(null)}
          onSent={handleDone}
        />
      )}
      {modal === 'touch' && (
        <TenantTouchLogModal
          tenantId={tenantId}
          tenantName={tenantName}
          onClose={() => setModal(null)}
          onLogged={handleDone}
        />
      )}
    </>
  );
}
