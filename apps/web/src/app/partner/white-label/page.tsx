import type { Metadata } from 'next';
import Link from 'next/link';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'White-Label Platform - VisibleShelf',
  description: 'Full white-label embedding for Strategic partners, your brand, your domain, platform engine underneath.',
};

export default function PartnerWhiteLabelPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">Your platform. Our engine.</h1>
          <p className="vs-partner-lede">
            The whole stack under your brand. Our engine underneath.
          </p>
          <div className="vs-partner-actions">
            <Link href="/partner/agreement" className="vs-partner-btn">Talk terms</Link>
            <Link href="/contact" className="vs-partner-btn vs-partner-btn-quiet">Contact partnerships</Link>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Commercial terms</h2>
          <div className="vs-partner-table-wrap">
            <table className="vs-partner-table">
              <tbody>
                <tr><td>Platform fee</td><td className="mono">$49/mo flat per active merchant</td><td>Replaces the per-package wholesale rate card, any package at the flat rate</td></tr>
                <tr><td>Minimum commitment</td><td className="mono">25 merchants or $1,225/mo floor</td><td>25 × flat rate</td></tr>
                <tr><td>Setup fee</td><td className="mono">$5,000 one-time</td><td>Branding, domain, config, training</td></tr>
                <tr><td>Upsell share</td><td className="mono">30% to you</td><td>On platform-billed add-ons and multi-location upgrades, never both margin and share on one charge</td></tr>
                <tr><td>Term</td><td className="mono">12 months, auto-renew</td><td></td></tr>
                <tr><td>SLA</td><td className="mono">99.9% uptime</td><td>Under 4hr critical response, under 24hr standard</td></tr>
              </tbody>
            </table>
          </div>
          <p className="vs-partner-note">Program terms are provisional pending the launch pricing pass.</p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Eligibility</h2>
          <ol className="vs-partner-steps">
            <li><span>Strategic level, 25+ clients, billings threshold.</span></li>
            <li><span>A dedicated ops person on your side.</span></li>
            <li><span>Technical capability: DNS, SSL, email deliverability.</span></li>
            <li><span>Compliance readiness: merchant agreements, data addenda.</span></li>
            <li><span>Signed twelve-month volume commitment.</span></li>
          </ol>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Availability</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Your domain</h3>
              <p>Host theming and per-org brand resolution.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Your identity</h3>
              <p>Auth and sender domains under your brand.</p>
            </div>
            <div className="vs-partner-card">
              <h3>After first LOI</h3>
              <p>Builds start on the first signed letter of intent.</p>
            </div>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
