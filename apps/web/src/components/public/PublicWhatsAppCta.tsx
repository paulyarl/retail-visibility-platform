"use client";

import { MessageCircle } from "lucide-react";

/**
 * PublicWhatsAppCta — shared merchant WhatsApp click-to-chat action for all
 * public surfaces (WHATSAPP_PUBLIC_CTA_SPEC, 2026-12-16).
 *
 * wa.me click-to-chat only — no Meta Cloud API dependency. The number is the
 * merchant's explicitly opted-in whatsapp_number (E.164 digits), never derived
 * from the listing phone. Visibility is resolved server-side: callers pass the
 * number only when the capability gate + merchant toggle both allow it, so
 * this component renders whenever it receives a valid number.
 *
 * Default presentation follows the reference implementation (UENI): a compact
 * green circular icon button that sits beside the phone number in contact
 * zones. Pass variant="labeled" where a text label helps (e.g. product detail
 * "Ask if available").
 */

export type WhatsAppCtaSurface = "directory" | "storefront" | "product" | "place";

interface PublicWhatsAppCtaProps {
  /** Verified WhatsApp number — E.164 digits without '+'. Never the NAP phone. */
  number: string;
  surface: WhatsAppCtaSurface;
  businessName: string;
  /** Product surface only — used in the availability prefill. */
  productName?: string;
  /** Product surface only — appended to the prefill so the merchant sees what was asked about. */
  productUrl?: string;
  /** Override the default per-surface label (used for aria-label always; visible text only in labeled variant). */
  label?: string;
  /** icon = compact circular button beside the phone number (reference impl); labeled = icon + text pill. */
  variant?: "icon" | "labeled";
  className?: string;
  /** Optional fire-and-forget click tracker supplied by the surface. */
  onTrack?: () => void;
}

const DEFAULT_LABELS: Record<WhatsAppCtaSurface, string> = {
  directory: "Chat on WhatsApp",
  storefront: "Message the store",
  product: "Ask if available",
  place: "Chat on WhatsApp",
};

function buildPrefill(props: Pick<PublicWhatsAppCtaProps, "surface" | "businessName" | "productName" | "productUrl">): string {
  const business = props.businessName || "there";
  switch (props.surface) {
    case "product": {
      const product = props.productName ? `, is ${props.productName} available right now?` : ", is this item available right now?";
      const url = props.productUrl ? `\n${props.productUrl}` : "";
      return `Hi ${business}${product}${url}`;
    }
    case "storefront":
      return `Hi ${business}, I found your storefront and wanted to ask a question.`;
    case "directory":
    case "place":
    default:
      return `Hi ${business}, I found your listing on VisibleShelf and wanted to ask a question.`;
  }
}

export function buildWhatsAppCtaHref(
  number: string,
  props: Pick<PublicWhatsAppCtaProps, "surface" | "businessName" | "productName" | "productUrl">,
): string | null {
  const digits = number.replace(/[^\d]/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(buildPrefill(props))}`;
}

export default function PublicWhatsAppCta(props: PublicWhatsAppCtaProps) {
  const href = buildWhatsAppCtaHref(props.number, props);
  if (!href) return null;

  const label = props.label ?? DEFAULT_LABELS[props.surface];
  const variant = props.variant ?? "icon";

  if (variant === "icon") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={props.onTrack}
        aria-label={label}
        title={label}
        className={
          props.className ??
          "inline-flex items-center justify-center w-9 h-9 rounded-full bg-green-500 text-white hover:bg-green-600 transition-colors flex-shrink-0"
        }
      >
        <MessageCircle className="w-5 h-5" aria-hidden="true" />
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={props.onTrack}
      className={
        props.className ??
        "inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors"
      }
    >
      <MessageCircle className="w-4 h-4" aria-hidden="true" />
      {label}
    </a>
  );
}
