import { prisma } from '../src/prisma';

async function main() {
  const names = [
    'Eastside Tobacco', 'Indy Smoke Time', 'The Cigar Box', 'Smoke Shoppe',
    "Sam's Food Mart", 'My Vapor Vice', 'Tobacco Farm', "Smoker's Choice",
    'Food Pluse', 'Sams Mini',
  ];

  const rows: any[] = await prisma.$queryRaw`
    SELECT dl.business_name, dl.city, dl.state, dl.zip_code,
           dl.address, dl.business_hours IS NOT NULL AS has_hours,
           dps.seed_batch, dps.status
    FROM directory_listings_list dl
    JOIN directory_presence_seeds dps ON dps.listing_id = dl.id
    WHERE dl.business_name ILIKE ANY(${names.map((n) => `%${n}%`)})
    ORDER BY dl.business_name
  `;
  for (const r of rows) {
    console.log(
      `${r.business_name} | ${r.city}, ${r.state} ${r.zip_code} | hours:${r.has_hours} | ${r.status} | ${r.address}`,
    );
  }
}

main().finally(() => prisma.$disconnect());
