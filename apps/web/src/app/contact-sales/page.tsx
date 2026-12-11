import { permanentRedirect } from 'next/navigation';

/**
 * Redirect page for /contact-sales -> /contact
 * Sales/service CTAs ("Talk to us", "Talk to us about repair", Get Scale)
 * point at this URL; forwards the query string (UTM/ref attribution) to the
 * contact lead form.
 */
export default async function ContactSalesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') qs.set(key, value);
    else if (Array.isArray(value)) value.forEach(v => qs.append(key, v));
  }
  if (!qs.has('topic')) qs.set('topic', 'sales');
  const search = qs.toString();
  permanentRedirect(`/contact?${search}`);
}
