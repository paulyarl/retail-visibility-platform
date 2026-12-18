import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function GET(request: NextRequest) {
  try {
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) return authResult;
    const { accessToken } = authResult;
    const response = await authenticatedFetch('/api/admin/package-templates/registry/package-tiers', accessToken);
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] registry package-tiers GET error:', error);
    return NextResponse.json({ error: 'Tier list fetch failed', details: error.message }, { status: 500 });
  }
}
