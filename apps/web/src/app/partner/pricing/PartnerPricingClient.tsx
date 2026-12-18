'use client';

import Link from 'next/link';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';
import { PARTNER_PACKAGES, PARTNER_REVSHARE, PARTNER_WHOLESALE_RATE } from '@/lib/tiers/partner-pricing';
import { publicPackage } from '@/lib/tiers/public-pricing';
import { useUTM } from '@/hooks/useUTM';

const fmt = (n: number, unit: string) => {
  if (n === 0) return 'Free';
  const suffix = unit === 'mo' ? '/mo' : unit === 'yr' ? '/yr' : unit === 'loc-mo' ? '/loc/mo' : ' once';
  return `$${n}${suffix}`;
};

export default function PartnerPricingClient() {
  const { withUTM } = useUTM();
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">Wholesale rates, ledgered monthly</h1>
          <p className="vs-partner-lede">
            Client packages at about {Math.round(PARTNER_WHOLESALE_RATE * 100)}% of list. You set retail.
          </p>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <Link href="/partner/faq" className="vs-partner-btn">Common questions</Link>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Client packages</h2>
          <div className="vs-partner-table-wrap">
            <table className="vs-partner-table">
              <thead>
                <tr>
                  <th>Package</th>
                  <th align="right">Public list</th>
                  <th align="right">Wholesale</th>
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
            Suggested retail starts at list. Rates are provisional pending the launch pricing pass.
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Two ways a client pays</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Agency-billed</h3>
              <p>We invoice you wholesale; you bill the merchant your rate.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Platform-billed</h3>
              <p>The merchant pays list; we pay you {PARTNER_REVSHARE.certified.year1}% to {PARTNER_REVSHARE.strategic.year1}% in year one.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Never both</h3>
              <p>Each charge is one mode; no platform dunning.</p>
            </div>
          </div>
          <p className="vs-partner-note">
            Renewal shares run five points lower.
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">How it runs monthly</h2>
          <ol className="vs-partner-steps">
            <li><span>Clients accrue to your wholesale ledger or share.</span></li>
            <li><span>One invoice or one payout lands on the first.</span></li>
            <li><span>Net-30, itemized per client, pilots at zero.</span></li>
          </ol>
        </div>
      </section>
    </PartnerChrome>
  );
}
