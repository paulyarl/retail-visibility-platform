'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Store } from 'lucide-react';
import {
  SiFacebook,
  SiInstagram,
  SiPinterest,
  SiThreads,
  SiTiktok,
  SiX,
} from '@icons-pack/react-simple-icons';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';

function LinkedInIcon() {
  return (
    <svg width={18} height={18} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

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
              <a href="https://www.facebook.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><SiFacebook size={18} color="currentColor" aria-hidden="true" /></a>
              <a href="https://www.instagram.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><SiInstagram size={18} color="currentColor" aria-hidden="true" /></a>
              <a href="https://www.tiktok.com/@shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="TikTok"><SiTiktok size={18} color="currentColor" aria-hidden="true" /></a>
              <a href="https://x.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="X"><SiX size={18} color="currentColor" aria-hidden="true" /></a>
              <a href="https://www.pinterest.com/shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Pinterest"><SiPinterest size={18} color="currentColor" aria-hidden="true" /></a>
              <a href="https://www.linkedin.com/company/visibleshelf" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"><LinkedInIcon /></a>
              <a href="https://www.threads.net/@shelfvisible" target="_blank" rel="noopener noreferrer" aria-label="Threads"><SiThreads size={18} color="currentColor" aria-hidden="true" /></a>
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
            </ul>
          </div>
        </div>

        <div className="vs-public-footer-partner">
          <span>Run stores for clients?</span>
          <a href="/partner">Partner program: one portal for your whole book</a>
          <a href="/partner/pricing">Wholesale pricing</a>
        </div>

        <div className="vs-public-footer-bottom">
          <span>© {currentYear} {platformName}. All rights reserved.</span>
          <nav className="vs-public-footer-legal" aria-label="Legal links">
            <Link href="/legal">Legal</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Service</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
