import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function GET(request: NextRequest) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) return authResult;
    const { accessToken } = authResult;
    const response = await authenticatedFetch('/api/admin/package-templates/registry/packages', accessToken);
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] registry packages GET error:', error);
    return NextResponse.json({ error: 'Package catalog fetch failed', details: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) return authResult;
    const { accessToken } = authResult;
    const body = await request.json();
    const response = await authenticatedFetch('/api/admin/package-templates/registry/packages', accessToken, {
      method: 'POST', body: JSON.stringify(body),
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] registry packages POST error:', error);
    return NextResponse.json({ error: 'Package create failed', details: error.message }, { status: 500 });
  }
}
