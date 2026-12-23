import { platformHomeService } from '@/services/PlatformHomeSingletonService';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, authenticatedFetch } from '@/utils/apiAuth';

export async function GET(req: Request) {
  try {
    // Preserve query parameters (e.g. includeArchived, status) when proxying to the API
    const url = new URL(req.url);
    const includeUnclaimed =
      url.searchParams.get('include_unclaimed') === '1' ||
      url.searchParams.get('include_unclaimed') === 'true';

    // Get tenants using the singleton service
    const tenants = await platformHomeService.getTenants(includeUnclaimed);
    
    return NextResponse.json(tenants);
  } catch (error) {
    console.error('[API Proxy] Error response:', error);
    return NextResponse.json({ error: 'upstream_failed' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await requireAuth(req);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { accessToken } = authResult;
    const body = await req.json();

    // Forward verbatim so validation conflicts (e.g. possible_seed_match)
    // reach the client with their real status and payload.
    const response = await authenticatedFetch('/api/tenants', accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...body,
        country_code: body.country_code || body.country,
      }),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error('[API Proxy] Error creating tenant:', error);
    return NextResponse.json({ error: 'proxy_failed' }, { status: 500 });
  }
}
