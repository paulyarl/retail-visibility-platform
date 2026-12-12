import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function POST(request: NextRequest) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }
    const { accessToken } = authResult;

    const body = await request.json();
    const response = await authenticatedFetch('/api/admin/package-templates/capture', accessToken, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] Package templates capture POST error:', error);
    return NextResponse.json(
      { error: 'Failed to capture template draft', details: error.message },
      { status: 500 },
    );
  }
}
