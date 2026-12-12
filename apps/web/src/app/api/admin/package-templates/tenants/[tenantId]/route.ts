import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }
    const { accessToken } = authResult;
    const { tenantId } = await params;

    const response = await authenticatedFetch(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}`,
      accessToken,
      { method: 'GET' },
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] Package template tenant GET error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch tenant template history', details: error.message },
      { status: 500 },
    );
  }
}
