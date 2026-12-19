import { MapPin, Phone, Mail, Globe, ShoppingBag, MessageCircle } from 'lucide-react';
import type { SectionDataBag } from '@/lib/page-sections/types';
import { whatsappHref } from '@/lib/whatsapp';
import PublicWhatsAppCta from '@/components/public/PublicWhatsAppCta';

export function FindUsSection({ data, props }: { data: SectionDataBag; props: Record<string, unknown> }) {
  const { address, phone, email, website, whatsapp } = data.contact;
  if (!address && !phone && !email && !website && !whatsapp) return null;

  const heading = (props.heading as string) || 'Visit Us';
  const ctaLabel = (props.ctaLabel as string) || 'Shop Online';
  const directionsUrl = address
    ? `https://maps.google.com/?q=${encodeURIComponent(address)}`
    : null;

  return (
    <section className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 p-6 sm:p-8">
      <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{heading}</h2>
      <ul className="space-y-3 text-neutral-700 dark:text-neutral-300">
        {address && (
          <li className="flex items-start gap-3">
            <MapPin className="h-5 w-5 text-primary-600 mt-0.5 shrink-0" />
            <span>{address}</span>
          </li>
        )}
        {phone && (
          <li className="flex items-start gap-3">
            <Phone className="h-5 w-5 text-primary-600 mt-0.5 shrink-0" />
            <a href={`tel:${phone}`} className="text-primary-600 dark:text-primary-400 hover:underline">{phone}</a>
          </li>
        )}
        {email && (
          <li className="flex items-start gap-3">
            <Mail className="h-5 w-5 text-primary-600 mt-0.5 shrink-0" />
            <a href={`mailto:${email}`} className="text-primary-600 dark:text-primary-400 hover:underline">{email}</a>
          </li>
        )}
        {whatsapp && whatsappHref(whatsapp) && (
          <li className="flex items-start gap-3">
            <MessageCircle className="h-5 w-5 text-primary-600 mt-0.5 shrink-0" />
            <a
              href={whatsappHref(whatsapp)!}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-600 dark:text-primary-400 hover:underline"
            >
              WhatsApp +{whatsapp}
            </a>
          </li>
        )}
        {website && (
          <li className="flex items-start gap-3">
            <Globe className="h-5 w-5 text-primary-600 mt-0.5 shrink-0" />
            <a href={website} target="_blank" rel="noopener noreferrer" className="text-primary-600 dark:text-primary-400 hover:underline break-all">
              {website}
            </a>
          </li>
        )}
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        {directionsUrl && (
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-primary-600 px-4 py-2 text-sm font-semibold text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/30 transition-colors"
          >
            <MapPin className="h-4 w-4" />
            Get Directions
          </a>
        )}
        {whatsapp && (
          <PublicWhatsAppCta
            number={whatsapp}
            surface="storefront"
            businessName={data.displayName}
            variant="labeled"
          />
        )}
        <a
          href={data.pathFor('/')}
          className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 transition-colors"
        >
          <ShoppingBag className="h-4 w-4" />
          {ctaLabel}
        </a>
      </div>
    </section>
  );
}
