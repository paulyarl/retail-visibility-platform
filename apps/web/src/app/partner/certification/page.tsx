import type { Metadata } from 'next';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Partner Certification - VisibleShelf',
  description: 'Free nine-hour certification for agency partners: curriculum, requirements, and what it includes.',
};

const MODULES = [
  { name: 'Platform Fundamentals', hours: 2, covers: 'How the platform works: client packages, features, and POS integrations' },
  { name: 'Client Onboarding Mastery', hours: 3, covers: 'Claim flow, POS connect, catalog sync, Google checklist' },
  { name: 'Agency Workflows', hours: 2, covers: 'Multi-client dashboard, bulk operations, reporting, white-label settings' },
  { name: 'Sales & Positioning', hours: 2, covers: 'Pitch deck, objection handling, pricing, competitive differentiation' },
];

export default function PartnerCertificationPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">Nine hours to partner</h1>
          <p className="vs-partner-lede">
            Free, self-paced with live sessions, assessment at 80% or better.
          </p>
          <div className="vs-partner-actions">
            <a href="/auth/signup?package=partner_certified" className="vs-partner-btn vs-partner-btn-primary">Enroll free</a>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Curriculum</h2>
          <div className="vs-partner-table-wrap">
            <table className="vs-partner-table">
              <thead>
                <tr>
                  <th>Module</th>
                  <th align="right">Hours</th>
                  <th>Covers</th>
                </tr>
              </thead>
              <tbody>
                {MODULES.map((m) => (
                  <tr key={m.name}>
                    <td>{m.name}</td>
                    <td align="right" className="mono">{m.hours}</td>
                    <td>{m.covers}</td>
                  </tr>
                ))}
                <tr>
                  <td>Advanced: Google SWIS &amp; Merchant Center <span className="mono">(optional)</span></td>
                  <td align="right" className="mono">2</td>
                  <td>Deep dive on local inventory feeds, a bonus not counted in the nine</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Requirements</h2>
          <ol className="vs-partner-steps">
            <li><span>Pass the written assessment at 80% or better.</span></li>
            <li><span>Onboard two pilot clients at Get Nearby or above.</span></li>
            <li><span>Submit one case study when real outcomes exist.</span></li>
            <li><span>Recertify annually, one module a year.</span></li>
          </ol>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">What certification includes</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Partner portal</h3>
              <p>Roster, grants, billing, progress, one dashboard.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Client package pricing</h3>
              <p>Wholesale rates on every client package.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Consent tooling</h3>
              <p>Signed, scoped authorizations both sides can see.</p>
            </div>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
