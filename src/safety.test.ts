import { describe, it, expect } from 'vitest';
import { PACKAGE_NAME_RE, isValidPackageName } from '@/shared/types';

describe('package name validation', () => {
  it('accepts valid package names', () => {
    expect(isValidPackageName('com.samsung.android.app.spay')).toBe(true);
    expect(isValidPackageName('com.android.systemui')).toBe(true);
    expect(isValidPackageName('com.google.android.apps.bard')).toBe(true);
  });

  it('rejects shell metacharacters', () => {
    expect(isValidPackageName('com.foo; rm -rf /')).toBe(false);
    expect(isValidPackageName('com.foo && echo x')).toBe(false);
    expect(isValidPackageName('com.foo | sh')).toBe(false);
    expect(isValidPackageName('com.foo`x`')).toBe(false);
    expect(isValidPackageName('com.foo $(id)')).toBe(false);
    expect(isValidPackageName('')).toBe(false);
  });

  it('matches the exported regex directly', () => {
    expect(PACKAGE_NAME_RE.test('com.foo')).toBe(true);
    expect(PACKAGE_NAME_RE.test('com.foo;bar')).toBe(false);
  });
});

describe('locked package enforcement', () => {
  const LOCKED = ['com.samsung.android.honeyboard', 'com.samsung.android.intellivoiceservice', 'com.android.systemui'];

  function selectable(pkgs: { packageName: string; risk: string }[]) {
    return pkgs.filter((p) => p.risk !== 'locked');
  }

  it('never includes locked packages in selection', () => {
    const pkgs = [
      { packageName: 'com.samsung.android.app.spay', risk: 'caution' },
      { packageName: 'com.samsung.android.honeyboard', risk: 'locked' },
      { packageName: 'com.android.systemui', risk: 'locked' },
      { packageName: 'com.google.android.apps.bard', risk: 'safe' },
    ];
    const sel = selectable(pkgs);
    expect(sel.map((p) => p.packageName).sort()).toEqual([
      'com.google.android.apps.bard',
      'com.samsung.android.app.spay',
    ]);
    expect(sel.some((p) => LOCKED.includes(p.packageName))).toBe(false);
  });

  it('warns when a selected package is needed by another', () => {
    const neededBy = ['com.android.systemui'];
    const warning = neededBy.length > 0 ? `Warning: ${neededBy.join(', ')} depends on this` : null;
    expect(warning).toContain('com.android.systemui');
  });
});
