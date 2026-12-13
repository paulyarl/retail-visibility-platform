import type { Metadata } from 'next';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';

export const metadata: Metadata = {
  title: 'Getting Started - VisibleShelf Partners',
  description: 'The path from signup to first ledgered payout: certify, link clients, grant features, get paid.',
};

export default function PartnerGettingStartedPage() {
  return (
    <PartnerChrome>
      <section className="vs-partner-hero">
        <div className="vs-partner-container">
          <h1 className="vs-partner-h1">From signup to first payout.</h1>
          <p className="vs-partner-lede">The whole path to the first monthly ledger.</p>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Certify and link</h2>
          <ol className="vs-partner-steps">
            <li><span><strong>Sign up as a partner.</strong> The certified package creates your agency org and portal.</span></li>
            <li><span><strong>Complete certification.</strong> Nine hours self-paced, assessment at 80%+.</span></li>
            <li><span><strong>Link pilot clients.</strong> With the platform team, under signed per-client authorizations.</span></li>
          </ol>
        </div>
      </section>

      <section className="vs-partner-section">
        <div className="vs-partner-container">
          <h2 className="vs-partner-h2">Grant and get paid</h2>
          <ol className="vs-partner-steps" style={{ counterReset: 'step 3' }}>
            <li><span><strong>Grant features per client,</strong> scoped to what each merchant bought.</span></li>
            <li><span><strong>Set your retail.</strong> Wholesale hits your invoice monthly; bands start at list.</span></li>
            <li><span><strong>Get ledgered.</strong> One invoice or payout on the first of each month.</span></li>
          </ol>
          <div className="vs-partner-actions">
            <a href="/auth/signup?package=partner_certified" className="vs-partner-btn vs-partner-btn-primary">Start free certification</a>
          </div>
        </div>
      </section>
    </PartnerChrome>
  );
}
