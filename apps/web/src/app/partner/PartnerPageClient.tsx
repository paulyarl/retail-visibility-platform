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

const pkg = (key: string) => PARTNER_PACKAGES.find((p) => p.key === key)!;

const seen = pkg('seen');
const nearby = pkg('nearby');
const sales = pkg('sales');
const scale = pkg('scale');
const seenKeep = seen.list - seen.wholesale;
const seenKeepPct = Math.round((seenKeep / seen.list) * 100);
const wholesalePct = Math.round(PARTNER_WHOLESALE_RATE * 100);

export default function PartnerPageClient() {
  const { withUTM } = useUTM();
  const { certified, growth, strategic } = PARTNER_REVSHARE;

  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <p className="vs-partner-kicker">Agency partner program</p>
          <h1 className="vs-partner-h1">Your clients on Google Maps. You keep the margin.</h1>
          <p className="vs-partner-lede">
            Put your clients&rsquo; products on Google Maps, in the directory, and on their own storefront.
            You set the retail price and keep the difference — or we bill at list and pay you{' '}
            {certified.year1}% to {strategic.year1}% in year one.
          </p>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification (9 hours)</a>
            <Link href="/partner/pricing" className="vs-partner-btn">See wholesale pricing</Link>
            <Link href="/partner/agreement" className="vs-partner-btn vs-partner-btn-quiet">Read partner terms</Link>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">How you earn</h2>
          <p className="vs-partner-lede-small">
            Two ways to bill each client. Pick one per client — they never stack.
          </p>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Agency-billed</h3>
              <div className="card-sub">The default</div>
              <p>
                You set the retail and bill your client. We invoice you wholesale. List is your floor —
                anything above it is your upside.
              </p>
              <p>
                Example: your client pays {fmt(seen.list, seen.unit)} for Get Seen. Your wholesale is{' '}
                {fmt(seen.wholesale, seen.unit)}. You keep {fmt(seenKeep, seen.unit)} a month — {seenKeepPct}% —
                every month they stay.
              </p>
            </div>
            <div className="vs-partner-card">
              <h3>Platform-billed</h3>
              <div className="card-sub">Optional, per client</div>
              <p>
                Your client pays list and we bill them. You get {certified.year1}% at Certified,{' '}
                {growth.year1}% at Growth, or {strategic.year1}% at Strategic in year one. Renewals are{' '}
                {certified.renewal}%, {growth.renewal}%, and {strategic.renewal}%.
              </p>
            </div>
            <div className="vs-partner-card">
              <h3>One mode per client</h3>
              <div className="card-sub">Never both</div>
              <p>
                A client is either agency-billed or platform-billed. If we bill, we handle invoicing and
                collections; if you bill, we never invoice your client.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">What your clients get</h2>
          <p className="vs-partner-lede-small">
            Every client package runs on the same platform our direct customers use.
          </p>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>Found on Google Maps</h3>
              <p>Products synced from their register to Google Search, Shopping, and Maps, so nearby shoppers see what&rsquo;s in stock.</p>
            </div>
            <div className="vs-partner-card">
              <h3>A storefront of their own</h3>
              <p>Hours, gallery, and a searchable catalog at their VisibleShelf address or their own domain.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Checkout when they want it</h3>
              <p>Deposits and full payments, QR ordering, and pickup at their counter.</p>
            </div>
            <div className="vs-partner-card">
              <h3>Reviews managed</h3>
              <p>Google review monitoring with AI-drafted replies they approve before posting.</p>
            </div>
            <div className="vs-partner-card">
              <h3>One view of every client</h3>
              <p>Your roster, feature grants, consent records, billing, and certification progress in one portal.</p>
            </div>
            <div className="vs-partner-card">
              <h3>White-label when you&rsquo;re ready</h3>
              <p>Your brand, your domain, your clients — available at Strategic level.</p>
            </div>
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
                <p>{tier.gets}</p>
                <ul>
                  {tier.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="vs-partner-note">
            Platform-billed or agency-billed, per client — never both. The margin is yours.
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Wholesale, not retail</h2>
          <p className="vs-partner-lede-small">
            Client packages land at about {wholesalePct}% of list. You set the retail — list is your floor,
            not your ceiling.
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
            Monthly invoice, monthly payout, pilot clients at zero.{' '}
            <Link href="/partner/pricing">See the full pricing table</Link>
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Your clients stay yours</h2>
          <div className="vs-partner-grid">
            <div className="vs-partner-card">
              <h3>They approve you in writing</h3>
              <p>Every client link starts with a signed, scoped authorization both sides can see.</p>
            </div>
            <div className="vs-partner-card">
              <h3>They can leave anytime</h3>
              <p>A client can revoke access or move to direct billing whenever they choose.</p>
            </div>
            <div className="vs-partner-card">
              <h3>We don&rsquo;t poach your book</h3>
              <p>While a client link is active, we don&rsquo;t market to them or move them to another partner.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">How it starts</h2>
          <ol className="vs-partner-steps">
            <li><span><strong>Certify free.</strong> About 9 hours, self-paced with live sessions. Pass the assessment at 80% or better.</span></li>
            <li><span><strong>Link your first clients.</strong> We set up pilot clients with you under signed authorization. Pilot clients are free: your first 3 for 90 days.</span></li>
            <li><span><strong>Claim, connect, go live.</strong> Claim their listing, connect their register (Clover, Square, NRS), and their products go live — about 15 minutes per client.</span></li>
            <li><span><strong>Set your retail and get paid.</strong> One invoice or payout on the first of the month, net-30, itemized per client.</span></li>
          </ol>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <Link href="/partner/getting-started" className="vs-partner-btn">The full path</Link>
          </div>
        </div>
      </section>

      <section className="vs-partner-section vs-partner-faq">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Common questions</h2>
          <details>
            <summary>Do my clients sign with you?</summary>
            <div>No. They&rsquo;re your clients. You own the relationship, set the retail, and bill them. We&rsquo;re the tech underneath.</div>
          </details>
          <details>
            <summary>What does wholesale cost?</summary>
            <div>
              Wholesale runs about {wholesalePct}% of list — Get Nearby {fmt(nearby.wholesale, nearby.unit)}, Get Seen{' '}
              {fmt(seen.wholesale, seen.unit)}, Get Sales {fmt(sales.wholesale, sales.unit)}, Get Scale{' '}
              {fmt(scale.wholesale, scale.unit)}. You set retail at list or above.
            </div>
          </details>
          <details>
            <summary>Too technical for my team?</summary>
            <div>No. Certification is built for marketers, not engineers. Launch Pack setup and Managed+ are there when you&rsquo;d rather hand off the work.</div>
          </details>
          <details>
            <summary>We already use Yext or Birdeye.</summary>
            <div>Different layer. Listing tools manage business information; we sync live register inventory to Google Maps so shoppers see what&rsquo;s in stock.</div>
          </details>
          <details>
            <summary>Can we white-label?</summary>
            <div>Yes, at Strategic level — 25+ clients and $6k+ in monthly client billings. Your brand, your domain, your clients.</div>
          </details>
          <p className="vs-partner-note">
            <Link href="/partner/faq">More questions</Link>
          </p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <p className="vs-partner-statement">Ready to add local visibility to your agency stack?</p>
          <div className="vs-partner-actions">
            <a href={withUTM('/auth/signup?package=partner_certified')} className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
            <Link href="/contact" className="vs-partner-btn">Talk to partnerships</Link>
            <Link href="/partner/agreement" className="vs-partner-btn vs-partner-btn-quiet">Read partner terms</Link>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
