import { describe, it, expect } from 'vitest';
import { AdbRunner } from '@main/adb/adbRunner';
import { isValidSerial, isValidPackageName } from '@shared/types';

/** Records argv without ever spawning a process. */
class RecordingRunner extends AdbRunner {
  calls: string[][] = [];
  constructor() {
    super('C:/fake/adb.exe');
  }
  override run(args: string[]): Promise<any> {
    this.calls.push(args);
    return Promise.resolve({ ok: true, stdout: 'Success', stderr: '', code: 0 });
  }
}

describe('AdbRunner argv safety', () => {
  it('passes package names as discrete argv elements, never a shell string', async () => {
    const r = new RecordingRunner();
    await r.uninstallForUser('ABC123', 'com.foo.bar');
    expect(r.calls[0]).toEqual(['-s', 'ABC123', 'shell', 'pm', 'uninstall', '-k', '--user', '0', 'com.foo.bar']);
  });

  it('rejects injection attempts in package names', async () => {
    const r = new RecordingRunner();
    await expect(r.uninstallForUser('ABC123', 'com.foo;rm -rf /')).rejects.toThrow(/invalid package name/);
    await expect(r.disableForUser('ABC123', 'com.foo && whoami')).rejects.toThrow(/invalid package name/);
    await expect(r.forceStop('ABC123', 'com.foo | sh')).rejects.toThrow(/invalid package name/);
    expect(r.calls).toHaveLength(0);
  });

  it('rejects injection attempts in serials', async () => {
    const r = new RecordingRunner();
    await expect(r.getprop('bad serial; rm', 'ro.product.model')).rejects.toThrow(/invalid device serial/);
    await expect(r.shell('x$(id)', ['getprop'])).rejects.toThrow(/invalid device serial/);
  });

  it('validates settings scope/name/value before building argv', async () => {
    const r = new RecordingRunner();
    const bad1 = await r.setSetting('S1', 'evil', 'window_animation_scale', '0.5');
    const bad2 = await r.setSetting('S1', 'global', 'a;b', '0.5');
    const bad3 = await r.setSetting('S1', 'global', 'window_animation_scale', '0.5; reboot');
    expect(bad1.ok).toBe(false);
    expect(bad2.ok).toBe(false);
    expect(bad3.ok).toBe(false);
    expect(r.calls).toHaveLength(0);
  });

  it('accepts valid animation-scale setting', async () => {
    const r = new RecordingRunner();
    const res = await r.setSetting('S1', 'global', 'window_animation_scale', '0.5');
    expect(res.ok).toBe(true);
    expect(r.calls[0]).toEqual(['-s', 'S1', 'shell', 'settings', 'put', 'global', 'window_animation_scale', '0.5']);
  });
});

describe('serial validation', () => {
  it('accepts realistic serials', () => {
    expect(isValidSerial('R58M123ABC')).toBe(true);
    expect(isValidSerial('emulator-5554')).toBe(true);
    expect(isValidSerial('192.168.1.5:5555')).toBe(true);
  });
  it('rejects shell metacharacters and blanks', () => {
    expect(isValidSerial('a b')).toBe(false);
    expect(isValidSerial('a;b')).toBe(false);
    expect(isValidSerial('')).toBe(false);
    expect(isValidSerial('a$(id)')).toBe(false);
  });
});

describe('package validation extras', () => {
  it('rejects path traversal', () => {
    expect(isValidPackageName('com..foo')).toBe(false);
    expect(isValidPackageName('../../etc/passwd')).toBe(false);
  });
});
