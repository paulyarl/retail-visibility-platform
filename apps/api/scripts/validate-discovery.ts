import { intelligenceDiscoverySchemaWithRefinements } from '../src/validators/intelligence-discovery.schema';
import * as fs from 'fs';

const files = process.argv.slice(2);
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const r = intelligenceDiscoverySchemaWithRefinements.safeParse(d);
  console.log(f, r.success ? 'SCHEMA VALID' : 'INVALID: ' + JSON.stringify(r.error.issues.slice(0, 5)));
}
