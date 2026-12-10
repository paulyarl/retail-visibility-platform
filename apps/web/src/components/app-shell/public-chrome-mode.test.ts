import { describe, it, expect } from 'vitest';
import { shouldUsePublicHomeChrome } from './public-chrome-mode';

describe('shouldUsePublicHomeChrome', () => {
  it('uses public chrome only for the unauthenticated platform root', () => {
    expect(shouldUsePublicHomeChrome('/', false)).toBe(true);
    expect(shouldUsePublicHomeChrome('/', true)).toBe(false);
    expect(shouldUsePublicHomeChrome('/features', false)).toBe(false);
    expect(shouldUsePublicHomeChrome(null, false)).toBe(false);
  });
});
