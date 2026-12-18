import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ packageKey: string }> }) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) return authResult;
    const { accessToken } = authResult;
    const { packageKey } = await params;
    const body = await request.json();
    const response = await authenticatedFetch(
      `/api/admin/package-templates/registry/packages/${encodeURIComponent(packageKey)}`,
      accessToken,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] registry package PATCH error:', error);
    return NextResponse.json({ error: 'Package update failed', details: error.message }, { status: 500 });
  }
}
