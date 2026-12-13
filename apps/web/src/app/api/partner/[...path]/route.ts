import { NextRequest, NextResponse } from 'next/server';
import { getAuth0Session, authenticatedFetch } from '@/utils/apiAuth';

/**
 * Proxy for /api/partner/* — partner portal reads (AGENCY_ENGAGEMENT_SPEC
 * §2.3). Auth is enforced upstream: the API returns 401/403 without a valid
 * session or org membership, so the proxy forwards the optional Auth0 token
 * and relays status verbatim.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await getAuth0Session(request);
    const accessToken = auth?.accessToken || null;

    const url = new URL(request.url);
    const query = url.searchParams.toString();
    const endpoint = `${url.pathname}${query ? `?${query}` : ''}`;

    const response = await authenticatedFetch(endpoint, accessToken, { method: 'GET' });
    const data = await response.json().catch(() => ({ error: 'Invalid upstream response' }));
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[Partner Proxy] Error:', error);
    return NextResponse.json({ error: error?.message || 'Partner request failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuth0Session(request);
    const accessToken = auth?.accessToken || null;

    const url = new URL(request.url);
    const body = await request.text();

    const response = await authenticatedFetch(url.pathname, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body || '{}',
    });
    const data = await response.json().catch(() => ({ error: 'Invalid upstream response' }));
    return NextResponse.json(data, { status: response.status });
  } catch (error: any) {
    console.error('[Partner Proxy POST] Error:', error);
    return NextResponse.json({ error: error?.message || 'Partner request failed' }, { status: 500 });
  }
}
