import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function GET(request: NextRequest) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }
    const { accessToken } = authResult;

    const queryString = request.nextUrl.searchParams.toString();
    const endpoint = `/api/admin/package-templates/coverage${queryString ? `?${queryString}` : ''}`;
    const response = await authenticatedFetch(endpoint, accessToken, { method: 'GET' });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] Package templates coverage GET error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch template coverage', details: error.message },
      { status: 500 },
    );
  }
}
