import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkAnnouncedModal from './MarkAnnouncedModal';

describe('MarkAnnouncedModal', () => {
  it('requires explicit confirmation and lets the operator pick the channel', () => {
    const html = renderToStaticMarkup(
      createElement(MarkAnnouncedModal, {
        businessName: 'Redias African Market',
        defaultChannel: 'call',
        onClose: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toContain('Mark announced');
    expect(html).toContain('Redias African Market');
    expect(html).toContain('Confirm announced');
    expect(html).toContain('Cancel');
    expect(html).toContain('value="call" selected');
    for (const c of [
      'email', 'sms', 'whatsapp', 'messenger', 'mail',
      'form', 'referral', 'visit', 'social_dm', 'other',
    ]) {
      expect(html).toContain(`value="${c}"`);
    }
    expect(html).toContain('not automatically reversible');
  });
});
