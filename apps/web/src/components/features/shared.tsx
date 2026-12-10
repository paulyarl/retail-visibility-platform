/**
 * Shared presentational helpers extracted verbatim from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §12.1). The monolith and the
 * extracted detail pages both import from here — do not restyle in Slice 1.
 */
export function CheckMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

export function CrossMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}

export function StarMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="currentColor">
      <path d="m10 2.4 2.3 4.7 5.2.8-3.8 3.7.9 5.2L10 14.2l-4.6 2.6.9-5.2-3.8-3.7 5.2-.8L10 2.4Z" />
    </svg>
  );
}
