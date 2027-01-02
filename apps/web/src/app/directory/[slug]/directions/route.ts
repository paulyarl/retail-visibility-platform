import { NextRequest, NextResponse } from 'next/server';
import { directionsRedirectResponse } from '@/lib/directions-redirect';

export const dynamic = 'force-dynamic';

/**
 * Directions short link — /directory/{slug}/directions[?view=map].
 * Renders as the "Get Directions" / map-button href so the status bar shows
 * a short platform URL; resolves the listing's address server-side, records
 * a directions_clicked event, and 307s to Google Maps.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await params;
  return directionsRedirectResponse(request, 'directory', slug);
}
