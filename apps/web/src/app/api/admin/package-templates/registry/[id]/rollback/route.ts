import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) return authResult;
    const { accessToken } = authResult;
    let body: string | undefined;
    try { body = JSON.stringify(await request.json()); } catch { body = undefined; }
    const response = await authenticatedFetch(`/api/admin/package-templates/registry/${id}/rollback`, accessToken, {
      method: 'POST', ...(body ? { body } : {}),
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] registry/:id/rollback error:', error);
    return NextResponse.json({ error: 'rollback failed', details: error.message }, { status: 500 });
  }
}
