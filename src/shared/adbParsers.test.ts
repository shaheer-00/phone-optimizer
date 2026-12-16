import { describe, it, expect } from 'vitest';
import {
  parseDevices,
  parseGetprop,
  parsePackageList,
  parseDisabled,
  mergePackageRows,
  packageDisplayName,
} from '@shared/adbParsers';

describe('parseDevices', () => {
  it('parses a connected device with metadata', () => {
    const out = [
      'List of devices attached',
      'R58M123ABC             device product:beyond1lte model:SM_G973F device:beyond1 transport:usb',
      '',
    ].join('\n');
    const devices = parseDevices(out);
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      serial: 'R58M123ABC',
      state: 'connected',
      model: 'SM G973F',
      product: 'beyond1lte',
      transport: 'usb',
    });
  });

  it('handles all connection states', () => {
    const out = [
      'List of devices attached',
      'A1  device',
      'B2  unauthorized',
      'C3  offline',
      'D4  recovery',
      'E5  sideload',
    ].join('\n');
    const states = parseDevices(out).map((d) => d.state);
    expect(states).toEqual(['connected', 'unauthorized', 'offline', 'recovery', 'sideload']);
  });

  it('parses network serials (ip:port)', () => {
    const out = 'List of devices attached\n192.168.1.5:5555\tdevice\n';
    const devices = parseDevices(out);
    expect(devices[0].serial).toBe('192.168.1.5:5555');
  });

  it('skips daemon noise, headers and unusable states', () => {
    const out = [
      '* daemon not running; starting now at tcp:5037',
      '* daemon started successfully',
      'List of devices attached',
      'ABC  no permissions (user in plugdev group); see [http://...]',
      '',
    ].join('\n');
    expect(parseDevices(out)).toHaveLength(0);
  });

  it('returns empty list for empty output', () => {
    expect(parseDevices('List of devices attached\n\n')).toEqual([]);
  });

  it('parses multiple devices (multi-device case)', () => {
    const out = 'List of devices attached\nA1 device\nB2 device\n';
    expect(parseDevices(out)).toHaveLength(2);
  });
});

describe('parseGetprop', () => {
  it('parses [key]: [value] dump', () => {
    const out = [
      '[ro.product.model]: [SM-S918B]',
      '[ro.product.brand]: [samsung]',
      '[ro.build.version.release]: [14]',
      '[ro.build.version.sdk]: [34]',
      '[ro.build.version.oneui]: [60100]',
    ].join('\n');
    const props = parseGetprop(out);
    expect(props['ro.product.model']).toBe('SM-S918B');
    expect(props['ro.build.version.sdk']).toBe('34');
    expect(props['ro.build.version.oneui']).toBe('60100');
  });

  it('handles empty values', () => {
    const props = parseGetprop('[ro.build.version.oneui]: []');
    expect(props['ro.build.version.oneui']).toBe('');
  });
});

describe('parsePackageList', () => {
  it('extracts package names from -f output', () => {
    const out = [
      'package:/system/app/Settings/Settings.apk=com.android.settings',
      'package:/data/app/~~abc==/com.foo.bar-xyz==/base.apk=com.foo.bar',
      'package:/system/priv-app/SystemUI/SystemUI.apk=com.android.systemui',
    ].join('\n');
    expect(parsePackageList(out)).toEqual([
      'com.android.settings',
      'com.android.systemui',
      'com.foo.bar',
    ]);
  });

  it('dedupes and sorts', () => {
    const out = 'package:com.b=com.b\npackage:com.a=com.a\npackage:com.b2=com.b\n';
    expect(parsePackageList(out)).toEqual(['com.a', 'com.b']);
  });

  it('ignores non-package lines', () => {
    expect(parsePackageList('random noise\n\n')).toEqual([]);
  });
});

describe('parseDisabled + mergePackageRows', () => {
  it('builds unified rows', () => {
    const all = ['com.a', 'com.b', 'com.c'];
    const rows = mergePackageRows({
      all,
      system: new Set(['com.a', 'com.b']),
      user: new Set(['com.c']),
      disabled: new Set(['com.c']),
    });
    expect(rows).toEqual([
      { packageName: 'com.a', system: true, disabled: false },
      { packageName: 'com.b', system: true, disabled: false },
      { packageName: 'com.c', system: false, disabled: true },
    ]);
  });

  it('parseDisabled returns a Set', () => {
    const set = parseDisabled('package:com.x\npackage:com.y\n');
    expect(set.has('com.x')).toBe(true);
    expect(set.size).toBe(2);
  });
});

describe('packageDisplayName', () => {
  it('humanises the last segment', () => {
    expect(packageDisplayName('com.samsung.android.app.spay')).toBe('Spay');
    expect(packageDisplayName('com.google.android.apps.bard')).toBe('Bard');
    expect(packageDisplayName('com.foo.my_cool-app')).toBe('My Cool App');
  });
});
