import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const page = readFileSync(join(process.cwd(), 'src/app/why-visibleshelf/page.tsx'), 'utf8');
const sections = readFileSync(join(process.cwd(), 'src/components/features/why/WhySections.tsx'), 'utf8');

describe('/why-visibleshelf hours thread', () => {
  it('threads the schedule answer through the argument', () => {
    expect(page).toContain(
      'Your weekly hours, holiday dates, and closures feed one open, closing soon, or closed answer on supported cards and storefronts.',
    );
    expect(page).toContain('<ServiceLayerStrip showStatusExamples />');
    expect(sections).toContain('Your hours, holiday dates, and closures stay right on supported cards and storefronts');
    expect(sections).toContain('When your Google listing is linked and eligible, saving your hours can update it too');
    expect(sections).toContain("know you're open");
    expect(sections).toContain('one schedule sets your open or closed answer on supported cards and storefronts');
    expect(sections).toContain('a level of visibility awareness most storefront software doesn');
  });

  it('keeps the hours claims conditional and in the merchant voice', () => {
    expect(sections).toContain('supported cards and storefronts');
    for (const jargon of [
      'tenant',
      'write-back',
      'isOpen',
      'status model',
      'source=qr',
      'Franchise lock',
      'endpoint',
      'write path',
    ]) {
      expect(page).not.toContain(jargon);
      expect(sections).not.toContain(jargon);
    }
  });
});
