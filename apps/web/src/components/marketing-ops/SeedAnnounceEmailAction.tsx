'use client';

/**
 * SeedAnnounceEmailAction — the announce-queue "Send email" action, decoupled
 * from the queue.
 *
 * The queue row only exists for published/invited seeds that carry the
 * `announce_scheduled` marker, so operators had no email path for a business
 * they were viewing anywhere else. The announce-email endpoints are
 * seed-scoped (`/:id/announce-email-draft`, `/:id/announce-email`) — this
 * component wraps the same SendAnnounceEmailModal so any surface that knows
 * a seedId can offer the action: the seed page's Cascade card, the cascade
 * page, and the campaign cockpit's channel surfaces.
 *
 * `target` fields are display prefill only — the modal's draft fetch
 * re-reads contacts, links, and the delivered marker from the server, so a
 * bare `seedId` is enough. Pass `target.announceDeliveredAt` when the caller
 * already knows the marker (avoids a "Send email" → "Follow-up email"
 * re-label when the draft lands).
 */

import { useState } from 'react';
import { Mail } from 'lucide-react';
import SendAnnounceEmailModal, { type AnnounceEmailTarget } from './SendAnnounceEmailModal';

export interface SeedAnnounceEmailActionProps {
  seedId: string;
  /** Convenience for the common case — merged into `target`. */
  businessName?: string | null;
  /** Display prefill for the modal (contacts, urls, delivered marker). */
  target?: Omit<AnnounceEmailTarget, 'seedId'>;
  /** Render as an inline text link (table/link rows) instead of a button. */
  variant?: 'button' | 'link';
  label?: string;
  disabled?: boolean;
  disabledTitle?: string;
  className?: string;
  onSent?: (to: string) => void | Promise<void>;
}

export default function SeedAnnounceEmailAction({
  seedId,
  businessName,
  target,
  variant = 'button',
  label,
  disabled = false,
  disabledTitle,
  className,
  onSent,
}: SeedAnnounceEmailActionProps) {
  const [open, setOpen] = useState(false);

  const emailTarget: AnnounceEmailTarget = {
    businessName: businessName ?? null,
    ...target,
    seedId,
  };

  const text = label ?? (emailTarget.announceDeliveredAt ? 'Follow-up email' : 'Send email');
  const title = disabled
    ? disabledTitle ?? 'Not available'
    : emailTarget.announceDeliveredAt
      ? 'Send a follow-up email to this business'
      : 'Send the announce email to this business';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={title}
        className={
          className ??
          (variant === 'link'
            ? 'inline-flex items-center gap-0.5 text-blue-600 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline dark:text-blue-400'
            : 'inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50')
        }
      >
        <Mail className={variant === 'link' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        {text}
      </button>
      {open && (
        <SendAnnounceEmailModal
          row={emailTarget}
          onClose={() => setOpen(false)}
          onSent={async (to) => {
            setOpen(false);
            await onSent?.(to);
          }}
        />
      )}
    </>
  );
}
