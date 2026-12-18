'use client';

import Link from 'next/link';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';
import { PARTNER_PACKAGES, PARTNER_TIERS } from '@/lib/tiers/partner-pricing';
import { publicPackage } from '@/lib/tiers/public-pricing';
import { useUTM } from '@/hooks/useUTM';

const fmt = (n: number, unit: string) => {
  if (n === 0) return 'Free';
  const suffix = unit === 'mo' ? '/mo' : unit === 'yr' ? '/yr' : unit === 'loc-mo' ? '/loc/mo' : ' once';
  return `$${n}${suffix}`;
};

export default function PartnerPageClient() {
  const { withUTM } = useUTM();

  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">One portal for your whole book.</h1>
          <p className="vs-partner-lede">
            Wholesale pricing, client grants, consent records, monthly ledgers.
          </p>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <Link href="/partner/pricing" className="vs-partner-btn">See wholesale pricing</Link>
            <Link href="/partner/agreement" className="vs-partner-btn vs-partner-btn-quiet">Read partner terms</Link>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Three levels, one program</h2>
          <div className="vs-partner-grid">
            {PARTNER_TIERS.map((tier) => (
              <div key={tier.key} className="vs-partner-card">
                <h3>{tier.name}</h3>
                <div className="card-sub">{tier.entry}</div>
                <p>{tier.gets}.</p>
              </div>
            ))}
          </div>
          <p className="vs-partner-note">
            Platform-billed or agency-billed: the margin is yours.
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Wholesale, not retail</h2>
          <p className="vs-partner-lede-small">
            Client packages land at roughly sixty percent of list. You set the retail.
          </p>
          <div className="vs-partner-table-wrap">
            <table className="vs-partner-table">
              <thead>
                <tr>
                  <th>Client package</th>
                  <th align="right">Public list</th>
                  <th align="right">Your wholesale</th>
                </tr>
              </thead>
              <tbody>
                {PARTNER_PACKAGES.map((p) => (
                  <tr key={p.key}>
                    <td>{p.label}</td>
                    <td align="right" className="mono">{fmt(p.list, p.unit)}</td>
                    <td align="right" className="mono">{fmt(p.wholesale, p.unit)}</td>
                  </tr>
                ))}
                {/* Get Franchised is org-scope and sales-assisted — no
                    self-serve wholesale rate; every deal is quoted. */}
                <tr>
                  <td>{publicPackage('franchised').displayName}</td>
                  <td align="right" className="mono">Custom</td>
                  <td align="right" className="mono">
                    <Link href={publicPackage('franchised').cta.href}>{publicPackage('franchised').cta.label}</Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="vs-partner-note">
            Monthly invoice, monthly payout, pilots at zero. <Link href="/partner/pricing">See the full pricing table</Link>
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Merchants stay owners</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Consent of record</h3>
              <p>A signed, scoped authorization on every client link.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Revocable anytime</h3>
              <p>Revoke access or go direct-billed from settings.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Deal registration</h3>
              <p>No platform targeting while a link is active.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="vs-partner-section vs-partner-faq">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">How it starts</h2>
          <ol className="vs-partner-steps">
            <li><span>Finish free certification in the portal.</span></li>
            <li><span>We link pilot clients on signed authorizations.</span></li>
            <li><span>Grant features, set retail, get ledgered.</span></li>
          </ol>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <Link href="/partner/getting-started" className="vs-partner-btn">The full path</Link>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
