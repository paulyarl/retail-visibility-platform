import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, authenticatedFetch } from '@/utils/apiAuth';

// GET /api/tenants/seed-matches?name=&city=&state=
// Proxy to the API seed-duplicate check used by the Add Location modal.
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { accessToken } = authResult;
    const query = request.nextUrl.search || '';

    const response = await authenticatedFetch(
      `/api/tenants/seed-matches${query}`,
      accessToken,
      { method: 'GET' },
    );

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] Seed matches error:', error);
    return NextResponse.json(
      { error: 'Failed to check seeds', details: error.message },
      { status: 500 },
    );
  }
}
