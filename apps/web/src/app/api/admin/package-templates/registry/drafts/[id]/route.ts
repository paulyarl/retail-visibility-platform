import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin, authenticatedFetch } from '@/utils/apiAuth';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handle(request, params, 'PATCH');
}
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handle(request, params, 'DELETE');
}
async function handle(request: NextRequest, params: Promise<{ id: string }>, method: 'PATCH' | 'DELETE') {
  try {
    const { id } = await params;
    const authResult = await requirePlatformAdmin(request);
    if (authResult instanceof NextResponse) return authResult;
    const { accessToken } = authResult;
    const init: RequestInit = { method };
    if (method === 'PATCH') init.body = JSON.stringify(await request.json());
    const response = await authenticatedFetch(`/api/admin/package-templates/registry/drafts/${id}`, accessToken, init);
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[API Proxy] registry drafts/:id error:', error);
    return NextResponse.json({ error: 'Draft update failed', details: error.message }, { status: 500 });
  }
}
