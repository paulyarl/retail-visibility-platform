'use client';

import Link from 'next/link';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';
import { PARTNER_PACKAGES, PARTNER_REVSHARE, PARTNER_TIERS, PARTNER_WHOLESALE_RATE } from '@/lib/tiers/partner-pricing';
import { publicPackage } from '@/lib/tiers/public-pricing';
import { useUTM } from '@/hooks/useUTM';

const fmt = (n: number, unit: string) => {
  if (n === 0) return 'Free';
  const suffix = unit === 'mo' ? '/mo' : unit === 'yr' ? '/yr' : unit === 'loc-mo' ? '/loc/mo' : ' once';
  return `$${n}${suffix}`;
};

export default function PartnerPricingClient() {
  const { withUTM } = useUTM();
  const wholesalePct = Math.round(PARTNER_WHOLESALE_RATE * 100);
  const { certified, growth, strategic } = PARTNER_REVSHARE;

  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <p className="vs-partner-kicker">Wholesale pricing</p>
          <h1 className="vs-partner-h1">Wholesale pricing. You set retail.</h1>
          <p className="vs-partner-lede">
            Client packages at about {wholesalePct}% of list. List price is your floor — set your retail
            above it and keep the difference. Or we bill your client at list and pay you {certified.year1}% to{' '}
            {strategic.year1}% in year one.
          </p>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <Link href="/partner/faq" className="vs-partner-btn">Common questions</Link>
            <Link href="/partner" className="vs-partner-btn vs-partner-btn-quiet">See the program</Link>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Client packages</h2>
          <p className="vs-partner-lede-small">
            Every package and add-on is wholesale. The last column is what you keep per client if you
            charge list price — set retail higher and you keep more.
          </p>
          <div className="vs-partner-table-wrap">
            <table className="vs-partner-table">
              <thead>
                <tr>
                  <th>Package</th>
                  <th align="right">Public list</th>
                  <th align="right">Wholesale</th>
                  <th align="right">You keep at list</th>
                </tr>
              </thead>
              <tbody>
                {PARTNER_PACKAGES.map((p) => {
                  const keep = p.list - p.wholesale;
                  const keepPct = p.list > 0 ? Math.round((keep / p.list) * 100) : 0;
                  return (
                    <tr key={p.key}>
                      <td>{p.label}</td>
                      <td align="right" className="mono">{fmt(p.list, p.unit)}</td>
                      <td align="right" className="mono">{fmt(p.wholesale, p.unit)}</td>
                      <td align="right" className="mono">
                        {p.list === 0 ? '—' : `${fmt(keep, p.unit)} (${keepPct}%)`}
                      </td>
                    </tr>
                  );
                })}
                {/* Get Franchised is org-scope and sales-assisted — no
                    self-serve wholesale rate; every deal is quoted. */}
                <tr>
                  <td>{publicPackage('franchised').displayName}</td>
                  <td align="right" className="mono">Custom</td>
                  <td align="right" className="mono">
                    <Link href={publicPackage('franchised').cta.href}>{publicPackage('franchised').cta.label}</Link>
                  </td>
                  <td align="right" className="mono">Quoted per chain</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="vs-partner-note">
            Suggested retail starts at list — you can charge more, and the difference is yours.
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Two ways a client pays</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Agency-billed</h3>
              <div className="card-sub">The default</div>
              <p>
                You set the retail and bill your client. We invoice you wholesale — list is your floor,
                anything above it is your upside.
              </p>
            </div>
            <div className="vs-partner-card">
              <h3>Platform-billed</h3>
              <div className="card-sub">Optional, per client</div>
              <p>
                Your client pays list and we bill them. We pay you a recurring share — {certified.year1}% at
                Certified, {growth.year1}% at Growth, {strategic.year1}% at Strategic in year one.
              </p>
            </div>
            <div className="vs-partner-card">
              <h3>One mode per client</h3>
              <div className="card-sub">Never both</div>
              <p>
                A client is agency-billed or platform-billed — never both. If we bill, we handle invoicing
                and collections; if you bill, we never invoice your client.
              </p>
            </div>
          </div>
          <div className="vs-partner-table-wrap" style={{ marginTop: '1.5rem' }}>
            <table className="vs-partner-table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>To reach it</th>
                  <th align="right">Year-one share</th>
                  <th align="right">Renewal share</th>
                </tr>
              </thead>
              <tbody>
                {PARTNER_TIERS.map((tier) => (
                  <tr key={tier.key}>
                    <td>{tier.name}</td>
                    <td>{tier.entry}</td>
                    <td align="right" className="mono">{PARTNER_REVSHARE[tier.key].year1}%</td>
                    <td align="right" className="mono">{PARTNER_REVSHARE[tier.key].renewal}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="vs-partner-note">
            The share applies only to platform-billed clients. Agency-billed clients earn margin instead.
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">How it runs monthly</h2>
          <ol className="vs-partner-steps">
            <li><span>Each client on your roster adds to your monthly wholesale invoice or revenue-share payout.</span></li>
            <li><span>One invoice or one payout lands on the first of the month.</span></li>
            <li><span>Net-30, itemized per client. Pilot clients are free.</span></li>
          </ol>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Terms at a glance</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>No minimum to start</h3>
              <p>Certified is free. Start with one client; add more as you go. There is no setup fee to join.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Strategic and white-label</h3>
              <p>25+ clients live and $6k+ in monthly client billings. White-label has its own addendum.</p>
            </div>
            <div className="vs-partner-card">
              <h3>The agreement</h3>
              <p>
                Read the <Link href="/partner/agreement">plain-language summary</Link>. Partnerships sends the
                signed document before your first client link.
              </p>
            </div>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
