import { describe, it, expect } from 'vitest';
import {
  parseBatteryPower,
  parsePackageDump,
  parseSystemPackages,
  parseUidMap,
  parseUsageStats,
} from '@shared/adbParsers';

describe('parseUidMap', () => {
  it('reads package -> uid pairs', () => {
    const m = parseUidMap('package:com.whatsapp uid:10123\npackage:com.android.chrome uid:10188\n');
    expect(m.get('com.whatsapp')).toBe(10123);
    expect(m.get('com.android.chrome')).toBe(10188);
    expect(m.size).toBe(2);
  });

  it('ignores malformed lines', () => {
    expect(parseUidMap('garbage\npackage:com.x\n').size).toBe(0);
  });
});

describe('parseSystemPackages', () => {
  it('collects system package names', () => {
    const s = parseSystemPackages('package:com.android.systemui\npackage:com.samsung.android.dialer\n');
    expect(s.has('com.android.systemui')).toBe(true);
    expect(s.size).toBe(2);
  });
});

describe('parseBatteryPower', () => {
  const dump = [
    'Estimated power use (mAh):',
    '  Capacity: 5000, Computed drain: 812.4, AC=0, USB=0',
    '  Uid u0a123: 142.3 ( cpu=120.0 wake=10.0 gps=0.0 sensor=12.3 )',
    '  Uid 1000: 210.5 ( cpu=200.0 wake=10.5 )',
    '  Uid u0a999: 0.0 ( cpu=0.0 )',
  ].join('\n');

  it('reads capacity and computed drain', () => {
    const p = parseBatteryPower(dump);
    expect(p.capacityMah).toBe(5000);
    expect(p.drainMah).toBeCloseTo(812.4);
  });

  it('maps user-qualified uids to the app uid', () => {
    const p = parseBatteryPower(dump);
    expect(p.byUid.get(10123)).toBeCloseTo(142.3);
  });

  it('keeps plain numeric uids and drops zero use', () => {
    const p = parseBatteryPower(dump);
    expect(p.byUid.get(1000)).toBeCloseTo(210.5);
    expect(p.byUid.has(10999)).toBe(false);
  });
});

describe('parsePackageDump', () => {
  const dump = [
    '  Package [com.facebook.katana] (a1b2):',
    '    installerPackageName=com.android.vending',
    '    runtime permissions:',
    '      android.permission.CAMERA: granted=true',
    '      android.permission.READ_SMS: granted=false',
    '  Package [com.totally.fine] (c3d4):',
    '    installerPackageName=null',
    '    runtime permissions:',
    '      android.permission.RECEIVE_SMS: granted=true',
    '      android.permission.BIND_ACCESSIBILITY_SERVICE: granted=true',
  ].join('\n');

  it('reads the installer per package', () => {
    const m = parsePackageDump(dump);
    expect(m.get('com.facebook.katana')?.installer).toBe('com.android.vending');
    expect(m.get('com.totally.fine')?.installer).toBeNull();
  });

  it('keeps only granted permissions', () => {
    const m = parsePackageDump(dump);
    expect(m.get('com.facebook.katana')?.permissions).toEqual(['android.permission.CAMERA']);
    expect(m.get('com.totally.fine')?.permissions).toContain('android.permission.RECEIVE_SMS');
  });
});

describe('parseUsageStats', () => {
  it('reads totalTimeUsed records', () => {
    const m = parseUsageStats('package=com.whatsapp\n  totalTimeUsed=8040000\n');
    expect(m.get('com.whatsapp')).toBe(8040000);
  });

  it('reads summary lines with a dotted package', () => {
    const m = parseUsageStats('  com.android.chrome: 125000\n  Total: 999\n');
    expect(m.get('com.android.chrome')).toBe(125000);
    expect(m.size).toBe(1);
  });

  it('returns nothing when the format is unknown', () => {
    expect(parseUsageStats('nothing useful here').size).toBe(0);
  });
});
