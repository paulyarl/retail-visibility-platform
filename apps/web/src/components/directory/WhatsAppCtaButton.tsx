"use client";

import PublicWhatsAppCta from "@/components/public/PublicWhatsAppCta";

interface WhatsAppCtaButtonProps {
  /** Verified WhatsApp number — E.164 digits without '+'. Never the NAP phone. */
  number: string;
  label?: string;
  businessName?: string;
}

/**
 * Backward-compatible wrapper — the canonical implementation is
 * PublicWhatsAppCta (WHATSAPP_PUBLIC_CTA_SPEC). Existing directory contact
 * panels import this; new surfaces should use PublicWhatsAppCta directly.
 */
export default function WhatsAppCtaButton({ number, label = "Chat on WhatsApp", businessName = "" }: WhatsAppCtaButtonProps) {
  return <PublicWhatsAppCta number={number} surface="directory" businessName={businessName} label={label} />;
}
