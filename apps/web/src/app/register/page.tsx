import { permanentRedirect } from 'next/navigation';

/**
 * Register Page — Redirect to the signup wizard
 *
 * Server-side redirect preserving the query string (?tier=, ?lane=,
 * UTM/ref attribution). Auth0 handles account creation at the end of
 * the wizard; after first login users go through onboarding.
 */
export default async function RegisterPage({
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
