import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth0 } from '@/lib/auth0';

/**
 * Portal Page — the shareable merchant portal address.
 *
 * Session-aware door (mirrors the /t/{id} layout auth convention):
 *   - authenticated  → /tenants (the store picker / workspace switcher)
 *   - anonymous      → /auth/login with /dashboard as the post-login callback
 *
 * Classified tenant-scope in storefront-routing so it renders on the
 * mystore.{apex} portal host and never under a tenant storefront domain.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Merchant Portal',
  // Auth-gated entry — Google only ever sees the login wall.
  robots: { index: false, follow: false },
};

export default async function PortalPage() {
  // Session read wrapped in try/catch — an expired/malformed cookie is
  // treated as unauthenticated rather than a 500.
  let session = null;
  try {
    session = await auth0.getSession();
  } catch {
    session = null;
  }

  if (session?.user) {
    redirect('/tenants');
  }

  // returnTo (not 'next') — the Auth0 SDK callback reads ctx.returnTo.
  // After login the merchant lands on the dashboard hub.
  redirect(`/auth/login?returnTo=${encodeURIComponent('/dashboard')}`);
}
