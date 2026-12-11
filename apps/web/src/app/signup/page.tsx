import { permanentRedirect } from 'next/navigation';

/**
 * Redirect page for /signup -> /auth/signup/wizard
 * Maintains backwards compatibility with old links; forwards the query
 * string (?tier=, ?lane=, UTM/ref attribution) to the wizard.
 */
export default async function SignupRedirectPage({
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
  const search = qs.toString();
  permanentRedirect(`/auth/signup/wizard${search ? `?${search}` : ''}`);
}
