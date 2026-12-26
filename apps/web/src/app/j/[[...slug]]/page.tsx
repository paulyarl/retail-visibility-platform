import { notFound, redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

/**
 * Tracked short signup link — /j/{source}[/{campaign}].
 *
 * The print-and-share form of a signup link: the slug itself carries the
 * attribution, so artifacts can print a short URL instead of a long
 * /auth/signup?ref=…&utm_… string. No DB row — the redirect embeds the
 * tracking params server-side (same convention as the DB-bound short
 * namespaces /c/, /q/, /re/, /r/seed/, but for a static surface link).
 *
 *   /j/seed-report                      → /auth/signup?ref=seed-report&utm_medium=short_link
 *   /j/seed-report/dps-XXXX-yyyyyyyy    → …&utm_campaign=dps-XXXX-yyyyyyyy
 *
 * Signup capture is already wired end-to-end: /auth/signup preserves the
 * query string into the wizard, which stores ref/utm_* and posts them as
 * referral/utm_source/… → users.onboarding_data.
 */
export default async function JoinShortLinkPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug = [] } = await params;
  if (slug.length > 2) notFound();

  const [source = 'join', campaign] = slug;
  if (!SLUG.test(source) || (campaign !== undefined && !SLUG.test(campaign))) {
    notFound();
  }

  const qs = new URLSearchParams({
    ref: source,
    utm_source: source,
    utm_medium: 'short_link',
  });
  if (campaign) qs.set('utm_campaign', campaign);
  redirect(`/auth/signup?${qs.toString()}`);
}
