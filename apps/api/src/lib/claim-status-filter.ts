/**
 * Claim-status filter — "this profile is unclaimed / its claim state could
 * not be verified" findings never render on public (non-owner) surfaces:
 * they advertise a hijackable profile to any reader, including
 * competitors, on content built to be indexable or shareable before the
 * merchant ever sees it.
 *
 * Owner lanes keep everything: the prospect report's tier=full, the seed
 * report's access:'full' preview + full PDF, and Market Intel's full
 * content. Public lanes scrub: the prospect report's tier=free, the seed
 * report's access:'preview' payload + preview PDF, and Market Intel's
 * partial content (a logged-in free shopper is still not the owner).
 *
 * Text-level by design (the same convention as the DTO redaction
 * passes): positives like "claimed on Google" never match.
 */

const CLAIM_STATUS_PATTERN =
  /\bunclaimed\b|\bnot claimed\b|\bcannot be claimed\b|\bcouldn.{1,4}verify[^.;]*\bclaim|\bcould not verify[^.;]*\bclaim|\bunable to verify[^.;]*\bclaim|\bclaim status\b[^.;]*\b(unverifi|unknown|not)\b/i;

export function isClaimStatusText(text: string | null | undefined): boolean {
  return !!text && CLAIM_STATUS_PATTERN.test(text);
}

/** Drop whole sentences asserting claim-status — conservative by design
    (a sentence that mixes a positive with an unclaimed finding goes too). */
export function filterClaimStatusSentences(text: string | null): string | null {
  if (!text) return text;
  const kept = text.split(/(?<=[.!?])\s+/).filter((s) => !isClaimStatusText(s));
  const joined = kept.join(' ').trim();
  return joined || null;
}

/** Evidence/cost fields are clause lists — cut only the claim-status
    clauses so a kept finding keeps its remaining grounding. */
export function scrubClaimStatusClauses(text: string | null): string | null {
  if (!text) return text;
  const kept = text
    .split(/\s*;\s*/)
    .filter((c) => c.trim() && !isClaimStatusText(c));
  return kept.length ? kept.join('; ') : null;
}

/**
 * Signal-level check for intelligence_signals entries — the code is the
 * structural flag (claim-state signals are detections of a problem by
 * taxonomy — DS_CLAIMED_STATUS fires on unclaimed/unverifiable), the
 * label/basis is the rendered text.
 */
export function isClaimStatusSignal(signal: {
  code?: string | null;
  label?: string | null;
  basis?: string | null;
}): boolean {
  return (
    /claim/i.test(signal?.code ?? '') ||
    isClaimStatusText(signal?.label) ||
    isClaimStatusText(signal?.basis)
  );
}

/**
 * Signal-checklist rows phrase the check positively — "Yelp profile
 * claimed" — so the text pattern can't see the finding. The finding is
 * the `met` state: a claim-named row that isn't confirmed true IS the
 * unclaimed/unverifiable claim-status assertion (met=false → unclaimed,
 * met=null → couldn't verify). A met=true row is the positive and stays.
 */
export function isClaimStatusChecklistItem(item: {
  signal?: string | null;
  met?: boolean | null;
  evidence?: string | null;
}): boolean {
  return (
    isClaimStatusText(item?.signal) ||
    isClaimStatusText(item?.evidence) ||
    (/claim/i.test(item?.signal ?? '') && item?.met !== true)
  );
}
