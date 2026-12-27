const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const cols = await prisma.$queryRaw`
    SELECT column_name, data_type, is_nullable, column_default
    FROM information_schema.columns WHERE table_name='tier_features_list' ORDER BY ordinal_position`;
  console.log(JSON.stringify(cols));
  const sample = await prisma.tier_features_list.findMany({
    where: { tier_id: 'tier_directory_presence' }, take: 3 });
  console.log(JSON.stringify(sample, null, 1));
  const orgFeat = await prisma.tier_features_list.findMany({
    where: { tier_id: 'tier_chain_starter', is_enabled: true,
      feature_key: { in: ['organization_dashboard','hero_location','franchise_management','multi_location_5','shared_sku_pool','organization_enabled','organization_options_enabled'] } },
    select: { feature_key: true } });
  console.log('CHAIN_STARTER_ORG_KEYS', JSON.stringify(orgFeat));
})().finally(() => prisma.$disconnect());
