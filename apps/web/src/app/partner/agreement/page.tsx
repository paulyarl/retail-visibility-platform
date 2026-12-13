import type { Metadata } from 'next';
import Link from 'next/link';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Partner Agreement - VisibleShelf',
  description: 'Key terms of the agency partner agreement in plain language.',
};

const TERMS: { head: string; items: { title: string; body: string }[] }[] = [
  {
    head: 'The merchants',
    items: [
      {
        title: 'Authorization before action',
        body: 'You act on a listing, POS, billing, or Google profile only after the merchant\u2019s signed authorization, scoped and visible to both sides.',
      },
      {
        title: 'Merchant ownership',
        body: 'Merchants keep profile, catalog, accounts; they can revoke or go direct.',
      },
      {
        title: 'Deal registration',
        body: 'No platform targeting or migration while a link is active.',
      },
    ],
  },
  {
    head: 'The partnership',
    items: [
      {
        title: 'Billing, two ways',
        body: 'Agency-billed lands on your wholesale invoice; platform-billed earns a share.',
      },
      {
        title: 'Conduct',
        body: 'Certification and honest representation are standing requirements.',
      },
      {
        title: 'Exit',
        body: 'No lock-in; offboarding covers export and continuity.',
      },
    ],
  },
];

export default function PartnerAgreementPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">The terms, in plain language</h1>
          <p className="vs-partner-lede">
            The readable summary. <Link href="/contact">Partnerships</Link> sends the signed document.
          </p>
        </div>
      </section>
      {TERMS.map((group) => (
        <section key={group.head} className="vs-partner-section">
          <div className="vs-partner-container">
            <h2 className="vs-partner-h2">{group.head}</h2>
            <div className="vs-partner-grid">
              {group.items.map((t) => (
                <div key={t.title} className="vs-partner-card">
                  <h3>{t.title}</h3>
                  <p>{t.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}
      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <p className="vs-partner-statement">Read it, sign it, sell it to your whole book.</p>
          <div className="vs-partner-actions">
            <Link href="/partner/getting-started" className="vs-partner-btn vs-partner-btn-primary">How onboarding works</Link>
            <Link href="/contact" className="vs-partner-btn">Talk to partnerships</Link>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
