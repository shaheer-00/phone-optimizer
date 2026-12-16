import { describe, it, expect } from 'vitest';
import { resolveProtectSet, isProtected, FIXED_DENY } from '@shared/protect';
import type { DeviceFacts } from '@shared/protect';

const installedPhone = [
  'com.foo.dialer', 'com.bar.ime', 'com.tb', 'com.android.camera2',
  'com.sec.android.app.camera', 'com.random.app', 'com.samsung.android.dialer',
  'com.samsung.android.camera.something',
];

describe('resolveProtectSet', () => {
  it('protects role holders, the IME and accessibility services', () => {
    const protect = resolveProtectSet({
      roles: { dialer: 'com.foo.dialer' },
      ime: 'com.bar.ime/.Svc',
      accessibility: ['com.tb/.TalkBack'],
      installed: installedPhone,
    });
    expect(protect.has('com.foo.dialer')).toBe(true);
    expect(protect.has('com.bar.ime')).toBe(true);
    expect(protect.has('com.tb')).toBe(true);
  });

  it('protects camera by prefix pattern', () => {
    const protect = resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: installedPhone });
    expect(protect.has('com.android.camera2')).toBe(true);
    expect(protect.has('com.sec.android.app.camera')).toBe(true);
    expect(protect.has('com.samsung.android.camera.something')).toBe(true);
  });

  it('protects the fixed list even when nothing is a role holder', () => {
    const protect = resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: installedPhone });
    expect(protect.has('com.samsung.android.dialer')).toBe(true);
    expect(protect.has('com.android.systemui')).toBe(false); // not installed on this fixture
  });

  it('never includes a package that is not installed', () => {
    const protect = resolveProtectSet({ roles: { dialer: 'com.absent' }, ime: 'com.absent/.Ime', accessibility: [], installed: ['com.random.app'] });
    expect(protect.size).toBe(0);
  });

  it('leaves ordinary apps unprotected', () => {
    const protect = resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: installedPhone });
    expect(protect.has('com.random.app')).toBe(false);
  });

  it('holds on a phone with no role support at all', () => {
    const protect = resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: ['com.android.dialer', 'com.android.mms'] });
    expect(protect.size).toBe(2);
  });

  it('protects TalkBack even before it is enabled', () => {
    const protect = resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: ['com.google.android.marvin.talkback'] });
    expect(protect.has('com.google.android.marvin.talkback')).toBe(true);
  });

  it('exposes the fixed list for the UI', () => {
    expect(FIXED_DENY).toContain('com.android.dialer');
    expect(FIXED_DENY).toContain('com.sec.android.app.clockpackage');
    expect(FIXED_DENY).toContain('com.google.android.apps.photos');
  });

  it('isProtected is a membership test', () => {
    const p = new Set(['com.a']);
    expect(isProtected('com.a', p)).toBe(true);
    expect(isProtected('com.b', p)).toBe(false);
  });
});
