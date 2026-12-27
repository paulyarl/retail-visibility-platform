"use client";

import PublicWhatsAppCta from "@/components/public/PublicWhatsAppCta";

interface WhatsAppCtaButtonProps {
  /** Verified WhatsApp number — E.164 digits without '+'. Never the NAP phone. */
  number: string;
  label?: string;
  businessName?: string;
  /** Optional fire-and-forget click tracker supplied by the surface. */
  onTrack?: () => void;
}

/**
 * Backward-compatible wrapper — the canonical implementation is
 * PublicWhatsAppCta (WHATSAPP_PUBLIC_CTA_SPEC). Existing directory contact
 * panels import this; new surfaces should use PublicWhatsAppCta directly.
 */
export default function WhatsAppCtaButton({ number, label = "Chat on WhatsApp", businessName = "", onTrack }: WhatsAppCtaButtonProps) {
  return <PublicWhatsAppCta number={number} surface="directory" businessName={businessName} label={label} onTrack={onTrack} />;
}
