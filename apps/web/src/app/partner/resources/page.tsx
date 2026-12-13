import type { Metadata } from 'next';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Partner Resources - VisibleShelf',
  description: 'Pitch decks, battle cards, and email templates for certified partners, inside the partner portal.',
};

export default function PartnerResourcesPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">The kit lives in the portal</h1>
          <p className="vs-partner-lede">
            Partner materials ship inside the portal.
          </p>
          <div className="vs-partner-actions">
            <a href="/auth/signup?package=partner_certified" className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <a href="/partner/app" className="vs-partner-btn">Partner portal</a>
          </div>
        </div>
      </section>
      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">What certified partners get</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Sales kit</h3>
              <p>Pitch deck, battle cards, one-pagers.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Outreach templates</h3>
              <p>Email sequences and follow-up copy.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Co-branded assets</h3>
              <p>Merchant explainers carrying your brand.</p>
            </div>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
