import type { Metadata } from 'next';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Partner Case Studies - VisibleShelf',
  description: 'Real outcomes from agency partners, published with the first certified cohort.',
};

export default function PartnerCaseStudiesPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">Real stories beat adjectives</h1>
          <p className="vs-partner-lede">
            Case studies publish when the first cohort produces them.
          </p>
          <div className="vs-partner-actions">
            <a href="/auth/signup?package=partner_certified" className="vs-partner-btn vs-partner-btn-primary">Join the first cohort</a>
          </div>
        </div>
      </section>
      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">The bar we publish</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Named agency</h3>
              <p>Every study names the partner.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Named merchants</h3>
              <p>And the clients involved.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Measured outcome</h3>
              <p>The same evidence bar as our storefronts.</p>
            </div>
          </div>
          <p className="vs-partner-note">
            No illustrative testimonials. Studies land when the first cohort produces them.
          </p>
        </div>
      </section>
    </PartnerChrome>
  );
}
