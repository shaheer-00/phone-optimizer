import { describe, it, expect } from 'vitest';
import { ALLOWED_EXTERNAL_URLS, EXTERNAL_LINKS, isAllowedExternalUrl } from '@shared/externalLinks';

describe('external link allowlist', () => {
  it('contains exactly the three About links', () => {
    expect(ALLOWED_EXTERNAL_URLS).toHaveLength(3);
    expect(ALLOWED_EXTERNAL_URLS).toContain('https://github.com/shaheer-00/');
    expect(ALLOWED_EXTERNAL_URLS).toContain('https://buymeacoffee.com/shaheer0.0');
    expect(ALLOWED_EXTERNAL_URLS).toContain('https://www.instagram.com/shaheer0.0/');
  });

  it('allows only those exact strings', () => {
    expect(isAllowedExternalUrl(EXTERNAL_LINKS.github)).toBe(true);
    expect(isAllowedExternalUrl(EXTERNAL_LINKS.coffee)).toBe(true);
    expect(isAllowedExternalUrl(EXTERNAL_LINKS.instagram)).toBe(true);
  });

  it('refuses everything else, including lookalikes and local paths', () => {
    for (const bad of [
      'https://github.com/shaheer-00/../../evil',
      'https://github.com/shaheer-00',            // trailing slash matters
      'https://evil.example.com',
      'http://github.com/shaheer-00/',
      'file:///C:/Windows/System32/calc.exe',
      'javascript:alert(1)',
      '',
    ]) {
      expect(isAllowedExternalUrl(bad), bad).toBe(false);
    }
  });
});
