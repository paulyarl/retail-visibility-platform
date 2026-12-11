import { redirect } from 'next/navigation';

/**
 * Login Page — Redirects to the Auth0 login route
 *
 * Server-side redirect preserving the query string (returnTo, etc.).
 * The /auth/login route is handled by the Auth0 SDK middleware, which
 * forwards to the hosted login page (MFA, social login, etc.).
 */
export default async function LoginPage({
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
  redirect(`/auth/login${search ? `?${search}` : ''}`);
}
