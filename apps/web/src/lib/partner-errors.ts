/**
 * partner-errors.ts — Partner Voice Guide guard for API error codes.
 *
 * `/api/partner/*` endpoints return snake_case machine codes. Partner
 * components must never render them raw — `tenant_already_linked` and
 * `client_not_in_org` leak platform vocabulary the spec bans. Map every
 * code the partner surface can encounter to partner-voice copy; unknown
 * codes degrade to a generic line, never the raw code.
 */

const PARTNER_ERROR_MESSAGES: Record<string, string> = {
  // Account / access
  authentication_required: 'Sign in to continue.',
  org_admin_required: 'You need admin access on your agency account to do that.',
  no_agency_org: "This account isn't attached to a partner roster yet — start with the free certification.",
  organization_not_found: 'We could not load your agency account. Try refreshing.',
  organization_forbidden: 'Your agency account does not have access to that.',

  // Roster / clients
  client_not_in_org: "This client isn't on your roster.",
  tenant_not_found: 'Client not found.',
  tenant_already_linked: 'That merchant is already on a roster — yours or another agency\u2019s.',
  consent_exists: 'This merchant has already authorized you.',

  // Invitations / claims
  merchant_email_required: 'Enter the merchant\u2019s email address.',
  merchant_not_found: 'No merchant account found for that email. They need a VisibleShelf account first, or ask support to link them.',
  merchant_ambiguous: 'That merchant has more than one storefront. Ask them which one, or contact support to link it.',
  merchant_contact_required: 'This listing has no owner contact on file. Enter the merchant\u2019s email so we can bind the claim link to them.',
  seed_not_found: 'Listing not found.',
  seed_already_claimed: 'That listing is already claimed.',
  invitation_not_found: 'Invite not found — it may have been cancelled.',
  invitation_not_pending: 'This invite is already resolved.',
  invitation_expired: 'This invite has expired — send a new one.',
  invalid_token: 'That link is invalid or has expired.',

  // Verification codes
  invalid_otp: 'That code is incorrect — check the email and try again.',
  otp_expired: 'That code expired — request a new one.',
  otp_attempts_exceeded: 'Too many attempts — request a new code.',
  otp_required: 'Enter the verification code from the email.',
  otp_not_sent: 'We could not send the verification email — try again.',

  // Consent / scopes
  consent_scope_missing: 'The merchant has not authorized that permission. Request it via a client invite.',
  scope_required: 'Choose at least one permission to request.',

  // Features / connections
  already_connected: 'This client already has a live connection.',
  not_enrolled: 'This client is not enrolled in that module.',
  unknown_module: 'Unknown module.',

  // Validation
  invalid_request: 'Something was missing or malformed in that request — try again.',
  invalid_title: 'Enter a valid title.',
  invalid_url: 'Enter a valid URL.',
  https_required: 'Use an https:// URL.',
  invalid_domain: 'Enter a valid domain.',
  invalid_color: 'Enter a valid color.',
  invalid_type: 'Pick a valid type.',
  invalid_quarter: 'Pick a valid quarter.',
  invalid_support_email: 'Enter a valid support email.',
  support_url_must_be_https: 'The support URL must be https://.',
  logo_url_must_be_https: 'The logo URL must be https://.',
  brand_name_too_long: 'Brand name is too long.',
  description_too_long: 'Description is too long.',

  // Program gates
  white_label_not_enabled: 'White-label is a Strategic-tier program — talk to your partner manager about eligibility.',
  co_marketing_not_enabled: 'Co-marketing is not enabled on your tier yet — talk to your partner manager.',

  // API keys / webhooks (portal register allows technical terms here)
  key_not_found: 'API key not found.',
  key_limit_reached: 'API key limit reached — revoke an unused key first.',
  endpoint_not_found: 'Webhook endpoint not found.',
  endpoint_limit_reached: 'Webhook endpoint limit reached.',
  endpoint_exists: 'That webhook endpoint is already registered.',
  events_required: 'Choose at least one event.',
};

/**
 * Map an API error code to partner-voice copy. Unknown codes and network
 * failures return a generic line — never the raw code.
 */
export function partnerErrorMessage(code: unknown, status?: number): string {
  if (typeof code === 'string' && code) {
    if (code.startsWith('invite_pending')) {
      return 'An invite is already pending for that merchant — wait for it to expire or cancel it first.';
    }
    const mapped = PARTNER_ERROR_MESSAGES[code];
    if (mapped) return mapped;
  }
  return status
    ? `Something went wrong (${status}). Try again, or contact your partner manager.`
    : 'Something went wrong. Try again, or contact your partner manager.';
}
