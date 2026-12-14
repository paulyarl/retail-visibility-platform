/**
 * merchant-errors.ts — Merchant Voice Guide guard for API errors.
 *
 * API responses carry `error` (snake_case machine code) and often `message`
 * (server-authored copy). Merchant surfaces must never render the raw code —
 * `tenant_not_found` and `capability_disabled` leak platform vocabulary the
 * Merchant Voice Guide bans. Resolution order:
 *
 *   1. `body.message` — server-authored copy, already merchant-voiced
 *   2. code map below
 *   3. caller fallback, else a generic line — never the raw code
 */

const MERCHANT_ERROR_MESSAGES: Record<string, string> = {
  // Auth / access
  authentication_required: 'Sign in to continue.',
  unauthorized: 'Sign in to continue.',
  access_denied: "You don't have access to that.",
  forbidden: "You don't have access to that.",
  insufficient_permissions: "You don't have permission to do that — ask your store admin.",
  organization_membership_denied: 'That store isn\u2019t part of your organization.',

  // Store / resources
  tenant_not_found: 'Store not found.',
  not_found: 'Not found — it may have been removed.',
  tenant_creation_failed: 'We couldn\u2019t finish creating your store — try again or contact support.',
  store_not_found: 'Store not found.',

  // Params / validation (fires only on a client bug — keep it plain)
  missing_tenant_id: 'Something was missing from that request — refresh and try again.',
  missing_params: 'Something was missing from that request — refresh and try again.',
  missing_fields: 'Fill in the required fields and try again.',
  bad_request: 'Something was missing or malformed — try again.',
  invalid_request: 'Something was missing or malformed — try again.',
  validation_failed: 'Check the fields and try again.',
  invalid_token: 'That link is invalid or has expired.',
  already_exists: 'That already exists.',

  // Capabilities / plan
  capability_disabled: 'That feature isn\u2019t on your plan — upgrade to use it.',
  tier_limit_reached: 'You\u2019ve hit your plan\u2019s limit — upgrade to add more.',
  rate_limit_exceeded: 'Too many attempts — wait a minute and try again.',

  // Billing / payments
  upgrade_failed: 'The upgrade didn\u2019t go through — check your payment method and try again.',
  payment_failed: 'Payment didn\u2019t go through — check your card details and try again.',
  payment_required: 'Add a payment method to continue.',
  subscription_required: 'That needs an active plan.',
  trial_active: 'You already have an active trial store.',
  trial_expired: 'Your trial has ended — pick a plan to restore full access.',
  invalid_promo: 'That promo code isn\u2019t valid.',
  promo_expired: 'That promo code has expired.',

  // Integrations
  already_connected: 'That\u2019s already connected.',
  not_connected: 'Connect that account first.',
  integration_error: 'The connection hit a snag — try again or reconnect in Integrations.',

  // Address / domain
  invalid_subdomain: 'That address isn\u2019t valid — use lowercase letters, numbers, and hyphens.',
  reserved_subdomain: 'That address is reserved by VisibleShelf.',
  subdomain_taken: 'That address is already taken by another store.',

  // Consent / agency (merchant register — their agency is "your agency")
  consent_scope_missing: 'You haven\u2019t authorized your agency for that — update their permissions first.',
  invitation_expired: 'That invite has expired — ask your agency to send a new one.',

  // Generic
  internal_error: 'Something went wrong on our end — try again in a minute.',
  send_failed: 'We couldn\u2019t send that — try again.',
};

/**
 * Map an API response body to merchant-voice error copy. Pass the parsed
 * JSON body (or the error object from a service call) — never a raw code.
 */
export function merchantErrorMessage(
  body: { message?: string | null; error?: string | null } | null | undefined,
  fallback?: string,
  status?: number,
): string {
  // Server-authored copy wins — routes now emit merchant-voiced messages.
  if (body?.message && typeof body.message === 'string') return body.message;

  const code = typeof body?.error === 'string' ? body.error : null;
  if (code) {
    if (code.startsWith('invite_pending')) {
      return 'An invite is already pending for that email — wait for it to expire or ask your agency to cancel it.';
    }
    const mapped = MERCHANT_ERROR_MESSAGES[code];
    if (mapped) return mapped;
  }
  if (fallback) return fallback;
  return status
    ? `Something went wrong (${status}). Try again, or contact support.`
    : 'Something went wrong. Try again, or contact support.';
}
