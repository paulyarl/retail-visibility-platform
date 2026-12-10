import { prisma } from '../prisma';
import curatedService from '../services/CuratedPublicReviewsService';

async function main() {
  const byScope = await prisma.mkt_campaigns_list.groupBy({ by: ['scope'], _count: true });
  console.log('scopes:', JSON.stringify(byScope));
  const links = await prisma.directory_seed_campaign_links.findMany({
    select: { campaign_id: true, seed_id: true }, take: 10,
  });
  console.log('links:', links.length, JSON.stringify(links.slice(0, 3)));
  const camps = await prisma.mkt_campaigns_list.findMany({
    where: { id: { in: links.map((l) => l.campaign_id) } },
    select: { id: true, scope: true, business_name: true, tenant_id: true },
  });
  console.log('linked campaigns:', JSON.stringify(camps, null, 1));

  // Direct persist E2E on the first linked seed's tenant — exercises the
  // same code path the selection hook lands in.
  const seedId = links[0]?.seed_id ?? null;
  if (!seedId) { console.log('NO_SEED_LINK'); return; }
  const rows = await prisma.$queryRaw<any[]>`
    SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1`;
  const tenantId = rows[0]?.tenant_id;
  const campaignId = links[0].campaign_id;
  console.log('persist target:', { campaignId, seedId, tenantId });

  const res = await curatedService.persist(campaignId, {
    seedId,
    reviews: [{
      platform: 'yelp', authorName: 'E2E Tester', rating: 5,
      reviewText: 'E2E curated review - delete me',
      sourceKind: 'review_intake', sourceUrl: 'https://yelp.com/biz/test',
      sourceExecutionId: 'mxexec-e2e',
    }],
  }, { userId: 'e2e-test' } as any);
  console.log('persist result:', JSON.stringify(res));

  const pub = await curatedService.listPublic(tenantId, 'place', {});
  console.log('public:', JSON.stringify(pub, null, 2));

  const forSeed = await curatedService.listForSeed(seedId);
  console.log('forSeed count:', forSeed.length, 'campaignId:', forSeed[0]?.campaignId);

  await prisma.curated_public_reviews.deleteMany({ where: { source_execution_id: 'mxexec-e2e' } });
  console.log('cleaned up');
}

main().catch((e) => { console.error('FAIL:', e.message); process.exit(1); }).finally(() => process.exit(0));
