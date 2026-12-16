/**
 * WhatsApp click-to-chat helpers. wa.me expects digits only (country code +
 * number, no `+`/spaces/punctuation), so every stored number is normalized
 * before building the link.
 */
export function whatsappDigits(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function whatsappHref(value: string | null | undefined): string | null {
  const digits = whatsappDigits(value);
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}`;
}
