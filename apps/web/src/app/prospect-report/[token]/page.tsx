import { Suspense } from 'react';
import type { Metadata } from 'next';
import ProspectReportClient from './ProspectReportClient';

export const dynamic = 'force-dynamic';

/**
 * Index policy: the free chapter is the indexable preview — the pitch
 * artifact is meant to be found. The unlocked full report is a paid
 * deliverable (an index that renders it publicly would null the
 * conversion reason), so tier=full tokens get noindex. The signed
 * token's second inner segment is the tier — decoding it needs no
 * signature verification (a bad token 404s on fetch anyway).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  try {
    const { token } = await params;
    const payload = token.split('.')[0];
    const inner = Buffer.from(payload, 'base64url').toString('utf8');
    if (inner.split('.')[1] === 'full') {
      return { robots: { index: false, follow: false } };
    }
  } catch {
    // Malformed token — leave defaults; the page fails on fetch.
  }
  return {};
}

export default function ProspectReportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <p className="text-gray-500">Loading report...</p>
        </div>
      }
    >
      <ProspectReportClient />
    </Suspense>
  );
}
