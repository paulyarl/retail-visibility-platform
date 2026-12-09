const {PrismaClient}=require('@prisma/client');
const p=new PrismaClient();
(async()=>{
const rows=await p.$queryRaw`select tenant_id, count(*)::int as c from items group by tenant_id order by c desc limit 8`;
console.log('items by tenant:',JSON.stringify(rows));
for(const r of rows.slice(0,4)){
  const mem=await p.user_tenants.findMany({where:{tenant_id:r.tenant_id},select:{role:true,users:{select:{email:true}}}});
  const t=await p.tenants.findUnique({where:{id:r.tenant_id},select:{name:true}});
  console.log(r.tenant_id, t?.name, 'members:', mem.map(m=>m.users.email+':'+m.role).join(', ')||'(none)');
}
process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});
