import { describe, it, expect } from 'vitest';
import { AdbExecutor } from '@main/executors/adbExecutor';
import type { AdbRawResult } from '@main/adb/adbRunner';

/** Fake runner returning canned adb output keyed by joined args. */
class FakeRunner {
  constructor(private readonly table: Record<string, Partial<AdbRawResult>>) {}
  async devices(): Promise<AdbRawResult> {
    return { ok: true, stdout: '', stderr: '', code: 0, ...(this.table['devices'] ?? {}) };
  }
  async getpropAll(): Promise<string> {
    return this.table['getprop']?.stdout ?? '';
  }
  async shell(_serial: string, args: string[]): Promise<AdbRawResult> {
    const key = args.join(' ');
    const row = this.table[key];
    return { ok: true, stdout: '', stderr: '', code: 0, ...(row ?? {}) };
  }
}

function makeExecutor(table: Record<string, Partial<AdbRawResult>>) {
  return new AdbExecutor(new FakeRunner(table) as any);
}

const DEVICES_OUT =
  'List of devices attached\nR58M123ABC  device product:beyond1lte model:SM_G973F device:beyond1 transport:usb\n';

const GETPROP_OUT = [
  '[ro.product.model]: [SM-G973F]',
  '[ro.product.brand]: [samsung]',
  '[ro.build.version.release]: [14]',
  '[ro.build.version.sdk]: [34]',
  '[ro.build.version.oneui]: [60100]',
].join('\n');

const ALL_PKGS =
  'package:/system/app/Settings=com.android.settings\npackage:/data/app/com.foo/base.apk=com.foo\npackage:/system/priv-app/SystemUI=com.android.systemui\n';

const SYSTEM_PKGS = 'package:com.android.settings\npackage:com.android.systemui\n';
const USER_PKGS = 'package:com.foo\n';
const DISABLED_PKGS = 'package:com.foo\n';

describe('AdbExecutor', () => {
  const baseTable: Record<string, Partial<AdbRawResult>> = {
    devices: { stdout: DEVICES_OUT },
    getprop: { stdout: GETPROP_OUT },
    'pm list packages -f': { stdout: ALL_PKGS },
    'pm list packages -s': { stdout: SYSTEM_PKGS },
    'pm list packages -3': { stdout: USER_PKGS },
    'pm list packages -d': { stdout: DISABLED_PKGS },
  };

  it('lists and parses devices', async () => {
    const ex = makeExecutor(baseTable);
    const devices = await ex.listDevices();
    expect(devices).toHaveLength(1);
    expect(devices[0].serial).toBe('R58M123ABC');
    expect(devices[0].state).toBe('connected');
  });

  it('returns device info from getprop', async () => {
    const ex = makeExecutor(baseTable);
    const info = await ex.getDeviceInfo('R58M123ABC');
    expect(info).toMatchObject({
      model: 'SM-G973F',
      brand: 'samsung',
      androidVersion: '14',
      sdk: '34',
      oneui: '60100',
    });
  });

  it('throws for unknown serial', async () => {
    const ex = makeExecutor(baseTable);
    await expect(ex.getDeviceInfo('NOPE')).rejects.toThrow(/not found/);
  });

  it('returns limited info for an unauthorized device', async () => {
    const ex = makeExecutor({
      devices: { stdout: 'List of devices attached\nABC  unauthorized\n' },
    });
    const info = await ex.getDeviceInfo('ABC');
    expect(info.state).toBe('unauthorized');
    expect(info.model).toBe('Unknown');
  });

  it('lists packages with system/user/disabled classification', async () => {
    const ex = makeExecutor(baseTable);
    const pkgs = await ex.listPackages('R58M123ABC');
    expect(pkgs).toHaveLength(3);
    const foo = pkgs.find((p) => p.packageName === 'com.foo')!;
    expect(foo.user).toBe(true);
    expect(foo.system).toBe(false);
    expect(foo.disabled).toBe(true);
    const sys = pkgs.find((p) => p.packageName === 'com.android.systemui')!;
    expect(sys.system).toBe(true);
    expect(sys.risk).toBe('unlisted');
  });

  it('filters package lists', async () => {
    const ex = makeExecutor(baseTable);
    const system = await ex.listPackages('R58M123ABC', 'system');
    expect(system.every((p) => p.system)).toBe(true);
    const user = await ex.listPackages('R58M123ABC', 'user');
    expect(user.every((p) => p.user)).toBe(true);
  });

  it('throws when pm listing fails', async () => {
    const ex = makeExecutor({ ...baseTable, 'pm list packages -f': { ok: false, stderr: 'error: closed' } });
    await expect(ex.listPackages('R58M123ABC')).rejects.toThrow(/error: closed/);
  });
});
