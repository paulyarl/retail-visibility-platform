const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const tiers = await prisma.subscription_tiers_list.findMany({
    where: { tier_key: { in: ['directory_presence', 'chain_starter', 'organization', 'starter'] } },
    select: { tier_key: true, name: true, tier_type: true, is_active: true, sort_order: true, monthly_price: true, price_monthly: true, max_locations: true, max_skus: true },
  }).catch(async () => prisma.subscription_tiers_list.findMany({
    where: { tier_key: { in: ['directory_presence', 'chain_starter', 'organization', 'starter'] } },
  }));
  console.log(JSON.stringify(tiers, null, 1));
})().finally(() => prisma.$disconnect());
