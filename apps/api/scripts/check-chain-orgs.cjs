const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const orgs = await prisma.organizations_list.findMany({
    select: { id: true, name: true, subscription_tier: true, subscription_status: true, created_at: true,
      _count: { select: { tenants: true } } },
    orderBy: { created_at: 'asc' },
  });
  console.log(JSON.stringify(orgs, null, 1));
  const groups = await prisma.$queryRaw`
    SELECT id, display_name, status, source_signals->>'organization_id' AS org_id
    FROM directory_chain_groups WHERE source_signals ? 'organization_id'`;
  console.log('GROUPS_WITH_ORG', JSON.stringify(groups));
  const so = await prisma.subscription_tiers_list.findMany({
    select: { tier_key: true, sort_order: true, tier_type: true, is_active: true }, orderBy: { sort_order: 'asc' } });
  console.log('SORT', JSON.stringify(so));
})().finally(() => prisma.$disconnect());
