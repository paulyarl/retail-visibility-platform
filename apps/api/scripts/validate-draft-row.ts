import { prisma } from '../src/prisma';
import { TemplateValidationService } from '../src/services/TemplateValidationService';

async function main() {
  const id = process.argv[2];
  if (!id) throw new Error('usage: validate-draft-row.ts <version-id>');
  const rows = await prisma.$queryRawUnsafe<{ content: any; category: string }[]>(
    `select content, category from tenant_package_template_versions where id = $1`, id,
  );
  if (!rows[0]) throw new Error(`${id} not found`);
  const result = await TemplateValidationService.validate(rows[0].content, { category: rows[0].category || null });
  console.log(JSON.stringify(result, null, 2));
  await prisma.$disconnect();
}

main().catch((e) => { console.error('FAIL:', e.message); process.exit(1); });
