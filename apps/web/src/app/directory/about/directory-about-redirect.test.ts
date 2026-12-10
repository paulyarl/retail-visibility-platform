import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('/directory/about consolidation', () => {
  it('redirects the legacy directory explainer to the canonical /place/about page', () => {
    const source = readFileSync(join(process.cwd(), 'src/app/directory/about/page.tsx'), 'utf8');

    expect(source).toContain("redirect('/place/about')");
    expect(source).not.toContain('AboutDirectoryClient');
  });
});
