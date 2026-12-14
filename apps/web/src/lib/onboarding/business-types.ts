/**
 * Canonical business-type vocabulary for the signup → onboarding flow.
 *
 * The wizard and the phase-1 onboarding page previously carried two different
 * lists (a `grocery` pick in the wizard rendered as nothing selected in
 * onboarding). Single source — the platform is retail-scoped, so the
 * wizard's six values win.
 */
export const BUSINESS_TYPES = [
  { value: 'retail', label: 'Retail Store' },
  { value: 'grocery', label: 'Grocery Store' },
  { value: 'convenience', label: 'Convenience Store' },
  { value: 'restaurant', label: 'Restaurant / Food Service' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'other', label: 'Other Retail Business' },
] as const;

export type BusinessTypeValue = (typeof BUSINESS_TYPES)[number]['value'];

export const PARTNER_BUSINESS_TYPES = [
  { value: 'agency', label: 'Marketing / advertising agency' },
  { value: 'consultant', label: 'Consultant / freelancer' },
  { value: 'web_studio', label: 'Web design / development studio' },
  { value: 'msp', label: 'Managed service provider' },
  { value: 'other', label: 'Other' },
] as const;

export function partnerBusinessTypeLabel(value: string | null | undefined): string {
  return PARTNER_BUSINESS_TYPES.find(t => t.value === value)?.label ?? '';
}

export function businessTypeLabel(value: string | null | undefined): string {
  return BUSINESS_TYPES.find(t => t.value === value)?.label ?? '';
}
