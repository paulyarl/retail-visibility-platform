'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Store } from 'lucide-react';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';

const PRODUCT_LINKS = [
  { href: '/features', label: 'Features' },
  { href: '/features#pricing', label: 'Pricing' },
  { href: '/directory', label: 'Directory' },
];

const PLATFORM_LINKS = [
  { href: '/place/about', label: 'How it works' },
  { href: '/place/about#listing-provenance', label: 'Listing provenance' },
];

const COMPANY_LINKS = [
  { href: '/faq', label: 'FAQ' },
  { href: '/support', label: 'Contact' },
  { href: '/legal', label: 'Legal' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms of Service' },
];

const SOCIAL_LINKS = [
  { href: 'https://www.facebook.com/shelfvisible', label: 'Facebook' },
  { href: 'https://www.instagram.com/shelfvisible', label: 'Instagram' },
  { href: 'https://www.tiktok.com/@shelfvisible', label: 'TikTok' },
  { href: 'https://x.com/shelfvisible', label: 'X' },
  { href: 'https://www.pinterest.com/shelfvisible', label: 'Pinterest' },
  { href: 'https://www.linkedin.com/company/visibleshelf', label: 'LinkedIn' },
  { href: 'https://www.threads.net/@shelfvisible', label: 'Threads' },
];

function FooterGroup({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div className="vs-public-footer-group">
      <h2 className="vs-public-footer-heading">{title}</h2>
      <ul>
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href}>{link.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function PublicFooter() {
  const { settings } = usePlatformSettings();
  const platformName = settings?.platformName || 'VisibleShelf';
  const currentYear = new Date().getFullYear();

  return (
    <footer className="vs-public-footer">
      <div className="vs-public-footer-inner">
        <div className="vs-public-footer-grid">
          <div className="vs-public-footer-brand">
            <Link href="/" className="vs-public-brand">
              <span className="vs-public-brand-mark">
                {settings?.logoUrl ? (
                  <Image
                    src={settings.logoUrl}
                    alt={platformName}
                    width={28}
                    height={28}
                    className="h-7 w-auto object-contain"
                    loading="lazy"
                  />
                ) : (
                  <Store className="w-5 h-5" aria-hidden="true" />
                )}
              </span>
              <span className="vs-public-brand-copy">
                <span className="vs-public-brand-name">{platformName}</span>
              </span>
            </Link>
            <p className="vs-public-footer-description">
              {settings?.platformDescription || 'Free directory listing, Google visibility, and a storefront — one platform to be found and get paid.'}
            </p>
            <div className="vs-public-footer-social" aria-label="Social links">
              {SOCIAL_LINKS.map((link) => (
                <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label}>
                  <span aria-hidden="true">{link.label.slice(0, 2)}</span>
                </a>
              ))}
            </div>
          </div>

          <FooterGroup title="Product" links={PRODUCT_LINKS} />
          <FooterGroup title="Platform" links={PLATFORM_LINKS} />
          <FooterGroup title="Company" links={COMPANY_LINKS} />
        </div>

        <div className="vs-public-footer-bottom">
          <span>© {currentYear} {platformName}. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
