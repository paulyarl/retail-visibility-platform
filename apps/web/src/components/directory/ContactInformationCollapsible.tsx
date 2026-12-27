"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Globe, Mail, MapPin, Phone } from "lucide-react";
import WhatsAppCtaButton from "./WhatsAppCtaButton";


interface ContactInformationCollapsibleProps {

  tenant?: {
    phone?: string;
    email?: string;
    address?: string;
    id?: string;
    businessName?: string;
    business_name?: string;
  },
  fullAddress: any;
  initialExpanded?: boolean;
  isRetailStore?: boolean;
  showMap?: boolean;
  whatsappCtaNumber?: string | null;
  /** Merchant's external website — pass the resolved URL only when the
   *  directory_entry external-link gate (tier + merchant pref) allows it. */
  websiteUrl?: string | null;
  /** Per-channel email switch (email_display pref) — default shows the row. */
  showEmail?: boolean;
  /** Optional click hook for engagement tracking (e.g. Layer 3 call_clicked). */
  onPhoneClick?: () => void;
  /** Optional click hook for the mailto row (Layer 3 email_clicked). */
  onEmailClick?: () => void;
  /** Optional click hook for the WhatsApp CTA (Layer 3 external_link_clicked). */
  onWhatsappClick?: () => void;
  /** Optional click hook for the website row (external_link_clicked, 'website'). */
  onWebsiteClick?: () => void;

}


export default function ContactInformationCollapsible({
  tenant, fullAddress, initialExpanded = false, isRetailStore = true, showMap = true, whatsappCtaNumber = null, websiteUrl = null, showEmail = true, onPhoneClick, onEmailClick, onWhatsappClick, onWebsiteClick
}: ContactInformationCollapsibleProps) {
  const [isExpanded, setIsExpanded] = useState(initialExpanded);
  // console.log(`[ContactInformationCollapsible] tenant:`, tenant);
  // console.log(`[ContactInformationCollapsible] fullAddress:`, fullAddress);
  // Profile-entered URLs may carry no scheme — a bare domain must not render
  // as a relative link.
  const websiteHref = websiteUrl && !/^https?:\/\//i.test(websiteUrl)
    ? `https://${websiteUrl}`
    : websiteUrl;
  // Count available contact methods
  const contactCount = [
    tenant?.phone,
    showEmail && tenant?.email,
    tenant?.address,
    fullAddress?.fullAddress,
    websiteUrl,
    whatsappCtaNumber
  ].filter(Boolean).length;

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
      {/* Collapsible Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-4 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
            Contact Us
          </h2>
          <span className="text-sm text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-700 px-3 py-1 rounded-full">
            {contactCount} contact method{contactCount !== 1 ? 's' : ''}
          </span>
        </div>
        {isExpanded ? (
          <ChevronUp className="w-5 h-5 text-neutral-500 dark:text-neutral-400" />
        ) : (
          <ChevronDown className="w-5 h-5 text-neutral-500 dark:text-neutral-400" />
        )}
      </button>

      {/* Collapsible Content */}
      {isExpanded && (
        <div className="px-4 pb-4 border-t border-neutral-200 dark:border-neutral-700">
          <div id="contact-section" className="flex w-full  mb-4 h-0.5 bg-gradient-to-r from-transparent via-green-500 to-transparent" />
          {fullAddress && showMap && (
            <div className="flex items-start gap-2 mb-3">
              <MapPin className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-gray-700">{fullAddress}</p>

            </div>

          )}


          {tenant?.phone && (
            <div className="flex items-center gap-2 mb-3">
              <Phone className="w-4 h-4 text-gray-500 flex-shrink-0" />
              <a href={`tel:${tenant.phone}`} onClick={onPhoneClick} className="text-sm text-blue-600 hover:text-blue-700">
                {tenant.phone}
              </a>
            </div>
          )}
          {showEmail && tenant?.email && (
            <div className="flex items-center gap-2 mb-3">
              <Mail className="w-4 h-4 text-gray-500 flex-shrink-0" />
              <a
                href={`mailto:${tenant.email}`}
                onClick={onEmailClick}
                className="text-sm text-blue-600 hover:text-blue-700"
                suppressHydrationWarning
              >
                {tenant.email}
              </a>
            </div>
          )}
          {websiteHref && (
            <div className="flex items-center gap-2 mb-3">
              <Globe className="w-4 h-4 text-gray-500 flex-shrink-0" />
              <a
                href={websiteHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onWebsiteClick}
                className="text-sm text-blue-600 hover:text-blue-700 break-all"
              >
                {websiteHref.replace(/^https?:\/\//i, '')}
              </a>
            </div>
          )}
          {whatsappCtaNumber && (
            <div className="mt-4">
              <WhatsAppCtaButton number={whatsappCtaNumber} businessName={tenant?.businessName || tenant?.business_name || ""} onTrack={onWhatsappClick} />
            </div>
          )}


        </div>
      )}
    </div>
  );
}
