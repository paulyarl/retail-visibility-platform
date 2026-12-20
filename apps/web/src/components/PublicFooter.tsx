'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Store } from 'lucide-react';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';

export default function PublicFooter() {
  const { settings } = usePlatformSettings();
  const platformName = settings?.platformName || 'VisibleShelf';
  const currentYear = new Date().getFullYear();

  return (
    <footer className="vs-public-footer" data-credits>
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
              {settings?.platformDescription || 'Free directory listing, your products on Google, and a storefront — one place to be found and get paid.'}
            </p>
            <div className="vs-public-footer-social" aria-label="Social links">
              <a href="https://www.facebook.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><span aria-hidden="true">Fa</span></a>
              <a href="https://www.instagram.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><span aria-hidden="true">In</span></a>
              <a href="https://www.tiktok.com/@shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="TikTok"><span aria-hidden="true">Ti</span></a>
              <a href="https://x.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="X"><span aria-hidden="true">X</span></a>
              <a href="https://www.pinterest.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Pinterest"><span aria-hidden="true">Pi</span></a>
              <a href="https://www.linkedin.com/company/visibleshelf" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"><span aria-hidden="true">Li</span></a>
              <a href="https://www.threads.net/@shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Threads"><span aria-hidden="true">Th</span></a>
            </div>
          </div>

          <div className="vs-public-footer-group">
            <h2 className="vs-public-footer-heading">Product</h2>
            <ul>
              <li><a href="/features">Features</a></li>
              <li><Link href="/features#pricing">Pricing</Link></li>
              <li><Link href="/directory">Directory</Link></li>
            </ul>
          </div>

          <div className="vs-public-footer-group">
            <h2 className="vs-public-footer-heading">About</h2>
            <ul>
              <li><Link href="/place/about">How it works</Link></li>
              <li><Link href="/place/about#listing-provenance">Listing provenance</Link></li>
            </ul>
          </div>

          <div className="vs-public-footer-group">
            <h2 className="vs-public-footer-heading">Company</h2>
            <ul>
              <li><Link href="/faq">FAQ</Link></li>
              <li><Link href="/support">Contact</Link></li>
              <li><a href="/partner">Partner program</a></li>
              <li><Link href="/legal">Legal</Link></li>
              <li><Link href="/privacy">Privacy Policy</Link></li>
              <li><Link href="/terms">Terms of Service</Link></li>
            </ul>
          </div>
        </div>

        <div className="vs-public-footer-bottom">
          <span>© {currentYear} {platformName}. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
