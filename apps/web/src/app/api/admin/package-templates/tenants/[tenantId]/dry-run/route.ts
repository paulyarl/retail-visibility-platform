import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function POST(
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
    const body = await request.json();

    const response = await authenticatedFetch(
      `/api/admin/package-templates/tenants/${encodeURIComponent(tenantId)}/dry-run`,
      accessToken,
      { method: 'POST', body: JSON.stringify(body) },
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] Package template dry-run error:', error);
    return NextResponse.json(
      { error: 'Failed to run template dry-run', details: error.message },
      { status: 500 },
    );
  }
}
