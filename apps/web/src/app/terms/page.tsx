'use client';

import Link from 'next/link';
import PublicFooter from '@/components/PublicFooter';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';




export default function TermsPage() {
  const { settings } = usePlatformSettings();
  const platformName = settings?.platformName || 'VisibleShelf';

  return (
    <div className="vs-legal-page min-h-screen bg-white flex flex-col">
      <PublicChromeHeader />

      {/* Content */}
      <main className="flex-1">
        <section className="py-16 bg-white">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="vs-page-kicker">Terms</p>
            <h1 className="text-4xl font-bold text-neutral-900 mb-4">Terms of Service</h1>
            <p className="text-neutral-600 mb-8 text-sm">
              Last updated: January 2027
            </p>

            <p className="text-neutral-700 mb-6">
              These Terms of Service ("Terms") govern your access to and use of {platformName}.
              By creating an account or using the platform, you agree to these Terms. If you are
              using the platform on behalf of a business, you represent that you have authority to
              bind that business to these Terms.
            </p>
            <p className="text-neutral-700 mb-6">
              When we say "{platformName}", "we", or "us", we mean the company that operates this
              service. "You" means the business or organization using the platform. "Service"
              means the hosted software and related features, including your storefront, directory,
              and sync tools, as they may evolve over time.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">1. Your account</h2>
            <p className="text-neutral-700 mb-4">
              You are responsible for maintaining the confidentiality of your login credentials and
              for all activity that occurs under your account. You agree to provide accurate
              information and to notify us promptly of any unauthorized access or security issues.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">2. Acceptable use</h2>
            <p className="text-neutral-700 mb-3">
              You agree to use the platform only for lawful purposes and in accordance with these
              Terms. In particular, you will not:
            </p>
            <ul className="list-disc list-inside text-neutral-700 space-y-1 mb-4">
              <li>Use the platform to upload or distribute unlawful, harmful, or infringing content.</li>
              <li>Attempt to probe, scan, or test the vulnerability of the platform or its systems.</li>
              <li>Reverse engineer or attempt to derive source code from the service.</li>
              <li>Use the platform to misrepresent products, prices, or availability.</li>
            </ul>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">3. Subscription, billing, and trials</h2>
            <p className="text-neutral-700 mb-4">
              Access to certain features is provided on a subscription basis. Trial periods, plan
              limits, and billing behavior (including what happens when a trial ends or a payment
              fails) are described in the in-product subscription views and related documentation.
              By starting a subscription, you authorize us and our payment processor to charge the
              applicable fees until you cancel in accordance with the service flows. Unless stated
              otherwise, subscriptions renew automatically at the then-current price, and you are
              responsible for any applicable taxes. If we change prices for your plan, we will
              provide notice through the product or by another reasonable method where required.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">4. Content and intellectual property</h2>
            <p className="text-neutral-700 mb-3">
              You retain ownership of the content you upload to the platform (such as product
              information, images, and branding). You grant {platformName} a limited license to host,
              process, and display that content as needed to provide the service (including
              storefront, directory, and integrations with partners like Google or POS providers
              when you choose to connect them).
            </p>
            <p className="text-neutral-700 mb-4">
              The platform itself, including its software, design, and branding, is owned by
              {platformName} and its licensors. You may not use our trademarks or trade dress without
              prior written permission.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">5. Service changes and availability</h2>
            <p className="text-neutral-700 mb-4">
              We may update or change features from time to time to improve the platform. We aim for
              high availability, but the service is provided on an "as is" and "as available" basis
              and may be interrupted for maintenance, upgrades, or factors outside our control.
              Some features rely on third-party services (such as Google or POS providers), and
              their availability or behavior may change based on those third parties' decisions and
              policies.
            </p>
            <p className="text-neutral-700 mb-4">
              When you connect a third-party account (such as a POS provider or Google), you
              represent that you have the authority to grant that access, and your use of that
              provider remains subject to its own terms. The permissions each integration requests
              are shown on the provider&apos;s consent screen — for Clover, {platformName} requests
              read-only access to merchant and inventory data and does not write back to your
              register. Disconnecting an integration or uninstalling our app from a provider&apos;s
              marketplace stops syncing and removes our stored access credentials for that
              connection.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">6. Authorized agencies and representatives</h2>
            <p className="text-neutral-700 mb-4">
              If you are a marketing agency, consultant, or representative onboarding or managing
              a storefront on behalf of a merchant client, you represent and warrant that you hold
              valid authorization from that merchant to claim its listing, publish content, and
              connect third-party accounts (such as Google, Meta, or POS providers). You remain
              responsible for ensuring that all managed activity complies with these Terms and the
              applicable third-party terms. The underlying merchant retains ownership of its
              catalog, content, branding, and third-party credentials, and may revoke agency access
              or assume direct control of its account at any time.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">7. Directory listing claims</h2>
            <p className="text-neutral-700 mb-4">
              When you claim a directory listing, you represent that you are the business owner or an
              authorized representative, and that the business information and ownership evidence you
              submit are accurate. We may ask you to verify your email, identity, or connection to the
              business and may request supporting documents such as a business license, utility bill,
              or storefront photo.
            </p>
            <p className="text-neutral-700 mb-4">
              Manual claim reviews are typically completed within 1–2 business days, but timing can
              vary and approval is not guaranteed. We may reject, suspend, or reclaim a listing for an
              inaccurate, unauthorized, or fraudulent claim. Approval allows the verified claimant to
              manage the listing under these Terms.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">8. Third-party channel syndication and regulated products</h2>
            <p className="text-neutral-700 mb-4">
              {platformName} syndicates your catalog data to third-party channels (such as Google,
              Meta, and TikTok). Each channel&apos;s own content and listing policies apply, and each
              channel controls final review, eligibility, and display. We may exclude products in
              age-restricted or otherwise regulated categories from channel surfaces without notice.
              You are the publisher of record for your catalog: you warrant that your catalog and its
              categories are accurate and compliant, that you hold any licenses your inventory
              requires, and {platformName} reserves gating on all surfaces it operates.
            </p>
            <p className="text-neutral-700 mb-4">
              A reservation or pickup order placed through the platform is a hold for an in-store
              purchase, not an online sale — no funds move online. You complete the transaction at
              your counter under your own license and age-verification obligations.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">9. Disclaimers and limitation of liability</h2>
            <p className="text-neutral-700 mb-4">
              To the maximum extent permitted by law, {platformName} is not liable for indirect,
              incidental, or consequential damages arising out of your use of the platform, including
              any third-party services you choose to connect to it. Our total liability for any
              claim related to the service is limited to the amount you paid for the service in the
              3 months preceding the claim, to the extent such limitation is permitted by applicable
              law.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">10. Termination</h2>
            <p className="text-neutral-700 mb-4">
              You may stop using the platform at any time. We may suspend or terminate your access
              if you materially breach these Terms or use the platform in a way that risks harm to
              the service or other users. Where reasonable, we will provide notice before
              termination. After termination, we may retain your content for a limited period to
              allow export or reactivation before it is deleted or anonymized in line with our
              retention practices and legal obligations.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">11. Changes to these terms</h2>
            <p className="text-neutral-700 mb-4">
              We may update these Terms to reflect changes in the service or applicable law. When we
              make material changes, we will post an updated version and, where appropriate, notify
              you through the product or by email. Your continued use of the platform after changes
              take effect constitutes acceptance of the updated Terms. If you have a separate written
              agreement or order form with us, that document may govern over these Terms where they
              conflict, and applicable law may grant you additional rights that cannot be limited by
              contract.
            </p>

            <h2 className="text-2xl font-semibold text-neutral-900 mt-10 mb-3">12. Contact</h2>
            <p className="text-neutral-700 mb-6">
              If you have questions about these Terms, you can reach us from the in-product Contact
              page or via the Contact link in the footer.
            </p>

            <p className="text-neutral-500 text-sm">
              This page is a product-facing summary of key terms and is not a substitute for formal
              legal advice. You may need your own legal review before relying on these Terms for
              your jurisdiction.
            </p>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
