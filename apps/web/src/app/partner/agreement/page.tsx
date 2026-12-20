import type { Metadata } from 'next';
import Link from 'next/link';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Partner Agreement - VisibleShelf',
  description:
    'Key terms of the agency partner agreement in plain language: client ownership, authorization, wholesale billing, revenue share, term, exit, and white-label.',
};

const TERMS: { head: string; items: { title: string; body: string }[] }[] = [
  {
    head: 'The relationship',
    items: [
      {
        title: 'Your clients stay your clients',
        body: 'You own the relationship. You bill your clients, set their retail, and control their access. We are your vendor.',
      },
      {
        title: 'Independent contractor',
        body: 'You are an independent contractor, not an employee, franchise, or agent of VisibleShelf. You choose which clients to bring and what to charge them.',
      },
      {
        title: 'Authorization before action',
        body: 'You act on a client\u2019s listing, register, billing, or Google listing only after they sign a scoped authorization. Both sides can see it.',
      },
      {
        title: 'Clients can leave anytime',
        body: 'A client can revoke your access or move to direct billing whenever they choose.',
      },
      {
        title: 'Deal registration',
        body: 'While a client link is active, we do not market to that client or move them to another partner.',
      },
    ],
  },
  {
    head: 'The money',
    items: [
      {
        title: 'Wholesale pricing',
        body: 'Agency-billed clients: you pay wholesale (about 60% of list) and bill your client your retail. List price is your floor.',
      },
      {
        title: 'Platform-billed share',
        body: 'If we bill your client at list, we pay you 20% (Certified), 25% (Growth), or 30% (Strategic) in year one. Renewal shares are 15%, 20%, and 25%.',
      },
      {
        title: 'One mode per client',
        body: 'A client is either agency-billed or platform-billed — never both. Margin and revenue share do not stack on the same client.',
      },
      {
        title: 'Billing terms',
        body: 'Monthly, net-30, itemized per client. Pilot clients show as zero on the ledger.',
      },
    ],
  },
  {
    head: 'Term and exit',
    items: [
      {
        title: 'Term',
        body: 'The partnership runs 12 months and renews automatically. Either side can cancel with 60 days\u2019 notice.',
      },
      {
        title: 'Exit and data',
        body: 'No lock-in. On exit, your client data is returned within 30 days, and we support transferring clients to you or to direct billing.',
      },
      {
        title: 'Conduct',
        body: 'Keep your certification current and represent the platform honestly. We hold ourselves to the same standard.',
      },
      {
        title: 'Liability',
        body: 'Liability is capped at 12 months of fees, with mutual indemnification.',
      },
    ],
  },
  {
    head: 'White-label and data',
    items: [
      {
        title: 'Separate addendum',
        body: 'White-label has its own addendum: a one-time setup fee, a 25-client minimum, and a 12-month commitment.',
      },
      {
        title: 'Your brand, our engine',
        body: 'White-label builds start after the first signed letter of intent. The white-label page lists the commercial terms.',
      },
      {
        title: 'Data processing',
        body: 'A data processing addendum is signed before your first portal login. You are the controller for your clients\u2019 data; we are the processor.',
      },
    ],
  },
];

export default function PartnerAgreementPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <p className="vs-partner-kicker">Partner terms</p>
          <h1 className="vs-partner-h1">The terms, in plain language</h1>
          <p className="vs-partner-lede">
            The readable summary of the partner agreement.{' '}
            <Link href="/contact">Partnerships</Link> sends the signed document before your first client
            link.
          </p>
          <div className="vs-partner-actions">
            <Link href="/partner/pricing" className="vs-partner-btn">See wholesale pricing</Link>
            <Link href="/partner/white-label" className="vs-partner-btn vs-partner-btn-quiet">White-label terms</Link>
          </div>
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
