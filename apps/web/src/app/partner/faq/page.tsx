import type { Metadata } from 'next';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Partner FAQ - VisibleShelf',
  description: 'Common questions about the agency partner program, billing, consent, ownership, and levels.',
};

const GROUPS: { head: string; items: { q: string; a: string }[] }[] = [
  {
    head: 'Joining and money',
    items: [
      {
        q: 'What does it cost to join?',
        a: 'Nothing. Certification is free, about nine hours.',
      },
      {
        q: 'Who bills the client, you or us?',
        a: `Either, per client, never both. Agency-billed keeps the margin; platform-billed pays rev-share.`,
      },
      {
        q: 'Can a client be charged by both sides?',
        a: 'No. With agency-billed, you invoice your client — we never bill them.',
      },
    ],
  },
  {
    head: 'Ownership and deals',
    items: [
      {
        q: 'Does the client keep ownership?',
        a: 'Always. Every link needs signed, scoped authorization; they can revoke anytime.',
      },
      {
        q: 'Will you undercut us or poach clients?',
        a: 'We do not market to or move a client while your link is active. Sell at list or above.',
      },
    ],
  },
  {
    head: 'Levels and pilots',
    items: [
      {
        q: 'How do I move up a level?',
        a: 'Monthly from billings. Upper levels add co-marketing and the white-label path.',
      },
      {
        q: 'How do pilot clients work?',
        a: 'Pilot links are set up with our team under signed authorization; pilots show as zero ledger lines.',
      },
    ],
  },
];

export default function PartnerFaqPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">Straight answers</h1>
        </div>
      </section>
      {GROUPS.map((g) => (
        <section key={g.head} className="vs-partner-section vs-partner-faq">
          <div className="vs-partner-container">
            <h2 className="vs-partner-h2">{g.head}</h2>
            {g.items.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <div>{item.a}</div>
              </details>
            ))}
          </div>
        </section>
      ))}
    </PartnerChrome>
  );
}
