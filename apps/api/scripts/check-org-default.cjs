const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const def = await prisma.$queryRaw`
    SELECT column_name, column_default
    FROM information_schema.columns
    WHERE table_name='organizations_list' AND column_name IN ('subscription_tier','subscription_status','max_locations')
  `;
  console.log(JSON.stringify(def));
  const orgs = await prisma.$queryRaw`
    SELECT subscription_tier, subscription_status, count(*) AS n
    FROM organizations_list GROUP BY 1,2 ORDER BY 1
  `;
  console.log(JSON.stringify(orgs, (k,v)=>typeof v==='bigint'?Number(v):v));
})().finally(() => prisma.$disconnect());
